import type { PersistedState } from '../../types';
import type {
  CloudStateSnapshot,
  SyncConflictPayload,
  SyncStatus,
  UpsertStateRpcResult,
} from '../supabase/types';
import {
  MAX_SYNC_PAYLOAD_BYTES,
  attachTombstonesForCloud,
  computeStateChecksum,
  diffDeletedIds,
  estimatePayloadByteLength,
  extractTombstonesFromRaw,
  hydrateCloudStateForLocal,
  isFactoryDefaultCloudState,
  mergeTabosStates,
  mergeTombstones,
  pruneRevivedTombstones,
  serializeStateForCloud,
  type CloudStatePayload,
  type SyncTombstones,
} from './stateCodec';

export interface PersistedSyncMeta {
  lastSyncedRevision: number;
  lastSyncedChecksum: string;
  lastSyncedAt: string;
  tombstones: SyncTombstones;
}

export interface SyncTransport {
  fetchState: (userId: string) => Promise<CloudStateSnapshot | null>;
  upsertState: (params: {
    stateJson: CloudStatePayload;
    schemaVersion: number;
    deviceId: string;
    checksum: string;
    expectedRevision: number | null;
    force?: boolean;
  }) => Promise<UpsertStateRpcResult>;
  subscribe: (
    userId: string,
    onRemoteChange: (snapshot: CloudStateSnapshot) => void
  ) => () => void;
}

export interface SyncEngineCallbacks {
  getLocalState: () => PersistedState;
  applyRemoteState: (state: PersistedState) => void;
  onStatusChange: (status: SyncStatus, error?: string | null) => void;
  onSyncSuccess: (revision: number, syncedAt: string) => void;
  onConflict: (conflict: SyncConflictPayload | null) => void;
  onConflictToast?: (reason: SyncConflictPayload['reason']) => void;
  loadSyncMeta?: (userId: string) => Promise<PersistedSyncMeta | null>;
  saveSyncMeta?: (userId: string, meta: PersistedSyncMeta) => Promise<void>;
  isOnline?: () => boolean;
}

export type ConflictResolutionStrategy = 'merge' | 'use_remote' | 'use_local';

const UPLOAD_DEBOUNCE_MS = 1200;

export class TabosSyncEngine {
  private readonly transport: SyncTransport;
  private readonly callbacks: SyncEngineCallbacks;
  private readonly deviceId: string;

  private activeUserId: string | null = null;
  private unsubscribeRealtime: (() => void) | null = null;
  private uploadTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSyncedRevision: number | null = null;
  private lastSyncedChecksum: string | null = null;
  private lastSyncedAt: string | null = null;
  private lastSyncedSnapshot: PersistedState | null = null;
  private tombstones: SyncTombstones = {};
  private dirty = false;
  private uploading = false;
  private pendingConflict: SyncConflictPayload | null = null;
  private autoSyncEnabled = true;

  constructor(transport: SyncTransport, callbacks: SyncEngineCallbacks, deviceId: string) {
    this.transport = transport;
    this.callbacks = callbacks;
    this.deviceId = deviceId;
  }

  getDeviceId(): string {
    return this.deviceId;
  }

  setAutoSyncEnabled(enabled: boolean): void {
    this.autoSyncEnabled = enabled;
    if (!enabled) {
      this.clearUploadTimer();
      this.callbacks.onStatusChange('disabled', null);
    } else if (this.activeUserId) {
      this.callbacks.onStatusChange('idle', null);
      if (this.dirty) {
        this.scheduleUpload();
      }
    }
  }

