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
const RETRY_DELAYS_MS = [3000, 9000, 27_000] as const;

export class TabosSyncEngine {
  private readonly transport: SyncTransport;
  private readonly callbacks: SyncEngineCallbacks;
  private readonly deviceId: string;
  private readonly writerId: string;

  private activeUserId: string | null = null;
  private runSeq = 0;
  private inFlightStartUserId: string | null = null;
  private inFlightStartPromise: Promise<void> | null = null;
  private unsubscribeRealtime: (() => void) | null = null;
  private uploadTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempt = 0;
  private queuedFlushAfterUpload = false;
  private deferredRemoteSnapshot: CloudStateSnapshot | null = null;
  private lastSyncedRevision: number | null = null;
  private lastSyncedChecksum: string | null = null;
  private lastSyncedAt: string | null = null;
  private lastSyncedSnapshot: PersistedState | null = null;
  private tombstones: SyncTombstones = {};
  private dirty = false;
  private uploading = false;
  private pendingConflict: SyncConflictPayload | null = null;
  private autoSyncEnabled = true;

  constructor(
    transport: SyncTransport,
    callbacks: SyncEngineCallbacks,
    deviceId: string,
    tabSessionId?: string
  ) {
    this.transport = transport;
    this.callbacks = callbacks;
    this.deviceId = deviceId;
    this.writerId = tabSessionId ? `${deviceId}#${tabSessionId}` : deviceId;
  }

  getDeviceId(): string {
    return this.deviceId;
  }

  getWriterId(): string {
    return this.writerId;
  }

  setAutoSyncEnabled(enabled: boolean): void {
    const wasEnabled = this.autoSyncEnabled;
    this.autoSyncEnabled = enabled;
    if (!enabled) {
      this.clearUploadTimer();
      this.clearRetryTimer();
      this.queuedFlushAfterUpload = false;
      this.callbacks.onStatusChange('disabled', null);
      return;
    }
    if (!this.activeUserId) return;
    if (!this.pendingConflict) {
      this.callbacks.onStatusChange('idle', null);
    }
    if (!wasEnabled) {
      const deferred = this.deferredRemoteSnapshot;
      this.deferredRemoteSnapshot = null;
      if (deferred && !this.pendingConflict) {
        this.handleRemoteSnapshot(deferred);
      }
      if (!this.pendingConflict) {
        void this.syncNow();
      }
    }
  }

  async start(userId: string): Promise<void> {
    if (this.activeUserId === userId) {
      if (this.inFlightStartUserId === userId && this.inFlightStartPromise) {
        return this.inFlightStartPromise;
      }
      if (this.unsubscribeRealtime) {
        return;
      }
    }

    this.stop();
    const seq = ++this.runSeq;
    this.activeUserId = userId;
    this.pendingConflict = null;
    this.callbacks.onConflict(null);

    const task = (async () => {
      if (!this.autoSyncEnabled) {
        const meta = this.callbacks.loadSyncMeta
          ? await this.callbacks.loadSyncMeta(userId)
          : null;
        if (this.runSeq !== seq || this.activeUserId !== userId) return;
        if (meta && meta.lastSyncedChecksum && meta.lastSyncedRevision > 0) {
          this.lastSyncedRevision = meta.lastSyncedRevision;
          this.lastSyncedChecksum = meta.lastSyncedChecksum;
          this.lastSyncedAt = meta.lastSyncedAt || null;
          this.tombstones = meta.tombstones ?? {};
        }
        this.ensureSubscribed(userId, seq);
        this.callbacks.onStatusChange('disabled', null);
        return;
      }

      if (!this.isOnline()) {
        this.callbacks.onStatusChange('offline', null);
        return;
      }

      await this.reconcileInitialState(userId, seq);
      if (this.runSeq !== seq || this.activeUserId !== userId) return;
      this.ensureSubscribed(userId, seq);
    })();

    this.inFlightStartUserId = userId;
    this.inFlightStartPromise = task;
    try {
      await task;
    } finally {
      if (this.inFlightStartPromise === task) {
        this.inFlightStartUserId = null;
        this.inFlightStartPromise = null;
      }
    }
  }

