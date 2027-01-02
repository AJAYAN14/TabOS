import type {
  AiConfigItem,
  AiQuotaSettings,
  AiSettings,
  AppLibraryGroup,
  AppLibraryItem,
  BookmarkData,
  CalendarEvent,
  CalendarGroup,
  CalendarPrefs,
  CountdownDateItem,
  DockItem,
  FinanceLoanContract,
  MailSettings,
  NoteFolder,
  PersistedState,
  SavedWeatherCity,
  Screen,
  TodoList,
  UsageStatsMap,
  WidgetData,
  WorldClockSlot,
} from '../../types';
import { normalizeLang, type SupportedLang } from '../../i18n/types';
import { PRESET_SITE_CATEGORIES } from '../../data/presets';
import {
  getDefaultWorldClockCities,
  normalizeWorldClockCities as normalizeWorldClockCitiesCore,
} from '../../engine/worldClock';
import {
  getAiPlatformMeta,
  inferAiPlatformFromBaseUrl,
  isAiPlatformId,
} from '../../platform/aiPlatformConfig';
import { createDefaultTodoLists, normalizeTodoLists } from '../../engine/todo';
import {
  createDefaultAiQuotaSettings,
  normalizeAiQuotaSettings,
} from '../../engine/aiQuota';
import {
  createDefaultCalendars,
  normalizeCalendarEvents,
  normalizeCalendarPrefs,
  normalizeCalendars,
} from '../../engine/calendar';
import { clampPosition } from '../../engine/grid';
import {
  DEFAULT_NOTES,
  getDefaultDockItems,
  getDefaultScreens,
} from '../../data/defaultState';
import {
  deleteImageFromDB,
  isStoredMediaKey,
  savePersistedState,
} from '../../platform/storage';
import { evictStoredImageCache } from '../../hooks/useStoredImage';
import { normalizeShortcutsSettings } from '../../utils/shortcuts';
import type { AppStore } from './types';

export const DOCK_MAX_LENGTH = 14;
export const MAX_SEARCH_HISTORY = 8;
export const CURRENT_SCHEMA_VERSION = 7;
export const DEFAULT_NOTE_FOLDER_ID = 'default';

export function normalizeNoteFolders(raw: unknown): NoteFolder[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: NoteFolder[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<NoteFolder>;
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!id || !name || id === DEFAULT_NOTE_FOLDER_ID || seen.has(id)) continue;
    seen.add(id);
    const createdAt =
      typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
        ? item.createdAt
        : Date.now();
    out.push({
      id,
      name,
      createdAt,
      ...(typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
        ? { updatedAt: item.updatedAt }
        : {}),
    });
  }
  return out;
}
export const AI_PET_MIN_SIZE = 56;
export const AI_PET_MAX_SIZE = 140;
export const AI_PET_DEFAULT_SIZE = 88;
export const AI_PET_DEFAULT_COLOR = '#ff3b30';
export const AI_PET_NAME_MAX_LENGTH = 12;
export const AI_PET_PRESET_COLORS = [
  '#ff3b30',
  '#ff9500',
  '#ffcc00',
  '#34c759',
  '#007aff',
  '#af52de',
] as const;

export function normalizeAiPetColor(raw?: unknown): string {
  if (typeof raw !== 'string') return AI_PET_DEFAULT_COLOR;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return AI_PET_DEFAULT_COLOR;
}

export function clampAiPetSize(value?: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return AI_PET_DEFAULT_SIZE;
  }
  return Math.round(Math.max(AI_PET_MIN_SIZE, Math.min(AI_PET_MAX_SIZE, value)));
}

export function normalizeAiPetPosition(
  raw: unknown
): { x: number; y: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as { x?: unknown; y?: unknown };
  if (
    typeof candidate.x !== 'number' ||
    !Number.isFinite(candidate.x) ||
    typeof candidate.y !== 'number' ||
    !Number.isFinite(candidate.y)
  ) {
    return null;
  }
  return {
    x: Math.round(candidate.x),
    y: Math.round(candidate.y),
  };
}

export function normalizeAiPetCallName(raw?: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return Array.from(cleaned).slice(0, AI_PET_NAME_MAX_LENGTH).join('');
}

export function normalizeSearchHistory(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
    if (result.length >= MAX_SEARCH_HISTORY) break;
  }
  return result;
}

