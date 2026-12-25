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
  deviceId?: string;
  tabSessionId?: string;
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
        statuses.push('synced');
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
    options.deviceId ?? 'dev_self',
    options.tabSessionId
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

  it('restores cloud data after sign-out-and-clear removes persisted syncMeta', async () => {
    const cloudCustom = createDefaultState();
    cloudCustom.notes = [{ id: 'n_cloud_safe', text: 'important cloud note', dateAdded: 100 }];

    // 清除 syncMeta 且本地被重置回出厂默认后重新登录：必须拉回云端数据而非把云端覆盖为空白
    const h = createHarness({
      initialRemote: makeSnapshot('u_1', cloudCustom, 8, 'dev_self#t_prev'),
      initialMeta: null,
      deviceId: 'dev_self',
      tabSessionId: 't_new',
    });

    await h.engine.start('u_1');
    expect(h.transport.upsertState).not.toHaveBeenCalled();
    expect(h.getConflict()).toBeNull();
    expect(h.getLocal().notes.map((n) => n.id)).toEqual(['n_cloud_safe']);
    expect(h.getLastRevision()).toBe(8);
  });

  it('applies updates from another tab on the same browser while ignoring own tab writerId', async () => {
    const base = createDefaultState();
    const hTabB = createHarness({
      initialRemote: makeSnapshot('u_1', base, 1, 'dev_browser1#t_tabA'),
      deviceId: 'dev_browser1',
      tabSessionId: 't_tabB',
    });
    await hTabB.engine.start('u_1');

    // Tab B 自身写入的回显 -> 忽略
    const selfEcho = createDefaultState();
    selfEcho.notes = [{ id: 'n_self', text: 'self echo', dateAdded: 1 }];
    hTabB.emitRemote(makeSnapshot('u_1', selfEcho, 2, 'dev_browser1#t_tabB'));
    expect(hTabB.getLocal().notes).toHaveLength(0);

    // 同浏览器 Tab A 写入的推送 -> Tab B 必须正常应用
    const tabAUpdate = createDefaultState();
    tabAUpdate.notes = [{ id: 'n_tab_a', text: 'added in tab A', dateAdded: 2 }];
    hTabB.emitRemote(makeSnapshot('u_1', tabAUpdate, 3, 'dev_browser1#t_tabA'));
    expect(hTabB.getLocal().notes.map((n) => n.id)).toEqual(['n_tab_a']);
    expect(hTabB.getLastRevision()).toBe(3);
  });

  it('deduplicates concurrent start() calls for the same user without double subscription', async () => {
    const base = createDefaultState();
    const h = createHarness({
      initialRemote: makeSnapshot('u_1', base, 2, 'dev_other'),
    });

    await Promise.all([h.engine.start('u_1'), h.engine.start('u_1')]);
    expect(h.transport.fetchState).toHaveBeenCalledTimes(1);
    expect(h.transport.subscribe).toHaveBeenCalledTimes(1);
  });

  it('avoids false conflicts when scheduleUpload was triggered by transient-only changes', async () => {
    vi.useFakeTimers();
    try {
      const base = createDefaultState();
      const h = createHarness({
        initialRemote: makeSnapshot('u_1', base, 2, 'dev_other'),
      });
      await h.engine.start('u_1');

      // 本地仅修改瞬态字段并触发防抖定时器
      const transientOnly = structuredClone(h.getLocal());
      transientOnly.searchHistory = ['transient query'];
      h.setLocal(transientOnly);
      h.engine.scheduleUpload();

      // 防抖期内收到远端真实更新：因本地同步摘要未变，必须静默应用而非报冲突
      const remoteNext = createDefaultState();
      remoteNext.notes = [{ id: 'n_remote_live', text: 'remote update', dateAdded: 50 }];
      h.emitRemote(makeSnapshot('u_1', remoteNext, 3, 'dev_other'));

      expect(h.getConflict()).toBeNull();
      expect(h.getLocal().notes.map((n) => n.id)).toEqual(['n_remote_live']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('pauses both outbound and inbound auto-sync when disabled and supports bidirectional syncNow()', async () => {
    const base = createDefaultState();
    let cloudSnap = makeSnapshot('u_1', base, 2, 'dev_other');
    const h = createHarness({ initialRemote: cloudSnap });
    vi.mocked(h.transport.fetchState).mockImplementation(async () => cloudSnap);

    await h.engine.start('u_1');
    h.engine.setAutoSyncEnabled(false);

    // 暂停期间远端推送不会自动改写本机
    const remoteUpdated = createDefaultState();
    remoteUpdated.notes = [{ id: 'n_paused_remote', text: 'cloud newer', dateAdded: 99 }];
    cloudSnap = makeSnapshot('u_1', remoteUpdated, 3, 'dev_other');
    h.emitRemote(cloudSnap);
    expect(h.getLocal().notes).toHaveLength(0);

    // 手动点击「立即同步」执行双向对账拉取最新云端快照
    await h.engine.syncNow();
    expect(h.getLocal().notes.map((n) => n.id)).toEqual(['n_paused_remote']);
    expect(h.getLastRevision()).toBe(3);
  });

  it('retries failed uploads with exponential backoff until succeeding', async () => {
    vi.useFakeTimers();
    try {
      const base = createDefaultState();
      const h = createHarness({
        initialRemote: makeSnapshot('u_1', base, 1, 'dev_other'),
      });
      await h.engine.start('u_1');

      let attempts = 0;
      const origImpl = vi.mocked(h.transport.upsertState).getMockImplementation()!;
      vi.mocked(h.transport.upsertState).mockImplementation(async (params) => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error('transient network failure');
        }
        return origImpl(params);
      });

      const edited = structuredClone(h.getLocal());
      edited.notes = [{ id: 'n_retry', text: 'retry me', dateAdded: 77 }];
      h.setLocal(edited);

      await h.engine.flushNow();
      expect(attempts).toBe(1);
      expect(h.statuses.at(-1)).toBe('error');

      // 推进 3000ms 触发首次指数退避重试并成功
      await vi.advanceTimersByTimeAsync(3100);
      expect(attempts).toBe(2);
      expect(h.getLastRevision()).toBe(2);
      expect(h.statuses.at(-1)).toBe('synced');
    } finally {
      vi.useRealTimers();
    }
  });
});
