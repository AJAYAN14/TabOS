import type {
  CountdownWidgetData,
  PersistedState,
  RssWidgetData,
  Screen,
  ScreenItem,
  StackChildWidgetData,
  WeatherWidgetData,
  WidgetData,
} from '../../types';
import { createDefaultCalendars } from '../../engine/calendar';
import { clampPosition, findFirstFreeSlot, rectsOverlap } from '../../engine/grid';
import { createDefaultTodoLists } from '../../engine/todo';
import {
  createDefaultState,
  migrateAndNormalizePersistedState,
} from '../../store/slices/persistence';

export const MAX_SYNC_PAYLOAD_BYTES = 1_900_000;
export const TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
export const TOMBSTONE_MAX_PER_COLLECTION = 500;

export type TombstoneCollection =
  | 'screens'
  | 'screenItems'
  | 'dock'
  | 'todos'
  | 'todosHistory'
  | 'todoLists'
  | 'notes'
  | 'habits'
  | 'calendars'
  | 'calendarEvents'
  | 'weatherCities';

export type SyncTombstones = Partial<Record<TombstoneCollection, Record<string, number>>>;

export type CloudStatePayload = PersistedState & {
  _tombstones?: SyncTombstones;
};

const TOMBSTONE_COLLECTIONS: readonly TombstoneCollection[] = [
  'screens',
  'screenItems',
  'dock',
  'todos',
  'todosHistory',
  'todoLists',
  'notes',
  'habits',
  'calendars',
  'calendarEvents',
  'weatherCities',
];

type EphemeralWidgetEntry =
  | {
      type: 'weather';
      apiKey?: string;
      cached?: WeatherWidgetData['cached'];
      locationMode: WeatherWidgetData['locationMode'];
      customLocationId?: string;
    }
  | {
      type: 'rss';
      feedUrl: string;
      cachedItems?: RssWidgetData['cachedItems'];
      updatedAt?: number;
    }
  | {
      type: 'countdown';
      mode: CountdownWidgetData['mode'];
      durationSec?: number;
      remainingSec?: number;
      endTime?: number | null;
      status?: CountdownWidgetData['status'];
      stopwatchElapsedMs?: number;
      stopwatchStartMs?: number | null;
      stopwatchLaps?: number[];
    };

function sanitizeStackChildForCloud(data: StackChildWidgetData): StackChildWidgetData {
  if (data.type === 'weather') {
    const cleaned: WeatherWidgetData = {
      ...data,
      apiKey: undefined,
      cached: undefined,
    };
    return cleaned;
  }
  if (data.type === 'rss') {
    const cleaned: RssWidgetData = {
      ...data,
      cachedItems: undefined,
      updatedAt: undefined,
    };
    return cleaned;
  }
  if (data.type === 'countdown') {
    const cleaned: CountdownWidgetData = {
      ...data,
      remainingSec: undefined,
      endTime: undefined,
      status: undefined,
      stopwatchElapsedMs: undefined,
      stopwatchStartMs: undefined,
      stopwatchLaps: undefined,
    };
    return cleaned;
  }
  return data;
}

function sanitizeWidgetForCloud(data: WidgetData): WidgetData {
  if (data.type === 'stack') {
    return {
      ...data,
      items: data.items.map((child) => sanitizeStackChildForCloud(child)),
    };
  }
  if (data.type === 'weather' || data.type === 'rss' || data.type === 'countdown') {
    return sanitizeStackChildForCloud(data);
  }
  return data;
}

function recordWidgetEphemeral(
  map: Map<string, EphemeralWidgetEntry>,
  key: string,
  widget: StackChildWidgetData | WidgetData
): void {
  if (widget.type === 'weather') {
    if (widget.apiKey || widget.cached) {
      map.set(key, {
        type: 'weather',
        apiKey: widget.apiKey,
        cached: widget.cached,
        locationMode: widget.locationMode,
        customLocationId: widget.customLocationId,
      });
    }
    return;
  }
  if (widget.type === 'rss') {
    if (widget.cachedItems || widget.updatedAt !== undefined) {
      map.set(key, {
        type: 'rss',
        feedUrl: widget.feedUrl,
        cachedItems: widget.cachedItems,
        updatedAt: widget.updatedAt,
      });
    }
    return;
  }
  if (widget.type === 'countdown') {
    if (
      widget.remainingSec !== undefined ||
      widget.endTime !== undefined ||
      widget.status !== undefined ||
      widget.stopwatchElapsedMs !== undefined ||
      widget.stopwatchStartMs !== undefined ||
      widget.stopwatchLaps !== undefined
    ) {
      map.set(key, {
        type: 'countdown',
        mode: widget.mode,
        durationSec: widget.durationSec,
        remainingSec: widget.remainingSec,
        endTime: widget.endTime,
        status: widget.status,
        stopwatchElapsedMs: widget.stopwatchElapsedMs,
        stopwatchStartMs: widget.stopwatchStartMs,
        stopwatchLaps: widget.stopwatchLaps,
      });
    }
  }
}

