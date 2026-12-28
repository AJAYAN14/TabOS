import type {
  CalendarRepeat,
  RssFeedItem,
  SavedWeatherCity,
  TodoItem,
  WeatherWidgetData,
} from '../../types';
import { addDaysToDateKey, getOccurrencesForDate } from '../calendar';
import { getLocalDateKey } from '../todo';
import { isHabitScheduledToday } from '../habits';
import type { AiToolCall } from '../../platform/ai';
import { fetchWeatherSnapshot, searchWeatherCities } from '../../platform/weather';
import { fetchRssFeed } from '../../platform/rss';
import {
  flattenBookmarkTree,
  getBrowserBookmarkTree,
  hasOptionalPermissions,
  isExtensionEnv,
} from '../../platform/browser';
import type { AiRssUpdateEvent, AiWeatherUpdateEvent, AiWorkspaceSnapshot } from './types';
import {
  expandCountdownEntries,
  formatDateOffset,
  normalizeDateString,
  safeParseArgs,
} from './shared';
import {
  findMatchingSavedCity,
  findMatchingWeatherWidget,
  formatWeatherCoord,
  isSnapshotFreshAt,
  pickWeatherCredentials,
  serializeWeatherSnapshot,
} from './weatherHelpers';

async function executeQueryWeatherTool(
  args: Record<string, unknown>,
  snapshot: AiWorkspaceSnapshot,
  nowMs: number,
  onWeatherUpdated?: (event: AiWeatherUpdateEvent) => void
): Promise<string> {
  const city = typeof args.city === 'string' ? args.city.trim() : '';
  const widgets = snapshot.weatherWidgets ?? [];
  const savedCities = snapshot.weatherCities ?? [];
  const creds = pickWeatherCredentials(widgets);
  const hasCreds = Boolean(creds.apiHost && creds.apiKey);

  const missingConfigPayload = (message: string) =>
    JSON.stringify({
      ok: false,
      reason: 'missing_weather_config',
      message,
    });

  const fetchFailedPayload = (err: unknown) =>
    JSON.stringify({
      ok: false,
      reason: 'fetch_failed',
      message: err instanceof Error ? err.message : String(err),
    });

  const refreshWidget = async (widget: WeatherWidgetData): Promise<string> => {
    if (isSnapshotFreshAt(widget.cached, nowMs)) {
      return serializeWeatherSnapshot(widget.cached!, nowMs, {
        source: 'widget',
        refreshed: false,
      });
    }
    if (!hasCreds) {
      if (widget.cached?.temp) {
        return serializeWeatherSnapshot(widget.cached, nowMs, {
          source: 'widget',
          refreshed: false,
          warning: '未配置和风天气凭证，当前仅返回本地缓存数据',
        });
      }
      return missingConfigPayload('尚未配置和风天气 API 凭证，请在天气小组件设置中填写接口地址与密钥');
    }
    try {
      const fresh = await fetchWeatherSnapshot({
        locationMode: widget.locationMode,
        customLocationId: widget.customLocationId,
        customLocationName: widget.customLocationName,
        apiHost: creds.apiHost,
        apiKey: creds.apiKey,
        coord: widget.cached?.coord,
      });
      onWeatherUpdated?.({ kind: 'widget', widget, snapshot: fresh });
      return serializeWeatherSnapshot(fresh, nowMs, {
        source: 'widget',
        refreshed: true,
      });
    } catch (err) {
      if (widget.cached?.temp) {
        return serializeWeatherSnapshot(widget.cached, nowMs, {
          source: 'widget',
          refreshed: false,
          warning: '实时刷新失败，当前返回本地缓存数据',
        });
      }
      return fetchFailedPayload(err);
    }
  };

  const refreshSavedCity = async (saved: SavedWeatherCity): Promise<string> => {
    if (isSnapshotFreshAt(saved.cached, nowMs)) {
      return serializeWeatherSnapshot(saved.cached!, nowMs, {
        source: 'saved_city',
        refreshed: false,
      });
    }
    if (!hasCreds) {
      if (saved.cached?.temp) {
        return serializeWeatherSnapshot(saved.cached, nowMs, {
          source: 'saved_city',
          refreshed: false,
          warning: '未配置和风天气凭证，当前仅返回本地缓存数据',
        });
      }
      return missingConfigPayload('尚未配置和风天气 API 凭证，请在天气小组件设置中填写接口地址与密钥');
    }
    try {
      const fresh = await fetchWeatherSnapshot({
        locationMode: 'custom',
        customLocationId: saved.locationId,
        customLocationName: saved.name,
        apiHost: creds.apiHost,
        apiKey: creds.apiKey,
        coord: saved.coord ?? saved.cached?.coord,
      });
      onWeatherUpdated?.({ kind: 'saved_city', locationId: saved.locationId, snapshot: fresh });
      return serializeWeatherSnapshot(fresh, nowMs, {
        source: 'saved_city',
        refreshed: true,
      });
    } catch (err) {
      if (saved.cached?.temp) {
        return serializeWeatherSnapshot(saved.cached, nowMs, {
          source: 'saved_city',
          refreshed: false,
          warning: '实时刷新失败，当前返回本地缓存数据',
        });
      }
      return fetchFailedPayload(err);
    }
  };

  if (!city) {
    if (widgets.length > 0) {
      const preferred =
        [...widgets]
          .filter((w) => Boolean(w.cached?.temp))
          .sort((a, b) => (b.cached?.updatedAt ?? 0) - (a.cached?.updatedAt ?? 0))[0] ??
        widgets[0];
      return refreshWidget(preferred);
    }

    const latestSaved = [...savedCities]
      .filter((c) => Boolean(c.cached?.temp))
      .sort((a, b) => (b.cached?.updatedAt ?? 0) - (a.cached?.updatedAt ?? 0))[0];
    if (latestSaved) {
      return refreshSavedCity(latestSaved);
    }

    if (!hasCreds) {
      return missingConfigPayload(
        '桌面未添加带缓存的天气小组件，且尚未配置和风天气 API 凭证，请在天气小组件设置中填写接口地址与密钥'
      );
    }

    try {
      const fresh = await fetchWeatherSnapshot({
        locationMode: 'auto',
        apiHost: creds.apiHost,
        apiKey: creds.apiKey,
      });
      return serializeWeatherSnapshot(fresh, nowMs, {
        source: 'remote_lookup',
        refreshed: true,
      });
    } catch (err) {
      return fetchFailedPayload(err);
    }
  }

  const matchedWidget = findMatchingWeatherWidget(widgets, city);
  if (matchedWidget) {
    if (isSnapshotFreshAt(matchedWidget.cached, nowMs)) {
      return serializeWeatherSnapshot(matchedWidget.cached!, nowMs, {
        source: 'widget',
        refreshed: false,
      });
    }
    if (matchedWidget.locationMode === 'custom') {
      return refreshWidget(matchedWidget);
    }
  }

  const matchedSaved = findMatchingSavedCity(savedCities, city);
  if (matchedSaved) {
    return refreshSavedCity(matchedSaved);
  }

  if (!hasCreds) {
    if (matchedWidget?.cached?.temp) {
      return serializeWeatherSnapshot(matchedWidget.cached, nowMs, {
        source: 'widget',
        refreshed: false,
        warning: '未配置和风天气凭证，当前仅返回本地缓存数据',
      });
    }
    return missingConfigPayload(
      `未在本地天气小组件或已保存城市中找到「${city}」，且尚未配置和风天气 API 凭证，无法联网查询`
    );
  }

  try {
    const locations = await searchWeatherCities(city, creds);
    const first = locations[0];
    if (!first) {
      if (matchedWidget?.cached?.temp) {
        return serializeWeatherSnapshot(matchedWidget.cached, nowMs, {
          source: 'widget',
          refreshed: false,
          warning: '未检索到匹配城市，当前返回本地缓存数据',
        });
      }
      return JSON.stringify({
        ok: false,
        reason: 'city_not_found',
        message: `未找到城市「${city}」的天气信息`,
      });
    }
    const fresh = await fetchWeatherSnapshot({
      locationMode: 'custom',
      customLocationId: first.id,
      customLocationName: first.name || first.adm2 || first.adm1,
      apiHost: creds.apiHost,
      apiKey: creds.apiKey,
      coord: formatWeatherCoord(first.lon, first.lat),
    });
    return serializeWeatherSnapshot(fresh, nowMs, {
      source: 'remote_lookup',
      refreshed: true,
    });
  } catch (err) {
    if (matchedWidget?.cached?.temp) {
      return serializeWeatherSnapshot(matchedWidget.cached, nowMs, {
        source: 'widget',
        refreshed: false,
        warning: '实时刷新失败，当前返回本地缓存数据',
      });
    }
    return fetchFailedPayload(err);
  }
}

