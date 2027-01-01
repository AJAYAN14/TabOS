import type { SupportedLang } from '../../i18n/types';
import type {
  AppLibraryGroup,
  AppLibraryItem,
  BookmarkData,
  BookmarkPreviewType,
  CalculatorAngleUnit,
  CalculatorHistoryItem,
  CalculatorMode,
  CalculatorToolId,
  CalculatorWidgetData,
  CalendarAttachment,
  CalendarColorId,
  CalendarEvent,
  CalendarGroup,
  CalendarNotification,
  CalendarNotificationStatus,
  CalendarPrefs,
  CalendarRepeat,
  CalendarWidgetViewType,
  ClockViewType,
  CnHolidayYearCache,
  CountdownDateItem,
  CountdownMode,
  CountdownWidgetData,
  FolderItem,
  HabitItem,
  HabitTimeframe,
  HolidayRegion,
  MailProvider,
  MailSettings,
  NoteFolder,
  NoteItem,
  NotepadWidgetData,
  RssFeedItem,
  RssWidgetData,
  SavedWeatherCity,
  ScreenItem,
  TodoItem,
  TodoList,
  TodoListIcon,
  TodoPriority,
  TodoRepeat,
  TodoSmartView,
  UnitCategory,
  WeatherSnapshot,
  WeatherWidgetData,
  WidgetData,
  WorldClockSlot,
} from '../../types';
import type { AiErrorCode, AiTokenUsage } from '../../platform/ai';
import type { GmailFilterActionMode, MailUnsubscribeMethod } from '../../platform/mail/types';

export type AiActionStatus = 'pending' | 'confirmed' | 'cancelled' | 'failed' | 'reverted';

