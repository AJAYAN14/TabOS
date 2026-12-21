import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  Languages,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import type { IconStyle, UnsplashChangeMode, UnsplashPhotoMeta } from '../../types';
import {
  AI_PROVIDER_PRESETS,
  buildChatCompletionsUrl,
  isLocalAiEndpoint,
  testAiConnection,
} from '../../platform/translate';
import { useAppStore, uid } from '../../store/useAppStore';
import { FONT_COLOR_SWATCHES, WALLPAPER_PRESETS } from '../../data/presets';
import { compressImageFile, saveImageToDB } from '../../platform/storage';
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
} from '../../platform/unsplash';
import { useStoredImage } from '../../hooks/useStoredImage';
import { useT } from '../../i18n';
import { FlipClockDisplay } from '../widgets/FlipClockDisplay';
import { MacTrafficLights } from '../ui/Modal';
import { LiquidSlider, LiquidSwitch } from '../ui/LiquidControls';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';

export type SettingsTab = 'general' | 'background' | 'screensaver' | 'ai';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
}

const DELAY_OPTIONS = [
  { value: 10, labelZh: '10 秒', labelEn: '10 sec' },
  { value: 20, labelZh: '20 秒', labelEn: '20 sec' },
  { value: 30, labelZh: '30 秒', labelEn: '30 sec' },
  { value: 60, labelZh: '1 分钟', labelEn: '1 min' },
  { value: 120, labelZh: '2 分钟', labelEn: '2 min' },
  { value: 300, labelZh: '5 分钟', labelEn: '5 min' },
  { value: 600, labelZh: '10 分钟', labelEn: '10 min' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'general',
  onClose,
}) => {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const updateScreenSaverSettings = useAppStore((s) => s.updateScreenSaverSettings);
  const updateAiSettings = useAppStore((s) => s.updateAiSettings);
  const exportBackupJSON = useAppStore((s) => s.exportBackupJSON);
  const importBackupJSON = useAppStore((s) => s.importBackupJSON);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [fullscreen, setFullscreen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [unsplashPhotos, setUnsplashPhotos] = useState<UnsplashPhotoMeta[]>([]);
  const [unsplashLoading, setUnsplashLoading] = useState(false);
  const [unsplashError, setUnsplashError] = useState<string | null>(null);
  const [unsplashQueryDraft, setUnsplashQueryDraft] = useState('');
  const [showUnsplashKeyConfig, setShowUnsplashKeyConfig] = useState(false);
  const [unsplashKeyDraft, setUnsplashKeyDraft] = useState('');
  const [aiBaseUrlDraft, setAiBaseUrlDraft] = useState('');
  const [aiApiKeyDraft, setAiApiKeyDraft] = useState('');
  const [aiModelDraft, setAiModelDraft] = useState('');
  const [showAiKey, setShowAiKey] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    offsetDamp: 0.24,
    initialScale: 0.91,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 190,
  });

  const customBgSrc = useStoredImage(
    settings.background.type === 'custom' ? settings.background.src : null
  );
  const currentPreset =
    WALLPAPER_PRESETS.find((p) => p.id === settings.background.src) ?? WALLPAPER_PRESETS[0];
  const activeBgPreviewUrl = (() => {
    if (settings.background.type === 'custom' && customBgSrc) {
      return customBgSrc;
    }
    if (settings.background.type === 'unsplash' && settings.background.unsplashMeta) {
      return (
        settings.background.unsplashMeta.thumbUrl ||
        buildUnsplashWallpaperUrl(settings.background.unsplashMeta.rawUrl)
      );
    }
    return currentPreset.src;
  })();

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

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setFullscreen(false);
    setStatusMsg(null);
    setUnsplashQueryDraft(settings.background.unsplashQuery ?? '');
    setUnsplashKeyDraft(settings.background.unsplashAccessKey ?? '');
    setAiBaseUrlDraft(settings.ai?.baseUrl ?? 'https://api.openai.com/v1');
    setAiApiKeyDraft(settings.ai?.apiKey ?? '');
    setAiModelDraft(settings.ai?.model ?? 'gpt-4o-mini');
    setShowAiKey(false);
    setAiTesting(false);
    registerModal();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      unregisterModal();
    };
  }, [open, initialTab, requestClose, registerModal, unregisterModal]);

  useEffect(() => {
    if (!open || tab !== 'background') return;
    let active = true;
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
    return () => {
      active = false;
    };
  }, [open, tab]);

  useEffect(() => {
    if (!open) return;
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [open]);

  if (!open) return null;

  const handleWallpaperUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg(null);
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
      setStatusMsg({
        type: 'ok',
        text: settings.lang === 'zh-CN' ? '自定义壁纸已应用' : 'Custom wallpaper applied',
      });
    } catch {
      setStatusMsg({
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
    setStatusMsg({ type: 'ok', text: t.unsplashKeySaved });
    await loadUnsplashBatch(settings.background.unsplashQuery ?? '', true, cleanedKey);
  };

  const activeUnsplashMeta =
    settings.background.type === 'unsplash' ? settings.background.unsplashMeta : undefined;
  const activeAttribution = activeUnsplashMeta
    ? buildUnsplashAttributionUrls(activeUnsplashMeta)
    : null;
  const currentUnsplashQuery = (settings.background.unsplashQuery ?? '').trim().toLowerCase();

  const unsplashCategories = [
    { query: '', label: t.unsplashCatFeatured },
    { query: 'nature landscape', label: t.unsplashCatNature },
    { query: 'minimalist wallpaper', label: t.unsplashCatMinimal },
    { query: 'architecture', label: t.unsplashCatArch },
    { query: 'night sky', label: t.unsplashCatNight },
    { query: 'ocean mountain', label: t.unsplashCatOcean },
  ];

  const handleExport = async () => {
    const json = await exportBackupJSON(true);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const a = document.createElement('a');
    a.href = url;
    a.download = `TabOS_settings_${dd}-${mm}-${yyyy}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg({ type: 'ok', text: t.backupSuccess });
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg(null);
    try {
      const text = await file.text();
      const ok = await importBackupJSON(text);
      setStatusMsg(ok ? { type: 'ok', text: t.importSuccess } : { type: 'err', text: t.importError });
    } catch {
      setStatusMsg({ type: 'err', text: t.importError });
    } finally {
      e.target.value = '';
    }
  };

  const live24h = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  const raw12 = now.getHours() % 12 || 12;
  const live12h = `${String(raw12).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')} ${now.getHours() >= 12 ? 'PM' : 'AM'}`;
  const liveDigitalPreview = settings.timeFormat === 12 ? live12h : live24h;

  const handleSaveAiConfig = (e?: React.FormEvent) => {
    e?.preventDefault();
    updateAiSettings({
      baseUrl: aiBaseUrlDraft.trim() || 'https://api.openai.com/v1',
      apiKey: aiApiKeyDraft.trim(),
      model: aiModelDraft.trim() || 'gpt-4o-mini',
    });
    setStatusMsg({ type: 'ok', text: t.aiConfigSaved });
  };

  const handleTestAiConfig = async () => {
    const nextAi = {
      baseUrl: aiBaseUrlDraft.trim() || 'https://api.openai.com/v1',
      apiKey: aiApiKeyDraft.trim(),
      model: aiModelDraft.trim() || 'gpt-4o-mini',
    };
    updateAiSettings(nextAi);
    setAiTesting(true);
    setStatusMsg(null);
    const res = await testAiConnection(nextAi);
    setAiTesting(false);
    if (res.ok) {
      setStatusMsg({ type: 'ok', text: t.aiTestSuccess });
      return;
    }
    const errText =
      res.error === 'missing_config'
        ? t.translateMissingKeyTip
        : res.error === 'invalid_url'
        ? t.translateErrorInvalidUrl
        : res.error === 'permission_denied'
        ? t.translateErrorPermissionDenied
        : res.error === 'unauthorized'
        ? t.translateErrorUnauthorized
        : res.error === 'rate_limited'
        ? t.translateErrorRateLimited
        : res.error === 'empty_response'
        ? t.translateErrorEmpty
        : res.error === 'api_error'
        ? res.detail
          ? `${t.translateErrorApi}: ${res.detail}`
          : t.translateErrorApi
        : t.translateErrorNetwork;
    setStatusMsg({ type: 'err', text: errText });
  };

  const aiEndpointIsLocal = isLocalAiEndpoint(buildChatCompletionsUrl(aiBaseUrlDraft));

  const navItems: { id: SettingsTab; label: string; icon?: string; lucideIcon?: React.ReactNode }[] = [
    { id: 'general', label: t.general, icon: './static/svg/general.svg' },
    { id: 'background', label: t.background, icon: './static/svg/bg.svg' },
    { id: 'screensaver', label: t.screenSaver, icon: './static/svg/screen-saver.svg' },
    { id: 'ai', label: t.aiSettingsTab, lucideIcon: <Languages className="h-4 w-4 shrink-0" /> },
  ];

  return (
    <div
      ref={backdropRef}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c20]/34 backdrop-blur-[10px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`relative flex bg-[#f9faff] text-[#363636] shadow-[0_24px_64px_rgba(0,0,0,0.3)] overflow-hidden will-change-transform ${
          fullscreen
            ? 'h-screen w-screen rounded-none'
            : 'w-[min(90vmin,94vw)] min-w-[min(680px,94vw)] h-[min(66vmin,86vh)] min-h-[min(460px,86vh)] max-w-[94vw] max-h-[86vh] rounded-[3vmin]'
        }`}
      >
        {/* Left Sidebar */}
        <aside className="flex w-[24vmin] min-w-[180px] shrink-0 flex-col bg-white border-r border-slate-200/70 pb-6 px-4">
          <div className="pt-4 pb-3 px-1">
            <MacTrafficLights
              onClose={requestClose}
              onMinimize={requestClose}
              onToggleFullscreen={() => setFullscreen((v) => !v)}
              fullscreen={fullscreen}
            />
          </div>
          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`relative flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13px] font-medium transition cursor-pointer ${
                    active
                      ? 'bg-[#f2f4ff] text-[#6946ff]'
                      : 'text-[#555b70] hover:bg-slate-50'
                  }`}
                >
                  {item.lucideIcon ? (
                    <span className={active ? 'text-[#6946ff]' : 'opacity-65'}>
                      {item.lucideIcon}
                    </span>
                  ) : (
                    <img
                      src={item.icon}
                      alt=""
                      className="h-4 w-4 shrink-0"
                      style={active ? { filter: 'invert(27%) sepia(93%) saturate(4200%) hue-rotate(246deg) brightness(98%) contrast(103%)' } : { opacity: 0.65 }}
                    />
                  )}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Content */}
        <main className="flex-1 overflow-y-auto px-8 py-7">
          {statusMsg && (
            <div
              className={`mb-5 rounded-xl px-4 py-2.5 text-xs font-medium ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                  : 'bg-rose-50 text-rose-600 border border-rose-200/80'
              }`}
            >
              {statusMsg.text}
            </div>
          )}
          {tab === 'general' && (
            <div className="space-y-6">
              {/* Time Format (live current time) */}
              <div className="flex items-center justify-between gap-4 border-b border-slate-200/70 pb-5">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/clock.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.timeFormat}</span>
                </div>
                <select
                  value={settings.timeFormat}
                  onChange={(e) =>
                    updateSettings({ timeFormat: Number(e.target.value) as 12 | 24 })
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#363636] outline-none focus:border-[#6946ff]"
                >
                  <option value={24}>{live24h}</option>
                  <option value={12}>{live12h}</option>
                </select>
              </div>

              {/* Font Color */}
              <div className="flex items-center justify-between gap-4 border-b border-slate-200/70 pb-5">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/palette.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.fontColor}</span>
                </div>
                <div className="flex items-center gap-2">
                  {FONT_COLOR_SWATCHES.map((color) => {
                    const active = settings.fontColor.toLowerCase() === color.toLowerCase();
                    return (
                      <button
                        key={color}
                        type="button"
                        onClick={() => updateSettings({ fontColor: color })}
                        style={{ backgroundColor: color }}
                        className={`h-5 w-5 rounded-full transition cursor-pointer ${
                          active ? 'ring-2 ring-[#6946ff] ring-offset-2' : 'border border-slate-300/80'
                        }`}
                      />
                    );
                  })}
                  <input
                    type="color"
                    value={settings.fontColor}
                    onChange={(e) => updateSettings({ fontColor: e.target.value })}
                    className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0"
                  />
                </div>
              </div>

              {/* Icon Style */}
              <div className="space-y-3 border-b border-slate-200/70 pb-5">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                    <Sparkles className="h-4 w-4 text-[#6946ff] opacity-80" />
                    <span>{t.iconStyleLabel}</span>
                  </div>
                  <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5">
                    {(
                      [
                        { id: 'default', label: t.iconStyleDefault },
                        { id: 'dark', label: t.iconStyleDark },
                        { id: 'clear', label: t.iconStyleClear },
                        { id: 'tinted', label: t.iconStyleTinted },
                      ] as Array<{ id: IconStyle; label: string }>
                    ).map((opt) => {
                      const active = (settings.iconStyle ?? 'default') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateSettings({ iconStyle: opt.id })}
                          className={`rounded-[10px] px-3 py-1 text-xs font-medium transition cursor-pointer ${
                            active
                              ? 'bg-white text-[#1d1d1f] shadow-sm'
                              : 'text-[#555b70] hover:text-[#1d1d1f]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {(settings.iconStyle ?? 'default') === 'tinted' && (
                  <div className="flex items-center justify-between gap-4 pl-6">
                    <span className="text-xs text-[#6e748a]">{t.iconTintColorLabel}</span>
                    <div className="flex items-center gap-2">
                      {['#007aff', '#5856d6', '#ff2d55', '#ff9500', '#34c759', '#32ade6'].map(
                        (color) => {
                          const active =
                            (settings.iconTintColor ?? '#007aff').toLowerCase() ===
                            color.toLowerCase();
                          return (
                            <button
                              key={color}
                              type="button"
                              onClick={() => updateSettings({ iconTintColor: color })}
                              style={{ backgroundColor: color }}
                              className={`h-5 w-5 rounded-full transition cursor-pointer ${
                                active
                                  ? 'ring-2 ring-[#6946ff] ring-offset-2'
                                  : 'border border-slate-300/80'
                              }`}
                            />
                          );
                        }
                      )}
                      <input
                        type="color"
                        value={settings.iconTintColor ?? '#007aff'}
                        onChange={(e) => updateSettings({ iconTintColor: e.target.value })}
                        className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Dock Auto-hide & Appearance */}
              <div className="space-y-4 border-b border-slate-200/70 pb-5">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm font-medium text-[#363636]">{t.dockAutoHideLabel}</span>
                  <LiquidSwitch
                    checked={Boolean(settings.dockAutoHide)}
                    onChange={(checked) => updateSettings({ dockAutoHide: checked })}
                    ariaLabel={t.dockAutoHideLabel}
                  />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm font-medium text-[#363636]">{t.dockOpacityLabel}</span>
                  <div className="flex items-center gap-3">
                    <LiquidSlider
                      min={0.25}
                      max={1}
                      step={0.05}
                      value={settings.dockOpacity ?? 0.55}
                      onChange={(val) => updateSettings({ dockOpacity: val })}
                      ariaLabel={t.dockOpacityLabel}
                      className="w-32"
                    />
                    <span className="w-10 text-right text-xs font-semibold tabular-nums text-[#555b70]">
                      {Math.round((settings.dockOpacity ?? 0.55) * 100)}%
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm font-medium text-[#363636]">
                    {t.dockBottomOffsetLabel}
                  </span>
                  <div className="flex items-center gap-3">
                    <LiquidSlider
                      min={1}
                      max={6}
                      step={0.5}
                      value={settings.dockBottomOffset ?? 3}
                      onChange={(val) => updateSettings({ dockBottomOffset: val })}
                      ariaLabel={t.dockBottomOffsetLabel}
                      className="w-32"
                    />
                    <span className="w-10 text-right text-xs font-semibold tabular-nums text-[#555b70]">
                      {(settings.dockBottomOffset ?? 3).toFixed(1)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Open Website */}
              <div className="flex items-center justify-between gap-4 border-b border-slate-200/70 pb-5">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/window-alt.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.openLinks}</span>
                </div>
                <select
                  value={settings.openCase}
                  onChange={(e) =>
                    updateSettings({ openCase: e.target.value as 'current' | 'newTab' })
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#363636] outline-none focus:border-[#6946ff]"
                >
                  <option value="current">{t.currentTab}</option>
                  <option value="newTab">{t.newTab}</option>
                </select>
              </div>

              {/* Import Settings */}
              <div className="flex items-center justify-between gap-4 border-b border-slate-200/70 pb-5">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/download-up.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.importBackup}</span>
                </div>
                <label className="cursor-pointer rounded-xl bg-[#6946ff] hover:bg-[#5835ec] px-5 py-2 text-xs font-medium text-white transition">
                  <span>{settings.lang === 'zh-CN' ? '选择文件' : 'Select File'}</span>
                  <input
                    type="file"
                    accept="application/json"
                    onChange={handleImport}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Export Settings */}
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/download-01.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.exportBackup}</span>
                </div>
                <button
                  type="button"
                  onClick={handleExport}
                  className="rounded-xl bg-[#6946ff] hover:bg-[#5835ec] px-5 py-2 text-xs font-medium text-white transition cursor-pointer"
                >
                  {settings.lang === 'zh-CN' ? '导出' : 'Export'}
                </button>
              </div>
            </div>
          )}

          {tab === 'background' && (
            <div className="space-y-6">
              {/* Exact Tabrr BackgroundPage: Blur RangePicker (0..50) at TOP */}
              <div className="flex items-center justify-between border-b border-slate-200/70 pb-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/drop.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.wallpaperBlur}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <LiquidSlider
                    min={0}
                    max={50}
                    step={1}
                    value={settings.backgroundBlur}
                    onChange={(val) => updateSettings({ backgroundBlur: val })}
                    ariaLabel={t.wallpaperBlur}
                    className="w-28"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        backgroundBlur: Math.max(0, settings.backgroundBlur - 1),
                      })
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-white border border-slate-200 text-[#6946ff] hover:bg-[#f2f4ff] cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-8 text-center text-sm font-semibold tabular-nums">
                    {settings.backgroundBlur}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        backgroundBlur: Math.min(50, settings.backgroundBlur + 1),
                      })
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-white border border-slate-200 text-[#6946ff] hover:bg-[#f2f4ff] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Unsplash HD Wallpapers */}
              <div className="space-y-3.5 border-b border-slate-200/70 pb-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-[#363636]">
                    <Sparkles className="h-4 w-4 text-[#6946ff]" />
                    <span>{t.unsplashSectionTitle}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#6e748a]">{t.unsplashChangeFreq}</span>
                    <select
                      value={settings.background.unsplashChangeMode ?? 'static'}
                      onChange={(e) =>
                        updateSettings({
                          background: {
                            ...settings.background,
                            unsplashChangeMode: e.target.value as UnsplashChangeMode,
                          },
                        })
                      }
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#363636] outline-none focus:border-[#6946ff]"
                    >
                      <option value="static">{t.unsplashFreqStatic}</option>
                      <option value="newtab">{t.unsplashFreqNewTab}</option>
                      <option value="day">{t.unsplashFreqDay}</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void loadUnsplashBatch(settings.background.unsplashQuery ?? '', true)}
                      disabled={unsplashLoading}
                      className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white hover:bg-[#f2f4ff] disabled:opacity-50 px-2.5 py-1.5 text-xs font-medium text-[#555b70] transition cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${unsplashLoading ? 'animate-spin' : ''}`} />
                      <span>{t.unsplashRefreshBatch}</span>
                    </button>
                  </div>
                </div>

                {activeUnsplashMeta && activeAttribution && (
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#6946ff]/20 bg-white px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={buildUnsplashThumbUrl(activeUnsplashMeta)}
                        alt={activeUnsplashMeta.alt ?? 'Unsplash wallpaper'}
                        className="h-10 w-16 shrink-0 rounded-lg object-cover"
                      />
                      <div className="min-w-0 text-xs text-[#555b70]">
                        <div className="flex flex-wrap items-center gap-1 truncate">
                          <span>{t.unsplashPhotoBy}</span>
                          <a
                            href={activeAttribution.photographerHref}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 font-medium text-[#6946ff] hover:underline"
                          >
                            <span>{activeUnsplashMeta.photographerName}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          <span>·</span>
                          <a
                            href={activeAttribution.unsplashHomeHref}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#6e748a] hover:text-[#363636] hover:underline"
                          >
                            {t.unsplashOnUnsplash}
                          </a>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleNextUnsplash()}
                      className="shrink-0 rounded-xl bg-[#f2f4ff] hover:bg-[#e5e9ff] px-3 py-1.5 text-xs font-medium text-[#6946ff] transition cursor-pointer"
                    >
                      {t.unsplashNextWallpaper}
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {unsplashCategories.map((cat) => {
                    const active = currentUnsplashQuery === cat.query;
                    return (
                      <button
                        key={cat.query || 'featured'}
                        type="button"
                        onClick={() => void handleSelectUnsplashCategory(cat.query)}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
                          active
                            ? 'bg-[#6946ff] text-white'
                            : 'bg-white border border-slate-200 text-[#555b70] hover:bg-slate-50'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>

                <form onSubmit={handleSearchUnsplash} className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={unsplashQueryDraft}
                      onChange={(e) => setUnsplashQueryDraft(e.target.value)}
                      placeholder={t.unsplashSearchPlaceholder}
                      className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-[#363636] outline-none focus:border-[#6946ff]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={unsplashLoading}
                    className="rounded-xl bg-[#6946ff] hover:bg-[#5835ec] disabled:opacity-50 px-4 py-1.5 text-xs font-medium text-white transition cursor-pointer shrink-0"
                  >
                    {t.unsplashSearchBtn}
                  </button>
                </form>

                {unsplashError && (
                  <div className="rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                    {unsplashError}
                  </div>
                )}

                {unsplashLoading && unsplashPhotos.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[#6e748a]">
                    {t.unsplashLoading}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-3.5">
                    {unsplashPhotos.map((photo) => {
                      const active =
                        settings.background.type === 'unsplash' &&
                        (settings.background.unsplashMeta?.id ?? settings.background.src) === photo.id;
                      return (
                        <button
                          key={photo.id}
                          type="button"
                          onClick={() => applyUnsplashPhoto(photo)}
                          className={`relative aspect-[16/10] overflow-hidden rounded-2xl cursor-pointer group bg-slate-200 ${
                            active ? 'ring-2 ring-[#6946ff]' : ''
                          }`}
                        >
                          <img
                            src={buildUnsplashThumbUrl(photo)}
                            alt={photo.alt ?? photo.photographerName}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 via-black/15 to-transparent px-2.5 py-1.5 text-left opacity-0 transition-opacity group-hover:opacity-100">
                            <span className="block truncate text-[11px] font-medium text-white">
                              {photo.photographerName}
                            </span>
                          </div>
                          {active && (
                            <span className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#6946ff] text-white shadow">
                              <Check className="h-3.5 w-3.5 stroke-[3]" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowUnsplashKeyConfig((prev) => !prev)}
                    className="flex items-center gap-1.5 text-xs font-medium text-[#6e748a] hover:text-[#363636] transition cursor-pointer"
                  >
                    {showUnsplashKeyConfig ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                    <span>{t.unsplashKeyConfigToggle}</span>
                  </button>
                  {showUnsplashKeyConfig && (
                    <form onSubmit={handleSaveUnsplashKey} className="mt-2.5 flex items-center gap-2">
                      <input
                        type="password"
                        value={unsplashKeyDraft}
                        onChange={(e) => setUnsplashKeyDraft(e.target.value)}
                        placeholder={t.unsplashKeyPlaceholder}
                        className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-[#363636] outline-none focus:border-[#6946ff]"
                      />
                      <button
                        type="submit"
                        className="rounded-xl bg-[#6946ff] hover:bg-[#5835ec] px-3.5 py-1.5 text-xs font-medium text-white transition cursor-pointer shrink-0"
                      >
                        {t.save}
                      </button>
                    </form>
                  )}
                </div>
              </div>

              {/* Presets Grid + current custom wallpaper indicator */}
              <div className="space-y-3">
                <div className="text-sm font-medium text-[#363636]">
                  {t.unsplashPresetSectionTitle}
                </div>
                <div className="grid grid-cols-3 gap-3.5">
                  {settings.background.type === 'custom' && customBgSrc && (
                    <div className="relative aspect-[16/10] overflow-hidden rounded-2xl ring-2 ring-[#6946ff]">
                      <img
                        src={customBgSrc}
                        alt="Custom"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#6946ff] text-white shadow">
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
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
                        className="relative aspect-[16/10] overflow-hidden rounded-2xl cursor-pointer group"
                      >
                        <img
                          src={wp.src}
                          alt={wp.nameEn}
                          className="h-full w-full object-cover"
                        />
                        {active && (
                          <span className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#6946ff] text-white shadow">
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Exact Tabrr Upload Image section at BOTTOM (PNG/JPEG) */}
              <div className="flex items-center justify-between border-t border-slate-200/70 pt-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/upload-01.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.uploadWallpaper}</span>
                </div>
                <label className="cursor-pointer rounded-xl bg-[#6946ff] hover:bg-[#5835ec] px-5 py-2 text-xs font-medium text-white transition">
                  <span>{settings.lang === 'zh-CN' ? '选择文件' : 'Select File'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleWallpaperUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          )}

          {tab === 'screensaver' && (
            <div className="space-y-6">
              {/* 1. Turn On */}
              <div className="flex items-center justify-between border-b border-slate-200/70 pb-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/monitor-02.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.enableScreenSaver}</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateScreenSaverSettings({ enabled: !settings.screenSaver.enabled })
                  }
                  className={`relative h-6 w-11 rounded-full transition cursor-pointer ${
                    settings.screenSaver.enabled ? 'bg-[#6946ff]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      settings.screenSaver.enabled ? 'left-[22px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>

              {/* 2. Font Color */}
              <div className="flex items-center justify-between border-b border-slate-200/70 pb-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/palette.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.fontColor}</span>
                </div>
                <div className="flex items-center gap-2">
                  {FONT_COLOR_SWATCHES.map((color) => {
                    const active =
                      settings.screenSaver.fontColor.toLowerCase() === color.toLowerCase();
                    return (
                      <button
                        key={color}
                        type="button"
                        onClick={() => updateScreenSaverSettings({ fontColor: color })}
                        style={{ backgroundColor: color }}
                        className={`h-5 w-5 rounded-full transition cursor-pointer ${
                          active ? 'ring-2 ring-[#6946ff] ring-offset-2' : 'border border-slate-300/80'
                        }`}
                      />
                    );
                  })}
                  <input
                    type="color"
                    value={settings.screenSaver.fontColor}
                    onChange={(e) => updateScreenSaverSettings({ fontColor: e.target.value })}
                    className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0"
                  />
                </div>
              </div>

              {/* 3. Delay */}
              <div className="flex items-center justify-between border-b border-slate-200/70 pb-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/clock-stopwatch.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.idleDelay}</span>
                </div>
                <select
                  value={settings.screenSaver.delaySec}
                  onChange={(e) =>
                    updateScreenSaverSettings({ delaySec: Number(e.target.value) })
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#363636] outline-none focus:border-[#6946ff]"
                >
                  {DELAY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {settings.lang === 'zh-CN' ? opt.labelZh : opt.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              {/* 4. Theme: Exact Tabrr 2 live visual preview cards (Digital & Flip) */}
              <div className="space-y-3">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/clock.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.screenSaverStyle}</span>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  {/* Digital Live Preview Card */}
                  <button
                    type="button"
                    onClick={() => updateScreenSaverSettings({ style: 'digital' })}
                    className="relative aspect-[16/10] overflow-hidden rounded-2xl cursor-pointer"
                  >
                    <div
                      className="h-full w-full bg-cover bg-center flex flex-col items-center justify-center"
                      style={{
                        backgroundImage: `url("${activeBgPreviewUrl}")`,
                        color: settings.screenSaver.fontColor,
                      }}
                    >
                      <span
                        className="text-[3.4vmin] font-thin leading-none"
                        style={{ fontFamily: '"Barlow", sans-serif' }}
                      >
                        {liveDigitalPreview}
                      </span>
                    </div>
                    {settings.screenSaver.style === 'digital' && (
                      <span className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#6946ff] text-white shadow">
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </span>
                    )}
                  </button>

                  {/* Flip Live Preview Card */}
                  <button
                    type="button"
                    onClick={() => updateScreenSaverSettings({ style: 'flip' })}
                    className="relative aspect-[16/10] overflow-hidden rounded-2xl cursor-pointer bg-black"
                  >
                    <div className="h-full w-full scale-[0.55] flex items-center justify-center">
                      <FlipClockDisplay
                        now={now}
                        timeFormat={settings.timeFormat}
                        textColor={settings.screenSaver.fontColor}
                        compact
                      />
                    </div>
                    {settings.screenSaver.style === 'flip' && (
                      <span className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#6946ff] text-white shadow">
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'ai' && (
            <form onSubmit={handleSaveAiConfig} className="space-y-6">
              <div className="space-y-1 border-b border-slate-200/70 pb-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#363636]">
                  <Languages className="h-4 w-4 text-[#6946ff]" />
                  <span>{t.aiSettingsTitle}</span>
                </div>
                <p className="text-xs leading-relaxed text-[#6e748a]">{t.aiSettingsDesc}</p>
              </div>

              <div className="space-y-2.5 border-b border-slate-200/70 pb-5">
                <div className="text-xs font-medium text-[#555b70]">{t.aiProviderPresets}</div>
                <div className="flex flex-wrap gap-2">
                  {AI_PROVIDER_PRESETS.map((preset) => {
                    const active =
                      aiBaseUrlDraft.trim().replace(/\/+$/, '') ===
                      preset.baseUrl.replace(/\/+$/, '');
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setAiBaseUrlDraft(preset.baseUrl);
                          setAiModelDraft(preset.model);
                          updateAiSettings({
                            baseUrl: preset.baseUrl,
                            model: preset.model,
                            apiKey: aiApiKeyDraft.trim(),
                          });
                          setStatusMsg(null);
                        }}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                          active
                            ? 'bg-[#6946ff] text-white'
                            : 'bg-white border border-slate-200 text-[#555b70] hover:bg-slate-50'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#555b70]">
                    {t.aiBaseUrlLabel}
                  </label>
                  <input
                    type="url"
                    value={aiBaseUrlDraft}
                    onChange={(e) => setAiBaseUrlDraft(e.target.value)}
                    placeholder={t.aiBaseUrlPlaceholder}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#363636] outline-none focus:border-[#6946ff]"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-[#555b70]">
                      {t.aiApiKeyLabel}
                    </label>
                    {aiEndpointIsLocal && (
                      <span className="text-[11px] text-[#6e748a]">{t.aiApiKeyLocalOptional}</span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showAiKey ? 'text' : 'password'}
                      value={aiApiKeyDraft}
                      onChange={(e) => setAiApiKeyDraft(e.target.value)}
                      placeholder={t.aiApiKeyPlaceholder}
                      autoComplete="off"
                      className="w-full rounded-xl border border-slate-200 bg-white pl-3.5 pr-10 py-2 text-sm text-[#363636] outline-none focus:border-[#6946ff]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAiKey((v) => !v)}
                      aria-label={showAiKey ? t.aiHideKey : t.aiShowKey}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-[#6e748a] hover:bg-slate-100 hover:text-[#363636] transition cursor-pointer"
                    >
                      {showAiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#6e748a]">
                    {t.aiApiKeySecurityNote}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#555b70]">
                    {t.aiModelLabel}
                  </label>
                  <input
                    type="text"
                    value={aiModelDraft}
                    onChange={(e) => setAiModelDraft(e.target.value)}
                    placeholder={t.aiModelPlaceholder}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#363636] outline-none focus:border-[#6946ff]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/70 pt-5">
                <button
                  type="button"
                  disabled={aiTesting}
                  onClick={() => void handleTestAiConfig()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-[#f2f4ff] disabled:opacity-55 px-4 py-2 text-xs font-medium text-[#555b70] transition cursor-pointer"
                >
                  {aiTesting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{aiTesting ? t.aiTesting : t.aiTestConnection}</span>
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#6946ff] hover:bg-[#5835ec] px-5 py-2 text-xs font-medium text-white transition cursor-pointer"
                >
                  {t.save}
                </button>
              </div>
            </form>
          )}
        </main>
      </div>
    </div>
  );
};
