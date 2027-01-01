import { isZhLang } from '../../i18n/types';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import type { PersistedState } from '../../types';
import {
  STORAGE_KEY,
  isExtensionStorageAvailable,
  loadAuxData,
  removeAuxData,
  removeAuxDataByPrefix,
  saveAuxData,
} from '../../platform/storage';
import { useAppStore } from '../../store/useAppStore';
import { useSyncStore } from '../../store/useSyncStore';
import { useToastStore } from '../../store/useToastStore';
import {
  SUPABASE_AUTH_STORAGE_KEY,
  armSupabaseUnloadKeepalive,
  getSupabaseClient,
} from '../supabase/client';
import {
  hasLocalSessionHint,
  hasSupabaseSessionMarker,
} from '../supabase/accountPreview';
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
import {
  migrateAndNormalizePersistedState,
  schedulePersist,
} from '../../store/slices/persistence';
import { computeStateChecksum, extractPersistedState } from './stateCodec';
import {
  TabosSyncEngine,
  type ConflictResolutionStrategy,
  type PersistedSyncMeta,
  type SyncTransport,
} from './syncEngine';

const DEVICE_ID_STORAGE_KEY = 'tabos_sync_device_id_v1';
const AUTO_SYNC_STORAGE_KEY = 'tabos_sync_auto_enabled_v1';
const SYNC_META_STORAGE_PREFIX = 'tabos_sync_meta_v1:';