function collectLocalWidgetEphemeral(screens: Screen[]): Map<string, EphemeralWidgetEntry> {
  const map = new Map<string, EphemeralWidgetEntry>();
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'stack') {
        item.data.items.forEach((child, index) => {
          recordWidgetEphemeral(map, `${item.id}#${index}`, child);
        });
      } else {
        recordWidgetEphemeral(map, item.id, item.data);
      }
    }
  }
  return map;
}

function restoreStackChildEphemeral(
  child: StackChildWidgetData,
  saved: EphemeralWidgetEntry | undefined
): StackChildWidgetData {
  if (!saved || saved.type !== child.type) return child;
  if (child.type === 'weather' && saved.type === 'weather') {
    const sameLocation =
      child.locationMode === saved.locationMode &&
      (child.customLocationId ?? '') === (saved.customLocationId ?? '');
    if (!saved.apiKey && !(sameLocation && saved.cached)) return child;
    return {
      ...child,
      apiKey: saved.apiKey ?? child.apiKey,
      cached: sameLocation && saved.cached ? saved.cached : child.cached,
    };
  }
  if (child.type === 'rss' && saved.type === 'rss') {
    if (child.feedUrl !== saved.feedUrl) return child;
    if (!saved.cachedItems && saved.updatedAt === undefined) return child;
    return {
      ...child,
      cachedItems: saved.cachedItems ?? child.cachedItems,
      updatedAt: saved.updatedAt ?? child.updatedAt,
    };
  }
  if (child.type === 'countdown' && saved.type === 'countdown') {
    if (child.mode !== saved.mode) return child;
    if (child.mode === 'timer' && child.durationSec !== saved.durationSec) return child;
    return {
      ...child,
      remainingSec: saved.remainingSec ?? child.remainingSec,
      endTime: saved.endTime ?? child.endTime,
      status: saved.status ?? child.status,
      stopwatchElapsedMs: saved.stopwatchElapsedMs ?? child.stopwatchElapsedMs,
      stopwatchStartMs: saved.stopwatchStartMs ?? child.stopwatchStartMs,
      stopwatchLaps: saved.stopwatchLaps ?? child.stopwatchLaps,
    };
  }
  return child;
}

function restoreLocalWidgetEphemeral(
  screens: Screen[],
  savedMap: Map<string, EphemeralWidgetEntry>
): Screen[] {
  if (savedMap.size === 0) return screens;
  return screens.map((screen) => ({
    ...screen,
    layout: screen.layout.map((item) => {
      if (item.data.type === 'stack') {
        let changed = false;
        const nextItems = item.data.items.map((child, index) => {
          const restored = restoreStackChildEphemeral(child, savedMap.get(`${item.id}#${index}`));
          if (restored !== child) changed = true;
          return restored;
        });
        return changed ? { ...item, data: { ...item.data, items: nextItems } } : item;
      }
      if (
        item.data.type === 'weather' ||
        item.data.type === 'rss' ||
        item.data.type === 'countdown'
      ) {
        const restored = restoreStackChildEphemeral(item.data, savedMap.get(item.id));
        return restored !== item.data ? { ...item, data: restored } : item;
      }
      return item;
    }),
  }));
}

export function extractPersistedState(source: PersistedState): PersistedState {
  return {
    version: source.version,
    screens: source.screens,
    activeScreenId: source.activeScreenId,
    dock: source.dock,
    todos: source.todos,
    todosHistory: source.todosHistory,
    todoLists: source.todoLists,
    notes: source.notes,
    habits: source.habits,
    calendars: source.calendars,
    calendarEvents: source.calendarEvents,
    calendarPrefs: source.calendarPrefs,
    loadedImages: source.loadedImages,
    searchHistory: source.searchHistory,
    weatherCities: source.weatherCities,
    settings: source.settings,
  };
}

