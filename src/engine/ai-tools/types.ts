import type {
  CalendarEvent,
  CalendarGroup,
  CalendarRepeat,
  CountdownMode,
  CountdownWidgetData,
  HabitItem,
  HabitTimeframe,
  NoteItem,
  RssFeedItem,
  RssWidgetData,
  SavedWeatherCity,
  ScreenItem,
  TodoItem,
  TodoList,
  TodoPriority,
  TodoRepeat,
  WeatherSnapshot,
  WeatherWidgetData,
  WidgetData,
} from '../../types';
import type { AiErrorCode, AiTokenUsage } from '../../platform/ai';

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

export type AiQueryIntentKind = 'workspace' | 'casual' | 'utility';

export interface BuildAssistantContextSnapshotOptions {
  assistantHistory?: readonly string[];
  userQuery?: string;
  hasAttachments?: boolean;
  cooldownTurns?: number;
  maxSessionMentions?: number;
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