  async start(userId: string): Promise<void> {
    if (this.activeUserId === userId && this.unsubscribeRealtime) {
      return;
    }
    this.stop();
    this.activeUserId = userId;
    this.pendingConflict = null;
    this.callbacks.onConflict(null);

    if (!this.isOnline()) {
      this.callbacks.onStatusChange('offline', null);
      return;
    }

    this.callbacks.onStatusChange('syncing', null);
    try {
      const [meta, remote] = await Promise.all([
        this.callbacks.loadSyncMeta ? this.callbacks.loadSyncMeta(userId) : Promise.resolve(null),
        this.transport.fetchState(userId),
      ]);
      if (this.activeUserId !== userId) return;

      this.tombstones = meta?.tombstones ?? {};
      const localState = this.callbacks.getLocalState();
      const localCloud = serializeStateForCloud(localState);
      const localChecksum = computeStateChecksum(localCloud);

      if (!remote) {
        this.lastSyncedRevision = null;
        this.lastSyncedChecksum = null;
        this.lastSyncedSnapshot = null;
        await this.performUpload(localState, { expectedRevision: null, force: false });
      } else if (remote.checksum === localChecksum) {
        const remoteTombstones = extractTombstonesFromRaw(remote.state_json);
        this.tombstones = pruneRevivedTombstones(
          mergeTombstones(this.tombstones, remoteTombstones),
          localCloud
        );
        this.lastSyncedRevision = remote.revision;
        this.lastSyncedChecksum = remote.checksum;
        this.lastSyncedAt = remote.updated_at;
        this.lastSyncedSnapshot = serializeStateForCloud(remote.state_json);
        this.dirty = false;
        this.persistSyncMeta(userId);
        this.callbacks.onSyncSuccess(remote.revision, remote.updated_at);
      } else if (meta && meta.lastSyncedChecksum && meta.lastSyncedRevision > 0) {
        const localMatchesBase = localChecksum === meta.lastSyncedChecksum;
        const remoteMatchesBase =
          remote.checksum === meta.lastSyncedChecksum ||
          remote.revision === meta.lastSyncedRevision;

        if (localMatchesBase && !remoteMatchesBase) {
          this.applyRemoteSnapshot(remote, localState, userId);
        } else if (!localMatchesBase && remoteMatchesBase) {
          this.lastSyncedRevision = remote.revision;
          this.lastSyncedChecksum = remote.checksum;
          this.lastSyncedSnapshot = serializeStateForCloud(remote.state_json);
          this.tombstones = mergeTombstones(
            this.tombstones,
            extractTombstonesFromRaw(remote.state_json)
          );
          await this.performUpload(localState, {
            expectedRevision: remote.revision,
            force: false,
            baseSnapshotForDiff: this.lastSyncedSnapshot,
          });
        } else {
          this.lastSyncedRevision = remote.revision;
          this.lastSyncedChecksum = meta.lastSyncedChecksum;
          this.lastSyncedSnapshot = serializeStateForCloud(remote.state_json);
          this.setConflict({
            reason: 'revision_conflict',
            localState,
            remoteSnapshot: remote,
          });
        }
      } else if (isFactoryDefaultCloudState(localCloud)) {
        // 未改动过的出厂默认桌面直接采用云端排版，避免新设备登录弹出多余冲突
        this.applyRemoteSnapshot(remote, localState, userId);
      } else {
        this.lastSyncedRevision = remote.revision;
        this.setConflict({
          reason: 'initial_login',
          localState,
          remoteSnapshot: remote,
        });
      }

      this.unsubscribeRealtime = this.transport.subscribe(userId, (snapshot) => {
        this.handleRemoteSnapshot(snapshot);
      });
    } catch (err) {
      this.callbacks.onStatusChange('error', err instanceof Error ? err.message : 'sync_error');
    }
  }

  stop(): void {
    this.clearUploadTimer();
    if (this.unsubscribeRealtime) {
      this.unsubscribeRealtime();
      this.unsubscribeRealtime = null;
    }
    this.activeUserId = null;
    this.dirty = false;
    this.uploading = false;
    this.pendingConflict = null;
    this.lastSyncedRevision = null;
    this.lastSyncedChecksum = null;
    this.lastSyncedAt = null;
    this.lastSyncedSnapshot = null;
    this.tombstones = {};
  }

  scheduleUpload(): void {
    if (!this.activeUserId || !this.autoSyncEnabled) return;
    if (this.pendingConflict) {
      this.dirty = true;
      return;
    }
    const localCloud = serializeStateForCloud(this.callbacks.getLocalState());
    const checksum = computeStateChecksum(localCloud);
    if (checksum === this.lastSyncedChecksum) {
      return;
    }
    this.dirty = true;
    this.clearUploadTimer();
    this.uploadTimer = setTimeout(() => {
      this.uploadTimer = null;
      void this.flushNow();
    }, UPLOAD_DEBOUNCE_MS);
  }

  async flushNow(): Promise<void> {
    if (!this.activeUserId) return;
    this.clearUploadTimer();
    if (this.pendingConflict) return;
    if (!this.isOnline()) {
      this.callbacks.onStatusChange('offline', null);
      return;
    }
    if (this.uploading) return;

    const localState = this.callbacks.getLocalState();
    const localCloud = serializeStateForCloud(localState);
    const localChecksum = computeStateChecksum(localCloud);
    if (localChecksum === this.lastSyncedChecksum && this.lastSyncedRevision !== null) {
      this.dirty = false;
      this.callbacks.onSyncSuccess(
        this.lastSyncedRevision,
        this.lastSyncedAt ?? new Date().toISOString()
      );
      return;
    }

    await this.performUpload(localState, {
      expectedRevision: this.lastSyncedRevision,
      force: false,
    });
  }