/**
 * 构造可上传至云端的状态快照：剔除本地明文密钥、可重建缓存及设备视口瞬态字段。
 */
export function serializeStateForCloud(source: PersistedState): PersistedState {
  const base = extractPersistedState(source);
  return {
    ...base,
    activeScreenId: '',
    searchHistory: [],
    weatherCities: (base.weatherCities ?? []).map((city) => ({
      ...city,
      cached: undefined,
    })),
    screens: base.screens.map((screen) => ({
      ...screen,
      layout: screen.layout.map((item) => ({
        ...item,
        data: sanitizeWidgetForCloud(item.data),
      })),
    })),
    settings: {
      ...base.settings,
      background: {
        ...base.settings.background,
        unsplashAccessKey: '',
      },
      ai: base.settings.ai
        ? {
            ...base.settings.ai,
            apiKey: '',
          }
        : undefined,
      aiPetPosition: null,
    },
  };
}

/**
 * 将云端状态还原为可写入本地 Store 的完整状态，并保留本机密钥、缓存与视口状态。
 */
export function hydrateCloudStateForLocal(
  remoteRaw: unknown,
  localState: PersistedState
): PersistedState | null {
  const normalized = migrateAndNormalizePersistedState(remoteRaw);
  if (!normalized) return null;

  const localEphemeral = collectLocalWidgetEphemeral(localState.screens);
  const localAiKey = localState.settings.ai?.apiKey ?? '';
  const localUnsplashKey = localState.settings.background.unsplashAccessKey ?? '';
  const localCityCache = new Map<string, NonNullable<PersistedState['weatherCities']>[number]['cached']>();
  for (const city of localState.weatherCities ?? []) {
    if (city.cached) {
      localCityCache.set(city.locationId, city.cached);
    }
  }

  const nextActiveScreenId = normalized.screens.some((sc) => sc.id === localState.activeScreenId)
    ? localState.activeScreenId
    : normalized.activeScreenId;

  const nextWeatherCities = (normalized.weatherCities ?? []).map((city) => {
    const cached = localCityCache.get(city.locationId);
    return cached ? { ...city, cached } : city;
  });

  return {
    ...normalized,
    activeScreenId: nextActiveScreenId,
    searchHistory: localState.searchHistory ?? [],
    weatherCities: nextWeatherCities,
    screens: restoreLocalWidgetEphemeral(normalized.screens, localEphemeral),
    settings: {
      ...normalized.settings,
      background: {
        ...normalized.settings.background,
        unsplashAccessKey: localUnsplashKey,
      },
      ai: normalized.settings.ai
        ? {
            ...normalized.settings.ai,
            apiKey: localAiKey,
          }
        : localState.settings.ai,
      aiPetPosition: localState.settings.aiPetPosition ?? null,
    },
  };
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

export function computeStateChecksum(cloudState: PersistedState): string {
  const sanitized = serializeStateForCloud(cloudState);
  const canonical = stableStringify(sanitized);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `v1_${part1}${part2}_${canonical.length.toString(36)}`;
}

let cachedFactoryDefaultChecksums: Set<string> | null = null;

function getFactoryDefaultChecksums(): Set<string> {
  if (cachedFactoryDefaultChecksums) return cachedFactoryDefaultChecksums;
  const zhDefault = createDefaultState();
  const enDefault = createDefaultState();
  enDefault.settings = { ...enDefault.settings, lang: 'en' };
  enDefault.todoLists = createDefaultTodoLists('en');
  enDefault.calendars = createDefaultCalendars('en');

  const checksums = new Set<string>([
    computeStateChecksum(serializeStateForCloud(zhDefault)),
    computeStateChecksum(serializeStateForCloud(enDefault)),
  ]);
  cachedFactoryDefaultChecksums = checksums;
  return checksums;
}

export function isFactoryDefaultCloudState(cloudState: PersistedState): boolean {
  return getFactoryDefaultChecksums().has(computeStateChecksum(cloudState));
}

export function estimatePayloadByteLength(value: unknown): number {
  const json = JSON.stringify(value);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return json.length * 2;
}

function normalizeTimestampMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!key) continue;
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      result[key] = Math.floor(value);
    }
  }
  return result;
}