async function executeQueryRssTool(
  args: Record<string, unknown>,
  snapshot: AiWorkspaceSnapshot,
  onRssUpdated?: (event: AiRssUpdateEvent) => void
): Promise<string> {
  const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
  const shouldRefresh = Boolean(args.refresh);
  const rssList = snapshot.rssWidgets ?? [];

  if (rssList.length === 0) {
    return JSON.stringify({
      ok: true,
      count: 0,
      feeds: [],
      message: '桌面尚未添加 RSS 订阅小组件',
    });
  }

  const feeds: Array<{
    refId: string;
    title: string;
    feedUrl: string;
    refreshed: boolean;
    error?: string;
    items: RssFeedItem[];
  }> = [];

  for (const ref of rssList.slice(0, 6)) {
    const feedTitle = ref.data.title || ref.data.feedUrl;
    let items = Array.isArray(ref.data.cachedItems) ? ref.data.cachedItems : [];
    let refreshed = false;
    let error: string | undefined;

    if (shouldRefresh || items.length === 0) {
      try {
        const res = await fetchRssFeed(ref.data.feedUrl);
        if (res.items.length > 0) {
          items = res.items;
          refreshed = true;
          onRssUpdated?.({ ref, items: res.items, updatedAt: Date.now() });
        } else if (res.error) {
          error = res.error;
        }
      } catch {
        error = 'fetch_failed';
      }
    }

    const filteredItems = keyword
      ? items.filter(
          (it) =>
            it.title.toLowerCase().includes(keyword) ||
            (it.source ?? '').toLowerCase().includes(keyword) ||
            feedTitle.toLowerCase().includes(keyword)
        )
      : items;

    if (keyword && filteredItems.length === 0 && !feedTitle.toLowerCase().includes(keyword)) {
      continue;
    }

    feeds.push({
      refId: ref.refId,
      title: feedTitle,
      feedUrl: ref.data.feedUrl,
      refreshed,
      ...(error ? { error } : {}),
      items: filteredItems.slice(0, 12),
    });
  }

  return JSON.stringify({
    ok: true,
    count: feeds.length,
    feeds,
  });
}

