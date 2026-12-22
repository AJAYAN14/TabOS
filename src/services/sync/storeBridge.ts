import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import type { PersistedState } from '../../types';
import { loadAuxData, saveAuxData } from '../../platform/storage';
import { useAppStore } from '../../store/useAppStore';
import { useSyncStore } from '../../store/useSyncStore';
import { useToastStore } from '../../store/useToastStore';
import { getSupabaseClient } from '../supabase/client';
import {
  consumeOAuthCallbackFromUrl,
  fetchUserProfile,
  getAuthoritativeUserSummary,
  getUserSummaryFromSession,
} from '../supabase/authService';
import type {
  CloudStateSnapshot,
  UpsertStateRpcResult,
} from '../supabase/types';
import { schedulePersist } from '../../store/slices/persistence';
import {
  TabosSyncEngine,
  type ConflictResolutionStrategy,
  type PersistedSyncMeta,
  type SyncTransport,
} from './syncEngine';

const DEVICE_ID_STORAGE_KEY = 'tabos_sync_device_id_v1';
const SYNC_META_STORAGE_PREFIX = 'tabos_sync_meta_v1:';

async function loadPersistedSyncMeta(userId: string): Promise<PersistedSyncMeta | null> {
  const raw = await loadAuxData<unknown>(`${SYNC_META_STORAGE_PREFIX}${userId}`);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const candidate = raw as Partial<PersistedSyncMeta>;
  if (
    typeof candidate.lastSyncedRevision !== 'number' ||
    !Number.isFinite(candidate.lastSyncedRevision) ||
    candidate.lastSyncedRevision < 1 ||
    typeof candidate.lastSyncedChecksum !== 'string' ||
    !candidate.lastSyncedChecksum
  ) {
    return null;
  }
  return {
    lastSyncedRevision: Math.floor(candidate.lastSyncedRevision),
    lastSyncedChecksum: candidate.lastSyncedChecksum,
    lastSyncedAt: typeof candidate.lastSyncedAt === 'string' ? candidate.lastSyncedAt : '',
    tombstones:
      candidate.tombstones && typeof candidate.tombstones === 'object'
        ? candidate.tombstones
        : {},
  };
}

async function savePersistedSyncMeta(userId: string, meta: PersistedSyncMeta): Promise<void> {
  await saveAuxData(`${SYNC_META_STORAGE_PREFIX}${userId}`, meta);
}

let engineInstance: TabosSyncEngine | null = null;
let initPromise: Promise<void> | null = null;
let applyingRemoteState = false;
let bridgeCleanup: (() => void) | null = null;
let profileLoadSeq = 0;

function mergePreservingCustomProfile(
  sessionUser: ReturnType<typeof getUserSummaryFromSession>
) {
  if (!sessionUser) return null;
  const current = useSyncStore.getState().user;
  if (current && current.id === sessionUser.id) {
    return {
      ...sessionUser,
      displayName: current.displayName || sessionUser.displayName,
      avatarUrl: current.isCustomAvatar ? current.avatarUrl : sessionUser.avatarUrl,
      isCustomAvatar: current.isCustomAvatar ? true : sessionUser.isCustomAvatar,
    };
  }
  return sessionUser;
}

async function syncAuthoritativeProfile(session: { user: import('@supabase/supabase-js').User } | null): Promise<void> {
  if (!session?.user) return;
  const seq = ++profileLoadSeq;
  const userId = session.user.id;
  const profile = await fetchUserProfile(userId);
  if (seq !== profileLoadSeq) return;
  const authoritative = getUserSummaryFromSession(
    session as import('@supabase/supabase-js').Session,
    profile
  );
  if (authoritative) {
    useSyncStore.getState().updateUserIfMatches(userId, authoritative);
  }
}

async function getOrCreateDeviceId(): Promise<string> {
  const existing = await loadAuxData<string>(DEVICE_ID_STORAGE_KEY);
  if (typeof existing === 'string' && existing.trim().length >= 8) {
    return existing;
  }
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  const nextId = `dev_${random}`;
  await saveAuxData(DEVICE_ID_STORAGE_KEY, nextId);
  return nextId;
}

