import type { AiQuotaSnapshot } from '../types';

export const AI_QUOTA_HISTORY_KEY = 'tabos_ai_quota_history_v1';
export const AI_QUOTA_HISTORY_RETENTION_DAYS = 120;

export interface AiQuotaDayRecord {
  totalDelta: number;
  hourly: number[];
  byAccount: Record<string, number>;
  sampleCount: number;
}

export interface AiQuotaLastSample {
  pct: number;
  updatedAt: number;
  windowId: string;
}

export interface AiQuotaHistoryStore {
  version: 1;
  days: Record<string, AiQuotaDayRecord>;
  lastByAccount: Record<string, AiQuotaLastSample>;
}

export interface AiQuotaHeatmapCell {
  dateKey: string;
  month: number;
  day: number;
  weekday: number;
  value: number;
  level: 0 | 1 | 2 | 3 | 4;
  sampleCount: number;
  isToday: boolean;
  isFuture: boolean;
}

export interface AiQuotaHourlyPoint {
  hour: number;
  delta: number;
  cumulative: number;
}

export interface AiQuotaHourlySeries {
  dateKey: string;
  points: AiQuotaHourlyPoint[];
  totalDelta: number;
  maxDelta: number;
  peakHour: number | null;
  sampleCount: number;
}

export function createEmptyAiQuotaHistory(): AiQuotaHistoryStore {
  return {
    version: 1,
    days: {},
    lastByAccount: {},
  };
}

export function normalizeAiQuotaHistory(raw: unknown): AiQuotaHistoryStore {
  if (!raw || typeof raw !== 'object') {
    return createEmptyAiQuotaHistory();
  }
  const obj = raw as Partial<AiQuotaHistoryStore>;
  const days: Record<string, AiQuotaDayRecord> = {};
  if (obj.days && typeof obj.days === 'object') {
    for (const [key, val] of Object.entries(obj.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !val || typeof val !== 'object') continue;
      const rec = val as Partial<AiQuotaDayRecord>;
      const hourly = Array.isArray(rec.hourly) && rec.hourly.length === 24
        ? rec.hourly.map((n) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0))
        : Array.from({ length: 24 }, () => 0);
      const byAccount: Record<string, number> = {};
      if (rec.byAccount && typeof rec.byAccount === 'object') {
        for (const [accId, accVal] of Object.entries(rec.byAccount)) {
          if (typeof accVal === 'number' && Number.isFinite(accVal) && accVal > 0) {
            byAccount[accId] = accVal;
          }
        }
      }
      days[key] = {
        totalDelta:
          typeof rec.totalDelta === 'number' && Number.isFinite(rec.totalDelta) && rec.totalDelta > 0
            ? rec.totalDelta
            : 0,
        hourly,
        byAccount,
        sampleCount:
          typeof rec.sampleCount === 'number' && Number.isFinite(rec.sampleCount) && rec.sampleCount > 0
            ? Math.floor(rec.sampleCount)
            : 0,
      };
    }
  }
  const lastByAccount: Record<string, AiQuotaLastSample> = {};
  if (obj.lastByAccount && typeof obj.lastByAccount === 'object') {
    for (const [accId, sample] of Object.entries(obj.lastByAccount)) {
      if (!sample || typeof sample !== 'object') continue;
      const s = sample as Partial<AiQuotaLastSample>;
      if (
        typeof s.pct === 'number' &&
        Number.isFinite(s.pct) &&
        typeof s.updatedAt === 'number' &&
        Number.isFinite(s.updatedAt) &&
        typeof s.windowId === 'string'
      ) {
        lastByAccount[accId] = {
          pct: Math.max(0, Math.min(100, s.pct)),
          updatedAt: s.updatedAt,
          windowId: s.windowId,
        };
      }
    }
  }
  return {
    version: 1,
    days,
    lastByAccount,
  };
}

export function formatLocalDateKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDisplayDateLabel(dateKey: string, todayKey: string): string {
  if (dateKey === todayKey) return '今日';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  return `${Number(match[2])}月${Number(match[3])}日`;
}

function roundDelta(val: number): number {
  return Math.round(val * 10) / 10;
}

function createEmptyDay(): AiQuotaDayRecord {
  return {
    totalDelta: 0,
    hourly: Array.from({ length: 24 }, () => 0),
    byAccount: {},
    sampleCount: 0,
  };
}

function pruneOldDays(days: Record<string, AiQuotaDayRecord>, nowMs: number): Record<string, AiQuotaDayRecord> {
  const cutoffMs = nowMs - AI_QUOTA_HISTORY_RETENTION_DAYS * 86_400_000;
  const cutoffKey = formatLocalDateKey(cutoffMs);
  const next: Record<string, AiQuotaDayRecord> = {};
  for (const [k, v] of Object.entries(days)) {
    if (k >= cutoffKey) {
      next[k] = v;
    }
  }
  return next;
}

