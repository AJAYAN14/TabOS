import type { BingPhotoMeta } from '../types';
import { isExtensionEnv } from './browser';
import { fetchWithTimeout } from './fetchUtils';
import { loadAuxData, saveAuxData } from './storage';
import { getTargetWallpaperWidth, preloadImageUrl } from './unsplash';

export const BING_POOL_CACHE_KEY = 'tabos_bing_pool_v1';
export const BING_POOL_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
export const BING_DEFAULT_HOST = 'https://www.bing.com';
export const BING_FALLBACK_HOST = 'https://cn.bing.com';

export interface BingPoolCache {
  photos: BingPhotoMeta[];
  updatedAt: number;
}

export interface BingFetchResult {
  photos: BingPhotoMeta[];
  fromCache: boolean;
}

interface BingApiImage {
  startdate?: string;
  fullstartdate?: string;
  url?: string;
  urlbase?: string;
  copyright?: string;
  copyrightlink?: string;
  title?: string;
  hsh?: string;
}

interface BingApiResponse {
  images?: BingApiImage[];
}

let memoryBingPoolCache: BingPoolCache | null = null;
let inFlightBingFetch: Promise<BingFetchResult> | null = null;

function normalizeBingHost(host?: string): string {
  if (!host) return BING_DEFAULT_HOST;
  return host.replace(/\/+$/, '');
}

function normalizeUrlBase(urlBase?: string): string {
  if (!urlBase) return '';
  if (urlBase.startsWith('http://') || urlBase.startsWith('https://')) {
    try {
      const parsed = new URL(urlBase);
      return `${parsed.pathname}${parsed.search}`;
    } catch {
      return urlBase;
    }
  }
  return urlBase.startsWith('/') ? urlBase : `/${urlBase}`;
}

export function formatBingDateLabel(startdate?: string): string {
  if (!startdate || startdate.length !== 8) return '';
  return `${startdate.slice(0, 4)}-${startdate.slice(4, 6)}-${startdate.slice(6, 8)}`;
}

export function buildBingWallpaperUrl(
  meta: Pick<BingPhotoMeta, 'urlBase' | 'host'>,
  targetWidth: 1920 | 2560 | 3840 = getTargetWallpaperWidth()
): string {
  const urlBase = normalizeUrlBase(meta.urlBase);
  if (!urlBase) return '';
  const host = normalizeBingHost(meta.host);
  const suffix = targetWidth > 1920 ? '_UHD.jpg' : '_1920x1080.jpg';
  return `${host}${urlBase}${suffix}`;
}

export function buildBingThumbUrl(
  meta: Pick<BingPhotoMeta, 'urlBase' | 'host'>
): string {
  const urlBase = normalizeUrlBase(meta.urlBase);
  if (!urlBase) return '';
  const host = normalizeBingHost(meta.host);
  return `${host}${urlBase}_400x240.jpg`;
}

export function buildBingAttributionHref(meta: Pick<BingPhotoMeta, 'copyrightLink' | 'host'>): string {
  const raw = meta.copyrightLink?.trim();
  if (!raw || raw.toLowerCase().startsWith('javascript:')) {
    return normalizeBingHost(meta.host);
  }
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    return raw;
  }
  return `${normalizeBingHost(meta.host)}${raw.startsWith('/') ? raw : `/${raw}`}`;
}

function mapBingImages(items: BingApiImage[], host: string): BingPhotoMeta[] {
  const normalizedHost = normalizeBingHost(host);
  const result: BingPhotoMeta[] = [];

  for (const item of items) {
    const urlBase = normalizeUrlBase(item.urlbase);
    if (!urlBase) continue;
    const startdate = (item.startdate ?? '').trim();
    const id = item.hsh
      ? `bing_${startdate || 'daily'}_${item.hsh}`
      : `bing_${startdate || 'daily'}_${urlBase}`;
    const copyright = (item.copyright ?? '').trim();
    const title = (item.title ?? '').trim() || copyright.split('(')[0].trim() || 'Bing Daily Wallpaper';

    result.push({
      id,
      startdate,
      title,
      copyright: copyright || title,
      copyrightLink: (item.copyrightlink ?? '').trim(),
      urlBase,
      host: normalizedHost,
    });
  }

  return result;
}

