import type { PersistedState } from '../../types';
import {
  getAllImagesFromDB,
  loadPersistedState,
  saveImageToDB,
} from '../../platform/storage';
import {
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
        hydratePromise = loadPersistedState<PersistedState>()
          .then((saved) => {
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

    exportBackupJSON: async (includeImages = true) => {
      const s = get();
      const images = includeImages ? await getAllImagesFromDB() : {};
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
          loadedImages: s.loadedImages,
          settings: s.settings,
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
        commit(() => normalized);
        return true;
      } catch {
        return false;
      }
    },
  };
}
