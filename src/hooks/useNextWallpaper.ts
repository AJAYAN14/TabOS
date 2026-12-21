import { useCallback, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import { WALLPAPER_PRESETS } from '../data/presets';
import {
  buildUnsplashWallpaperUrl,
  fetchUnsplashPool,
  getCachedUnsplashPool,
  pickNextUnsplashPhoto,
  preloadImageUrl,
  scheduleNextPhotoPreload,
  triggerUnsplashDownload,
} from '../platform/unsplash';
import {
  buildBingWallpaperUrl,
  fetchBingPool,
  getCachedBingPool,
  pickNextBingPhoto,
  scheduleNextBingPhotoPreload,
} from '../platform/bing';

export function useNextWallpaper(): () => Promise<void> {
  const inFlightRef = useRef(false);

  return useCallback(async () => {
    const { settings: currentSettings, updateSettings: applySettings } = useAppStore.getState();
    const bg = currentSettings.background;

    if (bg.type === 'unsplash') {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        const cached = await getCachedUnsplashPool(bg.unsplashQuery);
        let pool = cached?.photos ?? [];

        if (pool.length === 0) {
          const fetched = await fetchUnsplashPool({
            query: bg.unsplashQuery,
            accessKey: bg.unsplashAccessKey,
          });
          pool = fetched.photos;
        }

        const nextPhoto = pickNextUnsplashPhoto(pool, bg.unsplashMeta?.id ?? bg.src);
        if (!nextPhoto) return;

        const highResUrl = buildUnsplashWallpaperUrl(nextPhoto.rawUrl);
        if (highResUrl) {
          void preloadImageUrl(highResUrl);
        }

        const latestBg = useAppStore.getState().settings.background;
        if (latestBg.type !== 'unsplash') return;

        applySettings({
          background: {
            ...latestBg,
            type: 'unsplash',
            src: nextPhoto.id,
            unsplashMeta: nextPhoto,
            unsplashLastChangedAt: Date.now(),
          },
        });

        void triggerUnsplashDownload(
          nextPhoto.downloadLocation,
          nextPhoto.id,
          latestBg.unsplashAccessKey
        );
        scheduleNextPhotoPreload(pool, nextPhoto.id);
      } catch {
        // 离线或限流时静默保持当前壁纸
      } finally {
        inFlightRef.current = false;
      }
      return;
    }

    if (bg.type === 'bing') {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        const cached = await getCachedBingPool();
        let pool = cached?.photos ?? [];

        if (pool.length === 0) {
          const fetched = await fetchBingPool();
          pool = fetched.photos;
        }

        const nextPhoto = pickNextBingPhoto(pool, bg.bingMeta?.id ?? bg.src);
        if (!nextPhoto) return;

        const highResUrl = buildBingWallpaperUrl(nextPhoto);
        if (highResUrl) {
          void preloadImageUrl(highResUrl);
        }

        const latestBg = useAppStore.getState().settings.background;
        if (latestBg.type !== 'bing') return;

        applySettings({
          background: {
            ...latestBg,
            type: 'bing',
            src: nextPhoto.id,
            bingMeta: nextPhoto,
            bingLastChangedAt: Date.now(),
          },
        });
        scheduleNextBingPhotoPreload(pool, nextPhoto.id);
      } catch {
        // 离线时静默保持当前壁纸
      } finally {
        inFlightRef.current = false;
      }
      return;
    }

    if (WALLPAPER_PRESETS.length === 0) return;
    const currentIdx =
      bg.type === 'preset' ? WALLPAPER_PRESETS.findIndex((p) => p.id === bg.src) : -1;
    const nextPreset = WALLPAPER_PRESETS[(currentIdx + 1) % WALLPAPER_PRESETS.length];
    if (!nextPreset) return;

    applySettings({
      background: {
        ...bg,
        type: 'preset',
        src: nextPreset.id,
      },
    });
  }, []);
}