  stop(): void {
    this.runSeq += 1;
    this.inFlightStartUserId = null;
    this.inFlightStartPromise = null;
    this.clearUploadTimer();
    this.clearRetryTimer();
    this.retryAttempt = 0;
    this.queuedFlushAfterUpload = false;
    this.deferredRemoteSnapshot = null;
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

  syncFromLocalPeer(localState: PersistedState, meta: PersistedSyncMeta | null): void {
    if (!this.activeUserId || this.uploading || this.pendingConflict) return;
    this.clearUploadTimer();
    this.clearRetryTimer();
    const localCloud = serializeStateForCloud(localState);
    const localChecksum = computeStateChecksum(localCloud);
    if (meta && meta.lastSyncedChecksum && meta.lastSyncedRevision > 0) {
      this.lastSyncedRevision = Math.max(this.lastSyncedRevision ?? 0, meta.lastSyncedRevision);
      this.lastSyncedChecksum = meta.lastSyncedChecksum;
      this.lastSyncedAt = meta.lastSyncedAt || this.lastSyncedAt;
      this.tombstones = mergeTombstones(this.tombstones, meta.tombstones ?? {});
      if (localChecksum === meta.lastSyncedChecksum) {
        this.lastSyncedSnapshot = localCloud;
        this.dirty = false;
      } else {
        this.dirty = true;
      }
      return;
    }
    if (localChecksum === this.lastSyncedChecksum) {
      this.lastSyncedSnapshot = localCloud;
      this.dirty = false;
    }
  }

  scheduleUpload(): void {
    if (!this.activeUserId) return;
    if (this.pendingConflict) {
      this.dirty = true;
      return;
    }
    if (!this.autoSyncEnabled) {
      return;
    }
    this.clearRetryTimer();
    this.clearUploadTimer();
    if (this.uploading) {
      this.queuedFlushAfterUpload = true;
      return;
    }
    this.uploadTimer = setTimeout(() => {
      this.uploadTimer = null;
      void this.flushNow();
    }, UPLOAD_DEBOUNCE_MS);
  }

  async flushNow(): Promise<void> {
    if (!this.activeUserId) return;
    this.clearUploadTimer();
    this.clearRetryTimer();
    if (this.pendingConflict) return;
    if (!this.isOnline()) {
      this.callbacks.onStatusChange('offline', null);
      return;
    }
    if (this.uploading) {
      this.queuedFlushAfterUpload = true;
      return;
    }

    const localState = this.callbacks.getLocalState();
    const localCloud = serializeStateForCloud(localState);
    const localChecksum = computeStateChecksum(localCloud);
    if (localChecksum === this.lastSyncedChecksum && this.lastSyncedRevision !== null) {
      this.dirty = false;
      this.retryAttempt = 0;
      if (this.autoSyncEnabled) {
        this.callbacks.onSyncSuccess(
          this.lastSyncedRevision,
          this.lastSyncedAt ?? new Date().toISOString()
        );
      }
      return;
    }

    this.dirty = true;
    await this.performUpload(localState, {
      expectedRevision: this.lastSyncedRevision,
      force: false,
      seq: this.runSeq,
    });
  }

  async syncNow(): Promise<void> {
    const userId = this.activeUserId;
    if (!userId) return;
    this.clearUploadTimer();
    this.clearRetryTimer();
    this.deferredRemoteSnapshot = null;
    if (this.pendingConflict) return;
    if (!this.isOnline()) {
      this.callbacks.onStatusChange('offline', null);
      return;
    }
    if (this.uploading) {
      this.queuedFlushAfterUpload = true;
      return;
    }

    const seq = this.runSeq;
    if (this.lastSyncedRevision === null) {
      await this.reconcileInitialState(userId, seq);
      if (this.runSeq === seq && this.activeUserId === userId) {
        this.ensureSubscribed(userId, seq);
      }
      return;
    }

    const localState = this.callbacks.getLocalState();
    const localCloud = serializeStateForCloud(localState);
    const localChecksum = computeStateChecksum(localCloud);

    if (localChecksum !== this.lastSyncedChecksum) {
      this.dirty = true;
      await this.performUpload(localState, {
        expectedRevision: this.lastSyncedRevision,
        force: false,
        seq,
      });
      return;
    }

    this.callbacks.onStatusChange('syncing', null);
    try {
      const remote = await this.transport.fetchState(userId);
      if (this.runSeq !== seq || this.activeUserId !== userId) return;
      if (!remote) {
        this.lastSyncedRevision = null;
        this.lastSyncedChecksum = null;
        this.lastSyncedSnapshot = null;
        await this.performUpload(localState, {
          expectedRevision: null,
          force: false,
          seq,
        });
        return;
      }
      if (remote.checksum !== localChecksum && remote.revision > this.lastSyncedRevision) {
        this.applyRemoteSnapshot(remote, this.callbacks.getLocalState(), userId);
        return;
      }
      this.lastSyncedRevision = remote.revision;
      this.lastSyncedChecksum = remote.checksum;
      this.lastSyncedAt = remote.updated_at;
      this.lastSyncedSnapshot = serializeStateForCloud(remote.state_json);
      this.dirty = false;
      this.persistSyncMeta(userId);
      this.callbacks.onSyncSuccess(remote.revision, remote.updated_at);
    } catch (err) {
      if (!this.isOnline()) {
        this.callbacks.onStatusChange('offline', null);
      } else {
        this.callbacks.onStatusChange('error', err instanceof Error ? err.message : 'sync_error');
      }
    }
  }

  async resolveConflict(strategy: ConflictResolutionStrategy): Promise<void> {
    const conflict = this.pendingConflict;
    const userId = this.activeUserId;
    if (!conflict || !userId) return;

    const seq = this.runSeq;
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
        seq,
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
      seq,
    });
  }

  async handleReconnect(): Promise<void> {
    if (!this.activeUserId || !this.autoSyncEnabled) return;
    if (!this.isOnline()) {
      this.callbacks.onStatusChange('offline', null);
      return;
    }
    if (this.pendingConflict) return;
    await this.syncNow();
  }

  handleRemoteSnapshot(snapshot: CloudStateSnapshot): void {
    const userId = this.activeUserId;
    if (!userId || snapshot.user_id !== userId) return;
    if (snapshot.device_id && snapshot.device_id === this.writerId) {
      if (snapshot.checksum === this.lastSyncedChecksum) {
        this.lastSyncedRevision = Math.max(this.lastSyncedRevision ?? 0, snapshot.revision);
        this.lastSyncedAt = snapshot.updated_at;
        this.persistSyncMeta(userId);
      }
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
    if (!this.autoSyncEnabled) {
      this.deferredRemoteSnapshot = snapshot;
      return;
    }

    const localState = this.callbacks.getLocalState();
    const localCloud = serializeStateForCloud(localState);
    const localChecksum = computeStateChecksum(localCloud);
    if (localChecksum === snapshot.checksum) {
      this.clearUploadTimer();
      this.clearRetryTimer();
      this.retryAttempt = 0;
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

    const hasRealLocalEdits =
      this.lastSyncedChecksum !== null
        ? localChecksum !== this.lastSyncedChecksum
        : this.dirty;

    if (hasRealLocalEdits || this.uploading || this.pendingConflict) {
      this.dirty = true;
      this.setConflict({
        reason: 'revision_conflict',
        localState,
        remoteSnapshot: snapshot,
      });
      return;
    }

    this.clearUploadTimer();
    this.clearRetryTimer();
    this.applyRemoteSnapshot(snapshot, localState, userId);
  }

  private ensureSubscribed(userId: string, seq: number): void {
    if (this.unsubscribeRealtime || this.runSeq !== seq || this.activeUserId !== userId) {
      return;
    }
    this.unsubscribeRealtime = this.transport.subscribe(userId, (snapshot) => {
      this.handleRemoteSnapshot(snapshot);
    });
  }

  private async reconcileInitialState(userId: string, seq: number): Promise<void> {
    this.callbacks.onStatusChange('syncing', null);
    try {
      const [meta, remote] = await Promise.all([
        this.callbacks.loadSyncMeta ? this.callbacks.loadSyncMeta(userId) : Promise.resolve(null),
        this.transport.fetchState(userId),
      ]);
      if (this.runSeq !== seq || this.activeUserId !== userId) return;

      this.tombstones = meta?.tombstones ?? {};
      const localState = this.callbacks.getLocalState();
      const localCloud = serializeStateForCloud(localState);
      const localChecksum = computeStateChecksum(localCloud);

      if (!remote) {
        this.lastSyncedRevision = null;
        this.lastSyncedChecksum = null;
        this.lastSyncedSnapshot = null;
        await this.performUpload(localState, {
          expectedRevision: null,
          force: false,
          seq,
        });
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
          remote.checksum === meta.lastSyncedChecksum &&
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
            seq,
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
        this.applyRemoteSnapshot(remote, localState, userId);
      } else {
        this.lastSyncedRevision = remote.revision;
        this.setConflict({
          reason: 'initial_login',
          localState,
          remoteSnapshot: remote,
        });
      }
    } catch (err) {
      if (this.runSeq !== seq || this.activeUserId !== userId) return;
      if (!this.isOnline()) {
        this.callbacks.onStatusChange('offline', null);
      } else {
        this.callbacks.onStatusChange('error', err instanceof Error ? err.message : 'sync_error');
      }
    }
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
    this.retryAttempt = 0;
    this.clearRetryTimer();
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
      seq?: number;
    }
  ): Promise<void> {
    const userId = this.activeUserId;
    const seq = options.seq ?? this.runSeq;
    if (!userId || this.runSeq !== seq) return;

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
      this.clearRetryTimer();
      this.callbacks.onStatusChange('error', 'payload_too_large');
      return;
    }

    this.uploading = true;
    this.queuedFlushAfterUpload = false;
    this.callbacks.onStatusChange('syncing', null);

    try {
      const result = await this.transport.upsertState({
        stateJson: payload,
        schemaVersion: cloudState.version,
        deviceId: this.writerId,
        checksum,
        expectedRevision: options.expectedRevision,
        force: options.force,
      });

      if (this.runSeq !== seq || this.activeUserId !== userId) return;

      if (result.conflict) {
        this.dirty = true;
        this.retryAttempt = 0;
        this.clearRetryTimer();
        this.setConflict({
          reason: 'revision_conflict',
          localState: this.callbacks.getLocalState(),
          remoteSnapshot: result.snapshot,
        });
        return;
      }

      this.retryAttempt = 0;
      this.clearRetryTimer();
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
      if (!this.autoSyncEnabled) {
        this.callbacks.onStatusChange('disabled', null);
      } else {
        this.callbacks.onSyncSuccess(result.snapshot.revision, result.snapshot.updated_at);
      }

      if ((this.dirty || this.queuedFlushAfterUpload) && this.autoSyncEnabled && !this.pendingConflict) {
        this.queuedFlushAfterUpload = false;
        this.scheduleUpload();
      }
    } catch (err) {
      if (this.runSeq !== seq || this.activeUserId !== userId) return;
      this.dirty = true;
      if (!this.isOnline()) {
        this.callbacks.onStatusChange('offline', null);
      } else {
        this.callbacks.onStatusChange('error', err instanceof Error ? err.message : 'sync_error');
        this.scheduleRetry(seq, userId);
      }
    } finally {
      this.uploading = false;
      if (
        this.queuedFlushAfterUpload &&
        this.autoSyncEnabled &&
        !this.pendingConflict &&
        !this.retryTimer &&
        this.runSeq === seq &&
        this.activeUserId === userId
      ) {
        this.queuedFlushAfterUpload = false;
        this.scheduleUpload();
      }
    }
  }

  private scheduleRetry(seq: number, userId: string): void {
    if (!this.autoSyncEnabled || this.pendingConflict) return;
    if (this.retryAttempt >= RETRY_DELAYS_MS.length) return;
    const delayMs = RETRY_DELAYS_MS[this.retryAttempt];
    this.retryAttempt += 1;
    this.clearRetryTimer();
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.runSeq !== seq || this.activeUserId !== userId) return;
      if (!this.autoSyncEnabled || this.pendingConflict) return;
      void this.flushNow();
    }, delayMs);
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
    this.clearRetryTimer();
    this.queuedFlushAfterUpload = false;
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

  private clearRetryTimer(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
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
