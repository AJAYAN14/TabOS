import { getSupabaseClient, getSupabaseConfig } from './client';
import { loadAuxData, saveAuxData } from '../../platform/storage';

export type AppReleaseChannel = 'stable' | 'beta';

export interface AppReleaseInfo {
  version: string;
  channel: AppReleaseChannel;
  title: string;
  release_notes: string;
  download_url: string;
  release_page_url: string;
  min_supported_version: string;
  is_mandatory: boolean;
  published_at: string;
}

export interface AppUpdateCachePayload {
  lastCheckedAt: number;
  latestRelease: AppReleaseInfo | null;
  dismissedVersion: string | null;
  autoCheckEnabled: boolean;
  notifiedVersion: string | null;
}

export interface AppUpdateCheckResult {
  status: 'up_to_date' | 'update_available' | 'unconfigured' | 'error';
  currentVersion: string;
  latestRelease: AppReleaseInfo | null;
  isMandatory: boolean;
  lastCheckedAt: number | null;
  errorMessage?: string;
}

export const DEFAULT_APP_VERSION = '1.2.0';
export const DEFAULT_DOWNLOAD_URL =
  'https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip';
export const DEFAULT_RELEASE_PAGE_URL = 'https://github.com/AJAYAN14/TabOS/releases/latest';
export const APP_UPDATE_CACHE_KEY = 'tabos_app_update_cache_v1';
export const APP_UPDATE_CHECK_COOLDOWN_MS = 6 * 60 * 60 * 1000;

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

function parseSemver(raw: string): ParsedSemver | null {
  if (typeof raw !== 'string') return null;
  const match = SEMVER_RE.exec(raw.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split('.').filter(Boolean) : [],
  };
}

/**
 * 语义化版本比较：a > b 返回 1，a < b 返回 -1，相等返回 0。
 * 无法解析时按 0 处理，避免误报更新。
 */
export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  const aPre = pa.prerelease;
  const bPre = pb.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i++) {
    const ai = aPre[i];
    const bi = bPre[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;

    const aNum = /^\d+$/.test(ai);
    const bNum = /^\d+$/.test(bi);
    if (aNum && bNum) {
      const an = Number(ai);
      const bn = Number(bi);
      if (an !== bn) return an > bn ? 1 : -1;
    } else if (aNum !== bNum) {
      return aNum ? -1 : 1;
    } else {
      return ai > bi ? 1 : -1;
    }
  }
  return 0;
}

export function getCurrentAppVersion(): string {
  try {
    if (typeof chrome !== 'undefined' && typeof chrome.runtime?.getManifest === 'function') {
      const manifestVersion = chrome.runtime.getManifest()?.version;
      if (typeof manifestVersion === 'string' && parseSemver(manifestVersion)) {
        return manifestVersion.trim();
      }
    }
  } catch {
    // 非扩展环境降级到默认版本常量
  }
  return DEFAULT_APP_VERSION;
}

function isSafeHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeAppReleaseRow(row: unknown): AppReleaseInfo | null {
  if (!row || typeof row !== 'object') return null;
  const item = row as Record<string, unknown>;
  const version = typeof item.version === 'string' ? item.version.trim() : '';
  if (!parseSemver(version)) return null;

  const channel: AppReleaseChannel = item.channel === 'beta' ? 'beta' : 'stable';
  const title =
    typeof item.title === 'string' && item.title.trim()
      ? item.title.trim()
      : `TabOS v${version}`;
  const releaseNotes = typeof item.release_notes === 'string' ? item.release_notes.trim() : '';
  const downloadUrl = isSafeHttpsUrl(item.download_url)
    ? item.download_url.trim()
    : DEFAULT_DOWNLOAD_URL;
  const releasePageUrl = isSafeHttpsUrl(item.release_page_url)
    ? item.release_page_url.trim()
    : DEFAULT_RELEASE_PAGE_URL;
  const minSupportedRaw =
    typeof item.min_supported_version === 'string' ? item.min_supported_version.trim() : '';
  const minSupportedVersion = parseSemver(minSupportedRaw) ? minSupportedRaw : '';
  const publishedAt =
    typeof item.published_at === 'string' && item.published_at.trim()
      ? item.published_at.trim()
      : '';

  return {
    version,
    channel,
    title,
    release_notes: releaseNotes,
    download_url: downloadUrl,
    release_page_url: releasePageUrl,
    min_supported_version: minSupportedVersion,
    is_mandatory: Boolean(item.is_mandatory),
    published_at: publishedAt,
  };
}

export function isReleaseMandatoryForVersion(
  release: AppReleaseInfo | null,
  currentVersion: string
): boolean {
  if (!release) return false;
  if (release.is_mandatory) return true;
  if (
    release.min_supported_version &&
    compareVersions(currentVersion, release.min_supported_version) < 0
  ) {
    return true;
  }
  return false;
}

