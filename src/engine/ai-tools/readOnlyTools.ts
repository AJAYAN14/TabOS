import type {
  CalendarRepeat,
  RssFeedItem,
  SavedWeatherCity,
  TodoItem,
  WeatherWidgetData,
} from '../../types';
import { addDaysToDateKey, getLunarDateInfo, getOccurrencesForDate, parseTimeMinutes } from '../calendar';
import {
  collectRegionalHolidaySpans,
  fetchCnHolidaysForYear,
  getCnOfficialHolidayDaysForYear,
  mergeCnHolidayDaysToSpans,
  resolveHolidayRegion,
  shouldFetchCnHolidayYear,
} from '../holidays';
import { computeTodoCounts, getLocalDateKey, isTodoOverdue } from '../todo';
import { isHabitScheduledToday } from '../habits';
import { extractChecklistItems, extractNoteTitleAndPreview } from '../noteMarkdown';
import {
  ALL_NOTES_FOLDER_ID,
  DEFAULT_NOTE_FOLDER_ID,
  TRASH_FOLDER_ID,
  getNoteCreatedTime,
  getNoteFolderId,
  getNoteTime,
  isNoteDeleted,
  noteHasAttachment,
  noteHasChecklist,
  noteHasTable,
  noteToMarkdown,
} from '../../components/modals/notepad/notesUtils';
import { loadImageFromDB } from '../../platform/storage';
import type { AiToolCall } from '../../platform/ai';
import {
  canFetchAutoWeatherSilently,
  fetchWeatherSnapshot,
  searchWeatherCities,
} from '../../platform/weather';
import { fetchRssFeed } from '../../platform/rss';
import {
  flattenBookmarkTree,
  getBrowserBookmarkTree,
  getSystemBatteryInfo,
  getSystemCpuInfo,
  getSystemMemoryInfo,
  hasOptionalPermissions,
  isExtensionEnv,
  queryBrowserHistory,
  queryBrowserTabs,
  type SystemCpuUsageSnapshot,
} from '../../platform/browser';
import {
  listGmailSenderFilters,
  listMailFolders,
  queryMailMessages,
  readMailMessage,
  readMailThread,
} from '../../platform/mail/service';
import { MailServiceError, type MailFolder, type MailProvider } from '../../platform/mail/types';
import type {
  AiHolidayCacheUpdateEvent,
  AiRssUpdateEvent,
  AiWeatherUpdateEvent,
  AiWorkspaceSnapshot,
} from './types';
import {
  WORLD_CLOCK_CITIES,
  convertTimeBetweenZones,
  estimateSunriseSunset,
  findWorldClockCity,
  formatHourDiffText,
  formatUtcOffsetLabel,
  getLocalTimeZone,
  getZoneUtcOffsetMinutes,
  getZonedClockParts,
  isNightBySun,
  resolveWorldClockCityInput,
} from '../worldClock';
import {
  type BMIStandard,
  calculateBMI,
  calculateMortgage,
  calculateRegionTax,
  convertRadix,
  convertUnit,
  evaluateExpression,
  EXTENDED_UNIT_DEFINITIONS,
  type ExtendedUnitCategory,
  formatCalcNumber,
  type MortgageRepayMode,
  numberToChineseRMB,
  numberToEnglishWords,
  type RadixBase,
  type TaxRegion,
} from '../calculator';
import {
  fetchCurrencyRates,
  formatRateUpdateDate,
  getFallbackRates,
  SUPPORTED_CURRENCIES,
} from '../../platform/currency';
import {
  expandCountdownEntries,
  formatDateOffset,
  normalizeDateString,
  normalizeTimeString,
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
    if (widget.locationMode === 'auto') {
      const hasRealCoord = Boolean(widget.cached?.coord && !widget.cached.isFallbackLocation);
      const allowed = await canFetchAutoWeatherSilently(hasRealCoord);
      if (!allowed) {
        if (widget.cached?.temp) {
          return serializeWeatherSnapshot(widget.cached, nowMs, {
            source: 'widget',
            refreshed: false,
            warning: '未获得定位授权且无真实缓存坐标，当前返回本地缓存数据',
          });
        }
        return JSON.stringify({
          ok: false,
          reason: 'geolocation_permission_required',
          message: '当前未授予浏览器定位权限，请先在天气小组件授权定位或在查询中指定城市名称',
        });
      }
    }
    try {
      const fresh = await fetchWeatherSnapshot({
        locationMode: widget.locationMode,
        customLocationId: widget.customLocationId,
        customLocationName: widget.customLocationName,
        apiHost: creds.apiHost,
        apiKey: creds.apiKey,
        coord: widget.cached?.coord,
        existingClimate: widget.cached?.climateAverages,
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
        existingClimate: saved.cached?.climateAverages,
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

    const allowed = await canFetchAutoWeatherSilently(false);
    if (!allowed) {
      return JSON.stringify({
        ok: false,
        reason: 'geolocation_permission_required',
        message: '当前未授予浏览器定位权限，请先指定要查询的城市名称',
      });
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

async function executeQueryBrowserHistoryTool(
  args: Record<string, unknown>
): Promise<string> {
  if (!isExtensionEnv()) {
    return JSON.stringify({
      ok: false,
      reason: 'not_extension',
      message: '当前为 Web 预览环境，无法读取浏览器访问历史（请在 Chrome 扩展中使用）',
    });
  }
  const canRead = await hasOptionalPermissions(['history']);
  if (!canRead) {
    return JSON.stringify({
      ok: false,
      reason: 'permission_required',
      message:
        '尚未授予浏览器历史记录读取权限，界面已自动在回复下方弹出授权按钮卡片。请简短引导用户直接点击下方按钮授权即可自动继续。',
    });
  }

  const keyword = typeof args.keyword === 'string' ? args.keyword.trim() : '';
  const rawRange = typeof args.range === 'string' ? args.range : 'week';
  const range =
    rawRange === 'today' || rawRange === 'yesterday' || rawRange === 'week' || rawRange === 'all'
      ? rawRange
      : 'week';
  const sortBy = args.sortBy === 'frequent' ? 'frequent' : 'recent';
  const rawLimit =
    typeof args.limit === 'number' && Number.isFinite(args.limit) && args.limit > 0
      ? Math.floor(args.limit)
      : 20;
  const limit = Math.min(100, Math.max(1, rawLimit));

  const entries = await queryBrowserHistory({
    query: keyword,
    range,
    sortBy,
    maxResults: Math.max(limit, 50),
  });

  const items = entries.slice(0, limit).map((entry) => ({
    title: entry.title,
    url: entry.url,
    lastVisitTime: entry.lastVisitTime,
    visitCount: entry.visitCount,
  }));

  return JSON.stringify({
    ok: true,
    range,
    sortBy,
    matchedCount: entries.length,
    items,
  });
}

async function executeQueryBrowserTabsTool(
  args: Record<string, unknown>
): Promise<string> {
  if (!isExtensionEnv()) {
    return JSON.stringify({
      ok: false,
      reason: 'not_extension',
      message: '当前为 Web 预览环境，无法读取已打开的标签页（请在 Chrome 扩展中使用）',
    });
  }

  const scope = args.scope === 'current' ? 'current' : 'all';
  const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
  const rawLimit =
    typeof args.limit === 'number' && Number.isFinite(args.limit) && args.limit > 0
      ? Math.floor(args.limit)
      : 30;
  const limit = Math.min(100, Math.max(1, rawLimit));

  const tabs = await queryBrowserTabs(scope);
  const filtered = keyword
    ? tabs.filter(
        (t) =>
          t.title.toLowerCase().includes(keyword) ||
          t.url.toLowerCase().includes(keyword)
      )
    : tabs;

  return JSON.stringify({
    ok: true,
    scope,
    total: tabs.length,
    matchedCount: filtered.length,
    items: filtered.slice(0, limit).map((t) => ({
      id: t.id,
      windowId: t.windowId,
      title: t.title,
      url: t.url,
      active: t.active,
    })),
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

async function executeQueryHolidaysTool(
  args: Record<string, unknown>,
  snapshot: AiWorkspaceSnapshot,
  now: Date,
  onHolidaysUpdated?: (event: AiHolidayCacheUpdateEvent) => void
): Promise<string> {
  const rawYear = typeof args.year === 'number' && Number.isFinite(args.year)
    ? Math.trunc(args.year)
    : now.getFullYear();
  const year = Math.max(2007, Math.min(2100, rawYear));
  const holidayName =
    typeof args.holidayName === 'string' ? args.holidayName.trim().toLowerCase() : '';
  const onlyWorkdays = Boolean(args.onlyWorkdays);
  const forceRefresh = Boolean(args.refresh);
  const nowMs = now.getTime();

  const region = onlyWorkdays
    ? 'cn'
    : resolveHolidayRegion(snapshot.calendarPrefs?.holidayRegion, snapshot.lang);

  if (region !== 'cn') {
    const startDate = new Date(year, 0, 1);
    const endDate = new Date(year, 11, 31);
    const spans = collectRegionalHolidaySpans(
      [
        {
          date: startDate,
          dateKey: `${year}-01-01`,
          year,
          month: 0,
          day: 1,
          isCurrentMonth: true,
          isToday: false,
          isWeekend: false,
          lunar: getLunarDateInfo(startDate),
        },
        {
          date: endDate,
          dateKey: `${year}-12-31`,
          year,
          month: 11,
          day: 31,
          isCurrentMonth: true,
          isToday: false,
          isWeekend: false,
          lunar: getLunarDateInfo(endDate),
        },
      ],
      region,
      snapshot.lang,
      snapshot.calendarPrefs?.cachedCnHolidays
    ).filter((sp) => !holidayName || sp.title.toLowerCase().includes(holidayName));

    return JSON.stringify({
      ok: true,
      region,
      year,
      source: 'builtin',
      hasWorkdayAdjustments: false,
      holidays: spans.map((sp) => ({
        name: sp.title,
        startDate: sp.startDate,
        endDate: sp.endDate,
      })),
      workdays: [],
    });
  }

  let cachedMap = snapshot.calendarPrefs?.cachedCnHolidays;
  let refreshed = false;
  let syncAttempted = false;

  const currentLocal = getCnOfficialHolidayDaysForYear(year, cachedMap);
  const needsFetch =
    forceRefresh || shouldFetchCnHolidayYear(year, cachedMap, nowMs);

  if (needsFetch) {
    syncAttempted = true;
    const fetchedDays = await fetchCnHolidaysForYear(year);
    if (fetchedDays && fetchedDays.length > 0) {
      const cache = { days: fetchedDays, fetchedAt: nowMs };
      cachedMap = { ...(cachedMap ?? {}), [String(year)]: cache };
      refreshed = true;
      onHolidaysUpdated?.({ year, cache });
    }
  }

  const resolved = refreshed
    ? getCnOfficialHolidayDaysForYear(year, cachedMap)
    : currentLocal;

  const matchedDays = resolved.days.filter(
    (d) => !holidayName || d.name.toLowerCase().includes(holidayName)
  );

  const workdayEntries = matchedDays
    .filter((d) => !d.isOffDay)
    .map((d) => ({
      name: d.name,
      date: d.date,
    }));

  const offDayEntries = onlyWorkdays
    ? []
    : mergeCnHolidayDaysToSpans(matchedDays.filter((d) => d.isOffDay)).map((sp) => ({
        name: sp.title.replace(/\s*\(休\)$/, ''),
        startDate: sp.startDate,
        endDate: sp.endDate,
      }));

  const hasWorkdayAdjustments = resolved.days.some((d) => !d.isOffDay);

  let note: string | undefined;
  if (resolved.source === 'none') {
    note = syncAttempted
      ? `暂无 ${year} 年节假日数据，联网同步官方 holiday-cn 数据也未成功。`
      : `暂无 ${year} 年节假日数据。`;
  } else if (resolved.source === 'builtin' && !hasWorkdayAdjustments) {
    note = `当前仅读取到内置的 ${year} 年基础放假表，未包含官方调休补班日期${
      syncAttempted ? '（联网同步官方 holiday-cn 暂未获取到）' : ''
    }，请如实说明无法确认调休补班，切勿自行猜测。`;
  } else if (resolved.source === 'synced' && !hasWorkdayAdjustments) {
    note = `已同步 ${year} 年官方数据，该年度暂无标记为调休补班的日期。`;
  }

  return JSON.stringify({
    ok: resolved.source !== 'none',
    region: 'cn',
    year,
    source: resolved.source,
    refreshed,
    ...(resolved.fetchedAt ? { syncedAt: new Date(resolved.fetchedAt).toISOString() } : {}),
    hasWorkdayAdjustments,
    offDaySpans: offDayEntries,
    workdays: workdayEntries,
    ...(note ? { note } : {}),
  });
}

export async function executeReadOnlyToolAsync(
  call: AiToolCall,
  snapshot: AiWorkspaceSnapshot,
  now: Date = new Date(),
  onWeatherUpdated?: (event: AiWeatherUpdateEvent) => void,
  onRssUpdated?: (event: AiRssUpdateEvent) => void,
  onHolidaysUpdated?: (event: AiHolidayCacheUpdateEvent) => void
): Promise<string> {
  if (call.function.name === 'query_holidays') {
    return executeQueryHolidaysTool(
      safeParseArgs(call.function.arguments),
      snapshot,
      now,
      onHolidaysUpdated
    );
  }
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
  if (call.function.name === 'query_browser_history') {
    return executeQueryBrowserHistoryTool(safeParseArgs(call.function.arguments));
  }
  if (call.function.name === 'query_browser_tabs') {
    return executeQueryBrowserTabsTool(safeParseArgs(call.function.arguments));
  }
  if (call.function.name === 'query_system_status') {
    return executeQuerySystemStatusTool();
  }
  if (call.function.name === 'read_note_attachment') {
    const args = safeParseArgs(call.function.arguments);
    const noteId = typeof args.noteId === 'string' ? args.noteId.trim() : '';
    const attachmentId = typeof args.attachmentId === 'string' ? args.attachmentId.trim() : '';
    if (!noteId || !attachmentId) {
      return JSON.stringify({ ok: false, error: 'noteId and attachmentId are required' });
    }
    const note = snapshot.notes.find((n) => n.id === noteId);
    const att = note?.attachments?.find((a) => a.id === attachmentId);
    if (!note || !att) {
      return JSON.stringify({ ok: false, error: '未找到对应的备忘录或附件' });
    }
    const dataUrl = await loadImageFromDB(att.id);
    if (!dataUrl) {
      return JSON.stringify({ ok: false, error: '本地存储中未找到该附件内容' });
    }
    const isImage = att.mimeType.startsWith('image/');
    if (isImage) {
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      return JSON.stringify({
        ok: true,
        kind: 'image',
        noteId: note.id,
        attachment: { id: att.id, name: att.name, mimeType: att.mimeType, size: att.size },
        ...(match ? { imageMimeType: match[1], imageBase64Length: match[2].length } : {}),
        message: '已定位本地图片附件。若当前模型支持视觉识别，系统已将图片附加到上下文供分析。',
      });
    }
    const isTextLike =
      att.mimeType.startsWith('text/') ||
      att.mimeType === 'application/json' ||
      /\.(txt|md|markdown|json|csv|xml|yaml|yml|log|ts|tsx|js|jsx|css|html)$/i.test(att.name);
    if (isTextLike) {
      try {
        const commaIdx = dataUrl.indexOf(',');
        const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        const decoded = new TextDecoder('utf-8').decode(bytes);
        const maxChars = 8000;
        return JSON.stringify({
          ok: true,
          kind: 'text',
          noteId: note.id,
          attachment: { id: att.id, name: att.name, mimeType: att.mimeType, size: att.size },
          content: decoded.slice(0, maxChars),
          truncated: decoded.length > maxChars,
        });
      } catch {
        return JSON.stringify({
          ok: false,
          error: '文本附件解码失败',
          attachment: { id: att.id, name: att.name, mimeType: att.mimeType, size: att.size },
        });
      }
    }
    return JSON.stringify({
      ok: true,
      kind: 'binary',
      noteId: note.id,
      attachment: { id: att.id, name: att.name, mimeType: att.mimeType, size: att.size },
      message: '该附件为二进制文件，暂仅提供元信息预览。',
    });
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
          ...(detail.unsubscribe ? { unsubscribe: detail.unsubscribe } : {}),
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
  if (call.function.name === 'list_mail_filters') {
    try {
      const filters = await listGmailSenderFilters(snapshot.mailSettings);
      return JSON.stringify({
        ok: true,
        count: filters.length,
        filters,
      });
    } catch (err) {
      if (err instanceof MailServiceError && err.code === 'SCOPE_MISSING') {
        return JSON.stringify({
          ok: false,
          reason: 'scope_missing',
          message: err.message,
        });
      }
      return JSON.stringify({
        ok: false,
        reason: 'list_filters_failed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
  if (call.function.name === 'convert_calculator_currency') {
    const args = safeParseArgs(call.function.arguments);
    const amount =
      typeof args.amount === 'number' && Number.isFinite(args.amount) ? args.amount : 1;
    const from =
      typeof args.from === 'string' && args.from.trim() ? args.from.trim().toUpperCase() : 'USD';
    const to =
      typeof args.to === 'string' && args.to.trim() ? args.to.trim().toUpperCase() : 'CNY';
    const forceRefresh = Boolean(args.forceRefresh);
    const listSupported = Boolean(args.listSupported);

    const rateInfo = await fetchCurrencyRates(from, forceRefresh);
    const targetRate = rateInfo.rates[to];
    if (typeof targetRate !== 'number' || !Number.isFinite(targetRate)) {
      return JSON.stringify({
        ok: false,
        error: 'unsupported_currency',
        from,
        to,
        supportedCurrencies: SUPPORTED_CURRENCIES,
      });
    }
    const converted = amount * targetRate;
    return JSON.stringify({
      ok: true,
      amount,
      from,
      to,
      rate: targetRate,
      result: converted,
      formatted: formatCalcNumber(converted),
      isOfflineFallback: rateInfo.isOfflineFallback,
      updatedAt: formatRateUpdateDate(rateInfo, snapshot.lang),
      ...(listSupported ? { supportedCurrencies: SUPPORTED_CURRENCIES } : {}),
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
      const includeHidden = Boolean(args.includeHidden);
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const rawCalFilter =
        typeof args.calendarId === 'string' ? args.calendarId.trim().toLowerCase() : '';
      const matchedCalendar = rawCalFilter
        ? snapshot.calendars.find(
            (c) =>
              c.id.toLowerCase() === rawCalFilter ||
              c.name.toLowerCase() === rawCalFilter ||
              c.name.toLowerCase().includes(rawCalFilter)
          )
        : undefined;
      const calMap = new Map(snapshot.calendars.map((c) => [c.id, c.name]));

      const expandedEvents: Array<{
        id: string;
        title: string;
        calendarId: string;
        calendar: string;
        startDate: string;
        endDate: string;
        allDay: boolean;
        startTime: string | null;
        endTime: string | null;
        repeat: CalendarRepeat;
        repeatUntil?: string;
        excludedDates?: string[];
        sourceTodoId?: string;
        location?: string;
        url?: string;
        attachments?: Array<{ id: string; name: string; size: number; type: string }>;
        travelTimeMinutes?: number;
        alertMinutes?: number | null;
        status: 'busy' | 'free';
        notes: string;
      }> = [];
      const seenSingleEventIds = new Set<string>();
      const conflicts: Array<{
        dateKey: string;
        eventA: { id: string; title: string; startTime: string; endTime: string };
        eventB: { id: string; title: string; startTime: string; endTime: string };
      }> = [];
      const seenConflictKeys = new Set<string>();
      let allDayCount = 0;
      let timedCount = 0;
      let busyEventCount = 0;
      let totalDurationMinutes = 0;

      const formatMins = (mins: number) => {
        const clamped = Math.max(0, Math.min(24 * 60, Math.round(mins)));
        return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
      };

      const maxSpanDays = 366;
      const offset =
        typeof args.offset === 'number' && Number.isFinite(args.offset) && args.offset >= 0
          ? Math.floor(args.offset)
          : 0;
      const limit =
        typeof args.limit === 'number' && Number.isFinite(args.limit) && args.limit > 0
          ? Math.min(200, Math.max(1, Math.floor(args.limit)))
          : 60;
      let cursor = startDate;

      for (let step = 0; step <= maxSpanDays && cursor <= endDate; step += 1) {
        const dayOccurrences = getOccurrencesForDate(
          cursor,
          snapshot.calendarEvents,
          snapshot.calendars,
          { includeHiddenCalendars: includeHidden }
        ).filter((occ) => {
          if (rawCalFilter) {
            if (matchedCalendar) {
              if (occ.event.calendarId !== matchedCalendar.id) return false;
            } else {
              return false;
            }
          }
          if (keyword) {
            const hay = `${occ.event.title} ${occ.event.location ?? ''} ${occ.event.notes ?? ''}`.toLowerCase();
            if (!hay.includes(keyword)) return false;
          }
          return true;
        });

        const busyTimed = dayOccurrences
          .filter((occ) => !occ.allDay && (occ.event.status ?? 'busy') !== 'free')
          .sort((a, b) => a.startMinutes - b.startMinutes);
        for (let i = 0; i < busyTimed.length; i += 1) {
          for (let j = i + 1; j < busyTimed.length; j += 1) {
            const a = busyTimed[i];
            const b = busyTimed[j];
            if (b.startMinutes < a.endMinutes) {
              const pairIds = [a.event.id, b.event.id].sort().join(':');
              const cKey = `${cursor}:${pairIds}`;
              if (!seenConflictKeys.has(cKey)) {
                seenConflictKeys.add(cKey);
                conflicts.push({
                  dateKey: cursor,
                  eventA: {
                    id: a.event.id,
                    title: a.event.title,
                    startTime: formatMins(a.startMinutes),
                    endTime: formatMins(a.endMinutes),
                  },
                  eventB: {
                    id: b.event.id,
                    title: b.event.title,
                    startTime: formatMins(b.startMinutes),
                    endTime: formatMins(b.endMinutes),
                  },
                });
              }
            } else {
              break;
            }
          }
        }

        for (const occ of dayOccurrences) {
          const ev = occ.event;
          const repeat = ev.repeat ?? 'none';
          const status: 'busy' | 'free' = ev.status === 'free' ? 'free' : 'busy';
          if (occ.allDay) {
            allDayCount += 1;
          } else {
            timedCount += 1;
            totalDurationMinutes += Math.max(0, occ.endMinutes - occ.startMinutes);
          }
          if (status === 'busy') busyEventCount += 1;

          const pushEvent = (evStartDate: string, evEndDate: string) => {
            expandedEvents.push({
              id: ev.id,
              title: ev.title,
              calendarId: ev.calendarId,
              calendar: calMap.get(ev.calendarId) ?? ev.calendarId,
              startDate: evStartDate,
              endDate: evEndDate,
              allDay: ev.allDay,
              startTime: ev.startTime ?? null,
              endTime: ev.endTime ?? null,
              repeat,
              ...(ev.repeatUntil ? { repeatUntil: ev.repeatUntil } : {}),
              ...(ev.excludedDates && ev.excludedDates.length > 0
                ? { excludedDates: ev.excludedDates }
                : {}),
              ...(ev.sourceTodoId ? { sourceTodoId: ev.sourceTodoId } : {}),
              ...(ev.location ? { location: ev.location } : {}),
              ...(ev.url ? { url: ev.url } : {}),
              ...(ev.attachments && ev.attachments.length > 0
                ? {
                    attachments: ev.attachments.map((att) => ({
                      id: att.id,
                      name: att.name,
                      size: att.size,
                      type: att.type,
                    })),
                  }
                : {}),
              ...(ev.travelTimeMinutes !== undefined
                ? { travelTimeMinutes: ev.travelTimeMinutes }
                : {}),
              ...(ev.alertMinutes !== undefined ? { alertMinutes: ev.alertMinutes } : {}),
              status,
              notes: ev.notes ?? '',
            });
          };

          if (repeat === 'none') {
            if (seenSingleEventIds.has(ev.id)) continue;
            seenSingleEventIds.add(ev.id);
            pushEvent(ev.startDate, ev.endDate);
          } else {
            if (occ.isContinuation && cursor > startDate) continue;
            pushEvent(cursor, cursor);
          }
        }
        cursor = addDaysToDateKey(cursor, 1);
      }

      const events = expandedEvents.slice(offset, offset + limit);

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

      const region = resolveHolidayRegion(snapshot.calendarPrefs?.holidayRegion, snapshot.lang);
      const startYear = Number(startDate.slice(0, 4));
      const endYear = Number(endDate.slice(0, 4));
      const holidays: Array<{
        date: string;
        name: string;
        isOffDay: boolean;
      }> = [];
      let holidaySource: 'synced' | 'builtin' | 'none' = 'none';
      if (region === 'cn') {
        for (let y = startYear; y <= endYear; y += 1) {
          const resolved = getCnOfficialHolidayDaysForYear(y, snapshot.calendarPrefs?.cachedCnHolidays);
          if (resolved.source === 'synced') holidaySource = 'synced';
          else if (resolved.source === 'builtin' && holidaySource === 'none') holidaySource = 'builtin';
          for (const d of resolved.days) {
            if (d.date >= startDate && d.date <= endDate) {
              holidays.push({ date: d.date, name: d.name, isOffDay: d.isOffDay });
            }
          }
        }
      }

      return JSON.stringify({
        range: { startDate, endDate },
        calendarEvents: events,
        offset,
        limit,
        truncated: offset + events.length < expandedEvents.length,
        hasMore: offset + events.length < expandedEvents.length,
        scheduledTodos,
        stats: {
          eventCount: expandedEvents.length,
          allDayCount,
          timedCount,
          busyEventCount,
          totalDurationMinutes,
          conflictCount: conflicts.length,
        },
        ...(conflicts.length > 0 ? { conflicts: conflicts.slice(0, 15) } : {}),
        ...(holidays.length > 0 ? { holidaySource, holidays } : {}),
      });
    }

    case 'summarize_schedule': {
      const monthStartKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
      const startDate = normalizeDateString(args.startDate, monthStartKey);
      const rawEndDate = normalizeDateString(args.endDate, formatDateOffset(now, 30));
      const endDate = rawEndDate >= startDate ? rawEndDate : startDate;
      const includeHidden = Boolean(args.includeHidden);
      const calMap = new Map(snapshot.calendars.map((c) => [c.id, c.name]));

      let eventCount = 0;
      let allDayCount = 0;
      let timedCount = 0;
      let totalDurationMinutes = 0;
      let conflictCount = 0;
      const byCalendar = new Map<string, { calendarId: string; name: string; count: number; durationMinutes: number }>();
      const byMonth = new Map<string, { month: string; count: number; durationMinutes: number }>();
      const byDay = new Map<string, { dateKey: string; count: number; durationMinutes: number }>();

      let cursor = startDate;
      for (let step = 0; step <= 366 && cursor <= endDate; step += 1) {
        const occs = getOccurrencesForDate(cursor, snapshot.calendarEvents, snapshot.calendars, {
          includeHiddenCalendars: includeHidden,
        });
        const busyTimed = occs
          .filter((occ) => !occ.allDay && (occ.event.status ?? 'busy') !== 'free')
          .sort((a, b) => a.startMinutes - b.startMinutes);
        for (let i = 0; i < busyTimed.length; i += 1) {
          for (let j = i + 1; j < busyTimed.length; j += 1) {
            if (busyTimed[j].startMinutes < busyTimed[i].endMinutes) {
              conflictCount += 1;
            } else {
              break;
            }
          }
        }
        for (const occ of occs) {
          const ev = occ.event;
          const repeat = ev.repeat ?? 'none';
          if (repeat !== 'none' && occ.isContinuation && cursor > startDate) continue;
          const dur = occ.allDay ? 0 : Math.max(0, occ.endMinutes - occ.startMinutes);
          eventCount += 1;
          if (occ.allDay) allDayCount += 1;
          else timedCount += 1;
          totalDurationMinutes += dur;

          const calName = calMap.get(ev.calendarId) ?? ev.calendarId;
          const calRow = byCalendar.get(ev.calendarId) ?? {
            calendarId: ev.calendarId,
            name: calName,
            count: 0,
            durationMinutes: 0,
          };
          calRow.count += 1;
          calRow.durationMinutes += dur;
          byCalendar.set(ev.calendarId, calRow);

          const mKey = cursor.slice(0, 7);
          const mRow = byMonth.get(mKey) ?? { month: mKey, count: 0, durationMinutes: 0 };
          mRow.count += 1;
          mRow.durationMinutes += dur;
          byMonth.set(mKey, mRow);

          const dRow = byDay.get(cursor) ?? { dateKey: cursor, count: 0, durationMinutes: 0 };
          dRow.count += 1;
          dRow.durationMinutes += dur;
          byDay.set(cursor, dRow);
        }
        cursor = addDaysToDateKey(cursor, 1);
      }

      const busiestDays = Array.from(byDay.values())
        .sort((a, b) => b.durationMinutes - a.durationMinutes || b.count - a.count)
        .slice(0, 5);

      return JSON.stringify({
        range: { startDate, endDate },
        eventCount,
        allDayCount,
        timedCount,
        totalDurationMinutes,
        conflictCount,
        byCalendar: Array.from(byCalendar.values()).sort((a, b) => b.count - a.count),
        byMonth: Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month)),
        busiestDays,
      });
    }

    case 'query_calendar_notifications': {
      const statusFilter = typeof args.status === 'string' ? args.status.trim() : 'all';
      const all = snapshot.calendarPrefs?.notifications ?? [];
      const filtered = all.filter((n) => statusFilter === 'all' || n.status === statusFilter);
      return JSON.stringify({
        total: all.length,
        pendingCount: all.filter((n) => n.status === 'pending').length,
        notifications: filtered.slice(0, 50).map((n) => ({
          id: n.id,
          kind: n.kind,
          status: n.status,
          title: n.title,
          dateKey: n.dateKey,
          ...(n.timeText ? { timeText: n.timeText } : {}),
          ...(n.organizer ? { organizer: n.organizer } : {}),
          ...(n.message ? { message: n.message } : {}),
          ...(n.eventId ? { eventId: n.eventId } : {}),
        })),
      });
    }

    case 'find_free_slots': {
      const startDate = normalizeDateString(args.startDate, todayKey);
      const rawEndDate = normalizeDateString(args.endDate, formatDateOffset(now, 6));
      const endDate = rawEndDate >= startDate ? rawEndDate : startDate;
      const minDurationMinutes =
        typeof args.minDurationMinutes === 'number' && Number.isFinite(args.minDurationMinutes)
          ? Math.max(10, Math.min(480, Math.round(args.minDurationMinutes)))
          : 30;
      const rawStartHour =
        typeof args.dayStartHour === 'number' && Number.isFinite(args.dayStartHour)
          ? Math.round(args.dayStartHour)
          : snapshot.calendarPrefs?.dayStartHour ?? 9;
      const rawEndHour =
        typeof args.dayEndHour === 'number' && Number.isFinite(args.dayEndHour)
          ? Math.round(args.dayEndHour)
          : snapshot.calendarPrefs?.dayEndHour ?? 18;
      const dayStartHour = Math.max(0, Math.min(23, rawStartHour));
      const dayEndHour = Math.max(dayStartHour + 1, Math.min(24, rawEndHour));
      const includeTravelTime = args.includeTravelTime !== false;
      const includeTodos = Boolean(args.includeTodos);
      const skipOffDays = Boolean(args.skipOffDays);

      const windowStart = dayStartHour * 60;
      const windowEnd = dayEndHour * 60;
      const region = resolveHolidayRegion(snapshot.calendarPrefs?.holidayRegion, snapshot.lang);
      const offDaySet = new Set<string>();
      const workdaySet = new Set<string>();
      if (region === 'cn') {
        const y0 = Number(startDate.slice(0, 4));
        const y1 = Number(endDate.slice(0, 4));
        for (let y = y0; y <= y1; y += 1) {
          const resolved = getCnOfficialHolidayDaysForYear(y, snapshot.calendarPrefs?.cachedCnHolidays);
          for (const d of resolved.days) {
            if (d.isOffDay) offDaySet.add(d.date);
            else workdaySet.add(d.date);
          }
        }
      }

      const formatMins = (mins: number) => {
        const clamped = Math.max(0, Math.min(24 * 60, Math.round(mins)));
        return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
      };

      const days: Array<{
        dateKey: string;
        isOffDay: boolean;
        isMakeupWorkday: boolean;
        slots: Array<{ startTime: string; endTime: string; durationMinutes: number }>;
        totalFreeMinutes: number;
      }> = [];
      let totalFreeMinutesAll = 0;

      let cursor = startDate;
      for (let step = 0; step <= 91 && cursor <= endDate; step += 1) {
        const parts = cursor.split('-').map(Number);
        const dt = new Date(parts[0], parts[1] - 1, parts[2]);
        const isWeekend = dt.getDay() === 0 || dt.getDay() === 6;
        const isMakeupWorkday = workdaySet.has(cursor);
        const isOffDay = offDaySet.has(cursor) || (isWeekend && !isMakeupWorkday);

        if (skipOffDays && isOffDay) {
          cursor = addDaysToDateKey(cursor, 1);
          continue;
        }

        const intervals: Array<[number, number]> = [];
        const occs = getOccurrencesForDate(cursor, snapshot.calendarEvents, snapshot.calendars);
        for (const occ of occs) {
          if (occ.allDay || occ.event.status === 'free') continue;
          const travel = includeTravelTime ? Math.max(0, occ.event.travelTimeMinutes ?? 0) : 0;
          const s = Math.max(windowStart, occ.startMinutes - travel);
          const e = Math.min(windowEnd, occ.endMinutes);
          if (e > s) intervals.push([s, e]);
        }

        if (includeTodos) {
          const defaultDur = snapshot.calendarPrefs?.defaultDurationMinutes ?? 30;
          for (const td of snapshot.todos) {
            if (td.dueDate !== cursor || !td.dueTime) continue;
            const mins = parseTimeMinutes(td.dueTime);
            if (mins === null) continue;
            const s = Math.max(windowStart, mins);
            const e = Math.min(windowEnd, mins + Math.max(15, defaultDur));
            if (e > s) intervals.push([s, e]);
          }
        }

        intervals.sort((a, b) => a[0] - b[0]);
        const merged: Array<[number, number]> = [];
        for (const iv of intervals) {
          const last = merged[merged.length - 1];
          if (last && iv[0] <= last[1]) {
            last[1] = Math.max(last[1], iv[1]);
          } else {
            merged.push([iv[0], iv[1]]);
          }
        }

        const slots: Array<{ startTime: string; endTime: string; durationMinutes: number }> = [];
        let freeCursor = windowStart;
        for (const [bs, be] of merged) {
          if (bs - freeCursor >= minDurationMinutes) {
            slots.push({
              startTime: formatMins(freeCursor),
              endTime: formatMins(bs),
              durationMinutes: bs - freeCursor,
            });
          }
          freeCursor = Math.max(freeCursor, be);
        }
        if (windowEnd - freeCursor >= minDurationMinutes) {
          slots.push({
            startTime: formatMins(freeCursor),
            endTime: formatMins(windowEnd),
            durationMinutes: windowEnd - freeCursor,
          });
        }

        const dayFree = slots.reduce((sum, s) => sum + s.durationMinutes, 0);
        totalFreeMinutesAll += dayFree;
        days.push({
          dateKey: cursor,
          isOffDay,
          isMakeupWorkday,
          slots,
          totalFreeMinutes: dayFree,
        });
        cursor = addDaysToDateKey(cursor, 1);
      }

      return JSON.stringify({
        range: { startDate, endDate },
        workHours: { startHour: dayStartHour, endHour: dayEndHour },
        minDurationMinutes,
        totalFreeMinutes: totalFreeMinutesAll,
        days,
      });
    }

    case 'query_todos': {
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const listId = typeof args.listId === 'string' ? args.listId.trim() : '';
      const resolvedListId = listId
        ? snapshot.todoLists.find(
            (l) =>
              l.id === listId ||
              l.name.toLowerCase() === listId.toLowerCase() ||
              l.name.toLowerCase().includes(listId.toLowerCase())
          )?.id ?? listId
        : '';
      const view = typeof args.view === 'string' ? args.view.trim() : 'all';
      const priority = typeof args.priority === 'string' ? args.priority.trim() : '';
      const flaggedFilter = typeof args.flagged === 'boolean' ? args.flagged : undefined;
      const dueFrom = normalizeDateString(args.dueFrom, '');
      const dueTo = normalizeDateString(args.dueTo, '');
      const includeCompleted = Boolean(args.includeCompleted);
      const sortBy =
        args.sortBy === 'dueDate' ||
        args.sortBy === 'priority' ||
        args.sortBy === 'created' ||
        args.sortBy === 'title'
          ? args.sortBy
          : 'manual';
      const offset =
        typeof args.offset === 'number' && Number.isFinite(args.offset) && args.offset >= 0
          ? Math.floor(args.offset)
          : 0;
      const limit =
        typeof args.limit === 'number' && Number.isFinite(args.limit) && args.limit > 0
          ? Math.min(200, Math.max(1, Math.floor(args.limit)))
          : 40;
      const listMap = new Map(snapshot.todoLists.map((l) => [l.id, l.name]));
      const childCountMap = new Map<string, number>();
      for (const t of snapshot.todos) {
        if (t.parentId) {
          childCountMap.set(t.parentId, (childCountMap.get(t.parentId) ?? 0) + 1);
        }
      }

      const priorityRank: Record<string, number> = { high: 3, medium: 2, low: 1, none: 0 };

      const filterTodo = (t: TodoItem, isHistory = false) => {
        if (resolvedListId && t.listId !== resolvedListId) return false;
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

      const matchedActive = snapshot.todos.filter((t) => filterTodo(t, false));
      const sortedActive = matchedActive.slice();
      if (sortBy === 'dueDate') {
        sortedActive.sort((a, b) => {
          const ka = a.dueDate ? `${a.dueDate}T${a.dueTime || '23:59'}` : '9999-99-99T99:99';
          const kb = b.dueDate ? `${b.dueDate}T${b.dueTime || '23:59'}` : '9999-99-99T99:99';
          return ka.localeCompare(kb);
        });
      } else if (sortBy === 'priority') {
        sortedActive.sort(
          (a, b) => (priorityRank[b.priority ?? 'none'] ?? 0) - (priorityRank[a.priority ?? 'none'] ?? 0)
        );
      } else if (sortBy === 'created') {
        sortedActive.sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0));
      } else if (sortBy === 'title') {
        sortedActive.sort((a, b) => a.title.localeCompare(b.title));
      }

      const items = sortedActive.slice(offset, offset + limit).map((t) => ({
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
        return JSON.stringify({
          count: items.length,
          totalMatched: sortedActive.length,
          offset,
          limit,
          hasMore: offset + items.length < sortedActive.length,
          counts,
          lists,
          todos: items,
        });
      }

      const matchedHistory = (snapshot.todosHistory ?? []).filter((t) => filterTodo(t, true));
      const completedTodos = matchedHistory.slice(offset, offset + limit).map((t) => ({
        id: t.id,
        title: t.title,
        listId: t.listId ?? '',
        list: listMap.get(t.listId ?? '') ?? t.listId ?? '',
        dateCompleted: t.dateCompleted ?? null,
      }));

      return JSON.stringify({
        count: items.length,
        totalMatched: sortedActive.length,
        offset,
        limit,
        hasMore: offset + items.length < sortedActive.length,
        counts,
        lists,
        todos: items,
        completedCount: completedTodos.length,
        completedTotalMatched: matchedHistory.length,
        completedHasMore: offset + completedTodos.length < matchedHistory.length,
        completedTodos,
      });
    }

    case 'summarize_todos': {
      const listIdFilter = typeof args.listId === 'string' ? args.listId.trim() : '';
      const resolvedListId = listIdFilter
        ? snapshot.todoLists.find(
            (l) =>
              l.id === listIdFilter ||
              l.name.toLowerCase() === listIdFilter.toLowerCase() ||
              l.name.toLowerCase().includes(listIdFilter.toLowerCase())
          )?.id ?? listIdFilter
        : '';
      const scopedActive = resolvedListId
        ? snapshot.todos.filter((t) => (t.listId ?? snapshot.todoLists[0]?.id) === resolvedListId)
        : snapshot.todos;
      const scopedHistory = (snapshot.todosHistory ?? []).filter(
        (t) => !resolvedListId || (t.listId ?? snapshot.todoLists[0]?.id) === resolvedListId
      );

      let overdueCount = 0;
      let dueTodayCount = 0;
      let scheduledCount = 0;
      let unscheduledCount = 0;
      let flaggedCount = 0;
      let repeatCount = 0;
      let subtaskCount = 0;
      const byPriority: Record<'high' | 'medium' | 'low' | 'none', number> = {
        high: 0,
        medium: 0,
        low: 0,
        none: 0,
      };
      const byListCounts = new Map<string, number>();
      const upcoming7Days: Record<string, number> = {};
      for (let i = 0; i < 7; i += 1) {
        upcoming7Days[addDaysToDateKey(todayKey, i)] = 0;
      }

      for (const t of scopedActive) {
        if (isTodoOverdue(t, now)) overdueCount += 1;
        if (t.dueDate === todayKey) dueTodayCount += 1;
        if (t.dueDate) {
          scheduledCount += 1;
          if (t.dueDate in upcoming7Days) {
            upcoming7Days[t.dueDate] += 1;
          }
        } else {
          unscheduledCount += 1;
        }
        if (t.flagged) flaggedCount += 1;
        if (t.repeat && t.repeat !== 'none') repeatCount += 1;
        if (t.parentId) subtaskCount += 1;
        const pKey = (t.priority ?? 'none') as 'high' | 'medium' | 'low' | 'none';
        byPriority[pKey] = (byPriority[pKey] ?? 0) + 1;
        const lid = t.listId ?? snapshot.todoLists[0]?.id ?? '';
        byListCounts.set(lid, (byListCounts.get(lid) ?? 0) + 1);
      }

      const sevenDaysAgoMs = now.getTime() - 7 * 86_400_000;
      const completedLast7Days = scopedHistory.filter(
        (h) => typeof h.dateCompleted === 'number' && h.dateCompleted >= sevenDaysAgoMs
      ).length;

      const byList = snapshot.todoLists
        .filter((l) => !resolvedListId || l.id === resolvedListId)
        .map((l) => ({
          id: l.id,
          name: l.name,
          activeCount: byListCounts.get(l.id) ?? 0,
        }));

      const overdueSamples = scopedActive
        .filter((t) => isTodoOverdue(t, now))
        .slice(0, 10)
        .map((t) => ({ id: t.id, title: t.title, dueDate: t.dueDate, dueTime: t.dueTime ?? null }));

      return JSON.stringify({
        ok: true,
        todayKey,
        scopedListId: resolvedListId || null,
        totalActive: scopedActive.length,
        totalCompleted: scopedHistory.length,
        completedLast7Days,
        overdueCount,
        dueTodayCount,
        scheduledCount,
        unscheduledCount,
        flaggedCount,
        repeatCount,
        subtaskCount,
        byPriority,
        byList,
        upcoming7Days,
        overdueSamples,
      });
    }

    case 'query_notes': {
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const rawFolderFilter = typeof args.folderId === 'string' ? args.folderId.trim() : '';
      const includeDeleted = Boolean(args.includeDeleted) || rawFolderFilter === TRASH_FOLDER_ID;
      const pinnedFilter = typeof args.pinned === 'boolean' ? args.pinned : undefined;
      const hasChecklistFilter =
        typeof args.hasChecklist === 'boolean' ? args.hasChecklist : undefined;
      const hasTableFilter = typeof args.hasTable === 'boolean' ? args.hasTable : undefined;
      const hasAttachmentFilter =
        typeof args.hasAttachment === 'boolean' ? args.hasAttachment : undefined;
      const updatedFrom = normalizeDateString(args.updatedFrom, '');
      const updatedTo = normalizeDateString(args.updatedTo, '');
      const sortBy =
        args.sortBy === 'created' || args.sortBy === 'title' ? args.sortBy : 'modified';
      const limit =
        typeof args.limit === 'number' && Number.isFinite(args.limit) && args.limit > 0
          ? Math.min(50, Math.max(1, Math.floor(args.limit)))
          : 20;

      const folders = snapshot.noteFolders ?? [];
      const folderNameMap = new Map<string, string>();
      folderNameMap.set(DEFAULT_NOTE_FOLDER_ID, '备忘录');
      for (const f of folders) folderNameMap.set(f.id, f.name);

      let resolvedFolderId = '';
      if (rawFolderFilter) {
        if (
          rawFolderFilter === ALL_NOTES_FOLDER_ID ||
          rawFolderFilter === DEFAULT_NOTE_FOLDER_ID ||
          rawFolderFilter === TRASH_FOLDER_ID
        ) {
          resolvedFolderId = rawFolderFilter;
        } else if (rawFolderFilter === '全部' || rawFolderFilter === '全部备忘录') {
          resolvedFolderId = ALL_NOTES_FOLDER_ID;
        } else if (rawFolderFilter === '备忘录' || rawFolderFilter === '默认' || rawFolderFilter === '默认文件夹') {
          resolvedFolderId = DEFAULT_NOTE_FOLDER_ID;
        } else if (rawFolderFilter === '回收站' || rawFolderFilter === '最近删除' || rawFolderFilter === '废纸篓') {
          resolvedFolderId = TRASH_FOLDER_ID;
        } else {
          const lower = rawFolderFilter.toLowerCase();
          const hit =
            folders.find((f) => f.id === rawFolderFilter) ??
            folders.find((f) => f.name.toLowerCase() === lower) ??
            folders.find((f) => f.name.toLowerCase().includes(lower));
          resolvedFolderId = hit ? hit.id : '__not_found__';
        }
      }

      const byFolder: Record<string, number> = {};
      let activeTotal = 0;
      let defaultTotal = 0;
      let trashTotal = 0;
      for (const n of snapshot.notes) {
        if (isNoteDeleted(n)) {
          trashTotal += 1;
          continue;
        }
        activeTotal += 1;
        const fid = getNoteFolderId(n);
        if (fid === DEFAULT_NOTE_FOLDER_ID) defaultTotal += 1;
        else byFolder[fid] = (byFolder[fid] ?? 0) + 1;
      }

      const filtered = snapshot.notes.filter((n) => {
        const deleted = isNoteDeleted(n);
        if (resolvedFolderId === '__not_found__') return false;
        if (resolvedFolderId === TRASH_FOLDER_ID) {
          if (!deleted) return false;
        } else if (deleted && !includeDeleted) {
          return false;
        } else if (
          resolvedFolderId &&
          resolvedFolderId !== ALL_NOTES_FOLDER_ID &&
          !deleted &&
          getNoteFolderId(n) !== resolvedFolderId
        ) {
          return false;
        }

        if (pinnedFilter !== undefined && Boolean(n.pinned) !== pinnedFilter) return false;
        if (hasChecklistFilter !== undefined && noteHasChecklist(n) !== hasChecklistFilter) {
          return false;
        }
        if (hasTableFilter !== undefined && noteHasTable(n) !== hasTableFilter) return false;
        if (hasAttachmentFilter !== undefined && noteHasAttachment(n) !== hasAttachmentFilter) {
          return false;
        }

        if (updatedFrom || updatedTo) {
          const modKey = getLocalDateKey(new Date(getNoteTime(n) || 0));
          if (updatedFrom && modKey < updatedFrom) return false;
          if (updatedTo && modKey > updatedTo) return false;
        }

        if (keyword) {
          const attMatch = (n.attachments ?? []).some((a) =>
            a.name.toLowerCase().includes(keyword)
          );
          if (!n.text.toLowerCase().includes(keyword) && !attMatch) return false;
        }
        return true;
      });

      const sorted = [...filtered].sort((a, b) => {
        if (Boolean(b.pinned) !== Boolean(a.pinned) && resolvedFolderId !== TRASH_FOLDER_ID) {
          return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
        }
        if (sortBy === 'title') {
          return extractNoteTitleAndPreview(a).title.localeCompare(
            extractNoteTitleAndPreview(b).title,
            snapshot.lang
          );
        }
        if (sortBy === 'created') {
          return getNoteCreatedTime(b) - getNoteCreatedTime(a);
        }
        return getNoteTime(b) - getNoteTime(a);
      });

      const notes = sorted.slice(0, limit).map((n) => {
        const summary = extractNoteTitleAndPreview(n);
        const fid = getNoteFolderId(n);
        const checklist = noteHasChecklist(n) ? extractChecklistItems(n) : [];
        return {
          id: n.id,
          title: summary.title,
          preview: n.text.slice(0, 260),
          folderId: fid,
          folderName: isNoteDeleted(n) ? '最近删除' : folderNameMap.get(fid) ?? '备忘录',
          pinned: Boolean(n.pinned),
          deleted: isNoteDeleted(n),
          dateAdded: getNoteCreatedTime(n) || null,
          dateModified: getNoteTime(n) || null,
          hasChecklist: noteHasChecklist(n),
          ...(checklist.length > 0
            ? {
                checklistSummary: {
                  total: checklist.length,
                  checked: checklist.filter((c) => c.checked).length,
                },
              }
            : {}),
          hasTable: noteHasTable(n),
          attachmentCount: n.attachments?.length ?? 0,
        };
      });

      return JSON.stringify({
        count: notes.length,
        totalMatched: filtered.length,
        truncated: filtered.length > limit,
        counts: {
          active: activeTotal,
          defaultFolder: defaultTotal,
          trash: trashTotal,
          byFolder,
        },
        folders: [
          { id: DEFAULT_NOTE_FOLDER_ID, name: '备忘录', count: defaultTotal },
          ...folders.map((f) => ({ id: f.id, name: f.name, count: byFolder[f.id] ?? 0 })),
        ],
        notes,
      });
    }

    case 'read_note': {
      const rawId = typeof args.noteId === 'string' ? args.noteId.trim() : '';
      const rawKeyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const matched =
        (rawId ? snapshot.notes.find((n) => n.id === rawId) : undefined) ??
        (rawKeyword
          ? snapshot.notes.find(
              (n) => !isNoteDeleted(n) && extractNoteTitleAndPreview(n).title.toLowerCase() === rawKeyword
            ) ??
            snapshot.notes.find(
              (n) => !isNoteDeleted(n) && n.text.toLowerCase().includes(rawKeyword)
            ) ??
            snapshot.notes.find((n) => n.text.toLowerCase().includes(rawKeyword))
          : undefined);
      if (!matched) {
        return JSON.stringify({ ok: false, error: '未找到匹配的备忘录' });
      }
      const folders = snapshot.noteFolders ?? [];
      const fid = getNoteFolderId(matched);
      const folderName = isNoteDeleted(matched)
        ? '最近删除'
        : fid === DEFAULT_NOTE_FOLDER_ID
        ? '备忘录'
        : folders.find((f) => f.id === fid)?.name ?? '备忘录';
      const markdown = noteToMarkdown(matched);
      const maxChars = 16000;
      const summary = extractNoteTitleAndPreview(matched);
      const checklistItems = extractChecklistItems(matched);
      return JSON.stringify({
        ok: true,
        note: {
          id: matched.id,
          title: summary.title,
          folderId: fid,
          folderName,
          pinned: Boolean(matched.pinned),
          deleted: isNoteDeleted(matched),
          deletedAt: matched.deletedAt ?? null,
          dateAdded: getNoteCreatedTime(matched) || null,
          dateModified: getNoteTime(matched) || null,
          text: matched.text.slice(0, maxChars),
          markdown: markdown.slice(0, maxChars),
          truncated: matched.text.length > maxChars || markdown.length > maxChars,
          hasChecklist: checklistItems.length > 0,
          checklistItems,
          hasTable: noteHasTable(matched),
          attachments: (matched.attachments ?? []).map((a) => ({
            id: a.id,
            name: a.name,
            mimeType: a.mimeType,
            size: a.size,
            isImage: a.mimeType.startsWith('image/'),
          })),
        },
      });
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
      const carouselWidgetCount = (snapshot.countdownWidgets ?? []).filter(
        (c) => c.data.mode === 'date' && !c.data.pinnedDateId
      ).length;
      const countdowns = expandCountdownEntries(
        snapshot.countdownWidgets ?? [],
        now,
        snapshot.countdownItems
      )
        .filter((entry) => !keyword || entry.title.toLowerCase().includes(keyword))
        .map((entry) => ({
          refId: entry.refId,
          ...(entry.dateItemId ? { dateItemId: entry.dateItemId } : {}),
          title: entry.title,
          mode: entry.mode,
          inStack: entry.inStack,
          ...(entry.desktopDisplay ? { desktopDisplay: entry.desktopDisplay } : {}),
          ...(entry.pinnedRefId ? { pinnedRefId: entry.pinnedRefId } : {}),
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
        carouselWidgetCount,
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

    case 'query_search_history': {
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const rawLimit =
        typeof args.limit === 'number' && Number.isFinite(args.limit) && args.limit > 0
          ? Math.floor(args.limit)
          : 20;
      const limit = Math.min(50, Math.max(1, rawLimit));
      const allHistory = Array.isArray(snapshot.searchHistory) ? snapshot.searchHistory : [];
      const filtered = keyword
        ? allHistory.filter((item) => item.toLowerCase().includes(keyword))
        : allHistory;
      return JSON.stringify({
        ok: true,
        total: allHistory.length,
        matchedCount: filtered.length,
        items: filtered.slice(0, limit),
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

    case 'query_world_clocks': {
      const lang = snapshot.lang;
      const saved = snapshot.worldClockCities ?? [];
      const localTz = getLocalTimeZone();
      const localParts = getZonedClockParts(now, localTz);
      const localUtcOffset = getZoneUtcOffsetMinutes(now, localTz);
      const formatSlotEntry = (slot: { cityId: string; cityLabel: string; timeZone: string }) => {
        const matched = findWorldClockCity(slot);
        const parts = getZonedClockParts(now, slot.timeZone);
        const sun = matched
          ? estimateSunriseSunset(matched.lat, matched.lon, now, slot.timeZone)
          : null;
        const nowMin = parts.hour24 * 60 + parts.minute;
        const utcOffsetMinutes = getZoneUtcOffsetMinutes(now, slot.timeZone);
        const dateStr = `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
        const timeStr = `${String(parts.hour24).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
        const dayText =
          parts.dayDiff > 0
            ? lang === 'en'
              ? 'Tomorrow'
              : '明天'
            : parts.dayDiff < 0
            ? lang === 'en'
              ? 'Yesterday'
              : '昨天'
            : lang === 'en'
            ? 'Today'
            : '今天';
        return {
          cityId: slot.cityId,
          cityLabel: matched ? (lang === 'en' ? matched.enName : matched.zhName) : slot.cityLabel,
          ...(matched ? { enName: matched.enName, zhName: matched.zhName, region: lang === 'en' ? matched.enRegion : matched.zhRegion, code: matched.code } : { isCustom: true }),
          timeZone: slot.timeZone,
          date: dateStr,
          time: timeStr,
          dayDiff: parts.dayDiff,
          offsetMinutesFromLocal: parts.offsetMinutes,
          offsetLabel:
            parts.offsetMinutes === 0
              ? lang === 'en'
                ? 'Same as local'
                : '与本地相同'
              : `${dayText} ${formatHourDiffText(parts.offsetMinutes, lang)}`,
          utcOffsetLabel: formatUtcOffsetLabel(utcOffsetMinutes),
          isNight: isNightBySun(nowMin, sun, parts.isNight),
          sunrise: sun?.sunrise ?? null,
          sunset: sun?.sunset ?? null,
        };
      };

      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const queryCityRaw = typeof args.city === 'string' ? args.city.trim() : '';
      const queryTzRaw = typeof args.timeZone === 'string' ? args.timeZone.trim() : '';

      let instantLookup: ReturnType<typeof formatSlotEntry> | null = null;
      if (queryCityRaw || queryTzRaw) {
        const resolved = resolveWorldClockCityInput(
          { city: queryCityRaw, timeZone: queryTzRaw },
          lang
        );
        if (resolved) {
          instantLookup = formatSlotEntry(resolved.slot);
        }
      }

      const presetMatches = keyword
        ? WORLD_CLOCK_CITIES.filter(
            (c) =>
              c.id.toLowerCase().includes(keyword) ||
              c.zhName.toLowerCase().includes(keyword) ||
              c.enName.toLowerCase().includes(keyword) ||
              c.zhRegion.toLowerCase().includes(keyword) ||
              c.enRegion.toLowerCase().includes(keyword) ||
              c.code.toLowerCase().includes(keyword) ||
              c.timeZone.toLowerCase().includes(keyword)
          ).map((c) => ({
            cityId: c.id,
            zhName: c.zhName,
            enName: c.enName,
            region: lang === 'en' ? c.enRegion : c.zhRegion,
            code: c.code,
            timeZone: c.timeZone,
            alreadySaved: saved.some((s) => s.cityId === c.id),
          }))
        : undefined;

      const widgets = (snapshot.clockWidgets ?? []).map((w) => ({
        refId: w.refId,
        viewType: w.viewType,
        inStack: typeof w.stackIndex === 'number',
        ...(w.cityLabel ? { cityLabel: w.cityLabel } : {}),
        ...(w.timeZone ? { timeZone: w.timeZone } : {}),
        ...(w.cities ? { cities: w.cities } : {}),
      }));

      return JSON.stringify({
        ok: true,
        localTime: {
          timeZone: localTz,
          date: `${String(localParts.year).padStart(4, '0')}-${String(localParts.month).padStart(2, '0')}-${String(localParts.day).padStart(2, '0')}`,
          time: `${String(localParts.hour24).padStart(2, '0')}:${String(localParts.minute).padStart(2, '0')}`,
          utcOffsetLabel: formatUtcOffsetLabel(localUtcOffset),
          timeFormat: snapshot.timeFormat ?? 24,
        },
        count: saved.length,
        cities: saved.map(formatSlotEntry),
        clockWidgets: widgets,
        ...(instantLookup ? { lookup: instantLookup } : {}),
        ...((queryCityRaw || queryTzRaw) && !instantLookup
          ? { lookupError: '未能识别该城市或 IANA 时区，请确认名称或传标准时区（如 Asia/Tokyo）' }
          : {}),
        ...(presetMatches ? { presetMatches } : {}),
      });
    }

    case 'convert_world_time': {
      const lang = snapshot.lang;
      const localTz = getLocalTimeZone();
      const rawSource = typeof args.source === 'string' ? args.source.trim() : 'local';
      let source: { cityId: string; label: string; timeZone: string };
      if (!rawSource || rawSource.toLowerCase() === 'local' || rawSource === '本地') {
        source = {
          cityId: 'local',
          label: lang === 'en' ? 'Local' : '本地时间',
          timeZone: localTz,
        };
      } else {
        const resolvedSource = resolveWorldClockCityInput({ city: rawSource }, lang);
        if (!resolvedSource) {
          return JSON.stringify({
            ok: false,
            error: `未能识别源城市或时区「${rawSource}」`,
          });
        }
        source = {
          cityId: resolvedSource.slot.cityId,
          label: resolvedSource.slot.cityLabel,
          timeZone: resolvedSource.slot.timeZone,
        };
      }

      const defaultDate = getLocalDateKey(now);
      const defaultTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const dateStr = normalizeDateString(args.date, defaultDate);
      const timeStr = normalizeTimeString(args.time, defaultTime);

      const rawTargets = Array.isArray(args.targets)
        ? args.targets.filter((it): it is string => typeof it === 'string' && Boolean(it.trim()))
        : [];
      const unresolvedTargets: string[] = [];
      const resolvedTargets: Array<{
        cityId: string;
        label: string;
        timeZone: string;
        matched?: ReturnType<typeof findWorldClockCity>;
      }> = [];

      if (rawTargets.length > 0) {
        const seen = new Set<string>();
        for (const raw of rawTargets) {
          const t = raw.trim();
          if (t.toLowerCase() === 'local' || t === '本地') {
            if (!seen.has('local')) {
              seen.add('local');
              resolvedTargets.push({
                cityId: 'local',
                label: lang === 'en' ? 'Local' : '本地时间',
                timeZone: localTz,
              });
            }
            continue;
          }
          const hit = resolveWorldClockCityInput({ city: t }, lang);
          if (!hit) {
            unresolvedTargets.push(t);
            continue;
          }
          if (seen.has(hit.slot.cityId)) continue;
          seen.add(hit.slot.cityId);
          resolvedTargets.push({
            cityId: hit.slot.cityId,
            label: hit.slot.cityLabel,
            timeZone: hit.slot.timeZone,
            matched: hit.matched,
          });
        }
      } else {
        for (const slot of snapshot.worldClockCities ?? []) {
          resolvedTargets.push({
            cityId: slot.cityId,
            label: slot.cityLabel,
            timeZone: slot.timeZone,
            matched: findWorldClockCity(slot),
          });
        }
      }

      if (resolvedTargets.length === 0) {
        return JSON.stringify({
          ok: false,
          error:
            unresolvedTargets.length > 0
              ? `未能识别目标城市或时区：${unresolvedTargets.join('、')}`
              : '世界时钟列表为空且未指定目标城市',
        });
      }

      const converted = convertTimeBetweenZones({
        source,
        dateStr,
        timeStr,
        targets: resolvedTargets,
        lang,
      });

      return JSON.stringify({
        ok: true,
        ...converted,
        ...(unresolvedTargets.length > 0 ? { unresolvedTargets } : {}),
      });
    }

    case 'query_calculator': {
      const refFilter = typeof args.refId === 'string' ? args.refId.trim() : '';
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const modeFilter =
        args.mode === 'calc' || args.mode === 'unit' || args.mode === 'currency'
          ? args.mode
          : 'all';
      const rawLimit =
        typeof args.limit === 'number' && Number.isFinite(args.limit) && args.limit > 0
          ? Math.floor(args.limit)
          : 20;
      const limit = Math.min(50, Math.max(1, rawLimit));

      const formatHistory = (history: readonly { id: string; expression: string; result: string; mode: string; createdAt: number }[] | undefined) => {
        const list = history ?? [];
        const filtered = list.filter((item) => {
          if (modeFilter !== 'all' && item.mode !== modeFilter) return false;
          if (keyword) {
            const hay = `${item.expression} ${item.result}`.toLowerCase();
            if (!hay.includes(keyword)) return false;
          }
          return true;
        });
        return {
          totalHistoryCount: list.length,
          matchedHistoryCount: filtered.length,
          history: filtered.slice(0, limit),
        };
      };

      const widgets = (snapshot.calculatorWidgets ?? [])
        .filter((w) => !refFilter || w.refId === refFilter || w.itemId === refFilter)
        .map((w) => ({
          refId: w.refId,
          screenId: w.screenId,
          itemId: w.itemId,
          inStack: typeof w.stackIndex === 'number',
          mode: w.data.mode ?? 'calc',
          scientific: Boolean(w.data.scientific),
          angleUnit: w.data.angleUnit ?? 'deg',
          baseCurrency: w.data.baseCurrency ?? 'USD',
          targetCurrency: w.data.targetCurrency ?? 'CNY',
          unitCategory: w.data.unitCategory ?? 'length',
          activeTool: w.data.activeTool ?? null,
          ...formatHistory(w.data.history),
        }));

      const standalone = snapshot.standaloneCalculatorData
        ? {
            mode: snapshot.standaloneCalculatorData.mode ?? 'calc',
            scientific: Boolean(snapshot.standaloneCalculatorData.scientific),
            angleUnit: snapshot.standaloneCalculatorData.angleUnit ?? 'deg',
            baseCurrency: snapshot.standaloneCalculatorData.baseCurrency ?? 'USD',
            targetCurrency: snapshot.standaloneCalculatorData.targetCurrency ?? 'CNY',
            unitCategory: snapshot.standaloneCalculatorData.unitCategory ?? 'length',
            activeTool: snapshot.standaloneCalculatorData.activeTool ?? null,
            ...formatHistory(snapshot.standaloneCalculatorData.history),
          }
        : null;

      return JSON.stringify({
        ok: true,
        widgetCount: widgets.length,
        widgets,
        standalone,
        hasDesktopWidget: widgets.length > 0,
      });
    }

    case 'evaluate_calculator': {
      const expression = typeof args.expression === 'string' ? args.expression.trim() : '';
      if (!expression) {
        return JSON.stringify({ ok: false, error: 'expression_required' });
      }
      const angleUnit = args.angleUnit === 'rad' ? 'rad' : 'deg';
      const ans = typeof args.ans === 'number' && Number.isFinite(args.ans) ? args.ans : 0;
      const value = evaluateExpression(expression, { angleUnit, ans });
      if (value === null) {
        return JSON.stringify({ ok: false, error: 'invalid_expression', expression });
      }
      return JSON.stringify({
        ok: true,
        expression,
        angleUnit,
        value,
        formatted: formatCalcNumber(value),
      });
    }

    case 'convert_calculator_currency': {
      const amount =
        typeof args.amount === 'number' && Number.isFinite(args.amount) ? args.amount : 1;
      const from =
        typeof args.from === 'string' && args.from.trim() ? args.from.trim().toUpperCase() : 'USD';
      const to =
        typeof args.to === 'string' && args.to.trim() ? args.to.trim().toUpperCase() : 'CNY';
      const listSupported = Boolean(args.listSupported);
      const fallbackRates = getFallbackRates(from);
      const targetRate = fallbackRates[to];
      if (typeof targetRate !== 'number' || !Number.isFinite(targetRate)) {
        return JSON.stringify({
          ok: false,
          error: 'unsupported_currency',
          from,
          to,
          supportedCurrencies: SUPPORTED_CURRENCIES,
        });
      }
      const converted = amount * targetRate;
      return JSON.stringify({
        ok: true,
        amount,
        from,
        to,
        rate: targetRate,
        result: converted,
        formatted: formatCalcNumber(converted),
        isOfflineFallback: true,
        ...(listSupported ? { supportedCurrencies: SUPPORTED_CURRENCIES } : {}),
      });
    }

    case 'convert_calculator_unit': {
      const validCats = new Set<ExtendedUnitCategory>([
        'length',
        'weight',
        'temp',
        'storage',
        'area',
        'volume',
        'speed',
        'time',
      ]);
      const rawCat = typeof args.category === 'string' ? args.category.trim() : '';
      if (!validCats.has(rawCat as ExtendedUnitCategory)) {
        return JSON.stringify({ ok: false, error: 'invalid_unit_category', category: rawCat });
      }
      const category = rawCat as ExtendedUnitCategory;
      const defs = EXTENDED_UNIT_DEFINITIONS[category];
      const value =
        typeof args.value === 'number' && Number.isFinite(args.value) ? args.value : 1;
      const fromUnit =
        typeof args.fromUnit === 'string' && args.fromUnit.trim()
          ? args.fromUnit.trim()
          : defs[0].id;
      const toUnit =
        typeof args.toUnit === 'string' && args.toUnit.trim()
          ? args.toUnit.trim()
          : (defs[1]?.id ?? defs[0].id);
      const result = convertUnit(value, category, fromUnit, toUnit);
      return JSON.stringify({
        ok: true,
        category,
        value,
        fromUnit,
        toUnit,
        result,
        formatted: formatCalcNumber(result),
        ...(args.listUnits
          ? { units: defs.map((d) => ({ id: d.id, labelZh: d.labelZh, labelEn: d.labelEn })) }
          : {}),
      });
    }

    case 'convert_calculator_radix': {
      const rawValue = typeof args.value === 'string' ? args.value : String(args.value ?? '');
      const baseNum = Number(args.fromBase ?? 10);
      const fromBase: RadixBase =
        baseNum === 2 || baseNum === 8 || baseNum === 10 || baseNum === 16 ? baseNum : 10;
      const res = convertRadix(rawValue, fromBase);
      if (!res.valid) {
        return JSON.stringify({ ok: false, error: 'invalid_radix_input', value: rawValue, fromBase });
      }
      return JSON.stringify({
        ok: true,
        input: rawValue,
        fromBase,
        bin: res.bin,
        oct: res.oct,
        dec: res.dec,
        hex: res.hex,
      });
    }

    case 'convert_calculator_amount_words': {
      const amount = Number(args.amount);
      if (!Number.isFinite(amount) || amount < 0 || amount >= 1e12) {
        return JSON.stringify({ ok: false, error: 'invalid_amount', amount: args.amount });
      }
      const langMode = args.lang === 'en' || args.lang === 'both' ? args.lang : 'zh';
      return JSON.stringify({
        ok: true,
        amount,
        ...(langMode === 'zh' || langMode === 'both' ? { rmbZh: numberToChineseRMB(amount) } : {}),
        ...(langMode === 'en' || langMode === 'both' ? { wordsEn: numberToEnglishWords(amount) } : {}),
      });
    }

    case 'calculate_calculator_tax': {
      const rawRegion = typeof args.region === 'string' ? args.region.trim().toUpperCase() : 'CN';
      const region: TaxRegion =
        rawRegion === 'HK' || rawRegion === 'US' || rawRegion === 'UK' ? rawRegion : 'CN';
      const grossIncome = Number(args.grossIncome);
      if (!Number.isFinite(grossIncome) || grossIncome < 0) {
        return JSON.stringify({ ok: false, error: 'invalid_gross_income' });
      }
      const deductionA =
        typeof args.deductionA === 'number' && Number.isFinite(args.deductionA)
          ? args.deductionA
          : 0;
      const deductionB =
        typeof args.deductionB === 'number' && Number.isFinite(args.deductionB)
          ? args.deductionB
          : 0;
      const res = calculateRegionTax(region, grossIncome, deductionA, deductionB);
      return JSON.stringify({
        ok: true,
        region,
        period: region === 'CN' ? 'monthly' : 'annual',
        grossIncome,
        deductionA,
        deductionB,
        ...res,
      });
    }

    case 'calculate_calculator_mortgage': {
      const principal = Number(args.principal);
      const years = Number(args.years);
      const annualRatePct = Number(args.annualRatePct);
      if (
        !Number.isFinite(principal) ||
        principal < 0 ||
        !Number.isFinite(years) ||
        years <= 0 ||
        !Number.isFinite(annualRatePct) ||
        annualRatePct < 0
      ) {
        return JSON.stringify({ ok: false, error: 'invalid_mortgage_params' });
      }
      const mode: MortgageRepayMode =
        args.mode === 'equal_principal' ? 'equal_principal' : 'equal_payment';
      const unitScale: 10000 | 1 = args.unitScale === 1 ? 1 : 10000;
      const res = calculateMortgage(principal, years, annualRatePct, mode, unitScale);
      return JSON.stringify({
        ok: true,
        principal,
        unitScale,
        years,
        annualRatePct,
        mode,
        ...res,
      });
    }

    case 'calculate_calculator_bmi': {
      const heightCm = Number(args.heightCm);
      const weightKg = Number(args.weightKg);
      const standard: BMIStandard = args.standard === 'who' ? 'who' : 'cn';
      const res = calculateBMI(heightCm, weightKg, standard);
      if (!res) {
        return JSON.stringify({ ok: false, error: 'invalid_bmi_params', heightCm, weightKg });
      }
      return JSON.stringify({
        ok: true,
        heightCm,
        weightKg,
        standard,
        ...res,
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
