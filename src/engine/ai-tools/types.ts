import type {
  BookmarkData,
  BookmarkPreviewType,
  CalendarEvent,
  CalendarGroup,
  CalendarRepeat,
  CountdownMode,
  CountdownWidgetData,
  FolderItem,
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
    }
  | { type: 'remove_created_bookmark'; screenId: string; itemId: string }
  | { type: 'remove_created_dock_bookmark'; dockId: string }
  | {
      type: 'restore_deleted_bookmark';
      screenId: string;
      previousItem: ScreenItem;
      screenName?: string;
    }
  | {
      type: 'restore_deleted_dock_bookmark';
      previousItem: BookmarkData;
      originalIndex: number;
    }
  | {
      type: 'restore_deleted_folder_bookmark';
      location: 'desktop' | 'dock';
      screenId?: string;
      folderId: string;
      previousDesktopFolder?: ScreenItem;
      bookmarkItem: FolderItem;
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

export type AiBookmarkTarget = 'desktop' | 'dock';

export interface AddBookmarkPayload {
  title: string;
  url: string;
  target: AiBookmarkTarget;
  previewType: 'icon' | 'text';
  iconFit?: 'cover' | 'contain';
  background: string;
  icon?: string;
  iconBg?: string;
  duplicateLocation?: string;
  needsSitePermission?: boolean;
}

export interface DeleteBookmarkPayload {
  refId: string;
  title: string;
  url: string;
  location: 'desktop' | 'dock';
  screenId?: string;
  screenIndex?: number;
  screenName?: string;
  itemId?: string;
  dockId?: string;
  folderId?: string;
  folderTitle?: string;
  bookmarkId?: string;
  icon?: string;
  iconBg?: string;
  background?: string;
  previewType?: BookmarkPreviewType;
  iconFit?: 'cover' | 'contain';
}

export interface CreateBookmarkFolderItem {
  id: string;
  title: string;
  url: string;
  selected: boolean;
  background: string;
  icon?: string;
  iconBg?: string;
  previewType: 'icon' | 'text';
  iconFit: 'cover' | 'contain';
}

export interface CreateBookmarkFolderPayload {
  title: string;
  target: AiBookmarkTarget;
  items: CreateBookmarkFolderItem[];
}

export interface RequestBrowserPermissionPayload {
  permission: 'bookmarks';
  label: string;
  description: string;
}

export interface BookmarkSummary {
  title: string;
  url: string;
  location: 'desktop' | 'dock';
  folderTitle?: string;
  refId?: string;
  screenId?: string;
  screenIndex?: number;
  screenName?: string;
  itemId?: string;
  dockId?: string;
  folderId?: string;
  bookmarkId?: string;
  icon?: string;
  iconBg?: string;
  background?: string;
  previewType?: BookmarkPreviewType;
  iconFit?: 'cover' | 'contain';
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
    }
  | {
      id: string;
      kind: 'add_bookmark';
      status: AiActionStatus;
      payload: AddBookmarkPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'delete_bookmark';
      status: AiActionStatus;
      payload: DeleteBookmarkPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'create_bookmark_folder';
      status: AiActionStatus;
      payload: CreateBookmarkFolderPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'request_browser_permission';
      status: AiActionStatus;
      payload: RequestBrowserPermissionPayload;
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