function mergeDedupeBingPhotos(lists: BingPhotoMeta[][]): BingPhotoMeta[] {
  const seen = new Set<string>();
  const merged: BingPhotoMeta[] = [];
  for (const list of lists) {
    for (const item of list) {
      const key = item.urlBase;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
}

export async function getCachedBingPool(): Promise<BingPoolCache | null> {
  const now = Date.now();
  const isValid = (cache: BingPoolCache | null): cache is BingPoolCache =>
    Boolean(
      cache &&
        Array.isArray(cache.photos) &&
        cache.photos.length > 0 &&
        now - cache.updatedAt < BING_POOL_TTL_MS
    );

  if (isValid(memoryBingPoolCache)) {
    return memoryBingPoolCache;
  }

  const stored = await loadAuxData<BingPoolCache>(BING_POOL_CACHE_KEY);
  if (isValid(stored)) {
    memoryBingPoolCache = stored;
    return stored;
  }
  return null;
}

export async function saveBingPoolCache(cache: BingPoolCache): Promise<void> {
  memoryBingPoolCache = cache;
  await saveAuxData(BING_POOL_CACHE_KEY, cache);
}

export function clearBingMemoryPoolCache(): void {
  memoryBingPoolCache = null;
  inFlightBingFetch = null;
}

interface EndpointTarget {
  fetchBase: string;
  imageHost: string;
}

export const BING_GLOBAL_HOST = 'https://global.bing.com';

export async function ensureBingHostPermission(): Promise<boolean> {
  if (!isExtensionEnv() || !chrome.permissions) return true;
  const origins = ['https://*.bing.com/*'];
  try {
    const granted = await chrome.permissions.contains({ origins });
    if (granted) return true;
    return await chrome.permissions.request({ origins });
  } catch {
    return false;
  }
}

function getEndpointTargets(): EndpointTarget[] {
  const targets: EndpointTarget[] = [];
  if (import.meta.env?.DEV && !isExtensionEnv()) {
    targets.push({ fetchBase: '/__bing_api', imageHost: BING_DEFAULT_HOST });
  }
  targets.push({ fetchBase: BING_DEFAULT_HOST, imageHost: BING_DEFAULT_HOST });
  targets.push({ fetchBase: BING_FALLBACK_HOST, imageHost: BING_FALLBACK_HOST });
  targets.push({ fetchBase: BING_GLOBAL_HOST, imageHost: BING_GLOBAL_HOST });
  return targets;
}

async function fetchBingViaBackground(): Promise<BingPhotoMeta[] | null> {
  if (!isExtensionEnv() || !chrome.runtime?.sendMessage) return null;
  try {
    const res = await new Promise<{
      ok?: boolean;
      host?: string;
      images?: BingApiImage[];
      error?: string;
    } | null>((resolve) => {
      try {
        chrome.runtime.sendMessage({ action: 'fetch_bing_wallpapers' }, (response) => {
          if (chrome.runtime.lastError) {
            resolve(null);
            return;
          }
          resolve(response ?? null);
        });
      } catch {
        resolve(null);
      }
    });
    if (res?.ok && Array.isArray(res.images) && res.images.length > 0) {
      return mergeDedupeBingPhotos([mapBingImages(res.images, res.host || BING_DEFAULT_HOST)]);
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchBingPage(
  fetchBase: string,
  idx: number,
  count: number
): Promise<BingApiImage[]> {
  // Intentionally omit `mkt` so Bing automatically adapts to the user's network region
  const endpoint = `${fetchBase}/HPImageArchive.aspx?format=js&idx=${idx}&n=${count}&uhd=1`;
  const res = await fetchWithTimeout(endpoint, { credentials: 'omit' }, 8_000);
  if (!res.ok) {
    throw new Error(`Bing API ${res.status}`);
  }
  const payload = (await res.json()) as BingApiResponse;
  return Array.isArray(payload.images) ? payload.images : [];
}

async function fetchFromTarget(target: EndpointTarget): Promise<BingPhotoMeta[]> {
  const firstPage = await fetchBingPage(target.fetchBase, 0, 8);
  let secondPage: BingApiImage[] = [];
  try {
    secondPage = await fetchBingPage(target.fetchBase, 7, 8);
  } catch {
    // Non-fatal: first 8 days are already sufficient
  }
  return mergeDedupeBingPhotos([
    mapBingImages(firstPage, target.imageHost),
    mapBingImages(secondPage, target.imageHost),
  ]);
}

export async function fetchBingPool(options?: {
  forceRefresh?: boolean;
}): Promise<BingFetchResult> {
  if (!options?.forceRefresh) {
    const cached = await getCachedBingPool();
    if (cached) {
      return { photos: cached.photos, fromCache: true };
    }
  }

  if (inFlightBingFetch) {
    return inFlightBingFetch;
  }

  const run = (async (): Promise<BingFetchResult> => {
    // In Chrome extension mode, prefer the background service worker to avoid page CORS/redirect issues
    const bgPhotos = await fetchBingViaBackground();
    if (bgPhotos && bgPhotos.length > 0) {
      await saveBingPoolCache({
        photos: bgPhotos,
        updatedAt: Date.now(),
      });
      return { photos: bgPhotos, fromCache: false };
    }

    const targets = getEndpointTargets();
    let lastError: unknown = null;

    for (const target of targets) {
      try {
        const photos = await fetchFromTarget(target);
        if (photos.length > 0) {
          await saveBingPoolCache({
            photos,
            updatedAt: Date.now(),
          });
          return { photos, fromCache: false };
        }
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Failed to fetch Bing wallpapers');
  })().finally(() => {
    inFlightBingFetch = null;
  });

  inFlightBingFetch = run;
  return run;
}

export function pickNextBingPhoto(
  photos: BingPhotoMeta[],
  currentId?: string
): BingPhotoMeta | null {
  if (!Array.isArray(photos) || photos.length === 0) return null;
  if (!currentId) return photos[0];
  const idx = photos.findIndex((p) => p.id === currentId || p.urlBase === currentId);
  if (idx === -1) return photos[0];
  return photos[(idx + 1) % photos.length];
}

export function scheduleNextBingPhotoPreload(
  photos: BingPhotoMeta[],
  currentId?: string
): void {
  const next = pickNextBingPhoto(photos, currentId);
  if (!next || next.id === currentId) return;
  const targetUrl = buildBingWallpaperUrl(next);
  if (!targetUrl) return;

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
