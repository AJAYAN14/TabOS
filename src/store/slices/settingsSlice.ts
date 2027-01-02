import type { PersistedState, WorldClockSlot } from '../../types';
import {
  clearAllImagesFromDB,
  clearPersistedState,
  clearWidgetSnapshots,
  getAllImagesFromDB,
  loadAuxData,
  loadPersistedState,
  saveImageToDB,
} from '../../platform/storage';
import {
  WORLD_CLOCK_STORAGE_KEY,
  normalizeWorldClockCities,
} from '../../engine/worldClock';
import { clearAiSessions } from '../../platform/aiSessions';
import { clearAllMailTokens } from '../../platform/mail/tokenStore';
import {
  clearSmartRotateData,
  collectActiveStackIds,
  hydrateSmartRotateStorage,
  pruneOrphanStackRuntime,
} from '../../platform/smartRotateStorage';
import {
  createDefaultState,
  flushPendingPersistAsync,
  migrateAndNormalizePersistedState,
  normalizeAiSettings,
  normalizePersistedState,
} from './persistence';
import type { CommitFn, SettingsSlice, StoreGet, StoreSet } from './types';

let hydratePromise: Promise<void> | null = null;
let auxHydrated = false;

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

    hydrate: async () => {
      if (get().hydrated) {
        if (!auxHydrated) {
          auxHydrated = true;
          const [, legacyWorldClockCities] = await Promise.all([
            hydrateSmartRotateStorage(),
            loadAuxData<WorldClockSlot[]>(WORLD_CLOCK_STORAGE_KEY),
          ]);
          const currentCities = get().worldClockCities;
          if (
            (!Array.isArray(currentCities) || currentCities.length === 0) &&
            Array.isArray(legacyWorldClockCities) &&
            legacyWorldClockCities.length > 0
          ) {
            const migratedCities = normalizeWorldClockCities(legacyWorldClockCities);
            if (migratedCities.length > 0) {
              set({ worldClockCities: migratedCities });
            }
          }
          pruneOrphanStackRuntime(collectActiveStackIds(get().screens));
        }
        return;
      }
      if (!hydratePromise) {
        hydratePromise = Promise.all([
          loadPersistedState<PersistedState>(),
          hydrateSmartRotateStorage(),
          loadAuxData<WorldClockSlot[]>(WORLD_CLOCK_STORAGE_KEY),
        ])
          .then(([saved, , legacyWorldClockCities]) => {
            const normalized = normalizePersistedState(saved);
            const hasSavedWorldClock = Array.isArray(saved?.worldClockCities);
            if (!hasSavedWorldClock && Array.isArray(legacyWorldClockCities) && legacyWorldClockCities.length > 0) {
              const migratedCities = normalizeWorldClockCities(legacyWorldClockCities);
              if (migratedCities.length > 0) {
                normalized.worldClockCities = migratedCities;
              }
            }
            auxHydrated = true;
            set({ ...normalized, hydrated: true });
            pruneOrphanStackRuntime(collectActiveStackIds(normalized.screens));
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

    updateSettings: (patch) =>
      commit((s) => ({
        settings: { ...s.settings, ...patch },
      })),

    updateAiSettings: (patch) =>
      commit((s) => {
        const current = normalizeAiSettings(s.settings.ai);
        const merged = {
          ...current,
          ...patch,
        };
        // 若仅更新单字段且未显式传入 configs，则同步回写当前激活配置项
        if (!patch.configs && current.configs && current.configs.length > 0 && current.activeConfigId) {
          const activeId = patch.activeConfigId ?? current.activeConfigId;
          merged.configs = current.configs.map((item) =>
            item.id === activeId
              ? {
                  ...item,
                  ...(patch.platform !== undefined ? { platform: patch.platform } : {}),
                  ...(patch.baseUrl !== undefined ? { baseUrl: patch.baseUrl } : {}),
                  ...(patch.apiKey !== undefined ? { apiKey: patch.apiKey } : {}),
                  ...(patch.model !== undefined ? { model: patch.model } : {}),
                }
              : item
          );
          merged.activeConfigId = activeId;
        }
        return {
          settings: {
            ...s.settings,
            ai: normalizeAiSettings(merged),
          },
        };
      }),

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
                ...(Array.isArray(s.settings.ai.configs)
                  ? {
                      configs: s.settings.ai.configs.map((cfg) => ({
                        ...cfg,
                        apiKey: includeApiKey ? cfg.apiKey : '',
                      })),
                    }
                  : {}),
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
          noteFolders: s.noteFolders,
          habits: s.habits,
          countdownItems: s.countdownItems,
          financeLoans: s.financeLoans,
          calendars: s.calendars,
          calendarEvents: s.calendarEvents,
          calendarPrefs: s.calendarPrefs,
          searchHistory: s.searchHistory,
          usageStats: s.usageStats,
          weatherCities: s.weatherCities,
          worldClockCities: s.worldClockCities,
          libraryItems: s.libraryItems,
          libraryGroups: s.libraryGroups,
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
        const existingAi = get().settings.ai;
        const existingApiKey = existingAi?.apiKey ?? '';
        const existingKeyMap = new Map<string, string>();
        for (const cfg of existingAi?.configs ?? []) {
          if (cfg.apiKey) existingKeyMap.set(cfg.id, cfg.apiKey);
        }
        if (normalized.settings.ai) {
          const restoredConfigs = (normalized.settings.ai.configs ?? []).map((cfg) => ({
            ...cfg,
            apiKey: cfg.apiKey || existingKeyMap.get(cfg.id) || '',
          }));
          normalized.settings.ai = normalizeAiSettings({
            ...normalized.settings.ai,
            apiKey: normalized.settings.ai.apiKey || existingApiKey,
            configs: restoredConfigs,
          });
        }
        commit(() => normalized);
        pruneOrphanStackRuntime(collectActiveStackIds(normalized.screens));
        return true;
      } catch {
        return false;
      }
    },

    resetDesktopLayout: () => {
      const defaults = createDefaultState(get().settings.lang);
      commit(() => ({
        screens: defaults.screens,
        activeScreenId: defaults.activeScreenId,
        dock: defaults.dock,
      }));
      pruneOrphanStackRuntime(collectActiveStackIds(defaults.screens));
    },

    resetAllData: async () => {
      const defaults = createDefaultState(get().settings.lang);
      await clearAllImagesFromDB();
      await clearPersistedState();
      await clearSmartRotateData();
      await clearAiSessions();
      await clearAllMailTokens();
      clearWidgetSnapshots();
      commit(() => defaults);
      await flushPendingPersistAsync();
    },
  };
}
