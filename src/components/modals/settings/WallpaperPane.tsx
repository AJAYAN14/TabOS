import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import type {
  BingPhotoMeta,
  UnsplashChangeMode,
  UnsplashPhotoMeta,
} from '../../../types';
import { useAppStore, uid } from '../../../store/useAppStore';
import { WALLPAPER_PRESETS } from '../../../data/presets';
import { compressImageFile, saveImageToDB } from '../../../platform/storage';
import {
  UnsplashApiError,
  buildUnsplashAttributionUrls,
  buildUnsplashThumbUrl,
  buildUnsplashWallpaperUrl,
  clearUnsplashMemoryPoolCache,
  fetchUnsplashPool,
  getCachedUnsplashPool,
  pickNextUnsplashPhoto,
  preloadImageUrl,
  scheduleNextPhotoPreload,
  triggerUnsplashDownload,
} from '../../../platform/unsplash';
import {
  buildBingAttributionHref,
  buildBingThumbUrl,
  buildBingWallpaperUrl,
  ensureBingHostPermission,
  fetchBingPool,
  formatBingDateLabel,
  getCachedBingPool,
  pickNextBingPhoto,
  scheduleNextBingPhotoPreload,
} from '../../../platform/bing';
import { useT } from '../../../i18n';
import { MacSegmentedControl, macFieldClass } from '../../ui/Modal';
import { LiquidSlider } from '../../ui/LiquidControls';
import { MacSelect } from '../../ui/MacPickers';
import {
  SettingsGroup,
  SettingsRow,
  getSettingsButtonClasses,
  type SettingsStatusMsg,
} from './settingsPrimitives';

interface WallpaperPaneProps {
  isDark: boolean;
  customBgSrc: string | null;
  activeBgPreviewUrl: string;
  onStatusMsg: (msg: SettingsStatusMsg | null) => void;
}

