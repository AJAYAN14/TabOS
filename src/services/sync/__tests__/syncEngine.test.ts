import { describe, expect, it, vi } from 'vitest';
import type { PersistedState } from '../../../types';
import { createDefaultState } from '../../../store/slices/persistence';
import type {
  CloudStateSnapshot,
  SyncConflictPayload,
  SyncStatus,
} from '../../supabase/types';
import {
  attachTombstonesForCloud,
  computeStateChecksum,
  extractTombstonesFromRaw,
  serializeStateForCloud,
  type CloudStatePayload,
} from '../stateCodec';
import {
  TabosSyncEngine,
  type PersistedSyncMeta,
  type SyncTransport,
} from '../syncEngine';

function makeSnapshot(
  userId: string,
  state: PersistedState,
  revision: number,
  deviceId: string,
  tombstones = extractTombstonesFromRaw(state)
): CloudStateSnapshot {
  const cloud = serializeStateForCloud(state);
  const payload = attachTombstonesForCloud(cloud, tombstones) as PersistedState;
  return {
    user_id: userId,
    schema_version: cloud.version,
    state_json: payload,
    revision,
    device_id: deviceId,
    checksum: computeStateChecksum(cloud),
    updated_at: '2026-12-22T08:00:00.000Z',
  };
}

function createHarness(options: {
  initialRemote: CloudStateSnapshot | null;
  initialMeta?: PersistedSyncMeta | null;
  online?: boolean;
}) {
  let localState: PersistedState = createDefaultState();
  let remoteHandler: ((snapshot: CloudStateSnapshot) => void) | null = null;
  const statuses: SyncStatus[] = [];
  let conflict: SyncConflictPayload | null = null;
  let lastRevision: number | null = null;
  let savedMeta: PersistedSyncMeta | null = options.initialMeta ?? null;
  let lastUploadedPayload: CloudStatePayload | null = null;

  const transport: SyncTransport = {
    fetchState: vi.fn(async () => options.initialRemote),
    upsertState: vi.fn(async (params) => {
      lastUploadedPayload = params.stateJson;
      return {
        conflict: false,
        snapshot: {
          user_id: 'u_1',
          schema_version: params.schemaVersion,
          state_json: params.stateJson,
          revision: (params.expectedRevision ?? 0) + 1,
          device_id: params.deviceId,
          checksum: params.checksum,
          updated_at: '2026-12-22T08:05:00.000Z',
        },
      };
    }),
    subscribe: vi.fn((_userId, cb) => {
      remoteHandler = cb;
      return () => {
        remoteHandler = null;
      };
    }),
  };

  const engine = new TabosSyncEngine(
    transport,
    {
      getLocalState: () => localState,
      applyRemoteState: (next) => {
        localState = next;
      },
      onStatusChange: (status) => {
        statuses.push(status);
      },
      onSyncSuccess: (revision) => {
        lastRevision = revision;
      },
      onConflict: (next) => {
        conflict = next;
      },
      loadSyncMeta: vi.fn(async () => savedMeta),
      saveSyncMeta: vi.fn(async (_userId, meta) => {
        savedMeta = meta;
      }),
      isOnline: () => options.online ?? true,
    },
    'dev_self'
  );

  return {
    engine,
    transport,
    statuses,
    getLocal: () => localState,
    setLocal: (next: PersistedState) => {
      localState = next;
    },
    getConflict: () => conflict,
    getLastRevision: () => lastRevision,
    getSavedMeta: () => savedMeta,
    getLastUploadedPayload: () => lastUploadedPayload,
    emitRemote: (snapshot: CloudStateSnapshot) => remoteHandler?.(snapshot),
  };
}