function createTabSessionId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 6)}`;
  return `t_${rand}`;
}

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

export async function clearUserSyncMeta(userId?: string | null): Promise<void> {
  if (userId && userId.trim()) {
    await removeAuxData(`${SYNC_META_STORAGE_PREFIX}${userId.trim()}`);
    return;
  }
  await removeAuxDataByPrefix(SYNC_META_STORAGE_PREFIX);
}

let engineInstance: TabosSyncEngine | null = null;
let initPromise: Promise<void> | null = null;
let applyingRemoteState = false;
let bridgeCleanup: (() => void) | null = null;
let profileLoadSeq = 0;
let bridgeEpoch = 0;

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

function applyStateSnapshotToStore(nextState: PersistedState, shouldPersist: boolean): void {
  applyingRemoteState = true;
  try {
    useAppStore.setState({
      version: nextState.version,
      screens: nextState.screens,
      activeScreenId: nextState.activeScreenId,
      dock: nextState.dock,
      todos: nextState.todos,
      todosHistory: nextState.todosHistory,
      todoLists: nextState.todoLists ?? useAppStore.getState().todoLists,
      notes: nextState.notes,
      noteFolders: nextState.noteFolders ?? useAppStore.getState().noteFolders,
      habits: nextState.habits,
      calendars: nextState.calendars ?? useAppStore.getState().calendars,
      calendarEvents: nextState.calendarEvents ?? useAppStore.getState().calendarEvents,
      calendarPrefs: nextState.calendarPrefs ?? useAppStore.getState().calendarPrefs,
      searchHistory: nextState.searchHistory ?? useAppStore.getState().searchHistory,
      usageStats: nextState.usageStats ?? useAppStore.getState().usageStats,
      weatherCities: nextState.weatherCities ?? useAppStore.getState().weatherCities,
      worldClockCities: nextState.worldClockCities ?? useAppStore.getState().worldClockCities,
      libraryItems: nextState.libraryItems ?? useAppStore.getState().libraryItems,
      libraryGroups: nextState.libraryGroups ?? useAppStore.getState().libraryGroups,
      settings: nextState.settings,
    });
    if (shouldPersist) {
      schedulePersist(useAppStore.getState());
    }
  } finally {
    applyingRemoteState = false;
  }
}

function applyRemoteStateToStore(remoteState: PersistedState): void {
  applyStateSnapshotToStore(remoteState, true);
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

    const myEpoch = ++bridgeEpoch;
    const isStale = () => myEpoch !== bridgeEpoch;
    let boundUserId: string | null = null;
    let activeEngine: TabosSyncEngine | null = null;
    let pendingEngineUserId: string | null | undefined = undefined;

    const applyEngineUser = (nextUserId: string | null, forceStart = false) => {
      if (isStale()) return;
      if (!activeEngine) {
        pendingEngineUserId = nextUserId;
        return;
      }
      if (nextUserId === null) {
        boundUserId = null;
        activeEngine.stop();
        return;
      }
      if (forceStart || nextUserId !== boundUserId) {
        boundUserId = nextUserId;
        void activeEngine.start(nextUserId);
      }
    };

    const metaTask = Promise.all([
      getOrCreateDeviceId(),
      loadAuxData<boolean>(AUTO_SYNC_STORAGE_KEY),
    ]);
    const hydrateTask = useAppStore.getState().hydrate();
    const sessionTask = (async () => {
      const callbackOutcome = await consumeOAuthCallbackFromUrl();
      if (callbackOutcome && !isStale()) {
        useSyncStore.getState().setAuthCallbackError({
          code: callbackOutcome.errorCode,
          message: callbackOutcome.errorMessage,
        });
      }
      return client.auth.getSession();
    })();

    const { data: sessionData } = await sessionTask;
    if (isStale()) return;

    const initialUser = getUserSummaryFromSession(sessionData.session);
    const initialUserId = initialUser?.id ?? null;
    if (initialUser) {
      useSyncStore.getState().setAuthState('signed_in', initialUser);
      void syncAuthoritativeProfile(sessionData.session);
    } else {
      useSyncStore.getState().setAuthState('signed_out', null);
    }

    const { data: authSubscription } = client.auth.onAuthStateChange((event, session) => {
      if (isStale()) return;
      const rawNextUser = getUserSummaryFromSession(session);
      if (event === 'INITIAL_SESSION' && (rawNextUser?.id ?? null) === initialUserId) {
        return;
      }
      if (rawNextUser) {
        const merged = mergePreservingCustomProfile(rawNextUser);
        if (merged) {
          useSyncStore.getState().setAuthState('signed_in', merged);
        }
        void syncAuthoritativeProfile(session);
        applyEngineUser(rawNextUser.id, event === 'SIGNED_IN');
      } else {
        profileLoadSeq += 1;
        useSyncStore.getState().resetForSignOut();
        applyEngineUser(null);
      }
    });

    const handlePeerSignOut = () => {
      if (isStale()) return;
      profileLoadSeq += 1;
      useSyncStore.getState().resetForSignOut();
      applyEngineUser(null);
    };

    const [[deviceId, savedAutoSync]] = await Promise.all([metaTask, hydrateTask]);
    if (isStale()) {
      authSubscription.subscription.unsubscribe();
      return;
    }

    useSyncStore.getState().setDeviceId(deviceId);
    const initialAutoSync = typeof savedAutoSync === 'boolean' ? savedAutoSync : true;
    useSyncStore.getState().setAutoSyncEnabled(initialAutoSync);

    const tabSessionId = createTabSessionId();
    const engine = new TabosSyncEngine(
      transport,
      {
        getLocalState: () => extractPersistedState(useAppStore.getState()),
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
          const isZh = isZhLang(useAppStore.getState().settings.lang);
          const message =
            reason === 'initial_login'
              ? !isZh
                ? 'Cloud data differs from local. Open Settings → Account & Sync to choose.'
                : '云端与本地数据不一致，请前往「设置 → 账户与同步」选择处理方式'
              : !isZh
              ? 'Sync conflict detected. Open Settings → Account & Sync to resolve.'
              : '检测到多端同步冲突，请前往「设置 → 账户与同步」处理';
          useToastStore.getState().showToast({ message, variant: 'default' });
        },
      },
      deviceId,
      tabSessionId
    );
    engine.setAutoSyncEnabled(initialAutoSync);
    engineInstance = engine;
    activeEngine = engine;

    const targetUserId =
      pendingEngineUserId !== undefined ? pendingEngineUserId : initialUserId;
    pendingEngineUserId = undefined;

    const unsubStore = useAppStore.subscribe((state, prevState) => {
      if (applyingRemoteState || !state.hydrated) return;
      if (
        state.screens !== prevState.screens ||
        state.dock !== prevState.dock ||
        state.todos !== prevState.todos ||
        state.todosHistory !== prevState.todosHistory ||
        state.todoLists !== prevState.todoLists ||
        state.notes !== prevState.notes ||
        state.noteFolders !== prevState.noteFolders ||
        state.habits !== prevState.habits ||
        state.calendars !== prevState.calendars ||
        state.calendarEvents !== prevState.calendarEvents ||
        state.calendarPrefs !== prevState.calendarPrefs ||
        state.weatherCities !== prevState.weatherCities ||
        state.worldClockCities !== prevState.worldClockCities ||
        state.libraryItems !== prevState.libraryItems ||
        state.libraryGroups !== prevState.libraryGroups ||
        state.settings !== prevState.settings
      ) {
        engine.scheduleUpload();
      }
    });

    const handleIncomingPeerState = async (incomingRaw: unknown) => {
      if (applyingRemoteState || !useAppStore.getState().hydrated) return;
      const normalized = migrateAndNormalizePersistedState(incomingRaw);
      if (!normalized) return;
      const current = extractPersistedState(useAppStore.getState());
      if (computeStateChecksum(normalized) === computeStateChecksum(current)) {
        return;
      }
      const nextActiveScreenId = normalized.screens.some(
        (sc) => sc.id === current.activeScreenId
      )
        ? current.activeScreenId
        : normalized.activeScreenId;
      const aligned: PersistedState = {
        ...normalized,
        activeScreenId: nextActiveScreenId,
      };
      applyStateSnapshotToStore(aligned, false);
      const activeUid = useSyncStore.getState().user?.id;
      const meta = activeUid ? await loadPersistedSyncMeta(activeUid) : null;
      engine.syncFromLocalPeer(aligned, meta);
    };

    const onWebStorage = (e: StorageEvent) => {
      if (e.key === null) {
        if (!hasLocalSessionHint()) {
          handlePeerSignOut();
        }
        return;
      }
      if (e.key === SUPABASE_AUTH_STORAGE_KEY) {
        if (!hasSupabaseSessionMarker(e.newValue)) {
          handlePeerSignOut();
        }
        return;
      }
      if (e.key === AUTO_SYNC_STORAGE_KEY && e.newValue !== null) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (typeof parsed === 'boolean') {
            useSyncStore.getState().setAutoSyncEnabled(parsed);
            engine.setAutoSyncEnabled(parsed);
          }
        } catch {
          // ignore malformed storage value
        }
        return;
      }
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        void handleIncomingPeerState(JSON.parse(e.newValue));
      } catch {
        // ignore malformed JSON
      }
    };

    const onExtStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string
    ) => {
      if (areaName !== 'local') return;
      if (SUPABASE_AUTH_STORAGE_KEY in changes) {
        if (!hasSupabaseSessionMarker(changes[SUPABASE_AUTH_STORAGE_KEY]?.newValue)) {
          handlePeerSignOut();
        }
      }
      if (changes[AUTO_SYNC_STORAGE_KEY]?.newValue !== undefined) {
        const nextAuto = changes[AUTO_SYNC_STORAGE_KEY].newValue;
        if (typeof nextAuto === 'boolean') {
          useSyncStore.getState().setAutoSyncEnabled(nextAuto);
          engine.setAutoSyncEnabled(nextAuto);
        }
      }
      if (!changes[STORAGE_KEY]?.newValue) return;
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        document.hasFocus()
      ) {
        return;
      }
      void handleIncomingPeerState(changes[STORAGE_KEY].newValue);
    };

    const onOnline = () => {
      void engine.handleReconnect();
    };
    const onOffline = () => {
      if (useSyncStore.getState().user) {
        useSyncStore.getState().setSyncStatus('offline', null);
      }
    };
    const flushWithKeepalive = () => {
      armSupabaseUnloadKeepalive(1500);
      void engine.flushNow();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void engine.handleReconnect();
      } else if (document.visibilityState === 'hidden') {
        flushWithKeepalive();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
      window.addEventListener('pagehide', flushWithKeepalive);
      document.addEventListener('visibilitychange', onVisibilityChange);
      if (isExtensionStorageAvailable() && chrome.storage?.onChanged) {
        chrome.storage.onChanged.addListener(onExtStorageChange);
      } else {
        window.addEventListener('storage', onWebStorage);
      }
    }

    bridgeCleanup = () => {
      bridgeEpoch += 1;
      authSubscription.subscription.unsubscribe();
      unsubStore();
      engine.stop();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
        window.removeEventListener('pagehide', flushWithKeepalive);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        if (isExtensionStorageAvailable() && chrome.storage?.onChanged) {
          chrome.storage.onChanged.removeListener(onExtStorageChange);
        } else {
          window.removeEventListener('storage', onWebStorage);
        }
      }
    };

    if (targetUserId && useSyncStore.getState().user?.id === targetUserId) {
      boundUserId = targetUserId;
      await engine.start(targetUserId);
    } else {
      boundUserId = null;
      engine.stop();
    }
  })().catch((err) => {
    initPromise = null;
    console.error('[TabOS] initSyncBridge failed:', err);
  });

  return initPromise;
}

export async function triggerManualSync(): Promise<void> {
  if (!engineInstance) return;
  await engineInstance.syncNow();
}

export async function resolvePendingSyncConflict(
  strategy: ConflictResolutionStrategy
): Promise<void> {
  if (!engineInstance) return;
  await engineInstance.resolveConflict(strategy);
}

export function setCloudAutoSyncEnabled(enabled: boolean): void {
  useSyncStore.getState().setAutoSyncEnabled(enabled);
  void saveAuxData(AUTO_SYNC_STORAGE_KEY, enabled);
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
  bridgeEpoch += 1;
  profileLoadSeq += 1;
  bridgeCleanup?.();
  bridgeCleanup = null;
  engineInstance = null;
  initPromise = null;
}