  async resolveConflict(strategy: ConflictResolutionStrategy): Promise<void> {
    const conflict = this.pendingConflict;
    const userId = this.activeUserId;
    if (!conflict || !userId) return;

    const remoteSnapshot = conflict.remoteSnapshot;
    const remoteCloud = serializeStateForCloud(remoteSnapshot.state_json);
    const remoteTombstones = extractTombstonesFromRaw(remoteSnapshot.state_json);
    const localState = this.callbacks.getLocalState();
    const localCloud = serializeStateForCloud(localState);

    if (strategy === 'use_remote') {
      this.tombstones = pruneRevivedTombstones(remoteTombstones, remoteCloud);
      this.applyRemoteSnapshot(remoteSnapshot, localState, userId);
      this.clearConflict();
      return;
    }

    let nextTombstones = mergeTombstones(this.tombstones, remoteTombstones);
    if (this.lastSyncedSnapshot) {
      nextTombstones = mergeTombstones(
        nextTombstones,
        diffDeletedIds(this.lastSyncedSnapshot, localCloud)
      );
    }

    if (strategy === 'use_local') {
      nextTombstones = mergeTombstones(
        nextTombstones,
        diffDeletedIds(remoteCloud, localCloud)
      );
      nextTombstones = pruneRevivedTombstones(nextTombstones, localCloud);
      this.tombstones = nextTombstones;
      this.clearConflict();
      await this.performUpload(localState, {
        expectedRevision: remoteSnapshot.revision,
        force: true,
        overrideTombstones: nextTombstones,
      });
      return;
    }

    const merged = mergeTabosStates(localState, remoteSnapshot.state_json, {
      tombstones: nextTombstones,
    });
    const mergedCloud = serializeStateForCloud(merged);
    const prunedTombstones = pruneRevivedTombstones(nextTombstones, mergedCloud);
    this.tombstones = prunedTombstones;
    this.callbacks.applyRemoteState(merged);
    this.clearConflict();
    await this.performUpload(merged, {
      expectedRevision: remoteSnapshot.revision,
      force: true,
      overrideTombstones: prunedTombstones,
    });
  }

  async handleReconnect(): Promise<void> {
    if (!this.activeUserId) return;
    if (!this.isOnline()) {
      this.callbacks.onStatusChange('offline', null);
      return;
    }
    if (this.pendingConflict) return;
    if (this.dirty) {
      await this.flushNow();
      return;
    }
    try {
      const remote = await this.transport.fetchState(this.activeUserId);
      if (remote) {
        this.handleRemoteSnapshot(remote);
      }
    } catch (err) {
      this.callbacks.onStatusChange('error', err instanceof Error ? err.message : 'sync_error');
    }
  }

  handleRemoteSnapshot(snapshot: CloudStateSnapshot): void {
    const userId = this.activeUserId;
    if (!userId || snapshot.user_id !== userId) return;
    if (snapshot.device_id && snapshot.device_id === this.deviceId) {
      this.lastSyncedRevision = Math.max(this.lastSyncedRevision ?? 0, snapshot.revision);
      this.lastSyncedChecksum = snapshot.checksum;
      this.lastSyncedAt = snapshot.updated_at;
      this.persistSyncMeta(userId);
      return;
    }
    if (this.lastSyncedRevision !== null && snapshot.revision <= this.lastSyncedRevision) {
      return;
    }
    if (snapshot.checksum === this.lastSyncedChecksum) {
      this.lastSyncedRevision = snapshot.revision;
      this.lastSyncedAt = snapshot.updated_at;
      this.persistSyncMeta(userId);
      return;
    }

    const localState = this.callbacks.getLocalState();
    const localCloud = serializeStateForCloud(localState);
    const localChecksum = computeStateChecksum(localCloud);
    if (localChecksum === snapshot.checksum) {
      this.tombstones = pruneRevivedTombstones(
        mergeTombstones(this.tombstones, extractTombstonesFromRaw(snapshot.state_json)),
        localCloud
      );
      this.lastSyncedRevision = snapshot.revision;
      this.lastSyncedChecksum = snapshot.checksum;
      this.lastSyncedAt = snapshot.updated_at;
      this.lastSyncedSnapshot = serializeStateForCloud(snapshot.state_json);
      this.dirty = false;
      this.persistSyncMeta(userId);
      this.callbacks.onSyncSuccess(snapshot.revision, snapshot.updated_at);
      return;
    }

    if (this.dirty || this.uploading || this.pendingConflict) {
      this.setConflict({
        reason: 'revision_conflict',
        localState,
        remoteSnapshot: snapshot,
      });
      return;
    }

    this.applyRemoteSnapshot(snapshot, localState, userId);
  }