async function executeQueryBrowserBookmarksTool(
  args: Record<string, unknown>
): Promise<string> {
  if (!isExtensionEnv()) {
    return JSON.stringify({
      ok: false,
      reason: 'not_extension',
      message: '当前为 Web 预览环境，无法读取浏览器原生书签（请在 Chrome 扩展中使用）',
    });
  }
  const canRead = await hasOptionalPermissions(['bookmarks']);
  if (!canRead) {
    return JSON.stringify({
      ok: false,
      reason: 'permission_required',
      message:
        '尚未授予浏览器书签读取权限，界面已自动在回复下方弹出授权按钮卡片。请简短引导用户直接点击下方按钮授权即可自动继续（不要要求用户去桌面小组件找）。',
    });
  }

  const tree = await getBrowserBookmarkTree();
  const flat = flattenBookmarkTree(tree);

  const folderCounts = new Map<string, number>();
  for (const item of flat) {
    const path = item.folderPath.length > 0 ? item.folderPath.join(' / ') : '根目录';
    folderCounts.set(path, (folderCounts.get(path) ?? 0) + 1);
  }
  const folders = Array.from(folderCounts.entries())
    .map(([path, count]) => ({ path, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 30);

  const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
  const folderFilter = typeof args.folder === 'string' ? args.folder.trim().toLowerCase() : '';
  const offset =
    typeof args.offset === 'number' && Number.isFinite(args.offset) && args.offset >= 0
      ? Math.floor(args.offset)
      : 0;
  const limit =
    typeof args.limit === 'number' && Number.isFinite(args.limit) && args.limit > 0
      ? Math.min(100, Math.max(1, Math.floor(args.limit)))
      : 40;

  const filtered = flat.filter((item) => {
    const pathText = item.folderPath.join(' / ').toLowerCase();
    if (folderFilter && !pathText.includes(folderFilter)) return false;
    if (keyword) {
      const hay = `${item.title} ${item.url} ${pathText}`.toLowerCase();
      if (!hay.includes(keyword)) return false;
    }
    return true;
  });

  const page = filtered.slice(offset, offset + limit).map((item) => ({
    title: item.title,
    url: item.url,
    folderPath: item.folderPath.length > 0 ? item.folderPath.join(' / ') : '根目录',
  }));

  return JSON.stringify({
    ok: true,
    total: flat.length,
    matchedCount: filtered.length,
    offset,
    limit,
    hasMore: offset + page.length < filtered.length,
    folders,
    bookmarks: page,
  });
}

export async function executeReadOnlyToolAsync(
  call: AiToolCall,
  snapshot: AiWorkspaceSnapshot,
  now: Date = new Date(),
  onWeatherUpdated?: (event: AiWeatherUpdateEvent) => void,
  onRssUpdated?: (event: AiRssUpdateEvent) => void
): Promise<string> {
  if (call.function.name === 'query_weather') {
    return executeQueryWeatherTool(
      safeParseArgs(call.function.arguments),
      snapshot,
      now.getTime(),
      onWeatherUpdated
    );
  }
  if (call.function.name === 'query_rss') {
    return executeQueryRssTool(
      safeParseArgs(call.function.arguments),
      snapshot,
      onRssUpdated
    );
  }
  if (call.function.name === 'query_browser_bookmarks') {
    return executeQueryBrowserBookmarksTool(safeParseArgs(call.function.arguments));
  }
  return executeReadOnlyTool(call, snapshot, now);
}

export function executeReadOnlyTool(
  call: AiToolCall,
  snapshot: AiWorkspaceSnapshot,
  now: Date = new Date()
): string {
  const args = safeParseArgs(call.function.arguments);
  const todayKey = getLocalDateKey(now);

  switch (call.function.name) {
    case 'query_schedule': {
      const startDate = normalizeDateString(args.startDate, todayKey);
      const rawEndDate = normalizeDateString(args.endDate, formatDateOffset(now, 7));
      const endDate = rawEndDate >= startDate ? rawEndDate : startDate;
      const calMap = new Map(snapshot.calendars.map((c) => [c.id, c.name]));

      const expandedEvents: Array<{
        id: string;
        title: string;
        calendar: string;
        startDate: string;
        endDate: string;
        allDay: boolean;
        startTime: string | null;
        endTime: string | null;
        repeat: CalendarRepeat;
        notes: string;
      }> = [];
      const seenSingleEventIds = new Set<string>();
      const maxSpanDays = 90;
      let cursor = startDate;

      for (let step = 0; step <= maxSpanDays && cursor <= endDate; step += 1) {
        const dayOccurrences = getOccurrencesForDate(
          cursor,
          snapshot.calendarEvents,
          snapshot.calendars
        );
        for (const occ of dayOccurrences) {
          const ev = occ.event;
          const repeat = ev.repeat ?? 'none';
          if (repeat === 'none') {
            if (seenSingleEventIds.has(ev.id)) continue;
            seenSingleEventIds.add(ev.id);
            expandedEvents.push({
              id: ev.id,
              title: ev.title,
              calendar: calMap.get(ev.calendarId) ?? ev.calendarId,
              startDate: ev.startDate,
              endDate: ev.endDate,
              allDay: ev.allDay,
              startTime: ev.startTime ?? null,
              endTime: ev.endTime ?? null,
              repeat,
              notes: ev.notes ?? '',
            });
          } else {
            if (occ.isContinuation && cursor > startDate) continue;
            expandedEvents.push({
              id: ev.id,
              title: ev.title,
              calendar: calMap.get(ev.calendarId) ?? ev.calendarId,
              startDate: cursor,
              endDate: cursor,
              allDay: ev.allDay,
              startTime: ev.startTime ?? null,
              endTime: ev.endTime ?? null,
              repeat,
              notes: ev.notes ?? '',
            });
          }
        }
        cursor = addDaysToDateKey(cursor, 1);
      }

      const events = expandedEvents.slice(0, 30);

      const scheduledTodos = snapshot.todos
        .filter((t) => t.dueDate && t.dueDate >= startDate && t.dueDate <= endDate)
        .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
        .slice(0, 30)
        .map((t) => ({
          id: t.id,
          title: t.title,
          dueDate: t.dueDate,
          dueTime: t.dueTime ?? null,
          priority: t.priority ?? 'none',
          flagged: Boolean(t.flagged),
        }));

      return JSON.stringify({
        range: { startDate, endDate },
        calendarEvents: events,
        scheduledTodos,
      });
    }

    case 'query_todos': {
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const listId = typeof args.listId === 'string' ? args.listId.trim() : '';
      const includeCompleted = Boolean(args.includeCompleted);
      const listMap = new Map(snapshot.todoLists.map((l) => [l.id, l.name]));

      const filterTodo = (t: TodoItem) => {
        if (listId && t.listId !== listId) return false;
        if (keyword) {
          const hay = `${t.title} ${t.text ?? ''}`.toLowerCase();
          if (!hay.includes(keyword)) return false;
        }
        return true;
      };

      const items = snapshot.todos
        .filter(filterTodo)
        .slice(0, 30)
        .map((t) => ({
          id: t.id,
          title: t.title,
          notes: t.text ?? '',
          list: listMap.get(t.listId ?? '') ?? t.listId ?? '',
          dueDate: t.dueDate ?? null,
          dueTime: t.dueTime ?? null,
          priority: t.priority ?? 'none',
          flagged: Boolean(t.flagged),
        }));

      if (!includeCompleted) {
        return JSON.stringify({ count: items.length, todos: items });
      }

      const completedTodos = (snapshot.todosHistory ?? [])
        .filter(filterTodo)
        .slice(0, 20)
        .map((t) => ({
          id: t.id,
          title: t.title,
          list: listMap.get(t.listId ?? '') ?? t.listId ?? '',
          dateCompleted: t.dateCompleted ?? null,
        }));

      return JSON.stringify({
        count: items.length,
        todos: items,
        completedCount: completedTodos.length,
        completedTodos,
      });
    }

    case 'query_notes': {
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const notes = snapshot.notes
        .filter((n) => (!keyword ? true : n.text.toLowerCase().includes(keyword)))
        .slice(0, 15)
        .map((n) => ({
          id: n.id,
          preview: n.text.slice(0, 200),
        }));
      return JSON.stringify({ count: notes.length, notes });
    }

    case 'query_habits': {
      const dateKey = normalizeDateString(args.dateKey, todayKey);
      const targetDate = new Date(`${dateKey}T12:00:00`);
      const habits = snapshot.habits.map((h) => ({
        id: h.id,
        title: h.title,
        description: h.description,
        timeframe: h.timeframe,
        scheduled: Number.isNaN(targetDate.getTime()) ? true : isHabitScheduledToday(h, targetDate),
        checkedIn: (h.completedDates ?? []).includes(dateKey),
      }));
      return JSON.stringify({ dateKey, habits });
    }

    case 'query_countdowns': {
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const countdowns = expandCountdownEntries(snapshot.countdownWidgets ?? [], now)
        .filter((entry) => !keyword || entry.title.toLowerCase().includes(keyword))
        .map((entry) => ({
          refId: entry.refId,
          title: entry.title,
          mode: entry.mode,
          inStack: entry.inStack,
          targetDate: entry.targetDate,
          ...(entry.repeat === 'yearly' ? { repeat: entry.repeat } : {}),
          daysLeft: entry.daysLeft,
          durationSec: entry.durationSec,
          accentColor: entry.accentColor,
        }))
        .sort((a, b) => {
          if (a.mode === 'date' && b.mode === 'date') {
            if (a.daysLeft === null) return 1;
            if (b.daysLeft === null) return -1;
            const aFuture = a.daysLeft >= 0;
            const bFuture = b.daysLeft >= 0;
            if (aFuture !== bFuture) return aFuture ? -1 : 1;
            return Math.abs(a.daysLeft) - Math.abs(b.daysLeft);
          }
          if (a.mode === 'date') return -1;
          if (b.mode === 'date') return 1;
          return 0;
        });

      return JSON.stringify({
        today: todayKey,
        count: countdowns.length,
        countdowns,
      });
    }

    case 'query_bookmarks': {
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const all = snapshot.bookmarks ?? [];
      const matched = keyword
        ? all.filter(
            (b) =>
              b.title.toLowerCase().includes(keyword) ||
              b.url.toLowerCase().includes(keyword) ||
              (b.folderTitle ?? '').toLowerCase().includes(keyword) ||
              (b.screenName ?? '').toLowerCase().includes(keyword)
          )
        : all;
      return JSON.stringify({
        total: all.length,
        matchedCount: matched.length,
        bookmarks: matched.slice(0, 30).map((b) => ({
          ...(b.refId ? { refId: b.refId } : {}),
          title: b.title,
          url: b.url,
          location: b.location,
          ...(typeof b.screenIndex === 'number' ? { screenIndex: b.screenIndex } : {}),
          ...(b.screenName ? { screenName: b.screenName } : {}),
          ...(b.folderTitle ? { folderTitle: b.folderTitle } : {}),
        })),
      });
    }

    case 'query_screen_time': {
      const st = snapshot.screenTime;
      if (!st) {
        return JSON.stringify({
          ok: false,
          reason: 'no_screen_time_data',
          message: '当前暂无屏幕使用时间统计数据（需在 Chrome 扩展环境中添加屏幕使用时间小组件并授予历史记录权限）',
        });
      }
      if (!st.hasPerm) {
        return JSON.stringify({
          ok: false,
          reason: 'permission_required',
          message: '屏幕使用时间小组件尚未获得历史记录读取权限，请先在小组件上点击授权',
        });
      }
      return JSON.stringify({
        ok: true,
        totalVisits: st.totalVisits,
        uniqueDomains: st.uniqueDomains,
        deltaPercent: st.deltaPercent,
        topDomains: st.topDomains.slice(0, 10),
      });
    }

    case 'query_rss': {
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const feeds = (snapshot.rssWidgets ?? []).map((ref) => {
        const title = ref.data.title || ref.data.feedUrl;
        const items = (ref.data.cachedItems ?? []).filter(
          (it) =>
            !keyword ||
            it.title.toLowerCase().includes(keyword) ||
            title.toLowerCase().includes(keyword)
        );
        return {
          refId: ref.refId,
          title,
          feedUrl: ref.data.feedUrl,
          items: items.slice(0, 12),
        };
      });
      return JSON.stringify({ ok: true, count: feeds.length, feeds });
    }

    default:
      return JSON.stringify({ error: 'unknown_tool' });
  }
}
