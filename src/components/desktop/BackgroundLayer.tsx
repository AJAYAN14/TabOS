import React, { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { WALLPAPER_PRESETS } from '../../data/presets';
import { useStoredImageState } from '../../hooks/useStoredImage';
import {
  applyAdaptiveGlassTokens,
  measureWallpaperLuminance,
} from '../../utils/wallpaperLuminance';
import {
  buildUnsplashWallpaperUrl,
  fetchUnsplashPool,
  getCachedUnsplashPool,
  pickNextUnsplashPhoto,
  scheduleNextPhotoPreload,
  triggerUnsplashDownload,
} from '../../platform/unsplash';
import {
  buildBingWallpaperUrl,
  fetchBingPool,
  getCachedBingPool,
  pickNextBingPhoto,
  scheduleNextBingPhotoPreload,
} from '../../platform/bing';

interface BackgroundLayerProps {
  className?: string;
}

let sessionNewTabRotated = false;
let autoRotateInFlight = false;

function isSameDay(tsA?: number, tsB = Date.now()): boolean {
  if (!tsA) return false;
  const a = new Date(tsA);
  const b = new Date(tsB);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export const BackgroundLayer: React.FC<BackgroundLayerProps> = ({ className = '' }) => {
  const background = useAppStore((s) => s.settings.background);
  const blur = useAppStore((s) => s.settings.backgroundBlur);

  const { src: customImageSrc, status: customImageStatus } = useStoredImageState(
    background.type === 'custom' ? background.src : null
  );

  const preset =
    WALLPAPER_PRESETS.find((p) => p.id === background.src) ?? WALLPAPER_PRESETS[0];

  const targetSrc = useMemo(() => {
    if (background.type === 'custom') {
      if (customImageSrc) return customImageSrc;
      if (customImageStatus === 'missing') return preset.src;
      return null;
    }
    if (background.type === 'unsplash') {
      const rawUrl =
        background.unsplashMeta?.rawUrl ||
        (background.src.startsWith('http') ? background.src : '');
      if (rawUrl) {
        return buildUnsplashWallpaperUrl(rawUrl);
      }
      return preset.src;
    }
    if (background.type === 'bing') {
      if (background.bingMeta?.urlBase) {
        return buildBingWallpaperUrl(background.bingMeta);
      }
      if (background.src.startsWith('http')) {
        return background.src;
      }
      return preset.src;
    }
    return preset.src;
  }, [
    background.type,
    background.src,
    background.unsplashMeta?.rawUrl,
    background.bingMeta?.urlBase,
    background.bingMeta?.host,
    customImageSrc,
    customImageStatus,
    preset.src,
  ]);

  const backdropColor =
    background.type === 'unsplash' && background.unsplashMeta?.color
      ? background.unsplashMeta.color
      : '#16191f';

  const [layers, setLayers] = useState<[string | null, string | null]>(() => [
    targetSrc ?? null,
    null,
  ]);
  const [activeSlot, setActiveSlot] = useState<0 | 1>(0);
  const layersRef = React.useRef<[string | null, string | null]>(layers);
  const activeSlotRef = React.useRef<0 | 1>(activeSlot);

  useEffect(() => {
    if (!targetSrc) return;
    const currentSlot = activeSlotRef.current;
    const currentVisible = layersRef.current[currentSlot];
    if (currentVisible === targetSrc) return;

    // First available image mounts immediately without fade delay
    if (!currentVisible) {
      const nextLayers: [string | null, string | null] = [targetSrc, null];
      layersRef.current = nextLayers;
      activeSlotRef.current = 0;
      setLayers(nextLayers);
      setActiveSlot(0);
      return;
    }

    let cancelled = false;
    let rafId = 0;
    const loader = new Image();
    loader.decoding = 'async';

    const commitSwap = () => {
      if (cancelled) return;
      const latestSlot = activeSlotRef.current;
      const nextSlot: 0 | 1 = latestSlot === 0 ? 1 : 0;
      const nextLayers: [string | null, string | null] = [...layersRef.current];
      nextLayers[nextSlot] = targetSrc;
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      rafId = requestAnimationFrame(() => {
        if (!cancelled) {
          activeSlotRef.current = nextSlot;
          setActiveSlot(nextSlot);
        }
      });
    };

    loader.onload = async () => {
      try {
        if (typeof loader.decode === 'function') {
          await loader.decode();
        }
      } catch {
        // Proceed even if decode throws on cached/cors images
      }
      commitSwap();
    };

    loader.onerror = () => {
      // Keep the existing visible wallpaper rather than flashing black
    };

    loader.src = targetSrc;

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [targetSrc]);

  useEffect(() => {
    if (!targetSrc) return;
    let cancelled = false;
    void measureWallpaperLuminance(targetSrc, backdropColor).then((luminance) => {
      if (!cancelled) {
        applyAdaptiveGlassTokens(luminance);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [targetSrc, backdropColor]);

  // Auto-rotation & background preloading for Unsplash wallpapers
  useEffect(() => {
    if (background.type !== 'unsplash') return;

    const rotateNext = async () => {
      if (autoRotateInFlight) return;
      autoRotateInFlight = true;
      try {
        const latestBg = useAppStore.getState().settings.background;
        if (latestBg.type !== 'unsplash') return;

        const cached = await getCachedUnsplashPool(latestBg.unsplashQuery);
        let pool = cached?.photos ?? [];

        if (pool.length === 0) {
          const fetched = await fetchUnsplashPool({
            query: latestBg.unsplashQuery,
            accessKey: latestBg.unsplashAccessKey,
          });
          pool = fetched.photos;
        }

        const nextPhoto = pickNextUnsplashPhoto(pool, latestBg.unsplashMeta?.id ?? latestBg.src);
        if (!nextPhoto) return;

        useAppStore.getState().updateSettings({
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
        // Keep current wallpaper silently when offline or rate-limited
      } finally {
        autoRotateInFlight = false;
      }
    };

    const mode = background.unsplashChangeMode ?? 'static';
    if (mode === 'newtab' && !sessionNewTabRotated) {
      sessionNewTabRotated = true;
      void rotateNext();
      return;
    }

    if (mode === 'day') {
      const checkDay = () => {
        const currentBg = useAppStore.getState().settings.background;
        if (currentBg.type !== 'unsplash' || currentBg.unsplashChangeMode !== 'day') return;
        if (!isSameDay(currentBg.unsplashLastChangedAt, Date.now())) {
          void rotateNext();
        }
      };
      checkDay();
      const timer = setInterval(checkDay, 60_000);
      return () => clearInterval(timer);
    }

    // Even in static mode, opportunistically preload the next photo in cached pool
    void getCachedUnsplashPool(background.unsplashQuery).then((cached) => {
      if (cached?.photos.length) {
        scheduleNextPhotoPreload(cached.photos, background.unsplashMeta?.id ?? background.src);
      }
    });
  }, [
    background.type,
    background.unsplashChangeMode,
    background.unsplashQuery,
    background.unsplashMeta?.id,
    background.src,
  ]);

  // Auto-rotation & background preloading for Bing daily wallpapers
  useEffect(() => {
    if (background.type !== 'bing') return;

    const rotateNextBing = async (preferToday: boolean) => {
      if (autoRotateInFlight) return;
      autoRotateInFlight = true;
      try {
        const latestBg = useAppStore.getState().settings.background;
        if (latestBg.type !== 'bing') return;

        const cached = preferToday ? null : await getCachedBingPool();
        let pool = cached?.photos ?? [];

        if (pool.length === 0) {
          const fetched = await fetchBingPool({ forceRefresh: preferToday });
          pool = fetched.photos;
        }

        const currentId = latestBg.bingMeta?.id ?? latestBg.src;
        const nextPhoto =
          preferToday && pool[0] && pool[0].id !== currentId
            ? pool[0]
            : pickNextBingPhoto(pool, currentId);
        if (!nextPhoto) return;

        useAppStore.getState().updateSettings({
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
        // Keep current wallpaper silently when offline
      } finally {
        autoRotateInFlight = false;
      }
    };

    const mode = background.bingChangeMode ?? 'static';
    if (mode === 'newtab' && !sessionNewTabRotated) {
      sessionNewTabRotated = true;
      void rotateNextBing(false);
      return;
    }

    if (mode === 'day') {
      const checkDay = () => {
        const currentBg = useAppStore.getState().settings.background;
        if (currentBg.type !== 'bing' || currentBg.bingChangeMode !== 'day') return;
        if (!isSameDay(currentBg.bingLastChangedAt, Date.now())) {
          void rotateNextBing(true);
        }
      };
      checkDay();
      const timer = setInterval(checkDay, 60_000);
      return () => clearInterval(timer);
    }

    void getCachedBingPool().then((cached) => {
      if (cached?.photos.length) {
        scheduleNextBingPhotoPreload(cached.photos, background.bingMeta?.id ?? background.src);
      }
    });
  }, [
    background.type,
    background.bingChangeMode,
    background.bingMeta?.id,
    background.src,
  ]);

  const blurScale = blur > 0 ? Number((1 + blur * 0.003).toFixed(4)) : 1;

  return (
    <div
      className={`fixed inset-0 -z-10 overflow-hidden ${className}`}
      style={{ backgroundColor: backdropColor }}
    >
      <div
        className="relative h-full w-full"
        style={{
          transform: blur > 0 ? `scale(${blurScale})` : undefined,
          filter: blur > 0 ? `blur(${blur}px)` : undefined,
        }}
      >
        {[0, 1].map((slot) => {
          const src = layers[slot];
          const isActive = activeSlot === slot;
          return src ? (
            <img
              key={slot}
              src={src}
              alt=""
              aria-hidden="true"
              decoding="async"
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-center"
              style={{
                opacity: isActive ? 1 : 0,
                transition: 'opacity 480ms cubic-bezier(0.22, 1, 0.36, 1)',
                willChange: 'opacity',
                imageRendering: 'auto',
                backfaceVisibility: 'hidden',
                transform: 'translateZ(0)',
              }}
            />
          ) : (
            <div
              key={slot}
              className="absolute inset-0 h-full w-full"
              style={{ opacity: 0 }}
            />
          );
        })}
      </div>
    </div>
  );
};
