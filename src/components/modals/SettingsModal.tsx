import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Monitor,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  BingPhotoMeta,
  IconStyle,
  ThemeMode,
  UnsplashChangeMode,
  UnsplashPhotoMeta,
  WidgetStyle,
} from '../../types';
import {
  AI_PROVIDER_PRESETS,
  buildChatCompletionsUrl,
  isLocalAiEndpoint,
  testAiConnection,
} from '../../platform/translate';
import { useAppStore, uid } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import { resetDesktopLayoutWithUndo } from '../../utils/undoableDesktop';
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
} from '../../platform/bing';
import { useStoredImage } from '../../hooks/useStoredImage';
import { useSystemDark } from '../../hooks/useSystemDark';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useT } from '../../i18n';
import { FlipClockDisplay } from '../widgets/FlipClockDisplay';
import { MAC_SYSTEM_FONT, normalizeHexColor } from '../widgets/widgetTheme';
import { MacSegmentedControl, MacTrafficLights, macFieldClass } from '../ui/Modal';
import { LiquidSlider, LiquidSwitch } from '../ui/LiquidControls';
import { MacSelect } from '../ui/MacPickers';
import {
  AI_PET_DEFAULT_COLOR,
  AI_PET_DEFAULT_SIZE,
  AI_PET_MAX_SIZE,
  AI_PET_MIN_SIZE,
  AI_PET_PRESET_COLORS,
  clampAiPetSize,
  normalizeAiPetColor,
} from '../desktop/AiPetCompanion';

export type SettingsTab = 'appearance' | 'background' | 'screensaver' | 'general' | 'ai';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
}

const getSettingsModalRadius = () => Math.max(22, Math.round(getViewportVminPx(2.8)));

const DELAY_OPTIONS = [
  { value: 10, labelZh: '10 秒', labelEn: '10 sec' },
  { value: 20, labelZh: '20 秒', labelEn: '20 sec' },
  { value: 30, labelZh: '30 秒', labelEn: '30 sec' },
  { value: 60, labelZh: '1 分钟', labelEn: '1 min' },
  { value: 120, labelZh: '2 分钟', labelEn: '2 min' },
  { value: 300, labelZh: '5 分钟', labelEn: '5 min' },
  { value: 600, labelZh: '10 分钟', labelEn: '10 min' },
];

interface SettingsGroupProps {
  title?: string;
  trailing?: React.ReactNode;
  footer?: React.ReactNode;
  dark: boolean;
  children: React.ReactNode;
}

const SettingsGroup: React.FC<SettingsGroupProps> = ({
  title,
  trailing,
  footer,
  dark,
  children,
}) => (
  <section className="space-y-2">
    {(title || trailing) && (
      <div className="flex items-center justify-between gap-2 px-1.5">
        {title ? (
          <h3
            className={`text-[12px] font-semibold tracking-[-0.008em] ${
              dark ? 'text-white/56' : 'text-[#6e6e73]'
            }`}
          >
            {title}
          </h3>
        ) : (
          <span />
        )}
        {trailing}
      </div>
    )}
    <div
      className={`overflow-hidden rounded-[14px] ${
        dark
          ? 'bg-white/[0.055] ring-1 ring-inset ring-white/[0.085]'
          : 'bg-white/78 ring-1 ring-inset ring-black/[0.055] shadow-[0_1px_2px_rgba(15,23,42,0.035)]'
      }`}
    >
      {children}
    </div>
    {footer && (
      <p
        className={`px-1.5 pt-0.5 text-[11px] leading-relaxed ${
          dark ? 'text-white/44' : 'text-[#86868b]'
        }`}
      >
        {footer}
      </p>
    )}
  </section>
);

interface SettingsRowProps {
  label: string;
  description?: string;
  dark: boolean;
  divided?: boolean;
  children: React.ReactNode;
}

const SettingsRow: React.FC<SettingsRowProps> = ({
  label,
  description,
  dark,
  divided = false,
  children,
}) => (
  <div
    className={`relative flex min-h-[46px] items-center justify-between gap-4 px-4 py-2.5 ${
      divided
        ? `before:pointer-events-none before:absolute before:top-0 before:left-4 before:right-4 before:h-px ${
            dark ? 'before:bg-white/[0.07]' : 'before:bg-black/[0.055]'
          }`
        : ''
    }`}
  >
    <div className="min-w-0">
      <div
        className={`text-[13px] font-normal leading-snug ${
          dark ? 'text-white/92' : 'text-[#1d1d1f]'
        }`}
      >
        {label}
      </div>
      {description && (
        <div
          className={`mt-0.5 text-[11px] leading-snug ${
            dark ? 'text-white/48' : 'text-[#86868b]'
          }`}
        >
          {description}
        </div>
      )}
    </div>
    <div className="flex shrink-0 items-center gap-2.5">{children}</div>
  </div>
);

interface ColorSwatchesProps {
  colors: ReadonlyArray<string>;
  value: string;
  onChange: (color: string) => void;
  dark: boolean;
}

const ColorSwatches: React.FC<ColorSwatchesProps> = ({ colors, value, onChange, dark }) => {
  const normalizedValue = normalizeHexColor(value, colors[0] ?? '#007aff');
  const isCustomActive = !colors.some(
    (color) => color.toLowerCase() === normalizedValue.toLowerCase()
  );
  const ringClass = dark
    ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#26262b]'
    : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-white';
  return (
    <div className="flex items-center gap-2">
      {colors.map((color) => {
        const active = normalizedValue.toLowerCase() === color.toLowerCase();
        return (
          <button
            key={color}
            type="button"
            onClick={() => onChange(color)}
            style={{ backgroundColor: color }}
            aria-label={color}
            className={`h-[18px] w-[18px] rounded-full transition-transform active:scale-90 cursor-pointer ${
              active
                ? ringClass
                : dark
                ? 'ring-1 ring-inset ring-white/25'
                : 'ring-1 ring-inset ring-black/15'
            }`}
          />
        );
      })}
      <label
        aria-label={normalizedValue}
        title={normalizedValue}
        className={`relative flex h-[20px] w-[20px] items-center justify-center overflow-hidden rounded-full cursor-pointer transition-transform active:scale-90 ${
          isCustomActive
            ? ringClass
            : dark
            ? 'ring-1 ring-white/20'
            : 'ring-1 ring-black/15'
        }`}
        style={{
          background:
            'conic-gradient(#ff3b30, #ff9500, #ffcc00, #34c759, #007aff, #af52de, #ff3b30)',
        }}
      >
        {isCustomActive && (
          <span
            aria-hidden="true"
            className="pointer-events-none h-[10px] w-[10px] rounded-full ring-1 ring-white/85 shadow-sm"
            style={{ backgroundColor: normalizedValue }}
          />
        )}
        <input
          type="color"
          value={normalizedValue}
          onChange={(e) => onChange(normalizeHexColor(e.target.value, normalizedValue))}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
    </div>
  );
};

interface IconStyleCardProps {
  id: IconStyle;
  label: string;
  active: boolean;
  dark: boolean;
  onSelect: () => void;
}

