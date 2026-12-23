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
import { inferHabitAppearance, isHabitScheduledToday } from './habits';
import {
  isLikelyToolUnsupportedError,
  streamChatCompletion,
  type AiChatMessage,
  type AiErrorCode,
  type AiTokenUsage,
  type AiToolCall,
  type AiToolDefinition,
} from '../platform/ai';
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
  | { type: 'toggle_habit_checkin'; habitId: string; dateKey: string; changed: boolean };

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
    };

export function isDeleteProposedAction(action: AiProposedAction): boolean {
  return (
    action.kind === 'delete_todo' ||
    action.kind === 'delete_habit' ||
    action.kind === 'delete_note' ||
    action.kind === 'delete_calendar_event'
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
  'uncomplete_todo',
  'add_note',
  'add_habit',
  'checkin_habit',
  'uncheckin_habit',
  'delete_todo',
  'delete_habit',
  'delete_note',
  'delete_calendar_event',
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
];

export function buildAssistantStaticSystemPrompt(options?: {
  jsonFallbackMode?: boolean;
}): string {
  const baseLines = [
    '你是 TabOS 新标签页的智能个人助理，负责帮用户记录日程、管理待办、随手记便签与追踪习惯。',
    '',
    '行为准则：',
    '1. 默认使用简洁、自然的简体中文回答（除非用户用英文提问）。',
    '2. 区分使用场景：有明确日期时间段的活动/会议/预约优先用 add_calendar_event；具体任务/提醒事项优先用 add_todo；备忘文字/想法/摘录优先用 add_note；长期重复打卡目标用 add_habit。如果用户一句话包含多个意图，可同时发起多个工具调用。',
    '3. 支持删除待办、习惯、便签、日历日程（delete_todo, delete_habit, delete_note, delete_calendar_event），也支持恢复已完成待办（uncomplete_todo）和取消习惯打卡（uncheckin_habit）。删除或恢复前若不确定精确 ID，请先调用对应的只读查询工具（query_todos/query_habits/query_notes/query_schedule）核对后再发起操作；不支持删除待办清单分组、日历分组或批量清空全部历史。',
    '4. 所有写入、状态变更与删除操作都不会直接静默落盘，系统会在界面渲染待确认卡片给用户核对，且确认后支持撤销。因此你的文字回复请简短提示「已为你整理好下方操作卡片，确认后即可执行」或类似自然表达，不要假装已经完成。',
    '5. 查询日程/待办/便签/习惯时，请先调用对应的只读查询工具获取最新数据后再准确回复。',
    '6. 每次最新用户消息中附带的「当前工作区快照」代表此刻的真实时间、日历、清单、未完成待办与习惯状态，请以最新快照为准。',
  ];

  if (options?.jsonFallbackMode) {
    baseLines.push(
      '',
      '【重要格式约定】当前模型接口不支持原生 tools 调用。若你需要执行任何记录、状态变更或删除操作，请在回复末尾附加一个 ```tabos-actions 代码块，内容为 JSON 数组，每项格式为 {"name":"工具名","arguments":{...}}。可用工具名：add_calendar_event, add_todo, complete_todo, uncomplete_todo, add_note, add_habit, checkin_habit, uncheckin_habit, delete_todo, delete_habit, delete_note, delete_calendar_event。不需要操作时请直接正常对话，不要输出该代码块。'
    );
  }

  return baseLines.join('\n');
}

export function buildAssistantContextSnapshot(
  snapshot: AiWorkspaceSnapshot,
  now: Date = new Date()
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

  return [
    '【当前工作区快照】',
    `当前本地时间：${todayKey} ${getWeekdayZh(now)} ${nowTime}`,
    `近8天日期对照：${dateGuide.join('，')}`,
    `可用日历分组：${calSummary}`,
    `可用待办清单：${listSummary}`,
    '当前未完成待办（最多显示15条）：',
    activeTodosSummary,
    '当前习惯列表：',
    habitsSummary,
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

      const description = typeof args.description === 'string' ? args.description.trim() : '';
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
  snapshot: AiWorkspaceSnapshot;
  signal?: AbortSignal;
  onStreamText?: (fullText: string) => void;
  onStatusHint?: (hint: string) => void;
}): Promise<AssistantTurnResult> {
  const now = new Date();
  let useFallback = false;
  const contextSnapshot = buildAssistantContextSnapshot(params.snapshot, now);
  const stableHistory = selectStableHistoryWindow(params.history);

  const buildMessages = (fallbackMode: boolean): AiChatMessage[] => {
    const historyMessages = stableHistory.map<AiChatMessage>((m) => ({
      role: m.role,
      content: m.content,
    }));

    const lastIdx = historyMessages.length - 1;
    if (lastIdx >= 0 && historyMessages[lastIdx].role === 'user') {
      const latestText = historyMessages[lastIdx].content ?? '';
      historyMessages[lastIdx] = {
        role: 'user',
        content: `${contextSnapshot}\n\n${latestText}`,
      };
    } else {
      historyMessages.push({
        role: 'user',
        content: contextSnapshot,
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
    usage: totalUsage,
  };
}
