import type { PersistedState } from '../../types';
import {
  clearAllImagesFromDB,
  clearPersistedState,
  clearWidgetSnapshots,
  getAllImagesFromDB,
  loadPersistedState,
  saveImageToDB,
} from '../../platform/storage';
import { clearAiSessions } from '../../platform/aiSessions';
import {
  clearSmartRotateData,
  hydrateSmartRotateStorage,
} from '../../platform/smartRotateStorage';
import {
  createDefaultState,
  flushPendingPersistAsync,
  migrateAndNormalizePersistedState,
  normalizePersistedState,
} from './persistence';
import type { CommitFn, SettingsSlice, StoreGet, StoreSet } from './types';

let hydratePromise: Promise<void> | null = null;

export function createSettingsSlice(
  set: StoreSet,
  get: StoreGet,
  commit: CommitFn,
  initialHydrated: boolean
): SettingsSlice {
  return {
    hydrated: initialHydrated,
    editMode: false,
    openModalCount: 0,
    screensaverActive: false,

    hydrate: async () => {
      if (get().hydrated) return;
      if (!hydratePromise) {
        hydratePromise = Promise.all([
          loadPersistedState<PersistedState>(),
          hydrateSmartRotateStorage(),
        ])
          .then(([saved]) => {
            set({ ...normalizePersistedState(saved), hydrated: true });
          })
          .finally(() => {
            hydratePromise = null;
          });
      }
      return hydratePromise;
    },

    setEditMode: (active) => set({ editMode: active }),
    registerModal: () => set((s) => ({ openModalCount: s.openModalCount + 1 })),
    unregisterModal: () =>
      set((s) => ({ openModalCount: Math.max(0, s.openModalCount - 1) })),
    setScreensaverActive: (active) => set({ screensaverActive: active }),

    updateSettings: (patch) =>
      commit((s) => ({
        settings: { ...s.settings, ...patch },
      })),

    updateScreenSaverSettings: (patch) =>
      commit((s) => ({
        settings: {
          ...s.settings,
          screenSaver: { ...s.settings.screenSaver, ...patch },
        },
      })),

    updateAiSettings: (patch) =>
      commit((s) => ({
        settings: {
          ...s.settings,
          ai: {
            baseUrl: s.settings.ai?.baseUrl ?? 'https://api.openai.com/v1',
            apiKey: s.settings.ai?.apiKey ?? '',
            model: s.settings.ai?.model ?? 'gpt-4o-mini',
            ...patch,
          },
        },
      })),

    exportBackupJSON: async (options = true) => {
      const includeImages =
        typeof options === 'boolean' ? options : (options.includeImages ?? true);
      const includeApiKey =
        typeof options === 'boolean' ? false : (options.includeApiKey ?? false);

      const s = get();
      const images = includeImages ? await getAllImagesFromDB() : {};
      const sanitizedSettings = {
        ...s.settings,
        ...(s.settings.ai
          ? {
              ai: {
                ...s.settings.ai,
                // 默认剔除明文密钥，防止配置导出文件泄露凭据
                apiKey: includeApiKey ? s.settings.ai.apiKey : '',
              },
            }
          : {}),
      };
      const payload = {
        exportedAt: new Date().toISOString(),
        state: {
          version: s.version,
          screens: s.screens,
          activeScreenId: s.activeScreenId,
          dock: s.dock,
          todos: s.todos,
          todosHistory: s.todosHistory,
          todoLists: s.todoLists,
          notes: s.notes,
          habits: s.habits,
          calendars: s.calendars,
          calendarEvents: s.calendarEvents,
          calendarPrefs: s.calendarPrefs,
          searchHistory: s.searchHistory,
          weatherCities: s.weatherCities,
          settings: sanitizedSettings,
        },
        images,
      };
      return JSON.stringify(payload, null, 2);
    },

    importBackupJSON: async (raw: string) => {
      try {
        const parsed = JSON.parse(raw);
        const state: PersistedState | undefined = parsed?.state ?? parsed;
        if (!state || !Array.isArray(state.screens) || state.screens.length === 0) {
          return false;
        }
        if (parsed?.images && typeof parsed.images === 'object') {
          for (const [id, dataUrl] of Object.entries(parsed.images)) {
            if (typeof dataUrl === 'string') {
              await saveImageToDB(id, dataUrl);
            }
          }
        }
        const normalized = migrateAndNormalizePersistedState(state);
        if (!normalized) {
          return false;
        }
        const existingApiKey = get().settings.ai?.apiKey ?? '';
        if (normalized.settings.ai && !normalized.settings.ai.apiKey && existingApiKey) {
          normalized.settings.ai.apiKey = existingApiKey;
        }
        commit(() => normalized);
        return true;
      } catch {
        return false;
      }
    },

    resetDesktopLayout: () => {
      const defaults = createDefaultState();
      commit(() => ({
        screens: defaults.screens,
        activeScreenId: defaults.activeScreenId,
        dock: defaults.dock,
      }));
    },

    resetAllData: async () => {
      const defaults = createDefaultState();
      await clearAllImagesFromDB();
      await clearPersistedState();
      await clearSmartRotateData();
      await clearAiSessions();
      clearWidgetSnapshots();
      commit(() => defaults);
      await flushPendingPersistAsync();
    },
  };
}