export type AiActionUndoData =
  | { type: 'remove_created_calendar_event'; id: string }
  | {
      type: 'revert_update_calendar_event';
      id: string;
      previous: Partial<Omit<CalendarEvent, 'id' | 'createdAt'>>;
    }
  | {
      type: 'revert_scoped_calendar_event';
      originalEventId: string;
      previous: Partial<Omit<CalendarEvent, 'id' | 'createdAt'>>;
      createdEventIds: string[];
    }
  | {
      type: 'revert_plan_time_blocks';
      createdEventIds: string[];
      previousTodos: Array<{ id: string; dueDate?: string; dueTime?: string }>;
    }
  | {
      type: 'revert_calendar_notifications';
      previous: CalendarNotification[];
    }
  | {
      type: 'revert_manage_calendar_groups';
      previousGroups: string[];
      previousCalendarGroupNames: Array<{ id: string; groupName?: string }>;
    }
  | {
      type: 'revert_update_calendar_widget';
      screenId: string;
      itemId: string;
      stackIndex?: number;
      previous: { weekStartsOn?: 0 | 1; viewType?: CalendarWidgetViewType };
    }
  | {
      type: 'restore_calendar_event_attachment';
      eventId: string;
      previousAttachments: CalendarAttachment[];
    }
  | {
      type: 'revert_batch_update_calendar_events';
      items: Array<{
        id: string;
        previous: Partial<Omit<CalendarEvent, 'id' | 'createdAt'>>;
      }>;
    }
  | { type: 'remove_created_calendar'; id: string }
  | {
      type: 'revert_update_calendar';
      id: string;
      previous: Partial<Omit<CalendarGroup, 'id' | 'createdAt'>>;
    }
  | {
      type: 'restore_deleted_calendar';
      calendar: CalendarGroup;
      originalIndex: number;
      events: CalendarEvent[];
    }
  | {
      type: 'revert_update_calendar_prefs';
      previous: Partial<CalendarPrefs>;
    }
  | {
      type: 'revert_refresh_calendar_subscriptions';
      previousEvents: CalendarEvent[];
      addedEventIds: string[];
      previousCalendars: Array<{ id: string; lastSyncedAt?: number }>;
    }
  | { type: 'remove_created_todo'; id: string }
  | { type: 'remove_created_todos'; ids: string[] }
  | {
      type: 'revert_update_todo';
      id: string;
      previous: Partial<Omit<TodoItem, 'id' | 'dateAdded'>>;
    }
  | {
      type: 'revert_batch_update_todos';
      items: Array<{
        id: string;
        previous: Partial<Omit<TodoItem, 'id' | 'dateAdded'>>;
      }>;
    }
  | {
      type: 'revert_reorder_todos';
      previousTodos: TodoItem[];
    }
  | {
      type: 'revert_update_todo_widget';
      screenId: string;
      itemId: string;
      stackIndex?: number;
      previous: {
        filterMode?: 'smart' | 'list';
        smartView?: TodoSmartView;
        listId?: string;
      };
    }
  | {
      type: 'revert_batch_complete_todos';
      entries: Array<{
        originalTodo: TodoItem;
        childTodos: TodoItem[];
        isRepeat: boolean;
        historyIds: string[];
      }>;
    }
  | { type: 'remove_created_todo_list'; id: string }
  | {
      type: 'revert_update_todo_list';
      id: string;
      previous: Pick<TodoList, 'name' | 'color' | 'icon'>;
    }
  | {
      type: 'restore_deleted_todo_list';
      list: TodoList;
      originalIndex: number;
      todoListIds: Array<{ id: string; listId?: string }>;
      historyListIds: Array<{ id: string; listId?: string }>;
      screenWidgets: Array<{
        screenId: string;
        itemId: string;
        stackIndex?: number;
        filterMode?: 'smart' | 'list';
        smartView?: 'today' | 'scheduled' | 'all' | 'flagged';
        listId?: string;
      }>;
    }
  | { type: 'restore_todo_history_items'; items: TodoItem[] }
  | { type: 'remove_created_note'; id: string }
  | {
      type: 'revert_update_note';
      id: string;
      previous: Pick<NoteItem, 'text' | 'bodyHtml' | 'folderId' | 'pinned' | 'deletedAt'>;
    }
  | {
      type: 'revert_batch_update_notes';
      items: Array<{
        id: string;
        previous: Pick<NoteItem, 'folderId' | 'pinned' | 'deletedAt'>;
      }>;
    }
  | { type: 'remove_created_note_folder'; id: string }
  | { type: 'revert_rename_note_folder'; id: string; previousName: string }
  | {
      type: 'restore_deleted_note_folder';
      folder: NoteFolder;
      originalIndex: number;
      affectedNotes: Array<{ id: string; folderId?: string; deletedAt?: number | null; pinned?: boolean }>;
    }
  | {
      type: 'revert_pin_note_to_widget';
      screenId: string;
      itemId: string;
      stackIndex?: number;
      previousPinnedNoteId?: string;
      previousViewType?: NotepadWidgetData['viewType'];
    }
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
  | {
      type: 'remove_created_countdown_item';
      itemId: string;
      carouselPatches?: Array<{
        screenId: string;
        itemId: string;
        stackIndex?: number;
        previousData: CountdownWidgetData;
      }>;
    }
  | {
      type: 'restore_updated_countdown_item';
      itemId: string;
      previousItem: CountdownDateItem;
    }
  | {
      type: 'restore_deleted_countdown_item';
      previousItem: CountdownDateItem;
      index: number;
    }
  | {
      type: 'remove_created_countdown';
      screenId: string;
      itemId: string;
      carouselPatches?: Array<{
        screenId: string;
        itemId: string;
        stackIndex?: number;
        previousData: CountdownWidgetData;
      }>;
    }
  | {
      type: 'restore_countdown_widget_patches';
      patches: Array<{
        screenId: string;
        itemId: string;
        stackIndex?: number;
        previousData: CountdownWidgetData;
      }>;
    }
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
  | { type: 'remove_created_weather_city'; id: string }
  | {
      type: 'restore_deleted_weather_city';
      previousItem: SavedWeatherCity;
      originalIndex: number;
    }
  | { type: 'remove_created_world_clock_city'; cityId: string }
  | {
      type: 'restore_deleted_world_clock_city';
      previousItem: WorldClockSlot;
      originalIndex: number;
    }
  | {
      type: 'restore_world_clock_cities';
      previousCities: WorldClockSlot[];
    }
  | {
      type: 'revert_update_clock_widget';
      screenId: string;
      itemId: string;
      stackIndex?: number;
      previous: {
        viewType: ClockViewType;
        cityLabel?: string;
        timeZone?: string;
        cities?: WorldClockSlot[];
      };
    }
  | {
      type: 'remove_created_calculator_history';
      targetKind: 'widget' | 'standalone';
      screenId?: string;
      itemId?: string;
      stackIndex?: number;
      historyId: string;
    }
  | {
      type: 'revert_update_calculator_state';
      targetKind: 'widget' | 'standalone';
      screenId?: string;
      itemId?: string;
      stackIndex?: number;
      previous: Partial<Omit<CalculatorWidgetData, 'type' | 'history'>>;
    }
  | {
      type: 'restore_calculator_history';
      targetKind: 'widget' | 'standalone';
      screenId?: string;
      itemId?: string;
      stackIndex?: number;
      previousHistory: CalculatorHistoryItem[];
    }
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
    }
  | {
      type: 'restore_trashed_email';
      provider: MailProvider;
      messageId: string;
      previousFolderId?: string;
    }
  | {
      type: 'revert_mark_emails_read';
      items: Array<{ provider: MailProvider; messageId: string; unread: boolean }>;
    }
  | {
      type: 'restore_batch_trashed_emails';
      items: Array<{ provider: MailProvider; messageId: string; previousFolderId?: string }>;
    }
  | {
      type: 'restore_archived_emails';
      items: Array<{ provider: MailProvider; messageId: string; previousFolderId?: string }>;
    }
  | {
      type: 'revert_star_email';
      provider: MailProvider;
      messageId: string;
      starred: boolean;
    }
  | {
      type: 'revert_restored_email';
      provider: MailProvider;
      messageId: string;
    }
  | {
      type: 'delete_created_draft';
      provider: MailProvider;
      draftId: string;
    }
  | {
      type: 'revert_spam_email';
      provider: MailProvider;
      messageId: string;
      spam: boolean;
      previousFolderId?: string;
    }
  | {
      type: 'revert_move_email';
      provider: MailProvider;
      messageId: string;
      folderId: string;
      previousFolderId?: string;
      previousLabelIds?: string[];
    }
  | {
      type: 'delete_created_gmail_filters';
      filterIds: string[];
    };

