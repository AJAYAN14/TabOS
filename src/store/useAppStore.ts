import { create } from 'zustand';
import type { PersistedState } from '../types';
import {
  isExtensionStorageAvailable,
  loadPersistedStateSync,
} from '../platform/storage';
import {
  DOCK_MAX_LENGTH,
  SCREEN_SWITCH_PERSIST_DELAY_MS,
  cleanupOrphanedMedia,
  createDefaultState,
  defaultStateSnapshot,
  flushPendingPersist,
  migrateAndNormalizePersistedState,
  normalizePersistedState,
  schedulePersist,
  uid,
} from './slices/persistence';
import { createDesktopSlice } from './slices/desktopSlice';
import { createWidgetsSlice } from './slices/widgetsSlice';
import { createSettingsSlice } from './slices/settingsSlice';
import type { AppStore } from './slices/types';

export {
  DOCK_MAX_LENGTH,
  createDefaultState,
  flushPendingPersist,
  migrateAndNormalizePersistedState,
  normalizePersistedState,
  uid,
};

const canSyncHydrate = !isExtensionStorageAvailable();
const initialState = canSyncHydrate
  ? normalizePersistedState(loadPersistedStateSync<PersistedState>())
  : defaultStateSnapshot;

export const useAppStore = create<AppStore>((set, get) => {
  const commit = (updater: (s: AppStore) => Partial<AppStore>) => {
    set((s) => {
      const patch = updater(s);
      const keys = Object.keys(patch);
      if (keys.length === 0) {
        return patch;
      }
      const onlyActiveScreen = keys.length === 1 && keys[0] === 'activeScreenId';
      if (onlyActiveScreen && patch.activeScreenId === s.activeScreenId) {
        return {};
      }
      const next = { ...s, ...patch };
      if (
        patch.screens !== undefined ||
        patch.dock !== undefined ||
        patch.libraryItems !== undefined ||
        patch.notes !== undefined ||
        patch.settings !== undefined
      ) {
        cleanupOrphanedMedia(s, next, get);
      }
      schedulePersist(next, onlyActiveScreen ? SCREEN_SWITCH_PERSIST_DELAY_MS : undefined);
      return patch;
    });
  };

  return {
    ...initialState,
    ...createSettingsSlice(set, get, commit, canSyncHydrate),
    ...createDesktopSlice(commit, get),
    ...createWidgetsSlice(commit),
  };
});