export function pruneTombstones(
  tombstones: SyncTombstones,
  now = Date.now()
): SyncTombstones {
  const cutoff = now - TOMBSTONE_TTL_MS;
  const result: SyncTombstones = {};
  for (const col of TOMBSTONE_COLLECTIONS) {
    const entries = Object.entries(tombstones[col] ?? {}).filter(
      ([id, ts]) => Boolean(id) && typeof ts === 'number' && Number.isFinite(ts) && ts >= cutoff
    );
    if (entries.length === 0) continue;
    entries.sort((a, b) => b[1] - a[1]);
    const sliced = entries.slice(0, TOMBSTONE_MAX_PER_COLLECTION);
    const map: Record<string, number> = {};
    for (const [id, ts] of sliced) {
      map[id] = Math.floor(ts);
    }
    result[col] = map;
  }
  return result;
}

export function hasTombstones(tombstones: SyncTombstones): boolean {
  return TOMBSTONE_COLLECTIONS.some((col) => {
    const map = tombstones[col];
    return map !== undefined && Object.keys(map).length > 0;
  });
}

export function extractTombstonesFromRaw(raw: unknown, now = Date.now()): SyncTombstones {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const candidate = (raw as { _tombstones?: unknown })._tombstones;
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return {};
  const rawMap = candidate as Record<string, unknown>;
  const extracted: SyncTombstones = {};
  for (const col of TOMBSTONE_COLLECTIONS) {
    const normalized = normalizeTimestampMap(rawMap[col]);
    if (Object.keys(normalized).length > 0) {
      extracted[col] = normalized;
    }
  }
  return pruneTombstones(extracted, now);
}

export function mergeTombstones(
  first: SyncTombstones,
  second: SyncTombstones,
  now = Date.now()
): SyncTombstones {
  const merged: SyncTombstones = {};
  for (const col of TOMBSTONE_COLLECTIONS) {
    const a = first[col] ?? {};
    const b = second[col] ?? {};
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    if (keys.size === 0) continue;
    const map: Record<string, number> = {};
    for (const key of keys) {
      const tsA = a[key] ?? 0;
      const tsB = b[key] ?? 0;
      const best = Math.max(tsA, tsB);
      if (best > 0) {
        map[key] = Math.floor(best);
      }
    }
    merged[col] = map;
  }
  return pruneTombstones(merged, now);
}

function collectStateIds(state: PersistedState): Record<TombstoneCollection, Set<string>> {
  const screens = new Set<string>();
  const screenItems = new Set<string>();
  for (const sc of state.screens) {
    screens.add(sc.id);
    for (const it of sc.layout) {
      screenItems.add(it.id);
    }
  }
  return {
    screens,
    screenItems,
    dock: new Set(state.dock.map((it) => it.id)),
    todos: new Set(state.todos.map((it) => it.id)),
    todosHistory: new Set(state.todosHistory.map((it) => it.id)),
    todoLists: new Set((state.todoLists ?? []).map((it) => it.id)),
    notes: new Set(state.notes.map((it) => it.id)),
    habits: new Set(state.habits.map((it) => it.id)),
    calendars: new Set((state.calendars ?? []).map((it) => it.id)),
    calendarEvents: new Set((state.calendarEvents ?? []).map((it) => it.id)),
    weatherCities: new Set((state.weatherCities ?? []).map((it) => it.id)),
  };
}

export function diffDeletedIds(
  prevState: PersistedState,
  nextState: PersistedState,
  now = Date.now()
): SyncTombstones {
  const prevIds = collectStateIds(prevState);
  const nextIds = collectStateIds(nextState);
  const deleted: SyncTombstones = {};
  for (const col of TOMBSTONE_COLLECTIONS) {
    const map: Record<string, number> = {};
    for (const id of prevIds[col]) {
      if (!nextIds[col].has(id)) {
        map[id] = Math.floor(now);
      }
    }
    if (Object.keys(map).length > 0) {
      deleted[col] = map;
    }
  }
  return deleted;
}

