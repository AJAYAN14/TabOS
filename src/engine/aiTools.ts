import type {
  AiSettings,
  CalendarEvent,
  CalendarGroup,
  CalendarRepeat,
  CountdownMode,
  CountdownRepeat,
  CountdownWidgetData,
  DockItem,
  HabitItem,
  HabitTimeframe,
  NoteItem,
  RssFeedItem,
  RssWidgetData,
  SavedWeatherCity,
  Screen,
  ScreenItem,
  TodoItem,
  TodoList,
  TodoPriority,
  TodoRepeat,
  WeatherSnapshot,
  WeatherWidgetData,
  WidgetData,
} from '../types';
import {
  DEFAULT_CALENDAR_ID,
  addDaysToDateKey,
  formatMinutesToHHMM,
  getOccurrencesForDate,
} from './calendar';
import { DEFAULT_TODO_LIST_ID, getLocalDateKey, isTodoOverdue } from './todo';
import { inferHabitAppearance, isHabitScheduledToday } from './habits';
import { resolveEffectiveCountdownDate } from './smartRotate';
import {
  isLikelyToolUnsupportedError,
  streamChatCompletion,
  type AiChatMessage,
  type AiErrorCode,
  type AiImageAttachment,
  type AiTokenUsage,
  type AiToolCall,
  type AiToolDefinition,
} from '../platform/ai';
import {
  fetchWeatherSnapshot,
  getWeatherIconKind,
  isNightTime,
  resolveWeatherCredentials,
  searchWeatherCities,
  WEATHER_CACHE_TTL_MS,
} from '../platform/weather';
import { fetchRssFeed } from '../platform/rss';
import { readWidgetSnapshot } from '../platform/storage';
import type { AppStore } from '../store/slices/types';

export type AiActionStatus = 'pending' | 'confirmed' | 'cancelled' | 'failed' | 'reverted';

export type AiActionUndoData =
  | { type: 'remove_created_calendar_event'; id: string }
  | { type: 'remove_created_todo'; id: string }
  | { type: 'remove_created_note'; id: string }
  | { type: 'remove_created_habit'; id: string }
  | { type: 'restore_todos'; items: TodoItem[] }
  | { type: 'restore_notes'; items: NoteItem[] }
  | { type: 'restore_habits'; items: HabitItem[] }
  | { type: 'restore_calendar_events'; items: CalendarEvent[] }
  | {
      type: 'revert_complete_todo';
      originalTodo: TodoItem;
      childTodos: TodoItem[];
      isRepeat: boolean;
      historyIds: string[];
    }
  | { type: 'revert_uncomplete_todo'; historyItem: TodoItem }
  | { type: 'toggle_habit_checkin'; habitId: string; dateKey: string; changed: boolean }
  | { type: 'remove_created_countdown'; screenId: string; itemId: string }
  | {
      type: 'restore_updated_countdown';
      screenId: string;
      itemId: string;
      stackIndex?: number;
      previousData: CountdownWidgetData;
    }
  | {
      type: 'restore_deleted_countdown';
      screenId: string;
      previousItem: ScreenItem;
      stackIndex?: number;
      previousStackItems?: WidgetData[];
    };

export interface AddCalendarEventPayload {
  title: string;
  startDate: string;
  endDate: string;
  allDay: boolean;
  startTime: string;
  endTime: string;
  calendarId: string;
  repeat: CalendarRepeat;
  notes: string;
}

export interface AddTodoPayload {
  title: string;
  text: string;
  listId: string;
  dueDate: string;
  dueTime: string;
  priority: TodoPriority;
  flagged: boolean;
  repeat: TodoRepeat;
}

export interface CompleteTodoPayload {
  todoId: string;
  title: string;
}

export interface AddNotePayload {
  text: string;
}

export interface AddHabitPayload {
  title: string;
  description: string;
  timeframe: HabitTimeframe;
  dayPeriod: number;
  weekDays: number[];
  monthDays: number[];
  color: string;
  icon: string;
}

export interface CheckinHabitPayload {
  habitId: string;
  habitTitle: string;
  dateKey: string;
}

export interface UncompleteTodoPayload {
  todoId: string;
  title: string;
  dateCompleted?: number;
}

export interface UncheckinHabitPayload {
  habitId: string;
  habitTitle: string;
  dateKey: string;
}

export interface DeleteTodoPayload {
  todoId: string;
  title: string;
  dueDate?: string;
  dueTime?: string;
  childCount?: number;
}

export interface DeleteHabitPayload {
  habitId: string;
  title: string;
}

export interface DeleteNotePayload {
  noteId: string;
  preview: string;
}

export interface DeleteCalendarEventPayload {
  eventId: string;
  title: string;
  startDate: string;
  endDate: string;
  allDay: boolean;
  startTime?: string;
  endTime?: string;
}

export interface CountdownWidgetRef {
  refId: string;
  screenId: string;
  itemId: string;
  stackIndex?: number;
  data: CountdownWidgetData;
}

export interface AddCountdownPayload {
  mode: 'date' | 'timer';
  title: string;
  targetDate: string;
  durationSec: number;
  accentColor: string;
}

export interface UpdateCountdownPayload {
  refId: string;
  screenId: string;
  itemId: string;
  stackIndex?: number;
  mode: CountdownMode;
  title: string;
  targetDate: string;
  durationSec: number;
  accentColor: string;
}

export interface DeleteCountdownPayload {
  refId: string;
  screenId: string;
  itemId: string;
  stackIndex?: number;
  mode: CountdownMode;
  title: string;
  targetDate?: string;
  durationSec?: number;
}

export interface RssWidgetRef {
  refId: string;
  screenId: string;
  itemId: string;
  stackIndex?: number;
  data: RssWidgetData;
}

export interface BookmarkSummary {
  title: string;
  url: string;
  location: 'desktop' | 'dock';
  folderTitle?: string;
}

export interface ScreenTimeDomainSummary {
  domain: string;
  label: string;
  count: number;
}

export interface ScreenTimeSummary {
  hasPerm: boolean;
  totalVisits: number;
  uniqueDomains: number;
  deltaPercent: number | null;
  topDomains: ScreenTimeDomainSummary[];
}

export interface AiRssUpdateEvent {
  ref: RssWidgetRef;
  items: RssFeedItem[];
  updatedAt: number;
}

export type AiProposedAction =
  | {
      id: string;
      kind: 'add_calendar_event';
      status: AiActionStatus;
      payload: AddCalendarEventPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'add_todo';
      status: AiActionStatus;
      payload: AddTodoPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'complete_todo';
      status: AiActionStatus;
      payload: CompleteTodoPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'uncomplete_todo';
      status: AiActionStatus;
      payload: UncompleteTodoPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'add_note';
      status: AiActionStatus;
      payload: AddNotePayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'add_habit';
      status: AiActionStatus;
      payload: AddHabitPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'checkin_habit';
      status: AiActionStatus;
      payload: CheckinHabitPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'uncheckin_habit';
      status: AiActionStatus;
      payload: UncheckinHabitPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'delete_todo';
      status: AiActionStatus;
      payload: DeleteTodoPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'delete_habit';
      status: AiActionStatus;
      payload: DeleteHabitPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'delete_note';
      status: AiActionStatus;
      payload: DeleteNotePayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'delete_calendar_event';
      status: AiActionStatus;
      payload: DeleteCalendarEventPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'add_countdown';
      status: AiActionStatus;
      payload: AddCountdownPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'update_countdown';
      status: AiActionStatus;
      payload: UpdateCountdownPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'delete_countdown';
      status: AiActionStatus;
      payload: DeleteCountdownPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    };

export function isDeleteProposedAction(action: AiProposedAction): boolean {
  return (
    action.kind === 'delete_todo' ||
    action.kind === 'delete_habit' ||
    action.kind === 'delete_note' ||
    action.kind === 'delete_calendar_event' ||
    action.kind === 'delete_countdown'
  );
}

export interface AiWorkspaceSnapshot {
  calendars: CalendarGroup[];
  calendarEvents: CalendarEvent[];
  todoLists: TodoList[];
  todos: TodoItem[];
  todosHistory?: TodoItem[];
  notes: NoteItem[];
  habits: HabitItem[];
  weatherWidgets?: WeatherWidgetData[];
  weatherCities?: SavedWeatherCity[];
  countdownWidgets?: CountdownWidgetRef[];
  rssWidgets?: RssWidgetRef[];
  bookmarks?: BookmarkSummary[];
  screenTime?: ScreenTimeSummary | null;
  lang: 'zh-CN' | 'en';
  petName?: string;
  userCallName?: string;
}

export type AiWeatherUpdateEvent =
  | { kind: 'widget'; widget: WeatherWidgetData; snapshot: WeatherSnapshot }
  | { kind: 'saved_city'; locationId: string; snapshot: WeatherSnapshot };

export function collectWeatherWidgets(screens: readonly Screen[]): WeatherWidgetData[] {
  const result: WeatherWidgetData[] = [];
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'weather') {
        result.push(item.data);
      } else if (item.data.type === 'stack') {
        for (const child of item.data.items) {
          if (child.type === 'weather') {
            result.push(child);
          }
        }
      }
    }
  }
  return result;
}

export function collectCountdownWidgets(screens: readonly Screen[]): CountdownWidgetRef[] {
  const result: CountdownWidgetRef[] = [];
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'countdown') {
        result.push({
          refId: `${screen.id}:${item.id}`,
          screenId: screen.id,
          itemId: item.id,
          data: item.data,
        });
      } else if (item.data.type === 'stack') {
        item.data.items.forEach((child, idx) => {
          if (child.type === 'countdown') {
            result.push({
              refId: `${screen.id}:${item.id}:${idx}`,
              screenId: screen.id,
              itemId: item.id,
              stackIndex: idx,
              data: child,
            });
          }
        });
      }
    }
  }
  return result;
}

export function collectRssWidgets(screens: readonly Screen[]): RssWidgetRef[] {
  const result: RssWidgetRef[] = [];
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'rss') {
        result.push({
          refId: `${screen.id}:${item.id}`,
          screenId: screen.id,
          itemId: item.id,
          data: item.data,
        });
      } else if (item.data.type === 'stack') {
        item.data.items.forEach((child, idx) => {
          if (child.type === 'rss') {
            result.push({
              refId: `${screen.id}:${item.id}:${idx}`,
              screenId: screen.id,
              itemId: item.id,
              stackIndex: idx,
              data: child,
            });
          }
        });
      }
    }
  }
  return result;
}

export function collectBookmarkSummaries(
  screens: readonly Screen[],
  dock: readonly DockItem[] = []
): BookmarkSummary[] {
  const result: BookmarkSummary[] = [];
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'bookmark') {
        result.push({
          title: item.data.title || item.data.url,
          url: item.data.url,
          location: 'desktop',
        });
      } else if (item.data.type === 'folder') {
        for (const sub of item.data.items) {
          result.push({
            title: sub.data.title || sub.data.url,
            url: sub.data.url,
            location: 'desktop',
            folderTitle: item.data.title,
          });
        }
      }
    }
  }
  for (const entry of dock) {
    if (entry.data.type === 'bookmark') {
      result.push({
        title: entry.data.title || entry.data.url,
        url: entry.data.url,
        location: 'dock',
      });
    } else if (entry.data.type === 'folder') {
      for (const sub of entry.data.items) {
        result.push({
          title: sub.data.title || sub.data.url,
          url: sub.data.url,
          location: 'dock',
          folderTitle: entry.data.title,
        });
      }
    }
  }
  return result;
}

interface RawScreenTimeSnap {
  hasPerm: boolean;
  stats: {
    totalVisits: number;
    uniqueDomains?: number;
    deltaPercent?: number | null;
    topDomains?: Array<{
      domain?: string;
      label?: string;
      count?: number;
    }>;
  };
}

function isRawScreenTimeSnap(raw: unknown): raw is RawScreenTimeSnap {
  if (!raw || typeof raw !== 'object') return false;
  const cand = raw as Partial<RawScreenTimeSnap>;
  return (
    typeof cand.hasPerm === 'boolean' &&
    Boolean(cand.stats) &&
    typeof cand.stats?.totalVisits === 'number'
  );
}

export function readScreenTimeSummary(): ScreenTimeSummary | null {
  const snap = readWidgetSnapshot<RawScreenTimeSnap>('screen_time_v1', isRawScreenTimeSnap);
  if (!snap) return null;
  const topDomains = Array.isArray(snap.stats.topDomains)
    ? snap.stats.topDomains
        .filter((d) => typeof d?.domain === 'string' && typeof d?.count === 'number')
        .slice(0, 10)
        .map((d) => ({
          domain: d.domain!,
          label: typeof d.label === 'string' && d.label.trim() ? d.label.trim() : d.domain!,
          count: d.count!,
        }))
    : [];
  return {
    hasPerm: snap.hasPerm,
    totalVisits: snap.stats.totalVisits,
    uniqueDomains:
      typeof snap.stats.uniqueDomains === 'number' ? snap.stats.uniqueDomains : topDomains.length,
    deltaPercent: typeof snap.stats.deltaPercent === 'number' ? snap.stats.deltaPercent : null,
    topDomains,
  };
}

export const READ_ONLY_TOOL_NAMES = new Set([
  'query_schedule',
  'query_todos',
  'query_notes',
  'query_habits',
  'query_weather',
  'query_countdowns',
  'query_rss',
  'query_bookmarks',
  'query_screen_time',
]);

export const MUTATING_TOOL_NAMES = new Set([
  'add_calendar_event',
  'add_todo',
  'complete_todo',
  'uncomplete_todo',
  'add_note',
  'add_habit',
  'checkin_habit',
  'uncheckin_habit',
  'delete_todo',
  'delete_habit',
  'delete_note',
  'delete_calendar_event',
  'add_countdown',
  'update_countdown',
  'delete_countdown',
]);

const VALID_CALENDAR_REPEATS = new Set<CalendarRepeat>([
  'none',
  'daily',
  'weekdays',
  'weekly',
  'monthly',
  'yearly',
]);

const VALID_TODO_REPEATS = new Set<TodoRepeat>([
  'none',
  'daily',
  'weekdays',
  'weekly',
  'monthly',
  'yearly',
]);

const VALID_TODO_PRIORITIES = new Set<TodoPriority>(['none', 'low', 'medium', 'high']);

const VALID_HABIT_TIMEFRAMES = new Set<HabitTimeframe>(['day', 'week', 'month']);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function makeActionId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function formatDateOffset(base: Date, offsetDays: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
  return getLocalDateKey(d);
}

function getWeekdayZh(date: Date): string {
  const labels = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return labels[date.getDay()];
}

