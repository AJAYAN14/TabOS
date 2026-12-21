import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BING_DEFAULT_HOST,
  BING_FALLBACK_HOST,
  buildBingAttributionHref,
  buildBingThumbUrl,
  buildBingWallpaperUrl,
  clearBingMemoryPoolCache,
  fetchBingPool,
  formatBingDateLabel,
  pickNextBingPhoto,
} from '../bing';
import { migrateAndNormalizePersistedState } from '../../store/slices/persistence';
import type { BingPhotoMeta } from '../../types';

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
  clearBingMemoryPoolCache();
  globalThis.fetch = originalFetch;
  if (originalLocalStorage === undefined) {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  } else {
    (globalThis as { localStorage?: Storage }).localStorage = originalLocalStorage;
  }
  vi.restoreAllMocks();
});

describe('Bing URL builders & helpers', () => {
  it('builds UHD URL for >1920 screens and 1920x1080 otherwise', () => {
    const meta = { urlBase: '/th?id=OHR.TestPhoto', host: BING_DEFAULT_HOST };
    expect(buildBingWallpaperUrl(meta, 3840)).toBe(`${BING_DEFAULT_HOST}/th?id=OHR.TestPhoto_UHD.jpg`);
    expect(buildBingWallpaperUrl(meta, 2560)).toBe(`${BING_DEFAULT_HOST}/th?id=OHR.TestPhoto_UHD.jpg`);
    expect(buildBingWallpaperUrl(meta, 1920)).toBe(
      `${BING_DEFAULT_HOST}/th?id=OHR.TestPhoto_1920x1080.jpg`
    );
    expect(buildBingThumbUrl(meta)).toBe(`${BING_DEFAULT_HOST}/th?id=OHR.TestPhoto_400x240.jpg`);
  });

  it('formats YYYYMMDD startdate and builds safe attribution href', () => {
    expect(formatBingDateLabel('20261221')).toBe('2026-12-21');
    expect(formatBingDateLabel('')).toBe('');
    expect(
      buildBingAttributionHref({
        copyrightLink: '/search?q=test',
        host: BING_DEFAULT_HOST,
      })
    ).toBe(`${BING_DEFAULT_HOST}/search?q=test`);
    expect(
      buildBingAttributionHref({
        copyrightLink: '',
        host: BING_DEFAULT_HOST,
      })
    ).toBe(BING_DEFAULT_HOST);
  });
});

describe('Bing pool fetching, deduplication, fallback, and persistence', () => {
  it('fetches two pages without restricting mkt, deduplicates overlap, and caches result', async () => {
    (globalThis as { localStorage?: Storage }).localStorage = createMockStorage();

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      expect(url).not.toContain('mkt=');
      if (url.includes('idx=0')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              images: [
                {
                  startdate: '20261221',
                  urlbase: '/th?id=OHR.Day1',
                  title: 'Snow Peaks',
                  copyright: 'Snow Peaks (© Photographer A)',
                  copyrightlink: '/search?q=snow',
                  hsh: 'aaa',
                },
                {
                  startdate: '20261220',
                  urlbase: '/th?id=OHR.Day2',
                  title: 'Autumn Forest',
                  copyright: 'Autumn Forest (© Photographer B)',
                  copyrightlink: '/search?q=forest',
                  hsh: 'bbb',
                },
              ],
            }),
            { status: 200 }
          )
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            images: [
              {
                startdate: '20261220',
                urlbase: '/th?id=OHR.Day2',
                title: 'Autumn Forest',
                copyright: 'Autumn Forest (© Photographer B)',
                copyrightlink: '/search?q=forest',
                hsh: 'bbb',
              },
              {
                startdate: '20261219',
                urlbase: '/th?id=OHR.Day3',
                title: 'Ocean Waves',
                copyright: 'Ocean Waves (© Photographer C)',
                copyrightlink: '/search?q=ocean',
                hsh: 'ccc',
              },
            ],
          }),
          { status: 200 }
        )
      );
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const first = await fetchBingPool();
    expect(first.fromCache).toBe(false);
    expect(first.photos.map((p) => p.urlBase)).toEqual([
      '/th?id=OHR.Day1',
      '/th?id=OHR.Day2',
      '/th?id=OHR.Day3',
    ]);

    const second = await fetchBingPool();
    expect(second.fromCache).toBe(true);
    expect(second.photos).toHaveLength(3);
  });

  it('falls back to cn.bing.com if www.bing.com fails', async () => {
    (globalThis as { localStorage?: Storage }).localStorage = createMockStorage();

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.startsWith(BING_FALLBACK_HOST)) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              images: [
                {
                  startdate: '20261221',
                  urlbase: '/th?id=OHR.CNPhoto',
                  title: 'CN Photo',
                  copyright: 'CN Photo (© Bing)',
                  hsh: 'cn1',
                },
              ],
            }),
            { status: 200 }
          )
        );
      }
      return Promise.reject(new Error('network error'));
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await fetchBingPool({ forceRefresh: true });
    expect(res.photos).toHaveLength(1);
    expect(res.photos[0].host).toBe(BING_FALLBACK_HOST);
  });

  it('rotates through Bing pool cyclically', () => {
    const photos: BingPhotoMeta[] = [
      {
        id: 'p1',
        startdate: '20261221',
        title: 'One',
        copyright: 'One',
        copyrightLink: '',
        urlBase: '/th?id=OHR.1',
        host: BING_DEFAULT_HOST,
      },
      {
        id: 'p2',
        startdate: '20261220',
        title: 'Two',
        copyright: 'Two',
        copyrightLink: '',
        urlBase: '/th?id=OHR.2',
        host: BING_DEFAULT_HOST,
      },
    ];
    expect(pickNextBingPhoto(photos, 'p1')?.id).toBe('p2');
    expect(pickNextBingPhoto(photos, 'p2')?.id).toBe('p1');
    expect(pickNextBingPhoto(photos, 'unknown')?.id).toBe('p1');
  });

  it('falls back to preset if persisted bing background lacks src and urlBase', () => {
    const res = migrateAndNormalizePersistedState({
      version: 6,
      screens: [{ id: 's1', name: 'S1', layout: [] }],
      settings: {
        background: {
          type: 'bing',
          src: '',
        },
      },
    });
    expect(res).not.toBeNull();
    expect(res!.settings.background.type).toBe('preset');
    expect(res!.settings.background.src).toBe('bg-1');
  });
});
