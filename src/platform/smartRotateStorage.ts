import type { WidgetType } from '../types';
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
  isExtensionStorageAvailable,
  loadAuxData,
  readWidgetSnapshot,
  saveAuxData,
} from './storage';

export const SMART_ROTATE_SIGNALS_KEY = 'tabos_smart_rotate_signals_v1';
export const SMART_ROTATE_RUNTIME_KEY = 'tabos_smart_rotate_runtime_v1';
const DOWNLOADS_SNAPSHOT_KEY = 'downloads';
const SCREEN_TIME_SNAPSHOT_KEY = 'screen_time_v1';
const RECENT_DOWNLOAD_WINDOW_MS = 30 * 60 * 1000;
const INTERACTION_THROTTLE_MS = 10_000;

let signalsCache: SmartRotateSignalStore | null = null;
let runtimeCache: SmartRotateRuntimeState | null = null;
let hydratePromise: Promise<void> | null = null;
const lastInteractionAtByType = new Map<WidgetType, number>();
const changeListeners = new Set<() => void>();

function notifyChange(): void {
  changeListeners.forEach((listener) => listener());
}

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
  const snap = readWidgetSnapshot(SCREEN_TIME_SNAPSHOT_KEY, isRawScreenTimeSnapshot);
  if (!snap || !snap.hasPerm) return null;
  return {
    totalVisits: snap.stats.totalVisits,
    deltaPercent: typeof snap.stats.deltaPercent === 'number' ? snap.stats.deltaPercent : null,
  };
}
