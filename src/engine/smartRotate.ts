import type {
  CalendarEvent,
  CalendarGroup,
  CountdownRepeat,
  CountdownWidgetData,
  HabitItem,
  NoteItem,
  RssWidgetData,
  StackChildWidgetData,
  TodoItem,
  TodoList,
  WeatherWidgetData,
  WidgetStackData,
  WidgetType,
} from '../types';
import { getLunarDateInfo, getOccurrencesForDate, parseTimeMinutes, toDateKey } from './calendar';
import { isHabitScheduledToday } from './habits';
import {
  filterTodos,
  getLocalDateKey,
  isTodoDueTodayOrOverdue,
  isTodoOverdue,
  resolveTodoFilter,
} from './todo';

export type SmartRotateTimeBucket = 'morning' | 'day' | 'evening' | 'night';

export type SmartRotateReasonCode =
  | 'timer_running'
  | 'timer_done'
  | 'countdown_today'
  | 'countdown_tomorrow'
  | 'downloads_active'
  | 'downloads_recent'
  | 'calendar_now'
  | 'calendar_soon'
  | 'calendar_today'
  | 'calendar_holiday'
  | 'todo_overdue'
  | 'todo_flagged'
  | 'todo_today'
  | 'habit_reminder'
  | 'habit_evening'
  | 'habit_pending'
  | 'weather_rain'
  | 'weather_aqi'
  | 'weather_sun'
  | 'rss_fresh'
  | 'note_recent'
  | 'routine'
  | 'slot_morning'
  | 'slot_day'
  | 'slot_evening'
  | 'slot_night'
  | 'fallback';

export interface SmartRotateDownloadSignal {
  activeCount: number;
  recentCompletedCount: number;
}

export interface SmartRotateScreenTimeSignal {
  totalVisits: number;
  deltaPercent: number | null;
}

export interface SmartRotateSignalBucketEntry {
  score: number;
  updatedAt: number;
}

export interface SmartRotateSignalStore {
  buckets: Record<string, SmartRotateSignalBucketEntry>;
}

export interface SmartRotateManualPin {
  pinnedUntil: number;
  bucketKey: string;
  mutedUrgentKey?: string;
}

export interface SmartRotateRuntimeState {
  pins: Record<string, SmartRotateManualPin>;
  lastAutoSwitchAt: Record<string, number>;
}

export interface SmartRotateContext {
  now: Date;
  todos: readonly TodoItem[];
  todoLists: readonly TodoList[];
  habits: readonly HabitItem[];
  notes: readonly NoteItem[];
  calendars: readonly CalendarGroup[];
  calendarEvents: readonly CalendarEvent[];
  downloads: SmartRotateDownloadSignal | null;
  screenTime: SmartRotateScreenTimeSignal | null;
  signals: SmartRotateSignalStore;
}

export interface SmartRotateCardScore {
  index: number;
  type: StackChildWidgetData['type'];
  score: number;
  urgent: boolean;
  urgentKey?: string;
  reasonCode: SmartRotateReasonCode;
  reasonCount?: number;
}

export interface SmartRotateDecision {
  enabled: boolean;
  currentIndex: number;
  recommendedIndex: number;
  shouldSwitch: boolean;
  isUrgent: boolean;
  isPinned: boolean;
  pinnedUntil: number | null;
  topReason: SmartRotateCardScore | null;
  scores: SmartRotateCardScore[];
}

export const SCORE_HYSTERESIS = 15;
export const MIN_DWELL_MS = 15 * 60 * 1000;
export const MANUAL_COOLDOWN_MS = 2 * 60 * 60 * 1000;
export const URGENT_SCORE_THRESHOLD = 80;
export const SIGNAL_HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_ROUTINE_BONUS = 24;
const SIGNAL_MAX_ENTRIES = 160;
const RSS_FRESH_WINDOW_MS = 3 * 60 * 60 * 1000;
const NOTE_RECENT_WINDOW_MS = 6 * 60 * 60 * 1000;