export interface SubscribeCalendarPayload {
  url: string;
  name: string;
  color: CalendarColorId;
}

export interface AddCalendarEventPayload {
  title: string;
  startDate: string;
  endDate: string;
  allDay: boolean;
  startTime: string;
  endTime: string;
  calendarId: string;
  repeat: CalendarRepeat;
  location?: string;
  url?: string;
  travelTimeMinutes?: number;
  alertMinutes?: number | null;
  status?: 'busy' | 'free';
  notes: string;
}

export interface UpdateCalendarEventPatch {
  title?: string;
  startDate?: string;
  endDate?: string;
  allDay?: boolean;
  startTime?: string | null;
  endTime?: string | null;
  calendarId?: string;
  repeat?: CalendarRepeat;
  location?: string | null;
  url?: string | null;
  travelTimeMinutes?: number | null;
  alertMinutes?: number | null;
  status?: 'busy' | 'free';
  notes?: string;
}

export interface UpdateCalendarEventPayload {
  eventId: string;
  originalTitle: string;
  originalDate: string;
  originalTime?: string;
  originalAllDay: boolean;
  originalRepeat?: CalendarRepeat;
  scope?: 'series' | 'single' | 'future';
  occurrenceDate?: string;
  patch: UpdateCalendarEventPatch;
}

export interface RescheduleCalendarEventItem {
  eventId: string;
  title: string;
  originalDate: string;
  originalEndDate: string;
  originalStartTime?: string;
  originalEndTime?: string;
  originalAllDay: boolean;
  startDate: string;
  endDate: string;
  startTime?: string;
  endTime?: string;
  allDay?: boolean;
  calendarId?: string;
  selected: boolean;
}

export interface RescheduleCalendarEventsPayload {
  items: RescheduleCalendarEventItem[];
  reason?: string;
}

export interface TimeBlockPlanItem {
  id: string;
  sourceType: 'todo' | 'habit' | 'custom';
  sourceId?: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  calendarId: string;
  notes?: string;
  syncTodoDue?: boolean;
  selected: boolean;
}

export interface PlanTimeBlocksPayload {
  items: TimeBlockPlanItem[];
  reason?: string;
}

export interface RespondCalendarNotificationItem {
  notificationId: string;
  title: string;
  dateKey: string;
  kind: CalendarNotification['kind'];
  selected: boolean;
}

export interface RespondCalendarNotificationPayload {
  action: CalendarNotificationStatus | 'clear_processed';
  items: RespondCalendarNotificationItem[];
}

export interface ManageCalendarGroupsPayload {
  operation: 'add' | 'rename' | 'delete';
  name: string;
  newName?: string;
  affectedCalendarCount?: number;
}

export interface FocusCalendarPayload {
  viewMode?: 'day' | 'week' | 'month' | 'year';
  dateKey?: string;
  eventId?: string;
  eventTitle?: string;
}

export interface UpdateCalendarWidgetPayload {
  refId: string;
  screenId: string;
  itemId: string;
  stackIndex?: number;
  weekStartsOn?: 0 | 1;
  viewType?: CalendarWidgetViewType;
}

export interface ExportCalendarIcsPayload {
  filename: string;
  calendarId?: string;
  calendarName?: string;
  startDate?: string;
  endDate?: string;
  eventCount: number;
}

export interface RemoveCalendarEventAttachmentPayload {
  eventId: string;
  eventTitle: string;
  attachmentId: string;
  attachmentName: string;
}

export interface BatchUpdateCalendarEventItem {
  eventId: string;
  title: string;
  startDate: string;
  endDate: string;
  startTime?: string;
  allDay: boolean;
  selected: boolean;
}

export interface BatchUpdateCalendarEventsPayload {
  items: BatchUpdateCalendarEventItem[];
  dateShiftDays?: number;
  patch: Omit<UpdateCalendarEventPatch, 'title' | 'startDate' | 'endDate'>;
  reason?: string;
}

export interface BatchDeleteCalendarEventsPayload {
  items: BatchUpdateCalendarEventItem[];
  reason?: string;
}

export interface AddCalendarPayload {
  name: string;
  color: CalendarColorId;
  groupName?: string;
  description?: string;
  ignoreAlerts?: boolean;
  visible?: boolean;
  customColorHex?: string;
}

export interface UpdateCalendarPayload {
  calendarId: string;
  originalName: string;
  patch: {
    name?: string;
    color?: CalendarColorId;
    visible?: boolean;
    groupName?: string | null;
    description?: string | null;
    ignoreAlerts?: boolean;
    customColorHex?: string | null;
  };
}

export interface DeleteCalendarPayload {
  calendarId: string;
  name: string;
  eventCount: number;
  isSubscription?: boolean;
}

