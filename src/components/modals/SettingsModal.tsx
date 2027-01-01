import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  Cpu,
  Image as ImageIcon,
  Keyboard,
  Mail,
  Palette,
  Search,
  Settings,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useSyncStore } from '../../store/useSyncStore';
import { useToastStore } from '../../store/useToastStore';
import { useUpdateStore } from '../../store/useUpdateStore';
import { WALLPAPER_PRESETS } from '../../data/presets';
import { buildUnsplashWallpaperUrl } from '../../platform/unsplash';
import { buildBingThumbUrl, buildBingWallpaperUrl } from '../../platform/bing';
import { useStoredImage } from '../../hooks/useStoredImage';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useAccountDisplay } from '../../hooks/useAccountDisplay';
import { useSquircle } from '../../hooks/useSquircle';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useGenieWindowBinding } from '../../hooks/motion/useGenieWindowBinding';
import { useT } from '../../i18n';
import { MAC_ROUNDED_FONT, MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { getAccountAvatarInitialStyle } from '../../services/supabase/accountPreview';
import { AccountAvatar, AccountAvatarSkeleton } from '../ui/AccountAvatar';
import { GlassSurface } from '../ui/GlassSurface';
import { MAC_APP_WINDOW_SIZE_CLASS, MacTrafficLights } from '../ui/Modal';
import { AppearancePane } from './settings/AppearancePane';
import { WallpaperPane } from './settings/WallpaperPane';
import { GeneralPane } from './settings/GeneralPane';
import { ShortcutsPane } from './settings/ShortcutsPane';
import { AiSettingsPane } from './settings/AiSettingsPane';
import { MailSettingsPane } from './settings/MailSettingsPane';
import { AccountPane } from './settings/AccountPane';
import {
  SETTINGS_NAV_ICON_STYLES,
  SettingsIconBadge,
  type SettingsIconStyle,
  type SettingsStatusMsg,
} from './settings/settingsPrimitives';

export type SettingsTab =
  | 'account'
  | 'appearance'
  | 'background'
  | 'general'
  | 'shortcuts'
  | 'mail'
  | 'ai';

const SETTINGS_LAST_TAB_STORAGE_KEY = 'tabos_last_settings_tab';
const DEFAULT_SETTINGS_TAB: SettingsTab = 'account';
const SETTINGS_VALID_TABS = new Set<SettingsTab>([
  'account',
  'appearance',
  'background',
  'general',
  'shortcuts',
  'mail',
  'ai',
]);

function readLastSettingsTab(): SettingsTab {
  try {
    const raw = window.localStorage.getItem(SETTINGS_LAST_TAB_STORAGE_KEY);
    if (raw && SETTINGS_VALID_TABS.has(raw as SettingsTab)) {
      return raw as SettingsTab;
    }
  } catch {
    return DEFAULT_SETTINGS_TAB;
  }
  return DEFAULT_SETTINGS_TAB;
}

function writeLastSettingsTab(nextTab: SettingsTab): void {
  try {
    window.localStorage.setItem(SETTINGS_LAST_TAB_STORAGE_KEY, nextTab);
  } catch {
    // 忽略无痕模式或存储配额异常
  }
}

interface SettingsModalProps {
  open: boolean;
  minimized?: boolean;
  onMinimizeWindow?: (
    dialogEl: HTMLDivElement | null,
    onBeforeMinimize?: () => void
  ) => void;
  dialogElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  backdropElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  hiddenForGenie?: boolean;
  skipEnterAnimation?: boolean;
  initialTab?: SettingsTab;
  pendingTab?: SettingsTab | null;
  onConsumePendingTab?: () => void;
  onReplayOnboarding?: () => void;
  onClose: () => void;
}

interface NavItemDef {
  id: SettingsTab;
  group: number;
  label: string;
  icon: React.ReactNode;
  iconStyle: SettingsIconStyle;
}

interface SearchEntry {
  id: string;
  tab: SettingsTab;
  title: string;
  keywords: string;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  minimized = false,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  initialTab,
  pendingTab = null,
  onConsumePendingTab,
  onReplayOnboarding,
  onClose,
}) => {
  const t = useT();
  const isDark = useSystemDark();
  const settings = useAppStore((s) => s.settings);
  const syncUser = useSyncStore((s) => s.user);
  const syncStatus = useSyncStore((s) => s.syncStatus);
  const hasUnreadUpdate = useUpdateStore((s) => s.hasUnreadUpdate);
  const accountDisplay = useAccountDisplay();
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [tab, setTab] = useState<SettingsTab>(() => initialTab ?? readLastSettingsTab());
  const [navHistory, setNavHistory] = useState<SettingsTab[]>(() => [
    initialTab ?? readLastSettingsTab(),
  ]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [contentScrolled, setContentScrolled] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const savedScrollTopRef = useRef<number | null>(null);
  const wasMinimizedRef = useRef(false);
  const prevOpenRef = useRef(false);
  const sidebarBorderRef = useRef<HTMLDivElement | null>(null);
  const initialTabRef = useRef(initialTab);
  initialTabRef.current = initialTab;

  useSquircle(sidebarBorderRef, {
    radius: 18,
    enabled: open,
    border: {
      width: 1,
      color: isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(0, 0, 0, 0.055)',
    },
  });

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    skipEnterAnimation,
    offsetDamp: 0.24,
    initialScale: 0.91,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 190,
    animateOpacity: false,
    animateBackdropOpacity: false,
  });

  const {
    isDormantMinimized,
    hiddenForGenieRef,
    minimizedRef,
    skipEnterAnimationRef,
    handleMinimizeClick,
    genieBackdropClassName,
    genieDialogClassName,
  } = useGenieWindowBinding({
    open,
    minimized,
    hiddenForGenie,
    skipEnterAnimation,
    dialogRef,
    backdropRef,
    dialogElementRef,
    backdropElementRef,
    onMinimizeWindow,
    onBeforeMinimize: () => {
      if (contentScrollRef.current) {
        savedScrollTopRef.current = contentScrollRef.current.scrollTop;
      }
    },
    onClose,
  });

  const handleStatusMsg = useCallback((msg: SettingsStatusMsg | null) => {
    if (!msg || !msg.text) return;
    useToastStore.getState().showToast({
      message: msg.text,
      variant: msg.type === 'ok' ? 'success' : 'error',
    });
  }, []);

  const navigateToTab = useCallback(
    (nextTab: SettingsTab) => {
      setContentScrolled(false);
      if (contentScrollRef.current) {
        contentScrollRef.current.scrollTop = 0;
      }
      if (nextTab === tab) return;
      setTab(nextTab);
      writeLastSettingsTab(nextTab);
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
    const targetTab = navHistory[nextIdx];
    setHistoryIndex(nextIdx);
    setTab(targetTab);
    writeLastSettingsTab(targetTab);
    setContentScrolled(false);
    if (contentScrollRef.current) contentScrollRef.current.scrollTop = 0;
  }, [historyIndex, navHistory]);

  const handleHistoryForward = useCallback(() => {
    if (historyIndex >= navHistory.length - 1) return;
    const nextIdx = historyIndex + 1;
    const targetTab = navHistory[nextIdx];
    setHistoryIndex(nextIdx);
    setTab(targetTab);
    writeLastSettingsTab(targetTab);
    setContentScrolled(false);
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
    if (!open) {
      wasMinimizedRef.current = Boolean(minimizedRef.current);
      prevOpenRef.current = false;
      return;
    }
    registerModal();
    if (!prevOpenRef.current) {
      prevOpenRef.current = true;
      const isRestoring =
        wasMinimizedRef.current || Boolean(skipEnterAnimationRef.current);
      if (!isRestoring) {
        savedScrollTopRef.current = null;
        const targetTab = initialTabRef.current ?? readLastSettingsTab();
        setTab(targetTab);
        setNavHistory([targetTab]);
        writeLastSettingsTab(targetTab);
        setHistoryIndex(0);
        setSearchQuery('');
        setContentScrolled(false);
        setFullscreen(false);
      }
    }
    return () => {
      unregisterModal();
    };
  }, [open, registerModal, unregisterModal, minimizedRef, skipEnterAnimationRef]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !hiddenForGenieRef.current) {
        requestClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, requestClose, hiddenForGenieRef]);

  useLayoutEffect(() => {
    if (!open || !pendingTab) return;
    savedScrollTopRef.current = null;
    navigateToTab(pendingTab);
    onConsumePendingTab?.();
  }, [open, pendingTab, navigateToTab, onConsumePendingTab]);

  useLayoutEffect(() => {
    if (!open || !contentScrollRef.current || savedScrollTopRef.current === null) return;
    contentScrollRef.current.scrollTop = savedScrollTopRef.current;
    savedScrollTopRef.current = null;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [open]);

  const accountNavMeta: NavItemDef = useMemo(
    () => ({
      id: 'account',
      group: -1,
      label: t.settingsNavAccount,
      icon: <Cloud className="h-[13px] w-[13px] text-white" strokeWidth={2.2} />,
      iconStyle: SETTINGS_NAV_ICON_STYLES.account,
    }),
    [t]
  );

  const navItems: NavItemDef[] = useMemo(
    () => [
      {
        id: 'appearance',
        group: 0,
        label: t.settingsNavAppearance,
        icon: <Palette className="h-[13px] w-[13px] text-white" strokeWidth={2.1} />,
        iconStyle: SETTINGS_NAV_ICON_STYLES.appearance,
      },
      {
        id: 'background',
        group: 0,
        label: t.settingsNavWallpaper,
        icon: <ImageIcon className="h-[13px] w-[13px] text-white" strokeWidth={2.1} />,
        iconStyle: SETTINGS_NAV_ICON_STYLES.background,
      },
      {
        id: 'general',
        group: 1,
        label: t.settingsNavGeneral,
        icon: <Settings className="h-[13px] w-[13px] text-white" strokeWidth={2.1} />,
        iconStyle: SETTINGS_NAV_ICON_STYLES.general,
      },
      {
        id: 'shortcuts',
        group: 1,
        label: t.settingsNavShortcuts,
        icon: <Keyboard className="h-[13px] w-[13px] text-white" strokeWidth={2.1} />,
        iconStyle: SETTINGS_NAV_ICON_STYLES.shortcuts,
      },
      {
        id: 'mail',
        group: 1,
        label: t.settingsNavMail,
        icon: <Mail className="h-[13px] w-[13px] text-white" strokeWidth={2.1} />,
        iconStyle: SETTINGS_NAV_ICON_STYLES.mail,
      },
      {
        id: 'ai',
        group: 1,
        label: t.settingsNavAi,
        icon: <Cpu className="h-[13px] w-[13px] text-white" strokeWidth={2.1} />,
        iconStyle: SETTINGS_NAV_ICON_STYLES.ai,
      },
    ],
    [t]
  );

  const searchIndex: SearchEntry[] = useMemo(
    () => [
      {
        id: 'account-sync',
        tab: 'account',
        title: t.settingsNavAccount,
        keywords: `${t.settingsNavAccount} account login signup google supabase sync 账号 登录 注册 同步`,
      },
      {
        id: 'theme-mode',
        tab: 'appearance',
        title: t.themeModeLabel,
        keywords: `${t.settingsNavAppearance} ${t.themeModeLabel} ${t.themeModeAuto} ${t.themeModeLight} ${t.themeModeDark} theme auto light dark`,
      },
      {
        id: 'icon-style',
        tab: 'appearance',
        title: t.iconStyleLabel,
        keywords: `${t.settingsNavAppearance} ${t.iconStyleLabel} ${t.iconStyleDefault} ${t.iconStyleDark} icon style theme`,
      },
      {
        id: 'icon-labels',
        tab: 'appearance',
        title: t.iconLabelsLabel,
        keywords: `${t.settingsNavAppearance} ${t.iconLabelsLabel} ${t.iconLabelsShow} ${t.iconLabelsHide} icon label text show hide 图标 文字 有字 无字`,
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
        id: 'time-format',
        tab: 'general',
        title: t.timeFormat,
        keywords: `${t.settingsNavGeneral} ${t.timeFormat} ${t.openLinks} 12 24 tab`,
      },
      {
        id: 'holiday-effects',
        tab: 'general',
        title: '节日彩蛋',
        keywords: `${t.settingsNavGeneral} 节日 彩蛋 烟花 飘雪 龙舟 灯笼 孔明灯 中秋 万圣 圣诞 情人节 元旦 调试 holiday easter effect`,
      },
      {
        id: 'app-update',
        tab: 'general',
        title: '关于与更新',
        keywords: `${t.settingsNavGeneral} 关于 更新 版本 检查更新 新版本 下载 升级 update version release about`,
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
        id: 'onboarding-guide',
        tab: 'general',
        title: t.onboardingReplayLabel,
        keywords: `${t.settingsNavGeneral} ${t.onboardingReplayLabel} ${t.onboardingReplayDesc} onboarding welcome guide setup tour 引导 欢迎 向导 新手`,
      },
      {
        id: 'shortcuts-config',
        tab: 'shortcuts',
        title: t.settingsNavShortcuts,
        keywords: `${t.settingsNavShortcuts} ${t.shortcutsPageTitle} ${t.shortcutsResetAllBtn} shortcut hotkey keybind keyboard 快捷键 按键 自定义 恢复默认 键盘 组合键`,
      },
      {
        id: 'mail-config',
        tab: 'mail',
        title: t.mailSettingsTitle,
        keywords: `${t.settingsNavMail} ${t.mailSettingsTitle} gmail outlook oauth mail email 邮箱 邮件 client id redirect uri`,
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
        keywords: `${t.settingsNavAi} ${t.aiPetSectionTitle} ${t.aiPetEnableLabel} ${t.aiPetNameLabel} ${t.aiPetUserCallNameLabel} ${t.aiPetRoamLabel} ${t.aiPetSizeLabel} ${t.aiPetColorLabel} pet companion name nickname roam hide size color 桌宠 开关 隐藏 漫游 大小 尺寸 颜色 称呼 昵称 名字`,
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

  if (!open && !minimized) return null;

  const live24h = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  const raw12 = now.getHours() % 12 || 12;
  const live12h = `${String(raw12).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')} ${now.getHours() >= 12 ? 'PM' : 'AM'}`;

  const activeNav =
    tab === 'account'
      ? accountNavMeta
      : navItems.find((n) => n.id === tab) ?? navItems[0];
  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < navHistory.length - 1;
  const accountSelected = tab === 'account';
  const hasOwnHero =
    tab === 'ai' || tab === 'shortcuts' || (tab === 'account' && Boolean(syncUser));
  const showHeaderTitle = hasOwnHero || contentScrolled;

  return (
    <div
      ref={backdropRef}
      aria-hidden={isDormantMinimized || undefined}
      inert={isDormantMinimized ? true : undefined}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#000000]/26 backdrop-blur-[8px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''} ${genieBackdropClassName}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`flex flex-col will-change-transform ${genieDialogClassName} ${
          fullscreen
            ? 'h-screen w-screen max-w-none max-h-none'
            : MAC_APP_WINDOW_SIZE_CLASS
        }`}
      >
        <GlassSurface
          theme={isDark ? 'dark' : 'light'}
          radius={fullscreen ? 0 : 26}
          squircle={!fullscreen}
          blurPx={28}
          saturate={180}
          surfaceBackground={
            isDark ? 'rgba(28, 28, 32, 0.92)' : 'rgba(246, 246, 248, 0.95)'
          }
          shadow={
            fullscreen
              ? undefined
              : isDark
              ? '0 28px 64px rgba(0, 0, 0, 0.48)'
              : '0 28px 64px rgba(15, 23, 42, 0.24), 0 4px 16px rgba(15, 23, 42, 0.08)'
          }
          borderColor={
            fullscreen
              ? undefined
              : isDark
              ? 'rgba(255, 255, 255, 0.14)'
              : 'rgba(0, 0, 0, 0.08)'
          }
          innerHighlight={
            fullscreen
              ? undefined
              : isDark
              ? 'inset 0 1px 0 rgba(255, 255, 255, 0.12)'
              : 'inset 0 1px 0 rgba(255, 255, 255, 0.9)'
          }
          clipContent
          contentClassName="flex h-full min-h-0 min-w-0 w-full flex-1 overflow-hidden"
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`flex min-h-0 min-w-0 flex-1 ${
            isDark ? 'text-white/92' : 'text-[#1c1c1e]'
          }`}
        >
          <div className="relative z-10 flex min-h-0 min-w-0 w-full flex-1 overflow-hidden">
            <div className="flex w-[240px] shrink-0 flex-col p-2.5 pr-0 select-none">
              <aside className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[18px]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[18px]"
                  style={{
                    boxShadow: isDark
                      ? '0 6px 20px rgba(0, 0, 0, 0.34)'
                      : '0 4px 18px rgba(15, 23, 42, 0.065), 0 1px 3px rgba(15, 23, 42, 0.04)',
                  }}
                />
                <div
                  aria-hidden="true"
                  data-theme={isDark ? 'dark' : 'light'}
                  className="mac-modal-glass pointer-events-none absolute inset-0 rounded-[18px]"
                  style={{
                    background: isDark
                      ? 'rgba(42, 42, 46, 0.68)'
                      : 'rgba(255, 255, 255, 0.72)',
                    backdropFilter: 'blur(24px) saturate(180%)',
                    WebkitBackdropFilter: 'blur(24px) saturate(180%)',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-20 rounded-[18px]"
                  style={{
                    boxShadow: isDark
                      ? 'inset 0 1px 0 rgba(255, 255, 255, 0.14)'
                      : 'inset 0 1px 0 rgba(255, 255, 255, 0.92)',
                  }}
                />
                <div
                  ref={sidebarBorderRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-20"
                />

                <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
                  <div className="flex h-[42px] shrink-0 items-center px-3.5">
                    <MacTrafficLights
                      variant={isDark ? 'dark' : 'light'}
                      onClose={requestClose}
                      onMinimize={handleMinimizeClick}
                      onToggleFullscreen={() => setFullscreen((v) => !v)}
                      fullscreen={fullscreen}
                    />
                  </div>

                  <div className="px-2.5 pb-2.5">
                    <div className="relative">
                      <Search
                        className={`pointer-events-none absolute left-3 top-1/2 h-[13px] w-[13px] -translate-y-1/2 ${
                          isDark ? 'text-white/44' : 'text-[#8e8e93]'
                        }`}
                      />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={t.settingsSearchPlaceholder}
                        aria-label={t.settingsSearchPlaceholder}
                        className={`h-[30px] w-full rounded-full pl-8 pr-7 text-[12.5px] outline-none transition ${
                          isDark
                            ? 'bg-white/[0.09] text-white/92 placeholder:text-white/42 ring-1 ring-inset ring-white/[0.07] focus:bg-white/[0.13] focus:ring-[2px] focus:ring-[#0a84ff]/75'
                            : 'bg-black/[0.05] text-[#1c1c1e] placeholder:text-[#8e8e93] ring-1 ring-inset ring-black/[0.03] focus:bg-white focus:ring-[2px] focus:ring-[#007aff]/55'
                        }`}
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          aria-label={t.translateClear}
                          className={`absolute right-2 top-1/2 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full cursor-pointer ${
                            isDark
                              ? 'bg-white/22 text-white/90 hover:bg-white/32'
                              : 'bg-black/18 text-white hover:bg-black/28'
                          }`}
                        >
                          <X className="h-2.5 w-2.5" strokeWidth={2.6} />
                        </button>
                      )}
                    </div>
                  </div>

                  {!trimmedQuery && (
                    <div className="px-2.5 pb-2.5">
                      <button
                        type="button"
                        onClick={() => navigateToTab('account')}
                        className={`flex w-full items-center gap-2.5 rounded-[12px] px-2 py-2 text-left transition-colors duration-100 cursor-pointer ${
                          accountSelected
                            ? isDark
                              ? 'bg-[#0a84ff] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                              : 'bg-[#007aff] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                            : isDark
                            ? 'hover:bg-white/[0.07]'
                            : 'hover:bg-black/[0.045]'
                        }`}
                      >
                        <span
                          className={`relative flex h-[38px] w-[38px] shrink-0 items-center justify-center overflow-hidden rounded-full text-[14px] font-semibold ${
                            accountSelected
                              ? 'ring-1 ring-white/35'
                              : accountDisplay.mode === 'account'
                              ? isDark
                                ? 'ring-1 ring-white/15'
                                : 'ring-1 ring-black/10'
                              : ''
                          }`}
                        >
                          {accountDisplay.mode === 'account' ? (
                            <AccountAvatar
                              src={accountDisplay.avatarUrl}
                              alt={accountDisplay.displayName || t.settingsNavAccount}
                              isDark={isDark}
                              fallback={
                                <span
                                  style={
                                    accountSelected
                                      ? { fontFamily: MAC_ROUNDED_FONT }
                                      : {
                                          ...getAccountAvatarInitialStyle(
                                            accountDisplay.userId || accountDisplay.initial,
                                            isDark
                                          ),
                                          fontFamily: MAC_ROUNDED_FONT,
                                        }
                                  }
                                  className={`flex h-full w-full items-center justify-center text-[15px] font-medium ${
                                    accountSelected ? 'bg-white/22 text-white' : ''
                                  }`}
                                >
                                  {accountDisplay.initial}
                                </span>
                              }
                            />
                          ) : accountDisplay.mode === 'pending' ? (
                            <AccountAvatarSkeleton isDark={isDark || accountSelected} />
                          ) : (
                            <span
                              className={`flex h-full w-full items-center justify-center ${
                                accountSelected
                                  ? 'bg-white/22 text-white'
                                  : isDark
                                  ? 'bg-white/[0.15] text-white/82'
                                  : 'bg-[#d1d1d6] text-white'
                              }`}
                            >
                              <User className="h-[19px] w-[19px]" strokeWidth={2.1} />
                            </span>
                          )}
                        </span>
                        <div className="min-w-0 flex-1 leading-tight">
                          <div className="truncate text-[13px] font-semibold">
                            {accountDisplay.mode === 'account'
                              ? accountDisplay.displayName || t.settingsNavAccount
                              : t.settingsNavAccount}
                          </div>
                          <div
                            className={`mt-0.5 truncate text-[11px] ${
                              accountSelected
                                ? 'text-white/82'
                                : syncStatus === 'conflict' || syncStatus === 'error'
                                ? isDark
                                  ? 'text-[#ffd60a]'
                                  : 'text-[#b25000]'
                                : isDark
                                ? 'text-white/48'
                                : 'text-[#6c6c70]'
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
                              : accountDisplay.mode === 'account' ||
                                accountDisplay.mode === 'pending'
                              ? t.accountInitializing
                              : t.settingsProfileSubtitle}
                          </div>
                        </div>
                      </button>
                    </div>
                  )}

                  <nav className="flex-1 overflow-y-auto px-2.5 pb-3 [scrollbar-width:none]">
                    {trimmedQuery ? (
                      searchResults.length === 0 ? (
                        <div
                          className={`px-3 py-8 text-center text-[12px] ${
                            isDark ? 'text-white/42' : 'text-[#8e8e93]'
                          }`}
                        >
                          {t.settingsSearchEmpty}
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          {searchResults.map((entry) => {
                            const targetNav =
                              entry.tab === 'account'
                                ? accountNavMeta
                                : navItems.find((n) => n.id === entry.tab) ?? navItems[0];
                            return (
                              <button
                                key={entry.id}
                                type="button"
                                onClick={() => {
                                  navigateToTab(entry.tab);
                                  setSearchQuery('');
                                }}
                                className={`flex w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left transition-colors cursor-pointer ${
                                  isDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.05]'
                                }`}
                              >
                                <SettingsIconBadge
                                  icon={targetNav.icon}
                                  iconStyle={targetNav.iconStyle}
                                  size="sm"
                                />
                                <div className="min-w-0 leading-tight">
                                  <div className="truncate text-[12.5px] font-medium">
                                    {entry.title}
                                  </div>
                                  <div
                                    className={`truncate text-[11px] ${
                                      isDark ? 'text-white/46' : 'text-[#6c6c70]'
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
                        const showGroupGap = Boolean(prev && prev.group !== item.group);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => navigateToTab(item.id)}
                            className={`${
                              showGroupGap ? 'mt-3.5' : 'mt-0.5 first:mt-0'
                            } flex h-[32px] w-full items-center gap-2.5 rounded-[10px] px-2 text-left text-[13px] transition-colors duration-100 cursor-pointer ${
                              active
                                ? isDark
                                  ? 'bg-[#0a84ff] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                                  : 'bg-[#007aff] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                                : isDark
                                ? 'text-white/88 hover:bg-white/[0.07]'
                                : 'text-[#1c1c1e] hover:bg-black/[0.045]'
                            }`}
                          >
                            <SettingsIconBadge
                              icon={item.icon}
                              iconStyle={item.iconStyle}
                              size="sm"
                            />
                            <span className="min-w-0 flex-1 truncate">{item.label}</span>
                            {item.id === 'general' && hasUnreadUpdate && (
                              <span
                                aria-label="发现新版本"
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  active ? 'bg-white' : isDark ? 'bg-[#ff453a]' : 'bg-[#ff3b30]'
                                }`}
                              />
                            )}
                          </button>
                        );
                      })
                    )}
                  </nav>

                  {import.meta.env.DEV && onReplayOnboarding && (
                    <div
                      className={`shrink-0 border-t px-2.5 py-2.5 ${
                        isDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={onReplayOnboarding}
                        className={`flex h-[32px] w-full items-center gap-2.5 rounded-[10px] px-2 text-left text-[13px] transition-colors duration-100 cursor-pointer ${
                          isDark
                            ? 'text-white/84 hover:bg-white/[0.08] hover:text-white'
                            : 'text-[#1c1c1e] hover:bg-black/[0.05]'
                        }`}
                      >
                        <SettingsIconBadge
                          icon={<Sparkles className="h-[13px] w-[13px] text-white" strokeWidth={2.1} />}
                          iconStyle={SETTINGS_NAV_ICON_STYLES.appearance}
                          size="sm"
                        />
                        <span className="min-w-0 flex-1 truncate">{t.onboardingReplayLabel}</span>
                        <span
                          className={`shrink-0 rounded-[5px] px-1.5 py-[1px] text-[9.5px] font-semibold tracking-[0.02em] ${
                            isDark
                              ? 'bg-[#0a84ff]/20 text-[#64d2ff]'
                              : 'bg-[#007aff]/12 text-[#007aff]'
                          }`}
                        >
                          DEV
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </aside>
            </div>

            <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              <header
                className={`relative z-20 flex h-[54px] shrink-0 items-center gap-3 px-6 transition-all duration-150 ${
                  contentScrolled
                    ? isDark
                      ? 'bg-[#1c1c1e]/84 shadow-[0_1px_0_rgba(255,255,255,0.08)]'
                      : 'bg-[#f2f2f7]/88 shadow-[0_1px_0_rgba(0,0,0,0.06)]'
                    : ''
                }`}
              >
                <div
                  className={`inline-flex h-[32px] shrink-0 items-center rounded-full p-0.5 ${
                    isDark
                      ? 'bg-white/[0.09] ring-1 ring-inset ring-white/[0.12] shadow-[0_2px_8px_rgba(0,0,0,0.28)]'
                      : 'bg-white ring-1 ring-inset ring-black/[0.06] shadow-[0_2px_8px_rgba(15,23,42,0.07)]'
                  }`}
                >
                  <button
                    type="button"
                    disabled={!canGoBack}
                    onClick={handleHistoryBack}
                    aria-label={t.settingsBack}
                    title={t.settingsBack}
                    className={`flex h-[28px] w-[28px] items-center justify-center rounded-full transition-colors ${
                      canGoBack
                        ? isDark
                          ? 'text-white/88 hover:bg-white/[0.1] cursor-pointer'
                          : 'text-[#1c1c1e]/86 hover:bg-black/[0.05] cursor-pointer'
                        : isDark
                        ? 'text-white/24 cursor-default'
                        : 'text-black/22 cursor-default'
                    }`}
                  >
                    <ChevronLeft className="h-[15px] w-[15px]" strokeWidth={2.2} />
                  </button>
                  <span
                    aria-hidden="true"
                    className={`h-[14px] w-px ${isDark ? 'bg-white/[0.1]' : 'bg-black/[0.08]'}`}
                  />
                  <button
                    type="button"
                    disabled={!canGoForward}
                    onClick={handleHistoryForward}
                    aria-label={t.settingsForward}
                    title={t.settingsForward}
                    className={`flex h-[28px] w-[28px] items-center justify-center rounded-full transition-colors ${
                      canGoForward
                        ? isDark
                          ? 'text-white/88 hover:bg-white/[0.1] cursor-pointer'
                          : 'text-[#1c1c1e]/86 hover:bg-black/[0.05] cursor-pointer'
                        : isDark
                        ? 'text-white/24 cursor-default'
                        : 'text-black/22 cursor-default'
                    }`}
                  >
                    <ChevronRight className="h-[15px] w-[15px]" strokeWidth={2.2} />
                  </button>
                </div>

                <h2
                  className={`min-w-0 truncate text-[15px] font-semibold tracking-[-0.014em] transition-opacity duration-150 ${
                    showHeaderTitle ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                >
                  {activeNav.label}
                </h2>
              </header>

              <div
                ref={contentScrollRef}
                onScroll={(e) => setContentScrolled(e.currentTarget.scrollTop > 12)}
                className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden px-6 pb-7 pt-1 [scrollbar-width:thin]"
              >
                <div className="mx-auto w-full max-w-[560px] min-w-0">
                  {tab === 'account' && (
                    <AccountPane isDark={isDark} onStatusMsg={handleStatusMsg} />
                  )}
                  {tab === 'appearance' && <AppearancePane isDark={isDark} />}
                  {tab === 'background' && (
                    <WallpaperPane
                      isDark={isDark}
                      customBgSrc={customBgSrc}
                      activeBgPreviewUrl={activeBgPreviewUrl}
                      onStatusMsg={handleStatusMsg}
                    />
                  )}
                  {tab === 'general' && (
                    <GeneralPane
                      isDark={isDark}
                      live24h={live24h}
                      live12h={live12h}
                      onStatusMsg={handleStatusMsg}
                      onReplayOnboarding={onReplayOnboarding}
                      onClose={onClose}
                    />
                  )}
                  {tab === 'shortcuts' && (
                    <ShortcutsPane isDark={isDark} onStatusMsg={handleStatusMsg} />
                  )}
                  {tab === 'mail' && (
                    <MailSettingsPane isDark={isDark} onStatusMsg={handleStatusMsg} />
                  )}
                  {tab === 'ai' && (
                    <AiSettingsPane isDark={isDark} onStatusMsg={handleStatusMsg} />
                  )}
                </div>
              </div>
            </main>
          </div>
        </GlassSurface>
      </div>
    </div>
  );
};
