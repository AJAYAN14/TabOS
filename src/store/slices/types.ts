import type {
  AiQuotaAccountConfig,
  AiQuotaSettings,
  AiSettings,
  AppLibraryGroup,
  AppLibraryItem,
  AppSettings,
  BookmarkData,
  CalendarColorId,
  CalendarEvent,
  CalendarGroup,
  CalendarPrefs,
  CountdownDateItem,
  DockItem,
  FinanceLoanContract,
  FolderData,
  HabitItem,
  NoteAttachment,
  NoteFolder,
  NoteItem,
  PersistedState,
  SavedWeatherCity,
  Screen,
  ScreenItem,
  StackChildWidgetData,
  TodoItem,
  TodoList,
  TodoListIcon,
  TodoWidgetData,
  UsageStatsMap,
  WeatherSnapshot,
  WeatherWidgetData,
  WidgetData,
  WorldClockSlot,
} from '../../types';

export interface DesktopSnapshot {
  screens: Screen[];
  activeScreenId: string;
  dock: DockItem[];
}

export interface DesktopSlice {
  setActiveScreen: (screenId: string) => void;
  addScreen: (name?: string) => string;
  removeScreen: (screenId: string) => void;
  renameScreen: (screenId: string, name: string) => void;
  reorderScreens: (fromIndex: number, toIndex: number) => void;
  removeEmptyScreens: () => void;
  restoreDesktopSnapshot: (snapshot: DesktopSnapshot) => void;

  addItemToActiveScreen: (
    data: WidgetData,
    w?: number,
    h?: number,
    targetPos?: { x: number; y: number }
  ) => boolean;
  updateScreenItem: (screenId: string, itemId: string, patch: Partial<WidgetData>) => void;
  syncWeatherWidgets: (
    patch: Partial<WeatherWidgetData>,
    matchSource?: WeatherWidgetData
  ) => void;
  syncWidgetsByType: <K extends StackChildWidgetData['type']>(
    type: K,
    patch: Partial<Extract<StackChildWidgetData, { type: K }>>
  ) => void;
  resizeScreenItem: (screenId: string, itemId: string, w: number, h: number) => boolean;
  removeScreenItem: (screenId: string, itemId: string) => void;
  replaceScreenItem: (screenId: string, itemId: string, nextData: WidgetData) => boolean;
  moveScreenItemToScreen: (
    fromScreenId: string,
    itemId: string,
    toScreenId: string,
    targetPos?: { x: number; y: number }
  ) => boolean;
  commitGridLayout: (screenId: string, layout: ScreenItem[]) => void;
  mergeBookmarkIntoTarget: (screenId: string, draggedId: string, targetId: string) => void;
  mergeWidgetsIntoStack: (screenId: string, draggedId: string, targetId: string) => void;
  mergeWidgetsIntoStackAcrossScreens: (
    fromScreenId: string,
    draggedId: string,
    toScreenId: string,
    targetId: string
  ) => boolean;
  unstackWidget: (screenId: string, stackItemId: string) => void;
  releaseStackChildToScreen: (screenId: string, stackItemId: string, childIndex: number) => void;
  setStackActiveIndex: (screenId: string, stackItemId: string, index: number) => void;

  updateFolderTitle: (location: 'grid' | 'dock', folderId: string, title: string) => void;
  updateBookmarkInFolder: (
    location: 'grid' | 'dock',
    folderId: string,
    bookmarkId: string,
    patch: Partial<BookmarkData>
  ) => void;
  removeBookmarkFromFolder: (location: 'grid' | 'dock', folderId: string, bookmarkId: string) => void;
  reorderFolderItems: (
    location: 'grid' | 'dock',
    folderId: string,
    fromBookmarkId: string,
    toBookmarkId: string
  ) => void;
  moveBookmarkOutOfFolder: (
    location: 'grid' | 'dock',
    folderId: string,
    bookmarkId: string,
    destination: 'screen' | 'dock',
    targetPos?: { x: number; y: number }
  ) => boolean;

  moveScreenItemToDock: (screenId: string, itemId: string, insertBeforeDockId?: string) => boolean;
  moveScreenBookmarkToDockFolder: (
    screenId: string,
    itemId: string,
    dockFolderId: string
  ) => void;
  moveDockBookmarkToFolder: (
    dockId: string,
    folderId: string,
    targetLocation: 'grid' | 'dock'
  ) => void;
  createFolderWithDockBookmark: (dockId: string, title: string) => void;
  updateDockBookmark: (dockId: string, patch: Partial<BookmarkData>) => void;
  removeDockItem: (dockId: string) => void;
  reorderDock: (fromId: string, toId: string) => void;
  reorderDockToIndex: (fromId: string, toIndex: number) => void;
  moveDockItemToScreen: (
    dockId: string,
    screenId: string,
    targetPos?: { x: number; y: number }
  ) => boolean;
  addBookmarkToDock: (data: BookmarkData | FolderData) => boolean;

