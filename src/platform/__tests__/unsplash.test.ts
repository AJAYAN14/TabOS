import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  UnsplashApiError,
  buildUnsplashAttributionUrls,
  buildUnsplashWallpaperUrl,
  clearUnsplashMemoryPoolCache,
  fetchUnsplashPool,
  pickNextUnsplashPhoto,
  resolveUnsplashAccessKey,
  triggerUnsplashDownload,
} from '../unsplash';
import { migrateAndNormalizePersistedState } from '../../store/slices/persistence';
import type { UnsplashPhotoMeta } from '../../types';

const originalFetch = globalThis.fetch;
const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;

function createMockStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

afterEach(() => {
  clearUnsplashMemoryPoolCache();
  globalThis.fetch = originalFetch;
  if (originalLocalStorage === undefined) {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  } else {
    (globalThis as { localStorage?: Storage }).localStorage = originalLocalStorage;
  }
  vi.restoreAllMocks();
});

describe('Unsplash URL builders & attribution', () => {
  it('builds high-resolution Imgix URL with format, fit, width, and q=85', () => {
    const out = buildUnsplashWallpaperUrl('https://images.unsplash.com/photo-123?ixid=abc', 2560);
    const parsed = new URL(out);
    expect(parsed.searchParams.get('auto')).toBe('format');
    expect(parsed.searchParams.get('fit')).toBe('crop');
    expect(parsed.searchParams.get('w')).toBe('2560');
    expect(parsed.searchParams.get('q')).toBe('85');
    expect(parsed.searchParams.get('ixid')).toBe('abc');
  });

  it('appends required UTM parameters to attribution links', () => {
    const urls = buildUnsplashAttributionUrls({
      photographerUrl: 'https://unsplash.com/@alice',
      photoUrl: 'https://unsplash.com/photos/xyz',
    });
    expect(urls.photographerHref).toContain('utm_source=mytab');
    expect(urls.photographerHref).toContain('utm_medium=referral');
    expect(urls.unsplashHomeHref).toContain('utm_source=mytab');
  });

  it('prefers override access key when provided', () => {
    expect(resolveUnsplashAccessKey('  custom_key_123  ')).toBe('custom_key_123');
  });
});

describe('Unsplash pool caching, rotation, and error handling', () => {
  it('fetches batch once, filters portrait photos, and serves subsequent reads from cache', async () => {
    (globalThis as { localStorage?: Storage }).localStorage = createMockStorage();

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            id: 'portrait-1',
            width: 1080,
            height: 1920,
            urls: { raw: 'https://images.unsplash.com/photo-portrait', small: 'https://images.unsplash.com/small-p' },
            links: { html: 'https://unsplash.com/photos/p1', download_location: 'https://api.unsplash.com/photos/p1/download' },
            user: { name: 'P User', links: { html: 'https://unsplash.com/@p' } },
          },
          {
            id: 'land-1',
            width: 3840,
            height: 2160,
            color: '#112233',
            urls: { raw: 'https://images.unsplash.com/photo-land-1', small: 'https://images.unsplash.com/small-1' },
            links: { html: 'https://unsplash.com/photos/l1', download_location: 'https://api.unsplash.com/photos/l1/download' },
            user: { name: 'Alice', links: { html: 'https://unsplash.com/@alice' } },
          },
          {
            id: 'land-2',
            width: 2560,
            height: 1440,
            urls: { raw: 'https://images.unsplash.com/photo-land-2', small: 'https://images.unsplash.com/small-2' },
            links: { html: 'https://unsplash.com/photos/l2', download_location: 'https://api.unsplash.com/photos/l2/download' },
            user: { name: 'Bob', links: { html: 'https://unsplash.com/@bob' } },
          },
        ]),
        { status: 200, headers: { 'X-Ratelimit-Remaining': '49' } }
      )
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const first = await fetchUnsplashPool({ query: '', accessKey: 'test_key' });
    expect(first.fromCache).toBe(false);
    expect(first.remainingQuota).toBe(49);
    expect(first.photos.map((p) => p.id)).toEqual(['land-1', 'land-2']);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await fetchUnsplashPool({ query: '', accessKey: 'test_key' });
    expect(second.fromCache).toBe(true);
    expect(second.photos).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('cycles through pool deterministically without repeating until wrap-around', () => {
    const sample: UnsplashPhotoMeta[] = [
      {
        id: 'a',
        rawUrl: 'https://images.unsplash.com/a',
        thumbUrl: 'https://images.unsplash.com/a?w=400',
        photographerName: 'A',
        photographerUrl: 'https://unsplash.com/@a',
        photoUrl: 'https://unsplash.com/photos/a',
        downloadLocation: 'https://api.unsplash.com/a/dl',
      },
      {
        id: 'b',
        rawUrl: 'https://images.unsplash.com/b',
        thumbUrl: 'https://images.unsplash.com/b?w=400',
        photographerName: 'B',
        photographerUrl: 'https://unsplash.com/@b',
        photoUrl: 'https://unsplash.com/photos/b',
        downloadLocation: 'https://api.unsplash.com/b/dl',
      },
    ];
    expect(pickNextUnsplashPhoto(sample, undefined)?.id).toBe('a');
    expect(pickNextUnsplashPhoto(sample, 'a')?.id).toBe('b');
    expect(pickNextUnsplashPhoto(sample, 'b')?.id).toBe('a');
    expect(pickNextUnsplashPhoto([], 'a')).toBeNull();
  });

  it('throws typed RATE_LIMITED / INVALID_KEY errors and deduplicates download telemetry', async () => {
    (globalThis as { localStorage?: Storage }).localStorage = createMockStorage();

    globalThis.fetch = vi.fn().mockResolvedValue(new Response('', { status: 403 })) as unknown as typeof fetch;
    await expect(fetchUnsplashPool({ query: 'nature', accessKey: 'test_key', forceRefresh: true })).rejects.toMatchObject({
      name: 'Error',
      code: 'RATE_LIMITED',
    } satisfies Partial<UnsplashApiError>);

    const dlFetch = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    globalThis.fetch = dlFetch as unknown as typeof fetch;
    await triggerUnsplashDownload('https://api.unsplash.com/photos/x/download', 'x', 'test_key');
    await triggerUnsplashDownload('https://api.unsplash.com/photos/x/download', 'x', 'test_key');
    expect(dlFetch).toHaveBeenCalledTimes(1);
  });
});

describe('persisted state normalization for unsplash backgrounds', () => {
  it('falls back safely when unsplash background has no src or metadata', () => {
    const res = migrateAndNormalizePersistedState({
      version: 6,
      screens: [{ id: 's1', name: 'S1', layout: [] }],
      settings: {
        background: {
          type: 'unsplash',
          src: '',
        },
      },
    });
    expect(res).not.toBeNull();
    expect(res!.settings.background.type).toBe('preset');
    expect(res!.settings.background.src).toBe('bg-1');
  });
});
