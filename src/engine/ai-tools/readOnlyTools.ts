import type {
  CalendarRepeat,
  RssFeedItem,
  SavedWeatherCity,
  TodoItem,
  WeatherWidgetData,
} from '../../types';
import { addDaysToDateKey, getOccurrencesForDate } from '../calendar';
import { computeTodoCounts, getLocalDateKey, isTodoOverdue } from '../todo';
import { isHabitScheduledToday } from '../habits';
import type { AiToolCall } from '../../platform/ai';
import { fetchWeatherSnapshot, searchWeatherCities } from '../../platform/weather';
import { fetchRssFeed } from '../../platform/rss';
import {
  flattenBookmarkTree,
  getBrowserBookmarkTree,
  getSystemBatteryInfo,
  getSystemCpuInfo,
  getSystemMemoryInfo,
  hasOptionalPermissions,
  isExtensionEnv,
  queryBrowserTabs,
  type SystemCpuUsageSnapshot,
} from '../../platform/browser';
import {
  listMailFolders,
  queryMailMessages,
  readMailMessage,
  readMailThread,
} from '../../platform/mail/service';
import type { MailFolder, MailProvider } from '../../platform/mail/types';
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

async function executeQuerySystemStatusTool(): Promise<string> {
  const inExtension = isExtensionEnv();
  const batteryPromise = getSystemBatteryInfo();

  if (!inExtension) {
    const bat = await batteryPromise;
    return JSON.stringify({
      ok: true,
      isExtension: false,
      cpu: null,
      memory: null,
      battery: bat
        ? {
            supported: bat.supported,
            percent: Math.round(bat.percent),
            charging: bat.charging,
          }
        : { supported: false },
      tabs: null,
      message: '当前为 Web 预览环境，无法读取处理器、内存和标签页数量（请在 Chrome 扩展中使用）。',
    });
  }

  const [hasCpuMemPerm, tabs] = await Promise.all([
    hasOptionalPermissions(['system.cpu', 'system.memory']),
    queryBrowserTabs('all'),
  ]);

  let cpu: { percent: number; cores: number; modelName?: string } | null = null;
  let memory: { percent: number; usedGB: number; totalGB: number } | null = null;

  if (hasCpuMemPerm) {
    const computeDeltaPercent = (
      prev: SystemCpuUsageSnapshot[],
      next: SystemCpuUsageSnapshot[]
    ): number | null => {
      if (next.length === 0) return null;
      let deltaTotal = 0;
      let deltaIdle = 0;
      const useDelta = prev.length === next.length;
      for (let i = 0; i < next.length; i += 1) {
        deltaTotal += Math.max(0, useDelta ? next[i].total - prev[i].total : next[i].total);
        deltaIdle += Math.max(0, useDelta ? next[i].idle - prev[i].idle : next[i].idle);
      }
      if (deltaTotal <= 0) return null;
      return Math.max(0, Math.min(100, (1 - deltaIdle / deltaTotal) * 100));
    };

    const [cpuFirst, memInfo] = await Promise.all([getSystemCpuInfo(), getSystemMemoryInfo()]);
    let cpuSecond = cpuFirst;
    if (cpuFirst) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      cpuSecond = await getSystemCpuInfo();
    }

    if (cpuFirst && cpuSecond) {
      const pct = computeDeltaPercent(cpuFirst.usage, cpuSecond.usage);
      if (pct !== null) {
        cpu = {
          percent: Math.round(pct),
          cores: cpuSecond.numOfProcessors,
          ...(cpuSecond.modelName ? { modelName: cpuSecond.modelName } : {}),
        };
      }
    }

    if (memInfo && memInfo.capacity > 0) {
      const bytesPerGB = 1024 * 1024 * 1024;
      const usedBytes = Math.max(0, memInfo.capacity - memInfo.availableCapacity);
      memory = {
        percent: Math.round((usedBytes / memInfo.capacity) * 100),
        usedGB: Number((usedBytes / bytesPerGB).toFixed(1)),
        totalGB: Number((memInfo.capacity / bytesPerGB).toFixed(1)),
      };
    }
  }

  const bat = await batteryPromise;

  return JSON.stringify({
    ok: true,
    isExtension: true,
    cpuMemoryPermissionRequired: !hasCpuMemPerm,
    ...(hasCpuMemPerm
      ? {}
      : {
          permissionMessage:
            '尚未授予处理器与内存读取权限，界面已自动在回复下方弹出授权按钮卡片。请简短引导用户点击下方按钮授权即可自动继续；同时可以先告知已读取到的电池与标签页数量。',
        }),
    cpu,
    memory,
    battery: bat
      ? {
          supported: bat.supported,
          percent: Math.round(bat.percent),
          charging: bat.charging,
        }
      : { supported: false },
    tabs: {
      count: tabs.length,
    },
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
  if (call.function.name === 'query_system_status') {
    return executeQuerySystemStatusTool();
  }
  if (call.function.name === 'query_emails') {
    const args = safeParseArgs(call.function.arguments);
    const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : 'all';
    const provider: MailProvider | 'all' =
      rawProvider === 'gmail' || rawProvider === 'outlook' ? rawProvider : 'all';
    const rawFolder = typeof args.folder === 'string' ? args.folder.trim().toLowerCase() : 'inbox';
    const folder: MailFolder =
      rawFolder === 'sent' ||
      rawFolder === 'drafts' ||
      rawFolder === 'starred' ||
      rawFolder === 'trash' ||
      rawFolder === 'spam' ||
      rawFolder === 'all'
        ? rawFolder
        : 'inbox';
    const query = typeof args.query === 'string' ? args.query.trim() : undefined;
    const from = typeof args.from === 'string' ? args.from.trim() : undefined;
    const after = typeof args.after === 'string' ? args.after.trim() : undefined;
    const before = typeof args.before === 'string' ? args.before.trim() : undefined;
    const hasAttachment = typeof args.hasAttachment === 'boolean' ? args.hasAttachment : undefined;
    const unreadOnly = Boolean(args.unreadOnly);
    const maxResults =
      typeof args.maxResults === 'number' && Number.isFinite(args.maxResults)
        ? Math.max(1, Math.min(30, Math.floor(args.maxResults)))
        : 10;

    const result = await queryMailMessages(
      { provider, folder, query, from, after, before, hasAttachment, unreadOnly, maxResults },
      snapshot.mailSettings
    );
    return JSON.stringify({
      ok: result.errors.length === 0 || result.messages.length > 0,
      folder,
      count: result.messages.length,
      messages: result.messages.map((m) => ({
        id: m.id,
        provider: m.provider,
        ...(m.threadId ? { threadId: m.threadId } : {}),
        subject: m.subject,
        from: m.from,
        fromEmail: m.fromEmail,
        snippet: m.snippet,
        date: m.date,
        unread: m.unread,
      })),
      ...(result.errors.length > 0 ? { errors: result.errors } : {}),
    });
  }
  if (call.function.name === 'read_email') {
    const args = safeParseArgs(call.function.arguments);
    const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : '';
    const provider: MailProvider | null =
      rawProvider === 'gmail' || rawProvider === 'outlook' ? rawProvider : null;
    const messageId = typeof args.messageId === 'string' ? args.messageId.trim() : '';
    if (!provider || !messageId) {
      return JSON.stringify({
        ok: false,
        reason: 'invalid_args',
        message: 'provider (gmail|outlook) and messageId are required',
      });
    }
    try {
      const detail = await readMailMessage(provider, messageId, snapshot.mailSettings);
      return JSON.stringify({
        ok: true,
        email: {
          id: detail.id,
          provider: detail.provider,
          ...(detail.threadId ? { threadId: detail.threadId } : {}),
          subject: detail.subject,
          from: detail.from,
          fromEmail: detail.fromEmail,
          to: detail.to,
          ...(detail.cc ? { cc: detail.cc } : {}),
          date: detail.date,
          unread: detail.unread,
          bodyText: detail.bodyText,
          truncated: detail.truncated,
          ...(detail.attachments?.length ? { attachments: detail.attachments } : {}),
        },
      });
    } catch (err) {
      return JSON.stringify({
        ok: false,
        reason: 'read_failed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
  if (call.function.name === 'read_thread') {
    const args = safeParseArgs(call.function.arguments);
    const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : '';
    const provider: MailProvider | null =
      rawProvider === 'gmail' || rawProvider === 'outlook' ? rawProvider : null;
    const threadId = typeof args.threadId === 'string' ? args.threadId.trim() : '';
    if (!provider || !threadId) {
      return JSON.stringify({
        ok: false,
        reason: 'invalid_args',
        message: 'provider (gmail|outlook) and threadId are required',
      });
    }
    try {
      const thread = await readMailThread(provider, threadId, snapshot.mailSettings);
      return JSON.stringify({
        ok: true,
        thread,
      });
    } catch (err) {
      return JSON.stringify({
        ok: false,
        reason: 'read_thread_failed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
  if (call.function.name === 'list_mail_folders') {
    const args = safeParseArgs(call.function.arguments);
    const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : 'all';
    const provider: MailProvider | 'all' =
      rawProvider === 'gmail' || rawProvider === 'outlook' ? rawProvider : 'all';
    const res = await listMailFolders(provider, snapshot.mailSettings);
    return JSON.stringify({
      ok: res.errors.length === 0 || res.folders.length > 0,
      count: res.folders.length,
      folders: res.folders,
      ...(res.errors.length > 0 ? { errors: res.errors } : {}),
    });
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
      const view = typeof args.view === 'string' ? args.view.trim() : 'all';
      const priority = typeof args.priority === 'string' ? args.priority.trim() : '';
      const flaggedFilter = typeof args.flagged === 'boolean' ? args.flagged : undefined;
      const dueFrom = normalizeDateString(args.dueFrom, '');
      const dueTo = normalizeDateString(args.dueTo, '');
      const includeCompleted = Boolean(args.includeCompleted);
      const listMap = new Map(snapshot.todoLists.map((l) => [l.id, l.name]));
      const childCountMap = new Map<string, number>();
      for (const t of snapshot.todos) {
        if (t.parentId) {
          childCountMap.set(t.parentId, (childCountMap.get(t.parentId) ?? 0) + 1);
        }
      }

      const filterTodo = (t: TodoItem, isHistory = false) => {
        if (listId && t.listId !== listId) return false;
        if (keyword) {
          const hay = `${t.title} ${t.text ?? ''}`.toLowerCase();
          if (!hay.includes(keyword)) return false;
        }
        if (priority && (t.priority ?? 'none') !== priority) return false;
        if (flaggedFilter !== undefined && Boolean(t.flagged) !== flaggedFilter) return false;
        if (dueFrom && (!t.dueDate || t.dueDate < dueFrom)) return false;
        if (dueTo && (!t.dueDate || t.dueDate > dueTo)) return false;
        if (!isHistory) {
          if (view === 'today' && (!t.dueDate || t.dueDate > todayKey)) return false;
          if (view === 'overdue' && !isTodoOverdue(t, now)) return false;
          if (view === 'scheduled' && !t.dueDate) return false;
          if (view === 'flagged' && !t.flagged) return false;
        }
        return true;
      };

      const items = snapshot.todos
        .filter((t) => filterTodo(t, false))
        .slice(0, 40)
        .map((t) => ({
          id: t.id,
          title: t.title,
          notes: t.text ?? '',
          listId: t.listId ?? '',
          list: listMap.get(t.listId ?? '') ?? t.listId ?? '',
          parentId: t.parentId ?? null,
          childCount: childCountMap.get(t.id) ?? 0,
          dueDate: t.dueDate ?? null,
          dueTime: t.dueTime ?? null,
          isOverdue: isTodoOverdue(t, now),
          repeat: t.repeat ?? 'none',
          priority: t.priority ?? 'none',
          flagged: Boolean(t.flagged),
          icon: t.icon ?? null,
          color: t.color ?? null,
        }));

      const counts = computeTodoCounts(snapshot.todos, snapshot.todoLists, todayKey);
      const lists = snapshot.todoLists.map((l) => ({
        id: l.id,
        name: l.name,
        color: l.color,
        icon: l.icon,
      }));

      if (!includeCompleted) {
        return JSON.stringify({ count: items.length, counts, lists, todos: items });
      }

      const completedTodos = (snapshot.todosHistory ?? [])
        .filter((t) => filterTodo(t, true))
        .slice(0, 30)
        .map((t) => ({
          id: t.id,
          title: t.title,
          listId: t.listId ?? '',
          list: listMap.get(t.listId ?? '') ?? t.listId ?? '',
          dateCompleted: t.dateCompleted ?? null,
        }));

      return JSON.stringify({
        count: items.length,
        counts,
        lists,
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

    case 'query_library': {
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const category = typeof args.category === 'string' ? args.category.trim().toLowerCase() : '';
      const limit =
        typeof args.limit === 'number' && Number.isFinite(args.limit) && args.limit > 0
          ? Math.min(100, Math.max(1, Math.floor(args.limit)))
          : 40;
      const all = snapshot.libraryEntries ?? [];

      const categoryMap = new Map<string, { categoryId: string; categoryTitle: string; count: number }>();
      for (const entry of all) {
        const existing = categoryMap.get(entry.categoryId);
        if (existing) {
          existing.count += 1;
        } else {
          categoryMap.set(entry.categoryId, {
            categoryId: entry.categoryId,
            categoryTitle: entry.categoryTitle,
            count: 1,
          });
        }
      }

      const matched = all.filter((entry) => {
        if (category) {
          const catHit =
            entry.categoryId.toLowerCase() === category ||
            entry.categoryTitle.toLowerCase().includes(category);
          if (!catHit) return false;
        }
        if (keyword) {
          const hay = `${entry.title} ${entry.url} ${entry.categoryTitle} ${entry.categoryId}`.toLowerCase();
          if (!hay.includes(keyword)) return false;
        }
        return true;
      });

      return JSON.stringify({
        total: all.length,
        matchedCount: matched.length,
        categories: Array.from(categoryMap.values()),
        entries: matched.slice(0, limit).map((e) => ({
          id: e.id,
          title: e.title,
          url: e.url,
          categoryId: e.categoryId,
          categoryTitle: e.categoryTitle,
          source: e.source,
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