  addLibraryItems: (
    entries: Array<{ data: BookmarkData; category?: string }>
  ) => string[];
  addLibraryGroupWithItems: (title: string, items: BookmarkData[]) => string | null;
  updateLibraryItem: (
    id: string,
    patch: { data?: Partial<BookmarkData>; category?: string }
  ) => void;
  removeLibraryItem: (id: string) => AppLibraryItem | null;
  restoreLibraryItems: (items: AppLibraryItem[], group?: AppLibraryGroup) => void;
  renameLibraryGroup: (groupId: string, title: string) => void;
  removeLibraryGroup: (
    groupId: string
  ) => { group: AppLibraryGroup; items: AppLibraryItem[] } | null;
}

export type TodoCreateOptions = Partial<
  Pick<
    TodoItem,
    | 'listId'
    | 'parentId'
    | 'icon'
    | 'color'
    | 'dueDate'
    | 'dueTime'
    | 'flagged'
    | 'priority'
    | 'repeat'
    | 'repeatAnchorDay'
  >
>;

export interface WidgetsSlice {
  addTodo: (title: string, text?: string, options?: TodoCreateOptions) => string;
  editTodo: (id: string, title: string, text?: string) => void;
  updateTodo: (id: string, patch: Partial<Omit<TodoItem, 'id' | 'dateAdded'>>) => void;
  completeTodo: (id: string) => void;
  uncompleteTodo: (id: string) => void;
  removeTodo: (id: string) => void;
  restoreTodos: (items: TodoItem[]) => void;
  restoreTodoHistoryItem: (item: TodoItem) => void;
  removeTodoHistory: (id: string) => void;
  clearTodoHistory: (listId?: string) => void;
  reorderTodos: (fromId: string, toId: string) => void;

  addTodoList: (name: string, color?: string, icon?: TodoListIcon) => string;
  editTodoList: (id: string, patch: Partial<Pick<TodoList, 'name' | 'color' | 'icon'>>) => void;
  removeTodoList: (id: string) => void;
  restoreTodoListSnapshot: (snapshot: {
    list: TodoList;
    originalIndex?: number;
    todoListIds: Array<{ id: string; listId?: string }>;
    historyListIds: Array<{ id: string; listId?: string }>;
    screenWidgets: Array<{
      screenId: string;
      itemId: string;
      stackIndex?: number;
      filterMode?: 'smart' | 'list';
      smartView?: TodoWidgetData['smartView'];
      listId?: string;
    }>;
  }) => void;

  addNote: (text?: string, options?: { folderId?: string; bodyHtml?: string }) => string;
  editNote: (
    id: string,
    text: string,
    bodyHtml?: string,
    attachments?: NoteAttachment[]
  ) => void;
  updateNote: (
    id: string,
    patch: Partial<Pick<NoteItem, 'text' | 'bodyHtml' | 'folderId' | 'pinned' | 'deletedAt' | 'attachments'>>
  ) => void;
  toggleNotePin: (id: string) => void;
  duplicateNote: (id: string) => string;
  moveNoteToFolder: (id: string, folderId: string) => void;
  removeNote: (id: string) => void;
  softDeleteNote: (id: string) => void;
  restoreDeletedNote: (id: string) => void;
  permanentlyDeleteNote: (id: string) => void;
  emptyTrashNotes: () => void;
  restoreNotes: (items: NoteItem[]) => void;

  addNoteFolder: (name: string) => string;
  renameNoteFolder: (id: string, name: string) => void;
  removeNoteFolder: (id: string) => void;
  restoreNoteFolderSnapshot: (snapshot: {
    folder: NoteFolder;
    originalIndex?: number;
    affectedNotes: Array<{ id: string; folderId?: string; deletedAt?: number | null; pinned?: boolean }>;
  }) => void;

  addHabit: (habit: Omit<HabitItem, 'id' | 'createdAt'>) => string;
  editHabit: (id: string, patch: Partial<HabitItem>) => void;
  removeHabit: (id: string) => void;
  restoreHabits: (items: HabitItem[]) => void;
  reorderHabits: (fromId: string, toId: string) => void;
  toggleHabitCheckIn: (id: string, dateKey: string) => void;

  addCountdownItem: (
    item: Omit<CountdownDateItem, 'id' | 'updatedAt'> & { id?: string }
  ) => string;
  updateCountdownItem: (
    id: string,
    patch: Partial<Omit<CountdownDateItem, 'id'>>
  ) => void;
  removeCountdownItem: (id: string) => CountdownDateItem | null;
  restoreCountdownItem: (item: CountdownDateItem, index?: number) => void;
  reorderCountdownItems: (orderedIds: string[]) => void;

