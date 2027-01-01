import type { UnsplashPhotoMeta } from '../types';
import { loadAuxData, saveAuxData } from './storage';
import { fetchWithTimeout } from './fetchUtils';

const UNSPLASH_API_BASE = 'https://api.unsplash.com';
export const UNSPLASH_POOL_CACHE_KEY = 'tabos_unsplash_pool_v1';
export const UNSPLASH_POOL_TTL_MS = 12 * 60 * 60 * 1000;
export const UNSPLASH_FETCH_COUNT = 24;
export const UNSPLASH_UTM_SOURCE = 'tabos';

export type UnsplashErrorCode = 'MISSING_KEY' | 'INVALID_KEY' | 'RATE_LIMITED' | 'NETWORK_ERROR';

export class UnsplashApiError extends Error {
  readonly code: UnsplashErrorCode;

  constructor(code: UnsplashErrorCode, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

export interface UnsplashPoolCache {
  query: string;
  photos: UnsplashPhotoMeta[];
  updatedAt: number;
  page: number;
}

export interface UnsplashFetchResult {
  photos: UnsplashPhotoMeta[];
  fromCache: boolean;
  remainingQuota?: number;
}

interface UnsplashApiPhoto {
  id: string;
  width?: number;
  height?: number;
  color?: string | null;
  alt_description?: string | null;
  description?: string | null;
  urls?: {
    raw?: string;
    full?: string;
    regular?: string;
    small?: string;
  };
  links?: {
    html?: string;
    download_location?: string;
  };
  user?: {
    name?: string;
    links?: {
      html?: string;
    };
  };
}

interface UnsplashSearchResponse {
  total_pages?: number;
  results?: UnsplashApiPhoto[];
}

let memoryPoolCache: UnsplashPoolCache | null = null;
const inFlightFetches = new Map<string, Promise<UnsplashFetchResult>>();
const preloadedUrlCache = new Set<string>();
const reportedDownloadIds = new Set<string>();

function normalizeQuery(query?: string): string {
  return (query ?? '').trim().toLowerCase();
}

export function resolveUnsplashAccessKey(overrideKey?: string): string {
  const custom = overrideKey?.trim();
  if (custom) return custom;
  const envKey = (import.meta.env.VITE_UNSPLASH_ACCESS_KEY as string | undefined) ?? '';
  return envKey.trim();
}

export function getTargetWallpaperWidth(): 1920 | 2560 | 3840 {
  if (typeof window === 'undefined') return 2560;
  const screenW = window.screen?.width || 0;
  const innerW = window.innerWidth || 0;
  const logicalW = Math.max(screenW, innerW, 1280);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const physicalW = logicalW * dpr;
  if (physicalW > 2560) return 3840;
  if (physicalW > 1920) return 2560;
  return 1920;
}

export function buildUnsplashWallpaperUrl(
  rawUrl: string,
  targetWidth: 1920 | 2560 | 3840 = getTargetWallpaperWidth()
): string {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.set('auto', 'format');
    parsed.searchParams.set('fit', 'crop');
    parsed.searchParams.set('w', String(targetWidth));
    parsed.searchParams.set('q', '85');
    return parsed.toString();
  } catch {
    const sep = rawUrl.includes('?') ? '&' : '?';
    return `${rawUrl}${sep}auto=format&fit=crop&w=${targetWidth}&q=85`;
  }
}

export function buildUnsplashThumbUrl(meta: Pick<UnsplashPhotoMeta, 'thumbUrl' | 'rawUrl'>): string {
  if (meta.thumbUrl) return meta.thumbUrl;
  if (!meta.rawUrl) return '';
  try {
    const parsed = new URL(meta.rawUrl);
    parsed.searchParams.set('auto', 'format');
    parsed.searchParams.set('fit', 'crop');
    parsed.searchParams.set('w', '480');
    parsed.searchParams.set('q', '80');
    return parsed.toString();
  } catch {
    const sep = meta.rawUrl.includes('?') ? '&' : '?';
    return `${meta.rawUrl}${sep}auto=format&fit=crop&w=480&q=80`;
  }
}

function appendUtmParams(rawUrl: string): string {
  if (!rawUrl) return `https://unsplash.com/?utm_source=${UNSPLASH_UTM_SOURCE}&utm_medium=referral`;
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.set('utm_source', UNSPLASH_UTM_SOURCE);
    parsed.searchParams.set('utm_medium', 'referral');
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function buildUnsplashAttributionUrls(
  meta: Pick<UnsplashPhotoMeta, 'photographerUrl' | 'photoUrl'>
): {
  photographerHref: string;
  photoHref: string;
  unsplashHomeHref: string;
} {
  return {
    photographerHref: appendUtmParams(meta.photographerUrl),
    photoHref: appendUtmParams(meta.photoUrl),
    unsplashHomeHref: appendUtmParams('https://unsplash.com/'),
  };
}

function mapApiPhotos(items: UnsplashApiPhoto[]): UnsplashPhotoMeta[] {
  const mapped: Array<{ meta: UnsplashPhotoMeta; isLandscape: boolean }> = [];
  for (const item of items) {
    const rawUrl = item.urls?.raw || item.urls?.full || item.urls?.regular;
    if (!item.id || !rawUrl) continue;
    const w = item.width ?? 0;
    const h = item.height ?? 0;
    const isLandscape = w === 0 || h === 0 || w >= h;
    const thumbUrl = item.urls?.small || buildUnsplashThumbUrl({ thumbUrl: '', rawUrl });
    mapped.push({
      isLandscape,
      meta: {
        id: item.id,
        rawUrl,
        thumbUrl,
        color: item.color ?? undefined,
        alt: item.alt_description || item.description || undefined,
        photographerName: item.user?.name || 'Unsplash Photographer',
        photographerUrl: item.user?.links?.html || 'https://unsplash.com/',
        photoUrl: item.links?.html || 'https://unsplash.com/',
        downloadLocation: item.links?.download_location || '',
      },
    });
  }
  const landscapes = mapped.filter((entry) => entry.isLandscape).map((entry) => entry.meta);
  if (landscapes.length > 0) return landscapes;
  return mapped.map((entry) => entry.meta);
}

export async function getCachedUnsplashPool(
  expectedQuery?: string
): Promise<UnsplashPoolCache | null> {
  const normalizedExpected = expectedQuery !== undefined ? normalizeQuery(expectedQuery) : null;
  const now = Date.now();

  const isValid = (cache: UnsplashPoolCache | null): cache is UnsplashPoolCache => {
    if (!cache || !Array.isArray(cache.photos) || cache.photos.length === 0) return false;
    if (now - cache.updatedAt >= UNSPLASH_POOL_TTL_MS) return false;
    if (normalizedExpected !== null && normalizeQuery(cache.query) !== normalizedExpected) {
      return false;
    }
    return true;
  };

  if (isValid(memoryPoolCache)) {
    return memoryPoolCache;
  }

  const stored = await loadAuxData<UnsplashPoolCache>(UNSPLASH_POOL_CACHE_KEY);
  if (isValid(stored)) {
    memoryPoolCache = stored;
    return stored;
  }
  return null;
}

export async function saveUnsplashPoolCache(cache: UnsplashPoolCache): Promise<void> {
  memoryPoolCache = cache;
  await saveAuxData(UNSPLASH_POOL_CACHE_KEY, cache);
}

export function clearUnsplashMemoryPoolCache(): void {
  memoryPoolCache = null;
  inFlightFetches.clear();
  preloadedUrlCache.clear();
  reportedDownloadIds.clear();
}

export async function fetchUnsplashPool(options: {
  query?: string;
  accessKey?: string;
  forceRefresh?: boolean;
}): Promise<UnsplashFetchResult> {
  const query = normalizeQuery(options.query);
  const accessKey = resolveUnsplashAccessKey(options.accessKey);
  if (!accessKey) {
    throw new UnsplashApiError('MISSING_KEY');
  }

  if (!options.forceRefresh) {
    const cached = await getCachedUnsplashPool(query);
    if (cached) {
      return { photos: cached.photos, fromCache: true };
    }
  }

  const requestKey = `${query}::${options.forceRefresh ? 'refresh' : 'cached'}`;
  const existing = inFlightFetches.get(requestKey);
  if (existing) {
    return existing;
  }

  const run = (async (): Promise<UnsplashFetchResult> => {
    const prevCache = memoryPoolCache ?? (await loadAuxData<UnsplashPoolCache>(UNSPLASH_POOL_CACHE_KEY));
    const sameQueryPrev = prevCache && normalizeQuery(prevCache.query) === query ? prevCache : null;
    const nextPage = options.forceRefresh && sameQueryPrev ? (sameQueryPrev.page % 10) + 1 : 1;

    const endpoint = query
      ? `${UNSPLASH_API_BASE}/search/photos?query=${encodeURIComponent(query)}&orientation=landscape&content_filter=high&per_page=${UNSPLASH_FETCH_COUNT}&page=${nextPage}`
      : `${UNSPLASH_API_BASE}/photos/random?orientation=landscape&content_filter=high&count=${UNSPLASH_FETCH_COUNT}`;

    let res: Response;
    try {
      res = await fetchWithTimeout(
        endpoint,
        {
          headers: {
            Authorization: `Client-ID ${accessKey}`,
            'Accept-Version': 'v1',
          },
        },
        10_000
      );
    } catch (err) {
      throw new UnsplashApiError(
        'NETWORK_ERROR',
        err instanceof Error ? err.message : 'Network request failed'
      );
    }

    const remainingHeader = res.headers.get('X-Ratelimit-Remaining');
    const remainingQuota =
      remainingHeader !== null && Number.isFinite(Number(remainingHeader))
        ? Number(remainingHeader)
        : undefined;

    if (res.status === 401) {
      throw new UnsplashApiError('INVALID_KEY');
    }
    if (res.status === 403 || res.status === 429) {
      throw new UnsplashApiError('RATE_LIMITED');
    }
    if (!res.ok) {
      throw new UnsplashApiError('NETWORK_ERROR', `Unsplash API ${res.status}`);
    }

    const payload = (await res.json()) as UnsplashApiPhoto[] | UnsplashSearchResponse;
    const rawList = Array.isArray(payload) ? payload : payload.results ?? [];
    let photos = mapApiPhotos(rawList);

    // Search pagination may reach empty end; fall back to page 1 once when refreshing
    if (photos.length === 0 && query && nextPage > 1) {
      const fallbackEndpoint = `${UNSPLASH_API_BASE}/search/photos?query=${encodeURIComponent(query)}&orientation=landscape&content_filter=high&per_page=${UNSPLASH_FETCH_COUNT}&page=1`;
      const retryRes = await fetchWithTimeout(
        fallbackEndpoint,
        {
          headers: {
            Authorization: `Client-ID ${accessKey}`,
            'Accept-Version': 'v1',
          },
        },
        10_000
      );
      if (retryRes.ok) {
        const retryPayload = (await retryRes.json()) as UnsplashSearchResponse;
        photos = mapApiPhotos(retryPayload.results ?? []);
      }
    }

    if (photos.length > 0) {
      await saveUnsplashPoolCache({
        query,
        photos,
        updatedAt: Date.now(),
        page: photos.length > 0 ? nextPage : 1,
      });
    }

    return {
      photos,
      fromCache: false,
      remainingQuota,
    };
  })().finally(() => {
    inFlightFetches.delete(requestKey);
  });

  inFlightFetches.set(requestKey, run);
  return run;
}

export function pickNextUnsplashPhoto(
  photos: UnsplashPhotoMeta[],
  currentId?: string
): UnsplashPhotoMeta | null {
  if (!Array.isArray(photos) || photos.length === 0) return null;
  if (!currentId) return photos[0];
  const idx = photos.findIndex((p) => p.id === currentId);
  if (idx === -1) return photos[0];
  return photos[(idx + 1) % photos.length];
}

export async function preloadImageUrl(url: string): Promise<boolean> {
  if (!url || typeof Image === 'undefined') return false;
  if (preloadedUrlCache.has(url)) return true;

  return new Promise<boolean>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch {
        // decode rejection does not invalidate browser HTTP cache
      }
      if (preloadedUrlCache.size >= 24) {
        const first = preloadedUrlCache.values().next().value;
        if (first) preloadedUrlCache.delete(first);
      }
      preloadedUrlCache.add(url);
      resolve(true);
    };
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

export function scheduleNextPhotoPreload(
  photos: UnsplashPhotoMeta[],
  currentId?: string
): void {
  const next = pickNextUnsplashPhoto(photos, currentId);
  if (!next || next.id === currentId) return;
  const targetUrl = buildUnsplashWallpaperUrl(next.rawUrl);
  if (!targetUrl || preloadedUrlCache.has(targetUrl)) return;

  const run = () => {
    void preloadImageUrl(targetUrl);
  };
  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    (window as Window & { requestIdleCallback: (cb: () => void) => number }).requestIdleCallback(
      run
    );
  } else {
    setTimeout(run, 300);
  }
}

export async function triggerUnsplashDownload(
  downloadLocation: string,
  photoId: string,
  accessKeyOverride?: string
): Promise<void> {
  if (!downloadLocation || !photoId) return;
  if (reportedDownloadIds.has(photoId)) return;
  try {
    const parsed = new URL(downloadLocation);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'api.unsplash.com') return;
  } catch {
    return;
  }
  const key = resolveUnsplashAccessKey(accessKeyOverride);
  if (!key) return;
  reportedDownloadIds.add(photoId);
  try {
    await fetchWithTimeout(
      downloadLocation,
      {
        headers: {
          Authorization: `Client-ID ${key}`,
          'Accept-Version': 'v1',
        },
      },
      6_000
    );
  } catch {
    // non-blocking telemetry requirement
  }
}