describe('TabosSyncEngine', () => {
  it('uploads initial local state when cloud has no record', async () => {
    const h = createHarness({ initialRemote: null });
    await h.engine.start('u_1');
    expect(h.transport.upsertState).toHaveBeenCalledTimes(1);
    expect(h.getLastRevision()).toBe(1);
    expect(h.getConflict()).toBeNull();
    expect(h.getSavedMeta()?.lastSyncedRevision).toBe(1);
  });

  it('silently applies cloud layout on first sign-in when local state is untouched factory default', async () => {
    const remoteState = createDefaultState();
    const removedId = remoteState.screens[0].layout[0].id;
    remoteState.screens[0].layout = remoteState.screens[0].layout.filter(
      (it) => it.id !== removedId
    );
    remoteState.notes = [{ id: 'n_remote', text: 'from cloud', dateAdded: 1 }];

    const h = createHarness({
      initialRemote: makeSnapshot('u_1', remoteState, 5, 'dev_other'),
    });

    await h.engine.start('u_1');
    expect(h.getConflict()).toBeNull();
    expect(h.transport.upsertState).not.toHaveBeenCalled();
    expect(h.getLocal().screens[0].layout.some((it) => it.id === removedId)).toBe(false);
    expect(h.getLocal().notes.map((n) => n.id)).toEqual(['n_remote']);
    expect(h.getSavedMeta()?.lastSyncedRevision).toBe(5);
  });

  it('raises initial_login conflict when modified local differs from cloud and resolves via merge', async () => {
    const remoteState = createDefaultState();
    remoteState.notes = [{ id: 'n_remote', text: 'from cloud', dateAdded: 1 }];
    const h = createHarness({
      initialRemote: makeSnapshot('u_1', remoteState, 3, 'dev_other'),
    });

    const local = createDefaultState();
    local.notes = [{ id: 'n_local', text: 'from local', dateAdded: 2 }];
    h.setLocal(local);

    await h.engine.start('u_1');
    expect(h.getConflict()?.reason).toBe('initial_login');

    await h.engine.resolveConflict('merge');
    expect(h.getConflict()).toBeNull();
    expect(h.getLocal().notes.map((n) => n.id)).toEqual(
      expect.arrayContaining(['n_remote', 'n_local'])
    );
    expect(h.transport.upsertState).toHaveBeenCalledWith(
      expect.objectContaining({ expectedRevision: 3, force: true })
    );
  });

  it('uses persisted sync base for 3-way reconciliation across reloads', async () => {
    const baseState = createDefaultState();
    const deletedDefaultId = baseState.screens[0].layout[0].id;
    const baseChecksum = computeStateChecksum(serializeStateForCloud(baseState));
    const baseMeta: PersistedSyncMeta = {
      lastSyncedRevision: 4,
      lastSyncedChecksum: baseChecksum,
      lastSyncedAt: '2026-12-22T07:00:00.000Z',
      tombstones: {},
    };

    // 场景 A：仅本地有新改动（删掉了默认图标） -> 静默上传并带删除墓碑
    const hLocalAhead = createHarness({
      initialRemote: makeSnapshot('u_1', baseState, 4, 'dev_other'),
      initialMeta: baseMeta,
    });
    const localDeleted = createDefaultState();
    localDeleted.screens[0].layout = localDeleted.screens[0].layout.filter(
      (it) => it.id !== deletedDefaultId
    );
    hLocalAhead.setLocal(localDeleted);
    await hLocalAhead.engine.start('u_1');
    expect(hLocalAhead.getConflict()).toBeNull();
    expect(hLocalAhead.transport.upsertState).toHaveBeenCalledWith(
      expect.objectContaining({ expectedRevision: 4, force: false })
    );
    expect(
      hLocalAhead.getLastUploadedPayload()?._tombstones?.screenItems?.[deletedDefaultId]
    ).toBeGreaterThan(0);

    // 场景 B：仅云端有新改动 -> 静默拉取
    const remoteAhead = createDefaultState();
    remoteAhead.notes = [{ id: 'n_cloud_new', text: 'cloud new', dateAdded: 10 }];
    const hRemoteAhead = createHarness({
      initialRemote: makeSnapshot('u_1', remoteAhead, 5, 'dev_other'),
      initialMeta: baseMeta,
    });
    hRemoteAhead.setLocal(baseState);
    await hRemoteAhead.engine.start('u_1');
    expect(hRemoteAhead.getConflict()).toBeNull();
    expect(hRemoteAhead.transport.upsertState).not.toHaveBeenCalled();
    expect(hRemoteAhead.getLocal().notes.map((n) => n.id)).toEqual(['n_cloud_new']);

    // 场景 C：双端都有新改动 -> 触发 revision_conflict
    const localBoth = createDefaultState();
    localBoth.notes = [{ id: 'n_local_new', text: 'local new', dateAdded: 11 }];
    const hBoth = createHarness({
      initialRemote: makeSnapshot('u_1', remoteAhead, 5, 'dev_other'),
      initialMeta: baseMeta,
    });
    hBoth.setLocal(localBoth);
    await hBoth.engine.start('u_1');
    expect(hBoth.getConflict()?.reason).toBe('revision_conflict');
  });

  it('applies remote realtime changes silently when clean and ignores own device echo', async () => {
    const base = createDefaultState();
    const h = createHarness({
      initialRemote: makeSnapshot('u_1', base, 2, 'dev_other'),
    });
    await h.engine.start('u_1');

    const echoState = createDefaultState();
    echoState.notes = [{ id: 'n_echo', text: 'echo', dateAdded: 1 }];
    h.emitRemote(makeSnapshot('u_1', echoState, 3, 'dev_self'));
    expect(h.getLocal().notes).toHaveLength(0);

    const otherState = createDefaultState();
    otherState.notes = [{ id: 'n_other', text: 'from phone', dateAdded: 5 }];
    h.emitRemote(makeSnapshot('u_1', otherState, 4, 'dev_other'));
    expect(h.getLocal().notes.map((n) => n.id)).toEqual(['n_other']);
    expect(h.getLastRevision()).toBe(4);
  });
});
