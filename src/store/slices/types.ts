import type {
  AppSettings,
  BookmarkData,
  HabitItem,
  LoadedCustomImage,
  PersistedState,
  ScreenItem,
  WidgetData,
} from '../../types';

export interface DesktopSlice {
  setActiveScreen: (screenId: string) => void;
  addScreen: (name?: string) => string;
  removeScreen: (screenId: string) => void;
  removeEmptyScreens: () => void;

  addItemToActiveScreen: (data: WidgetData, w?: number, h?: number) => boolean;
  updateScreenItem: (screenId: string, itemId: string, patch: Partial<WidgetData>) => void;
  removeScreenItem: (screenId: string, itemId: string) => void;
  moveScreenItemToScreen: (
    fromScreenId: string,
    itemId: string,
    toScreenId: string,
    targetPos?: { x: number; y: number }
  ) => boolean;
  commitGridLayout: (screenId: string, layout: ScreenItem[]) => void;
  mergeBookmarkIntoTarget: (screenId: string, draggedId: string, targetId: string) => void;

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
  updateDockBookmark: (dockId: string, patch: Partial<BookmarkData>) => void;
  removeDockItem: (dockId: string) => void;
  reorderDock: (fromId: string, toId: string) => void;
  moveDockItemToScreen: (
    dockId: string,
    screenId: string,
    targetPos?: { x: number; y: number }
  ) => boolean;
}

export interface WidgetsSlice {
  addTodo: (title: string, text?: string) => void;
  editTodo: (id: string, title: string, text?: string) => void;
  completeTodo: (id: string) => void;
  uncompleteTodo: (id: string) => void;
  removeTodo: (id: string) => void;
  reorderTodos: (fromId: string, toId: string) => void;

  addNote: (text?: string) => string;
  editNote: (id: string, text: string) => void;
  removeNote: (id: string) => void;

  addHabit: (habit: Omit<HabitItem, 'id' | 'createdAt'>) => void;
  editHabit: (id: string, patch: Partial<HabitItem>) => void;
  removeHabit: (id: string) => void;
  reorderHabits: (fromId: string, toId: string) => void;

  addLoadedImage: (img: LoadedCustomImage) => void;
  editLoadedImage: (id: string, patch: Partial<LoadedCustomImage>) => void;
  removeLoadedImage: (id: string) => void;
}

export interface SettingsSlice {
  hydrated: boolean;
  editMode: boolean;
  openModalCount: number;
  screensaverActive: boolean;

  hydrate: () => Promise<void>;
  setEditMode: (active: boolean) => void;
  registerModal: () => void;
  unregisterModal: () => void;
  setScreensaverActive: (active: boolean) => void;

  updateSettings: (patch: Partial<AppSettings>) => void;
  updateScreenSaverSettings: (patch: Partial<AppSettings['screenSaver']>) => void;
  exportBackupJSON: (includeImages?: boolean) => Promise<string>;
  importBackupJSON: (raw: string) => Promise<boolean>;
}

export type AppStore = PersistedState & DesktopSlice & WidgetsSlice & SettingsSlice;

export type StoreSet = (
  partial: Partial<AppStore> | ((state: AppStore) => Partial<AppStore>)
) => void;
export type StoreGet = () => AppStore;
export type CommitFn = (updater: (state: AppStore) => Partial<AppStore>) => void;