export function recordQuotaSnapshotSample(
  store: AiQuotaHistoryStore,
  snap: AiQuotaSnapshot,
  nowMs = snap.updatedAt || Date.now()
): AiQuotaHistoryStore {
  if (snap.status === 'auth-required' || snap.status === 'error') {
    return store;
  }
  const primaryWin = snap.windows[0];
  if (!primaryWin || !Number.isFinite(primaryWin.percentage)) {
    return store;
  }

  const pct = Math.max(0, Math.min(100, primaryWin.percentage));
  const windowId = primaryWin.id || 'primary';
  const prev = store.lastByAccount[snap.accountId];
  const dateKey = formatLocalDateKey(nowMs);
  const hour = Math.max(0, Math.min(23, new Date(nowMs).getHours()));

  let delta = 0;
  if (prev && prev.windowId === windowId) {
    // 仅记录正向消耗增长；若百分比回落（例如 5h 窗口重置归零），不计负消耗
    if (pct > prev.pct) {
      delta = roundDelta(pct - prev.pct);
    }
  }

  const existingDay = store.days[dateKey] ?? createEmptyDay();
  const nextHourly = [...existingDay.hourly];
  if (delta > 0) {
    nextHourly[hour] = roundDelta(nextHourly[hour] + delta);
  }
  const nextByAccount = { ...existingDay.byAccount };
  if (delta > 0) {
    nextByAccount[snap.accountId] = roundDelta((nextByAccount[snap.accountId] ?? 0) + delta);
  }

  const nextDays = pruneOldDays(
    {
      ...store.days,
      [dateKey]: {
        totalDelta: roundDelta(existingDay.totalDelta + delta),
        hourly: nextHourly,
        byAccount: nextByAccount,
        sampleCount: existingDay.sampleCount + 1,
      },
    },
    nowMs
  );

  return {
    version: 1,
    days: nextDays,
    lastByAccount: {
      ...store.lastByAccount,
      [snap.accountId]: {
        pct,
        updatedAt: nowMs,
        windowId,
      },
    },
  };
}

function getHeatLevel(value: number, maxValue: number): 0 | 1 | 2 | 3 | 4 {
  if (value <= 0 || maxValue <= 0) return 0;
  const ratio = value / maxValue;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.78) return 3;
  return 4;
}

export function buildHeatmapGrid(
  store: AiQuotaHistoryStore,
  weeks = 12,
  todayMs = Date.now()
): {
  columns: AiQuotaHeatmapCell[][];
  maxValue: number;
  totalDelta: number;
  activeDays: number;
  todayKey: string;
} {
  const safeWeeks = Math.max(4, Math.min(26, Math.floor(weeks)));
  const today = new Date(todayMs);
  today.setHours(12, 0, 0, 0);
  const todayKey = formatLocalDateKey(today.getTime());

  // 按周一(0) ~ 周日(6) 对齐
  const jsDay = today.getDay();
  const offsetFromMonday = (jsDay + 6) % 7;
  const endOfCurrentWeek = new Date(today);
  endOfCurrentWeek.setDate(today.getDate() + (6 - offsetFromMonday));

  const startDate = new Date(endOfCurrentWeek);
  startDate.setDate(endOfCurrentWeek.getDate() - (safeWeeks * 7 - 1));

  const flat: Omit<AiQuotaHeatmapCell, 'level'>[] = [];
  let maxValue = 0;
  let totalDelta = 0;
  let activeDays = 0;

  for (let i = 0; i < safeWeeks * 7; i++) {
    const cur = new Date(startDate);
    cur.setDate(startDate.getDate() + i);
    const key = formatLocalDateKey(cur.getTime());
    const rec = store.days[key];
    const value = rec ? roundDelta(rec.totalDelta) : 0;
    const isFuture = key > todayKey;
    if (!isFuture) {
      totalDelta = roundDelta(totalDelta + value);
      if (value > 0) activeDays += 1;
      if (value > maxValue) maxValue = value;
    }
    flat.push({
      dateKey: key,
      month: cur.getMonth() + 1,
      day: cur.getDate(),
      weekday: i % 7,
      value,
      sampleCount: rec?.sampleCount ?? 0,
      isToday: key === todayKey,
      isFuture,
    });
  }

  const columns: AiQuotaHeatmapCell[][] = [];
  for (let w = 0; w < safeWeeks; w++) {
    const col: AiQuotaHeatmapCell[] = [];
    for (let d = 0; d < 7; d++) {
      const item = flat[w * 7 + d];
      col.push({
        ...item,
        level: item.isFuture ? 0 : getHeatLevel(item.value, maxValue),
      });
    }
    columns.push(col);
  }

  return { columns, maxValue, totalDelta, activeDays, todayKey };
}

export function buildHourlySeries(
  store: AiQuotaHistoryStore,
  dateKey: string
): AiQuotaHourlySeries {
  const rec = store.days[dateKey];
  const hourly = rec?.hourly ?? Array.from({ length: 24 }, () => 0);

  let cumulative = 0;
  let maxDelta = 0;
  let peakHour: number | null = null;
  const points: AiQuotaHourlyPoint[] = [];

  for (let h = 0; h < 24; h++) {
    const delta = roundDelta(hourly[h] ?? 0);
    cumulative = roundDelta(cumulative + delta);
    if (delta > maxDelta) {
      maxDelta = delta;
      peakHour = h;
    }
    points.push({ hour: h, delta, cumulative });
  }

  return {
    dateKey,
    points,
    totalDelta: roundDelta(rec?.totalDelta ?? cumulative),
    maxDelta,
    peakHour,
    sampleCount: rec?.sampleCount ?? 0,
  };
}

export function hasAnyHistoryDelta(store: AiQuotaHistoryStore): boolean {
  return Object.values(store.days).some((d) => d.totalDelta > 0);
}