  private applyRemoteSnapshot(
    snapshot: CloudStateSnapshot,
    localState: PersistedState,
    userId: string
  ): void {
    const hydrated = hydrateCloudStateForLocal(snapshot.state_json, localState);
    if (!hydrated) return;

    const remoteCloud = serializeStateForCloud(snapshot.state_json);
    const remoteTombstones = extractTombstonesFromRaw(snapshot.state_json);
    this.tombstones = pruneRevivedTombstones(
      mergeTombstones(this.tombstones, remoteTombstones),
      remoteCloud
    );
    this.callbacks.applyRemoteState(hydrated);
    this.lastSyncedRevision = snapshot.revision;
    this.lastSyncedChecksum = snapshot.checksum;
    this.lastSyncedAt = snapshot.updated_at;
    this.lastSyncedSnapshot = remoteCloud;
    this.dirty = false;
    this.persistSyncMeta(userId);
    this.callbacks.onSyncSuccess(snapshot.revision, snapshot.updated_at);
  }

  private async performUpload(
    localState: PersistedState,
    options: {
      expectedRevision: number | null;
      force: boolean;
      baseSnapshotForDiff?: PersistedState | null;
      overrideTombstones?: SyncTombstones;
    }
  ): Promise<void> {
    const userId = this.activeUserId;
    if (!userId) return;

    const cloudState = serializeStateForCloud(localState);
    const checksum = computeStateChecksum(cloudState);
    let nextTombstones = options.overrideTombstones ?? this.tombstones;
    const diffBase = options.baseSnapshotForDiff ?? this.lastSyncedSnapshot;
    if (!options.overrideTombstones && diffBase) {
      nextTombstones = mergeTombstones(nextTombstones, diffDeletedIds(diffBase, cloudState));
    }
    nextTombstones = pruneRevivedTombstones(nextTombstones, cloudState);

    const payload = attachTombstonesForCloud(cloudState, nextTombstones);
    const bytes = estimatePayloadByteLength(payload);
    if (bytes > MAX_SYNC_PAYLOAD_BYTES) {
      this.callbacks.onStatusChange('error', 'payload_too_large');
      return;
    }

    this.uploading = true;
    this.callbacks.onStatusChange('syncing', null);

    try {
      const result = await this.transport.upsertState({
        stateJson: payload,
        schemaVersion: cloudState.version,
        deviceId: this.deviceId,
        checksum,
        expectedRevision: options.expectedRevision,
        force: options.force,
      });

      if (result.conflict) {
        this.dirty = true;
        this.setConflict({
          reason: 'revision_conflict',
          localState: this.callbacks.getLocalState(),
          remoteSnapshot: result.snapshot,
        });
        return;
      }

      this.tombstones = nextTombstones;
      this.lastSyncedRevision = result.snapshot.revision;
      this.lastSyncedChecksum = result.snapshot.checksum;
      this.lastSyncedAt = result.snapshot.updated_at;
      this.lastSyncedSnapshot = cloudState;
      this.persistSyncMeta(userId);

      const latestChecksum = computeStateChecksum(
        serializeStateForCloud(this.callbacks.getLocalState())
      );
      this.dirty = latestChecksum !== checksum;
      this.callbacks.onSyncSuccess(result.snapshot.revision, result.snapshot.updated_at);

      if (this.dirty && this.autoSyncEnabled && !this.pendingConflict) {
        this.scheduleUpload();
      }
    } catch (err) {
      if (!this.isOnline()) {
        this.callbacks.onStatusChange('offline', null);
      } else {
        this.callbacks.onStatusChange('error', err instanceof Error ? err.message : 'sync_error');
      }
    } finally {
      this.uploading = false;
    }
  }

  private persistSyncMeta(userId: string): void {
    if (!this.callbacks.saveSyncMeta) return;
    if (this.lastSyncedRevision === null || !this.lastSyncedChecksum) return;
    void this.callbacks.saveSyncMeta(userId, {
      lastSyncedRevision: this.lastSyncedRevision,
      lastSyncedChecksum: this.lastSyncedChecksum,
      lastSyncedAt: this.lastSyncedAt ?? new Date().toISOString(),
      tombstones: this.tombstones,
    });
  }

  private setConflict(conflict: SyncConflictPayload): void {
    this.pendingConflict = conflict;
    this.clearUploadTimer();
    this.callbacks.onConflict(conflict);
    this.callbacks.onConflictToast?.(conflict.reason);
  }

  private clearConflict(): void {
    this.pendingConflict = null;
    this.callbacks.onConflict(null);
  }

  private clearUploadTimer(): void {
    if (this.uploadTimer) {
      clearTimeout(this.uploadTimer);
      this.uploadTimer = null;
    }
  }

  private isOnline(): boolean {
    if (this.callbacks.isOnline) return this.callbacks.isOnline();
    if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
      return navigator.onLine;
    }
    return true;
  }
}
