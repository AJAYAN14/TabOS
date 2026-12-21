import type { BookmarkData, DockItem, PersistedState, Screen, TodoList, WidgetData } from '../../types';
import { createDefaultTodoLists, normalizeTodoLists, resolveTodoAppearance } from '../../engine/todo';
import {
  DEFAULT_DOCK_ITEMS,
  DEFAULT_NOTES,
  DEFAULT_SCREENS,
} from '../../data/defaultState';
import {
  deleteImageFromDB,
  isStoredMediaKey,
  savePersistedState,
} from '../../platform/storage';
import { evictStoredImageCache } from '../../hooks/useStoredImage';
import type { AppStore } from './types';

export const DOCK_MAX_LENGTH = 14;
export const MAX_SEARCH_HISTORY = 8;
export const CURRENT_SCHEMA_VERSION = 6;

export function normalizeSearchHistory(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
    if (result.length >= MAX_SEARCH_HISTORY) break;
  }
  return result;
}

const BUILTIN_ICON_BG_UPDATES: Record<string, string> = {
  './static/images/bookmarks/iqiyi.svg': '#42bc56',
  './static/images/bookmarks/github.svg': '#040000',
};

function normalizeBookmarkData(data: BookmarkData): BookmarkData {
  if (!data.icon) return data;
  const targetBg = BUILTIN_ICON_BG_UPDATES[data.icon];
  if (!targetBg) return data;
  const currentBg = data.iconBg?.trim().toLowerCase();
  if (currentBg && currentBg !== '#ffffff' && currentBg !== '#fff') {
    return data;
  }
  return { ...data, iconBg: targetBg };
}

function normalizeWidgetIconBg<T extends WidgetData>(data: T): T {
  if (!data || typeof data !== 'object') return data;
  if (data.type === 'todo') {
    const appearance = resolveTodoAppearance(data);
    if (data.appearance !== appearance) {
      return { ...data, appearance } as T;
    }
    return data;
  }
  if (data.type === 'bookmark') {
    return normalizeBookmarkData(data) as T;
  }
  if (data.type === 'folder' && Array.isArray(data.items)) {
    return {
      ...data,
      items: data.items.map((sub) =>
        sub?.data?.type === 'bookmark' ? { ...sub, data: normalizeBookmarkData(sub.data) } : sub
      ),
    } as T;
  }
  if (data.type === 'stack' && Array.isArray(data.items)) {
    return {
      ...data,
      items: data.items.map((sub) => normalizeWidgetIconBg(sub)),
    } as T;
  }
  return data;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function createDefaultState(): PersistedState & {
  todoLists: TodoList[];
  searchHistory: string[];
} {
  return {
    version: CURRENT_SCHEMA_VERSION,
    activeScreenId: DEFAULT_SCREENS[0].id,
    screens: structuredClone(DEFAULT_SCREENS),
    dock: structuredClone(DEFAULT_DOCK_ITEMS),
    todos: [],
    todosHistory: [],
    todoLists: createDefaultTodoLists('zh-CN'),
    notes: structuredClone(DEFAULT_NOTES),
    habits: [],
    loadedImages: [],
    searchHistory: [],
    settings: {
      background: {
        type: 'preset',
        src: 'bg-1',
      },
      backgroundBlur: 0,
      fontColor: '#FFFFFF',
      clockWidgetFontColor: '#FFFFFF',
      timeFormat: 24,
      openCase: 'current',
      lang: 'zh-CN',
      theme: 'light',
      iconStyle: 'default',
      iconTintColor: '#007aff',
      dockAutoHide: false,
      dockOpacity: 0.55,
      dockBottomOffset: 3,
      changeLogChecked: true,
      screenSaver: {
        enabled: false,
        delaySec: 20,
        style: 'digital',
        fontColor: '#FFFFFF',
      },
      ai: {
        baseUrl: 'https://api.openai.com/v1',
        apiKey: '',
        model: 'gpt-4o-mini',
      },
    },
  };
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingPayload: PersistedState | null = null;

function buildPersistPayload(state: AppStore): PersistedState {
  return {
    version: state.version,
    screens: state.screens,
    activeScreenId: state.activeScreenId,
    dock: state.dock,
    todos: state.todos,
    todosHistory: state.todosHistory,
    todoLists: state.todoLists,
    notes: state.notes,
    habits: state.habits,
    loadedImages: state.loadedImages,
    searchHistory: state.searchHistory,
    settings: state.settings,
  };
}

export async function flushPendingPersistAsync(): Promise<void> {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (pendingPayload) {
    const payload = pendingPayload;
    pendingPayload = null;
    await savePersistedState(payload);
  }
}

export function flushPendingPersist(): void {
  void flushPendingPersistAsync();
}

export function schedulePersist(state: AppStore): void {
  if (!state.hydrated) return;
  pendingPayload = buildPersistPayload(state);
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    flushPendingPersist();
  }, 180);
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', flushPendingPersist);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushPendingPersist();
    }
  });
}