export function normalizeUsageStats(raw: unknown): UsageStatsMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: UsageStatsMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const trimmedKey = key.trim();
    if (!trimmedKey || !value || typeof value !== 'object') continue;
    const entry = value as {
      count?: unknown;
      lastUsedAt?: unknown;
      hourBuckets?: unknown;
    };
    const count =
      typeof entry.count === 'number' && Number.isFinite(entry.count) && entry.count > 0
        ? Math.floor(entry.count)
        : 0;
    const lastUsedAt =
      typeof entry.lastUsedAt === 'number' && Number.isFinite(entry.lastUsedAt) && entry.lastUsedAt > 0
        ? Math.floor(entry.lastUsedAt)
        : 0;
    if (count <= 0 || lastUsedAt <= 0) continue;
    const hourBuckets: Record<string, number> = {};
    if (entry.hourBuckets && typeof entry.hourBuckets === 'object' && !Array.isArray(entry.hourBuckets)) {
      for (const [hKey, hVal] of Object.entries(entry.hourBuckets as Record<string, unknown>)) {
        const h = Number(hKey);
        const hits = typeof hVal === 'number' && Number.isFinite(hVal) ? Math.floor(hVal) : 0;
        if (Number.isInteger(h) && h >= 0 && h <= 23 && hits > 0) {
          hourBuckets[String(h)] = hits;
        }
      }
    }
    out[trimmedKey] = {
      count,
      lastUsedAt,
      ...(Object.keys(hourBuckets).length > 0 ? { hourBuckets } : {}),
    };
  }
  return out;
}

export function normalizeWeatherCities(raw: unknown): SavedWeatherCity[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: SavedWeatherCity[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<SavedWeatherCity>;
    const locationId = typeof item.locationId === 'string' ? item.locationId.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!locationId || !name || seen.has(locationId)) continue;
    seen.add(locationId);
    result.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : uid('wcity'),
      locationId,
      name,
      adm1: typeof item.adm1 === 'string' ? item.adm1 : undefined,
      adm2: typeof item.adm2 === 'string' ? item.adm2 : undefined,
      coord: typeof item.coord === 'string' ? item.coord : undefined,
      cached: item.cached && typeof item.cached === 'object' ? item.cached : null,
    });
  }
  return result;
}

export function normalizeWorldClockCities(raw: unknown): WorldClockSlot[] {
  return normalizeWorldClockCitiesCore(raw);
}

const VALID_PRESET_CATEGORY_IDS = new Set<string>(
  PRESET_SITE_CATEGORIES.map((c) => c.id)
);

export function normalizeLibraryGroups(raw: unknown): AppLibraryGroup[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: AppLibraryGroup[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<AppLibraryGroup>;
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : uid('libgrp');
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!title || seen.has(id)) continue;
    seen.add(id);
    const createdAt =
      typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
        ? item.createdAt
        : Date.now();
    out.push({
      id,
      title,
      createdAt,
      ...(typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
        ? { updatedAt: item.updatedAt }
        : {}),
    });
  }
  return out;
}

export function normalizeLibraryItems(
  raw: unknown,
  validGroupIds: Set<string>
): AppLibraryItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: AppLibraryItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<AppLibraryItem>;
    const data = item.data;
    if (
      !data ||
      typeof data !== 'object' ||
      data.type !== 'bookmark' ||
      typeof data.url !== 'string' ||
      !data.url.trim()
    ) {
      continue;
    }
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : uid('libbm');
    if (seen.has(id)) continue;
    seen.add(id);
    const rawCat = typeof item.category === 'string' ? item.category.trim() : 'favorites';
    const category =
      rawCat === 'favorites' ||
      VALID_PRESET_CATEGORY_IDS.has(rawCat) ||
      validGroupIds.has(rawCat)
        ? rawCat
        : 'favorites';
    const createdAt =
      typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
        ? item.createdAt
        : Date.now();
    const previewType =
      data.previewType === 'text' ||
      data.previewType === 'uploaded' ||
      data.previewType === 'created'
        ? data.previewType
        : 'icon';
    out.push({
      id,
      data: normalizeBookmarkData({
        type: 'bookmark',
        title: typeof data.title === 'string' ? data.title : '',
        url: data.url.trim(),
        background: typeof data.background === 'string' && data.background ? data.background : '#007aff',
        iconBg: typeof data.iconBg === 'string' ? data.iconBg : '#ffffff',
        previewType,
        ...(typeof data.icon === 'string' && data.icon ? { icon: data.icon } : {}),
        ...(typeof data.previewImageId === 'string' && data.previewImageId
          ? { previewImageId: data.previewImageId }
          : {}),
        ...(typeof data.description === 'string' ? { description: data.description } : {}),
      }),
      category,
      createdAt,
      ...(typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
        ? { updatedAt: item.updatedAt }
        : {}),
    });
  }
  return out;
}

const BUILTIN_ICON_BG_UPDATES: Record<string, string> = {
  './static/images/bookmarks/iqiyi.svg': '#42bc56',
  './static/images/bookmarks/github.svg': '#040000',
};

function normalizeBookmarkData(data: BookmarkData): BookmarkData {
  let next = data;
  const isMimoUrl =
    typeof next.url === 'string' &&
    next.url.replace(/\/+$/, '').toLowerCase() === 'https://mimo.mi.com';
  if (next.title === '小米MiMo' && isMimoUrl) {
    next = { ...next, title: 'Mimo' };
  }
  if (isMimoUrl && next.icon === './static/images/bookmarks/xiaomi.svg') {
    next = {
      ...next,
      icon: './static/images/bookmarks/mimo.svg',
      ...(next.iconBg?.trim().toLowerCase() === '#ff6a00' ? { iconBg: '#ffffff' } : {}),
      ...(next.background?.trim().toLowerCase() === '#ff6a00' ? { background: '#FFFFFF' } : {}),
    };
  }
  if (!next.icon) return next;
  const targetBg = BUILTIN_ICON_BG_UPDATES[next.icon];
  if (!targetBg) return next;
  const currentBg = next.iconBg?.trim().toLowerCase();
  if (currentBg && currentBg !== '#ffffff' && currentBg !== '#fff') {
    return next;
  }
  return { ...next, iconBg: targetBg };
}