export interface UpdateCalendarPrefsPayload {
  patch: Partial<
    Pick<
      CalendarPrefs,
      | 'showHolidays'
      | 'showReminders'
      | 'showAllDayEvents'
      | 'showCompletedReminders'
      | 'showTravelTime'
      | 'defaultDurationMinutes'
      | 'dayStartHour'
      | 'dayEndHour'
      | 'holidayRegion'
    >
  >;
}

export interface RefreshCalendarSubscriptionsPayload {
  calendarId?: string;
  targets: Array<{ id: string; name: string; url: string }>;
}

export interface AddTodoPayload {
  title: string;
  text: string;
  listId: string;
  parentId?: string;
  parentTitle?: string;
  icon?: TodoListIcon;
  color?: string;
  dueDate: string;
  dueTime: string;
  priority: TodoPriority;
  flagged: boolean;
  repeat: TodoRepeat;
}

export interface UpdateTodoPatch {
  title?: string;
  text?: string;
  listId?: string;
  parentId?: string | null;
  icon?: TodoListIcon | null;
  color?: string | null;
  dueDate?: string | null;
  dueTime?: string | null;
  priority?: TodoPriority;
  flagged?: boolean;
  repeat?: TodoRepeat;
}

export interface UpdateTodoPayload {
  todoId: string;
  originalTitle: string;
  patch: UpdateTodoPatch;
  previous: Partial<Omit<TodoItem, 'id' | 'dateAdded'>>;
  parentTitle?: string;
}

export interface BatchUpdateTodosPayload {
  items: Array<{
    todoId: string;
    title: string;
    selected: boolean;
    previous: Partial<Omit<TodoItem, 'id' | 'dateAdded'>>;
  }>;
  dateShiftDays?: number;
  patch: Pick<UpdateTodoPatch, 'listId' | 'dueDate' | 'dueTime' | 'priority' | 'flagged' | 'repeat' | 'icon' | 'color'>;
  reason?: string;
}

export interface BatchDeleteTodosPayload {
  items: Array<{
    todoId: string;
    title: string;
    dueDate?: string;
    dueTime?: string;
    childCount?: number;
    selected: boolean;
  }>;
  reason?: string;
}

export interface RescheduleTodoItem {
  todoId: string;
  title: string;
  originalDueDate?: string;
  originalDueTime?: string;
  originalListId?: string;
  originalPriority?: TodoPriority;
  originalFlagged?: boolean;
  dueDate?: string | null;
  dueTime?: string | null;
  listId?: string;
  priority?: TodoPriority;
  flagged?: boolean;
  selected: boolean;
}

export interface RescheduleTodosPayload {
  items: RescheduleTodoItem[];
  reason?: string;
}

export interface DuplicateTodoPayload {
  sourceTodoId: string;
  title: string;
  originalTitle: string;
  listId?: string;
  dueDate?: string;
  dueTime?: string;
  includeSubtasks?: boolean;
  childCount?: number;
}

export interface ReorderTodosPayload {
  fromId: string;
  fromTitle: string;
  toId: string;
  toTitle: string;
  reason?: string;
}

export interface FocusTodoPayload {
  navKind?: 'smart' | 'list' | 'completed';
  smartView?: TodoSmartView;
  listId?: string;
  listName?: string;
  todoId?: string;
  todoTitle?: string;
  searchQuery?: string;
}

export interface TodoWidgetRef {
  refId: string;
  screenId: string;
  itemId: string;
  stackIndex?: number;
  filterMode?: 'smart' | 'list';
  smartView?: TodoSmartView;
  listId?: string;
}

export interface UpdateTodoWidgetPayload {
  refId: string;
  screenId: string;
  itemId: string;
  stackIndex?: number;
  filterMode: 'smart' | 'list';
  smartView?: TodoSmartView;
  listId?: string;
  listName?: string;
}

export interface BatchCompleteTodosPayload {
  items: Array<{
    todoId: string;
    title: string;
    selected: boolean;
  }>;
  reason?: string;
}

export interface AddTodoListPayload {
  name: string;
  color: string;
  icon: TodoListIcon;
}

export interface UpdateTodoListPayload {
  listId: string;
  originalName: string;
  name?: string;
  color?: string;
  icon?: TodoListIcon;
  previous: Pick<TodoList, 'name' | 'color' | 'icon'>;
}

export interface DeleteTodoListPayload {
  listId: string;
  name: string;
  affectedTodoCount: number;
  affectedHistoryCount: number;
}

export interface DeleteTodoHistoryPayload {
  historyId: string;
  title: string;
  dateCompleted?: number;
}

export interface ClearTodoHistoryPayload {
  listId?: string;
  listName?: string;
  count: number;
}

export interface CompleteTodoPayload {
  todoId: string;
  title: string;
}

export interface AddNotePayload {
  text: string;
  folderId?: string;
  folderName?: string;
  pinned?: boolean;
  format?: 'plain' | 'markdown' | 'auto';
  createdNoteId?: string;
}

export interface UpdateNotePayload {
  noteId: string;
  originalTitle: string;
  text?: string;
  folderId?: string;
  pinned?: boolean;
  format?: 'plain' | 'markdown' | 'auto';
}

