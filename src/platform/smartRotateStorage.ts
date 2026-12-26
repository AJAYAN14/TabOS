import type { Screen, WidgetType } from '../types';
import {
  computeManualPinUntilMs,
  createEmptyRuntimeState,
  createEmptySignalStore,
  getBucketKey,
  recordWidgetInteractionSignal,
  type SmartRotateDownloadSignal,
  type SmartRotateRuntimeState,
  type SmartRotateScreenTimeSignal,
  type SmartRotateSignalStore,
} from '../engine/smartRotate';
import {
  hasOptionalPermissions,
  isExtensionEnv,
  queryBrowserDownloads,
  queryBrowserHistory,
} from './browser';
import {
  isExtensionStorageAvailable,
  loadAuxData,
  readWidgetSnapshot,
  saveAuxData,
  subscribeWidgetSnapshot,
  writeWidgetSnapshot,
} from './storage';

export const SMART_ROTATE_SIGNALS_KEY = 'tabos_smart_rotate_signals_v1';
export const SMART_ROTATE_RUNTIME_KEY = 'tabos_smart_rotate_runtime_v1';
const DOWNLOADS_SNAPSHOT_KEY = 'downloads';
const SCREEN_TIME_SNAPSHOT_KEY = 'screen_time_v1';
const RECENT_DOWNLOAD_WINDOW_MS = 30 * 60 * 1000;
const INTERACTION_THROTTLE_MS = 10_000;
const BG_DOWNLOADS_MIN_INTERVAL_MS = 5_000;
const BG_SCREEN_TIME_MIN_INTERVAL_MS = 5 * 60 * 1000;

let signalsCache: SmartRotateSignalStore | null = null;
let runtimeCache: SmartRotateRuntimeState | null = null;
let hydratePromise: Promise<void> | null = null;
let liveScreenTimeSignal: SmartRotateScreenTimeSignal | null = null;
let lastBgDownloadsPollAt = 0;
let lastBgScreenTimePollAt = 0;
let bgDownloadsInFlight: Promise<void> | null = null;
let bgScreenTimeInFlight: Promise<void> | null = null;
const lastInteractionAtByType = new Map<WidgetType, number>();
const changeListeners = new Set<() => void>();

function notifyChange(): void {
  changeListeners.forEach((listener) => listener());
}

subscribeWidgetSnapshot((key) => {
  if (key === DOWNLOADS_SNAPSHOT_KEY || key === SCREEN_TIME_SNAPSHOT_KEY) {
    if (key === SCREEN_TIME_SNAPSHOT_KEY) {
      liveScreenTimeSignal = null;
    }
    notifyChange();
  }
});