const SLOT_PRIORS: Record<SmartRotateTimeBucket, Partial<Record<WidgetType, number>>> = {
  morning: {
    weather: 26,
    calendar: 22,
    todo: 20,
    clock: 16,
    habits: 16,
    rss: 6,
  },
  day: {
    todo: 24,
    calendar: 22,
    shortcuts: 16,
    countdown: 14,
    ai: 12,
    translate: 12,
    calculator: 12,
    rss: 12,
    notepad: 10,
    search: 10,
  },
  evening: {
    habits: 24,
    'screen-time': 22,
    weather: 18,
    rss: 18,
    history: 14,
    calendar: 12,
    notepad: 10,
  },
  night: {
    clock: 26,
    weather: 20,
    calendar: 14,
    todo: 12,
    'screen-time': 10,
  },
};

const WEEKEND_ADJUSTMENTS: Partial<Record<SmartRotateTimeBucket, Partial<Record<WidgetType, number>>>> = {
  morning: {
    weather: 4,
    habits: 4,
    todo: -4,
  },
  day: {
    weather: 8,
    rss: 8,
    history: 6,
    todo: -8,
    calendar: -4,
    shortcuts: -4,
  },
  evening: {
    rss: 6,
    history: 4,
  },
};

const SLOT_REASON_MAP: Record<SmartRotateTimeBucket, SmartRotateReasonCode> = {
  morning: 'slot_morning',
  day: 'slot_day',
  evening: 'slot_evening',
  night: 'slot_night',
};

const BAD_WEATHER_TEXT_RE = /雨|雪|雷|暴|冰雹|雾|霾|沙尘|台风|rain|snow|storm|thunder|hail|fog|haze/i;
const BAD_WEATHER_ICON_RE = /^(3\d\d|4\d\d|50[0-9]|51[0-5])$/;

export function isStackAutoRotateEnabled(
  data?: Pick<WidgetStackData, 'autoRotate'> | null
): boolean {
  return data?.autoRotate !== false;
}

export function getTimeBucket(now: Date): SmartRotateTimeBucket {
  const hour = now.getHours();
  if (hour >= 5 && hour < 10) return 'morning';
  if (hour >= 10 && hour < 18) return 'day';
  if (hour >= 18 && hour < 23) return 'evening';
  return 'night';
}

export function isWeekendDay(now: Date): boolean {
  const day = now.getDay();
  return day === 0 || day === 6;
}

export function getBucketKey(now: Date): string {
  return `${getTimeBucket(now)}:${isWeekendDay(now) ? 'we' : 'wd'}`;
}

export function getNextTimeBucketBoundaryMs(now: Date): number {
  const hour = now.getHours();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  if (hour < 5) {
    next.setHours(5);
  } else if (hour < 10) {
    next.setHours(10);
  } else if (hour < 18) {
    next.setHours(18);
  } else if (hour < 23) {
    next.setHours(23);
  } else {
    next.setDate(next.getDate() + 1);
    next.setHours(5);
  }
  return next.getTime();
}

export function computeManualPinUntilMs(now: Date): number {
  return Math.min(now.getTime() + MANUAL_COOLDOWN_MS, getNextTimeBucketBoundaryMs(now));
}

export function createEmptySignalStore(): SmartRotateSignalStore {
  return { buckets: {} };
}

export function createEmptyRuntimeState(): SmartRotateRuntimeState {
  return { pins: {}, lastAutoSwitchAt: {} };
}

function makeSignalEntryKey(widgetType: WidgetType, bucketKey: string): string {
  return `${bucketKey}:${widgetType}`;
}

function getDecayedScore(
  entry: SmartRotateSignalBucketEntry | undefined,
  nowMs: number
): number {
  if (!entry || !Number.isFinite(entry.score) || entry.score <= 0) return 0;
  const elapsed = Math.max(0, nowMs - entry.updatedAt);
  const decay = Math.pow(0.5, elapsed / SIGNAL_HALF_LIFE_MS);
  return entry.score * decay;
}