export interface AppendNotePayload {
  noteId: string;
  noteTitle: string;
  content: string;
  format?: 'plain' | 'markdown' | 'auto';
}

export interface ToggleChecklistItemPayload {
  noteId: string;
  noteTitle: string;
  itemIndex: number;
  itemText: string;
  nextChecked: boolean;
}

export interface MoveNotePayload {
  noteId: string;
  noteTitle: string;
  targetFolderId: string;
  targetFolderName: string;
  sourceFolderName?: string;
}

export interface PinNotePayload {
  noteId: string;
  noteTitle: string;
  pinned: boolean;
}

export interface DuplicateNotePayload {
  sourceNoteId: string;
  noteTitle: string;
  createdNoteId?: string;
}

export interface RestoreNotePayload {
  noteId: string;
  noteTitle: string;
  preview: string;
}

export interface PermanentlyDeleteNotePayload {
  noteId: string;
  noteTitle: string;
  preview: string;
}

export interface EmptyNotesTrashPayload {
  count: number;
}

export interface AddNoteFolderPayload {
  name: string;
}

export interface RenameNoteFolderPayload {
  folderId: string;
  originalName: string;
  newName: string;
}

export interface DeleteNoteFolderPayload {
  folderId: string;
  name: string;
  affectedNoteCount: number;
}

export interface BatchNoteActionItem {
  noteId: string;
  title: string;
  folderName?: string;
  selected: boolean;
}

export interface BatchMoveNotesPayload {
  items: BatchNoteActionItem[];
  targetFolderId: string;
  targetFolderName: string;
  reason?: string;
}

export interface BatchDeleteNotesPayload {
  items: BatchNoteActionItem[];
  reason?: string;
}

export interface BatchPinNotesPayload {
  items: BatchNoteActionItem[];
  pinned: boolean;
  reason?: string;
}

export interface PinNoteToWidgetPayload {
  noteId: string;
  noteTitle: string;
  screenId?: string;
  itemId?: string;
  stackIndex?: number;
  unpin?: boolean;
}

export interface NoteWidgetRef {
  refId: string;
  screenId: string;
  itemId: string;
  stackIndex?: number;
  data: NotepadWidgetData;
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
  noteTitle?: string;
  permanent?: boolean;
}

export interface DeleteCalendarEventPayload {
  eventId: string;
  title: string;
  startDate: string;
  endDate: string;
  allDay: boolean;
  startTime?: string;
  endTime?: string;
  repeat?: CalendarRepeat;
  scope?: 'series' | 'single' | 'future';
  occurrenceDate?: string;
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
  repeat?: 'none' | 'yearly';
  targetRefId?: string;
  pinToDesktop?: boolean;
  width?: number;
  height?: number;
}

export interface PinCountdownWidgetPayload {
  dateItemId: string;
  title: string;
  targetDate: string;
  accentColor: string;
  repeat?: 'none' | 'yearly';
  width: number;
  height: number;
}

export interface UpdateCountdownPayload {
  refId: string;
  screenId: string;
  itemId: string;
  stackIndex?: number;
  dateItemId?: string;
  mode: CountdownMode;
  title: string;
  targetDate: string;
  durationSec: number;
  accentColor: string;
  repeat?: 'none' | 'yearly';
}

export interface DeleteCountdownPayload {
  refId: string;
  screenId: string;
  itemId: string;
  stackIndex?: number;
  dateItemId?: string;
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
  permission: 'bookmarks' | 'history' | 'system.cpu' | 'system.memory';
  permissions?: Array<'bookmarks' | 'history' | 'system.cpu' | 'system.memory'>;
  label: string;
  description: string;
}

export interface AddWeatherCityPayload {
  query: string;
  locationId: string;
  name: string;
  adm1?: string;
  adm2?: string;
  coord?: string;
  alreadySaved?: boolean;
  lookupStatus?: 'resolved' | 'not_found' | 'missing_config' | 'error';
  errorMessage?: string;
}

export interface RemoveWeatherCityPayload {
  cityId: string;
  locationId: string;
  name: string;
  adm1?: string;
  adm2?: string;
}

export interface ClockWidgetRef {
  refId: string;
  screenId: string;
  itemId: string;
  stackIndex?: number;
  viewType: ClockViewType;
  cityLabel?: string;
  timeZone?: string;
  cities?: WorldClockSlot[];
}

export interface CalculatorWidgetRef {
  refId: string;
  screenId: string;
  itemId: string;
  stackIndex?: number;
  data: CalculatorWidgetData;
}