export function dissolveFolderIfSingle(
  screens: Screen[],
  dock: DockItem[],
  location: 'grid' | 'dock',
  folderId: string
): { screens: Screen[]; dock: DockItem[] } {
  if (location === 'dock') {
    return {
      screens,
      dock: dock.flatMap((d) => {
        if (d.id !== folderId || d.data.type !== 'folder') return [d];
        if (d.data.items.length === 0) return [];
        if (d.data.items.length === 1) {
          return [{ id: d.id, data: d.data.items[0].data }];
        }
        return [d];
      }),
    };
  }

  return {
    dock,
    screens: screens.map((sc) => ({
      ...sc,
      layout: sc.layout.flatMap((it) => {
        if (it.id !== folderId || it.data.type !== 'folder') return [it];
        if (it.data.items.length === 0) return [];
        if (it.data.items.length === 1) {
          return [{ ...it, data: it.data.items[0].data }];
        }
        return [it];
      }),
    })),
  };
}

export function cleanupEmptyScreens(
  screens: Screen[],
  activeScreenId: string
): { screens: Screen[]; activeScreenId: string } {
  if (screens.length <= 1) return { screens, activeScreenId };
  const activeIdx = Math.max(0, screens.findIndex((s) => s.id === activeScreenId));
  const filtered = screens.filter((s) => s.layout.length > 0);
  if (filtered.length === 0) {
    return { screens: [screens[0]], activeScreenId: screens[0].id };
  }
  const stillExists = filtered.some((s) => s.id === activeScreenId);
  const nextActive = stillExists
    ? activeScreenId
    : filtered[Math.min(activeIdx, filtered.length - 1)].id;
  return { screens: filtered, activeScreenId: nextActive };
}

export const defaultStateSnapshot = createDefaultState();

type StateMigration = (raw: Record<string, unknown>) => Record<string, unknown>;

const STATE_MIGRATIONS: Record<number, StateMigration> = {};

function runStateMigrations(raw: Record<string, unknown>): Record<string, unknown> {
  const parsedVersion =
    typeof raw.version === 'number' && Number.isFinite(raw.version)
      ? Math.floor(raw.version)
      : CURRENT_SCHEMA_VERSION;
  let current: Record<string, unknown> = { ...raw };
  for (let v = parsedVersion; v < CURRENT_SCHEMA_VERSION; v++) {
    const migrate = STATE_MIGRATIONS[v];
    if (migrate) {
      current = migrate(current);
    }
    current.version = v + 1;
  }
  return current;
}

