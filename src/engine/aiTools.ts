import type {
  AiSettings,
  CalendarEvent,
  CalendarGroup,
  CalendarRepeat,
  HabitItem,
  HabitTimeframe,
  NoteItem,
  TodoItem,
  TodoList,
  TodoPriority,
  TodoRepeat,
} from '../types';
import { DEFAULT_CALENDAR_ID } from './calendar';
import { DEFAULT_TODO_LIST_ID, getLocalDateKey } from './todo';
import { isHabitScheduledToday } from './habits';
import {
  isLikelyToolUnsupportedError,
  streamChatCompletion,
  type AiChatMessage,
  type AiErrorCode,
  type AiToolCall,
  type AiToolDefinition,
} from '../platform/ai';
import type { AppStore } from '../store/slices/types';

export type AiActionStatus = 'pending' | 'confirmed' | 'cancelled' | 'failed';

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

export type AiProposedAction =
  | {
      id: string;
      kind: 'add_calendar_event';
      status: AiActionStatus;
      payload: AddCalendarEventPayload;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'add_todo';
      status: AiActionStatus;
      payload: AddTodoPayload;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'complete_todo';
      status: AiActionStatus;
      payload: CompleteTodoPayload;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'add_note';
      status: AiActionStatus;
      payload: AddNotePayload;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'add_habit';
      status: AiActionStatus;
      payload: AddHabitPayload;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'checkin_habit';
      status: AiActionStatus;
      payload: CheckinHabitPayload;
      errorMessage?: string;
    };

export interface AiWorkspaceSnapshot {
  calendars: CalendarGroup[];
  calendarEvents: CalendarEvent[];
  todoLists: TodoList[];
  todos: TodoItem[];
  notes: NoteItem[];
  habits: HabitItem[];
  lang: 'zh-CN' | 'en';
}

export const READ_ONLY_TOOL_NAMES = new Set([
  'query_schedule',
  'query_todos',
  'query_notes',
  'query_habits',
]);