export interface CalculatorFocusRequest {
  refId?: string;
  mode?: CalculatorMode;
  scientific?: boolean;
  angleUnit?: CalculatorAngleUnit;
  activeTool?: CalculatorToolId | null;
  historyOpen?: boolean;
  leftSidebarOpen?: boolean;
  expression?: string;
  evaluateExpressionNow?: boolean;
  baseCurrency?: string;
  targetCurrency?: string;
  convInput?: string;
  refreshRates?: boolean;
  radixBase?: 2 | 8 | 10 | 16;
  radixInput?: string;
  rmbInput?: string;
  amountWordLang?: 'zh' | 'en';
  taxRegion?: 'CN' | 'HK' | 'US' | 'UK';
  taxSalary?: string;
  taxInsurance?: string;
  taxDeduction?: string;
  loanMode?: 'equal_payment' | 'equal_principal';
  loanScale?: 10000 | 1;
  loanCurrencySymbol?: string;
  loanAmount?: string;
  loanYears?: string;
  loanRate?: string;
  bmiStandard?: 'cn' | 'who';
  bmiAge?: string;
  bmiGender?: 'male' | 'female';
  bmiHeight?: string;
  bmiWeight?: string;
  calculateBmiNow?: boolean;
}

export interface AddCalculatorHistoryPayload {
  refId?: string;
  targetKind: 'widget' | 'standalone';
  expression: string;
  result: string;
  mode: CalculatorMode;
  historyId: string;
}

export interface UpdateCalculatorStatePayload {
  refId?: string;
  targetKind: 'widget' | 'standalone';
  patch: {
    mode?: CalculatorMode;
    scientific?: boolean;
    angleUnit?: CalculatorAngleUnit;
    baseCurrency?: string;
    targetCurrency?: string;
    unitCategory?: UnitCategory;
    activeTool?: CalculatorToolId;
  };
  swapCurrencies?: boolean;
  previous?: Partial<Omit<CalculatorWidgetData, 'type' | 'history'>>;
}

export interface DeleteCalculatorHistoryPayload {
  refId?: string;
  targetKind: 'widget' | 'standalone';
  historyId: string;
  expression: string;
  result: string;
  mode: CalculatorMode;
}

export interface BatchDeleteCalculatorHistoryItem {
  id: string;
  expression: string;
  result: string;
  mode: CalculatorMode;
  createdAt: number;
  selected: boolean;
}

export interface BatchDeleteCalculatorHistoryPayload {
  refId?: string;
  targetKind: 'widget' | 'standalone';
  items: BatchDeleteCalculatorHistoryItem[];
  reason?: string;
}

export interface ClearCalculatorHistoryPayload {
  refId?: string;
  targetKind: 'widget' | 'standalone';
  count: number;
}

export interface FocusCalculatorPayload extends CalculatorFocusRequest {
  summaryLabel?: string;
}

export interface AddWorldClockCityPayload {
  cityId: string;
  cityLabel: string;
  timeZone: string;
  region?: string;
  isCustom?: boolean;
  alreadySaved?: boolean;
  currentTimeText?: string;
  offsetLabel?: string;
}

export interface RemoveWorldClockCityPayload {
  cityId: string;
  cityLabel: string;
  timeZone: string;
  region?: string;
}

export interface BatchRemoveWorldClockCitiesPayload {
  items: Array<{
    cityId: string;
    cityLabel: string;
    timeZone: string;
    region?: string;
    selected: boolean;
  }>;
  reason?: string;
}

export interface ReorderWorldClockCitiesPayload {
  nextCities: WorldClockSlot[];
  previousCities: WorldClockSlot[];
  resetDefault?: boolean;
  reason?: string;
}

export interface UpdateClockWidgetPayload {
  refId: string;
  screenId: string;
  itemId: string;
  stackIndex?: number;
  viewType?: ClockViewType;
  cityLabel?: string;
  timeZone?: string;
  cities?: WorldClockSlot[];
  previousViewType: ClockViewType;
}

export interface FocusWorldClockPayload {
  cityId?: string;
  cityLabel?: string;
}

export interface ReplyEmailPayload {
  provider: MailProvider;
  messageId: string;
  to: string;
  cc?: string;
  bcc?: string;
  replyAll?: boolean;
  subject: string;
  body: string;
}

export interface TrashEmailPayload {
  provider: MailProvider;
  messageId: string;
  subject: string;
  from: string;
}

export interface EmailActionItem {
  provider: MailProvider;
  messageId: string;
  subject?: string;
  from?: string;
  previousUnread?: boolean;
}

export interface MarkEmailsReadPayload {
  provider: MailProvider | 'all';
  read: boolean;
  markAllUnread?: boolean;
  items: EmailActionItem[];
}

export interface BatchTrashEmailsPayload {
  items: EmailActionItem[];
}

export interface SendEmailPayload {
  provider: MailProvider;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
}

export interface CreateDraftPayload {
  provider: MailProvider;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
}

export interface ForwardEmailPayload {
  provider: MailProvider;
  messageId: string;
  to: string;
  cc?: string;
  comment: string;
  subject?: string;
}

export interface MarkSpamPayload {
  provider: MailProvider;
  messageId: string;
  spam: boolean;
  subject?: string;
  from?: string;
}

export interface MoveEmailPayload {
  provider: MailProvider;
  messageId: string;
  folderId: string;
  folderName?: string;
  subject?: string;
  from?: string;
}

export interface ArchiveEmailsPayload {
  items: EmailActionItem[];
}

export interface StarEmailPayload {
  provider: MailProvider;
  messageId: string;
  starred: boolean;
  subject?: string;
  from?: string;
}