/**
 * 按当前「时段桶 × 工作日/周末 × 组件类型」执行指数衰减后累加交互热度。
 */
export function recordWidgetInteractionSignal(
  store: SmartRotateSignalStore,
  widgetType: WidgetType,
  now: Date
): SmartRotateSignalStore {
  const nowMs = now.getTime();
  const key = makeSignalEntryKey(widgetType, getBucketKey(now));
  const prev = store.buckets[key];
  const nextScore = getDecayedScore(prev, nowMs) + 1;
  const nextBuckets: Record<string, SmartRotateSignalBucketEntry> = {
    ...store.buckets,
    [key]: { score: Number(nextScore.toFixed(4)), updatedAt: nowMs },
  };

  const keys = Object.keys(nextBuckets);
  if (keys.length > SIGNAL_MAX_ENTRIES) {
    keys.sort(
      (a, b) =>
        getDecayedScore(nextBuckets[a], nowMs) - getDecayedScore(nextBuckets[b], nowMs)
    );
    const removeCount = keys.length - SIGNAL_MAX_ENTRIES;
    for (let i = 0; i < removeCount; i += 1) {
      delete nextBuckets[keys[i]];
    }
  }

  return { buckets: nextBuckets };
}

function computeRoutineBonus(
  store: SmartRotateSignalStore,
  widgetType: WidgetType,
  now: Date
): number {
  const nowMs = now.getTime();
  const key = makeSignalEntryKey(widgetType, getBucketKey(now));
  const decayed = getDecayedScore(store.buckets[key], nowMs);
  if (decayed <= 0.01) return 0;
  // ln(1 + 2x) / ln(1 + 16) 在约 8 次高频交互时趋近上限 24 分
  const normalized = Math.min(1, Math.log1p(decayed * 2) / Math.log1p(16));
  return Math.round(normalized * MAX_ROUTINE_BONUS);
}

function getDaysInSolarMonth(year: number, month1To12: number): number {
  return new Date(year, month1To12, 0).getDate();
}

export function resolveEffectiveCountdownDate(
  targetDateStr: string | undefined,
  repeat: CountdownRepeat | undefined,
  now: Date
): string | undefined {
  if (!targetDateStr || repeat !== 'yearly') return targetDateStr;
  const parts = targetDateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return targetDateStr;
  const [, month1, anchorDay] = parts;
  if (month1 < 1 || month1 > 12 || anchorDay < 1 || anchorDay > 31) return targetDateStr;

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  const thisYear = today.getFullYear();
  const thisYearDay = Math.min(anchorDay, getDaysInSolarMonth(thisYear, month1));
  const candidate = new Date(thisYear, month1 - 1, thisYearDay);
  candidate.setHours(0, 0, 0, 0);

  const finalYear = candidate.getTime() < today.getTime() ? thisYear + 1 : thisYear;
  const finalDay = Math.min(anchorDay, getDaysInSolarMonth(finalYear, month1));
  return `${finalYear}-${String(month1).padStart(2, '0')}-${String(finalDay).padStart(2, '0')}`;
}