export const MUTATING_TOOL_NAMES = new Set([
  'add_calendar_event',
  'add_todo',
  'complete_todo',
  'add_note',
  'add_habit',
  'checkin_habit',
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
      name: 'add_calendar_event',
      description: '向用户提议新增一条日历日程（将在界面展示待确认卡片，用户确认后写入）。',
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
      description: '向用户提议新增一条待办事项（将在界面展示待确认卡片，用户确认后写入）。',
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
      description: '向用户提议新增一条便签笔记（将在界面展示待确认卡片，用户确认后写入）。',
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
      description: '向用户提议创建一个新习惯（将在界面展示待确认卡片，用户确认后写入）。',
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
];

export function buildAssistantSystemPrompt(
  snapshot: AiWorkspaceSnapshot,
  options?: { now?: Date; jsonFallbackMode?: boolean }
): string {
  const now = options?.now ?? new Date();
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
            return `[${h.id}] ${h.title} (${doneToday ? '今日已打卡' : '今日未打卡'})`;
          })
          .join('\n')
      : '（暂无习惯）';

  const baseLines = [
    '你是 TabOS 新标签页的智能个人助理，负责帮用户记录日程、管理待办、随手记便签与追踪习惯。',
    `当前本地时间：${todayKey} ${getWeekdayZh(now)} ${nowTime}`,
    `近8天日期对照：${dateGuide.join('，')}`,
    `可用日历分组：${calSummary}`,
    `可用待办清单：${listSummary}`,
    '当前未完成待办（最多显示15条）：',
    activeTodosSummary,
    '当前习惯列表：',
    habitsSummary,
    '',
    '行为准则：',
    '1. 默认使用简洁、自然的简体中文回答（除非用户用英文提问）。',
    '2. 区分使用场景：有明确日期时间段的活动/会议/预约优先用 add_calendar_event；具体任务/提醒事项优先用 add_todo；备忘文字/想法/摘录优先用 add_note；长期重复打卡目标用 add_habit。如果用户一句话包含多个意图，可同时发起多个工具调用。',
    '3. 不支持删除任何数据；如果用户要求删除，请礼貌说明当前仅支持新增、查询与完成/打卡，请前往对应小组件手动删除。',
    '4. 写入与状态变更操作不会直接静默落盘，系统会在界面渲染待确认卡片给用户核对，因此你的文字回复请简短提示「已为你整理好下方操作卡片，确认后即可写入」或类似自然表达，不要假装已经写入完成。',
    '5. 查询日程/待办/便签/习惯时，请先调用对应的只读查询工具获取最新数据后再准确回复。',
  ];

  if (options?.jsonFallbackMode) {
    baseLines.push(
      '',
      '【重要格式约定】当前模型接口不支持原生 tools 调用。若你需要执行任何记录或状态变更操作，请在回复末尾附加一个 ```tabos-actions 代码块，内容为 JSON 数组，每项格式为 {"name":"工具名","arguments":{...}}。可用工具名：add_calendar_event, add_todo, complete_todo, add_note, add_habit, checkin_habit。不需要操作时请直接正常对话，不要输出该代码块。'
    );
  }

  return baseLines.join('\n');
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
      const endDate = normalizeDateString(args.endDate, formatDateOffset(now, 7));
      const calMap = new Map(snapshot.calendars.map((c) => [c.id, c.name]));

      const events = snapshot.calendarEvents
        .filter((ev) => ev.endDate >= startDate && ev.startDate <= endDate)
        .sort((a, b) => a.startDate.localeCompare(b.startDate))
        .slice(0, 30)
        .map((ev) => ({
          id: ev.id,
          title: ev.title,
          calendar: calMap.get(ev.calendarId) ?? ev.calendarId,
          startDate: ev.startDate,
          endDate: ev.endDate,
          allDay: ev.allDay,
          startTime: ev.startTime ?? null,
          endTime: ev.endTime ?? null,
          repeat: ev.repeat ?? 'none',
          notes: ev.notes ?? '',
        }));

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
      const listMap = new Map(snapshot.todoLists.map((l) => [l.id, l.name]));

      const items = snapshot.todos
        .filter((t) => {
          if (listId && t.listId !== listId) return false;
          if (keyword) {
            const hay = `${t.title} ${t.text ?? ''}`.toLowerCase();
            if (!hay.includes(keyword)) return false;
          }
          return true;
        })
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

      return JSON.stringify({ count: items.length, todos: items });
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
      const title = typeof args.title === 'string' ? args.title.trim() : '';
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
          notes: typeof args.notes === 'string' ? args.notes.trim() : '',
        },
      };
    }

    case 'add_todo': {
      const title = typeof args.title === 'string' ? args.title.trim() : '';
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
          text: typeof args.text === 'string' ? args.text.trim() : '',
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
      const text = typeof args.text === 'string' ? args.text.trim() : '';
      if (!text) return null;
      return {
        id: makeActionId('act_note'),
        kind: 'add_note',
        status: 'pending',
        payload: { text },
      };
    }

    case 'add_habit': {
      const title = typeof args.title === 'string' ? args.title.trim() : '';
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

      return {
        id: makeActionId('act_habit'),
        kind: 'add_habit',
        status: 'pending',
        payload: {
          title,
          description: typeof args.description === 'string' ? args.description.trim() : '',
          timeframe,
          dayPeriod,
          weekDays: weekDays.length > 0 ? weekDays : [0, 1, 2, 3, 4, 5, 6],
          monthDays: monthDays.length > 0 ? monthDays : [1],
          color: '#007aff',
          icon: './static/images/habit-icons/1.png',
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

    default:
      return null;
  }
}

export function executeProposedAction(
  action: AiProposedAction,
  store: Pick<
    AppStore,
    | 'todos'
    | 'habits'
    | 'addCalendarEvent'
    | 'addTodo'
    | 'completeTodo'
    | 'addNote'
    | 'addHabit'
    | 'toggleHabitCheckIn'
  >
): { ok: boolean; error?: string } {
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
      return id ? { ok: true } : { ok: false, error: '日程创建失败' };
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
      return id ? { ok: true } : { ok: false, error: '待办创建失败' };
    }

    case 'complete_todo': {
      const exists = store.todos.some((t) => t.id === action.payload.todoId);
      if (!exists) {
        return { ok: false, error: '该待办已完成或不存在' };
      }
      store.completeTodo(action.payload.todoId);
      return { ok: true };
    }

    case 'add_note': {
      if (!action.payload.text.trim()) {
        return { ok: false, error: '便签内容不能为空' };
      }
      const id = store.addNote(action.payload.text.trim());
      return id ? { ok: true } : { ok: false, error: '便签创建失败' };
    }

    case 'add_habit': {
      const p = action.payload;
      if (!p.title.trim()) {
        return { ok: false, error: '习惯名称不能为空' };
      }
      store.addHabit({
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
      return { ok: true };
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
      return { ok: true };
    }
  }
}

export interface AssistantTurnResult {
  ok: boolean;
  text: string;
  actions: AiProposedAction[];
  usedFallbackMode: boolean;
  error?: AiErrorCode;
  detail?: string;
}

/**
 * 执行一次完整的 AI 助手交互轮次：
 * 1. 优先采用原生 tools 流式调用；若服务端不支持 tools 则自动降级为结构化 JSON 协议重试。
 * 2. 若模型返回只读查询工具，则本地执行并自动回传给模型继续流式总结（最多 2 轮查询）。
 * 3. 若模型返回写入/状态变更意图，则解析为待确认动作卡片返回给界面。
 */
export async function runAiAssistantTurn(params: {
  ai?: Partial<AiSettings>;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  snapshot: AiWorkspaceSnapshot;
  signal?: AbortSignal;
  onStreamText?: (fullText: string) => void;
  onStatusHint?: (hint: string) => void;
}): Promise<AssistantTurnResult> {
  const now = new Date();
  let useFallback = false;

  const buildMessages = (fallbackMode: boolean): AiChatMessage[] => [
    {
      role: 'system',
      content: buildAssistantSystemPrompt(params.snapshot, { now, jsonFallbackMode: fallbackMode }),
    },
    ...params.history.slice(-14).map<AiChatMessage>((m) => ({
      role: m.role,
      content: m.content,
    })),
  ];

  let messages = buildMessages(false);
  let collectedActions: AiProposedAction[] = [];
  let finalText = '';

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
      params.onStatusHint?.(params.snapshot.lang === 'en' ? 'Checking your records…' : '正在查询你的记录…');
      messages.push({
        role: 'assistant',
        content: res.text || null,
        tool_calls: readOnlyCalls,
      });
      for (const rc of readOnlyCalls) {
        const toolResult = executeReadOnlyTool(rc, params.snapshot, now);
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
        ? 'I have prepared the following action(s). Please review and confirm:'
        : '已为你整理好以下操作，确认后即可写入：';
    params.onStreamText?.(finalText);
  }

  return {
    ok: true,
    text: finalText,
    actions: collectedActions,
    usedFallbackMode: useFallback,
  };
}