export interface RestoreEmailPayload {
  provider: MailProvider;
  messageId: string;
  subject?: string;
  from?: string;
}

export interface BlockSenderPayload {
  provider: 'gmail';
  senders: string[];
  mode: GmailFilterActionMode;
}

export interface UnsubscribeEmailItem {
  id: string;
  provider: MailProvider;
  messageId?: string;
  from?: string;
  subject?: string;
  method: MailUnsubscribeMethod;
  httpsUrl?: string;
  mailtoAddress?: string;
  mailtoSubject?: string;
  mailtoBody?: string;
  selected: boolean;
  resultStatus?: 'ok' | 'failed';
  fallbackOpenUrl?: string;
  errorMessage?: string;
}

export interface UnsubscribeEmailPayload {
  items: UnsubscribeEmailItem[];
}

export interface MailAccountsSummary {
  gmailConnected: boolean;
  outlookConnected: boolean;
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

export interface LibraryEntrySummary {
  id: string;
  title: string;
  url: string;
  categoryId: string;
  categoryTitle: string;
  source: 'custom' | 'preset';
  background?: string;
  icon?: string;
  iconBg?: string;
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

export interface AiHolidayCacheUpdateEvent {
  year: number;
  cache: CnHolidayYearCache;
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
      kind: 'subscribe_calendar';
      status: AiActionStatus;
      payload: SubscribeCalendarPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'update_calendar_event';
      status: AiActionStatus;
      payload: UpdateCalendarEventPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'batch_update_calendar_events';
      status: AiActionStatus;
      payload: BatchUpdateCalendarEventsPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'batch_delete_calendar_events';
      status: AiActionStatus;
      payload: BatchDeleteCalendarEventsPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'add_calendar';
      status: AiActionStatus;
      payload: AddCalendarPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'update_calendar';
      status: AiActionStatus;
      payload: UpdateCalendarPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'delete_calendar';
      status: AiActionStatus;
      payload: DeleteCalendarPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'update_calendar_prefs';
      status: AiActionStatus;
      payload: UpdateCalendarPrefsPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'reschedule_calendar_events';
      status: AiActionStatus;
      payload: RescheduleCalendarEventsPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'plan_time_blocks';
      status: AiActionStatus;
      payload: PlanTimeBlocksPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'respond_calendar_notification';
      status: AiActionStatus;
      payload: RespondCalendarNotificationPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'manage_calendar_groups';
      status: AiActionStatus;
      payload: ManageCalendarGroupsPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'focus_calendar';
      status: AiActionStatus;
      payload: FocusCalendarPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'update_calendar_widget';
      status: AiActionStatus;
      payload: UpdateCalendarWidgetPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'export_calendar_ics';
      status: AiActionStatus;
      payload: ExportCalendarIcsPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'remove_calendar_event_attachment';
      status: AiActionStatus;
      payload: RemoveCalendarEventAttachmentPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'refresh_calendar_subscriptions';
      status: AiActionStatus;
      payload: RefreshCalendarSubscriptionsPayload;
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
      kind: 'update_todo';
      status: AiActionStatus;
      payload: UpdateTodoPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'batch_update_todos';
      status: AiActionStatus;
      payload: BatchUpdateTodosPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'batch_complete_todos';
      status: AiActionStatus;
      payload: BatchCompleteTodosPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'batch_delete_todos';
      status: AiActionStatus;
      payload: BatchDeleteTodosPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'reschedule_todos';
      status: AiActionStatus;
      payload: RescheduleTodosPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'duplicate_todo';
      status: AiActionStatus;
      payload: DuplicateTodoPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'reorder_todos';
      status: AiActionStatus;
      payload: ReorderTodosPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'focus_todo';
      status: AiActionStatus;
      payload: FocusTodoPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'update_todo_widget';
      status: AiActionStatus;
      payload: UpdateTodoWidgetPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'add_todo_list';
      status: AiActionStatus;
      payload: AddTodoListPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'update_todo_list';
      status: AiActionStatus;
      payload: UpdateTodoListPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'delete_todo_list';
      status: AiActionStatus;
      payload: DeleteTodoListPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'delete_todo_history';
      status: AiActionStatus;
      payload: DeleteTodoHistoryPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'clear_todo_history';
      status: AiActionStatus;
      payload: ClearTodoHistoryPayload;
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
      kind: 'update_note';
      status: AiActionStatus;
      payload: UpdateNotePayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'append_note';
      status: AiActionStatus;
      payload: AppendNotePayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'toggle_checklist_item';
      status: AiActionStatus;
      payload: ToggleChecklistItemPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'move_note';
      status: AiActionStatus;
      payload: MoveNotePayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'pin_note';
      status: AiActionStatus;
      payload: PinNotePayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'duplicate_note';
      status: AiActionStatus;
      payload: DuplicateNotePayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'restore_note';
      status: AiActionStatus;
      payload: RestoreNotePayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'permanently_delete_note';
      status: AiActionStatus;
      payload: PermanentlyDeleteNotePayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'empty_notes_trash';
      status: AiActionStatus;
      payload: EmptyNotesTrashPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'add_note_folder';
      status: AiActionStatus;
      payload: AddNoteFolderPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'rename_note_folder';
      status: AiActionStatus;
      payload: RenameNoteFolderPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'delete_note_folder';
      status: AiActionStatus;
      payload: DeleteNoteFolderPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'batch_move_notes';
      status: AiActionStatus;
      payload: BatchMoveNotesPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'batch_delete_notes';
      status: AiActionStatus;
      payload: BatchDeleteNotesPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'batch_pin_notes';
      status: AiActionStatus;
      payload: BatchPinNotesPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'pin_note_to_widget';
      status: AiActionStatus;
      payload: PinNoteToWidgetPayload;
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
      kind: 'pin_countdown_widget';
      status: AiActionStatus;
      payload: PinCountdownWidgetPayload;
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
    }
  | {
      id: string;
      kind: 'add_weather_city';
      status: AiActionStatus;
      payload: AddWeatherCityPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'remove_weather_city';
      status: AiActionStatus;
      payload: RemoveWeatherCityPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'add_world_clock_city';
      status: AiActionStatus;
      payload: AddWorldClockCityPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'remove_world_clock_city';
      status: AiActionStatus;
      payload: RemoveWorldClockCityPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'batch_remove_world_clock_cities';
      status: AiActionStatus;
      payload: BatchRemoveWorldClockCitiesPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'reorder_world_clock_cities';
      status: AiActionStatus;
      payload: ReorderWorldClockCitiesPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'update_clock_widget';
      status: AiActionStatus;
      payload: UpdateClockWidgetPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'focus_world_clock';
      status: AiActionStatus;
      payload: FocusWorldClockPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'add_calculator_history';
      status: AiActionStatus;
      payload: AddCalculatorHistoryPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'update_calculator_state';
      status: AiActionStatus;
      payload: UpdateCalculatorStatePayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'delete_calculator_history';
      status: AiActionStatus;
      payload: DeleteCalculatorHistoryPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'batch_delete_calculator_history';
      status: AiActionStatus;
      payload: BatchDeleteCalculatorHistoryPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'clear_calculator_history';
      status: AiActionStatus;
      payload: ClearCalculatorHistoryPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'focus_calculator';
      status: AiActionStatus;
      payload: FocusCalculatorPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'reply_email';
      status: AiActionStatus;
      payload: ReplyEmailPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'trash_email';
      status: AiActionStatus;
      payload: TrashEmailPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'mark_emails_read';
      status: AiActionStatus;
      payload: MarkEmailsReadPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'batch_trash_emails';
      status: AiActionStatus;
      payload: BatchTrashEmailsPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'send_email';
      status: AiActionStatus;
      payload: SendEmailPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'archive_emails';
      status: AiActionStatus;
      payload: ArchiveEmailsPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'star_email';
      status: AiActionStatus;
      payload: StarEmailPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'restore_email';
      status: AiActionStatus;
      payload: RestoreEmailPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'create_draft';
      status: AiActionStatus;
      payload: CreateDraftPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'forward_email';
      status: AiActionStatus;
      payload: ForwardEmailPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'mark_spam';
      status: AiActionStatus;
      payload: MarkSpamPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'move_email';
      status: AiActionStatus;
      payload: MoveEmailPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'block_sender';
      status: AiActionStatus;
      payload: BlockSenderPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    }
  | {
      id: string;
      kind: 'unsubscribe_email';
      status: AiActionStatus;
      payload: UnsubscribeEmailPayload;
      undoData?: AiActionUndoData;
      errorMessage?: string;
    };

export interface AiWorkspaceSnapshot {
  calendars: CalendarGroup[];
  calendarEvents: CalendarEvent[];
  calendarPrefs?: CalendarPrefs;
  todoLists: TodoList[];
  todos: TodoItem[];
  todosHistory?: TodoItem[];
  notes: NoteItem[];
  noteFolders?: NoteFolder[];
  notepadWidgets?: NoteWidgetRef[];
  habits: HabitItem[];
  weatherWidgets?: WeatherWidgetData[];
  weatherCities?: SavedWeatherCity[];
  worldClockCities?: WorldClockSlot[];
  clockWidgets?: ClockWidgetRef[];
  calculatorWidgets?: CalculatorWidgetRef[];
  standaloneCalculatorData?: CalculatorWidgetData;
  timeFormat?: 12 | 24;
  countdownWidgets?: CountdownWidgetRef[];
  countdownItems?: CountdownDateItem[];
  calendarWidgets?: Array<{
    refId: string;
    screenId: string;
    itemId: string;
    stackIndex?: number;
    weekStartsOn?: 0 | 1;
    viewType?: CalendarWidgetViewType;
  }>;
  todoWidgets?: TodoWidgetRef[];
  rssWidgets?: RssWidgetRef[];
  bookmarks?: BookmarkSummary[];
  libraryEntries?: LibraryEntrySummary[];
  searchHistory?: string[];
  screenTime?: ScreenTimeSummary | null;
  mailSettings?: MailSettings;
  mailStatus?: MailAccountsSummary;
  lang: SupportedLang;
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
  | 'note'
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