export const WallpaperPane: React.FC<WallpaperPaneProps> = ({
  isDark,
  customBgSrc,
  activeBgPreviewUrl,
  onStatusMsg,
}) => {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const [onlineWallpaperSource, setOnlineWallpaperSource] = useState<'unsplash' | 'bing'>(() =>
    settings.background.type === 'bing' ? 'bing' : 'unsplash'
  );
  const [unsplashPhotos, setUnsplashPhotos] = useState<UnsplashPhotoMeta[]>([]);
  const [unsplashLoading, setUnsplashLoading] = useState(false);
  const [unsplashError, setUnsplashError] = useState<string | null>(null);
  const [unsplashQueryDraft, setUnsplashQueryDraft] = useState(
    () => settings.background.unsplashQuery ?? ''
  );
  const [showUnsplashKeyConfig, setShowUnsplashKeyConfig] = useState(false);
  const [unsplashKeyDraft, setUnsplashKeyDraft] = useState(
    () => settings.background.unsplashAccessKey ?? ''
  );
  const [bingPhotos, setBingPhotos] = useState<BingPhotoMeta[]>([]);
  const [bingLoading, setBingLoading] = useState(false);
  const [bingError, setBingError] = useState<string | null>(null);

  const { primaryBtnClass, secondaryBtnClass, selectedThumbRing } = getSettingsButtonClasses(isDark);

  const mapUnsplashError = useCallback(
    (err: unknown): string => {
      if (err instanceof UnsplashApiError) {
        if (err.code === 'MISSING_KEY') return t.unsplashErrorMissingKey;
        if (err.code === 'INVALID_KEY') return t.unsplashErrorInvalidKey;
        if (err.code === 'RATE_LIMITED') return t.unsplashErrorRateLimited;
      }
      return t.unsplashErrorNetwork;
    },
    [t]
  );

  const loadUnsplashBatch = useCallback(
    async (query: string, forceRefresh: boolean, keyOverride?: string) => {
      setUnsplashLoading(true);
      setUnsplashError(null);
      try {
        const res = await fetchUnsplashPool({
          query,
          accessKey: keyOverride ?? settings.background.unsplashAccessKey,
          forceRefresh,
        });
        setUnsplashPhotos(res.photos);
        if (res.photos.length === 0) {
          setUnsplashError(t.unsplashEmptyResults);
        } else {
          scheduleNextPhotoPreload(
            res.photos,
            settings.background.unsplashMeta?.id ?? settings.background.src
          );
        }
      } catch (err) {
        setUnsplashError(mapUnsplashError(err));
      } finally {
        setUnsplashLoading(false);
      }
    },
    [
      settings.background.unsplashAccessKey,
      settings.background.unsplashMeta?.id,
      settings.background.src,
      t.unsplashEmptyResults,
      mapUnsplashError,
    ]
  );

  const loadBingBatch = useCallback(
    async (forceRefresh: boolean, requestPermission = false) => {
      setBingLoading(true);
      setBingError(null);
      try {
        if (requestPermission) {
          await ensureBingHostPermission();
        }
        const res = await fetchBingPool({ forceRefresh });
        setBingPhotos(res.photos);
        if (res.photos.length === 0) {
          setBingError(t.bingEmptyResults);
        } else {
          scheduleNextBingPhotoPreload(
            res.photos,
            settings.background.bingMeta?.id ?? settings.background.src
          );
        }
      } catch (err) {
        const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
        setBingError(`${t.bingErrorNetwork}${detail}`);
      } finally {
        setBingLoading(false);
      }
    },
    [
      settings.background.bingMeta?.id,
      settings.background.src,
      t.bingEmptyResults,
      t.bingErrorNetwork,
    ]
  );

  useEffect(() => {
    let active = true;
    if (onlineWallpaperSource === 'bing') {
      void getCachedBingPool().then((cached) => {
        if (!active) return;
        if (cached?.photos.length) {
          setBingPhotos(cached.photos);
          setBingError(null);
          scheduleNextBingPhotoPreload(
            cached.photos,
            settings.background.bingMeta?.id ?? settings.background.src
          );
        } else {
          void loadBingBatch(false);
        }
      });
    } else {
      const targetQuery = settings.background.unsplashQuery ?? '';
      void getCachedUnsplashPool(targetQuery).then((cached) => {
        if (!active) return;
        if (cached?.photos.length) {
          setUnsplashPhotos(cached.photos);
          setUnsplashError(null);
          scheduleNextPhotoPreload(
            cached.photos,
            settings.background.unsplashMeta?.id ?? settings.background.src
          );
        } else {
          void loadUnsplashBatch(targetQuery, false);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [onlineWallpaperSource]);

  const handleWallpaperUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onStatusMsg(null);
    try {
      const dataUrl = await compressImageFile(file, 1920, 0.85);
      const id = uid('bg');
      await saveImageToDB(id, dataUrl);
      updateSettings({
        background: {
          ...settings.background,
          type: 'custom',
          src: id,
        },
      });
      onStatusMsg({
        type: 'ok',
        text: settings.lang === 'zh-CN' ? '自定义壁纸已应用' : 'Custom wallpaper applied',
      });
    } catch {
      onStatusMsg({
        type: 'err',
        text: settings.lang === 'zh-CN' ? '壁纸图片读取失败' : 'Failed to load wallpaper image',
      });
    } finally {
      e.target.value = '';
    }
  };

  const applyUnsplashPhoto = (
    photo: UnsplashPhotoMeta,
    pool: UnsplashPhotoMeta[] = unsplashPhotos,
    extraPatch?: Partial<typeof settings.background>
  ) => {
    const highResUrl = buildUnsplashWallpaperUrl(photo.rawUrl);
    if (highResUrl) {
      void preloadImageUrl(highResUrl);
    }
    updateSettings({
      background: {
        ...settings.background,
        ...extraPatch,
        type: 'unsplash',
        src: photo.id,
        unsplashMeta: photo,
        unsplashLastChangedAt: Date.now(),
      },
    });
    void triggerUnsplashDownload(
      photo.downloadLocation,
      photo.id,
      settings.background.unsplashAccessKey
    );
    scheduleNextPhotoPreload(pool, photo.id);
  };

  const handleSelectUnsplashCategory = async (categoryQuery: string) => {
    setUnsplashQueryDraft(categoryQuery);
    updateSettings({
      background: {
        ...settings.background,
        unsplashQuery: categoryQuery,
      },
    });
    await loadUnsplashBatch(categoryQuery, false);
  };

  const handleSearchUnsplash = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = unsplashQueryDraft.trim();
    updateSettings({
      background: {
        ...settings.background,
        unsplashQuery: q,
      },
    });
    await loadUnsplashBatch(q, true);
  };

  const handleNextUnsplash = async () => {
    if (unsplashPhotos.length > 0) {
      const next = pickNextUnsplashPhoto(
        unsplashPhotos,
        settings.background.unsplashMeta?.id ?? settings.background.src
      );
      if (next) {
        applyUnsplashPhoto(next, unsplashPhotos);
        return;
      }
    }
    await loadUnsplashBatch(settings.background.unsplashQuery ?? '', true);
  };

  const handleSaveUnsplashKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedKey = unsplashKeyDraft.trim();
    clearUnsplashMemoryPoolCache();
    updateSettings({
      background: {
        ...settings.background,
        unsplashAccessKey: cleanedKey || undefined,
      },
    });
    onStatusMsg({ type: 'ok', text: t.unsplashKeySaved });
    await loadUnsplashBatch(settings.background.unsplashQuery ?? '', true, cleanedKey);
  };

  const applyBingPhoto = (
    photo: BingPhotoMeta,
    pool: BingPhotoMeta[] = bingPhotos,
    extraPatch?: Partial<typeof settings.background>
  ) => {
    const highResUrl = buildBingWallpaperUrl(photo);
    if (highResUrl) {
      void preloadImageUrl(highResUrl);
    }
    updateSettings({
      background: {
        ...settings.background,
        ...extraPatch,
        type: 'bing',
        src: photo.id,
        bingMeta: photo,
        bingLastChangedAt: Date.now(),
      },
    });
    scheduleNextBingPhotoPreload(pool, photo.id);
  };

  const handleNextBing = async () => {
    if (bingPhotos.length > 0) {
      const next = pickNextBingPhoto(
        bingPhotos,
        settings.background.bingMeta?.id ?? settings.background.src
      );
      if (next) {
        applyBingPhoto(next, bingPhotos);
        return;
      }
    }
    await loadBingBatch(true);
  };

  const currentPreset =
    WALLPAPER_PRESETS.find((p) => p.id === settings.background.src) ?? WALLPAPER_PRESETS[0];
  const activeUnsplashMeta =
    settings.background.type === 'unsplash' ? settings.background.unsplashMeta : undefined;
  const activeAttribution = activeUnsplashMeta
    ? buildUnsplashAttributionUrls(activeUnsplashMeta)
    : null;
  const activeBingMeta =
    settings.background.type === 'bing' ? settings.background.bingMeta : undefined;
  const activeBingHref = activeBingMeta ? buildBingAttributionHref(activeBingMeta) : null;
  const currentUnsplashQuery = (settings.background.unsplashQuery ?? '').trim().toLowerCase();

  const activeWallpaperLabel =
    settings.background.type === 'custom'
      ? t.settingsCustomWallpaperLabel
      : settings.background.type === 'unsplash' && activeUnsplashMeta
      ? activeUnsplashMeta.photographerName
      : settings.background.type === 'bing' && activeBingMeta
      ? activeBingMeta.title
      : settings.lang === 'zh-CN'
      ? currentPreset.name
      : currentPreset.nameEn;

  const unsplashCategories = [
    { query: '', label: t.unsplashCatFeatured },
    { query: 'nature landscape', label: t.unsplashCatNature },
    { query: 'minimalist wallpaper', label: t.unsplashCatMinimal },
    { query: 'architecture', label: t.unsplashCatArch },
    { query: 'night sky', label: t.unsplashCatNight },
    { query: 'ocean mountain', label: t.unsplashCatOcean },
  ];

  const previewBlur =
    settings.backgroundBlur > 0
      ? Math.min(18, settings.backgroundBlur * 0.4)
      : 0;
  const previewScale =
    previewBlur > 0 ? Number((1 + previewBlur * 0.01).toFixed(4)) : 1;

  return (
    <div className="space-y-5">
      <SettingsGroup dark={isDark}>
        <div className="flex flex-col gap-5 p-4 sm:flex-row sm:items-center">
          <div
            className={`relative aspect-[16/10] w-full shrink-0 overflow-hidden rounded-[12px] sm:w-[228px] ${
              isDark
                ? 'bg-black/40 ring-1 ring-white/16 shadow-[0_8px_22px_rgba(0,0,0,0.4)]'
                : 'bg-black/10 ring-1 ring-black/12 shadow-[0_8px_22px_rgba(15,23,42,0.14)]'
            }`}
          >
            <img
              src={activeBgPreviewUrl}
              alt={activeWallpaperLabel}
              className="h-full w-full object-cover transition-[filter,transform] duration-150 ease-out"
              style={{
                filter: previewBlur > 0 ? `blur(${previewBlur}px)` : undefined,
                transform: previewBlur > 0 ? `scale(${previewScale})` : undefined,
              }}
            />
            <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[12px] items-center justify-between bg-black/15 px-2 backdrop-blur-sm">
              <span className="h-[3px] w-6 rounded-full bg-white/75" />
              <span className="h-[3px] w-4 rounded-full bg-white/70" />
            </div>
            <div className="pointer-events-none absolute bottom-1.5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-white/35 px-2 py-0.5 ring-1 ring-white/45 backdrop-blur-md">
              <span className="h-2 w-2 rounded-[3px] bg-[#007aff]" />
              <span className="h-2 w-2 rounded-[3px] bg-[#34c759]" />
              <span className="h-2 w-2 rounded-[3px] bg-[#ff9500]" />
              <span className="h-2 w-2 rounded-[3px] bg-[#ff3b30]" />
            </div>
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[14px] font-semibold">
                  {activeWallpaperLabel}
                </div>
                {activeUnsplashMeta && activeAttribution ? (
                  <div
                    className={`mt-0.5 flex flex-wrap items-center gap-1 text-[11.5px] ${
                      isDark ? 'text-white/55' : 'text-[#6e6e73]'
                    }`}
                  >
                    <span>{t.unsplashPhotoBy}</span>
                    <a
                      href={activeAttribution.photographerHref}
                      target="_blank"
                      rel="noreferrer"
                      className={`inline-flex items-center gap-0.5 font-medium hover:underline ${
                        isDark ? 'text-[#0a84ff]' : 'text-[#007aff]'
                      }`}
                    >
                      <span className="truncate">
                        {activeUnsplashMeta.photographerName}
                      </span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                    <span>·</span>
                    <a
                      href={activeAttribution.unsplashHomeHref}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:underline"
                    >
                      {t.unsplashOnUnsplash}
                    </a>
                  </div>
                ) : activeBingMeta && activeBingHref ? (
                  <div
                    className={`mt-0.5 flex flex-wrap items-center gap-1 text-[11.5px] ${
                      isDark ? 'text-white/55' : 'text-[#6e6e73]'
                    }`}
                  >
                    <a
                      href={activeBingHref}
                      target="_blank"
                      rel="noreferrer"
                      className={`inline-flex max-w-full items-center gap-0.5 font-medium hover:underline ${
                        isDark ? 'text-[#0a84ff]' : 'text-[#007aff]'
                      }`}
                    >
                      <span className="truncate">{activeBingMeta.copyright}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                    <span>·</span>
                    <span>{t.bingOnBing}</span>
                  </div>
                ) : (
                  <div
                    className={`mt-0.5 text-[11.5px] ${
                      isDark ? 'text-white/48' : 'text-[#86868b]'
                    }`}
                  >
                    {t.settingsSectionCurrentWallpaper}
                  </div>
                )}
              </div>

              {(activeUnsplashMeta || activeBingMeta) && (
                <button
                  type="button"
                  onClick={() =>
                    void (activeBingMeta ? handleNextBing() : handleNextUnsplash())
                  }
                  className={secondaryBtnClass}
                >
                  {t.unsplashNextWallpaper}
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[12.5px]">
                <span className={isDark ? 'text-white/80' : 'text-[#3a3a3c]'}>
                  {t.wallpaperBlur}
                </span>
                <span
                  className={`font-medium tabular-nums ${
                    isDark ? 'text-white/60' : 'text-[#6e6e73]'
                  }`}
                >
                  {settings.backgroundBlur}
                </span>
              </div>
              <LiquidSlider
                min={0}
                max={50}
                step={1}
                value={settings.backgroundBlur}
                onChange={(backgroundBlur) => updateSettings({ backgroundBlur })}
                ariaLabel={t.wallpaperBlur}
                className="w-full"
                dark={isDark}
              />
            </div>
          </div>
        </div>
      </SettingsGroup>

      <SettingsGroup
        title={t.wallpaperOnlineSectionTitle}
        dark={isDark}
        trailing={
          <div className="flex items-center gap-2">
            <span
              className={`text-[11.5px] ${
                isDark ? 'text-white/50' : 'text-[#6e6e73]'
              }`}
            >
              {t.unsplashChangeFreq}
            </span>
            <MacSelect<UnsplashChangeMode>
              value={
                onlineWallpaperSource === 'bing'
                  ? settings.background.bingChangeMode ?? 'static'
                  : settings.background.unsplashChangeMode ?? 'static'
              }
              onChange={(mode) =>
                updateSettings({
                  background: {
                    ...settings.background,
                    ...(onlineWallpaperSource === 'bing'
                      ? { bingChangeMode: mode }
                      : { unsplashChangeMode: mode }),
                  },
                })
              }
              options={[
                { value: 'static', label: t.unsplashFreqStatic },
                { value: 'newtab', label: t.unsplashFreqNewTab },
                { value: 'day', label: t.unsplashFreqDay },
              ]}
              ariaLabel={t.unsplashChangeFreq}
              dark={isDark}
              size="xs"
              variant="bordered"
            />
            <button
              type="button"
              onClick={() =>
                void (
                  onlineWallpaperSource === 'bing'
                    ? loadBingBatch(true, true)
                    : loadUnsplashBatch(settings.background.unsplashQuery ?? '', true)
                )
              }
              disabled={onlineWallpaperSource === 'bing' ? bingLoading : unsplashLoading}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-[3px] text-[11.5px] font-medium transition disabled:opacity-50 cursor-pointer ${
                isDark
                  ? 'bg-white/[0.1] text-white/88 ring-1 ring-inset ring-white/[0.12] hover:bg-white/[0.16]'
                  : 'bg-white/90 text-[#1d1d1f] ring-1 ring-inset ring-black/[0.08] hover:bg-white'
              }`}
            >
              <RefreshCw
                className={`h-3 w-3 ${
                  (onlineWallpaperSource === 'bing' ? bingLoading : unsplashLoading)
                    ? 'animate-spin'
                    : ''
                }`}
              />
              <span>
                {onlineWallpaperSource === 'bing'
                  ? t.bingRefreshBatch
                  : t.unsplashRefreshBatch}
              </span>
            </button>
          </div>
        }
      >
        <div className="space-y-3.5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="w-[230px]">
              <MacSegmentedControl<'unsplash' | 'bing'>
                dark={isDark}
                value={onlineWallpaperSource}
                onChange={(source) => {
                  setOnlineWallpaperSource(source);
                  if (source === 'bing') {
                    void ensureBingHostPermission();
                  }
                }}
                options={[
                  { id: 'unsplash', label: t.wallpaperSourceUnsplash },
                  { id: 'bing', label: t.wallpaperSourceBing },
                ]}
              />
            </div>
            {onlineWallpaperSource === 'bing' && (
              <span
                className={`text-[11.5px] ${
                  isDark ? 'text-white/48' : 'text-[#86868b]'
                }`}
              >
                {t.bingAutoRegionHint}
              </span>
            )}
          </div>

          {onlineWallpaperSource === 'unsplash' ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                {unsplashCategories.map((cat) => {
                  const active = currentUnsplashQuery === cat.query;
                  return (
                    <button
                      key={cat.query || 'featured'}
                      type="button"
                      onClick={() => void handleSelectUnsplashCategory(cat.query)}
                      className={`rounded-full px-3 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                        active
                          ? isDark
                            ? 'bg-[#0a84ff] text-white shadow-[0_1px_5px_rgba(10,132,255,0.35)]'
                            : 'bg-[#007aff] text-white shadow-[0_1px_5px_rgba(0,122,255,0.28)]'
                          : isDark
                          ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                          : 'bg-black/[0.05] text-[#3a3a3c] hover:bg-black/[0.09]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleSearchUnsplash} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search
                    className={`pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
                      isDark ? 'text-white/40' : 'text-[#86868b]'
                    }`}
                  />
                  <input
                    type="text"
                    value={unsplashQueryDraft}
                    onChange={(e) => setUnsplashQueryDraft(e.target.value)}
                    placeholder={t.unsplashSearchPlaceholder}
                    className={`w-full !rounded-full py-1.5 pl-8 pr-3.5 text-[12.5px] ${macFieldClass(isDark)}`}
                  />
                </div>
                <button
                  type="submit"
                  disabled={unsplashLoading}
                  className={primaryBtnClass}
                >
                  {t.unsplashSearchBtn}
                </button>
              </form>

              {unsplashError && (
                <div
                  className={`rounded-[10px] px-3 py-2 text-[12px] ${
                    isDark
                      ? 'bg-[#ff9f0a]/14 text-[#ffd60a] ring-1 ring-[#ff9f0a]/25'
                      : 'bg-[#ff9500]/10 text-[#b25000] ring-1 ring-[#ff9500]/25'
                  }`}
                >
                  {unsplashError}
                </div>
              )}

              {unsplashLoading && unsplashPhotos.length === 0 ? (
                <div
                  className={`py-6 text-center text-[12px] ${
                    isDark ? 'text-white/45' : 'text-[#86868b]'
                  }`}
                >
                  {t.unsplashLoading}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-3">
                  {unsplashPhotos.map((photo) => {
                    const active =
                      settings.background.type === 'unsplash' &&
                      (settings.background.unsplashMeta?.id ??
                        settings.background.src) === photo.id;
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => applyUnsplashPhoto(photo)}
                        className={`group relative aspect-[16/10] overflow-hidden rounded-[12px] cursor-pointer transition ${
                          isDark ? 'bg-white/[0.06]' : 'bg-black/[0.06]'
                        } ${active ? selectedThumbRing : ''}`}
                      >
                        <img
                          src={buildUnsplashThumbUrl(photo)}
                          alt={photo.alt ?? photo.photographerName}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 via-black/15 to-transparent px-2.5 py-1.5 text-left opacity-0 transition-opacity group-hover:opacity-100">
                          <span className="block truncate text-[10.5px] font-medium text-white">
                            {photo.photographerName}
                          </span>
                        </div>
                        {active && (
                          <span
                            className={`absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-white shadow ${
                              isDark ? 'bg-[#0a84ff]' : 'bg-[#007aff]'
                            }`}
                          >
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <div
                className={`border-t pt-2.5 ${
                  isDark ? 'border-white/[0.07]' : 'border-black/[0.06]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setShowUnsplashKeyConfig((prev) => !prev)}
                  className={`flex items-center gap-1 text-[11.5px] font-medium transition cursor-pointer ${
                    isDark
                      ? 'text-white/55 hover:text-white/85'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  {showUnsplashKeyConfig ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  <span>{t.unsplashKeyConfigToggle}</span>
                </button>
                {showUnsplashKeyConfig && (
                  <form
                    onSubmit={handleSaveUnsplashKey}
                    className="mt-2.5 flex items-center gap-2"
                  >
                    <input
                      type="password"
                      value={unsplashKeyDraft}
                      onChange={(e) => setUnsplashKeyDraft(e.target.value)}
                      placeholder={t.unsplashKeyPlaceholder}
                      className={`flex-1 !rounded-full px-3.5 py-1.5 text-[12.5px] ${macFieldClass(isDark)}`}
                    />
                    <button type="submit" className={primaryBtnClass}>
                      {t.save}
                    </button>
                  </form>
                )}
              </div>
            </>
          ) : (
            <>
              {bingError && (
                <div
                  className={`rounded-[10px] px-3 py-2 text-[12px] ${
                    isDark
                      ? 'bg-[#ff9f0a]/14 text-[#ffd60a] ring-1 ring-[#ff9f0a]/25'
                      : 'bg-[#ff9500]/10 text-[#b25000] ring-1 ring-[#ff9500]/25'
                  }`}
                >
                  {bingError}
                </div>
              )}

              {bingLoading && bingPhotos.length === 0 ? (
                <div
                  className={`py-6 text-center text-[12px] ${
                    isDark ? 'text-white/45' : 'text-[#86868b]'
                  }`}
                >
                  {t.bingLoading}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-3">
                  {bingPhotos.map((photo) => {
                    const active =
                      settings.background.type === 'bing' &&
                      (settings.background.bingMeta?.id ??
                        settings.background.src) === photo.id;
                    const dateLabel = formatBingDateLabel(photo.startdate);
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => applyBingPhoto(photo)}
                        className={`group relative aspect-[16/10] overflow-hidden rounded-[12px] cursor-pointer transition ${
                          isDark ? 'bg-white/[0.06]' : 'bg-black/[0.06]'
                        } ${active ? selectedThumbRing : ''}`}
                      >
                        <img
                          src={buildBingThumbUrl(photo)}
                          alt={photo.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        {dateLabel && (
                          <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-medium text-white/95 backdrop-blur-sm">
                            {dateLabel}
                          </span>
                        )}
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/20 to-transparent px-2.5 py-1.5 text-left opacity-0 transition-opacity group-hover:opacity-100">
                          <span className="block truncate text-[10.5px] font-medium text-white">
                            {photo.title}
                          </span>
                        </div>
                        {active && (
                          <span
                            className={`absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-white shadow ${
                              isDark ? 'bg-[#0a84ff]' : 'bg-[#007aff]'
                            }`}
                          >
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </SettingsGroup>

      <SettingsGroup title={t.unsplashPresetSectionTitle} dark={isDark}>
        <div className="grid grid-cols-3 gap-3 p-4">
          {settings.background.type === 'custom' && customBgSrc && (
            <div
              className={`relative aspect-[16/10] overflow-hidden rounded-[12px] ${selectedThumbRing}`}
            >
              <img
                src={customBgSrc}
                alt={t.settingsCustomWallpaperLabel}
                className="h-full w-full object-cover"
              />
              <span
                className={`absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-white shadow ${
                  isDark ? 'bg-[#0a84ff]' : 'bg-[#007aff]'
                }`}
              >
                <Check className="h-3 w-3 stroke-[3]" />
              </span>
            </div>
          )}
          {WALLPAPER_PRESETS.map((wp) => {
            const active =
              settings.background.type === 'preset' &&
              settings.background.src === wp.id;
            return (
              <button
                key={wp.id}
                type="button"
                onClick={() =>
                  updateSettings({
                    background: {
                      ...settings.background,
                      type: 'preset',
                      src: wp.id,
                    },
                  })
                }
                className={`group relative aspect-[16/10] overflow-hidden rounded-[12px] cursor-pointer transition ${
                  active ? selectedThumbRing : ''
                }`}
              >
                <img
                  src={wp.src}
                  alt={wp.nameEn}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  style={{
                    imageRendering: 'auto',
                    backfaceVisibility: 'hidden',
                    transform: 'translateZ(0)',
                  }}
                />
                {active && (
                  <span
                    className={`absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-white shadow ${
                      isDark ? 'bg-[#0a84ff]' : 'bg-[#007aff]'
                    }`}
                  >
                    <Check className="h-3 w-3 stroke-[3]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </SettingsGroup>

      <SettingsGroup title={t.settingsSectionCustomWallpaper} dark={isDark}>
        <SettingsRow label={t.uploadWallpaper} dark={isDark}>
          <label className={secondaryBtnClass}>
            <Upload className="h-3.5 w-3.5" />
            <span>{t.settingsSelectFile}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleWallpaperUpload}
              className="hidden"
            />
          </label>
        </SettingsRow>
      </SettingsGroup>
    </div>
  );
};
