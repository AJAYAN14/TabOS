import type {
  CalendarGroup,
  CalendarRepeat,
  HabitTimeframe,
  TodoList,
  TodoPriority,
  TodoRepeat,
} from '../../types';
import { DEFAULT_CALENDAR_ID } from '../calendar';
import { DEFAULT_TODO_LIST_ID, getLocalDateKey } from '../todo';
import { inferHabitAppearance } from '../habits';
import type { AiToolCall } from '../../platform/ai';
import type { AiProposedAction, AiWorkspaceSnapshot } from './types';
import { MUTATING_TOOL_NAMES } from './toolSchemas';
import {
  addOneHour,
  formatDateOffset,
  makeActionId,
  normalizeDateString,
  normalizeHexColor,
  normalizeTimeString,
  resolveCountdownRef,
  safeParseArgs,
  stripEmojiFromText,
} from './shared';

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