function normalizeWidgetIconBg<T extends WidgetData>(data: T): T {
  if (!data || typeof data !== 'object') return data;
  if (data.type === 'bookmark') {
    return normalizeBookmarkData(data) as T;
  }
  if (data.type === 'folder' && Array.isArray(data.items)) {
    return {
      ...data,
      items: data.items.map((sub) =>
        sub?.data?.type === 'bookmark' ? { ...sub, data: normalizeBookmarkData(sub.data) } : sub
      ),
    } as T;
  }
  if (data.type === 'stack' && Array.isArray(data.items)) {
    return {
      ...data,
      items: data.items.map((sub) => normalizeWidgetIconBg(sub)),
    } as T;
  }
  return data;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function createDefaultState(lang: SupportedLang = 'zh-CN'): PersistedState & {
  todoLists: TodoList[];
  searchHistory: string[];
  usageStats: UsageStatsMap;
  calendars: CalendarGroup[];
  calendarEvents: CalendarEvent[];
  calendarPrefs: CalendarPrefs;
  weatherCities: SavedWeatherCity[];
  worldClockCities: WorldClockSlot[];
  libraryItems: AppLibraryItem[];
  libraryGroups: AppLibraryGroup[];
  noteFolders: NoteFolder[];
  financeLoans: FinanceLoanContract[];
  aiQuota: AiQuotaSettings;
} {
  const defaultScreens = getDefaultScreens(lang);
  const defaultDock = getDefaultDockItems(lang);
  return {
    version: CURRENT_SCHEMA_VERSION,
    activeScreenId: defaultScreens[0].id,
    screens: structuredClone(defaultScreens),
    dock: structuredClone(defaultDock),
    todos: [],
    todosHistory: [],
    todoLists: createDefaultTodoLists(lang),
    notes: structuredClone(DEFAULT_NOTES),
    noteFolders: [],
    habits: [],
    countdownItems: [],
    financeLoans: [],
    aiQuota: createDefaultAiQuotaSettings(),
    calendars: createDefaultCalendars(lang),
    calendarEvents: [],
    calendarPrefs: { showHolidays: true, showReminders: true },
    searchHistory: [],
    usageStats: {},
    weatherCities: [],
    worldClockCities: getDefaultWorldClockCities(lang),
    libraryItems: [],
    libraryGroups: [],
    settings: {
      background: {
        type: 'preset',
        src: 'bg-1',
      },
      backgroundBlur: 12,
      fontColor: '#FFFFFF',
      clockWidgetFontColor: '#FFFFFF',
      timeFormat: 24,
      openCase: 'current',
      lang,
      theme: 'auto',
      widgetStyle: 'solid',
      iconStyle: 'default',
      showIconLabels: true,
      changeLogChecked: true,
      ai: {
        platform: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: '',
        model: 'gpt-6-astra',
        configs: [],
        activeConfigId: '',
      },
      mail: {
        gmail: { clientId: '', enabled: true },
        outlook: { clientId: '', enabled: true },
      },
      aiPetEnabled: true,
      aiPetSize: AI_PET_DEFAULT_SIZE,
      aiPetColor: AI_PET_DEFAULT_COLOR,
      aiPetRoamPaused: false,
      aiPetPosition: null,
      aiPetName: '',
      aiPetUserCallName: '',
      holidayEffectsEnabled: true,
      onboardingCompleted: false,
      shortcuts: {},
    },
  };
}

export function normalizeMailSettings(raw?: Partial<MailSettings> | null): MailSettings {
  const normalizeProvider = (input?: Partial<MailSettings['gmail']> | null) => ({
    clientId: typeof input?.clientId === 'string' ? input.clientId.trim() : '',
    enabled: typeof input?.enabled === 'boolean' ? input.enabled : true,
    ...(typeof input?.accountEmail === 'string' && input.accountEmail.trim()
      ? { accountEmail: input.accountEmail.trim() }
      : {}),
  });
  return {
    gmail: normalizeProvider(raw?.gmail),
    outlook: normalizeProvider(raw?.outlook),
  };
}

export function normalizeAiSettings(raw?: Partial<AiSettings> | null): AiSettings {
  const rawBaseUrl =
    typeof raw?.baseUrl === 'string' && raw.baseUrl.trim()
      ? raw.baseUrl.trim()
      : 'https://api.openai.com/v1';
  const rawApiKey = typeof raw?.apiKey === 'string' ? raw.apiKey : '';
  const rawModel =
    typeof raw?.model === 'string' && raw.model.trim()
      ? raw.model.trim()
      : 'gpt-6-astra';
  const rawPlatform = isAiPlatformId(raw?.platform)
    ? raw.platform
    : inferAiPlatformFromBaseUrl(rawBaseUrl);

  const normalizedConfigs: AiConfigItem[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(raw?.configs)) {
    for (let i = 0; i < raw.configs.length; i += 1) {
      const item = raw.configs[i];
      if (!item || typeof item !== 'object') continue;
      const id =
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim()
          : `ai_cfg_${i + 1}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const baseUrl = typeof item.baseUrl === 'string' ? item.baseUrl.trim() : '';
      const platform = isAiPlatformId(item.platform)
        ? item.platform
        : inferAiPlatformFromBaseUrl(baseUrl);
      const meta = getAiPlatformMeta(platform);
      const apiKey = typeof item.apiKey === 'string' ? item.apiKey : '';
      const model =
        typeof item.model === 'string' && item.model.trim()
          ? item.model.trim()
          : meta.models[0] ?? '';
      const name =
        typeof item.name === 'string' && item.name.trim()
          ? item.name.trim()
          : meta.labelZh;
      normalizedConfigs.push({
        id,
        name,
        platform,
        baseUrl: baseUrl || meta.defaultUrl,
        apiKey,
        model,
        ...(typeof item.supportsVision === 'boolean'
          ? { supportsVision: item.supportsVision }
          : {}),
      });
    }
  }

  // 平滑迁移旧版单一配置（仅在旧版存在有效 apiKey 且新列表为空时自动创建）
  if (normalizedConfigs.length === 0 && rawApiKey.trim()) {
    const meta = getAiPlatformMeta(rawPlatform);
    normalizedConfigs.push({
      id: 'default_active_id',
      name: meta.labelZh,
      platform: rawPlatform,
      baseUrl: rawBaseUrl || meta.defaultUrl,
      apiKey: rawApiKey,
      model: rawModel,
    });
  }

  if (normalizedConfigs.length > 0) {
    const requestedActiveId =
      typeof raw?.activeConfigId === 'string' ? raw.activeConfigId.trim() : '';
    const active =
      normalizedConfigs.find((c) => c.id === requestedActiveId) ?? normalizedConfigs[0];
    return {
      platform: active.platform,
      baseUrl: active.baseUrl,
      apiKey: active.apiKey,
      model: active.model,
      configs: normalizedConfigs,
      activeConfigId: active.id,
    };
  }

  return {
    platform: rawPlatform,
    baseUrl: rawBaseUrl,
    apiKey: rawApiKey,
    model: rawModel,
    configs: [],
    activeConfigId: '',
  };
}

const DEFAULT_PERSIST_DELAY_MS = 180;
export const SCREEN_SWITCH_PERSIST_DELAY_MS = 520;

let persistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingState: AppStore | null = null;
let persistWriteChain: Promise<void> = Promise.resolve();

function buildPersistPayload(state: AppStore): PersistedState {
  return {
    version: state.version,
    screens: state.screens,
    activeScreenId: state.activeScreenId,
    dock: state.dock,
    todos: state.todos,
    todosHistory: state.todosHistory,
    todoLists: state.todoLists,
    notes: state.notes,
    noteFolders: state.noteFolders,
    habits: state.habits,
    countdownItems: Array.isArray(state.countdownItems) ? state.countdownItems : [],
    financeLoans: Array.isArray(state.financeLoans) ? state.financeLoans : [],
    aiQuota: normalizeAiQuotaSettings(state.aiQuota),
    calendars: state.calendars,
    calendarEvents: state.calendarEvents,
    calendarPrefs: state.calendarPrefs,
    searchHistory: state.searchHistory,
    usageStats: state.usageStats,
    weatherCities: state.weatherCities,
    worldClockCities: state.worldClockCities,
    libraryItems: state.libraryItems,
    libraryGroups: state.libraryGroups,
    settings: state.settings,
  };
}

export async function flushPendingPersistAsync(): Promise<void> {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (pendingState) {
    const payload = buildPersistPayload(pendingState);
    pendingState = null;
    persistWriteChain = persistWriteChain
      .then(() => savePersistedState(payload))
      .catch((err) => {
        console.error('[TabOS] Persist queue error:', err);
      });
  }
  await persistWriteChain;
}

export function flushPendingPersist(): void {
  void flushPendingPersistAsync();
}

export function schedulePersist(
  state: AppStore,
  delayMs = DEFAULT_PERSIST_DELAY_MS
): void {
  if (!state.hydrated) return;
  pendingState = state;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    flushPendingPersist();
  }, delayMs);
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', flushPendingPersist);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushPendingPersist();
    }
  });
}

export function dissolveFolderIfSingle(
  screens: Screen[],
  dock: DockItem[],
  location: 'grid' | 'dock',
  folderId: string
): { screens: Screen[]; dock: DockItem[] } {
  if (location === 'dock') {
    return {
      screens,
      dock: dock.flatMap((d) => {
        if (d.id !== folderId || d.data.type !== 'folder') return [d];
        if (d.data.items.length === 0) return [];
        if (d.data.items.length === 1) {
          return [{ id: d.id, data: d.data.items[0].data }];
        }
        return [d];
      }),
    };
  }

  return {
    dock,
    screens: screens.map((sc) => ({
      ...sc,
      layout: sc.layout.flatMap((it) => {
        if (it.id !== folderId || it.data.type !== 'folder') return [it];
        if (it.data.items.length === 0) return [];
        if (it.data.items.length === 1) {
          return [{ ...it, data: it.data.items[0].data }];
        }
        return [it];
      }),
    })),
  };
}

export function cleanupEmptyScreens(
  screens: Screen[],
  activeScreenId: string
): { screens: Screen[]; activeScreenId: string } {
  if (screens.length <= 1) return { screens, activeScreenId };
  const activeIdx = Math.max(0, screens.findIndex((s) => s.id === activeScreenId));
  const filtered = screens.filter((s) => s.layout.length > 0);
  if (filtered.length === 0) {
    return { screens: [screens[0]], activeScreenId: screens[0].id };
  }
  const stillExists = filtered.some((s) => s.id === activeScreenId);
  const nextActive = stillExists
    ? activeScreenId
    : filtered[Math.min(activeIdx, filtered.length - 1)].id;
  return { screens: filtered, activeScreenId: nextActive };
}

export const defaultStateSnapshot = createDefaultState();

const COUNTDOWN_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeCountdownItem(
  raw: unknown,
  fallbackId: string
): CountdownDateItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<CountdownDateItem>;
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  const targetDate = typeof obj.targetDate === 'string' ? obj.targetDate.trim() : '';
  if (!title || !COUNTDOWN_DATE_RE.test(targetDate)) return null;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : fallbackId;
  return {
    id,
    title,
    targetDate,
    accentColor:
      typeof obj.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.accentColor)
        ? obj.accentColor.toLowerCase()
        : '#007aff',
    repeat: obj.repeat === 'yearly' ? 'yearly' : 'none',
    ...(typeof obj.pinned === 'boolean' ? { pinned: obj.pinned } : {}),
    ...(typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
      ? { updatedAt: obj.updatedAt }
      : {}),
  };
}

function normalizeCountdownItems(
  rawItems: unknown,
  screens: Screen[]
): CountdownDateItem[] {
  if (Array.isArray(rawItems)) {
    const result: CountdownDateItem[] = [];
    const seenIds = new Set<string>();
    rawItems.forEach((raw, idx) => {
      const cleaned = sanitizeCountdownItem(raw, `cd_mig_${idx}`);
      if (cleaned && !seenIds.has(cleaned.id)) {
        seenIds.add(cleaned.id);
        result.push(cleaned);
      }
    });
    return result;
  }

  const extracted: CountdownDateItem[] = [];
  const seenIds = new Set<string>();
  const seenSignatures = new Set<string>();
  let fallbackCounter = 0;

  const collectFromWidget = (widget: WidgetData | undefined) => {
    if (!widget) return;
    if (widget.type === 'stack') {
      widget.items.forEach((child) => collectFromWidget(child));
      return;
    }
    if (widget.type !== 'countdown' || widget.mode !== 'date') return;

    const candidates =
      Array.isArray(widget.dates) && widget.dates.length > 0
        ? widget.dates
        : [
            {
              id: '',
              title: widget.title,
              targetDate: widget.targetDate,
              accentColor: widget.accentColor,
              repeat: widget.repeat,
            },
          ];

    for (const entry of candidates) {
      const sanitized = sanitizeCountdownItem(
        {
          ...entry,
          accentColor: entry.accentColor || widget.accentColor,
        },
        `cd_legacy_${fallbackCounter++}`
      );
      if (!sanitized) continue;
      const isGenericId =
        sanitized.id === 'cd_primary' || sanitized.id.startsWith('cd_legacy_');
      const signature = `${sanitized.title}|${sanitized.targetDate}|${sanitized.repeat}`;
      if ((!isGenericId && seenIds.has(sanitized.id)) || seenSignatures.has(signature)) {
        continue;
      }
      if (!isGenericId) {
        seenIds.add(sanitized.id);
      }
      seenSignatures.add(signature);
      extracted.push(sanitized);
    }
  };

  for (const screen of screens) {
    for (const item of screen.layout) {
      collectFromWidget(item.data);
    }
  }
  return extracted;
}

function pinLegacySingleCountdownWidgets(
  screens: Screen[],
  countdownItems: CountdownDateItem[]
): Screen[] {
  if (countdownItems.length === 0) return screens;
  const byId = new Set(countdownItems.map((it) => it.id));
  const findMatchedId = (entry: {
    id?: string;
    title?: string;
    targetDate?: string;
    repeat?: string;
  }): string | undefined => {
    if (entry.id && byId.has(entry.id)) return entry.id;
    const title = typeof entry.title === 'string' ? entry.title.trim() : '';
    const targetDate = typeof entry.targetDate === 'string' ? entry.targetDate.trim() : '';
    if (!title || !targetDate) return undefined;
    const match = countdownItems.find(
      (it) => it.title === title && it.targetDate === targetDate
    );
    return match?.id;
  };

  const patchWidget = (widget: WidgetData): WidgetData => {
    if (widget.type === 'stack') {
      let stackChanged = false;
      const nextItems = widget.items.map((child) => {
        const patched = patchWidget(child);
        if (patched !== child) stackChanged = true;
        return patched as typeof child;
      });
      return stackChanged ? { ...widget, items: nextItems } : widget;
    }
    if (widget.type !== 'countdown' || widget.mode !== 'date' || widget.pinnedDateId) {
      return widget;
    }
    const isLegacySingle =
      !Array.isArray(widget.dates) || widget.dates.length <= 1;
    if (!isLegacySingle) return widget;
    const candidate =
      Array.isArray(widget.dates) && widget.dates.length === 1
        ? widget.dates[0]
        : {
            title: widget.title,
            targetDate: widget.targetDate,
            repeat: widget.repeat,
          };
    const matchedId = findMatchedId(candidate);
    if (!matchedId) return widget;
    return { ...widget, pinnedDateId: matchedId };
  };

  return screens.map((sc) => {
    let scChanged = false;
    const nextLayout = sc.layout.map((item) => {
      const patched = patchWidget(item.data);
      if (patched === item.data) return item;
      scChanged = true;
      return { ...item, data: patched };
    });
    return scChanged ? { ...sc, layout: nextLayout } : sc;
  });
}

type StateMigration = (raw: Record<string, unknown>) => Record<string, unknown>;

function migrateV6ToV7HalfGrid(raw: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(raw.screens)) return raw;
  const screens = raw.screens.map((sc) => {
    if (!sc || typeof sc !== 'object') return sc;
    const screen = sc as Screen;
    if (!Array.isArray(screen.layout)) return screen;
    const layout = screen.layout.map((it) => {
      if (!it || typeof it !== 'object' || !it.position) return it;
      const isSmallIcon = it.data?.type === 'bookmark' || it.data?.type === 'folder';
      const nextPos = isSmallIcon
        ? clampPosition({
            x: it.position.x * 2,
            y: it.position.y * 2,
            w: 1,
            h: 1,
          })
        : clampPosition({
            x: it.position.x * 2,
            y: it.position.y * 2,
            w: it.position.w * 2,
            h: it.position.h * 2,
          });
      return { ...it, position: nextPos };
    });
    return { ...screen, layout };
  });
  return { ...raw, screens };
}

const STATE_MIGRATIONS: Record<number, StateMigration> = {
  6: migrateV6ToV7HalfGrid,
};

function runStateMigrations(raw: Record<string, unknown>): Record<string, unknown> {
  const parsedVersion =
    typeof raw.version === 'number' && Number.isFinite(raw.version)
      ? Math.floor(raw.version)
      : CURRENT_SCHEMA_VERSION;
  let current: Record<string, unknown> = { ...raw };
  for (let v = parsedVersion; v < CURRENT_SCHEMA_VERSION; v++) {
    const migrate = STATE_MIGRATIONS[v];
    if (migrate) {
      current = migrate(current);
    }
    current.version = v + 1;
  }
  return current;
}

export function migrateAndNormalizePersistedState(
  raw: unknown
): (PersistedState & {
  todoLists: TodoList[];
  searchHistory: string[];
  usageStats: UsageStatsMap;
  calendars: CalendarGroup[];
  calendarEvents: CalendarEvent[];
  calendarPrefs: CalendarPrefs;
  weatherCities: SavedWeatherCity[];
  worldClockCities: WorldClockSlot[];
  libraryItems: AppLibraryItem[];
  libraryGroups: AppLibraryGroup[];
  noteFolders: NoteFolder[];
  aiQuota: AiQuotaSettings;
}) | null {
  if (!raw || typeof raw !== 'object') return null;
  const migrated = runStateMigrations(raw as Record<string, unknown>) as Partial<PersistedState>;
  if (!Array.isArray(migrated.screens) || migrated.screens.length === 0) {
    return null;
  }

  const sanitizedScreens = migrated.screens.map((sc) => ({
    ...sc,
    layout: Array.isArray(sc.layout)
      ? sc.layout
          .filter((it) => {
            const type = (it.data as { type?: string })?.type;
            return type !== 'chatgpt' && type !== 'shortcuts';
          })
          .map((it) => {
            let normalizedData = normalizeWidgetIconBg(it.data);
            if (normalizedData.type === 'stack' && Array.isArray(normalizedData.items)) {
              const filteredItems = normalizedData.items.filter(
                (child) => (child as { type?: string })?.type !== 'shortcuts'
              );
              if (filteredItems.length === 0) {
                return null;
              }
              if (filteredItems.length !== normalizedData.items.length) {
                const nextActive = Math.min(
                  normalizedData.activeIndex ?? 0,
                  filteredItems.length - 1
                );
                normalizedData = {
                  ...normalizedData,
                  items: filteredItems,
                  activeIndex: Math.max(0, nextActive),
                };
              }
            }
            if (
              normalizedData.type === 'countdown' &&
              it.position &&
              it.position.w >= 4 &&
              it.position.h >= 4
            ) {
              return { ...it, position: { ...it.position, w: 4, h: 2 }, data: normalizedData };
            }
            return { ...it, data: normalizedData };
          })
          .filter((it): it is NonNullable<typeof it> => it !== null)
      : [],
  }));
  const validActiveId = sanitizedScreens.some((sc) => sc.id === migrated.activeScreenId)
    ? (migrated.activeScreenId as string)
    : sanitizedScreens[0].id;
  const cleaned = cleanupEmptyScreens(sanitizedScreens, validActiveId);
  const sanitizedNotes = Array.isArray(migrated.notes)
    ? migrated.notes.filter(
        (n) => !(n.id === 'default-note-1' && n.text.startsWith('We get used, that normally'))
      )
    : [];

  const lang = normalizeLang(migrated.settings?.lang);
  const normalizedTodoLists = normalizeTodoLists(migrated.todoLists, lang);
  const normalizedCalendars = normalizeCalendars(migrated.calendars, lang);
  const normalizedCalendarEvents = normalizeCalendarEvents(
    migrated.calendarEvents,
    normalizedCalendars
  );
  const normalizedCalendarPrefs = normalizeCalendarPrefs(migrated.calendarPrefs);
  const normalizedLibraryGroups = normalizeLibraryGroups(migrated.libraryGroups);
  const validGroupIds = new Set(normalizedLibraryGroups.map((g) => g.id));
  const normalizedLibraryItems = normalizeLibraryItems(migrated.libraryItems, validGroupIds);
  const normalizedNoteFolders = normalizeNoteFolders(migrated.noteFolders);
  const normalizedCountdownItems = normalizeCountdownItems(
    migrated.countdownItems,
    cleaned.screens
  );
  const pinnedScreens =
    migrated.countdownItems === undefined
      ? pinLegacySingleCountdownWidgets(cleaned.screens, normalizedCountdownItems)
      : cleaned.screens;

  return {
    ...defaultStateSnapshot,
    ...migrated,
    version: CURRENT_SCHEMA_VERSION,
    screens: pinnedScreens,
    activeScreenId: cleaned.activeScreenId,
    dock: Array.isArray(migrated.dock)
      ? migrated.dock.map((d) => ({ ...d, data: normalizeWidgetIconBg(d.data) }))
      : [],
    todos: Array.isArray(migrated.todos) ? migrated.todos : [],
    todosHistory: Array.isArray(migrated.todosHistory) ? migrated.todosHistory : [],
    todoLists: normalizedTodoLists,
    notes: sanitizedNotes,
    noteFolders: normalizedNoteFolders,
    habits: Array.isArray(migrated.habits) ? migrated.habits : [],
    countdownItems: normalizedCountdownItems,
    financeLoans: Array.isArray(migrated.financeLoans) ? migrated.financeLoans : [],
    aiQuota: normalizeAiQuotaSettings(migrated.aiQuota),
    calendars: normalizedCalendars,
    calendarEvents: normalizedCalendarEvents,
    calendarPrefs: normalizedCalendarPrefs,
    searchHistory: normalizeSearchHistory(migrated.searchHistory),
    usageStats: normalizeUsageStats(migrated.usageStats),
    weatherCities: normalizeWeatherCities(migrated.weatherCities),
    worldClockCities: Array.isArray(migrated.worldClockCities)
      ? normalizeWorldClockCitiesCore(migrated.worldClockCities)
      : getDefaultWorldClockCities(lang),
    libraryItems: normalizedLibraryItems,
    libraryGroups: normalizedLibraryGroups,
    settings: {
      ...defaultStateSnapshot.settings,
      ...(migrated.settings || {}),
      theme:
        migrated.settings?.theme === 'light' ||
        migrated.settings?.theme === 'dark' ||
        migrated.settings?.theme === 'auto'
          ? migrated.settings.theme
          : 'auto',
      widgetStyle: 'solid',
      iconStyle: migrated.settings?.iconStyle === 'dark' ? 'dark' : 'default',
      showIconLabels: migrated.settings?.showIconLabels !== false,
      background: (() => {
        const mergedBg = {
          ...defaultStateSnapshot.settings.background,
          ...(migrated.settings?.background || {}),
        };
        if (
          (mergedBg.type === 'unsplash' && !mergedBg.src && !mergedBg.unsplashMeta?.rawUrl) ||
          (mergedBg.type === 'bing' && !mergedBg.src && !mergedBg.bingMeta?.urlBase)
        ) {
          return {
            ...mergedBg,
            type: 'preset' as const,
            src: defaultStateSnapshot.settings.background.src,
          };
        }
        return mergedBg;
      })(),
      ai: normalizeAiSettings(migrated.settings?.ai),
      mail: normalizeMailSettings(migrated.settings?.mail),
      aiPetEnabled:
        typeof migrated.settings?.aiPetEnabled === 'boolean'
          ? migrated.settings.aiPetEnabled
          : true,
      aiPetSize: clampAiPetSize(migrated.settings?.aiPetSize),
      aiPetColor: normalizeAiPetColor(migrated.settings?.aiPetColor),
      aiPetRoamPaused:
        typeof migrated.settings?.aiPetRoamPaused === 'boolean'
          ? migrated.settings.aiPetRoamPaused
          : false,
      aiPetPosition: normalizeAiPetPosition(migrated.settings?.aiPetPosition),
      aiPetName: normalizeAiPetCallName(migrated.settings?.aiPetName),
      aiPetUserCallName: normalizeAiPetCallName(migrated.settings?.aiPetUserCallName),
      calendarAiAutoApproveSafe:
        typeof migrated.settings?.calendarAiAutoApproveSafe === 'boolean'
          ? migrated.settings.calendarAiAutoApproveSafe
          : false,
      todoAiAutoApproveSafe:
        typeof migrated.settings?.todoAiAutoApproveSafe === 'boolean'
          ? migrated.settings.todoAiAutoApproveSafe
          : false,
      holidayEffectsEnabled:
        typeof migrated.settings?.holidayEffectsEnabled === 'boolean'
          ? migrated.settings.holidayEffectsEnabled
          : true,
      onboardingCompleted:
        typeof migrated.settings?.onboardingCompleted === 'boolean'
          ? migrated.settings.onboardingCompleted
          : true,
      shortcuts: normalizeShortcutsSettings(migrated.settings?.shortcuts),
    },
  };
}

export function normalizePersistedState(
  saved: PersistedState | null
): PersistedState & {
  todoLists: TodoList[];
  searchHistory: string[];
  usageStats: UsageStatsMap;
  calendars: CalendarGroup[];
  calendarEvents: CalendarEvent[];
  calendarPrefs: CalendarPrefs;
  weatherCities: SavedWeatherCity[];
  worldClockCities: WorldClockSlot[];
  libraryItems: AppLibraryItem[];
  libraryGroups: AppLibraryGroup[];
  noteFolders: NoteFolder[];
  aiQuota: AiQuotaSettings;
} {
  return migrateAndNormalizePersistedState(saved) ?? createDefaultState();
}

function collectReferencedMediaIds(
  state: Pick<PersistedState, 'screens' | 'dock' | 'settings' | 'libraryItems' | 'notes'>
): Set<string> {
  const ids = new Set<string>();
  const addIfStored = (id?: string | null) => {
    if (isStoredMediaKey(id)) ids.add(id);
  };

  if (state.settings.background.type === 'custom') {
    addIfStored(state.settings.background.src);
  }

  for (const sc of state.screens) {
    for (const item of sc.layout) {
      if (item.data.type === 'bookmark') {
        addIfStored(item.data.previewImageId);
      } else if (item.data.type === 'folder') {
        for (const sub of item.data.items) {
          addIfStored(sub.data.previewImageId);
        }
      }
    }
  }

  for (const d of state.dock) {
    if (d.data.type === 'bookmark') {
      addIfStored(d.data.previewImageId);
    } else if (d.data.type === 'folder') {
      for (const sub of d.data.items) {
        addIfStored(sub.data.previewImageId);
      }
    }
  }

  for (const libItem of state.libraryItems ?? []) {
    addIfStored(libItem.data.previewImageId);
  }

  for (const note of state.notes ?? []) {
    for (const att of note.attachments ?? []) {
      addIfStored(att.id);
    }
  }

  return ids;
}

const ORPHAN_MEDIA_GRACE_MS = 8000;
const pendingMediaCleanupTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function cleanupOrphanedMedia(
  prev: AppStore,
  next: AppStore,
  getLatest?: () => AppStore
): void {
  const prevIds = collectReferencedMediaIds(prev);
  const nextIds = collectReferencedMediaIds(next);

  // Cancel scheduled cleanup for any media ID that became referenced again (e.g. Undo)
  for (const id of nextIds) {
    const existingTimer = pendingMediaCleanupTimers.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      pendingMediaCleanupTimers.delete(id);
    }
  }

  if (prevIds.size === 0) return;
  for (const id of prevIds) {
    if (!nextIds.has(id)) {
      if (!getLatest) {
        evictStoredImageCache(id);
        void deleteImageFromDB(id);
        continue;
      }
      const existingTimer = pendingMediaCleanupTimers.get(id);
      if (existingTimer) clearTimeout(existingTimer);
      const timer = setTimeout(() => {
        pendingMediaCleanupTimers.delete(id);
        const latestIds = collectReferencedMediaIds(getLatest());
        if (!latestIds.has(id)) {
          evictStoredImageCache(id);
          void deleteImageFromDB(id);
        }
      }, ORPHAN_MEDIA_GRACE_MS);
      pendingMediaCleanupTimers.set(id, timer);
    }
  }
}