const IconStyleCard: React.FC<IconStyleCardProps> = ({
  id,
  label,
  active,
  dark,
  onSelect,
}) => {
  const previewSurface =
    id === 'dark'
      ? {
          bg: 'linear-gradient(155deg, #2b2c32 0%, #16171c 100%)',
          tiles: ['#30323a', '#262830', '#383a44', '#22242b'],
          dotColors: ['#0a84ff', '#30d158', '#ff9f0a', '#bf5af2'],
        }
      : {
          bg: 'linear-gradient(145deg, #dbeafe 0%, #ede9fe 55%, #fce7f3 100%)',
          tiles: ['#007aff', '#34c759', '#ff9500', '#af52de'],
          dotColors: ['#ffffff', '#ffffff', '#ffffff', '#ffffff'],
        };

  return (
    <button
      type="button"
      onClick={onSelect}
      className="group flex flex-col items-center gap-2 text-center cursor-pointer"
    >
      <div
        style={{ background: previewSurface.bg }}
        className={`relative grid aspect-[16/11] w-full grid-cols-2 place-items-center gap-2 overflow-hidden rounded-[12px] p-3 transition ${
          active
            ? dark
              ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#222227]'
              : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-[#f4f5f7]'
            : dark
            ? 'ring-1 ring-inset ring-white/14 group-hover:ring-white/28'
            : 'ring-1 ring-inset ring-black/10 group-hover:ring-black/22'
        }`}
      >
        {previewSurface.tiles.map((tileBg, index) => (
          <span
            key={index}
            style={{ backgroundColor: tileBg }}
            className="flex h-6 w-6 items-center justify-center rounded-[7px] shadow-[0_2px_6px_rgba(0,0,0,0.16),inset_0_0.5px_0_rgba(255,255,255,0.3)]"
          >
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: previewSurface.dotColors[index] }}
            />
          </span>
        ))}
      </div>
      <span
        className={`text-[12px] font-medium transition-colors ${
          active
            ? dark
              ? 'text-[#0a84ff]'
              : 'text-[#007aff]'
            : dark
            ? 'text-white/75 group-hover:text-white/95'
            : 'text-[#3a3a3c] group-hover:text-[#1d1d1f]'
        }`}
      >
        {label}
      </span>
    </button>
  );
};

interface NavItemDef {
  id: SettingsTab;
  group: number;
  label: string;
  icon: React.ReactNode;
  badgeClass: string;
}