export function migrateAndNormalizePersistedState(
  raw: unknown
): (PersistedState & { todoLists: TodoList[]; searchHistory: string[] }) | null {
  if (!raw || typeof raw !== 'object') return null;
  const migrated = runStateMigrations(raw as Record<string, unknown>) as Partial<PersistedState>;
  if (!Array.isArray(migrated.screens) || migrated.screens.length === 0) {
    return null;
  }

  const sanitizedScreens = migrated.screens.map((sc) => ({
    ...sc,
    layout: Array.isArray(sc.layout)
      ? sc.layout
          .filter((it) => (it.data as { type?: string })?.type !== 'chatgpt')
          .map((it) => ({ ...it, data: normalizeWidgetIconBg(it.data) }))
      : [],
  }));
  const validActiveId = sanitizedScreens.some((sc) => sc.id === migrated.activeScreenId)
    ? (migrated.activeScreenId as string)
    : sanitizedScreens[0].id;
  const cleaned = cleanupEmptyScreens(sanitizedScreens, validActiveId);
  const sanitizedNotes = Array.isArray(migrated.notes)
    ? migrated.notes.filter(
        (n) =>
          !(
            (n.id === 'default-note-1' && n.text.startsWith('We get used, that normally')) ||
            (n.id === 'default-note-2' && n.text.startsWith('Tabrr is a unique start page'))
          )
      )
    : [];

  const lang = migrated.settings?.lang === 'en' ? 'en' : 'zh-CN';
  const normalizedTodoLists = normalizeTodoLists(migrated.todoLists, lang);

  return {
    ...defaultStateSnapshot,
    ...migrated,
    version: CURRENT_SCHEMA_VERSION,
    screens: cleaned.screens,
    activeScreenId: cleaned.activeScreenId,
    dock: Array.isArray(migrated.dock)
      ? migrated.dock.map((d) => ({ ...d, data: normalizeWidgetIconBg(d.data) }))
      : [],
    todos: Array.isArray(migrated.todos) ? migrated.todos : [],
    todosHistory: Array.isArray(migrated.todosHistory) ? migrated.todosHistory : [],
    todoLists: normalizedTodoLists,
    notes: sanitizedNotes,
    habits: Array.isArray(migrated.habits) ? migrated.habits : [],
    loadedImages: Array.isArray(migrated.loadedImages) ? migrated.loadedImages : [],
    searchHistory: normalizeSearchHistory(migrated.searchHistory),
    settings: {
      ...defaultStateSnapshot.settings,
      ...(migrated.settings || {}),
      iconStyle:
        migrated.settings?.iconStyle === 'dark' ||
        migrated.settings?.iconStyle === 'clear' ||
        migrated.settings?.iconStyle === 'tinted'
          ? migrated.settings.iconStyle
          : 'default',
      iconTintColor:
        typeof migrated.settings?.iconTintColor === 'string' &&
        migrated.settings.iconTintColor.trim()
          ? migrated.settings.iconTintColor
          : '#007aff',
      dockAutoHide: Boolean(migrated.settings?.dockAutoHide),
      dockOpacity:
        typeof migrated.settings?.dockOpacity === 'number' &&
        Number.isFinite(migrated.settings.dockOpacity)
          ? Math.min(1, Math.max(0.25, migrated.settings.dockOpacity))
          : 0.55,
      dockBottomOffset:
        typeof migrated.settings?.dockBottomOffset === 'number' &&
        Number.isFinite(migrated.settings.dockBottomOffset)
          ? Math.min(6, Math.max(1, migrated.settings.dockBottomOffset))
          : 3,
      background: (() => {
        const mergedBg = {
          ...defaultStateSnapshot.settings.background,
          ...(migrated.settings?.background || {}),
        };
        if (mergedBg.type === 'unsplash' && !mergedBg.src && !mergedBg.unsplashMeta?.rawUrl) {
          return {
            ...mergedBg,
            type: 'preset' as const,
            src: defaultStateSnapshot.settings.background.src,
          };
        }
        return mergedBg;
      })(),
      screenSaver: {
        ...defaultStateSnapshot.settings.screenSaver,
        ...(migrated.settings?.screenSaver || {}),
      },
      ai: {
        baseUrl:
          typeof migrated.settings?.ai?.baseUrl === 'string' &&
          migrated.settings.ai.baseUrl.trim()
            ? migrated.settings.ai.baseUrl.trim()
            : 'https://api.openai.com/v1',
        apiKey:
          typeof migrated.settings?.ai?.apiKey === 'string'
            ? migrated.settings.ai.apiKey
            : '',
        model:
          typeof migrated.settings?.ai?.model === 'string' &&
          migrated.settings.ai.model.trim()
            ? migrated.settings.ai.model.trim()
            : 'gpt-4o-mini',
      },
    },
  };
}

export function normalizePersistedState(
  saved: PersistedState | null
): PersistedState & { todoLists: TodoList[]; searchHistory: string[] } {
  return migrateAndNormalizePersistedState(saved) ?? createDefaultState();
}

function collectReferencedMediaIds(
  state: Pick<PersistedState, 'screens' | 'dock' | 'loadedImages' | 'settings'>
): Set<string> {
  const ids = new Set<string>();
  const addIfStored = (id?: string | null) => {
    if (isStoredMediaKey(id)) ids.add(id);
  };

  if (state.settings.background.type === 'custom') {
    addIfStored(state.settings.background.src);
  }

  for (const img of state.loadedImages) {
    addIfStored(img.imageId);
  }

  for (const sc of state.screens) {
    for (const item of sc.layout) {
      if (item.data.type === 'bookmark') {
        addIfStored(item.data.previewImageId);
      } else if (item.data.type === 'folder') {
        for (const sub of item.data.items) {
          addIfStored(sub.data.previewImageId);
        }
      } else if (item.data.type === 'image') {
        addIfStored(item.data.imageId);
      } else if (item.data.type === 'stack' && Array.isArray(item.data.items)) {
        for (const sub of item.data.items) {
          if (sub.type === 'image') {
            addIfStored(sub.imageId);
          }
        }
      }
    }
  }

  for (const d of state.dock) {
    if (d.data.type === 'bookmark') {
      addIfStored(d.data.previewImageId);
    } else if (d.data.type === 'folder') {
      for (const sub of d.data.items) {
        addIfStored(sub.data.previewImageId);
      }
    }
  }

  return ids;
}

export function cleanupOrphanedMedia(prev: AppStore, next: AppStore): void {
  const prevIds = collectReferencedMediaIds(prev);
  if (prevIds.size === 0) return;
  const nextIds = collectReferencedMediaIds(next);
  for (const id of prevIds) {
    if (!nextIds.has(id)) {
      evictStoredImageCache(id);
      void deleteImageFromDB(id);
    }
  }
}