function computeDateDaysDiff(targetDateStr: string | undefined, now: Date): number | null {
  if (!targetDateStr) return null;
  const parts = targetDateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  target.setHours(0, 0, 0, 0);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

function getEffectiveTimerRemainingSec(data: CountdownWidgetData, nowMs: number): number {
  if (data.status === 'running' && typeof data.endTime === 'number') {
    return Math.max(0, Math.ceil((data.endTime - nowMs) / 1000));
  }
  if (data.status === 'done') return 0;
  return Math.max(0, data.remainingSec ?? data.durationSec ?? 1500);
}

function parseHHMMToMinutes(hhmm?: string): number | null {
  if (!hhmm) return null;
  const match = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

function circularMinuteDistance(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, 1440 - diff);
}

interface EventSignal {
  bonus: number;
  urgent: boolean;
  reasonCode: SmartRotateReasonCode | null;
  reasonCount?: number;
}

const NO_EVENT: EventSignal = { bonus: 0, urgent: false, reasonCode: null };

function evaluateCountdownEvent(data: CountdownWidgetData, now: Date): EventSignal {
  const nowMs = now.getTime();
  if (data.mode === 'timer') {
    if (data.status === 'done') {
      return { bonus: 100, urgent: true, reasonCode: 'timer_done' };
    }
    if (data.status === 'running') {
      if (typeof data.endTime === 'number' && data.endTime <= nowMs) {
        return { bonus: 100, urgent: true, reasonCode: 'timer_done' };
      }
      if (getEffectiveTimerRemainingSec(data, nowMs) > 0) {
        return { bonus: 95, urgent: true, reasonCode: 'timer_running' };
      }
    }
    return NO_EVENT;
  }

  if (data.mode === 'stopwatch') {
    if (data.status === 'running' && typeof data.stopwatchStartMs === 'number') {
      return { bonus: 92, urgent: true, reasonCode: 'timer_running' };
    }
    return NO_EVENT;
  }

  const targetEntries =
    data.dates && data.dates.length > 0
      ? data.dates.map((item) => ({
          targetDate: item.targetDate,
          repeat: item.repeat ?? 'none',
        }))
      : [{ targetDate: data.targetDate, repeat: data.repeat ?? 'none' }];
  let hasTomorrow = false;
  for (const entry of targetEntries) {
    const effectiveDate = resolveEffectiveCountdownDate(entry.targetDate, entry.repeat, now);
    const diffDays = computeDateDaysDiff(effectiveDate, now);
    if (diffDays === 0) {
      return { bonus: 85, urgent: true, reasonCode: 'countdown_today' };
    }
    if (diffDays === 1) {
      hasTomorrow = true;
    }
  }
  if (hasTomorrow) {
    return { bonus: 55, urgent: false, reasonCode: 'countdown_tomorrow' };
  }
  return NO_EVENT;
}

function evaluateCalendarEvent(context: SmartRotateContext): EventSignal {
  const { now, calendarEvents, calendars } = context;
  const dateKey = toDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const occurrences = getOccurrencesForDate(dateKey, calendarEvents as CalendarEvent[], calendars as CalendarGroup[]);

  let hasOngoing = false;
  let nearestSoonMin = Number.POSITIVE_INFINITY;
  let hasUpcomingToday = false;

  for (const occ of occurrences) {
    if (occ.allDay) {
      hasUpcomingToday = true;
      continue;
    }
    if (nowMinutes >= occ.startMinutes - 5 && nowMinutes <= occ.endMinutes) {
      hasOngoing = true;
      continue;
    }
    const delta = occ.startMinutes - nowMinutes;
    if (delta > 0 && delta <= 90) {
      nearestSoonMin = Math.min(nearestSoonMin, delta);
    }
    if (occ.endMinutes > nowMinutes) {
      hasUpcomingToday = true;
    }
  }

  if (hasOngoing) {
    return { bonus: 90, urgent: true, reasonCode: 'calendar_now' };
  }
  if (nearestSoonMin <= 30) {
    return {
      bonus: 90,
      urgent: true,
      reasonCode: 'calendar_soon',
      reasonCount: Math.max(1, Math.round(nearestSoonMin)),
    };
  }
  if (nearestSoonMin <= 90) {
    return {
      bonus: 60,
      urgent: false,
      reasonCode: 'calendar_soon',
      reasonCount: Math.round(nearestSoonMin),
    };
  }
  if (hasUpcomingToday) {
    return { bonus: 28, urgent: false, reasonCode: 'calendar_today' };
  }

  const lunar = getLunarDateInfo(now);
  if (lunar.isHighlight) {
    return { bonus: 16, urgent: false, reasonCode: 'calendar_holiday' };
  }
  return NO_EVENT;
}

function evaluateTodoEvent(
  data: Extract<StackChildWidgetData, { type: 'todo' }>,
  context: SmartRotateContext
): EventSignal {
  const { now, todos, todoLists } = context;
  const todayKey = getLocalDateKey(now);
  const filter = resolveTodoFilter(data, todoLists as TodoList[]);
  const matched = filterTodos(
    todos as TodoItem[],
    filter,
    todoLists as TodoList[],
    todayKey,
    { excludeSubtasks: true }
  );
  if (matched.length === 0) return NO_EVENT;

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  let urgentTimedCount = 0;
  let flaggedOrHighCount = 0;
  let todayCount = 0;

  for (const item of matched) {
    const overdue = isTodoOverdue(item, now);
    const dueToday = isTodoDueTodayOrOverdue(item, todayKey);
    if (dueToday) todayCount += 1;

    if (overdue) {
      urgentTimedCount += 1;
    } else if (item.dueDate === todayKey && item.dueTime) {
      const targetMin = parseTimeMinutes(item.dueTime);
      if (targetMin !== null && targetMin - nowMinutes >= -15 && targetMin - nowMinutes <= 120) {
        urgentTimedCount += 1;
      }
    }

    if (dueToday && (item.flagged || item.priority === 'high')) {
      flaggedOrHighCount += 1;
    }
  }

  if (urgentTimedCount > 0) {
    return {
      bonus: 70,
      urgent: false,
      reasonCode: 'todo_overdue',
      reasonCount: urgentTimedCount,
    };
  }
  if (flaggedOrHighCount > 0) {
    return {
      bonus: 45,
      urgent: false,
      reasonCode: 'todo_flagged',
      reasonCount: flaggedOrHighCount,
    };
  }
  if (todayCount > 0) {
    return {
      bonus: 24,
      urgent: false,
      reasonCode: 'todo_today',
      reasonCount: todayCount,
    };
  }
  return NO_EVENT;
}

function evaluateHabitsEvent(context: SmartRotateContext): EventSignal {
  const { now, habits } = context;
  if (habits.length === 0) return NO_EVENT;

  const todayKey = getLocalDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const pendingScheduled = habits.filter(
    (h) => isHabitScheduledToday(h, now) && !h.completedDates?.includes(todayKey)
  );
  if (pendingScheduled.length === 0) return NO_EVENT;

  let reminderActiveCount = 0;
  for (const habit of pendingScheduled) {
    for (const rem of habit.reminders) {
      const remMin = rem.hours * 60 + rem.minutes;
      if (circularMinuteDistance(nowMinutes, remMin) <= 45) {
        reminderActiveCount += 1;
        break;
      }
    }
  }

  if (reminderActiveCount > 0) {
    return {
      bonus: 82,
      urgent: true,
      reasonCode: 'habit_reminder',
      reasonCount: reminderActiveCount,
    };
  }

  const hour = now.getHours();
  if (hour >= 19 && hour < 23) {
    return {
      bonus: 42,
      urgent: false,
      reasonCode: 'habit_evening',
      reasonCount: pendingScheduled.length,
    };
  }

  return {
    bonus: 18,
    urgent: false,
    reasonCode: 'habit_pending',
    reasonCount: pendingScheduled.length,
  };
}

function evaluateWeatherEvent(data: WeatherWidgetData, now: Date): EventSignal {
  const cached = data.cached;
  if (!cached) return NO_EVENT;

  const hasMinutelyRain = Boolean(
    cached.minutely?.items?.some((item) => Number(item.precip) > 0)
  );
  const isBadWeatherNow =
    BAD_WEATHER_ICON_RE.test(cached.icon ?? '') || BAD_WEATHER_TEXT_RE.test(cached.text ?? '');

  if (hasMinutelyRain || isBadWeatherNow) {
    return { bonus: 58, urgent: false, reasonCode: 'weather_rain' };
  }

  if (data.viewMode === 'sunset') {
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const sunriseMin = parseHHMMToMinutes(cached.sunrise);
    const sunsetMin = parseHHMMToMinutes(cached.sunset);
    const nearSunrise = sunriseMin !== null && circularMinuteDistance(nowMinutes, sunriseMin) <= 45;
    const nearSunset = sunsetMin !== null && circularMinuteDistance(nowMinutes, sunsetMin) <= 45;
    if (nearSunrise || nearSunset) {
      return { bonus: 48, urgent: false, reasonCode: 'weather_sun' };
    }
  }

  const aqiVal = Number(cached.aqi);
  if (Number.isFinite(aqiVal) && aqiVal >= 100) {
    return { bonus: 36, urgent: false, reasonCode: 'weather_aqi' };
  }

  return NO_EVENT;
}

function evaluateDownloadsEvent(context: SmartRotateContext): EventSignal {
  const info = context.downloads;
  if (!info) return NO_EVENT;
  if (info.activeCount > 0) {
    return {
      bonus: 82,
      urgent: true,
      reasonCode: 'downloads_active',
      reasonCount: info.activeCount,
    };
  }
  if (info.recentCompletedCount > 0) {
    return {
      bonus: 38,
      urgent: false,
      reasonCode: 'downloads_recent',
      reasonCount: info.recentCompletedCount,
    };
  }
  return NO_EVENT;
}

function evaluateRssEvent(data: RssWidgetData, now: Date): EventSignal {
  if (!Array.isArray(data.cachedItems) || data.cachedItems.length === 0) return NO_EVENT;
  const nowMs = now.getTime();
  for (const item of data.cachedItems) {
    if (!item.pubDate) continue;
    const ts = Date.parse(item.pubDate);
    if (Number.isFinite(ts) && nowMs - ts >= -5 * 60 * 1000 && nowMs - ts <= RSS_FRESH_WINDOW_MS) {
      return { bonus: 22, urgent: false, reasonCode: 'rss_fresh' };
    }
  }
  return NO_EVENT;
}

function evaluateNotepadEvent(
  data: Extract<StackChildWidgetData, { type: 'notepad' }>,
  context: SmartRotateContext
): EventSignal {
  const { now, notes } = context;
  const nowMs = now.getTime();
  if (data.pinnedNoteId) {
    const pinned = notes.find((n) => n.id === data.pinnedNoteId);
    if (pinned && pinned.text.trim()) {
      const touchedAt = pinned.dateModified ?? pinned.dateAdded ?? 0;
      if (nowMs - touchedAt <= NOTE_RECENT_WINDOW_MS) {
        return { bonus: 20, urgent: false, reasonCode: 'note_recent' };
      }
    }
  }
  const hasRecent = notes.some((n) => {
    if (!n.text.trim()) return false;
    const touchedAt = n.dateModified ?? n.dateAdded ?? 0;
    return nowMs - touchedAt <= NOTE_RECENT_WINDOW_MS;
  });
  return hasRecent ? { bonus: 14, urgent: false, reasonCode: 'note_recent' } : NO_EVENT;
}

function evaluateWidgetEvent(
  child: StackChildWidgetData,
  context: SmartRotateContext
): EventSignal {
  switch (child.type) {
    case 'countdown':
      return evaluateCountdownEvent(child, context.now);
    case 'calendar':
      return evaluateCalendarEvent(context);
    case 'todo':
      return evaluateTodoEvent(child, context);
    case 'habits':
      return evaluateHabitsEvent(context);
    case 'weather':
      return evaluateWeatherEvent(child, context.now);
    case 'downloads':
      return evaluateDownloadsEvent(context);
    case 'rss':
      return evaluateRssEvent(child, context.now);
    case 'notepad':
      return evaluateNotepadEvent(child, context);
    case 'screen-time': {
      const st = context.screenTime;
      if (st && st.totalVisits > 0 && st.deltaPercent !== null && st.deltaPercent >= 25) {
        return { bonus: 12, urgent: false, reasonCode: null };
      }
      return NO_EVENT;
    }
    default:
      return NO_EVENT;
  }
}

export function scoreStackCard(
  child: StackChildWidgetData,
  index: number,
  context: SmartRotateContext
): SmartRotateCardScore {
  const bucket = getTimeBucket(context.now);
  const weekend = isWeekendDay(context.now);
  const slotPrior =
    (SLOT_PRIORS[bucket][child.type] ?? 0) +
    (weekend ? (WEEKEND_ADJUSTMENTS[bucket]?.[child.type] ?? 0) : 0);
  const routineBonus = computeRoutineBonus(context.signals, child.type, context.now);
  const event = evaluateWidgetEvent(child, context);
  const orderTieBreak = Math.max(0, 0.2 - index * 0.02);

  const score = Math.max(
    0,
    Math.round((slotPrior + routineBonus + event.bonus + orderTieBreak) * 100) / 100
  );

  let reasonCode: SmartRotateReasonCode = 'fallback';
  let reasonCount: number | undefined;

  if (event.reasonCode) {
    reasonCode = event.reasonCode;
    reasonCount = event.reasonCount;
  } else if (routineBonus >= slotPrior && routineBonus >= 6) {
    reasonCode = 'routine';
  } else if (slotPrior > 0) {
    reasonCode = SLOT_REASON_MAP[bucket];
  } else if (routineBonus > 0) {
    reasonCode = 'routine';
  }

  const isUrgent = event.urgent || event.bonus >= URGENT_SCORE_THRESHOLD;
  const urgentKey = isUrgent ? `${child.type}:${index}:${reasonCode}` : undefined;

  return {
    index,
    type: child.type,
    score,
    urgent: isUrgent,
    urgentKey,
    reasonCode,
    reasonCount,
  };
}

export function evaluateSmartStack(
  stackId: string | undefined,
  stackData: WidgetStackData,
  context: SmartRotateContext,
  runtime: SmartRotateRuntimeState
): SmartRotateDecision {
  const items = Array.isArray(stackData.items) ? stackData.items : [];
  const count = items.length;
  const currentIndex = count > 0 ? Math.max(0, Math.min(stackData.activeIndex ?? 0, count - 1)) : 0;
  const enabled = isStackAutoRotateEnabled(stackData);

  if (!enabled || count <= 1) {
    return {
      enabled,
      currentIndex,
      recommendedIndex: currentIndex,
      shouldSwitch: false,
      isUrgent: false,
      isPinned: false,
      pinnedUntil: null,
      topReason: null,
      scores: [],
    };
  }

  const nowMs = context.now.getTime();
  const currentBucketKey = getBucketKey(context.now);
  const pin = stackId ? runtime.pins[stackId] : undefined;
  const isPinned = Boolean(
    pin && pin.pinnedUntil > nowMs && pin.bucketKey === currentBucketKey
  );
  const pinnedUntil = isPinned && pin ? pin.pinnedUntil : null;

  const scores = items.map((child, idx) => scoreStackCard(child, idx, context));
  const sorted = [...scores].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.index - b.index;
  });

  const best = sorted[0];
  const currentScore = scores[currentIndex] ?? best;
  const lastAutoAt = stackId ? (runtime.lastAutoSwitchAt[stackId] ?? null) : null;
  const dwellPassed = lastAutoAt === null || nowMs - lastAutoAt >= MIN_DWELL_MS;

  let shouldSwitch = false;
  const urgentMuted = Boolean(
    isPinned && pin?.mutedUrgentKey && best.urgentKey && pin.mutedUrgentKey === best.urgentKey
  );
  if (best.index !== currentIndex) {
    if (best.urgent && !urgentMuted && (!currentScore.urgent || best.score >= currentScore.score + 5)) {
      shouldSwitch = true;
    } else if (!isPinned && dwellPassed && best.score - currentScore.score >= SCORE_HYSTERESIS) {
      shouldSwitch = true;
    }
  }

  return {
    enabled,
    currentIndex,
    recommendedIndex: best.index,
    shouldSwitch,
    isUrgent: best.urgent,
    isPinned,
    pinnedUntil,
    topReason: best,
    scores,
  };
}