export function subscribeSmartRotateMeta(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

function isSignalStore(raw: unknown): raw is SmartRotateSignalStore {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<SmartRotateSignalStore>;
  return Boolean(candidate.buckets && typeof candidate.buckets === 'object' && !Array.isArray(candidate.buckets));
}

function isRuntimeState(raw: unknown): raw is SmartRotateRuntimeState {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<SmartRotateRuntimeState>;
  return Boolean(
    candidate.pins &&
      typeof candidate.pins === 'object' &&
      !Array.isArray(candidate.pins) &&
      candidate.lastAutoSwitchAt &&
      typeof candidate.lastAutoSwitchAt === 'object' &&
      !Array.isArray(candidate.lastAutoSwitchAt)
  );
}

function pruneExpiredRuntime(
  state: SmartRotateRuntimeState,
  now: Date
): SmartRotateRuntimeState {
  const nowMs = now.getTime();
  const bucketKey = getBucketKey(now);
  const nextPins: SmartRotateRuntimeState['pins'] = {};
  for (const [id, pin] of Object.entries(state.pins)) {
    if (pin && pin.pinnedUntil > nowMs && pin.bucketKey === bucketKey) {
      nextPins[id] = pin;
    }
  }
  return {
    pins: nextPins,
    lastAutoSwitchAt: { ...state.lastAutoSwitchAt },
  };
}

function readSyncLocalAux<T>(key: string, validate: (v: unknown) => v is T): T | null {
  if (isExtensionStorageAvailable() || typeof localStorage === 'undefined') {
    return null;
  }
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return validate(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function getSmartRotateSignals(): SmartRotateSignalStore {
  if (signalsCache) return signalsCache;
  signalsCache = readSyncLocalAux(SMART_ROTATE_SIGNALS_KEY, isSignalStore) ?? createEmptySignalStore();
  return signalsCache;
}

export function getSmartRotateRuntime(now: Date = new Date()): SmartRotateRuntimeState {
  if (!runtimeCache) {
    const raw = readSyncLocalAux(SMART_ROTATE_RUNTIME_KEY, isRuntimeState) ?? createEmptyRuntimeState();
    runtimeCache = pruneExpiredRuntime(raw, now);
  }
  return runtimeCache;
}

export async function hydrateSmartRotateStorage(): Promise<void> {
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    try {
      const [rawSignals, rawRuntime] = await Promise.all([
        loadAuxData<unknown>(SMART_ROTATE_SIGNALS_KEY),
        loadAuxData<unknown>(SMART_ROTATE_RUNTIME_KEY),
      ]);
      signalsCache = isSignalStore(rawSignals) ? rawSignals : createEmptySignalStore();
      runtimeCache = pruneExpiredRuntime(
        isRuntimeState(rawRuntime) ? rawRuntime : createEmptyRuntimeState(),
        new Date()
      );
      notifyChange();
    } catch {
      signalsCache = signalsCache ?? createEmptySignalStore();
      runtimeCache = runtimeCache ?? createEmptyRuntimeState();
    }
  })();
  return hydratePromise;
}

function persistRuntime(next: SmartRotateRuntimeState): void {
  runtimeCache = next;
  void saveAuxData(SMART_ROTATE_RUNTIME_KEY, next);
  notifyChange();
}

export function setStackManualPin(
  stackId: string,
  now: Date = new Date(),
  mutedUrgentKey?: string
): number {
  const pinnedUntil = computeManualPinUntilMs(now);
  const current = pruneExpiredRuntime(getSmartRotateRuntime(now), now);
  persistRuntime({
    ...current,
    pins: {
      ...current.pins,
      [stackId]: {
        pinnedUntil,
        bucketKey: getBucketKey(now),
        ...(mutedUrgentKey ? { mutedUrgentKey } : {}),
      },
    },
  });
  return pinnedUntil;
}

export function clearStackManualPin(stackId: string, now: Date = new Date()): void {
  const current = getSmartRotateRuntime(now);
  if (!(stackId in current.pins)) return;
  const nextPins = { ...current.pins };
  delete nextPins[stackId];
  persistRuntime({ ...current, pins: nextPins });
}

export function recordStackAutoSwitch(stackId: string, atMs: number = Date.now()): void {
  const current = getSmartRotateRuntime(new Date(atMs));
  persistRuntime({
    ...current,
    lastAutoSwitchAt: {
      ...current.lastAutoSwitchAt,
      [stackId]: atMs,
    },
  });
}

export function removeStackRuntimeEntry(stackId: string, now: Date = new Date()): void {
  if (!stackId) return;
  const current = getSmartRotateRuntime(now);
  if (!(stackId in current.pins) && !(stackId in current.lastAutoSwitchAt)) {
    return;
  }
  const nextPins = { ...current.pins };
  const nextLastAuto = { ...current.lastAutoSwitchAt };
  delete nextPins[stackId];
  delete nextLastAuto[stackId];
  persistRuntime({
    pins: nextPins,
    lastAutoSwitchAt: nextLastAuto,
  });
}

export function collectActiveStackIds(screens: readonly Screen[]): Set<string> {
  const ids = new Set<string>();
  for (const screen of screens) {
    if (!Array.isArray(screen.layout)) continue;
    for (const item of screen.layout) {
      if (item?.data?.type === 'stack' && item.id) {
        ids.add(item.id);
      }
    }
  }
  return ids;
}

export function pruneOrphanStackRuntime(
  activeStackIds: ReadonlySet<string>,
  now: Date = new Date()
): void {
  const current = getSmartRotateRuntime(now);
  let mutated = false;
  const nextPins: SmartRotateRuntimeState['pins'] = {};
  const nextLastAuto: SmartRotateRuntimeState['lastAutoSwitchAt'] = {};

  for (const [id, pin] of Object.entries(current.pins)) {
    if (activeStackIds.has(id)) {
      nextPins[id] = pin;
    } else {
      mutated = true;
    }
  }
  for (const [id, ts] of Object.entries(current.lastAutoSwitchAt)) {
    if (activeStackIds.has(id)) {
      nextLastAuto[id] = ts;
    } else {
      mutated = true;
    }
  }
  if (mutated) {
    persistRuntime({
      pins: nextPins,
      lastAutoSwitchAt: nextLastAuto,
    });
  }
}

export function recordStackInteraction(widgetType: WidgetType, now: Date = new Date()): void {
  const nowMs = now.getTime();
  const prevAt = lastInteractionAtByType.get(widgetType) ?? 0;
  if (nowMs - prevAt < INTERACTION_THROTTLE_MS) return;
  lastInteractionAtByType.set(widgetType, nowMs);

  const next = recordWidgetInteractionSignal(getSmartRotateSignals(), widgetType, now);
  signalsCache = next;
  void saveAuxData(SMART_ROTATE_SIGNALS_KEY, next);
  notifyChange();
}

export async function clearSmartRotateData(): Promise<void> {
  lastInteractionAtByType.clear();
  liveScreenTimeSignal = null;
  lastBgDownloadsPollAt = 0;
  lastBgScreenTimePollAt = 0;
  signalsCache = createEmptySignalStore();
  runtimeCache = createEmptyRuntimeState();
  hydratePromise = null;
  await Promise.all([
    saveAuxData(SMART_ROTATE_SIGNALS_KEY, signalsCache),
    saveAuxData(SMART_ROTATE_RUNTIME_KEY, runtimeCache),
  ]);
  notifyChange();
}

interface RawDownloadsSnapshot {
  hasPerm: boolean;
  items: Array<{
    state?: string;
    endTime?: string;
    startTime?: string;
    exists?: boolean;
  }>;
}

function isRawDownloadsSnapshot(raw: unknown): raw is RawDownloadsSnapshot {
  if (!raw || typeof raw !== 'object') return false;
  const cand = raw as Partial<RawDownloadsSnapshot>;
  return typeof cand.hasPerm === 'boolean' && Array.isArray(cand.items);
}

export function readDownloadsSignal(now: Date = new Date()): SmartRotateDownloadSignal | null {
  const snap = readWidgetSnapshot(DOWNLOADS_SNAPSHOT_KEY, isRawDownloadsSnapshot);
  if (!snap || !snap.hasPerm) return null;
  const nowMs = now.getTime();
  let activeCount = 0;
  let recentCompletedCount = 0;
  for (const item of snap.items) {
    if (item.exists === false) continue;
    if (item.state === 'in_progress') {
      activeCount += 1;
      continue;
    }
    if (item.state === 'complete') {
      const ts = Date.parse(item.endTime ?? item.startTime ?? '');
      if (Number.isFinite(ts) && nowMs - ts >= 0 && nowMs - ts <= RECENT_DOWNLOAD_WINDOW_MS) {
        recentCompletedCount += 1;
      }
    }
  }
  return { activeCount, recentCompletedCount };
}

interface RawScreenTimeSnapshot {
  hasPerm: boolean;
  stats: {
    totalVisits: number;
    deltaPercent: number | null;
  };
}

function isRawScreenTimeSnapshot(raw: unknown): raw is RawScreenTimeSnapshot {
  if (!raw || typeof raw !== 'object') return false;
  const cand = raw as Partial<RawScreenTimeSnapshot>;
  return (
    typeof cand.hasPerm === 'boolean' &&
    Boolean(cand.stats) &&
    typeof cand.stats?.totalVisits === 'number'
  );
}

export function readScreenTimeSignal(): SmartRotateScreenTimeSignal | null {
  if (liveScreenTimeSignal) {
    return liveScreenTimeSignal;
  }
  const snap = readWidgetSnapshot(SCREEN_TIME_SNAPSHOT_KEY, isRawScreenTimeSnapshot);
  if (!snap || !snap.hasPerm) return null;
  return {
    totalVisits: snap.stats.totalVisits,
    deltaPercent: typeof snap.stats.deltaPercent === 'number' ? snap.stats.deltaPercent : null,
  };
}

/**
 * 为处于叠放后台未挂载槽位的下载小组件静默同步浏览器下载快照（不主动发起权限弹窗）。
 */
export async function refreshBackgroundDownloadsSignal(force = false): Promise<void> {
  if (!isExtensionEnv()) return;
  const nowMs = Date.now();
  if (!force && nowMs - lastBgDownloadsPollAt < BG_DOWNLOADS_MIN_INTERVAL_MS) return;
  if (bgDownloadsInFlight) return bgDownloadsInFlight;

  bgDownloadsInFlight = (async () => {
    try {
      lastBgDownloadsPollAt = Date.now();
      const granted = await hasOptionalPermissions(['downloads']);
      if (!granted) return;
      const rows = await queryBrowserDownloads(16);
      writeWidgetSnapshot(DOWNLOADS_SNAPSHOT_KEY, {
        hasPerm: true,
        items: rows,
      });
    } catch {
      // ignore transient extension query failures
    } finally {
      bgDownloadsInFlight = null;
    }
  })();
  return bgDownloadsInFlight;
}

/**
 * 为处于叠放后台未挂载槽位的屏幕使用时间小组件静默计算访问量增量信号，
 * 仅写入内存信号缓存而不覆盖 UI 首屏完整域名统计快照。
 */
export async function refreshBackgroundScreenTimeSignal(force = false): Promise<void> {
  if (!isExtensionEnv()) return;
  const nowMs = Date.now();
  if (!force && nowMs - lastBgScreenTimePollAt < BG_SCREEN_TIME_MIN_INTERVAL_MS) return;
  if (bgScreenTimeInFlight) return bgScreenTimeInFlight;

  bgScreenTimeInFlight = (async () => {
    try {
      lastBgScreenTimePollAt = Date.now();
      const granted = await hasOptionalPermissions(['history']);
      if (!granted) return;
      const [todayRows, yesterdayRows] = await Promise.all([
        queryBrowserHistory({ range: 'today', sortBy: 'recent', maxResults: 300 }),
        queryBrowserHistory({ range: 'yesterday', sortBy: 'recent', maxResults: 300 }),
      ]);
      const deltaPercent =
        yesterdayRows.length > 0
          ? Math.round(((todayRows.length - yesterdayRows.length) / yesterdayRows.length) * 100)
          : null;
      const next: SmartRotateScreenTimeSignal = {
        totalVisits: todayRows.length,
        deltaPercent,
      };
      const changed =
        !liveScreenTimeSignal ||
        liveScreenTimeSignal.totalVisits !== next.totalVisits ||
        liveScreenTimeSignal.deltaPercent !== next.deltaPercent;
      liveScreenTimeSignal = next;
      if (changed) {
        notifyChange();
      }
    } catch {
      // ignore transient extension query failures
    } finally {
      bgScreenTimeInFlight = null;
    }
  })();
  return bgScreenTimeInFlight;
}
