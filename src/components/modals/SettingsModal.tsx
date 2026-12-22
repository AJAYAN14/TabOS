import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  Image as ImageIcon,
  LayoutGrid,
  Monitor,
  Palette,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useSyncStore } from '../../store/useSyncStore';
import { WALLPAPER_PRESETS } from '../../data/presets';
import { buildUnsplashWallpaperUrl } from '../../platform/unsplash';
import { buildBingThumbUrl, buildBingWallpaperUrl } from '../../platform/bing';
import { useStoredImage } from '../../hooks/useStoredImage';
import { useSystemDark } from '../../hooks/useSystemDark';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useT } from '../../i18n';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { MacTrafficLights } from '../ui/Modal';
import { AppearancePane } from './settings/AppearancePane';
import { WallpaperPane } from './settings/WallpaperPane';
import { ScreenSaverPane } from './settings/ScreenSaverPane';
import { GeneralPane } from './settings/GeneralPane';
import { AiSettingsPane } from './settings/AiSettingsPane';
import { AccountPane } from './settings/AccountPane';
import type { SettingsStatusMsg } from './settings/settingsPrimitives';

export type SettingsTab = 'account' | 'appearance' | 'background' | 'screensaver' | 'general' | 'ai';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
}

const getSettingsModalRadius = () => Math.max(22, Math.round(getViewportVminPx(2.8)));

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
  const syncUser = useSyncStore((s) => s.user);
  const syncStatus = useSyncStore((s) => s.syncStatus);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [navHistory, setNavHistory] = useState<SettingsTab[]>([initialTab]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [contentScrolled, setContentScrolled] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [statusMsg, setStatusMsg] = useState<SettingsStatusMsg | null>(null);
  const [sidebarAvatarFailed, setSidebarAvatarFailed] = useState(false);

  const contentScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSidebarAvatarFailed(false);
  }, [syncUser?.avatarUrl]);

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

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setNavHistory([initialTab]);
    setHistoryIndex(0);
    setSearchQuery('');
    setContentScrolled(false);
    setFullscreen(false);
    setStatusMsg(null);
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
        id: 'account',
        group: 1,
        label: t.settingsNavAccount,
        icon: <Cloud className="h-[13px] w-[13px] text-white" strokeWidth={2.2} />,
        badgeClass: 'bg-gradient-to-b from-[#64d2ff] to-[#007aff]',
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
        id: 'account-sync',
        tab: 'account',
        title: t.settingsNavAccount,
        keywords: `${t.settingsNavAccount} account login signup google supabase sync 账号 登录 注册 同步`,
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

  const live24h = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  const raw12 = now.getHours() % 12 || 12;
  const live12h = `${String(raw12).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')} ${now.getHours() >= 12 ? 'PM' : 'AM'}`;
  const liveDigitalPreview = settings.timeFormat === 12 ? live12h : live24h;

  const activeNav = navItems.find((n) => n.id === tab) ?? navItems[0];
  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < navHistory.length - 1;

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
                    <button
                      type="button"
                      onClick={() => navigateToTab('account')}
                      className={`flex w-full items-center gap-2.5 rounded-[12px] px-2 py-2 text-left transition cursor-pointer ${
                        tab === 'account'
                          ? isDark
                            ? 'bg-white/[0.1] ring-1 ring-inset ring-white/[0.12]'
                            : 'bg-black/[0.06] ring-1 ring-inset ring-black/[0.06]'
                          : isDark
                          ? 'bg-white/[0.045] hover:bg-white/[0.08]'
                          : 'bg-black/[0.03] hover:bg-black/[0.055]'
                      }`}
                    >
                      {syncUser?.avatarUrl && !sidebarAvatarFailed ? (
                        <img
                          src={syncUser.avatarUrl}
                          alt={syncUser.displayName}
                          referrerPolicy="no-referrer"
                          onError={() => setSidebarAvatarFailed(true)}
                          className="h-[34px] w-[34px] shrink-0 rounded-full object-cover ring-1 ring-black/10"
                        />
                      ) : (
                        <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#5ac8fa] via-[#007aff] to-[#5856d6] text-white shadow-[0_2px_8px_rgba(0,122,255,0.32),inset_0_0.5px_0_rgba(255,255,255,0.4)]">
                          <LayoutGrid className="h-4 w-4" strokeWidth={2.2} />
                        </span>
                      )}
                      <div className="min-w-0 leading-tight">
                        <div className="truncate text-[13px] font-semibold">
                          {syncUser ? syncUser.displayName : t.settingsProfileTitle}
                        </div>
                        <div
                          className={`mt-0.5 truncate text-[11px] ${
                            syncStatus === 'conflict' || syncStatus === 'error'
                              ? isDark
                                ? 'text-[#ffd60a]'
                                : 'text-[#c97200]'
                              : isDark
                              ? 'text-white/46'
                              : 'text-[#86868b]'
                          }`}
                        >
                          {syncUser
                            ? syncStatus === 'conflict'
                              ? t.accountSyncStatusConflict
                              : syncStatus === 'syncing'
                              ? t.accountSyncStatusSyncing
                              : syncStatus === 'offline'
                              ? t.accountSyncStatusOffline
                              : t.accountProfileSignedInSub
                            : t.settingsProfileSubtitle}
                        </div>
                      </div>
                    </button>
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
                {tab === 'account' && (
                  <AccountPane isDark={isDark} onStatusMsg={setStatusMsg} />
                )}
                {tab === 'appearance' && <AppearancePane isDark={isDark} />}
                {tab === 'background' && (
                  <WallpaperPane
                    isDark={isDark}
                    customBgSrc={customBgSrc}
                    activeBgPreviewUrl={activeBgPreviewUrl}
                    onStatusMsg={setStatusMsg}
                  />
                )}
                {tab === 'screensaver' && (
                  <ScreenSaverPane
                    isDark={isDark}
                    now={now}
                    liveDigitalPreview={liveDigitalPreview}
                    activeBgPreviewUrl={activeBgPreviewUrl}
                  />
                )}
                {tab === 'general' && (
                  <GeneralPane
                    isDark={isDark}
                    live24h={live24h}
                    live12h={live12h}
                    onStatusMsg={setStatusMsg}
                    onClose={onClose}
                  />
                )}
                {tab === 'ai' && (
                  <AiSettingsPane isDark={isDark} onStatusMsg={setStatusMsg} />
                )}
              </div>
            </main>
          </div>
        </div>
      </div>
    </div>
  );
};