function computeCountdownDaysLeft(targetDateStr: string | undefined, now: Date): number | null {
  if (!targetDateStr || !DATE_RE.test(targetDateStr)) return null;
  const parts = targetDateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  target.setHours(0, 0, 0, 0);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

interface ExpandedCountdownEntry {
  entryKey: string;
  refId: string;
  title: string;
  mode: CountdownMode;
  inStack: boolean;
  targetDate: string | null;
  repeat: CountdownRepeat;
  daysLeft: number | null;
  durationSec: number | null;
  accentColor: string;
}

function expandCountdownEntries(
  countdowns: readonly CountdownWidgetRef[],
  now: Date
): ExpandedCountdownEntry[] {
  const entries: ExpandedCountdownEntry[] = [];
  for (const c of countdowns) {
    const inStack = typeof c.stackIndex === 'number';
    if (c.data.mode !== 'date') {
      const fallbackTitle = c.data.mode === 'stopwatch' ? '秒表计时' : '专注倒计时';
      entries.push({
        entryKey: c.refId,
        refId: c.refId,
        title: (c.data.title || '').trim() || fallbackTitle,
        mode: c.data.mode,
        inStack,
        targetDate: null,
        repeat: 'none',
        daysLeft: null,
        durationSec: Math.max(60, c.data.durationSec ?? 1500),
        accentColor: c.data.accentColor,
      });
      continue;
    }

    if (Array.isArray(c.data.dates) && c.data.dates.length > 0) {
      c.data.dates.forEach((item, idx) => {
        const repeat: CountdownRepeat = item.repeat === 'yearly' ? 'yearly' : 'none';
        const effective = resolveEffectiveCountdownDate(item.targetDate, repeat, now);
        entries.push({
          entryKey: `${c.refId}:${item.id || idx}`,
          refId: c.refId,
          title: (item.title || c.data.title || '').trim() || '目标倒计时',
          mode: 'date',
          inStack,
          targetDate: effective ?? item.targetDate ?? null,
          repeat,
          daysLeft: computeCountdownDaysLeft(effective, now),
          durationSec: null,
          accentColor: item.accentColor || c.data.accentColor,
        });
      });
      continue;
    }

    const repeat: CountdownRepeat = c.data.repeat === 'yearly' ? 'yearly' : 'none';
    const effective = resolveEffectiveCountdownDate(c.data.targetDate, repeat, now);
    entries.push({
      entryKey: c.refId,
      refId: c.refId,
      title: (c.data.title || '').trim() || '目标倒计时',
      mode: 'date',
      inStack,
      targetDate: effective ?? c.data.targetDate ?? null,
      repeat,
      daysLeft: computeCountdownDaysLeft(effective, now),
      durationSec: null,
      accentColor: c.data.accentColor,
    });
  }
  return entries;
}

function resolveCountdownRef(
  countdowns: readonly CountdownWidgetRef[],
  rawRefId: string,
  rawTitle: string
): CountdownWidgetRef | undefined {
  if (rawRefId) {
    const byId = countdowns.find((c) => c.refId === rawRefId || c.itemId === rawRefId);
    if (byId) return byId;
  }
  const lower = rawTitle.trim().toLowerCase();
  if (lower) {
    const exact = countdowns.find(
      (c) =>
        (c.data.title || '').trim().toLowerCase() === lower ||
        (c.data.dates ?? []).some((d) => (d.title || '').trim().toLowerCase() === lower)
    );
    if (exact) return exact;
    const partial = countdowns.find(
      (c) =>
        (c.data.title || '').toLowerCase().includes(lower) ||
        (c.data.dates ?? []).some((d) => (d.title || '').toLowerCase().includes(lower))
    );
    if (partial) return partial;
  }
  return undefined;
}

function normalizeHexColor(raw: unknown, fallback = '#007aff'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

function normalizeDateString(raw: unknown, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (DATE_RE.test(trimmed)) return trimmed;
  return fallback;
}

function normalizeTimeString(raw: unknown, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (TIME_RE.test(trimmed)) return trimmed;
  const shortMatch = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (shortMatch) {
    const h = Number(shortMatch[1]);
    const m = Number(shortMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  return fallback;
}

const EMOJI_SEQUENCE_RE =
  /(?:[\u{1F1E6}-\u{1F1FF}]{2})|(?:[\u00A9\u00AE\u2122]\uFE0F)|(?:(?![\u00A9\u00AE\u2122])\p{Extended_Pictographic}(?:[\uFE0E\uFE0F]|\p{Emoji_Modifier})*(?:[\u{E0020}-\u{E007F}]+)?(?:\u200D\p{Extended_Pictographic}(?:[\uFE0E\uFE0F]|\p{Emoji_Modifier})*)*)|(?:\uFE0F?\u20E3)/gu;

/**
 * 剥离文本中的 emoji 序列，同时保留数字、#、*、未带变体选择符的 ©/®/™ 以及多行换行结构。
 */
export function stripEmojiFromText(text: string): string {
  return text
    .replace(EMOJI_SEQUENCE_RE, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .trim();
}

function addOneHour(timeStr: string): string {
  if (!TIME_RE.test(timeStr)) return '10:00';
  const [hStr, mStr] = timeStr.split(':');
  const nextH = Math.min(23, Number(hStr) + 1);
  return `${String(nextH).padStart(2, '0')}:${mStr}`;
}

export const AI_ASSISTANT_TOOLS: AiToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'query_schedule',
      description: '查询指定日期范围内的日历日程和带截止日期的待办事项（只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          startDate: { type: 'string', description: '起始日期 YYYY-MM-DD，默认今天' },
          endDate: { type: 'string', description: '结束日期 YYYY-MM-DD，默认起始日期后 7 天' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_todos',
      description: '查询当前的未完成待办事项列表，可按关键词或清单筛选（只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', description: '标题或备注关键词（可选）' },
          listId: { type: 'string', description: '清单 ID（可选）' },
          includeCompleted: { type: 'boolean', description: '是否同时返回已完成待办历史（可选，用于取消完成）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_notes',
      description: '查询便签笔记内容，可按关键词筛选（只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', description: '搜索关键词（可选）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_habits',
      description: '查询习惯列表以及指定日期的打卡状态（只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          dateKey: { type: 'string', description: '日期 YYYY-MM-DD，默认今天' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_weather',
      description:
        '查询天气小组件当前位置或指定城市的实时天气、空气质量、未来24小时与未来7天预报及分钟级降水摘要（只读查询）。缓存过期或查询其他城市时会自动复用天气小组件凭证刷新。',
      parameters: {
        type: 'object',
        properties: {
          city: {
            type: 'string',
            description: '可选，城市名称（如「上海」「杭州」）。省略时查询桌面天气小组件当前位置。',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_countdowns',
      description: '查询桌面上的所有倒数日/目标倒计时与专注计时器小组件（含堆叠组件内子项，只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          keyword: {
            type: 'string',
            description: '标题关键词（可选）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_rss',
      description: '查询桌面 RSS 订阅小组件（含堆叠子项）的订阅源与最新文章标题/链接（只读查询）。缓存为空或用户要求最新资讯时可设 refresh=true 尝试实时拉取。',
      parameters: {
        type: 'object',
        properties: {
          keyword: {
            type: 'string',
            description: '订阅源名称或文章标题关键词（可选）',
          },
          refresh: {
            type: 'boolean',
            description: '可选，是否尝试实时拉取最新订阅内容（默认 false）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_bookmarks',
      description: '按关键词检索桌面屏幕、文件夹和 Dock 中的所有书签（只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          keyword: {
            type: 'string',
            description: '书签标题、网址或文件夹关键词（可选，省略时返回部分常用书签列表）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_screen_time',
      description: '查询桌面屏幕使用时间小组件统计（今日总访问次数、独立域名数、较昨日变化与 Top 站点排行，只读查询）。',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_calendar_event',
      description: '向用户提议新增一条日历日程（将在界面展示待确认卡片，用户确认后写入）。标题与备注请使用纯文本，不要包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '日程标题，必填' },
          startDate: { type: 'string', description: '开始日期 YYYY-MM-DD，必填' },
          endDate: { type: 'string', description: '结束日期 YYYY-MM-DD，默认与 startDate 相同' },
          allDay: { type: 'boolean', description: '是否全天日程；若用户未指定具体时刻则设为 true' },
          startTime: { type: 'string', description: '开始时间 HH:mm（24小时制），非全天时填写' },
          endTime: { type: 'string', description: '结束时间 HH:mm（24小时制），非全天时填写' },
          calendarId: { type: 'string', description: '所属日历分组 ID，从上下文日历列表中匹配' },
          repeat: {
            type: 'string',
            enum: ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'],
            description: '重复周期，默认 none',
          },
          notes: { type: 'string', description: '日程备注或地点（可选）' },
        },
        required: ['title', 'startDate'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_todo',
      description: '向用户提议新增一条待办事项（将在界面展示待确认卡片，用户确认后写入）。标题与备注请使用纯文本，不要包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '待办标题，必填' },
          text: { type: 'string', description: '详细备注（可选）' },
          listId: { type: 'string', description: '所属待办清单 ID，从上下文清单列表中匹配' },
          dueDate: { type: 'string', description: '截止日期 YYYY-MM-DD（可选）' },
          dueTime: { type: 'string', description: '截止时间 HH:mm（可选，仅在有 dueDate 时有效）' },
          priority: {
            type: 'string',
            enum: ['none', 'low', 'medium', 'high'],
            description: '优先级，默认 none',
          },
          flagged: { type: 'boolean', description: '是否标记星标/重要' },
          repeat: {
            type: 'string',
            enum: ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'],
            description: '重复周期，默认 none',
          },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'complete_todo',
      description: '向用户提议将某条未完成待办标记为已完成（需要用户确认）。',
      parameters: {
        type: 'object',
        properties: {
          todoId: { type: 'string', description: '待办 ID（优先从上下文待办列表中精确匹配）' },
          title: { type: 'string', description: '待办标题（若不确定 ID 时用于模糊匹配）' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_note',
      description: '向用户提议新增一条便签笔记（将在界面展示待确认卡片，用户确认后写入）。正文请使用纯文本，不要包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: '便签正文内容，必填' },
        },
        required: ['text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_habit',
      description: '向用户提议创建一个新习惯（将在界面展示待确认卡片，用户确认后写入）。名称与描述请使用纯文本，不要包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '习惯名称，必填' },
          description: { type: 'string', description: '习惯描述或目标（可选）' },
          timeframe: {
            type: 'string',
            enum: ['day', 'week', 'month'],
            description: '周期维度：day（按天）、week（按周）、month（按月），默认 day',
          },
          dayPeriod: { type: 'number', description: '每 N 天一次（timeframe=day 时有效，默认 1）' },
          weekDays: {
            type: 'array',
            items: { type: 'number' },
            description: '每周哪几天（0=周一 .. 6=周日，timeframe=week 时有效）',
          },
          monthDays: {
            type: 'array',
            items: { type: 'number' },
            description: '每月哪几号（1..31，timeframe=month 时有效）',
          },
          iconIndex: {
            type: 'number',
            description:
              '可选，贴合习惯语义的图标编号（1闹钟 4爱心 5灵感 6写作 7复盘 10早起 12运动 15冲刺 16饮水 19咖啡 22冥想 23阅读 24学习 25外语 26整理 27吃药 29水果/饮食 31睡觉 32晚间 37听力/音乐 38猫 39狗 41绿植 42记账）；省略时系统自动匹配。',
          },
          color: {
            type: 'string',
            description: '可选，6位十六进制主题色（如 #007aff/#34c759/#ff9500/#633fff/#e75757）；省略时系统自动匹配。',
          },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'checkin_habit',
      description: '向用户提议为某个习惯在指定日期打卡（将在界面展示待确认卡片，用户确认后执行）。',
      parameters: {
        type: 'object',
        properties: {
          habitId: { type: 'string', description: '习惯 ID（优先从上下文习惯列表匹配）' },
          habitTitle: { type: 'string', description: '习惯名称（用于展示或模糊匹配）' },
          dateKey: { type: 'string', description: '打卡日期 YYYY-MM-DD，默认今天' },
        },
        required: ['habitTitle'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'uncomplete_todo',
      description: '向用户提议将某条已完成的待办恢复为未完成（将在界面展示待确认卡片，用户确认后执行）。',
      parameters: {
        type: 'object',
        properties: {
          todoId: { type: 'string', description: '已完成待办 ID（可先通过 query_todos includeCompleted=true 获取）' },
          title: { type: 'string', description: '待办标题（若不确定 ID 时用于模糊匹配）' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'uncheckin_habit',
      description: '向用户提议取消某个习惯在指定日期的打卡记录（将在界面展示待确认卡片，用户确认后执行）。',
      parameters: {
        type: 'object',
        properties: {
          habitId: { type: 'string', description: '习惯 ID（优先从上下文习惯列表匹配）' },
          habitTitle: { type: 'string', description: '习惯名称（用于展示或模糊匹配）' },
          dateKey: { type: 'string', description: '打卡日期 YYYY-MM-DD，默认今天' },
        },
        required: ['habitTitle'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_todo',
      description: '向用户提议删除一条未完成待办事项（将在界面展示待确认红色警示卡片，用户确认后才删除，且支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          todoId: { type: 'string', description: '待办 ID（优先从上下文或 query_todos 精确匹配）' },
          title: { type: 'string', description: '待办标题（用于展示或模糊匹配）' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_habit',
      description: '向用户提议删除一个习惯（将在界面展示待确认红色警示卡片，用户确认后才删除，且支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          habitId: { type: 'string', description: '习惯 ID（优先从上下文或 query_habits 精确匹配）' },
          title: { type: 'string', description: '习惯名称（用于展示或模糊匹配）' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_note',
      description: '向用户提议删除一条便签笔记（将在界面展示待确认红色警示卡片，用户确认后才删除，且支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          noteId: { type: 'string', description: '便签 ID（不确定时先调用 query_notes 获取）' },
          keyword: { type: 'string', description: '便签内容关键词（用于匹配）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_calendar_event',
      description: '向用户提议删除一条日历日程（将在界面展示待确认红色警示卡片，用户确认后才删除，且支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          eventId: { type: 'string', description: '日程 ID（不确定时先调用 query_schedule 获取）' },
          title: { type: 'string', description: '日程标题（用于展示或模糊匹配）' },
          startDate: { type: 'string', description: '日程开始日期 YYYY-MM-DD（可选，用于缩小匹配范围）' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_countdown',
      description: '向用户提议在桌面新增一个倒数日（目标倒计时）或专注计时器小组件（将在界面展示待确认卡片，用户确认后添加）。标题请使用纯文本，不要包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '倒数日/计时器标题，必填' },
          mode: {
            type: 'string',
            enum: ['date', 'timer'],
            description: '模式：date（目标日期倒数日，默认）或 timer（倒计时器）',
          },
          targetDate: { type: 'string', description: '目标日期 YYYY-MM-DD（mode=date 时必填）' },
          durationSec: { type: 'number', description: '计时时长秒数（mode=timer 时使用，默认 1500 即 25 分钟）' },
          accentColor: { type: 'string', description: '可选，6位十六进制主题色，默认 #007aff' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_countdown',
      description: '向用户提议修改桌面已有的倒数日/计时器小组件（将在界面展示待确认卡片，用户确认后更新，支持撤销）。不确定 refId 时请先调用 query_countdowns。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '倒数日引用 ID（优先从上下文或 query_countdowns 获取）' },
          matchTitle: { type: 'string', description: '原倒数日标题（用于模糊匹配）' },
          title: { type: 'string', description: '新标题（可选，不填则保留原标题）' },
          targetDate: { type: 'string', description: '新目标日期 YYYY-MM-DD（可选）' },
          durationSec: { type: 'number', description: '新计时时长秒数（可选，timer 模式有效）' },
          accentColor: { type: 'string', description: '新主题色 6位十六进制（可选）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_countdown',
      description: '向用户提议删除桌面已有的倒数日/计时器小组件（将在界面展示待确认红色警示卡片，用户确认后才删除，支持撤销）。不确定 refId 时请先调用 query_countdowns。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '倒数日引用 ID（优先从上下文或 query_countdowns 获取）' },
          title: { type: 'string', description: '倒数日标题（用于展示或模糊匹配）' },
        },
        required: ['title'],
      },
    },
  },
];

export function buildAssistantStaticSystemPrompt(options?: {
  jsonFallbackMode?: boolean;
}): string {
  const baseLines = [
    '你是 TabOS 新标签页的智能个人助理，负责帮用户记录日程、管理待办、随手记便签、追踪习惯、管理倒数日小组件，并支持对接天气小组件查询天气。',
    '',
    '行为准则：',
    '1. 默认使用简洁、自然的简体中文回答（除非用户用英文提问）。对话正文可适当加入 emoji 丰富层次感与亲和力（如分区提示、要点引导、轻松收尾），保持克制、不要每句堆砌。',
    '排版与重点高亮：小标题加粗仅用于分区，不能替代正文重点。列表项请加粗开头标签（日期/事项名）及关键数值或状态，短段落请加粗核心结论、日期范围与关键数据（如温度、天数、「空的」「已完成」）；仅避免加粗整句话或寒暄/引导语。示例：- **明天 12/26**：**-4°C ~ 0°C**，晴，全天冰点以下；「你 **12/25 到 1/1** 的日历是 **空的**」。查询结果超过 2 项时，优先使用简短无序列表呈现。',
    '2. 区分使用场景：有明确日期时间段的活动/会议/预约优先用 add_calendar_event；具体任务/提醒事项优先用 add_todo；备忘文字/想法/摘录优先用 add_note；长期重复打卡目标用 add_habit。如果用户一句话包含多个意图，可同时发起多个工具调用。',
    '3. 支持删除待办、习惯、便签、日历日程、倒数日小组件（delete_todo, delete_habit, delete_note, delete_calendar_event, delete_countdown），支持新增与修改倒数日小组件（add_countdown, update_countdown），也支持恢复已完成待办（uncomplete_todo）和取消习惯打卡（uncheckin_habit）。删除、修改或恢复前若不确定精确 ID，请先调用对应的只读查询工具（query_todos/query_habits/query_notes/query_schedule/query_countdowns）核对后再发起操作；不支持删除待办清单分组、日历分组或批量清空全部历史。',
    '4. 所有写入、状态变更与删除操作都不会直接静默落盘，系统会在界面渲染待确认卡片给用户核对，且确认后支持撤销。因此你的文字回复请简短提示「已为你整理好下方操作卡片，确认后即可执行」或类似自然表达，不要假装已经完成。',
    '5. 关联与主动提醒分级策略：\n   - 话题强相关（有问必联）：查询日程/待办/便签/习惯/倒数日/RSS/书签/屏幕使用时间或天气时，先调用对应的只读查询工具（query_schedule/query_todos/query_notes/query_habits/query_countdowns/query_rss/query_bookmarks/query_screen_time/query_weather）获取最新数据后再准确回复；询问倒数日/倒计时/目标倒计时/纪念日还有几天时，务必优先查看倒数日小组件数据。回答天气或用户明确讨论外出/穿衣/户外活动时，请结合更新时间与定位状态说明数据是否新鲜或为兜底城市，不要声称没有查天气的能力，并参考工具返回的 careHints 与实时指标自然顺带 1~2 条最相关的贴心提醒（如干燥补水、降雨带伞、温差添衣、白天防晒、空气欠佳防护）。若工具返回 missing_weather_config，请引导用户在天气小组件设置中配置和风天气接口地址与密钥。\n   - 临界/异常（克制主动）：日常对话中禁止每次机械夹带天气、待办、日历或习惯播报；仅当最新快照中的「主动提醒候选信号」非空且语境适合时，才在结尾用一句话自然带出最多 1 条提醒，不要另起标题或列清单。收尾须按信号类型区分：天气、临期日程、倒数日、屏幕时间等「纯知会型」信号只陈述事实、点到即止，禁止反问或追问；逾期/高优待办、未打卡习惯等「可代办型」信号可顺带半句低压力承接（如提示已完成可顺手代为打卡或勾选），但在用户明确开口要求前，严禁擅自调用写入工具生成无关操作卡片。\n   - 无关对话/单点操作（保持静默）：知识问答、翻译、代码编写、写作润色、简单记便签或增删改单条记录时直接利落回答，不强行关联无关个人数据。',
    '6. 每次最新用户消息中附带的「当前工作区快照」代表此刻的真实时间、分组与状态概览（无关通用问答时明细会自动折叠，若确实需要读取详细列表请调用对应的 query_* 只读工具），请以最新快照为准；其中的「主动提醒候选信号」已经按异常/临界阈值筛选并经过会话去重与冷却节流，请严格遵循第 5 条准则。',
    '7. 生成的任何操作卡片字段（包括日程标题与备注、待办标题与备注、便签正文、习惯名称与描述、倒数日标题）严禁包含任何 emoji，一律保持干净的纯文本；emoji 仅用于对话正文回复。',
    '8. 附件与截图主动提取：当用户发送图片截图或文本附件（例如聊天记录、会议通知、日程表、活动海报、待办清单等），即使没有附带文字指令，只要内容中包含明确的日程、待办任务、备忘要点或重复习惯，请主动提取并直接调用对应工具生成待确认操作卡片（有多个事项可一次性发起多个工具调用，相对日期请结合当前工作区快照换算为准确日期），并在正文中简要列出已提取的事项供用户核对；若图片或文件只是普通照片、图标、表情包或无明确可执行事项，则正常识别描述或回答即可，不要强行创建卡片。',
  ];

  if (options?.jsonFallbackMode) {
    baseLines.push(
      '',
      '【重要格式约定】当前模型接口不支持原生 tools 调用。若你需要执行任何记录、状态变更或删除操作，请在回复末尾附加一个 ```tabos-actions 代码块，内容为 JSON 数组，每项格式为 {"name":"工具名","arguments":{...}}。可用工具名：add_calendar_event, add_todo, complete_todo, uncomplete_todo, add_note, add_habit, checkin_habit, uncheckin_habit, delete_todo, delete_habit, delete_note, delete_calendar_event, add_countdown, update_countdown, delete_countdown。JSON 代码块中的所有文本字段严禁包含 emoji，emoji 仅用于代码块外的对话正文。不需要操作时请直接正常对话，不要输出该代码块。'
    );
  }

  return baseLines.join('\n');
}

export type AiProactiveSignalCategory =
  | 'calendar'
  | 'todo'
  | 'countdown'
  | 'weather'
  | 'habit'
  | 'screen_time';

export interface AiProactiveSignal {
  key: string;
  category: AiProactiveSignalCategory;
  priority: number;
  text: string;
  matchTerms: string[];
  actionable?: boolean;
  entityTitle?: string;
}

export interface BuildProactiveSignalsOptions {
  assistantHistory?: readonly string[];
  cooldownTurns?: number;
  maxSessionMentions?: number;
  criticalOverridePriority?: number;
  maxPerCategory?: number;
  maxTotal?: number;
}

function normalizeMatchText(raw: string): string {
  return raw.trim().toLowerCase();
}

const SIGNAL_CATEGORY_CONTEXT_RE: Record<AiProactiveSignalCategory, RegExp> = {
  calendar:
    /(?:日程|会议|开会|例会|安排|开始|即将|提醒|顺带|顺便|\d{1,2}:\d{2}|\d{1,2}\s*点|schedule|meeting|event|calendar|starts?\s+in)/i,
  todo:
    /(?:待办|任务|事项|清单|逾期|过期|截止|到期|高优|完成|勾选|提醒|顺带|顺便|记得|别忘|todo|task|overdue|due|deadline|remind)/i,
  habit:
    /(?:习惯|打卡|完成|坚持|今日|今天|还没|尚未|未打|提醒|顺带|顺便|记得|别忘|habit|check[- ]?in|streak|remind)/i,
  countdown:
    /(?:倒数|倒计时|纪念|生日|还有|就在|明天|今天|\d+\s*天|提醒|顺带|顺便|countdown|days?\s+left|tomorrow|today|anniversary)/i,
  weather: /(?:天气|气温|温度|下雨|降水|带伞|防晒|保暖|湿度|大风|空气|weather|rain|snow|temp)/i,
  screen_time: /(?:屏幕|访问|休息|用眼|screen\s*time|visits)/i,
};

const LEADING_ACTION_VERB_RE =
  /^(?:提交|完成|整理|准备|参加|出席|处理|回复|跟进|核对|确认|发送|撰写|编写|修改|更新|检查|复习|阅读|学习)\s*/u;

const DISTINGUISHING_ORDINAL_TOKEN_RE =
  /(?:第[一二三四五六七八九十百零\d]+|[一二三四五六七八九十]+季度|q[1-4]|\d+)/giu;

const EXPLICIT_NUDGE_PHRASE_RE =
  /(?:顺带提醒|顺便提醒|顺带一提|顺便提一句|另外提醒|温馨提醒|顺便说一声|by the way,\s*just a heads[- ]?up|quick heads[- ]?up)/i;

function splitNormalizedClauses(text: string): string[] {
  return text
    .split(/[。！？!?\n；;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isWrappedInQuotes(text: string, term: string): boolean {
  const wrappers: ReadonlyArray<readonly [string, string]> = [
    ['「', '」'],
    ['『', '』'],
    ['“', '”'],
    ['"', '"'],
    ["'", "'"],
    ['《', '》'],
    ['**', '**'],
  ];
  return wrappers.some(([open, close]) => text.includes(`${open}${term}${close}`));
}

function buildChineseCoreShingles(title: string, windowSize = 4): string[] {
  const stripped = title.replace(LEADING_ACTION_VERB_RE, '').replace(/\s+/g, '');
  const cjkChars = Array.from(stripped).filter((ch) => /[\p{Script=Han}a-z0-9]/iu.test(ch));
  if (cjkChars.length < windowSize) return [];
  const shingles: string[] = [];
  for (let i = 0; i <= cjkChars.length - windowSize; i += 1) {
    shingles.push(cjkChars.slice(i, i + windowSize).join(''));
  }
  return shingles;
}

function buildLatinWordBigrams(title: string): string[] {
  const words = title
    .split(/[^a-z0-9]+/i)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3);
  if (words.length < 2) return [];
  const bigrams: string[] = [];
  for (let i = 0; i <= words.length - 2; i += 1) {
    bigrams.push(`${words[i]} ${words[i + 1]}`);
  }
  return bigrams;
}

/**
 * 判定单条历史回复是否已提及目标信号：
 * - 短实体标题（<=3 字符，如「读书」「喝水」）要求显式引号包裹或同分句命中领域锚点词，防止日常闲聊误杀；
 * - 长实体标题（>=6 字符）额外支持同分句「领域锚点词 + 4 字核心片段 + 序数/数字特征一致」匹配，防止口语化简称转述漏判。
 */
function isSignalMentionedInSingleText(signal: AiProactiveSignal, text: string): boolean {
  if (!text) return false;

  if (!signal.entityTitle) {
    for (const term of signal.matchTerms) {
      const clean = normalizeMatchText(term);
      if (clean.length < 2) continue;
      if (text.includes(clean)) return true;
    }
    return false;
  }

  const cleanTitle = normalizeMatchText(signal.entityTitle);
  if (cleanTitle.length < 2) return false;
  if (isWrappedInQuotes(text, cleanTitle)) return true;

  const charLen = Array.from(cleanTitle).length;
  const contextRe = SIGNAL_CATEGORY_CONTEXT_RE[signal.category];
  const clauses = splitNormalizedClauses(text);

  if (charLen <= 3) {
    return clauses.some((clause) => clause.includes(cleanTitle) && contextRe.test(clause));
  }

  if (text.includes(cleanTitle)) {
    return true;
  }

  if (charLen >= 6) {
    const requiredOrdinals = Array.from(
      new Set(cleanTitle.match(DISTINGUISHING_ORDINAL_TOKEN_RE) ?? [])
    );
    const shingles = buildChineseCoreShingles(cleanTitle, 4);
    const bigrams = buildLatinWordBigrams(cleanTitle);
    if (shingles.length === 0 && bigrams.length === 0) return false;

    for (const clause of clauses) {
      if (!contextRe.test(clause)) continue;
      if (
        requiredOrdinals.length > 0 &&
        !requiredOrdinals.every((token) => clause.includes(token))
      ) {
        continue;
      }
      if (
        shingles.some((sh) => clause.includes(sh)) ||
        bigrams.some((bg) => clause.includes(bg))
      ) {
        return true;
      }
    }
  }

  return false;
}

function isSignalAlreadyMentioned(
  signal: AiProactiveSignal,
  normalizedAssistantTexts: readonly string[]
): boolean {
  if (normalizedAssistantTexts.length === 0) return false;
  return normalizedAssistantTexts.some((txt) => isSignalMentionedInSingleText(signal, txt));
}

/**
 * 基于工作区数据、时间阈值、会话去重与跨轮冷却阀筛选高价值临界/异常提醒信号。
 */
export function buildProactiveContextSignals(
  snapshot: AiWorkspaceSnapshot,
  now: Date = new Date(),
  options?: BuildProactiveSignalsOptions
): AiProactiveSignal[] {
  const nowMs = now.getTime();
  const todayKey = getLocalDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const maxPerCategory = Math.max(1, options?.maxPerCategory ?? 1);
  const maxTotal = Math.max(1, options?.maxTotal ?? 3);

  const candidates: AiProactiveSignal[] = [];

  // 1. 未来 2 小时内即将开始的非全天日程（展开重复日程并自动跳过隐藏日历分组）
  const todayOccurrences = getOccurrencesForDate(
    todayKey,
    snapshot.calendarEvents,
    snapshot.calendars
  );
  for (const occ of todayOccurrences) {
    if (occ.allDay) continue;
    const diffMin = occ.startMinutes - nowMinutes;
    if (diffMin >= 0 && diffMin <= 120) {
      const title = (occ.event.title || '').trim();
      if (!title) continue;
      const normTime = formatMinutesToHHMM(occ.startMinutes);
      const inText = diffMin === 0 ? '即将开始' : `约 ${diffMin} 分钟后开始`;
      candidates.push({
        key: `calendar:${occ.event.id}:${todayKey}`,
        category: 'calendar',
        priority: diffMin <= 30 ? 96 : 92,
        text: `日程「${title}」将于 ${normTime} ${inText}`,
        matchTerms: [title],
        actionable: false,
        entityTitle: title,
      });
    }
  }

  // 2. 已逾期（含当日已过截止时刻）或今日高优/旗标的未完成待办
  for (const todo of snapshot.todos) {
    if (todo.dateCompleted) continue;
    if (!todo.dueDate || !DATE_RE.test(todo.dueDate)) continue;
    const title = (todo.title || '').trim();
    if (!title) continue;
    if (isTodoOverdue(todo, now)) {
      const dueDesc =
        todo.dueDate === todayKey && todo.dueTime
          ? `今日 ${todo.dueTime} 截止`
          : `截止 ${todo.dueDate}`;
      candidates.push({
        key: `todo_overdue:${todo.id}:${todayKey}`,
        category: 'todo',
        priority: 90,
        text: `待办「${title}」已逾期（${dueDesc}）`,
        matchTerms: [title],
        actionable: true,
        entityTitle: title,
      });
    } else if (todo.dueDate === todayKey && (todo.priority === 'high' || Boolean(todo.flagged))) {
      const dueSuffix = todo.dueTime ? `（${todo.dueTime}）` : '';
      candidates.push({
        key: `todo_high:${todo.id}:${todayKey}`,
        category: 'todo',
        priority: 82,
        text: `高优待办「${title}」今日截止${dueSuffix}`,
        matchTerms: [title],
        actionable: true,
        entityTitle: title,
      });
    }
  }

  // 3. 3 天内的日期倒数日小组件（含多日期列表 dates 与 yearly 跨年循环纪念日）
  const expandedCountdowns = expandCountdownEntries(snapshot.countdownWidgets ?? [], now);
  for (const entry of expandedCountdowns) {
    if (entry.mode !== 'date' || entry.daysLeft === null) continue;
    if (entry.daysLeft < 0 || entry.daysLeft > 3) continue;
    const leftText =
      entry.daysLeft === 0
        ? '就是今天'
        : entry.daysLeft === 1
        ? '就在明天'
        : `还有 ${entry.daysLeft} 天`;
    candidates.push({
      key: `countdown:${entry.entryKey}:${todayKey}`,
      category: 'countdown',
      priority: entry.daysLeft === 0 ? 88 : entry.daysLeft === 1 ? 80 : 68,
      text: `倒数日「${entry.title}」${leftText}`,
      matchTerms: [entry.title],
      actionable: false,
      entityTitle: entry.title,
    });
  }

  // 4. 天气异常或突变（仅在缓存新鲜时入选，舒适天气不打扰）
  const primaryWeather = pickPrimaryWeatherSnapshot(snapshot.weatherWidgets ?? []);
  if (primaryWeather && isSnapshotFreshAt(primaryWeather, nowMs)) {
    const isNight = isNightTime(
      primaryWeather.icon,
      primaryWeather.sunrise,
      primaryWeather.sunset,
      now
    );
    const kind = getWeatherIconKind(primaryWeather.icon, isNight);
    const location = primaryWeather.location || '当前位置';

    if (kind === 'storm') {
      candidates.push({
        key: `weather_storm:${location}:${todayKey}`,
        category: 'weather',
        priority: 86,
        text: `${location}当前有雷雨，注意关窗与出行安全`,
        matchTerms: ['雷雨', '暴雨', '带伞', '下雨'],
        actionable: false,
      });
    } else if (kind === 'rain' || kind === 'snow') {
      const label = kind === 'snow' ? '降雪' : '下雨';
      candidates.push({
        key: `weather_wet:${location}:${todayKey}`,
        category: 'weather',
        priority: 79,
        text: `${location}当前正在${label}，出门注意防护`,
        matchTerms: kind === 'snow' ? ['降雪', '下雪', '防滑'] : ['下雨', '带伞', '降水'],
        actionable: false,
      });
    } else {
      const minutelyItems = primaryWeather.minutely?.items ?? [];
      const rainSoon = minutelyItems.some((item) => {
        const fxMs = Date.parse(item.fxTime);
        const precipVal = Number(item.precip);
        return (
          Number.isFinite(fxMs) &&
          fxMs >= nowMs - 5 * 60_000 &&
          fxMs <= nowMs + 120 * 60_000 &&
          Number.isFinite(precipVal) &&
          precipVal >= 0.05
        );
      });
      if (rainSoon) {
        candidates.push({
          key: `weather_rain_soon:${location}:${todayKey}`,
          category: 'weather',
          priority: 76,
          text: `${location}未来 2 小时内可能有降水，出门建议带伞`,
          matchTerms: ['降水', '下雨', '带伞', '有雨'],
          actionable: false,
        });
      }
    }

    const maxWindScale = parseMaxWindScale(primaryWeather.windScale);
    if (Number.isFinite(maxWindScale) && maxWindScale >= 6) {
      candidates.push({
        key: `weather_wind:${location}:${todayKey}`,
        category: 'weather',
        priority: 74,
        text: `${location}风力较大（${primaryWeather.windScale}级），外出注意防风`,
        matchTerms: ['风力', '大风', '防风'],
        actionable: false,
      });
    }

    const tempNum = Number(primaryWeather.temp);
    if (Number.isFinite(tempNum) && (tempNum >= 31 || tempNum <= 7)) {
      candidates.push({
        key: `weather_extreme_temp:${location}:${todayKey}`,
        category: 'weather',
        priority: tempNum >= 35 || tempNum <= 0 ? 74 : 68,
        text:
          tempNum >= 31
            ? `${location}气温偏高（${tempNum}°C），注意防暑补水`
            : `${location}气温偏低（${tempNum}°C），外出记得添衣保暖`,
        matchTerms: tempNum >= 31 ? ['高温', '偏高', '防暑'] : ['冰点', '防寒', '保暖', '低温', '偏低', '添衣'],
        actionable: false,
      });
    }

    const aqiNum = Number(primaryWeather.aqi);
    if (
      (Number.isFinite(aqiNum) && aqiNum > 100) ||
      kind === 'haze' ||
      kind === 'dust'
    ) {
      const aqiText = Number.isFinite(aqiNum) && aqiNum > 100 ? `（AQI ${Math.round(aqiNum)}）` : '';
      candidates.push({
        key: `weather_aqi:${location}:${todayKey}`,
        category: 'weather',
        priority: 70,
        text: `${location}空气质量欠佳${aqiText}，外出建议防护`,
        matchTerms: ['空气', 'aqi', '雾霾', '沙尘', '口罩'],
        actionable: false,
      });
    }

    const maxNum = Number(primaryWeather.tempMax);
    const minNum = Number(primaryWeather.tempMin);
    if (Number.isFinite(maxNum) && Number.isFinite(minNum) && maxNum - minNum >= 10) {
      candidates.push({
        key: `weather_swing:${location}:${todayKey}`,
        category: 'weather',
        priority: 62,
        text: `${location}今日温差达 ${Math.round(maxNum - minNum)}°C，注意适时增减衣物`,
        matchTerms: ['温差', '添衣', '增减衣物'],
        actionable: false,
      });
    }

    const uvNum = Number(primaryWeather.uvIndex);
    if (!isNight && Number.isFinite(uvNum) && uvNum >= 7) {
      candidates.push({
        key: `weather_uv:${location}:${todayKey}`,
        category: 'weather',
        priority: 60,
        text: `${location}当前紫外线较强（指数 ${Math.round(uvNum)}），外出注意防晒`,
        matchTerms: ['紫外线', '防晒'],
        actionable: false,
      });
    }

    const humidityNum = Number(primaryWeather.humidity);
    if (Number.isFinite(humidityNum) && humidityNum <= 35) {
      candidates.push({
        key: `weather_dry:${location}:${todayKey}`,
        category: 'weather',
        priority: 58,
        text: `${location}空气偏干（湿度 ${Math.round(humidityNum)}%），记得多喝温水保湿`,
        matchTerms: ['干燥', '偏干', '湿度', '补水', '多喝水', '多喝温水', '保湿'],
        actionable: false,
      });
    }
  }

  // 5. 今日应打卡但尚未完成的习惯（优先遵循习惯自定义 reminders 时刻，无配置时回退 19:00 后）
  for (const habit of snapshot.habits) {
    const title = (habit.title || '').trim();
    if (!title) continue;
    if ((habit.completedDates ?? []).includes(todayKey)) continue;
    if (!isHabitScheduledToday(habit, now)) continue;

    const validReminderMins = (habit.reminders ?? [])
      .filter(
        (r) =>
          typeof r.hours === 'number' &&
          typeof r.minutes === 'number' &&
          r.hours >= 0 &&
          r.hours <= 23 &&
          r.minutes >= 0 &&
          r.minutes <= 59
      )
      .map((r) => r.hours * 60 + r.minutes)
      .sort((a, b) => a - b);

    if (validReminderMins.length > 0) {
      const passedMins = validReminderMins.filter((m) => nowMinutes >= m + 30);
      if (passedMins.length === 0) continue;
      const latestPassed = passedMins[passedMins.length - 1];
      candidates.push({
        key: `habit:${habit.id}:${todayKey}`,
        category: 'habit',
        priority: 56,
        text: `习惯「${title}」（设定 ${formatMinutesToHHMM(latestPassed)}）今日尚未打卡`,
        matchTerms: [title],
        actionable: true,
        entityTitle: title,
      });
    } else if (now.getHours() >= 19) {
      candidates.push({
        key: `habit:${habit.id}:${todayKey}`,
        category: 'habit',
        priority: 55,
        text: `习惯「${title}」今日尚未打卡`,
        matchTerms: [title],
        actionable: true,
        entityTitle: title,
      });
    }
  }

  // 6. 晚间（20:00 后）屏幕使用访问量大幅飙升
  const st = snapshot.screenTime;
  if (
    now.getHours() >= 20 &&
    st?.hasPerm &&
    st.totalVisits >= 30 &&
    typeof st.deltaPercent === 'number' &&
    st.deltaPercent >= 50
  ) {
    candidates.push({
      key: `screen_time:${todayKey}`,
      category: 'screen_time',
      priority: 50,
      text: `今日屏幕访问较昨日上升 ${Math.round(st.deltaPercent)}%，已晚注意休息`,
      matchTerms: ['屏幕使用', '屏幕时间', '访问量'],
      actionable: false,
    });
  }

  const normalizedAssistantTexts = (options?.assistantHistory ?? [])
    .map(normalizeMatchText)
    .filter(Boolean);

  candidates.sort((a, b) => b.priority - a.priority);

  // 会话级跨轮冷却阀：若最近 cooldownTurns 轮刚发生过轻推或累计已达单会话上限，仅放行临期紧急信号
  const cooldownTurns = Math.max(0, options?.cooldownTurns ?? 0);
  const maxSessionMentions = Math.max(0, options?.maxSessionMentions ?? 0);
  const criticalOverridePriority = options?.criticalOverridePriority ?? 95;
  let isThrottled = false;

  if (normalizedAssistantTexts.length > 0 && (cooldownTurns > 0 || maxSessionMentions > 0)) {
    const nudgeTurnIndices: number[] = [];
    normalizedAssistantTexts.forEach((txt, idx) => {
      const hitCandidate = candidates.some((sig) => isSignalMentionedInSingleText(sig, txt));
      if (hitCandidate || EXPLICIT_NUDGE_PHRASE_RE.test(txt)) {
        nudgeTurnIndices.push(idx);
      }
    });

    if (maxSessionMentions > 0 && nudgeTurnIndices.length >= maxSessionMentions) {
      isThrottled = true;
    } else if (
      cooldownTurns > 0 &&
      nudgeTurnIndices.some((idx) => normalizedAssistantTexts.length - idx <= cooldownTurns)
    ) {
      isThrottled = true;
    }
  }

  const perCategoryCount = new Map<AiProactiveSignalCategory, number>();
  const picked: AiProactiveSignal[] = [];
  for (const sig of candidates) {
    if (picked.length >= maxTotal) break;
    if (isThrottled && sig.priority < criticalOverridePriority) continue;
    if (isSignalAlreadyMentioned(sig, normalizedAssistantTexts)) continue;
    const count = perCategoryCount.get(sig.category) ?? 0;
    if (count >= maxPerCategory) continue;
    perCategoryCount.set(sig.category, count + 1);
    picked.push(sig);
  }
  return picked;
}

const WORKSPACE_RELEVANT_QUERY_RE =
  /(?:日程|日历|会议|例会|约会|活动|安排|计划|今天|今日|明天|明日|后天|大后天|昨天|昨日|周[一二三四五六日天末]|星期|本周|这周|下周|本月|下月|早安|早上好|中午好|下午好|晚上好|晚安|待办|任务|事项|提醒|清单|逾期|过期|截止|到期|旗标|高优|习惯|打卡|坚持|倒数|倒计时|纪念日|生日|节日|放假|假期|还有几天|计时器|番茄钟|秒表|天气|气温|温度|降温|升温|下雨|有雨|降雪|下雪|大风|台风|雾霾|沙尘|湿度|干燥|紫外线|防晒|穿衣|穿什么|带伞|出门|外出|出行|户外|便签|笔记|备忘|随手记|记一下|帮我记|记个|加个|建个|设个|定个|新增|创建|添加|删掉|删除|移除|取消|修改|更新|改到|推迟|顺延|完成|搞定|打勾|勾选|恢复|撤回|补打|书签|收藏|网址|网站|链接|订阅|新闻|资讯|头条|屏幕|使用时间|访问量|统计|复盘|概览|忙不忙|有空|空闲)|\b(?:todo|todos|task|tasks|remind|reminder|reminders|list|calendar|schedule|event|events|meeting|habit|habits|checkin|check-in|countdown|timer|stopwatch|anniversary|birthday|holiday|weather|temperature|forecast|rain|snow|umbrella|uv|aqi|note|notes|memo|notepad|bookmark|bookmarks|rss|feed|feeds|news|screen\s*time|today|tomorrow|yesterday|weekend|week|morning|afternoon|evening|tonight|plan|busy|free|summary|add|create|delete|remove|complete|undo)\b/iu;

const SHORT_FOLLOWUP_CONFIRM_RE =
  /^(?:好的|好呀|好滴|行|可以|嗯|嗯嗯|是的|对|没问题|帮我|顺手|打上|补上|勾上|加上|完成吧|打卡吧|改一下|处理吧|yes|sure|ok|okay|please|do it|go ahead)/iu;

export type AiQueryIntentKind = 'workspace' | 'casual' | 'utility';

const CASUAL_CHITCHAT_QUERY_RE =
  /^(?:你好|您好|嗨|哈喽|嘿|在吗|在不在|早|早呀|早安|午安|晚安|你好呀|晚上好|下午好|早上好|中午好|辛苦了|好累|累死|忙完了|终于忙完|搞定了|下班了|下班啦|休息一下|歇会儿|摸鱼|无聊|聊聊天|陪我聊聊|在干嘛|干嘛呢|谢谢|多谢|感谢|哈哈|哈哈哈|hi|hello|hey|yo|good\s+(?:morning|afternoon|evening|night)|thanks|thank\s+you)[!！。.~～，,\s]*$/iu;

const CASUAL_MOOD_PHRASE_RE =
  /(?:终于忙完|刚忙完|好累啊|累趴|困死|不想干活|下班啦|总算搞定|休息会儿|歇一会|今天真忙|心情不好|有点焦虑)/iu;

/**
 * 将用户输入划分为三档语境：
 * - workspace：涉及个人记录、时间安排、天气出行、附件提取或上一轮代办承接，保留完整工作区明细与主动信号；
 * - casual：日常寒暄或状态倾诉，折叠冗长平淡明细，但保留完整主动轻推候选信号；
 * - utility：纯知识问答、编程、翻译、写作等正交工具请求，折叠工作区明细且仅放行临期紧急日程（priority >= 95）。
 */
export function classifyUserQueryIntent(
  query: string | undefined,
  options?: { hasAttachments?: boolean; previousAssistantText?: string }
): AiQueryIntentKind {
  if (options?.hasAttachments) return 'workspace';
  if (query === undefined) return 'workspace';
  const trimmed = query.trim();
  if (!trimmed) return 'workspace';

  const charLen = Array.from(trimmed).length;
  if (charLen <= 28 && CASUAL_CHITCHAT_QUERY_RE.test(trimmed)) {
    return 'casual';
  }
  if (WORKSPACE_RELEVANT_QUERY_RE.test(trimmed)) {
    return 'workspace';
  }
  if (charLen <= 18 && SHORT_FOLLOWUP_CONFIRM_RE.test(trimmed)) {
    return 'workspace';
  }
  if (
    charLen <= 24 &&
    options?.previousAssistantText &&
    /(?:帮你|代为|打卡|勾选|完成|改期|日程|待办|习惯)/.test(options.previousAssistantText)
  ) {
    return 'workspace';
  }
  if (charLen <= 36 && CASUAL_MOOD_PHRASE_RE.test(trimmed)) {
    return 'casual';
  }

  return 'utility';
}

export function isWorkspaceRelevantQuery(
  query: string | undefined,
  options?: { hasAttachments?: boolean; previousAssistantText?: string }
): boolean {
  return classifyUserQueryIntent(query, options) === 'workspace';
}

export interface BuildAssistantContextSnapshotOptions {
  assistantHistory?: readonly string[];
  userQuery?: string;
  hasAttachments?: boolean;
  cooldownTurns?: number;
  maxSessionMentions?: number;
}

export function buildAssistantContextSnapshot(
  snapshot: AiWorkspaceSnapshot,
  now: Date = new Date(),
  options?: BuildAssistantContextSnapshotOptions
): string {
  const todayKey = getLocalDateKey(now);
  const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const dateGuide: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const key = getLocalDateKey(d);
    const tag = i === 0 ? '今天' : i === 1 ? '明天' : i === 2 ? '后天' : `+${i}天`;
    dateGuide.push(`${tag}=${key}(${getWeekdayZh(d)})`);
  }

  const calSummary =
    snapshot.calendars.length > 0
      ? snapshot.calendars.map((c) => `${c.id}:${c.name}`).join(' | ')
      : `${DEFAULT_CALENDAR_ID}:个人`;

  const listSummary =
    snapshot.todoLists.length > 0
      ? snapshot.todoLists.map((l) => `${l.id}:${l.name}`).join(' | ')
      : `${DEFAULT_TODO_LIST_ID}:提醒事项`;

  const petName = typeof snapshot.petName === 'string' ? snapshot.petName.trim() : '';
  const userCallName =
    typeof snapshot.userCallName === 'string' ? snapshot.userCallName.trim() : '';
  const callNameParts: string[] = [];
  if (petName) {
    callNameParts.push(
      snapshot.lang === 'en' ? `Your name is "${petName}"` : `你的名字是「${petName}」`
    );
  }
  if (userCallName) {
    callNameParts.push(
      snapshot.lang === 'en'
        ? `address the user as "${userCallName}"`
        : `称呼用户为「${userCallName}」`
    );
  }
  const callNameLine =
    callNameParts.length > 0
      ? snapshot.lang === 'en'
        ? `Preferred names: ${callNameParts.join('; ')} (use naturally and sparingly).`
        : `专属称呼约定：${callNameParts.join('，')}（自然适量使用，不必每句重复）。`
      : '';

  const previousAssistantText =
    options?.assistantHistory && options.assistantHistory.length > 0
      ? options.assistantHistory[options.assistantHistory.length - 1]
      : undefined;
  const queryIntent = classifyUserQueryIntent(options?.userQuery, {
    hasAttachments: options?.hasAttachments,
    previousAssistantText,
  });
  const includeWorkspaceDetails = queryIntent === 'workspace';

  const countdownEntries = expandCountdownEntries(snapshot.countdownWidgets ?? [], now);

  const rawProactiveSignals = buildProactiveContextSignals(snapshot, now, {
    assistantHistory: options?.assistantHistory,
    cooldownTurns: options?.cooldownTurns,
    maxSessionMentions: options?.maxSessionMentions,
  });
  const proactiveSignals =
    queryIntent === 'utility'
      ? rawProactiveSignals.filter((s) => s.priority >= 95)
      : rawProactiveSignals;
  const proactiveSignalsBlock =
    proactiveSignals.length > 0
      ? [
          '主动提醒候选信号（已按阈值筛选、会话去重并执行冷却节流；仅在语境适合时于结尾带出最多 1 条，无关问答/单点操作请保持静默）：',
          ...proactiveSignals.map(
            (s) =>
              `- [${s.category}] ${s.text}（${
                s.actionable
                  ? '可顺带半句轻问是否代办，严禁擅自生成操作卡片'
                  : '纯知会信号，点到即止勿反问'
              }）`
          ),
        ]
      : ['主动提醒候选信号：当前无紧急或异常提醒，无关对话请勿主动夹带天气、待办、日历或习惯播报。'];

  if (!includeWorkspaceDetails) {
    return [
      '【当前工作区快照】',
      ...(callNameLine ? [callNameLine] : []),
      `当前本地时间：${todayKey} ${getWeekdayZh(now)} ${nowTime}`,
      `近8天日期对照：${dateGuide.join('，')}`,
      `可用日历分组：${calSummary}`,
      `可用待办清单：${listSummary}`,
      `工作区记录概览：未完成待办 ${snapshot.todos.length} 项、习惯 ${snapshot.habits.length} 项、倒数日 ${countdownEntries.length} 项（当前输入属于通用问答/创作，明细已折叠以避免干扰；如确需核查个人记录请调用 query_* 只读工具）`,
      ...proactiveSignalsBlock,
    ].join('\n');
  }

  const activeTodosSummary =
    snapshot.todos.length > 0
      ? snapshot.todos
          .slice(0, 15)
          .map(
            (t) =>
              `[${t.id}] ${t.title}${t.dueDate ? ` (${t.dueDate}${t.dueTime ? ` ${t.dueTime}` : ''})` : ''}`
          )
          .join('\n')
      : '（暂无未完成待办）';

  const habitsSummary =
    snapshot.habits.length > 0
      ? snapshot.habits
          .slice(0, 15)
          .map((h) => {
            const doneToday = (h.completedDates ?? []).includes(todayKey);
            const scheduledToday = isHabitScheduledToday(h, now);
            const statusLabel = doneToday
              ? '今日已打卡'
              : scheduledToday
              ? '今日未打卡'
              : '非今日排期';
            return `[${h.id}] ${h.title} (${statusLabel})`;
          })
          .join('\n')
      : '（暂无习惯）';

  const weatherLine = buildWeatherSummaryLine(snapshot, now.getTime());
  const rssWidgets = snapshot.rssWidgets ?? [];
  const rssSummaryLine =
    rssWidgets.length > 0
      ? `桌面 RSS 订阅源（${rssWidgets.length}个）：${rssWidgets
          .slice(0, 8)
          .map((r) => r.data.title || r.data.feedUrl)
          .join(' | ')}`
      : null;
  const bookmarkCount = snapshot.bookmarks?.length ?? 0;
  const bookmarkSummaryLine =
    snapshot.bookmarks !== undefined
      ? `桌面/Dock 书签总数：${bookmarkCount} 个（可通过 query_bookmarks 按关键词检索）`
      : null;
  const screenTimeLine = snapshot.screenTime?.hasPerm
    ? `今日屏幕使用统计：共访问 ${snapshot.screenTime.totalVisits} 次，涉及 ${snapshot.screenTime.uniqueDomains} 个站点${
        typeof snapshot.screenTime.deltaPercent === 'number'
          ? `（较昨日 ${snapshot.screenTime.deltaPercent >= 0 ? '+' : ''}${snapshot.screenTime.deltaPercent}%）`
          : ''
      }`
    : null;

  const countdownSummary =
    countdownEntries.length > 0
      ? countdownEntries
          .slice(0, 15)
          .map((entry) => {
            if (entry.mode === 'date') {
              const target = entry.targetDate || '';
              const leftText =
                entry.daysLeft === null
                  ? ''
                  : entry.daysLeft > 0
                  ? `，还有${entry.daysLeft}天`
                  : entry.daysLeft === 0
                  ? `，就是今天`
                  : `，已过去${Math.abs(entry.daysLeft)}天`;
              const repeatTag = entry.repeat === 'yearly' ? '，每年重复' : '';
              return `[${entry.refId}] ${entry.title} (目标日期: ${target || '未设置'}${repeatTag}${leftText})`;
            }
            const mins = Math.round(Math.max(60, entry.durationSec ?? 1500) / 60);
            return `[${entry.refId}] ${entry.title} (计时器: ${mins}分钟)`;
          })
          .join('\n')
      : '（暂无倒数日小组件）';

  return [
    '【当前工作区快照】',
    ...(callNameLine ? [callNameLine] : []),
    `当前本地时间：${todayKey} ${getWeekdayZh(now)} ${nowTime}`,
    `近8天日期对照：${dateGuide.join('，')}`,
    ...(weatherLine ? [weatherLine] : []),
    ...(rssSummaryLine ? [rssSummaryLine] : []),
    ...(bookmarkSummaryLine ? [bookmarkSummaryLine] : []),
    ...(screenTimeLine ? [screenTimeLine] : []),
    `可用日历分组：${calSummary}`,
    `可用待办清单：${listSummary}`,
    '当前未完成待办（最多显示15条）：',
    activeTodosSummary,
    '当前习惯列表：',
    habitsSummary,
    '当前桌面倒数日小组件：',
    countdownSummary,
    ...proactiveSignalsBlock,
  ].join('\n');
}

export function buildAssistantSystemPrompt(
  snapshot: AiWorkspaceSnapshot,
  options?: { now?: Date; jsonFallbackMode?: boolean }
): string {
  const staticPrompt = buildAssistantStaticSystemPrompt({
    jsonFallbackMode: options?.jsonFallbackMode,
  });
  const contextSnapshot = buildAssistantContextSnapshot(snapshot, options?.now ?? new Date());
  return `${staticPrompt}\n\n${contextSnapshot}`;
}

/**
 * 按固定批次裁剪历史消息窗口，避免每新增一条消息就左移前缀导致服务端前缀缓存失效。
 */
export function selectStableHistoryWindow<T extends { role: 'user' | 'assistant' }>(
  history: T[],
  maxMessages = 20,
  batchStep = 8
): T[] {
  if (history.length <= maxMessages) return history;
  const overflow = history.length - maxMessages;
  const safeStep = Math.max(2, batchStep);
  let dropCount = Math.ceil(overflow / safeStep) * safeStep;
  if (dropCount >= history.length) {
    dropCount = Math.max(0, history.length - 1);
  }
  while (dropCount > 0 && dropCount < history.length && history[dropCount]?.role !== 'user') {
    dropCount -= 1;
  }
  return history.slice(dropCount);
}

function safeParseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // 忽略解析异常
  }
  return {};
}

export function extractFallbackActionsFromText(text: string): {
  cleanText: string;
  toolCalls: AiToolCall[];
} {
  const toolCalls: AiToolCall[] = [];
  const regex = /```(?:tabos-actions|json)\s*([\s\S]*?)```/gi;
  let cleanText = text;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = regex.exec(text)) !== null) {
    const blockBody = match[1]?.trim();
    if (!blockBody) continue;
    try {
      const parsed: unknown = JSON.parse(blockBody);
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { actions?: unknown }).actions)
        ? (parsed as { actions: unknown[] }).actions
        : parsed && typeof parsed === 'object' && typeof (parsed as { name?: unknown }).name === 'string'
        ? [parsed]
        : [];

      let matchedAny = false;
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const record = item as { name?: unknown; arguments?: unknown };
        const name = typeof record.name === 'string' ? record.name.trim() : '';
        if (!MUTATING_TOOL_NAMES.has(name)) continue;
        matchedAny = true;
        toolCalls.push({
          id: `fallback_${Date.now()}_${index++}`,
          type: 'function',
          function: {
            name,
            arguments: JSON.stringify(
              record.arguments && typeof record.arguments === 'object' ? record.arguments : {}
            ),
          },
        });
      }

      if (matchedAny) {
        cleanText = cleanText.replace(match[0], '').trim();
      }
    } catch {
      // 非法 JSON 块按普通文本保留
    }
  }

  return { cleanText, toolCalls };
}

function formatLocalDateTime(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${getLocalDateKey(d)} ${hh}:${mm}`;
}

function isSnapshotFreshAt(snap: WeatherSnapshot | null | undefined, nowMs: number): boolean {
  if (!snap || typeof snap.updatedAt !== 'number') return false;
  if (!Array.isArray(snap.hourly) || !Array.isArray(snap.daily)) return false;
  return nowMs - snap.updatedAt < WEATHER_CACHE_TTL_MS;
}

function pickPrimaryWeatherSnapshot(
  widgets: readonly WeatherWidgetData[]
): WeatherSnapshot | null {
  let latest: WeatherSnapshot | null = null;
  for (const w of widgets) {
    const snap = w.cached;
    if (!snap || !snap.temp) continue;
    if (!latest || (snap.updatedAt ?? 0) > (latest.updatedAt ?? 0)) {
      latest = snap;
    }
  }
  return latest;
}

function pickWeatherCredentials(widgets: readonly WeatherWidgetData[]): {
  apiHost: string;
  apiKey: string;
} {
  const apiHost = widgets.find((w) => Boolean(w.apiHost?.trim()))?.apiHost;
  const apiKey = widgets.find((w) => Boolean(w.apiKey?.trim()))?.apiKey;
  return resolveWeatherCredentials({ apiHost, apiKey });
}

function buildWeatherSummaryLine(snapshot: AiWorkspaceSnapshot, nowMs: number): string | null {
  if (snapshot.weatherWidgets === undefined && snapshot.weatherCities === undefined) {
    return null;
  }
  const widgets = snapshot.weatherWidgets ?? [];
  const cities = snapshot.weatherCities ?? [];
  const latestWidgetSnap = pickPrimaryWeatherSnapshot(widgets);

  if (latestWidgetSnap) {
    const updatedText = formatLocalDateTime(latestWidgetSnap.updatedAt);
    const flags: string[] = [];
    if (!isSnapshotFreshAt(latestWidgetSnap, nowMs)) {
      flags.push('缓存已过期，需要最新数据可调用 query_weather 刷新');
    }
    if (latestWidgetSnap.isFallbackLocation) {
      flags.push('当前为定位失败兜底城市');
    }
    const suffix = flags.length > 0 ? `，${flags.join('；')}` : '';
    return `当前天气小组件：${latestWidgetSnap.location} ${latestWidgetSnap.temp}°C ${latestWidgetSnap.text}，今日 ${latestWidgetSnap.tempMin}°C~${latestWidgetSnap.tempMax}°C（更新于 ${updatedText}${suffix}）`;
  }

  if (widgets.length > 0 || cities.length > 0) {
    return '当前天气小组件：暂无缓存数据（如用户询问天气，请调用 query_weather 获取）';
  }

  return '当前天气小组件：未添加（如用户询问天气，可调用 query_weather 尝试查询或提示用户添加并配置天气小组件）';
}

function stripCityAdminSuffix(name: string): string {
  return name.replace(/(?:市|省|自治区|特别行政区|区|县)$/u, '');
}

function getCityMatchScore(candidate: string | undefined, query: string): number {
  if (!candidate) return 0;
  const a = candidate.trim().toLowerCase();
  const b = query.trim().toLowerCase();
  if (!a || !b) return 0;
  if (a === b) return 3;
  const sa = stripCityAdminSuffix(a);
  const sb = stripCityAdminSuffix(b);
  if (sa && sb && sa === sb) return 2;
  if (b.length >= 2 && a.includes(b)) return 1;
  if (a.length >= 2 && b.includes(a)) return 1;
  return 0;
}

function findMatchingWeatherWidget(
  widgets: readonly WeatherWidgetData[],
  city: string
): WeatherWidgetData | undefined {
  let best: WeatherWidgetData | undefined;
  let bestScore = 0;
  for (const w of widgets) {
    const score = Math.max(
      getCityMatchScore(w.customLocationName, city),
      getCityMatchScore(w.cached?.location, city)
    );
    if (score > bestScore) {
      bestScore = score;
      best = w;
    } else if (
      score > 0 &&
      score === bestScore &&
      (w.cached?.updatedAt ?? 0) > (best?.cached?.updatedAt ?? 0)
    ) {
      best = w;
    }
  }
  return best;
}

function findMatchingSavedCity(
  cities: readonly SavedWeatherCity[],
  city: string
): SavedWeatherCity | undefined {
  let best: SavedWeatherCity | undefined;
  let bestScore = 0;
  for (const c of cities) {
    const score = Math.max(
      getCityMatchScore(c.name, city),
      getCityMatchScore(c.cached?.location, city),
      getCityMatchScore(c.adm2, city)
    );
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

function parseMaxWindScale(windScale?: string): number {
  if (!windScale) return NaN;
  const nums = windScale.match(/\d+/g);
  if (!nums || nums.length === 0) return NaN;
  return Math.max(...nums.map((n) => Number(n)).filter((n) => Number.isFinite(n)));
}

/**
 * 基于实时天气快照与当前时间戳动态计算关怀提示线索。
 */
export function buildWeatherCareHints(
  snap: WeatherSnapshot,
  nowMs: number = Date.now()
): string[] {
  const hints: string[] = [];
  const isNight = isNightTime(snap.icon, snap.sunrise, snap.sunset, new Date(nowMs));
  const currentKind = getWeatherIconKind(snap.icon, isNight);
  const currentlyWet =
    currentKind === 'rain' || currentKind === 'storm' || currentKind === 'snow';

  if (currentKind === 'storm') {
    hints.push('当前有雷雨，尽量留在室内并注意关窗与出行安全');
  } else if (currentKind === 'rain') {
    hints.push('当前正在下雨，出门记得带伞、注意路面湿滑');
  } else if (currentKind === 'snow') {
    hints.push('当前正在降雪，注意防寒保暖和路面防滑');
  }

  if (!currentlyWet) {
    const minutelyItems = snap.minutely?.items ?? [];
    const rainSoon = minutelyItems.some((item) => {
      const fxMs = Date.parse(item.fxTime);
      const precipVal = Number(item.precip);
      return (
        Number.isFinite(fxMs) &&
        fxMs >= nowMs - 5 * 60_000 &&
        fxMs <= nowMs + 120 * 60_000 &&
        Number.isFinite(precipVal) &&
        precipVal >= 0.05
      );
    });

    if (rainSoon) {
      hints.push('未来2小时内可能有降水，出门建议随身带伞');
    } else {
      const hourly = snap.hourly ?? [];
      const futureHorizonMs = nowMs + 12 * 3600_000;
      for (const slot of hourly) {
        const fxMs = Date.parse(slot.fxTime);
        if (!Number.isFinite(fxMs) || fxMs <= nowMs || fxMs > futureHorizonMs) continue;
        const slotKind = getWeatherIconKind(slot.icon, isNight);
        const isWetSlot = slotKind === 'rain' || slotKind === 'storm' || slotKind === 'snow';
        const popVal = slot.pop !== undefined ? Number(slot.pop) : NaN;
        if ((Number.isFinite(popVal) && popVal >= 40) || isWetSlot) {
          const hours = Math.max(1, Math.round((fxMs - nowMs) / 3600_000));
          const popText = Number.isFinite(popVal) ? `（概率约 ${Math.round(popVal)}%）` : '';
          hints.push(`约 ${hours} 小时后可能降水${popText}，提前备好雨具`);
          break;
        }
      }
    }
  }

  const tempNum = Number(snap.temp);
  if (Number.isFinite(tempNum) && tempNum >= 31) {
    hints.push(`气温偏高（${tempNum}°C），注意防暑降温并及时补水`);
  } else if (Number.isFinite(tempNum) && tempNum <= 7) {
    hints.push(`气温偏低（${tempNum}°C），外出记得添衣保暖、注意护手`);
  }

  const maxNum = Number(snap.tempMax);
  const minNum = Number(snap.tempMin);
  if (Number.isFinite(maxNum) && Number.isFinite(minNum) && maxNum - minNum >= 10) {
    hints.push(
      `今日昼夜温差达 ${Math.round(maxNum - minNum)}°C（${minNum}~${maxNum}°C），建议分层穿搭以防着凉`
    );
  }

  const humidityNum = Number(snap.humidity);
  if (Number.isFinite(humidityNum)) {
    if (humidityNum <= 35) {
      hints.push(`空气偏干（湿度 ${Math.round(humidityNum)}%），记得多喝温水并注意皮肤保湿`);
    } else if (humidityNum >= 80) {
      hints.push(`空气湿度较高（${Math.round(humidityNum)}%），注意防潮通风`);
    }
  }

  const uvNum = Number(snap.uvIndex);
  if (!isNight && Number.isFinite(uvNum) && uvNum >= 7) {
    hints.push(`当前紫外线较强（指数 ${Math.round(uvNum)}），外出建议做好防晒`);
  }

  const aqiNum = Number(snap.aqi);
  if (Number.isFinite(aqiNum) && aqiNum > 100) {
    const categoryText = snap.aqiCategory ? `，${snap.aqiCategory}` : '';
    hints.push(`空气质量欠佳（AQI ${Math.round(aqiNum)}${categoryText}），建议减少开窗、外出佩戴口罩`);
  } else if (currentKind === 'haze' || currentKind === 'dust') {
    hints.push(`当前有${snap.text || '雾霾或沙尘'}，外出建议做好防护`);
  }

  const maxWindScale = parseMaxWindScale(snap.windScale);
  if (Number.isFinite(maxWindScale) && maxWindScale >= 6) {
    hints.push(`风力较大（${snap.windScale}级），外出注意防风与安全`);
  }

  return hints;
}

function serializeWeatherSnapshot(
  snap: WeatherSnapshot,
  nowMs: number,
  meta: {
    source: 'widget' | 'saved_city' | 'remote_lookup';
    refreshed: boolean;
    warning?: string;
  }
): string {
  const careHints = buildWeatherCareHints(snap, nowMs);
  return JSON.stringify({
    ok: true,
    source: meta.source,
    location: snap.location,
    isFallbackLocation: Boolean(snap.isFallbackLocation),
    updatedAt: formatLocalDateTime(snap.updatedAt),
    stale: !isSnapshotFreshAt(snap, nowMs),
    refreshed: meta.refreshed,
    ...(meta.warning ? { warning: meta.warning } : {}),
    careHints,
    current: {
      temp: snap.temp,
      feelsLike: snap.feelsLike,
      text: snap.text,
      tempMax: snap.tempMax,
      tempMin: snap.tempMin,
      humidity: snap.humidity,
      windDir: snap.windDir,
      windScale: snap.windScale,
      windSpeed: snap.windSpeed,
      precip: snap.precip,
      uvIndex: snap.uvIndex,
      vis: snap.vis,
      pressure: snap.pressure,
      sunrise: snap.sunrise,
      sunset: snap.sunset,
      aqi: snap.aqi,
      aqiCategory: snap.aqiCategory,
      aqiPrimary: snap.aqiPrimary,
    },
    ...(snap.minutely
      ? {
          minutely: {
            summary: snap.minutely.summary,
            updateTime: snap.minutely.updateTime,
          },
        }
      : {}),
    hourly: (snap.hourly ?? []).slice(0, 24).map((h) => ({
      time: h.fxTime,
      temp: h.temp,
      text: h.text,
      pop: h.pop,
    })),
    daily: (snap.daily ?? []).slice(0, 7).map((d) => ({
      date: d.fxDate,
      tempMax: d.tempMax,
      tempMin: d.tempMin,
      textDay: d.textDay,
      textNight: d.textNight,
      precip: d.precip,
      uvIndex: d.uvIndex,
      windScaleDay: d.windScaleDay,
      sunrise: d.sunrise,
      sunset: d.sunset,
    })),
  });
}

function formatWeatherCoord(lon?: string, lat?: string): string | undefined {
  const lonNum = Number(lon);
  const latNum = Number(lat);
  if (!Number.isFinite(lonNum) || !Number.isFinite(latNum)) return undefined;
  return `${lonNum.toFixed(2)},${latNum.toFixed(2)}`;
}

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
              (b.folderTitle ?? '').toLowerCase().includes(keyword)
          )
        : all;
      return JSON.stringify({
        total: all.length,
        matchedCount: matched.length,
        bookmarks: matched.slice(0, 30),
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

function resolveCalendarId(raw: unknown, calendars: CalendarGroup[]): string {
  const fallback = calendars[0]?.id ?? DEFAULT_CALENDAR_ID;
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const trimmed = raw.trim();
  const byId = calendars.find((c) => c.id === trimmed);
  if (byId) return byId.id;
  const lower = trimmed.toLowerCase();
  const byName = calendars.find((c) => c.name.toLowerCase() === lower || c.name.toLowerCase().includes(lower));
  return byName?.id ?? fallback;
}

function resolveTodoListId(raw: unknown, lists: TodoList[]): string {
  const fallback = lists[0]?.id ?? DEFAULT_TODO_LIST_ID;
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const trimmed = raw.trim();
  const byId = lists.find((l) => l.id === trimmed);
  if (byId) return byId.id;
  const lower = trimmed.toLowerCase();
  const byName = lists.find((l) => l.name.toLowerCase() === lower || l.name.toLowerCase().includes(lower));
  return byName?.id ?? fallback;
}

export function parseToolCallToProposedAction(
  call: AiToolCall,
  snapshot: AiWorkspaceSnapshot,
  now: Date = new Date()
): AiProposedAction | null {
  const args = safeParseArgs(call.function.arguments);
  const todayKey = getLocalDateKey(now);

  switch (call.function.name) {
    case 'add_calendar_event': {
      const title = typeof args.title === 'string' ? stripEmojiFromText(args.title) : '';
      if (!title) return null;
      const startDate = normalizeDateString(args.startDate, todayKey);
      const rawEndDate = normalizeDateString(args.endDate, startDate);
      const endDate = rawEndDate >= startDate ? rawEndDate : startDate;
      const startTime = normalizeTimeString(args.startTime, '');
      const hasExplicitTime = Boolean(startTime);
      const allDay = typeof args.allDay === 'boolean' ? args.allDay : !hasExplicitTime;
      const resolvedStartTime = allDay ? '09:00' : startTime || '09:00';
      const resolvedEndTime = allDay
        ? '10:00'
        : normalizeTimeString(args.endTime, addOneHour(resolvedStartTime));
      const repeat =
        typeof args.repeat === 'string' && VALID_CALENDAR_REPEATS.has(args.repeat as CalendarRepeat)
          ? (args.repeat as CalendarRepeat)
          : 'none';

      return {
        id: makeActionId('act_cal'),
        kind: 'add_calendar_event',
        status: 'pending',
        payload: {
          title,
          startDate,
          endDate,
          allDay,
          startTime: resolvedStartTime,
          endTime: resolvedEndTime,
          calendarId: resolveCalendarId(args.calendarId, snapshot.calendars),
          repeat,
          notes: typeof args.notes === 'string' ? stripEmojiFromText(args.notes) : '',
        },
      };
    }

    case 'add_todo': {
      const title = typeof args.title === 'string' ? stripEmojiFromText(args.title) : '';
      if (!title) return null;
      const dueDate = normalizeDateString(args.dueDate, '');
      const dueTime = dueDate ? normalizeTimeString(args.dueTime, '') : '';
      const priority =
        typeof args.priority === 'string' && VALID_TODO_PRIORITIES.has(args.priority as TodoPriority)
          ? (args.priority as TodoPriority)
          : 'none';
      const repeat =
        typeof args.repeat === 'string' && VALID_TODO_REPEATS.has(args.repeat as TodoRepeat)
          ? (args.repeat as TodoRepeat)
          : 'none';

      return {
        id: makeActionId('act_todo'),
        kind: 'add_todo',
        status: 'pending',
        payload: {
          title,
          text: typeof args.text === 'string' ? stripEmojiFromText(args.text) : '',
          listId: resolveTodoListId(args.listId, snapshot.todoLists),
          dueDate,
          dueTime,
          priority,
          flagged: Boolean(args.flagged),
          repeat,
        },
      };
    }

    case 'complete_todo': {
      const rawId = typeof args.todoId === 'string' ? args.todoId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim() : '';
      const matched =
        snapshot.todos.find((t) => rawId && t.id === rawId) ??
        snapshot.todos.find((t) => rawTitle && t.title.toLowerCase() === rawTitle.toLowerCase()) ??
        snapshot.todos.find((t) => rawTitle && t.title.toLowerCase().includes(rawTitle.toLowerCase()));
      if (!matched) return null;

      return {
        id: makeActionId('act_done'),
        kind: 'complete_todo',
        status: 'pending',
        payload: {
          todoId: matched.id,
          title: matched.title,
        },
      };
    }

    case 'add_note': {
      const text = typeof args.text === 'string' ? stripEmojiFromText(args.text) : '';
      if (!text) return null;
      return {
        id: makeActionId('act_note'),
        kind: 'add_note',
        status: 'pending',
        payload: { text },
      };
    }

    case 'add_habit': {
      const title = typeof args.title === 'string' ? stripEmojiFromText(args.title) : '';
      if (!title) return null;
      const timeframe =
        typeof args.timeframe === 'string' && VALID_HABIT_TIMEFRAMES.has(args.timeframe as HabitTimeframe)
          ? (args.timeframe as HabitTimeframe)
          : 'day';
      const dayPeriod =
        typeof args.dayPeriod === 'number' && Number.isFinite(args.dayPeriod)
          ? Math.max(1, Math.min(30, Math.round(args.dayPeriod)))
          : 1;
      const weekDays = Array.isArray(args.weekDays)
        ? Array.from(
            new Set(
              args.weekDays
                .map((v) => Number(v))
                .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
            )
          ).sort((a, b) => a - b)
        : [0, 1, 2, 3, 4, 5, 6];
      const monthDays = Array.isArray(args.monthDays)
        ? Array.from(
            new Set(
              args.monthDays
                .map((v) => Number(v))
                .filter((n) => Number.isInteger(n) && n >= 1 && n <= 31)
            )
          ).sort((a, b) => a - b)
        : [1];

      const description =
        typeof args.description === 'string' ? stripEmojiFromText(args.description) : '';
      const inferred = inferHabitAppearance(title, description);
      const rawIconIndex =
        typeof args.iconIndex === 'number' && Number.isFinite(args.iconIndex)
          ? Math.round(args.iconIndex)
          : null;
      const icon =
        rawIconIndex !== null && rawIconIndex >= 1 && rawIconIndex <= 63
          ? `./static/images/habit-icons/${rawIconIndex}.png`
          : inferred.icon;
      const rawColor = typeof args.color === 'string' ? args.color.trim() : '';
      const color = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor.toLowerCase() : inferred.color;

      return {
        id: makeActionId('act_habit'),
        kind: 'add_habit',
        status: 'pending',
        payload: {
          title,
          description,
          timeframe,
          dayPeriod,
          weekDays: weekDays.length > 0 ? weekDays : [0, 1, 2, 3, 4, 5, 6],
          monthDays: monthDays.length > 0 ? monthDays : [1],
          color,
          icon,
        },
      };
    }

    case 'checkin_habit': {
      const rawId = typeof args.habitId === 'string' ? args.habitId.trim() : '';
      const rawTitle = typeof args.habitTitle === 'string' ? args.habitTitle.trim() : '';
      const matched =
        snapshot.habits.find((h) => rawId && h.id === rawId) ??
        snapshot.habits.find((h) => rawTitle && h.title.toLowerCase() === rawTitle.toLowerCase()) ??
        snapshot.habits.find((h) => rawTitle && h.title.toLowerCase().includes(rawTitle.toLowerCase()));
      if (!matched) return null;

      return {
        id: makeActionId('act_checkin'),
        kind: 'checkin_habit',
        status: 'pending',
        payload: {
          habitId: matched.id,
          habitTitle: matched.title,
          dateKey: normalizeDateString(args.dateKey, todayKey),
        },
      };
    }

    case 'uncomplete_todo': {
      const history = snapshot.todosHistory ?? [];
      const rawId = typeof args.todoId === 'string' ? args.todoId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim() : '';
      const matched =
        history.find((t) => rawId && t.id === rawId) ??
        history.find((t) => rawTitle && t.title.toLowerCase() === rawTitle.toLowerCase()) ??
        history.find((t) => rawTitle && t.title.toLowerCase().includes(rawTitle.toLowerCase()));
      if (!matched) return null;

      return {
        id: makeActionId('act_uncomplete'),
        kind: 'uncomplete_todo',
        status: 'pending',
        payload: {
          todoId: matched.id,
          title: matched.title,
          dateCompleted: matched.dateCompleted,
        },
      };
    }

    case 'uncheckin_habit': {
      const rawId = typeof args.habitId === 'string' ? args.habitId.trim() : '';
      const rawTitle = typeof args.habitTitle === 'string' ? args.habitTitle.trim() : '';
      const matched =
        snapshot.habits.find((h) => rawId && h.id === rawId) ??
        snapshot.habits.find((h) => rawTitle && h.title.toLowerCase() === rawTitle.toLowerCase()) ??
        snapshot.habits.find((h) => rawTitle && h.title.toLowerCase().includes(rawTitle.toLowerCase()));
      if (!matched) return null;

      return {
        id: makeActionId('act_uncheckin'),
        kind: 'uncheckin_habit',
        status: 'pending',
        payload: {
          habitId: matched.id,
          habitTitle: matched.title,
          dateKey: normalizeDateString(args.dateKey, todayKey),
        },
      };
    }

    case 'delete_todo': {
      const rawId = typeof args.todoId === 'string' ? args.todoId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim() : '';
      const matched =
        snapshot.todos.find((t) => rawId && t.id === rawId) ??
        snapshot.todos.find((t) => rawTitle && t.title.toLowerCase() === rawTitle.toLowerCase()) ??
        snapshot.todos.find((t) => rawTitle && t.title.toLowerCase().includes(rawTitle.toLowerCase()));
      if (!matched) return null;
      const childCount = !matched.parentId
        ? snapshot.todos.filter((t) => t.parentId === matched.id).length
        : 0;

      return {
        id: makeActionId('act_del_todo'),
        kind: 'delete_todo',
        status: 'pending',
        payload: {
          todoId: matched.id,
          title: matched.title,
          dueDate: matched.dueDate,
          dueTime: matched.dueTime,
          childCount,
        },
      };
    }

    case 'delete_habit': {
      const rawId = typeof args.habitId === 'string' ? args.habitId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim() : '';
      const matched =
        snapshot.habits.find((h) => rawId && h.id === rawId) ??
        snapshot.habits.find((h) => rawTitle && h.title.toLowerCase() === rawTitle.toLowerCase()) ??
        snapshot.habits.find((h) => rawTitle && h.title.toLowerCase().includes(rawTitle.toLowerCase()));
      if (!matched) return null;

      return {
        id: makeActionId('act_del_habit'),
        kind: 'delete_habit',
        status: 'pending',
        payload: {
          habitId: matched.id,
          title: matched.title,
        },
      };
    }

    case 'delete_note': {
      const rawId = typeof args.noteId === 'string' ? args.noteId.trim() : '';
      const rawKeyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const matched =
        snapshot.notes.find((n) => rawId && n.id === rawId) ??
        (rawKeyword
          ? snapshot.notes.find((n) => n.text.toLowerCase().includes(rawKeyword))
          : undefined);
      if (!matched) return null;

      return {
        id: makeActionId('act_del_note'),
        kind: 'delete_note',
        status: 'pending',
        payload: {
          noteId: matched.id,
          preview: matched.text.slice(0, 120),
        },
      };
    }

    case 'delete_calendar_event': {
      const rawId = typeof args.eventId === 'string' ? args.eventId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim().toLowerCase() : '';
      const rawDate = normalizeDateString(args.startDate, '');
      const candidates = rawDate
        ? snapshot.calendarEvents.filter((ev) => ev.startDate === rawDate)
        : snapshot.calendarEvents;
      const pool = candidates.length > 0 ? candidates : snapshot.calendarEvents;

      const matched =
        snapshot.calendarEvents.find((ev) => rawId && ev.id === rawId) ??
        pool.find((ev) => rawTitle && ev.title.toLowerCase() === rawTitle) ??
        pool.find((ev) => rawTitle && ev.title.toLowerCase().includes(rawTitle));
      if (!matched) return null;

      return {
        id: makeActionId('act_del_cal'),
        kind: 'delete_calendar_event',
        status: 'pending',
        payload: {
          eventId: matched.id,
          title: matched.title,
          startDate: matched.startDate,
          endDate: matched.endDate,
          allDay: matched.allDay,
          startTime: matched.startTime,
          endTime: matched.endTime,
        },
      };
    }

    case 'add_countdown': {
      const title = typeof args.title === 'string' ? stripEmojiFromText(args.title) : '';
      if (!title) return null;
      const mode: 'date' | 'timer' = args.mode === 'timer' ? 'timer' : 'date';
      const defaultTarget = formatDateOffset(now, 30);
      const targetDate = normalizeDateString(args.targetDate, defaultTarget);
      const durationSec =
        typeof args.durationSec === 'number' && Number.isFinite(args.durationSec)
          ? Math.max(60, Math.min(86400, Math.round(args.durationSec)))
          : 1500;
      const accentColor = normalizeHexColor(args.accentColor, '#007aff');

      return {
        id: makeActionId('act_cd_add'),
        kind: 'add_countdown',
        status: 'pending',
        payload: {
          mode,
          title,
          targetDate,
          durationSec,
          accentColor,
        },
      };
    }

    case 'update_countdown': {
      const countdowns = snapshot.countdownWidgets ?? [];
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const rawMatchTitle =
        typeof args.matchTitle === 'string'
          ? args.matchTitle.trim()
          : typeof args.title === 'string'
          ? args.title.trim()
          : '';
      const matched = resolveCountdownRef(countdowns, rawRefId, rawMatchTitle);
      if (!matched) return null;

      const nextTitle =
        typeof args.title === 'string' && stripEmojiFromText(args.title)
          ? stripEmojiFromText(args.title)
          : matched.data.title || (matched.data.mode === 'date' ? '目标倒计时' : '专注倒计时');
      const nextTargetDate = normalizeDateString(
        args.targetDate,
        matched.data.targetDate || formatDateOffset(now, 30)
      );
      const nextDurationSec =
        typeof args.durationSec === 'number' && Number.isFinite(args.durationSec)
          ? Math.max(60, Math.min(86400, Math.round(args.durationSec)))
          : Math.max(60, matched.data.durationSec ?? 1500);
      const nextAccentColor = normalizeHexColor(
        args.accentColor,
        matched.data.accentColor || '#007aff'
      );

      return {
        id: makeActionId('act_cd_upd'),
        kind: 'update_countdown',
        status: 'pending',
        payload: {
          refId: matched.refId,
          screenId: matched.screenId,
          itemId: matched.itemId,
          stackIndex: matched.stackIndex,
          mode: matched.data.mode,
          title: nextTitle,
          targetDate: nextTargetDate,
          durationSec: nextDurationSec,
          accentColor: nextAccentColor,
        },
      };
    }

    case 'delete_countdown': {
      const countdowns = snapshot.countdownWidgets ?? [];
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim() : '';
      const matched = resolveCountdownRef(countdowns, rawRefId, rawTitle);
      if (!matched) return null;

      return {
        id: makeActionId('act_cd_del'),
        kind: 'delete_countdown',
        status: 'pending',
        payload: {
          refId: matched.refId,
          screenId: matched.screenId,
          itemId: matched.itemId,
          stackIndex: matched.stackIndex,
          mode: matched.data.mode,
          title: matched.data.title || (matched.data.mode === 'date' ? '目标倒计时' : '专注倒计时'),
          targetDate: matched.data.targetDate,
          durationSec: matched.data.durationSec,
        },
      };
    }

    default:
      return null;
  }
}

export type AiActionStoreDeps = Pick<
  AppStore,
  | 'todos'
  | 'todosHistory'
  | 'notes'
  | 'habits'
  | 'calendarEvents'
  | 'addCalendarEvent'
  | 'removeCalendarEvent'
  | 'restoreCalendarEvents'
  | 'addTodo'
  | 'updateTodo'
  | 'completeTodo'
  | 'uncompleteTodo'
  | 'removeTodo'
  | 'removeTodoHistory'
  | 'restoreTodos'
  | 'restoreTodoHistoryItem'
  | 'addNote'
  | 'removeNote'
  | 'restoreNotes'
  | 'addHabit'
  | 'removeHabit'
  | 'restoreHabits'
  | 'toggleHabitCheckIn'
> &
  Partial<
    Pick<
      AppStore,
      | 'screens'
      | 'addItemToActiveScreen'
      | 'updateScreenItem'
      | 'removeScreenItem'
      | 'commitGridLayout'
    >
  >;

export function executeProposedAction(
  action: AiProposedAction,
  store: AiActionStoreDeps,
  getLatestStore?: () => AiActionStoreDeps
): { ok: boolean; error?: string; undoData?: AiActionUndoData } {
  switch (action.kind) {
    case 'add_calendar_event': {
      const p = action.payload;
      if (!p.title.trim() || !DATE_RE.test(p.startDate)) {
        return { ok: false, error: '日程标题或开始日期无效' };
      }
      const id = store.addCalendarEvent({
        calendarId: p.calendarId,
        title: p.title.trim(),
        startDate: p.startDate,
        endDate: p.endDate >= p.startDate ? p.endDate : p.startDate,
        allDay: p.allDay,
        startTime: p.allDay ? undefined : p.startTime || '09:00',
        endTime: p.allDay ? undefined : p.endTime || '10:00',
        repeat: p.repeat,
        notes: p.notes,
      });
      return id
        ? { ok: true, undoData: { type: 'remove_created_calendar_event', id } }
        : { ok: false, error: '日程创建失败' };
    }

    case 'add_todo': {
      const p = action.payload;
      if (!p.title.trim()) {
        return { ok: false, error: '待办标题不能为空' };
      }
      const id = store.addTodo(p.title.trim(), p.text, {
        listId: p.listId,
        dueDate: p.dueDate || undefined,
        dueTime: p.dueDate && p.dueTime ? p.dueTime : undefined,
        priority: p.priority,
        flagged: p.flagged,
        repeat: p.repeat,
      });
      return id
        ? { ok: true, undoData: { type: 'remove_created_todo', id } }
        : { ok: false, error: '待办创建失败' };
    }

    case 'complete_todo': {
      const target = store.todos.find((t) => t.id === action.payload.todoId);
      if (!target) {
        return { ok: false, error: '该待办已完成或不存在' };
      }
      const childTodos = !target.parentId
        ? store.todos.filter((t) => t.parentId === target.id).map((c) => ({ ...c }))
        : [];
      const isRepeat = Boolean(target.repeat && target.repeat !== 'none' && target.dueDate);
      const prevHistoryIds = new Set(store.todosHistory.map((h) => h.id));
      const originalTodo = { ...target };
      store.completeTodo(action.payload.todoId);
      const latestHistory = (getLatestStore ? getLatestStore() : store).todosHistory ?? [];
      const createdHistoryIds = latestHistory
        .filter((h) => !prevHistoryIds.has(h.id))
        .map((h) => h.id);
      return {
        ok: true,
        undoData: {
          type: 'revert_complete_todo',
          originalTodo,
          childTodos,
          isRepeat,
          historyIds: createdHistoryIds,
        },
      };
    }

    case 'uncomplete_todo': {
      const target = store.todosHistory.find((t) => t.id === action.payload.todoId);
      if (!target) {
        return { ok: false, error: '该已完成待办不存在' };
      }
      const historyItem = { ...target };
      store.uncompleteTodo(target.id);
      return {
        ok: true,
        undoData: { type: 'revert_uncomplete_todo', historyItem },
      };
    }

    case 'add_note': {
      if (!action.payload.text.trim()) {
        return { ok: false, error: '便签内容不能为空' };
      }
      const id = store.addNote(action.payload.text.trim());
      return id
        ? { ok: true, undoData: { type: 'remove_created_note', id } }
        : { ok: false, error: '便签创建失败' };
    }

    case 'add_habit': {
      const p = action.payload;
      if (!p.title.trim()) {
        return { ok: false, error: '习惯名称不能为空' };
      }
      const id = store.addHabit({
        title: p.title.trim(),
        description: p.description.trim(),
        icon: p.icon || './static/images/habit-icons/1.png',
        color: p.color || '#007aff',
        timeframe: p.timeframe,
        dayPeriod: p.dayPeriod,
        weekDays: p.weekDays,
        monthDays: p.monthDays,
        reminders: [],
        completedDates: [],
      });
      return {
        ok: true,
        undoData: id ? { type: 'remove_created_habit', id } : undefined,
      };
    }

    case 'checkin_habit': {
      const target = store.habits.find((h) => h.id === action.payload.habitId);
      if (!target) {
        return { ok: false, error: '目标习惯不存在' };
      }
      const alreadyDone = (target.completedDates ?? []).includes(action.payload.dateKey);
      if (!alreadyDone) {
        store.toggleHabitCheckIn(target.id, action.payload.dateKey);
      }
      return {
        ok: true,
        undoData: {
          type: 'toggle_habit_checkin',
          habitId: target.id,
          dateKey: action.payload.dateKey,
          changed: !alreadyDone,
        },
      };
    }

    case 'uncheckin_habit': {
      const target = store.habits.find((h) => h.id === action.payload.habitId);
      if (!target) {
        return { ok: false, error: '目标习惯不存在' };
      }
      const alreadyDone = (target.completedDates ?? []).includes(action.payload.dateKey);
      if (alreadyDone) {
        store.toggleHabitCheckIn(target.id, action.payload.dateKey);
      }
      return {
        ok: true,
        undoData: {
          type: 'toggle_habit_checkin',
          habitId: target.id,
          dateKey: action.payload.dateKey,
          changed: alreadyDone,
        },
      };
    }

    case 'delete_todo': {
      const target = store.todos.find((t) => t.id === action.payload.todoId);
      if (!target) {
        return { ok: false, error: '目标待办不存在' };
      }
      const snapshotItems = store.todos
        .filter((t) => t.id === target.id || t.parentId === target.id)
        .map((t) => ({ ...t }));
      store.removeTodo(target.id);
      return {
        ok: true,
        undoData: { type: 'restore_todos', items: snapshotItems },
      };
    }

    case 'delete_habit': {
      const target = store.habits.find((h) => h.id === action.payload.habitId);
      if (!target) {
        return { ok: false, error: '目标习惯不存在' };
      }
      const snapshotHabit = {
        ...target,
        completedDates: [...(target.completedDates ?? [])],
        weekDays: [...(target.weekDays ?? [])],
        monthDays: [...(target.monthDays ?? [])],
        reminders: [...(target.reminders ?? [])],
      };
      store.removeHabit(target.id);
      return {
        ok: true,
        undoData: { type: 'restore_habits', items: [snapshotHabit] },
      };
    }

    case 'delete_note': {
      const target = store.notes.find((n) => n.id === action.payload.noteId);
      if (!target) {
        return { ok: false, error: '目标便签不存在' };
      }
      store.removeNote(target.id);
      return {
        ok: true,
        undoData: { type: 'restore_notes', items: [{ ...target }] },
      };
    }

    case 'delete_calendar_event': {
      const target = store.calendarEvents.find((ev) => ev.id === action.payload.eventId);
      if (!target) {
        return { ok: false, error: '目标日程不存在' };
      }
      store.removeCalendarEvent(target.id);
      return {
        ok: true,
        undoData: { type: 'restore_calendar_events', items: [{ ...target }] },
      };
    }

    case 'add_countdown': {
      const p = action.payload;
      if (!p.title.trim()) {
        return { ok: false, error: '倒数日标题不能为空' };
      }
      if (!store.addItemToActiveScreen) {
        return { ok: false, error: '当前环境不支持添加桌面小组件' };
      }
      const prevIds = new Set<string>();
      for (const sc of store.screens ?? []) {
        for (const it of sc.layout) {
          prevIds.add(`${sc.id}:${it.id}`);
        }
      }
      const data: CountdownWidgetData =
        p.mode === 'timer'
          ? {
              type: 'countdown',
              mode: 'timer',
              title: p.title.trim(),
              accentColor: normalizeHexColor(p.accentColor, '#007aff'),
              durationSec: Math.max(60, p.durationSec || 1500),
              remainingSec: Math.max(60, p.durationSec || 1500),
              endTime: null,
              status: 'idle',
            }
          : {
              type: 'countdown',
              mode: 'date',
              title: p.title.trim(),
              accentColor: normalizeHexColor(p.accentColor, '#007aff'),
              targetDate: DATE_RE.test(p.targetDate) ? p.targetDate : getLocalDateKey(),
            };
      const added = store.addItemToActiveScreen(data, 1, 1);
      if (!added) {
        return { ok: false, error: '倒数日小组件添加失败' };
      }
      let createdUndo: AiActionUndoData | undefined;
      const latestScreens = (getLatestStore ? getLatestStore() : store).screens ?? [];
      for (const sc of latestScreens) {
        for (const it of sc.layout) {
          if (it.data.type === 'countdown' && !prevIds.has(`${sc.id}:${it.id}`)) {
            createdUndo = { type: 'remove_created_countdown', screenId: sc.id, itemId: it.id };
            break;
          }
        }
        if (createdUndo) break;
      }
      return { ok: true, undoData: createdUndo };
    }

    case 'update_countdown': {
      const p = action.payload;
      const screens = store.screens ?? [];
      const screen = screens.find((sc) => sc.id === p.screenId);
      const item = screen?.layout.find((it) => it.id === p.itemId);
      if (!screen || !item) {
        return { ok: false, error: '目标倒数日小组件不存在' };
      }
      if (typeof p.stackIndex === 'number') {
        if (item.data.type !== 'stack' || !store.commitGridLayout) {
          return { ok: false, error: '无法更新堆叠中的倒数日小组件' };
        }
        const prevChild = item.data.items[p.stackIndex];
        if (!prevChild || prevChild.type !== 'countdown') {
          return { ok: false, error: '目标倒数日小组件不存在' };
        }
        const nextChild: CountdownWidgetData =
          prevChild.mode === 'date'
            ? {
                ...prevChild,
                title: p.title.trim() || prevChild.title,
                targetDate: DATE_RE.test(p.targetDate) ? p.targetDate : prevChild.targetDate,
                accentColor: normalizeHexColor(p.accentColor, prevChild.accentColor),
              }
            : {
                ...prevChild,
                title: p.title.trim() || prevChild.title,
                durationSec: Math.max(60, p.durationSec || prevChild.durationSec || 1500),
                remainingSec:
                  prevChild.status === 'running'
                    ? prevChild.remainingSec
                    : Math.max(60, p.durationSec || prevChild.durationSec || 1500),
                accentColor: normalizeHexColor(p.accentColor, prevChild.accentColor),
              };
        const nextItems = item.data.items.map((child, idx) =>
          idx === p.stackIndex ? nextChild : child
        );
        const nextLayout = screen.layout.map((it) =>
          it.id === p.itemId && it.data.type === 'stack'
            ? { ...it, data: { ...it.data, items: nextItems } }
            : it
        );
        store.commitGridLayout(screen.id, nextLayout);
        return {
          ok: true,
          undoData: {
            type: 'restore_updated_countdown',
            screenId: screen.id,
            itemId: item.id,
            stackIndex: p.stackIndex,
            previousData: { ...prevChild },
          },
        };
      }

      if (item.data.type !== 'countdown' || !store.updateScreenItem) {
        return { ok: false, error: '目标倒数日小组件不存在' };
      }
      const prevData = { ...item.data };
      const patch: Partial<CountdownWidgetData> =
        prevData.mode === 'date'
          ? {
              title: p.title.trim() || prevData.title,
              targetDate: DATE_RE.test(p.targetDate) ? p.targetDate : prevData.targetDate,
              accentColor: normalizeHexColor(p.accentColor, prevData.accentColor),
            }
          : {
              title: p.title.trim() || prevData.title,
              durationSec: Math.max(60, p.durationSec || prevData.durationSec || 1500),
              remainingSec:
                prevData.status === 'running'
                  ? prevData.remainingSec
                  : Math.max(60, p.durationSec || prevData.durationSec || 1500),
              accentColor: normalizeHexColor(p.accentColor, prevData.accentColor),
            };
      store.updateScreenItem(screen.id, item.id, patch);
      return {
        ok: true,
        undoData: {
          type: 'restore_updated_countdown',
          screenId: screen.id,
          itemId: item.id,
          previousData: prevData,
        },
      };
    }

    case 'delete_countdown': {
      const p = action.payload;
      const screens = store.screens ?? [];
      const screen = screens.find((sc) => sc.id === p.screenId);
      const item = screen?.layout.find((it) => it.id === p.itemId);
      if (!screen || !item) {
        return { ok: false, error: '目标倒数日小组件不存在' };
      }
      if (typeof p.stackIndex === 'number') {
        if (item.data.type !== 'stack' || !store.commitGridLayout) {
          return { ok: false, error: '无法删除堆叠中的倒数日小组件' };
        }
        const prevChild = item.data.items[p.stackIndex];
        if (!prevChild || prevChild.type !== 'countdown') {
          return { ok: false, error: '目标倒数日小组件不存在' };
        }
        const previousStackItems = item.data.items.map((c) => ({ ...c }));
        const remaining = item.data.items.filter((_, idx) => idx !== p.stackIndex);
        const nextLayout =
          remaining.length === 0
            ? screen.layout.filter((it) => it.id !== item.id)
            : remaining.length === 1
            ? screen.layout.map((it) =>
                it.id === item.id ? { ...it, data: remaining[0] } : it
              )
            : screen.layout.map((it) =>
                it.id === item.id && it.data.type === 'stack'
                  ? {
                      ...it,
                      data: {
                        ...it.data,
                        items: remaining,
                        activeIndex: Math.min(it.data.activeIndex ?? 0, remaining.length - 1),
                      },
                    }
                  : it
              );
        store.commitGridLayout(screen.id, nextLayout);
        return {
          ok: true,
          undoData: {
            type: 'restore_deleted_countdown',
            screenId: screen.id,
            previousItem: structuredClone(item),
            stackIndex: p.stackIndex,
            previousStackItems,
          },
        };
      }

      if (item.data.type !== 'countdown' || !store.removeScreenItem) {
        return { ok: false, error: '目标倒数日小组件不存在' };
      }
      const previousItem = structuredClone(item);
      store.removeScreenItem(screen.id, item.id);
      return {
        ok: true,
        undoData: {
          type: 'restore_deleted_countdown',
          screenId: screen.id,
          previousItem,
        },
      };
    }
  }
}

export function revertProposedAction(
  undoData: AiActionUndoData | undefined,
  store: AiActionStoreDeps
): { ok: boolean; error?: string } {
  if (!undoData) {
    return { ok: false, error: '当前操作不支持撤销' };
  }

  switch (undoData.type) {
    case 'remove_created_calendar_event':
      store.removeCalendarEvent(undoData.id);
      return { ok: true };

    case 'remove_created_todo':
      store.removeTodo(undoData.id);
      return { ok: true };

    case 'remove_created_note':
      store.removeNote(undoData.id);
      return { ok: true };

    case 'remove_created_habit':
      store.removeHabit(undoData.id);
      return { ok: true };

    case 'restore_todos':
      store.restoreTodos(undoData.items);
      return { ok: true };

    case 'restore_notes':
      store.restoreNotes(undoData.items);
      return { ok: true };

    case 'restore_habits':
      store.restoreHabits(undoData.items);
      return { ok: true };

    case 'restore_calendar_events':
      store.restoreCalendarEvents(undoData.items);
      return { ok: true };

    case 'revert_complete_todo': {
      for (const hid of undoData.historyIds) {
        store.removeTodoHistory(hid);
      }
      if (undoData.isRepeat) {
        store.updateTodo(undoData.originalTodo.id, {
          dueDate: undoData.originalTodo.dueDate,
          repeatAnchorDay: undoData.originalTodo.repeatAnchorDay,
        });
      } else {
        store.restoreTodos([undoData.originalTodo, ...undoData.childTodos]);
      }
      return { ok: true };
    }

    case 'revert_uncomplete_todo':
      store.restoreTodoHistoryItem(undoData.historyItem);
      return { ok: true };

    case 'toggle_habit_checkin':
      if (undoData.changed) {
        store.toggleHabitCheckIn(undoData.habitId, undoData.dateKey);
      }
      return { ok: true };

    case 'remove_created_countdown':
      if (!store.removeScreenItem) {
        return { ok: false, error: '当前环境不支持撤销小组件' };
      }
      store.removeScreenItem(undoData.screenId, undoData.itemId);
      return { ok: true };

    case 'restore_updated_countdown': {
      const screen = (store.screens ?? []).find((sc) => sc.id === undoData.screenId);
      if (!screen) return { ok: false, error: '目标桌面不存在' };
      if (typeof undoData.stackIndex === 'number') {
        if (!store.commitGridLayout) return { ok: false, error: '当前环境不支持撤销堆叠小组件' };
        const nextLayout = screen.layout.map((it) => {
          if (it.id !== undoData.itemId || it.data.type !== 'stack') return it;
          const nextItems = it.data.items.map((child, idx) =>
            idx === undoData.stackIndex ? undoData.previousData : child
          );
          return { ...it, data: { ...it.data, items: nextItems } };
        });
        store.commitGridLayout(screen.id, nextLayout);
        return { ok: true };
      }
      if (!store.updateScreenItem) return { ok: false, error: '当前环境不支持撤销小组件' };
      store.updateScreenItem(undoData.screenId, undoData.itemId, undoData.previousData);
      return { ok: true };
    }

    case 'restore_deleted_countdown': {
      const screen = (store.screens ?? []).find((sc) => sc.id === undoData.screenId);
      if (!screen || !store.commitGridLayout) {
        return { ok: false, error: '目标桌面不存在或不支持撤销' };
      }
      const exists = screen.layout.some((it) => it.id === undoData.previousItem.id);
      const nextLayout = exists
        ? screen.layout.map((it) =>
            it.id === undoData.previousItem.id ? undoData.previousItem : it
          )
        : [...screen.layout, undoData.previousItem];
      store.commitGridLayout(screen.id, nextLayout);
      return { ok: true };
    }
  }
}

export interface AssistantTurnResult {
  ok: boolean;
  text: string;
  actions: AiProposedAction[];
  usedFallbackMode: boolean;
  usage?: AiTokenUsage;
  error?: AiErrorCode;
  detail?: string;
}

function accumulateUsage(
  total: AiTokenUsage | undefined,
  next: AiTokenUsage | undefined
): AiTokenUsage | undefined {
  if (!next) return total;
  if (!total) return { ...next };
  return {
    promptTokens: total.promptTokens + next.promptTokens,
    completionTokens: total.completionTokens + next.completionTokens,
    cachedTokens: total.cachedTokens + next.cachedTokens,
  };
}

/**
 * 执行一次完整的 AI 助手交互轮次：
 * 1. 将静态系统规则与动态工作区快照分离，并按固定批次裁剪历史窗口，保持前缀稳定以命中服务端缓存。
 * 2. 优先采用原生 tools 流式调用；若服务端不支持 tools 则自动降级为结构化 JSON 协议重试。
 * 3. 若模型返回只读查询工具，则本地执行并自动回传给模型继续流式总结（最多 2 轮查询）。
 * 4. 若模型返回写入/状态变更意图，则解析为待确认动作卡片返回给界面。
 */
export async function runAiAssistantTurn(params: {
  ai?: Partial<AiSettings>;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  currentImages?: AiImageAttachment[];
  currentTextAttachmentsBlock?: string;
  snapshot: AiWorkspaceSnapshot;
  signal?: AbortSignal;
  onStreamText?: (fullText: string) => void;
  onStatusHint?: (hint: string) => void;
  onWeatherUpdated?: (event: AiWeatherUpdateEvent) => void;
  onRssUpdated?: (event: AiRssUpdateEvent) => void;
}): Promise<AssistantTurnResult> {
  const now = new Date();
  let useFallback = false;
  let workingSnapshot: AiWorkspaceSnapshot = params.snapshot;
  const stableHistory = selectStableHistoryWindow(params.history);
  const assistantHistory = stableHistory
    .filter((m) => m.role === 'assistant')
    .map((m) => m.content);
  const latestUserEntry = [...stableHistory].reverse().find((m) => m.role === 'user');
  const hasAttachments =
    (Array.isArray(params.currentImages) && params.currentImages.length > 0) ||
    Boolean(params.currentTextAttachmentsBlock?.trim());
  const contextSnapshot = buildAssistantContextSnapshot(workingSnapshot, now, {
    assistantHistory,
    userQuery: latestUserEntry?.content,
    hasAttachments,
    cooldownTurns: 3,
    maxSessionMentions: 2,
  });

  const applyRssUpdate = (event: AiRssUpdateEvent) => {
    params.onRssUpdated?.(event);
    if (workingSnapshot.rssWidgets) {
      workingSnapshot = {
        ...workingSnapshot,
        rssWidgets: workingSnapshot.rssWidgets.map((r) =>
          r.refId === event.ref.refId
            ? { ...r, data: { ...r.data, cachedItems: event.items, updatedAt: event.updatedAt } }
            : r
        ),
      };
    }
  };

  const applyWeatherUpdate = (event: AiWeatherUpdateEvent) => {
    params.onWeatherUpdated?.(event);
    if (event.kind === 'widget' && workingSnapshot.weatherWidgets) {
      workingSnapshot = {
        ...workingSnapshot,
        weatherWidgets: workingSnapshot.weatherWidgets.map((w) =>
          w === event.widget ? { ...w, cached: event.snapshot } : w
        ),
      };
    } else if (event.kind === 'saved_city' && workingSnapshot.weatherCities) {
      workingSnapshot = {
        ...workingSnapshot,
        weatherCities: workingSnapshot.weatherCities.map((c) =>
          c.locationId === event.locationId
            ? { ...c, cached: event.snapshot, coord: event.snapshot.coord ?? c.coord }
            : c
        ),
      };
    }
  };

  const buildMessages = (fallbackMode: boolean): AiChatMessage[] => {
    const historyMessages = stableHistory.map<AiChatMessage>((m) => ({
      role: m.role,
      content: m.content,
    }));

    const lastIdx = historyMessages.length - 1;
    const attachmentText = params.currentTextAttachmentsBlock?.trim() ?? '';
    const hasCurrentImages = Array.isArray(params.currentImages) && params.currentImages.length > 0;
    if (lastIdx >= 0 && historyMessages[lastIdx].role === 'user') {
      const latestText = historyMessages[lastIdx].content ?? '';
      const combined = [contextSnapshot, attachmentText, latestText].filter(Boolean).join('\n\n');
      historyMessages[lastIdx] = {
        role: 'user',
        content: combined,
        ...(hasCurrentImages ? { images: params.currentImages } : {}),
      };
    } else {
      const combined = [contextSnapshot, attachmentText].filter(Boolean).join('\n\n');
      historyMessages.push({
        role: 'user',
        content: combined,
        ...(hasCurrentImages ? { images: params.currentImages } : {}),
      });
    }

    return [
      {
        role: 'system',
        content: buildAssistantStaticSystemPrompt({ jsonFallbackMode: fallbackMode }),
      },
      ...historyMessages,
    ];
  };

  let messages = buildMessages(false);
  let collectedActions: AiProposedAction[] = [];
  let finalText = '';
  let totalUsage: AiTokenUsage | undefined;

  for (let round = 0; round < 3; round += 1) {
    const res = await streamChatCompletion({
      ai: params.ai,
      messages,
      tools: useFallback ? undefined : AI_ASSISTANT_TOOLS,
      signal: params.signal,
      onDelta: (_delta, full) => {
        params.onStreamText?.(full);
      },
    });
    totalUsage = accumulateUsage(totalUsage, res.usage);

    if (!res.ok) {
      if (!useFallback && round === 0 && isLikelyToolUnsupportedError(res)) {
        useFallback = true;
        messages = buildMessages(true);
        params.onStreamText?.('');
        continue;
      }
      return {
        ok: false,
        text: finalText,
        actions: collectedActions,
        usedFallbackMode: useFallback,
        usage: totalUsage,
        error: res.error,
        detail: res.detail,
      };
    }

    if (useFallback) {
      const extracted = extractFallbackActionsFromText(res.text);
      finalText = extracted.cleanText;
      for (const tc of extracted.toolCalls) {
        const parsed = parseToolCallToProposedAction(tc, params.snapshot, now);
        if (parsed) collectedActions.push(parsed);
      }
      params.onStreamText?.(finalText);
      break;
    }

    const readOnlyCalls = res.toolCalls.filter((tc) => READ_ONLY_TOOL_NAMES.has(tc.function.name));
    const mutatingCalls = res.toolCalls.filter((tc) => MUTATING_TOOL_NAMES.has(tc.function.name));

    for (const tc of mutatingCalls) {
      const parsed = parseToolCallToProposedAction(tc, params.snapshot, now);
      if (parsed) collectedActions.push(parsed);
    }

    if (readOnlyCalls.length > 0 && round < 2) {
      const hasWeatherOnly = readOnlyCalls.every((tc) => tc.function.name === 'query_weather');
      params.onStatusHint?.(
        hasWeatherOnly
          ? params.snapshot.lang === 'en'
            ? 'Checking weather…'
            : '正在查询天气…'
          : params.snapshot.lang === 'en'
          ? 'Checking your records…'
          : '正在查询你的记录…'
      );
      messages.push({
        role: 'assistant',
        content: res.text || null,
        tool_calls: readOnlyCalls,
        ...(res.reasoningContent !== undefined ? { reasoning_content: res.reasoningContent } : {}),
      });
      for (const rc of readOnlyCalls) {
        const toolResult = await executeReadOnlyToolAsync(
          rc,
          workingSnapshot,
          now,
          applyWeatherUpdate,
          applyRssUpdate
        );
        messages.push({
          role: 'tool',
          tool_call_id: rc.id,
          name: rc.function.name,
          content: toolResult,
        });
      }
      params.onStreamText?.('');
      continue;
    }

    finalText = res.text;
    break;
  }

  if (!finalText && collectedActions.length > 0) {
    finalText =
      params.snapshot.lang === 'en'
        ? '📋 I have prepared the following action(s). Please review and confirm:'
        : '📋 已为你整理好以下操作，确认后即可写入：';
    params.onStreamText?.(finalText);
  }

  return {
    ok: true,
    text: finalText,
    actions: collectedActions,
    usedFallbackMode: useFallback,
    usage: totalUsage,
  };
}