function createSupabaseTransport(): SyncTransport | null {
  const client = getSupabaseClient();
  if (!client) return null;

  return {
    fetchState: async (userId: string) => {
      const { data, error } = await client
        .from('tabos_user_states')
        .select('user_id, schema_version, state_json, revision, device_id, checksum, updated_at')
        .eq('user_id', userId)
        .maybeSingle();

      if (error) {
        throw new Error(error.message);
      }
      return (data as CloudStateSnapshot | null) ?? null;
    },

    upsertState: async (params) => {
      const { data, error } = await client.rpc('tabos_upsert_user_state', {
        p_state_json: params.stateJson,
        p_schema_version: params.schemaVersion,
        p_device_id: params.deviceId,
        p_checksum: params.checksum,
        p_expected_revision: params.expectedRevision,
        p_force: Boolean(params.force),
      });

      if (error) {
        throw new Error(error.message);
      }
      return data as UpsertStateRpcResult;
    },

    subscribe: (userId, onRemoteChange) => {
      const channel = client
        .channel(`tabos_state_${userId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'tabos_user_states',
            filter: `user_id=eq.${userId}`,
          },
          (payload: RealtimePostgresChangesPayload<CloudStateSnapshot>) => {
            if (payload.eventType === 'DELETE') return;
            const nextRow = payload.new;
            if (nextRow && typeof nextRow === 'object' && 'state_json' in nextRow) {
              onRemoteChange(nextRow as CloudStateSnapshot);
            }
          }
        )
        .subscribe();

      return () => {
        void client.removeChannel(channel);
      };
    },
  };
}

function applyRemoteStateToStore(remoteState: PersistedState): void {
  applyingRemoteState = true;
  try {
    useAppStore.setState({
      version: remoteState.version,
      screens: remoteState.screens,
      activeScreenId: remoteState.activeScreenId,
      dock: remoteState.dock,
      todos: remoteState.todos,
      todosHistory: remoteState.todosHistory,
      todoLists: remoteState.todoLists ?? useAppStore.getState().todoLists,
      notes: remoteState.notes,
      habits: remoteState.habits,
      calendars: remoteState.calendars ?? useAppStore.getState().calendars,
      calendarEvents: remoteState.calendarEvents ?? useAppStore.getState().calendarEvents,
      calendarPrefs: remoteState.calendarPrefs ?? useAppStore.getState().calendarPrefs,
      loadedImages: remoteState.loadedImages,
      searchHistory: remoteState.searchHistory ?? useAppStore.getState().searchHistory,
      weatherCities: remoteState.weatherCities ?? useAppStore.getState().weatherCities,
      settings: remoteState.settings,
    });
    schedulePersist(useAppStore.getState());
  } finally {
    applyingRemoteState = false;
  }
}

export async function initSyncBridge(): Promise<void> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const client = getSupabaseClient();
    const transport = createSupabaseTransport();
    if (!client || !transport) {
      useSyncStore.getState().setAuthState('unconfigured', null);
      return;
    }

    const deviceId = await getOrCreateDeviceId();
    useSyncStore.getState().setDeviceId(deviceId);

    const engine = new TabosSyncEngine(
      transport,
      {
        getLocalState: () => {
          const s = useAppStore.getState();
          return {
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
            loadedImages: s.loadedImages,
            searchHistory: s.searchHistory,
            weatherCities: s.weatherCities,
            settings: s.settings,
          };
        },
        applyRemoteState: applyRemoteStateToStore,
        onStatusChange: (status, error) => {
          useSyncStore.getState().setSyncStatus(status, error ?? null);
        },
        onSyncSuccess: (revision, syncedAt) => {
          useSyncStore.getState().setSyncSuccess(revision, syncedAt);
        },
        onConflict: (conflict) => {
          useSyncStore.getState().setPendingConflict(conflict);
        },
        loadSyncMeta: loadPersistedSyncMeta,
        saveSyncMeta: savePersistedSyncMeta,
        onConflictToast: (reason) => {
          const lang = useAppStore.getState().settings.lang;
          const message =
            reason === 'initial_login'
              ? lang === 'en'
                ? 'Cloud data differs from local. Open Settings → Account & Sync to choose.'
                : '云端与本地数据不一致，请前往「设置 → 账户与同步」选择处理方式'
              : lang === 'en'
              ? 'Sync conflict detected. Open Settings → Account & Sync to resolve.'
              : '检测到多端同步冲突，请前往「设置 → 账户与同步」处理';
          useToastStore.getState().showToast({ message, variant: 'default' });
        },
      },
      deviceId
    );
    engineInstance = engine;

    await useAppStore.getState().hydrate();
    const callbackOutcome = await consumeOAuthCallbackFromUrl();
    if (callbackOutcome) {
      useSyncStore.getState().setAuthCallbackError({
        code: callbackOutcome.errorCode,
        message: callbackOutcome.errorMessage,
      });
    }

    const { data: sessionData } = await client.auth.getSession();
    const initialUser = getUserSummaryFromSession(sessionData.session);
    if (initialUser) {
      useSyncStore.getState().setAuthState('signed_in', initialUser);
      void syncAuthoritativeProfile(sessionData.session);
      await engine.start(initialUser.id);
    } else {
      useSyncStore.getState().setAuthState('signed_out', null);
    }

    const { data: authSubscription } = client.auth.onAuthStateChange((_event, session) => {
      const rawNextUser = getUserSummaryFromSession(session);
      if (rawNextUser) {
        const merged = mergePreservingCustomProfile(rawNextUser);
        if (merged) {
          useSyncStore.getState().setAuthState('signed_in', merged);
        }
        void syncAuthoritativeProfile(session);
        void engine.start(rawNextUser.id);
      } else {
        profileLoadSeq += 1;
        engine.stop();
        useSyncStore.getState().resetForSignOut();
      }
    });

    const unsubStore = useAppStore.subscribe((state, prevState) => {
      if (applyingRemoteState || !state.hydrated) return;
      if (
        state.screens !== prevState.screens ||
        state.activeScreenId !== prevState.activeScreenId ||
        state.dock !== prevState.dock ||
        state.todos !== prevState.todos ||
        state.todosHistory !== prevState.todosHistory ||
        state.todoLists !== prevState.todoLists ||
        state.notes !== prevState.notes ||
        state.habits !== prevState.habits ||
        state.calendars !== prevState.calendars ||
        state.calendarEvents !== prevState.calendarEvents ||
        state.calendarPrefs !== prevState.calendarPrefs ||
        state.loadedImages !== prevState.loadedImages ||
        state.searchHistory !== prevState.searchHistory ||
        state.weatherCities !== prevState.weatherCities ||
        state.settings !== prevState.settings
      ) {
        engine.scheduleUpload();
      }
    });

    const onOnline = () => {
      void engine.handleReconnect();
    };
    const onOffline = () => {
      if (useSyncStore.getState().user) {
        useSyncStore.getState().setSyncStatus('offline', null);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void engine.handleReconnect();
      } else if (document.visibilityState === 'hidden') {
        void engine.flushNow();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    bridgeCleanup = () => {
      authSubscription.subscription.unsubscribe();
      unsubStore();
      engine.stop();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  })();

  return initPromise;
}

export async function triggerManualSync(): Promise<void> {
  if (!engineInstance) return;
  await engineInstance.flushNow();
}

export async function resolvePendingSyncConflict(
  strategy: ConflictResolutionStrategy
): Promise<void> {
  if (!engineInstance) return;
  await engineInstance.resolveConflict(strategy);
}

export function setCloudAutoSyncEnabled(enabled: boolean): void {
  useSyncStore.getState().setAutoSyncEnabled(enabled);
  engineInstance?.setAutoSyncEnabled(enabled);
}

export async function refreshCurrentUserProfile(): Promise<void> {
  const currentId = useSyncStore.getState().user?.id;
  if (!currentId) return;
  const seq = ++profileLoadSeq;
  const authoritative = await getAuthoritativeUserSummary();
  if (seq !== profileLoadSeq || !authoritative) return;
  useSyncStore.getState().updateUserIfMatches(currentId, authoritative);
}

export function disposeSyncBridge(): void {
  profileLoadSeq += 1;
  bridgeCleanup?.();
  bridgeCleanup = null;
  engineInstance = null;
  initPromise = null;
}