export async function loadAppUpdateCache(): Promise<AppUpdateCachePayload> {
  const cached = await loadAuxData<Partial<AppUpdateCachePayload>>(APP_UPDATE_CACHE_KEY);
  return {
    lastCheckedAt:
      typeof cached?.lastCheckedAt === 'number' && Number.isFinite(cached.lastCheckedAt)
        ? cached.lastCheckedAt
        : 0,
    latestRelease: sanitizeAppReleaseRow(cached?.latestRelease),
    dismissedVersion:
      typeof cached?.dismissedVersion === 'string' && parseSemver(cached.dismissedVersion)
        ? cached.dismissedVersion.trim()
        : null,
    autoCheckEnabled: cached?.autoCheckEnabled !== false,
    notifiedVersion:
      typeof cached?.notifiedVersion === 'string' && parseSemver(cached.notifiedVersion)
        ? cached.notifiedVersion.trim()
        : null,
  };
}

export async function saveAppUpdateCache(payload: AppUpdateCachePayload): Promise<void> {
  await saveAuxData(APP_UPDATE_CACHE_KEY, payload);
}

export async function checkAppUpdateFromSupabase(options?: {
  channel?: AppReleaseChannel;
  force?: boolean;
}): Promise<AppUpdateCheckResult> {
  const currentVersion = getCurrentAppVersion();
  const channel: AppReleaseChannel = options?.channel ?? 'stable';
  const force = Boolean(options?.force);

  const cache = await loadAppUpdateCache();

  if (!getSupabaseConfig().configured) {
    return {
      status: 'unconfigured',
      currentVersion,
      latestRelease: cache.latestRelease,
      isMandatory: false,
      lastCheckedAt: cache.lastCheckedAt || null,
    };
  }

  const now = Date.now();
  if (
    !force &&
    cache.lastCheckedAt > 0 &&
    now - cache.lastCheckedAt < APP_UPDATE_CHECK_COOLDOWN_MS
  ) {
    const hasUpdate =
      cache.latestRelease !== null &&
      compareVersions(cache.latestRelease.version, currentVersion) > 0;
    return {
      status: hasUpdate ? 'update_available' : 'up_to_date',
      currentVersion,
      latestRelease: cache.latestRelease,
      isMandatory: hasUpdate && isReleaseMandatoryForVersion(cache.latestRelease, currentVersion),
      lastCheckedAt: cache.lastCheckedAt,
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      status: 'unconfigured',
      currentVersion,
      latestRelease: cache.latestRelease,
      isMandatory: false,
      lastCheckedAt: cache.lastCheckedAt || null,
    };
  }

  try {
    const { data, error } = await supabase
      .from('tabos_app_releases')
      .select(
        'version, channel, title, release_notes, download_url, release_page_url, min_supported_version, is_mandatory, published_at'
      )
      .eq('channel', channel)
      .eq('is_published', true)
      .order('published_at', { ascending: false })
      .limit(10);

    if (error) {
      return {
        status: 'error',
        currentVersion,
        latestRelease: cache.latestRelease,
        isMandatory: false,
        lastCheckedAt: cache.lastCheckedAt || null,
        errorMessage: error.message || '版本检查失败',
      };
    }

    const candidates = Array.isArray(data)
      ? data
          .map((row) => sanitizeAppReleaseRow(row))
          .filter((item): item is AppReleaseInfo => item !== null)
      : [];

    // 按语义化版本号选取最高版本，而非仅依赖发布时间顺序
    let latestRelease: AppReleaseInfo | null = null;
    for (const item of candidates) {
      if (!latestRelease || compareVersions(item.version, latestRelease.version) > 0) {
        latestRelease = item;
      }
    }

    await saveAppUpdateCache({
      lastCheckedAt: now,
      latestRelease,
      dismissedVersion: cache.dismissedVersion,
      autoCheckEnabled: cache.autoCheckEnabled,
      notifiedVersion: cache.notifiedVersion,
    });

    const hasUpdate =
      latestRelease !== null && compareVersions(latestRelease.version, currentVersion) > 0;

    return {
      status: hasUpdate ? 'update_available' : 'up_to_date',
      currentVersion,
      latestRelease,
      isMandatory: hasUpdate && isReleaseMandatoryForVersion(latestRelease, currentVersion),
      lastCheckedAt: now,
    };
  } catch (err) {
    return {
      status: 'error',
      currentVersion,
      latestRelease: cache.latestRelease,
      isMandatory: false,
      lastCheckedAt: cache.lastCheckedAt || null,
      errorMessage: err instanceof Error ? err.message : '网络异常，请稍后重试',
    };
  }
}