interface SearchEntry {
  id: string;
  tab: SettingsTab;
  title: string;
  keywords: string;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'general',
  onClose,
}) => {
  const t = useT();
  const isDark = useSystemDark();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const updateScreenSaverSettings = useAppStore((s) => s.updateScreenSaverSettings);
  const updateAiSettings = useAppStore((s) => s.updateAiSettings);
  const exportBackupJSON = useAppStore((s) => s.exportBackupJSON);
  const importBackupJSON = useAppStore((s) => s.importBackupJSON);
  const resetAllData = useAppStore((s) => s.resetAllData);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [navHistory, setNavHistory] = useState<SettingsTab[]>([initialTab]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [contentScrolled, setContentScrolled] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [onlineWallpaperSource, setOnlineWallpaperSource] = useState<'unsplash' | 'bing'>(
    settings.background.type === 'bing' ? 'bing' : 'unsplash'
  );
  const [unsplashPhotos, setUnsplashPhotos] = useState<UnsplashPhotoMeta[]>([]);
  const [unsplashLoading, setUnsplashLoading] = useState(false);
  const [unsplashError, setUnsplashError] = useState<string | null>(null);
  const [unsplashQueryDraft, setUnsplashQueryDraft] = useState('');
  const [showUnsplashKeyConfig, setShowUnsplashKeyConfig] = useState(false);
  const [unsplashKeyDraft, setUnsplashKeyDraft] = useState('');
  const [bingPhotos, setBingPhotos] = useState<BingPhotoMeta[]>([]);
  const [bingLoading, setBingLoading] = useState(false);
  const [bingError, setBingError] = useState<string | null>(null);
  const [aiBaseUrlDraft, setAiBaseUrlDraft] = useState('');
  const [aiApiKeyDraft, setAiApiKeyDraft] = useState('');
  const [aiModelDraft, setAiModelDraft] = useState('');
  const [showAiKey, setShowAiKey] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [exportIncludeApiKey, setExportIncludeApiKey] = useState(false);
  const [pendingResetAction, setPendingResetAction] = useState<'layout' | 'all' | null>(null);
  const [resettingAll, setResettingAll] = useState(false);

  const contentScrollRef = useRef<HTMLDivElement | null>(null);

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getSettingsModalRadius,
    enabled: open && !fullscreen,
  });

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

  const navigateToTab = useCallback(
    (nextTab: SettingsTab) => {
      setStatusMsg(null);
      setContentScrolled(false);
      if (contentScrollRef.current) {
        contentScrollRef.current.scrollTop = 0;
      }
      if (nextTab === tab) return;
      setTab(nextTab);
      setNavHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        return [...sliced, nextTab];
      });
      setHistoryIndex((idx) => idx + 1);
    },
    [tab, historyIndex]
  );

  const handleHistoryBack = useCallback(() => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    setHistoryIndex(nextIdx);
    setTab(navHistory[nextIdx]);
    setStatusMsg(null);
    if (contentScrollRef.current) contentScrollRef.current.scrollTop = 0;
  }, [historyIndex, navHistory]);

  const handleHistoryForward = useCallback(() => {
    if (historyIndex >= navHistory.length - 1) return;
    const nextIdx = historyIndex + 1;
    setHistoryIndex(nextIdx);
    setTab(navHistory[nextIdx]);
    setStatusMsg(null);
    if (contentScrollRef.current) contentScrollRef.current.scrollTop = 0;
  }, [historyIndex, navHistory]);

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
    if (settings.background.type === 'bing' && settings.background.bingMeta) {
      return (
        buildBingThumbUrl(settings.background.bingMeta) ||
        buildBingWallpaperUrl(settings.background.bingMeta)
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
    [settings.background.bingMeta?.id, settings.background.src, t.bingEmptyResults, t.bingErrorNetwork]
  );

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setNavHistory([initialTab]);
    setHistoryIndex(0);
    setSearchQuery('');
    setContentScrolled(false);
    setFullscreen(false);
    setStatusMsg(null);
    setOnlineWallpaperSource(settings.background.type === 'bing' ? 'bing' : 'unsplash');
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
  }, [open, tab, onlineWallpaperSource]);

  useEffect(() => {
    if (!open) return;
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [open]);

  const navItems: NavItemDef[] = useMemo(
    () => [
      {
        id: 'appearance',
        group: 0,
        label: t.settingsNavAppearance,
        icon: <Palette className="h-[13px] w-[13px] text-white" strokeWidth={2.2} />,
        badgeClass: 'bg-gradient-to-b from-[#ff6482] via-[#ff375f] to-[#d70040]',
      },
      {
        id: 'background',
        group: 0,
        label: t.settingsNavWallpaper,
        icon: <ImageIcon className="h-[13px] w-[13px] text-white" strokeWidth={2.2} />,
        badgeClass: 'bg-gradient-to-b from-[#30d158] to-[#1f9d45]',
      },
      {
        id: 'screensaver',
        group: 0,
        label: t.settingsNavScreenSaver,
        icon: <Monitor className="h-[13px] w-[13px] text-white" strokeWidth={2.2} />,
        badgeClass: 'bg-gradient-to-b from-[#5e5ce6] to-[#3634a3]',
      },
      {
        id: 'general',
        group: 1,
        label: t.settingsNavGeneral,
        icon: <Settings className="h-[13px] w-[13px] text-white" strokeWidth={2.2} />,
        badgeClass: 'bg-gradient-to-b from-[#98989d] to-[#636366]',
      },
      {
        id: 'ai',
        group: 2,
        label: t.settingsNavAi,
        icon: <Sparkles className="h-[13px] w-[13px] text-white" strokeWidth={2.2} />,
        badgeClass: 'bg-gradient-to-b from-[#64d2ff] via-[#5e5ce6] to-[#bf5af2]',
      },
    ],
    [t]
  );

  const searchIndex: SearchEntry[] = useMemo(
    () => [
      {
        id: 'theme-mode',
        tab: 'appearance',
        title: t.themeModeLabel,
        keywords: `${t.settingsNavAppearance} ${t.themeModeLabel} ${t.themeModeAuto} ${t.themeModeLight} ${t.themeModeDark} theme auto light dark`,
      },
      {
        id: 'widget-style',
        tab: 'appearance',
        title: t.widgetStyleLabel,
        keywords: `${t.settingsNavAppearance} ${t.widgetStyleLabel} ${t.widgetStyleSolid} ${t.widgetStyleGlass} solid glass widget style`,
      },
      {
        id: 'icon-style',
        tab: 'appearance',
        title: t.iconStyleLabel,
        keywords: `${t.settingsNavAppearance} ${t.iconStyleLabel} ${t.iconStyleDefault} ${t.iconStyleDark} icon style theme`,
      },
      {
        id: 'font-color',
        tab: 'appearance',
        title: t.fontColor,
        keywords: `${t.settingsNavAppearance} ${t.fontColor} color text`,
      },
      {
        id: 'wallpaper-blur',
        tab: 'background',
        title: t.wallpaperBlur,
        keywords: `${t.settingsNavWallpaper} ${t.wallpaperBlur} blur background`,
      },
      {
        id: 'unsplash',
        tab: 'background',
        title: t.wallpaperOnlineSectionTitle,
        keywords: `${t.settingsNavWallpaper} ${t.wallpaperOnlineSectionTitle} ${t.unsplashSectionTitle} ${t.bingSectionTitle} ${t.uploadWallpaper} unsplash bing 必应 photo image`,
      },
      {
        id: 'screensaver-basic',
        tab: 'screensaver',
        title: t.enableScreenSaver,
        keywords: `${t.settingsNavScreenSaver} ${t.enableScreenSaver} ${t.idleDelay} ${t.screenSaverStyle} clock flip digital`,
      },
      {
        id: 'time-format',
        tab: 'general',
        title: t.timeFormat,
        keywords: `${t.settingsNavGeneral} ${t.timeFormat} ${t.openLinks} 12 24 tab`,
      },
      {
        id: 'backup',
        tab: 'general',
        title: t.settingsBackupSection,
        keywords: `${t.settingsNavGeneral} ${t.importBackup} ${t.exportBackup} json backup`,
      },
      {
        id: 'reset',
        tab: 'general',
        title: t.settingsDangerSection,
        keywords: `${t.settingsNavGeneral} ${t.resetDesktopLayout} ${t.resetAllData} reset factory clear 重置 清空 恢复默认`,
      },
      {
        id: 'ai-config',
        tab: 'ai',
        title: t.aiSettingsTitle,
        keywords: `${t.settingsNavAi} ${t.aiBaseUrlLabel} ${t.aiApiKeyLabel} ${t.aiModelLabel} openai deepseek ollama`,
      },
      {
        id: 'ai-pet-size',
        tab: 'ai',
        title: t.aiPetSectionTitle,
        keywords: `${t.settingsNavAi} ${t.aiPetSectionTitle} ${t.aiPetEnableLabel} ${t.aiPetRoamLabel} ${t.aiPetSizeLabel} ${t.aiPetColorLabel} pet companion roam hide size color 桌宠 开关 隐藏 漫游 大小 尺寸 颜色`,
      },
    ],
    [t]
  );

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const searchResults = useMemo(() => {
    if (!trimmedQuery) return [];
    return searchIndex.filter(
      (entry) =>
        entry.title.toLowerCase().includes(trimmedQuery) ||
        entry.keywords.toLowerCase().includes(trimmedQuery)
    );
  }, [searchIndex, trimmedQuery]);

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

  const activeUnsplashMeta =
    settings.background.type === 'unsplash' ? settings.background.unsplashMeta : undefined;
  const activeAttribution = activeUnsplashMeta
    ? buildUnsplashAttributionUrls(activeUnsplashMeta)
    : null;
  const activeBingMeta =
    settings.background.type === 'bing' ? settings.background.bingMeta : undefined;
  const activeBingHref = activeBingMeta ? buildBingAttributionHref(activeBingMeta) : null;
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
    const json = await exportBackupJSON({
      includeImages: true,
      includeApiKey: exportIncludeApiKey,
    });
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

  const handleConfirmResetLayout = () => {
    setPendingResetAction(null);
    resetDesktopLayoutWithUndo();
    setStatusMsg({ type: 'ok', text: t.toastLayoutReset });
  };

  const handleConfirmResetAll = async () => {
    if (resettingAll) return;
    setResettingAll(true);
    try {
      await resetAllData();
      setPendingResetAction(null);
      setExportIncludeApiKey(false);
      useToastStore.getState().showToast({
        message: t.toastAllDataReset,
        variant: 'success',
      });
      onClose();
    } finally {
      setResettingAll(false);
    }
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
  const activeNav = navItems.find((n) => n.id === tab) ?? navItems[0];
  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < navHistory.length - 1;

  const primaryBtnClass = isDark
    ? 'inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0a84ff] hover:bg-[#1a8eff] active:scale-[0.97] disabled:opacity-45 px-4 py-1.5 text-[12.5px] font-medium text-white shadow-[0_2px_8px_rgba(10,132,255,0.34),inset_0_0.5px_0_rgba(255,255,255,0.32)] transition cursor-pointer'
    : 'inline-flex items-center justify-center gap-1.5 rounded-full bg-[#007aff] hover:bg-[#006be0] active:scale-[0.97] disabled:opacity-45 px-4 py-1.5 text-[12.5px] font-medium text-white shadow-[0_2px_8px_rgba(0,122,255,0.28),inset_0_0.5px_0_rgba(255,255,255,0.32)] transition cursor-pointer';

  const secondaryBtnClass = isDark
    ? 'inline-flex items-center justify-center gap-1.5 rounded-full bg-white/[0.11] hover:bg-white/[0.17] active:scale-[0.97] disabled:opacity-45 px-3.5 py-1.5 text-[12.5px] font-medium text-white/92 ring-1 ring-inset ring-white/[0.12] shadow-[inset_0_0.5px_0_rgba(255,255,255,0.16)] transition cursor-pointer'
    : 'inline-flex items-center justify-center gap-1.5 rounded-full bg-white/90 hover:bg-white active:scale-[0.97] disabled:opacity-45 px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] ring-1 ring-inset ring-black/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition cursor-pointer';

  const selectedThumbRing = isDark
    ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#1e1e22]'
    : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-[#f4f5f7]';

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

  const iconStyles: Array<{ id: IconStyle; label: string }> = [
    { id: 'default', label: t.iconStyleDefault },
    { id: 'dark', label: t.iconStyleDark },
  ];

  return (
    <div
      ref={backdropRef}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#121216]/28 backdrop-blur-[8px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`flex flex-col will-change-transform ${
          fullscreen
            ? 'h-screen w-screen max-w-none max-h-none'
            : 'w-[min(880px,94vw)] h-[min(640px,86vh)] min-h-[min(480px,86vh)] drop-shadow-[0_28px_64px_rgba(0,0,0,0.34)]'
        }`}
      >
        <div
          ref={surfaceRef}
          data-theme={isDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`relative flex min-h-0 flex-1 overflow-hidden ${
            isDark
              ? 'text-white/92 ring-1 ring-inset ring-white/[0.14]'
              : 'text-[#1d1d1f] ring-1 ring-inset ring-white/70'
          } ${fullscreen ? 'rounded-none' : 'rounded-[2.8vmin]'}`}
        >
          <div
            aria-hidden="true"
            data-theme={isDark ? 'dark' : 'light'}
            className={`mac-modal-glass pointer-events-none absolute inset-0 backdrop-blur-[36px] backdrop-saturate-[185%] ${
              isDark ? 'bg-[#1b1c20]/88' : 'bg-[#f2f3f6]/88'
            }`}
          />

          <div className="relative z-10 flex min-h-0 flex-1">
            <aside className="flex w-[240px] shrink-0 flex-col p-[10px] pr-0 select-none">
              <div
                className={`flex min-h-0 flex-1 flex-col rounded-[18px] ${
                  isDark
                    ? 'bg-[#2a2b31]/76 ring-1 ring-inset ring-white/[0.11] shadow-[0_8px_24px_rgba(0,0,0,0.34)]'
                    : 'bg-white/64 ring-1 ring-inset ring-white/85 shadow-[0_6px_22px_rgba(15,23,42,0.08),0_0.5px_1px_rgba(15,23,42,0.06)]'
                }`}
              >
                <div className="flex h-[42px] shrink-0 items-center px-3.5">
                  <MacTrafficLights
                    variant={isDark ? 'dark' : 'light'}
                    onClose={requestClose}
                    onMinimize={requestClose}
                    onToggleFullscreen={() => setFullscreen((v) => !v)}
                    fullscreen={fullscreen}
                  />
                </div>

                <div className="px-2.5 pb-2.5">
                  <div className="relative">
                    <Search
                      className={`pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
                        isDark ? 'text-white/40' : 'text-[#86868b]'
                      }`}
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t.settingsSearchPlaceholder}
                      aria-label={t.settingsSearchPlaceholder}
                      className={`w-full rounded-full py-[5px] pl-8 pr-7 text-[12.5px] outline-none transition ${
                        isDark
                          ? 'bg-white/[0.08] text-white/92 placeholder:text-white/38 ring-1 ring-inset ring-white/[0.08] focus:bg-white/[0.12] focus:ring-[#0a84ff]/70'
                          : 'bg-black/[0.055] text-[#1d1d1f] placeholder:text-[#86868b] ring-1 ring-inset ring-black/[0.04] focus:bg-white/90 focus:ring-[#007aff]/65'
                      }`}
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label={t.translateClear}
                        className={`absolute right-2 top-1/2 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full cursor-pointer ${
                          isDark
                            ? 'bg-white/18 text-white/80 hover:bg-white/28'
                            : 'bg-black/14 text-[#1d1d1f]/75 hover:bg-black/22'
                        }`}
                      >
                        <X className="h-2.5 w-2.5" strokeWidth={2.5} />
                      </button>
                    )}
                  </div>
                </div>

                {!trimmedQuery && (
                  <div className="px-2.5 pb-2">
                    <div
                      className={`flex items-center gap-2.5 rounded-[12px] px-2 py-2 ${
                        isDark ? 'bg-white/[0.045]' : 'bg-black/[0.03]'
                      }`}
                    >
                      <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#5ac8fa] via-[#007aff] to-[#5856d6] text-white shadow-[0_2px_8px_rgba(0,122,255,0.32),inset_0_0.5px_0_rgba(255,255,255,0.4)]">
                        <LayoutGrid className="h-4 w-4" strokeWidth={2.2} />
                      </span>
                      <div className="min-w-0 leading-tight">
                        <div className="truncate text-[13px] font-semibold">
                          {t.settingsProfileTitle}
                        </div>
                        <div
                          className={`mt-0.5 truncate text-[11px] ${
                            isDark ? 'text-white/46' : 'text-[#86868b]'
                          }`}
                        >
                          {t.settingsProfileSubtitle}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <nav className="flex-1 overflow-y-auto px-2 pb-3 [scrollbar-width:none]">
                  {trimmedQuery ? (
                    searchResults.length === 0 ? (
                      <div
                        className={`px-3 py-8 text-center text-[12px] ${
                          isDark ? 'text-white/42' : 'text-[#86868b]'
                        }`}
                      >
                        {t.settingsSearchEmpty}
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        {searchResults.map((entry) => {
                          const targetNav = navItems.find((n) => n.id === entry.tab) ?? navItems[0];
                          return (
                            <button
                              key={entry.id}
                              type="button"
                              onClick={() => {
                                navigateToTab(entry.tab);
                                setSearchQuery('');
                              }}
                              className={`flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left transition cursor-pointer ${
                                isDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.055]'
                              }`}
                            >
                              <span
                                className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[6px] shadow-[inset_0_0.5px_0_rgba(255,255,255,0.34),0_1px_2px_rgba(0,0,0,0.16)] ${targetNav.badgeClass}`}
                              >
                                {targetNav.icon}
                              </span>
                              <div className="min-w-0 leading-tight">
                                <div className="truncate text-[12.5px] font-medium">
                                  {entry.title}
                                </div>
                                <div
                                  className={`truncate text-[11px] ${
                                    isDark ? 'text-white/46' : 'text-[#86868b]'
                                  }`}
                                >
                                  {targetNav.label}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )
                  ) : (
                    navItems.map((item, idx) => {
                      const active = tab === item.id;
                      const prev = navItems[idx - 1];
                      const showGroupGap = prev && prev.group !== item.group;
                      return (
                        <React.Fragment key={item.id}>
                          {showGroupGap && (
                            <div
                              className={`mx-2 my-2 h-px ${
                                isDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
                              }`}
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => navigateToTab(item.id)}
                            className={`mb-0.5 flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-[6.5px] text-left text-[13px] transition-colors duration-100 cursor-pointer ${
                              active
                                ? isDark
                                  ? 'bg-[#0a84ff] text-white font-medium shadow-[0_2px_8px_rgba(10,132,255,0.36),inset_0_0.5px_0_rgba(255,255,255,0.28)]'
                                  : 'bg-[#007aff] text-white font-medium shadow-[0_2px_8px_rgba(0,122,255,0.28),inset_0_0.5px_0_rgba(255,255,255,0.28)]'
                                : isDark
                                ? 'text-white/86 hover:bg-white/[0.065]'
                                : 'text-[#1d1d1f] hover:bg-black/[0.048]'
                            }`}
                          >
                            <span
                              className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[6px] shadow-[inset_0_0.5px_0_rgba(255,255,255,0.34),0_1px_2px_rgba(0,0,0,0.16)] ${item.badgeClass}`}
                            >
                              {item.icon}
                            </span>
                            <span className="truncate">{item.label}</span>
                          </button>
                        </React.Fragment>
                      );
                    })
                  )}
                </nav>
              </div>
            </aside>

            <main className="flex min-w-0 flex-1 flex-col">
              <header
                className={`relative z-20 flex h-[56px] shrink-0 items-center justify-between gap-3 px-6 transition-shadow duration-150 ${
                  contentScrolled
                    ? isDark
                      ? 'shadow-[0_1px_0_rgba(255,255,255,0.07)]'
                      : 'shadow-[0_1px_0_rgba(0,0,0,0.06)]'
                    : ''
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`inline-flex shrink-0 items-center rounded-full p-[2px] ${
                      isDark
                        ? 'bg-white/[0.09] ring-1 ring-inset ring-white/[0.11] shadow-[0_1px_4px_rgba(0,0,0,0.25)]'
                        : 'bg-white/75 ring-1 ring-inset ring-black/[0.06] shadow-[0_1px_4px_rgba(15,23,42,0.06)]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!canGoBack}
                      onClick={handleHistoryBack}
                      aria-label={t.settingsBack}
                      title={t.settingsBack}
                      className={`flex h-[24px] w-[26px] items-center justify-center rounded-full transition ${
                        canGoBack
                          ? isDark
                            ? 'text-white/88 hover:bg-white/[0.12] cursor-pointer'
                            : 'text-[#1d1d1f]/85 hover:bg-black/[0.06] cursor-pointer'
                          : isDark
                          ? 'text-white/25 cursor-default'
                          : 'text-black/25 cursor-default'
                      }`}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2.2} />
                    </button>
                    <span
                      className={`h-3 w-px ${isDark ? 'bg-white/[0.12]' : 'bg-black/[0.08]'}`}
                    />
                    <button
                      type="button"
                      disabled={!canGoForward}
                      onClick={handleHistoryForward}
                      aria-label={t.settingsForward}
                      title={t.settingsForward}
                      className={`flex h-[24px] w-[26px] items-center justify-center rounded-full transition ${
                        canGoForward
                          ? isDark
                            ? 'text-white/88 hover:bg-white/[0.12] cursor-pointer'
                            : 'text-[#1d1d1f]/85 hover:bg-black/[0.06] cursor-pointer'
                          : isDark
                          ? 'text-white/25 cursor-default'
                          : 'text-black/25 cursor-default'
                      }`}
                    >
                      <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.2} />
                    </button>
                  </div>

                  <h2 className="truncate text-[16px] font-semibold tracking-[-0.015em]">
                    {activeNav.label}
                  </h2>
                </div>

                {statusMsg && (
                  <div
                    className={`flex max-w-[52%] items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-medium ${
                      statusMsg.type === 'ok'
                        ? isDark
                          ? 'bg-[#30d158]/16 text-[#63e685] ring-1 ring-inset ring-[#30d158]/30'
                          : 'bg-[#34c759]/12 text-[#1e8e3e] ring-1 ring-inset ring-[#34c759]/25'
                        : isDark
                        ? 'bg-[#ff453a]/16 text-[#ff6961] ring-1 ring-inset ring-[#ff453a]/30'
                        : 'bg-[#ff3b30]/10 text-[#d70015] ring-1 ring-inset ring-[#ff3b30]/25'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        statusMsg.type === 'ok' ? 'bg-[#34c759]' : 'bg-[#ff3b30]'
                      }`}
                    />
                    <span className="truncate">{statusMsg.text}</span>
                  </div>
                )}
              </header>

              <div
                ref={contentScrollRef}
                onScroll={(e) => setContentScrolled(e.currentTarget.scrollTop > 4)}
                className="flex-1 overflow-y-auto px-6 pb-6 pt-1.5 [scrollbar-width:thin]"
              >
                {tab === 'appearance' && (
                  <div className="space-y-5">
                    <SettingsGroup
                      title={t.settingsSectionAppearance}
                      footer={t.widgetStyleDesc}
                      dark={isDark}
                    >
                      <div className="p-4 pb-3">
                        <div
                          className={`mb-2.5 text-[12px] font-medium ${
                            isDark ? 'text-white/70' : 'text-[#3a3a3c]'
                          }`}
                        >
                          {t.themeModeLabel}
                        </div>
                        <div className="grid grid-cols-3 gap-3.5">
                          {(
                            [
                              { id: 'auto', label: t.themeModeAuto },
                              { id: 'light', label: t.themeModeLight },
                              { id: 'dark', label: t.themeModeDark },
                            ] as Array<{ id: ThemeMode; label: string }>
                          ).map((opt) => {
                            const active = (settings.theme ?? 'auto') === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateSettings({ theme: opt.id })}
                                className="group flex flex-col items-center gap-2 text-center cursor-pointer"
                              >
                                <div
                                  className={`relative aspect-[16/10] w-full overflow-hidden rounded-[11px] transition ${
                                    active
                                      ? isDark
                                        ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#222227]'
                                        : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-[#f4f5f7]'
                                      : isDark
                                      ? 'ring-1 ring-inset ring-white/14 group-hover:ring-white/28'
                                      : 'ring-1 ring-inset ring-black/10 group-hover:ring-black/22'
                                  }`}
                                >
                                  {opt.id === 'light' && (
                                    <div
                                      className="h-full w-full p-2.5 flex flex-col justify-between"
                                      style={{
                                        background:
                                          'linear-gradient(145deg, #dceeff 0%, #e9e4ff 55%, #fde7f3 100%)',
                                      }}
                                    >
                                      <div className="h-2.5 w-10 rounded-full bg-white/85 shadow-sm" />
                                      <div className="grid grid-cols-2 gap-1.5">
                                        <div className="h-6 rounded-[6px] bg-white shadow-sm ring-1 ring-black/5" />
                                        <div className="h-6 rounded-[6px] bg-white/75 backdrop-blur-sm ring-1 ring-white/80" />
                                      </div>
                                    </div>
                                  )}
                                  {opt.id === 'dark' && (
                                    <div
                                      className="h-full w-full p-2.5 flex flex-col justify-between"
                                      style={{
                                        background:
                                          'linear-gradient(145deg, #1b2234 0%, #241b35 55%, #16181f 100%)',
                                      }}
                                    >
                                      <div className="h-2.5 w-10 rounded-full bg-white/20" />
                                      <div className="grid grid-cols-2 gap-1.5">
                                        <div className="h-6 rounded-[6px] bg-[#1c1c1e] ring-1 ring-white/12" />
                                        <div className="h-6 rounded-[6px] bg-white/12 ring-1 ring-white/15" />
                                      </div>
                                    </div>
                                  )}
                                  {opt.id === 'auto' && (
                                    <div className="grid h-full w-full grid-cols-2">
                                      <div
                                        className="h-full w-full p-2 flex flex-col justify-between"
                                        style={{
                                          background:
                                            'linear-gradient(160deg, #dceeff 0%, #ede9fe 100%)',
                                        }}
                                      >
                                        <div className="h-2 w-6 rounded-full bg-white/85" />
                                        <div className="h-6 rounded-[5px] bg-white shadow-sm ring-1 ring-black/5" />
                                      </div>
                                      <div
                                        className="h-full w-full p-2 flex flex-col justify-between"
                                        style={{
                                          background:
                                            'linear-gradient(160deg, #1e2436 0%, #15171e 100%)',
                                        }}
                                      >
                                        <div className="h-2 w-6 rounded-full bg-white/20" />
                                        <div className="h-6 rounded-[5px] bg-[#1c1c1e] ring-1 ring-white/12" />
                                      </div>
                                    </div>
                                  )}
                                </div>
                                <span
                                  className={`text-[12px] font-medium transition-colors ${
                                    active
                                      ? isDark
                                        ? 'text-[#0a84ff]'
                                        : 'text-[#007aff]'
                                      : isDark
                                      ? 'text-white/75 group-hover:text-white/95'
                                      : 'text-[#3a3a3c] group-hover:text-[#1d1d1f]'
                                  }`}
                                >
                                  {opt.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <SettingsRow label={t.widgetStyleLabel} dark={isDark} divided>
                        <div className="w-[180px]">
                          <MacSegmentedControl<WidgetStyle>
                            dark={isDark}
                            value={settings.widgetStyle ?? 'glass'}
                            onChange={(widgetStyle) => updateSettings({ widgetStyle })}
                            options={[
                              { id: 'solid', label: t.widgetStyleSolid },
                              { id: 'glass', label: t.widgetStyleGlass },
                            ]}
                          />
                        </div>
                      </SettingsRow>
                    </SettingsGroup>

                    <SettingsGroup title={t.iconStyleLabel} dark={isDark}>
                      <div className="grid max-w-[276px] grid-cols-2 gap-3.5 p-4">
                        {iconStyles.map((item) => (
                          <IconStyleCard
                            key={item.id}
                            id={item.id}
                            label={item.label}
                            active={(settings.iconStyle ?? 'default') === item.id}
                            dark={isDark}
                            onSelect={() => updateSettings({ iconStyle: item.id })}
                          />
                        ))}
                      </div>
                    </SettingsGroup>

                    <SettingsGroup title={t.settingsAppearanceIconSection} dark={isDark}>
                      <SettingsRow label={t.fontColor} dark={isDark}>
                        <ColorSwatches
                          colors={FONT_COLOR_SWATCHES}
                          value={settings.fontColor}
                          onChange={(fontColor) => updateSettings({ fontColor })}
                          dark={isDark}
                        />
                      </SettingsRow>
                    </SettingsGroup>
                  </div>
                )}

                {tab === 'background' && (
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
                            className="h-full w-full object-cover transition-[filter] duration-150"
                            style={{
                              filter:
                                settings.backgroundBlur > 0
                                  ? `blur(${Math.min(18, settings.backgroundBlur * 0.4)}px)`
                                  : undefined,
                              transform: settings.backgroundBlur > 0 ? 'scale(1.08)' : undefined,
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
                )}

                {tab === 'screensaver' && (
                  <div className="space-y-5">
                    <SettingsGroup title={t.screenSaverStyle} dark={isDark}>
                      <div className="grid grid-cols-2 gap-4 p-4">
                        <button
                          type="button"
                          onClick={() => updateScreenSaverSettings({ style: 'digital' })}
                          className="group flex flex-col items-center gap-2 text-center cursor-pointer"
                        >
                          <div
                            className={`relative aspect-[16/10] w-full overflow-hidden rounded-[12px] transition ${
                              settings.screenSaver.style === 'digital'
                                ? selectedThumbRing
                                : isDark
                                ? 'ring-1 ring-white/14'
                                : 'ring-1 ring-black/10'
                            }`}
                          >
                            <div
                              className="flex h-full w-full flex-col items-center justify-center bg-cover bg-center"
                              style={{
                                backgroundImage: `url("${activeBgPreviewUrl}")`,
                                color: settings.screenSaver.fontColor,
                              }}
                            >
                              <span
                                className="text-[28px] font-thin leading-none tracking-tight"
                                style={{ fontFamily: '"Barlow", sans-serif' }}
                              >
                                {liveDigitalPreview}
                              </span>
                            </div>
                            {settings.screenSaver.style === 'digital' && (
                              <span
                                className={`absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-white shadow ${
                                  isDark ? 'bg-[#0a84ff]' : 'bg-[#007aff]'
                                }`}
                              >
                                <Check className="h-3 w-3 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <span
                            className={`text-[12px] font-medium ${
                              settings.screenSaver.style === 'digital'
                                ? isDark
                                  ? 'text-[#0a84ff]'
                                  : 'text-[#007aff]'
                                : isDark
                                ? 'text-white/70'
                                : 'text-[#6e6e73]'
                            }`}
                          >
                            {t.settingsScreenSaverDigital}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => updateScreenSaverSettings({ style: 'flip' })}
                          className="group flex flex-col items-center gap-2 text-center cursor-pointer"
                        >
                          <div
                            className={`relative aspect-[16/10] w-full overflow-hidden rounded-[12px] bg-black transition ${
                              settings.screenSaver.style === 'flip'
                                ? selectedThumbRing
                                : isDark
                                ? 'ring-1 ring-white/14'
                                : 'ring-1 ring-black/10'
                            }`}
                          >
                            <div className="flex h-full w-full scale-[0.55] items-center justify-center">
                              <FlipClockDisplay
                                now={now}
                                timeFormat={settings.timeFormat}
                                textColor={settings.screenSaver.fontColor}
                                compact
                              />
                            </div>
                            {settings.screenSaver.style === 'flip' && (
                              <span
                                className={`absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-white shadow ${
                                  isDark ? 'bg-[#0a84ff]' : 'bg-[#007aff]'
                                }`}
                              >
                                <Check className="h-3 w-3 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <span
                            className={`text-[12px] font-medium ${
                              settings.screenSaver.style === 'flip'
                                ? isDark
                                  ? 'text-[#0a84ff]'
                                  : 'text-[#007aff]'
                                : isDark
                                ? 'text-white/70'
                                : 'text-[#6e6e73]'
                            }`}
                          >
                            {t.settingsScreenSaverFlip}
                          </span>
                        </button>
                      </div>
                    </SettingsGroup>

                    <SettingsGroup title={t.settingsSectionScreenSaverBasic} dark={isDark}>
                      <SettingsRow label={t.enableScreenSaver} dark={isDark}>
                        <LiquidSwitch
                          checked={settings.screenSaver.enabled}
                          onChange={(enabled) => updateScreenSaverSettings({ enabled })}
                          ariaLabel={t.enableScreenSaver}
                          dark={isDark}
                        />
                      </SettingsRow>

                      <SettingsRow label={t.idleDelay} dark={isDark} divided>
                        <MacSelect<number>
                          value={settings.screenSaver.delaySec}
                          onChange={(delaySec) => updateScreenSaverSettings({ delaySec })}
                          options={DELAY_OPTIONS.map((opt) => ({
                            value: opt.value,
                            label: settings.lang === 'zh-CN' ? opt.labelZh : opt.labelEn,
                          }))}
                          ariaLabel={t.idleDelay}
                          dark={isDark}
                          size="sm"
                          variant="bordered"
                        />
                      </SettingsRow>

                      <SettingsRow label={t.fontColor} dark={isDark} divided>
                        <ColorSwatches
                          colors={FONT_COLOR_SWATCHES}
                          value={settings.screenSaver.fontColor}
                          onChange={(fontColor) => updateScreenSaverSettings({ fontColor })}
                          dark={isDark}
                        />
                      </SettingsRow>
                    </SettingsGroup>
                  </div>
                )}

                {tab === 'general' && (
                  <div className="space-y-5">
                    <SettingsGroup title={t.settingsTimeAndLinksSection} dark={isDark}>
                      <SettingsRow label={t.timeFormat} dark={isDark}>
                        <MacSelect<12 | 24>
                          value={settings.timeFormat}
                          onChange={(timeFormat) => updateSettings({ timeFormat })}
                          options={[
                            { value: 24, label: live24h },
                            { value: 12, label: live12h },
                          ]}
                          ariaLabel={t.timeFormat}
                          dark={isDark}
                          size="sm"
                          variant="bordered"
                        />
                      </SettingsRow>

                      <SettingsRow label={t.openLinks} dark={isDark} divided>
                        <MacSelect<'current' | 'newTab'>
                          value={settings.openCase}
                          onChange={(openCase) => updateSettings({ openCase })}
                          options={[
                            { value: 'current', label: t.currentTab },
                            { value: 'newTab', label: t.newTab },
                          ]}
                          ariaLabel={t.openLinks}
                          dark={isDark}
                          size="sm"
                          variant="bordered"
                        />
                      </SettingsRow>
                    </SettingsGroup>

                    <SettingsGroup title={t.settingsBackupSection} dark={isDark}>
                      <SettingsRow label={t.importBackup} dark={isDark}>
                        <label className={secondaryBtnClass}>
                          <span>{t.settingsSelectFile}</span>
                          <input
                            type="file"
                            accept="application/json"
                            onChange={handleImport}
                            className="hidden"
                          />
                        </label>
                      </SettingsRow>

                      <SettingsRow
                        label={t.exportIncludeApiKey}
                        description={t.exportIncludeApiKeyDesc}
                        dark={isDark}
                        divided
                      >
                        <LiquidSwitch
                          checked={exportIncludeApiKey}
                          onChange={setExportIncludeApiKey}
                          dark={isDark}
                          ariaLabel={t.exportIncludeApiKey}
                        />
                      </SettingsRow>

                      <SettingsRow label={t.exportBackup} dark={isDark} divided>
                        <button type="button" onClick={handleExport} className={primaryBtnClass}>
                          {t.settingsExportBtn}
                        </button>
                      </SettingsRow>
                    </SettingsGroup>

                    <SettingsGroup title={t.settingsDangerSection} dark={isDark}>
                      <SettingsRow
                        label={t.resetDesktopLayout}
                        description={t.resetDesktopLayoutDesc}
                        dark={isDark}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setPendingResetAction((cur) => (cur === 'layout' ? null : 'layout'))
                          }
                          className={secondaryBtnClass}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>{t.resetDesktopLayoutBtn}</span>
                        </button>
                      </SettingsRow>

                      {pendingResetAction === 'layout' && (
                        <div
                          className={`flex flex-wrap items-center justify-between gap-2.5 border-t px-4 py-3 text-[12px] ${
                            isDark
                              ? 'border-white/[0.08] bg-[#ff9f0a]/10 text-[#ffd60a]'
                              : 'border-black/[0.06] bg-[#ff9500]/8 text-[#9a5b00]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 font-medium">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>{t.resetDesktopLayoutConfirm}</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPendingResetAction(null)}
                              className={secondaryBtnClass}
                            >
                              {t.cancel}
                            </button>
                            <button
                              type="button"
                              onClick={handleConfirmResetLayout}
                              className={`inline-flex h-7 items-center gap-1 rounded-[8px] px-3 text-[12px] font-semibold text-white transition active:scale-[0.97] cursor-pointer ${
                                isDark
                                  ? 'bg-[#ff9f0a] text-black hover:bg-[#ffb340]'
                                  : 'bg-[#ff9500] hover:bg-[#e08600]'
                              }`}
                            >
                              {t.confirmAction}
                            </button>
                          </div>
                        </div>
                      )}

                      <SettingsRow
                        label={t.resetAllData}
                        description={t.resetAllDataDesc}
                        dark={isDark}
                        divided
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setPendingResetAction((cur) => (cur === 'all' ? null : 'all'))
                          }
                          className={`inline-flex h-7 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium transition active:scale-[0.97] cursor-pointer ${
                            isDark
                              ? 'bg-[#ff453a]/16 text-[#ff6961] hover:bg-[#ff453a]/26'
                              : 'bg-[#ff3b30]/10 text-[#d70015] hover:bg-[#ff3b30]/18'
                          }`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{t.resetAllDataBtn}</span>
                        </button>
                      </SettingsRow>

                      {pendingResetAction === 'all' && (
                        <div
                          className={`flex flex-wrap items-center justify-between gap-2.5 border-t px-4 py-3 text-[12px] ${
                            isDark
                              ? 'border-white/[0.08] bg-[#ff453a]/14 text-[#ff6961]'
                              : 'border-black/[0.06] bg-[#ff3b30]/8 text-[#c41411]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 font-medium">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>{t.resetAllDataConfirm}</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={resettingAll}
                              onClick={() => setPendingResetAction(null)}
                              className={secondaryBtnClass}
                            >
                              {t.cancel}
                            </button>
                            <button
                              type="button"
                              disabled={resettingAll}
                              onClick={() => void handleConfirmResetAll()}
                              className={`inline-flex h-7 items-center gap-1 rounded-[8px] px-3 text-[12px] font-semibold text-white transition active:scale-[0.97] cursor-pointer disabled:opacity-55 ${
                                isDark
                                  ? 'bg-[#ff453a] hover:bg-[#ff5e54]'
                                  : 'bg-[#ff3b30] hover:bg-[#e02d23]'
                              }`}
                            >
                              {resettingAll && <Loader2 className="h-3 w-3 animate-spin" />}
                              <span>{t.confirmAction}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </SettingsGroup>
                  </div>
                )}

                {tab === 'ai' && (
                  <form onSubmit={handleSaveAiConfig} className="space-y-5">
                    <SettingsGroup
                      title={t.aiPetSectionTitle}
                      dark={isDark}
                      trailing={
                        settings.aiPetEnabled !== false &&
                        (clampAiPetSize(settings.aiPetSize) !== AI_PET_DEFAULT_SIZE ||
                          normalizeAiPetColor(settings.aiPetColor) !==
                            AI_PET_DEFAULT_COLOR) ? (
                          <button
                            type="button"
                            onClick={() =>
                              updateSettings({
                                aiPetSize: AI_PET_DEFAULT_SIZE,
                                aiPetColor: AI_PET_DEFAULT_COLOR,
                              })
                            }
                            className={`text-[11.5px] font-medium transition cursor-pointer ${
                              isDark
                                ? 'text-[#0a84ff] hover:text-[#409cff]'
                                : 'text-[#007aff] hover:text-[#0062cc]'
                            }`}
                          >
                            {t.aiPetSizeReset}
                          </button>
                        ) : null
                      }
                    >
                      <SettingsRow
                        label={t.aiPetEnableLabel}
                        description={t.aiPetEnableDesc}
                        dark={isDark}
                      >
                        <LiquidSwitch
                          checked={settings.aiPetEnabled !== false}
                          onChange={(enabled) => updateSettings({ aiPetEnabled: enabled })}
                          ariaLabel={t.aiPetEnableLabel}
                          dark={isDark}
                        />
                      </SettingsRow>

                      {settings.aiPetEnabled !== false && (
                        <>
                          <SettingsRow
                            label={t.aiPetRoamLabel}
                            description={t.aiPetRoamDesc}
                            dark={isDark}
                            divided
                          >
                            <LiquidSwitch
                              checked={settings.aiPetRoamPaused !== true}
                              onChange={(roaming) =>
                                updateSettings({ aiPetRoamPaused: !roaming })
                              }
                              ariaLabel={t.aiPetRoamLabel}
                              dark={isDark}
                            />
                          </SettingsRow>

                          <SettingsRow
                            label={t.aiPetColorLabel}
                            description={t.aiPetColorDesc}
                            dark={isDark}
                            divided
                          >
                            <ColorSwatches
                              colors={AI_PET_PRESET_COLORS}
                              value={normalizeAiPetColor(settings.aiPetColor)}
                              onChange={(aiPetColor) =>
                                updateSettings({
                                  aiPetColor: normalizeAiPetColor(aiPetColor),
                                })
                              }
                              dark={isDark}
                            />
                          </SettingsRow>

                          <div
                            className={`space-y-2.5 border-t p-4 ${
                              isDark ? 'border-white/[0.07]' : 'border-black/[0.06]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <div
                                  className={`text-[13px] font-normal leading-snug ${
                                    isDark ? 'text-white/92' : 'text-[#1d1d1f]'
                                  }`}
                                >
                                  {t.aiPetSizeLabel}
                                </div>
                                <div
                                  className={`mt-0.5 text-[11px] leading-snug ${
                                    isDark ? 'text-white/46' : 'text-[#86868b]'
                                  }`}
                                >
                                  {t.aiPetSizeDesc}
                                </div>
                              </div>
                              <span
                                className={`shrink-0 text-[12.5px] font-semibold tabular-nums ${
                                  isDark ? 'text-white/75' : 'text-[#3a3a3c]'
                                }`}
                              >
                                {clampAiPetSize(settings.aiPetSize)} px
                              </span>
                            </div>
                            <LiquidSlider
                              min={AI_PET_MIN_SIZE}
                              max={AI_PET_MAX_SIZE}
                              step={2}
                              value={clampAiPetSize(settings.aiPetSize)}
                              onChange={(aiPetSize) =>
                                updateSettings({ aiPetSize: clampAiPetSize(aiPetSize) })
                              }
                              ariaLabel={t.aiPetSizeLabel}
                              className="w-full"
                              dark={isDark}
                            />
                          </div>
                        </>
                      )}
                    </SettingsGroup>

                    <p
                      className={`px-1.5 text-[12px] leading-relaxed ${
                        isDark ? 'text-white/55' : 'text-[#6e6e73]'
                      }`}
                    >
                      {t.aiSettingsDesc}
                    </p>

                    <SettingsGroup title={t.aiProviderPresets} dark={isDark}>
                      <div className="flex flex-wrap gap-1.5 p-4">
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
                              className={`rounded-full px-3.5 py-1 text-[12px] font-medium transition cursor-pointer ${
                                active
                                  ? isDark
                                    ? 'bg-[#0a84ff] text-white shadow-[0_1px_5px_rgba(10,132,255,0.35)]'
                                    : 'bg-[#007aff] text-white shadow-[0_1px_5px_rgba(0,122,255,0.28)]'
                                  : isDark
                                  ? 'bg-white/[0.08] text-white/78 hover:bg-white/[0.14]'
                                  : 'bg-black/[0.055] text-[#3a3a3c] hover:bg-black/[0.095]'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </SettingsGroup>

                    <SettingsGroup
                      title={t.settingsSectionAiConnection}
                      dark={isDark}
                      footer={t.aiApiKeySecurityNote}
                    >
                      <div className="space-y-3.5 p-4">
                        <div className="space-y-1.5">
                          <label
                            className={`block text-[12px] font-medium ${
                              isDark ? 'text-white/75' : 'text-[#3a3a3c]'
                            }`}
                          >
                            {t.aiBaseUrlLabel}
                          </label>
                          <input
                            type="url"
                            value={aiBaseUrlDraft}
                            onChange={(e) => setAiBaseUrlDraft(e.target.value)}
                            placeholder={t.aiBaseUrlPlaceholder}
                            className={`w-full px-3.5 py-1.5 text-[13px] ${macFieldClass(isDark)}`}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              className={`text-[12px] font-medium ${
                                isDark ? 'text-white/75' : 'text-[#3a3a3c]'
                              }`}
                            >
                              {t.aiApiKeyLabel}
                            </label>
                            {aiEndpointIsLocal && (
                              <span
                                className={`text-[11px] ${
                                  isDark ? 'text-white/45' : 'text-[#86868b]'
                                }`}
                              >
                                {t.aiApiKeyLocalOptional}
                              </span>
                            )}
                          </div>
                          <div className="relative">
                            <input
                              type={showAiKey ? 'text' : 'password'}
                              value={aiApiKeyDraft}
                              onChange={(e) => setAiApiKeyDraft(e.target.value)}
                              placeholder={t.aiApiKeyPlaceholder}
                              autoComplete="off"
                              className={`w-full py-1.5 pl-3.5 pr-9 text-[13px] ${macFieldClass(isDark)}`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowAiKey((v) => !v)}
                              aria-label={showAiKey ? t.aiHideKey : t.aiShowKey}
                              className={`absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full transition cursor-pointer ${
                                isDark
                                  ? 'text-white/50 hover:bg-white/[0.1] hover:text-white/90'
                                  : 'text-[#86868b] hover:bg-black/[0.06] hover:text-[#1d1d1f]'
                              }`}
                            >
                              {showAiKey ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label
                            className={`block text-[12px] font-medium ${
                              isDark ? 'text-white/75' : 'text-[#3a3a3c]'
                            }`}
                          >
                            {t.aiModelLabel}
                          </label>
                          <input
                            type="text"
                            value={aiModelDraft}
                            onChange={(e) => setAiModelDraft(e.target.value)}
                            placeholder={t.aiModelPlaceholder}
                            className={`w-full px-3.5 py-1.5 text-[13px] ${macFieldClass(isDark)}`}
                          />
                        </div>
                      </div>
                    </SettingsGroup>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        disabled={aiTesting}
                        onClick={() => void handleTestAiConfig()}
                        className={secondaryBtnClass}
                      >
                        {aiTesting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>{aiTesting ? t.aiTesting : t.aiTestConnection}</span>
                      </button>
                      <button type="submit" className={primaryBtnClass}>
                        {t.save}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </main>
          </div>
        </div>
      </div>
    </div>
  );
};