  addFinanceLoan: (loan: Omit<FinanceLoanContract, 'id' | 'createdAt' | 'updatedAt'>) => string;
  updateFinanceLoan: (id: string, patch: Partial<Omit<FinanceLoanContract, 'id' | 'createdAt'>>) => void;
  removeFinanceLoan: (id: string) => void;
  toggleFinanceLoanPeriodPaid: (id: string, periodKey: string) => void;

  updateAiQuotaSettings: (patch: Partial<Omit<AiQuotaSettings, 'accounts'>>) => void;
  addAiQuotaAccount: (
    account: Omit<AiQuotaAccountConfig, 'id' | 'order' | 'createdAt' | 'updatedAt'>
  ) => string;
  updateAiQuotaAccount: (
    id: string,
    patch: Partial<Omit<AiQuotaAccountConfig, 'id' | 'createdAt'>>
  ) => void;
  removeAiQuotaAccount: (id: string) => void;
  reorderAiQuotaAccounts: (orderedIds: string[]) => void;

  addSearchHistory: (query: string) => void;
  removeSearchHistory: (query: string) => void;
  clearSearchHistory: () => void;
  recordUsage: (key: string) => void;

  addCalendar: (name: string, color?: CalendarColorId) => string;
  updateCalendar: (
    id: string,
    patch: Partial<
      Pick<
        CalendarGroup,
        | 'name'
        | 'color'
        | 'visible'
        | 'groupName'
        | 'customColorHex'
        | 'description'
        | 'ignoreAlerts'
        | 'isSubscription'
        | 'subscriptionUrl'
        | 'lastSyncedAt'
        | 'updatedAt'
      >
    >
  ) => void;
  removeCalendar: (id: string) => void;
  restoreCalendarSnapshot: (snapshot: {
    calendar: CalendarGroup;
    originalIndex: number;
    events: CalendarEvent[];
  }) => void;
  addCalendarEvent: (input: Omit<CalendarEvent, 'id' | 'createdAt'>) => string;
  updateCalendarEvent: (
    id: string,
    patch: Partial<Omit<CalendarEvent, 'id' | 'createdAt'>>
  ) => void;
  removeCalendarEvent: (id: string) => void;
  restoreCalendarEvents: (items: CalendarEvent[]) => void;
  importCalendarEvents: (inputs: Omit<CalendarEvent, 'id' | 'createdAt'>[]) => number;
  updateCalendarPrefs: (patch: Partial<CalendarPrefs>) => void;

  addWeatherCity: (input: Omit<SavedWeatherCity, 'id'>) => string;
  removeWeatherCity: (id: string) => void;
  updateWeatherCityCache: (locationId: string, cached: WeatherSnapshot, coord?: string) => void;
  reorderWeatherCities: (fromId: string, toId: string) => void;

  addWorldClockCity: (slot: WorldClockSlot) => boolean;
  removeWorldClockCity: (cityId: string) => void;
  removeWorldClockCities: (cityIds: string[]) => void;
  setWorldClockCities: (cities: WorldClockSlot[]) => void;
  reorderWorldClockCities: (fromCityId: string, toCityId: string) => void;
}

export interface SettingsSlice {
  hydrated: boolean;
  editMode: boolean;
  openModalCount: number;

  hydrate: () => Promise<void>;
  setEditMode: (active: boolean) => void;
  registerModal: () => void;
  unregisterModal: () => void;

  updateSettings: (patch: Partial<AppSettings>) => void;
  updateAiSettings: (patch: Partial<AiSettings>) => void;
  exportBackupJSON: (
    options?: boolean | { includeImages?: boolean; includeApiKey?: boolean }
  ) => Promise<string>;
  importBackupJSON: (raw: string) => Promise<boolean>;
  resetDesktopLayout: () => void;
  resetAllData: () => Promise<void>;
}

export type AppStore = Omit<
  PersistedState,
  | 'todoLists'
  | 'searchHistory'
  | 'usageStats'
  | 'calendars'
  | 'calendarEvents'
  | 'calendarPrefs'
  | 'weatherCities'
  | 'worldClockCities'
  | 'libraryItems'
  | 'libraryGroups'
  | 'noteFolders'
  | 'aiQuota'
> & {
  todoLists: TodoList[];
  searchHistory: string[];
  usageStats: UsageStatsMap;
  calendars: CalendarGroup[];
  calendarEvents: CalendarEvent[];
  calendarPrefs: CalendarPrefs;
  weatherCities: SavedWeatherCity[];
  worldClockCities: WorldClockSlot[];
  libraryItems: AppLibraryItem[];
  libraryGroups: AppLibraryGroup[];
  noteFolders: NoteFolder[];
  aiQuota: AiQuotaSettings;
} & DesktopSlice &
  WidgetsSlice &
  SettingsSlice;

export type StoreSet = (
  partial: Partial<AppStore> | ((state: AppStore) => Partial<AppStore>)
) => void;
export type StoreGet = () => AppStore;
export type CommitFn = (updater: (state: AppStore) => Partial<AppStore>) => void;