export function pruneRevivedTombstones(
  tombstones: SyncTombstones,
  state: PersistedState,
  now = Date.now()
): SyncTombstones {
  const present = collectStateIds(state);
  const next: SyncTombstones = {};
  for (const col of TOMBSTONE_COLLECTIONS) {
    const source = tombstones[col];
    if (!source) continue;
    const map: Record<string, number> = {};
    for (const [id, ts] of Object.entries(source)) {
      if (!present[col].has(id)) {
        map[id] = ts;
      }
    }
    if (Object.keys(map).length > 0) {
      next[col] = map;
    }
  }
  return pruneTombstones(next, now);
}

export function attachTombstonesForCloud(
  cloudState: PersistedState,
  tombstones: SyncTombstones,
  now = Date.now()
): CloudStatePayload {
  const pruned = pruneTombstones(tombstones, now);
  if (!hasTombstones(pruned)) {
    return cloudState;
  }
  return {
    ...cloudState,
    _tombstones: pruned,
  };
}

function isTombstoned(
  tombstones: SyncTombstones,
  collection: TombstoneCollection,
  id: string
): boolean {
  return Boolean(tombstones[collection]?.[id]);
}

function mergeById<T extends { id: string }>(
  remoteItems: T[],
  localItems: T[],
  deletedIds?: Record<string, number>,
  pickNewer?: (remote: T, local: T) => T
): T[] {
  const isDeleted = (id: string) => Boolean(deletedIds?.[id]);
  const result: T[] = [];
  const indexById = new Map<string, number>();

  for (const remoteItem of remoteItems) {
    if (isDeleted(remoteItem.id)) continue;
    indexById.set(remoteItem.id, result.length);
    result.push({ ...remoteItem });
  }

  for (const localItem of localItems) {
    if (isDeleted(localItem.id)) continue;
    const existingIdx = indexById.get(localItem.id);
    if (existingIdx === undefined) {
      indexById.set(localItem.id, result.length);
      result.push({ ...localItem });
    } else if (pickNewer) {
      result[existingIdx] = pickNewer(result[existingIdx], localItem);
    }
  }
  return result;
}

function placeItemWithoutOverlap(
  targetLayout: ScreenItem[],
  item: ScreenItem
): ScreenItem | null {
  const clamped = clampPosition(item.position);
  if (!targetLayout.some((existing) => rectsOverlap(clamped, existing.position))) {
    return { ...item, position: clamped };
  }
  const freeSlot = findFirstFreeSlot(targetLayout, clamped.w, clamped.h);
  if (!freeSlot) return null;
  return { ...item, position: freeSlot };
}

function mergeScreens(
  remoteScreens: Screen[],
  localScreens: Screen[],
  tombstones: SyncTombstones
): Screen[] {
  const merged: Screen[] = [];
  const screenById = new Map<string, Screen>();
  const seenItemIds = new Set<string>();
  const overflowItems: Array<{ baseScreenId: string; baseName: string; item: ScreenItem }> = [];

  for (const sc of remoteScreens) {
    if (isTombstoned(tombstones, 'screens', sc.id)) continue;
    const layout: ScreenItem[] = [];
    for (const item of sc.layout) {
      if (isTombstoned(tombstones, 'screenItems', item.id) || seenItemIds.has(item.id)) continue;
      seenItemIds.add(item.id);
      const placed = placeItemWithoutOverlap(layout, item);
      if (placed) {
        layout.push(placed);
      } else {
        overflowItems.push({ baseScreenId: sc.id, baseName: sc.name, item });
      }
    }
    const copy: Screen = { ...sc, layout };
    merged.push(copy);
    screenById.set(copy.id, copy);
  }

  for (const localScreen of localScreens) {
    if (isTombstoned(tombstones, 'screens', localScreen.id)) continue;
    const target = screenById.get(localScreen.id);
    if (!target) {
      const layout: ScreenItem[] = [];
      for (const item of localScreen.layout) {
        if (isTombstoned(tombstones, 'screenItems', item.id) || seenItemIds.has(item.id)) continue;
        seenItemIds.add(item.id);
        const placed = placeItemWithoutOverlap(layout, item);
        if (placed) {
          layout.push(placed);
        } else {
          overflowItems.push({
            baseScreenId: localScreen.id,
            baseName: localScreen.name,
            item,
          });
        }
      }
      if (layout.length > 0) {
        const copy: Screen = { ...localScreen, layout };
        merged.push(copy);
        screenById.set(copy.id, copy);
      }
      continue;
    }

    for (const item of localScreen.layout) {
      if (isTombstoned(tombstones, 'screenItems', item.id) || seenItemIds.has(item.id)) continue;
      seenItemIds.add(item.id);
      const placed = placeItemWithoutOverlap(target.layout, item);
      if (placed) {
        target.layout.push(placed);
      } else {
        overflowItems.push({ baseScreenId: target.id, baseName: target.name, item });
      }
    }
  }

  // 当目标屏无空位时自动新建溢出屏，避免图标重叠或丢失
  for (const entry of overflowItems) {
    let targetOverflow = merged.find(
      (sc) => sc.id.startsWith(`overflow_${entry.baseScreenId}_`) &&
        Boolean(placeItemWithoutOverlap(sc.layout, entry.item))
    );
    if (!targetOverflow) {
      let suffix = 2;
      let nextId = `overflow_${entry.baseScreenId}_${suffix}`;
      while (screenById.has(nextId)) {
        suffix += 1;
        nextId = `overflow_${entry.baseScreenId}_${suffix}`;
      }
      targetOverflow = {
        id: nextId,
        name: `${entry.baseName} (${suffix})`,
        layout: [],
      };
      merged.push(targetOverflow);
      screenById.set(targetOverflow.id, targetOverflow);
    }
    const clamped = clampPosition(entry.item.position);
    const placed = placeItemWithoutOverlap(targetOverflow.layout, {
      ...entry.item,
      position: clamped,
    });
    if (placed) {
      targetOverflow.layout.push(placed);
    }
  }

  if (merged.length === 0) {
    const fallback = remoteScreens[0] ?? localScreens[0];
    if (fallback) {
      return [{ ...fallback, layout: fallback.layout.map((it) => ({ ...it })) }];
    }
  }

  return merged;
}

