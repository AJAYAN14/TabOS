import { create } from 'zustand';
import {
  checkAppUpdateFromSupabase,
  compareVersions,
  getCurrentAppVersion,
  isReleaseMandatoryForVersion,
  loadAppUpdateCache,
  saveAppUpdateCache,
  type AppReleaseInfo,
} from '../services/supabase/appUpdate';

export type AppUpdateStatus =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'update_available'
  | 'error'
  | 'unconfigured';

interface UpdateStoreState {
  status: AppUpdateStatus;
  currentVersion: string;
  latestRelease: AppReleaseInfo | null;
  isMandatory: boolean;
  lastCheckedAt: number | null;
  dismissedVersion: string | null;
  autoCheckEnabled: boolean;
  notifiedVersion: string | null;
  errorMessage: string | null;
  hydrated: boolean;
  hasUnreadUpdate: boolean;
  noticeModalOpen: boolean;
  hydrate: () => Promise<void>;
  checkForUpdates: (force?: boolean) => Promise<void>;
  runAutoCheck: () => Promise<void>;
  setAutoCheckEnabled: (enabled: boolean) => Promise<void>;
  markVersionNotified: (version: string) => Promise<void>;
  openNoticeModal: () => void;
  closeNoticeModal: () => void;
  dismissCurrentUpdate: () => Promise<void>;
}

function computeHasUnreadUpdate(
  status: AppUpdateStatus,
  currentVersion: string,
  latestRelease: AppReleaseInfo | null,
  isMandatory: boolean,
  dismissedVersion: string | null
): boolean {
  if (status !== 'update_available' || !latestRelease) return false;
  if (compareVersions(latestRelease.version, currentVersion) <= 0) return false;
  if (isMandatory) return true;
  return dismissedVersion !== latestRelease.version;
}

export const useUpdateStore = create<UpdateStoreState>((set, get) => ({
  status: 'idle',
  currentVersion: getCurrentAppVersion(),
  latestRelease: null,
  isMandatory: false,
  lastCheckedAt: null,
  dismissedVersion: null,
  autoCheckEnabled: true,
  notifiedVersion: null,
  errorMessage: null,
  hydrated: false,
  hasUnreadUpdate: false,
  noticeModalOpen: false,

  hydrate: async () => {
    if (get().hydrated) return;
    const currentVersion = getCurrentAppVersion();
    const cache = await loadAppUpdateCache();
    const hasUpdate =
      cache.latestRelease !== null &&
      compareVersions(cache.latestRelease.version, currentVersion) > 0;
    const isMandatory =
      hasUpdate && isReleaseMandatoryForVersion(cache.latestRelease, currentVersion);
    const status: AppUpdateStatus = hasUpdate
      ? 'update_available'
      : cache.lastCheckedAt > 0
      ? 'up_to_date'
      : 'idle';

    set({
      hydrated: true,
      currentVersion,
      latestRelease: cache.latestRelease,
      isMandatory,
      lastCheckedAt: cache.lastCheckedAt || null,
      dismissedVersion: cache.dismissedVersion,
      autoCheckEnabled: cache.autoCheckEnabled,
      notifiedVersion: cache.notifiedVersion,
      status,
      hasUnreadUpdate: computeHasUnreadUpdate(
        status,
        currentVersion,
        cache.latestRelease,
        isMandatory,
        cache.dismissedVersion
      ),
    });
  },

  checkForUpdates: async (force = false) => {
    if (get().status === 'checking') return;
    if (!get().hydrated) {
      await get().hydrate();
    }

    const prevDismissed = get().dismissedVersion;
    set({ status: 'checking', errorMessage: null });

    const result = await checkAppUpdateFromSupabase({ force });
    const nextHasUnread = computeHasUnreadUpdate(
      result.status,
      result.currentVersion,
      result.latestRelease,
      result.isMandatory,
      prevDismissed
    );

    set({
      status: result.status,
      currentVersion: result.currentVersion,
      latestRelease: result.latestRelease,
      isMandatory: result.isMandatory,
      lastCheckedAt: result.lastCheckedAt,
      errorMessage: result.errorMessage ?? null,
      hasUnreadUpdate: nextHasUnread,
    });
  },

  runAutoCheck: async () => {
    if (!get().hydrated) {
      await get().hydrate();
    }
    if (!get().autoCheckEnabled) return;
    await get().checkForUpdates(false);
  },

  setAutoCheckEnabled: async (enabled: boolean) => {
    if (!get().hydrated) {
      await get().hydrate();
    }
    const { lastCheckedAt, latestRelease, dismissedVersion, notifiedVersion } = get();
    await saveAppUpdateCache({
      lastCheckedAt: lastCheckedAt ?? 0,
      latestRelease,
      dismissedVersion,
      autoCheckEnabled: enabled,
      notifiedVersion,
    });
    set({ autoCheckEnabled: enabled });
  },

  markVersionNotified: async (version: string) => {
    if (!version) return;
    const { lastCheckedAt, latestRelease, dismissedVersion, autoCheckEnabled } = get();
    await saveAppUpdateCache({
      lastCheckedAt: lastCheckedAt ?? 0,
      latestRelease,
      dismissedVersion,
      autoCheckEnabled,
      notifiedVersion: version,
    });
    set({ notifiedVersion: version });
  },

  openNoticeModal: () => set({ noticeModalOpen: true }),

  closeNoticeModal: () => set({ noticeModalOpen: false }),

  dismissCurrentUpdate: async () => {
    const {
      latestRelease,
      isMandatory,
      lastCheckedAt,
      status,
      currentVersion,
      autoCheckEnabled,
      notifiedVersion,
    } = get();
    if (!latestRelease || isMandatory) return;
    const dismissedVersion = latestRelease.version;
    await saveAppUpdateCache({
      lastCheckedAt: lastCheckedAt ?? Date.now(),
      latestRelease,
      dismissedVersion,
      autoCheckEnabled,
      notifiedVersion,
    });
    set({
      dismissedVersion,
      hasUnreadUpdate: computeHasUnreadUpdate(
        status,
        currentVersion,
        latestRelease,
        isMandatory,
        dismissedVersion
      ),
    });
  },
}));
