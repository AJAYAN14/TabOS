import { create } from 'zustand';
import type {
  AuthErrorCode,
  AuthStatus,
  AuthUserSummary,
  SyncConflictPayload,
  SyncStatus,
} from '../services/supabase/types';

export interface AuthCallbackErrorState {
  code: AuthErrorCode;
  message?: string;
}

interface SyncStoreState {
  authStatus: AuthStatus;
  user: AuthUserSummary | null;
  authCallbackError: AuthCallbackErrorState | null;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  lastRevision: number | null;
  deviceId: string;
  pendingConflict: SyncConflictPayload | null;
  syncError: string | null;
  autoSyncEnabled: boolean;

  setAuthState: (authStatus: AuthStatus, user: AuthUserSummary | null) => void;
  updateUserIfMatches: (userId: string, nextUser: AuthUserSummary) => void;
  setAuthCallbackError: (error: AuthCallbackErrorState | null) => void;
  setSyncStatus: (syncStatus: SyncStatus, error?: string | null) => void;
  setSyncSuccess: (revision: number, syncedAt: string) => void;
  setDeviceId: (deviceId: string) => void;
  setPendingConflict: (conflict: SyncConflictPayload | null) => void;
  setAutoSyncEnabled: (enabled: boolean) => void;
  resetForSignOut: () => void;
}

export const useSyncStore = create<SyncStoreState>((set) => ({
  authStatus: 'initializing',
  user: null,
  authCallbackError: null,
  syncStatus: 'idle',
  lastSyncedAt: null,
  lastRevision: null,
  deviceId: '',
  pendingConflict: null,
  syncError: null,
  autoSyncEnabled: true,

  setAuthState: (authStatus, user) => set({ authStatus, user }),
  updateUserIfMatches: (userId, nextUser) =>
    set((state) => {
      if (state.authStatus !== 'signed_in' || state.user?.id !== userId) {
        return state;
      }
      return { user: nextUser };
    }),
  setAuthCallbackError: (authCallbackError) => set({ authCallbackError }),
  setSyncStatus: (syncStatus, error = null) =>
    set({
      syncStatus,
      syncError: error,
    }),
  setSyncSuccess: (lastRevision, lastSyncedAt) =>
    set({
      syncStatus: 'synced',
      lastRevision,
      lastSyncedAt,
      syncError: null,
    }),
  setDeviceId: (deviceId) => set({ deviceId }),
  setPendingConflict: (pendingConflict) =>
    set((state) => ({
      pendingConflict,
      syncStatus: pendingConflict ? 'conflict' : state.syncStatus === 'conflict' ? 'idle' : state.syncStatus,
    })),
  setAutoSyncEnabled: (autoSyncEnabled) => set({ autoSyncEnabled }),
  resetForSignOut: () =>
    set({
      authStatus: 'signed_out',
      user: null,
      syncStatus: 'idle',
      lastSyncedAt: null,
      lastRevision: null,
      pendingConflict: null,
      syncError: null,
    }),
}));