/**
 * 智能合并本地与云端状态：按墓碑避免删除复活，桌面合入时避让网格重叠，笔记按较新修改时间取胜，本地密钥与缓存始终保留。
 */
export function mergeTabosStates(
  localRaw: PersistedState,
  remoteRaw: PersistedState,
  options?: { tombstones?: SyncTombstones; now?: number }
): PersistedState {
  const now = options?.now ?? Date.now();
  const combinedTombstones = mergeTombstones(
    extractTombstonesFromRaw(remoteRaw, now),
    options?.tombstones ?? {},
    now
  );

  const local = serializeStateForCloud(localRaw);
  const remote = serializeStateForCloud(remoteRaw);

  const mergedNotes = mergeById(remote.notes, local.notes, combinedTombstones.notes, (r, l) => {
    const rTime = r.dateModified ?? r.dateAdded ?? 0;
    const lTime = l.dateModified ?? l.dateAdded ?? 0;
    return lTime > rTime ? l : r;
  });

  const candidate: PersistedState = {
    ...remote,
    version: Math.max(local.version, remote.version),
    screens: mergeScreens(remote.screens, local.screens, combinedTombstones),
    activeScreenId: '',
    dock: mergeById(remote.dock, local.dock, combinedTombstones.dock).slice(0, 14),
    todos: mergeById(remote.todos, local.todos, combinedTombstones.todos),
    todosHistory: mergeById(
      remote.todosHistory,
      local.todosHistory,
      combinedTombstones.todosHistory
    ),
    todoLists: mergeById(
      remote.todoLists ?? [],
      local.todoLists ?? [],
      combinedTombstones.todoLists
    ),
    notes: mergedNotes,
    habits: mergeById(remote.habits, local.habits, combinedTombstones.habits),
    calendars: mergeById(
      remote.calendars ?? [],
      local.calendars ?? [],
      combinedTombstones.calendars
    ),
    calendarEvents: mergeById(
      remote.calendarEvents ?? [],
      local.calendarEvents ?? [],
      combinedTombstones.calendarEvents
    ),
    calendarPrefs: remote.calendarPrefs ?? local.calendarPrefs,
    loadedImages: mergeById(remote.loadedImages, local.loadedImages),
    searchHistory: [],
    weatherCities: mergeById(
      remote.weatherCities ?? [],
      local.weatherCities ?? [],
      combinedTombstones.weatherCities
    ),
    settings: remote.settings,
  };

  return hydrateCloudStateForLocal(candidate, localRaw) ?? localRaw;
}
