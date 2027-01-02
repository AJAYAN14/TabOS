import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import {
  ArrowUpRight,
  Bookmark,
  Calculator,
  Calendar,
  CheckSquare,
  Clock,
  CloudSun,
  Flame,
  Folder,
  History,
  LayoutGrid,
  Mail,
  MessageSquare,
  Plus,
  Search,
  StickyNote,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  APPLE_SQUIRCLE_SMOOTHING,
  applyLiveSquircle,
  removeLiveSquircle,
} from '../../hooks/useSquircle';
import { useT } from '../../i18n';
import { ContextMenu, type ContextMenuEntry } from '../ui/ContextMenu';
import {
  buildSearchUrl,
  flattenBookmarkTree,
  formatDisplayDomain,
  getBrowserBookmarkTree,
  getSafeFaviconUrl,
  hasOptionalPermissions,
  isExtensionEnv,
  openLink,
  performSearch,
  queryBrowserHistory,
} from '../../platform/browser';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { loadAiSessions, type AiChatSession } from '../../platform/aiSessions';
import { getAllMailAccountStatuses, queryMailMessages } from '../../platform/mail/service';
import {
  getDefaultSearchEngine,
  searchDesktopAndLibrary,
  type DesktopSearchResult,
} from '../../utils/desktopSearch';
import {
  buildFolderUsageKey,
  buildUrlUsageKey,
  getSpotlightSuggestions,
  SPOTLIGHT_MAX_RECENT_SEARCHES,
  SPOTLIGHT_MAX_SUGGESTIONS,
} from '../../utils/spotlightRecommendations';
import { getElementOriginRect, type OriginRect } from '../../utils/originRect';
import {
  computeLaunchVelocity,
  prefersReducedMotion,
  sampleAnalyticSpring,
  smoothstep,
  stepSpring,
  type SpringState,
} from '../../utils/spring';

interface DesktopSearchOverlayProps {
  open: boolean;
  originRect?: OriginRect | null;
  resolveOriginRect?: () => OriginRect | null;
  onExitStart?: () => void;
  onOpenFolder?: (location: 'dock' | 'grid', folderId: string, screenId?: string) => void;
  onOpenNote?: (noteId: string) => void;
  onOpenTodo?: (todoId: string) => void;
  onOpenCalendar?: (eventId: string) => void;
  onOpenHabits?: () => void;
  onOpenAiChat?: (sessionId: string) => void;
  onOpenWeather?: () => void;
  onOpenMail?: (target: { provider: 'gmail' | 'outlook'; messageId: string }) => void;
  onClose: () => void;
}

interface SearchOverlayGeometry {
  hasOrigin: boolean;
  ol: number;
  ot: number;
  ow: number;
  oh: number;
  or: number;
  tl: number;
  tt: number;
  tw: number;
  th: number;
  barH: number;
  tr: number;
}

const FLIGHT_ENTER_RESPONSE = 0.36;
const FLIGHT_ENTER_DAMPING = 0.94;
const FLIGHT_ENTER_LAUNCH_VELOCITY = 0.42;

const DRAWER_UNLOCK_PROGRESS = 0.28;
const DRAWER_ENTER_RESPONSE = 0.38;
const DRAWER_ENTER_DAMPING = 0.96;

const FLIGHT_EXIT_RESPONSE = 0.30;
const FLIGHT_EXIT_DAMPING = 1.0;
const DRAWER_EXIT_RESPONSE = 0.18;
const DRAWER_EXIT_DAMPING = 1.0;

const TARGET_RADIUS_PX = 24;
const DEFAULT_SEARCH_BAR_HEIGHT_PX = 53;
const BACKDROP_MAX_BLUR_PX = 10;
const BACKDROP_MAX_ALPHA_DARK = 0.30;
const BACKDROP_MAX_ALPHA_LIGHT = 0.20;

const STAGGER_BASE_DELAY_MS = 115;
const STAGGER_STEP_MS = 18;
const STAGGER_MAX_ITEMS = 12;

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function computeOverlayGeometry(
  origin: OriginRect | null | undefined,
  target: OriginRect,
  barHeight: number
): SearchOverlayGeometry {
  const tw = Math.max(1, target.width);
  const barH = Math.max(36, Math.min(target.height, barHeight));
  const th = Math.max(barH, target.height);
  const tl = target.left;
  const tt = target.top;
  const tr = TARGET_RADIUS_PX;

  if (!origin || origin.width <= 0 || origin.height <= 0) {
    const ow = Math.min(tw, 240);
    const oh = Math.min(barH, 46);
    return {
      hasOrigin: false,
      ol: tl + (tw - ow) / 2,
      ot: tt - 6,
      ow,
      oh,
      or: oh / 2,
      tl,
      tt,
      tw,
      th,
      barH,
      tr,
    };
  }

  const ow = origin.width;
  const oh = origin.height;
  const capsuleRadius = oh / 2;
  const rawOriginRadius =
    typeof origin.radiusPx === 'number' && origin.radiusPx >= 0
      ? Math.min(capsuleRadius, origin.radiusPx)
      : capsuleRadius;

  return {
    hasOrigin: true,
    ol: origin.left,
    ot: origin.top,
    ow,
    oh,
    or: Math.max(capsuleRadius * 0.92, rawOriginRadius),
    tl,
    tt,
    tw,
    th,
    barH,
    tr,
  };
}

function applyAdaptiveSquircle(
  el: HTMLElement | null,
  radius: number,
  smoothing: number
): void {
  if (!el) return;
  if (smoothing <= 0.01) {
    removeLiveSquircle(el);
    return;
  }
  applyLiveSquircle(el, radius, smoothing);
}

function applyShellMaterial(
  shellEl: HTMLElement,
  glassEl: HTMLElement | null,
  surfaceEl: HTMLElement | null,
  borderEl: HTMLElement | null,
  isDark: boolean,
  radius: number,
  smoothing: number,
  matMix: number,
  hasOrigin: boolean
): void {
  const safeRadius = Math.max(0, radius);
  const radiusCss = `${safeRadius.toFixed(2)}px`;
  const m = hasOrigin ? clamp01(matMix) : 1;

  const extY = 4 + 22 * m;
  const extBlur = 14 + 46 * m;
  const endShadowAlpha = isDark ? 0.56 : 0.22;
  const extAlpha = 0.18 + (endShadowAlpha - 0.18) * m;
  shellEl.style.borderRadius = radiusCss;
  shellEl.style.boxShadow = `0 ${extY.toFixed(1)}px ${extBlur.toFixed(1)}px rgba(0, 0, 0, ${extAlpha.toFixed(3)})`;

  if (glassEl) {
    glassEl.style.borderRadius = radiusCss;
    const glassBlur = 20 + 4 * m;
    const glassSat = 180 + 10 * m;
    const glassFilter = `blur(${glassBlur.toFixed(2)}px) saturate(${glassSat.toFixed(1)}%)`;
    glassEl.style.backdropFilter = glassFilter;
    (glassEl.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter =
      glassFilter;
  }

  if (borderEl) {
    borderEl.style.borderRadius = radiusCss;
    if (isDark) {
      const ringAlpha = 0.20 + (0.16 - 0.20) * m;
      const topHighlight = 0.18 * m;
      borderEl.style.boxShadow = `inset 0 0 0 1px rgba(255, 255, 255, ${ringAlpha.toFixed(3)}), inset 0 1px 0 rgba(255, 255, 255, ${topHighlight.toFixed(3)})`;
    } else {
      const whiteRing = 0.35 * (1 - m);
      const darkRing = 0.10 * m;
      const topHighlight = 0.85 * m;
      borderEl.style.boxShadow = `inset 0 0 0 1px rgba(255, 255, 255, ${whiteRing.toFixed(3)}), inset 0 0 0 1px rgba(0, 0, 0, ${darkRing.toFixed(3)}), inset 0 1px 0 rgba(255, 255, 255, ${topHighlight.toFixed(3)})`;
    }
  }

  if (!surfaceEl) return;
  surfaceEl.style.borderRadius = radiusCss;
  if (isDark) {
    const bgAlpha = 0.56 + (0.82 - 0.56) * m;
    surfaceEl.style.backgroundColor = `rgba(28, 28, 34, ${bgAlpha.toFixed(3)})`;
  } else {
    const bgAlpha = 0.34 + (0.86 - 0.34) * m;
    surfaceEl.style.backgroundColor = `rgba(255, 255, 255, ${bgAlpha.toFixed(3)})`;
  }
  applyAdaptiveSquircle(surfaceEl, safeRadius, smoothing);
}

const SUGGESTION_GRID_COLS = 4;

const ResultIcon: React.FC<{
  item: DesktopSearchResult;
  systemDark: boolean;
  size?: 'sm' | 'lg';
  isActive?: boolean;
}> = ({ item, systemDark, size = 'sm', isActive = false }) => {
  const boxCls = size === 'lg' ? 'h-12 w-12 rounded-[13px]' : 'h-8 w-8 rounded-[9px]';
  const iconCls = size === 'lg' ? 'h-6 w-6' : 'h-4 w-4';
  if (item.kind === 'web' || item.kind === 'recent_search') {
    return (
      <div
        className={`flex ${boxCls} shrink-0 items-center justify-center ${
          isActive
            ? 'bg-white/22 text-white'
            : systemDark
              ? 'bg-[#0a84ff]/20 text-[#5ac8f5]'
              : 'bg-[#007aff]/12 text-[#007aff]'
        }`}
      >
        {item.kind === 'recent_search' ? (
          <Clock className={iconCls} />
        ) : (
          <Search className={iconCls} />
        )}
      </div>
    );
  }
  if (item.kind === 'calc') {
    return (
      <div
        className={`flex ${boxCls} shrink-0 items-center justify-center ${
          systemDark ? 'bg-[#ff9f0a]/25 text-[#ffb340]' : 'bg-[#ff9500]/15 text-[#ff9500]'
        }`}
      >
        <Calculator className={iconCls} />
      </div>
    );
  }
  if (item.kind === 'note') {
    return (
      <div
        className={`flex ${boxCls} shrink-0 items-center justify-center ${
          systemDark ? 'bg-[#ffd60a]/22 text-[#ffd60a]' : 'bg-[#ffcc00]/22 text-[#b25000]'
        }`}
      >
        <StickyNote className={iconCls} />
      </div>
    );
  }
  if (item.kind === 'todo') {
    return (
      <div
        className={`flex ${boxCls} shrink-0 items-center justify-center ${
          isActive
            ? 'bg-white/22 text-white'
            : systemDark
              ? 'bg-[#0a84ff]/22 text-[#64d2ff]'
              : 'bg-[#007aff]/14 text-[#007aff]'
        }`}
      >
        <CheckSquare className={iconCls} />
      </div>
    );
  }
  if (item.kind === 'calendar') {
    return (
      <div
        className={`flex ${boxCls} shrink-0 items-center justify-center ${
          systemDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/14 text-[#ff3b30]'
        }`}
      >
        <Calendar className={iconCls} />
      </div>
    );
  }
  if (item.kind === 'habit') {
    return (
      <div
        className={`flex ${boxCls} shrink-0 items-center justify-center ${
          systemDark ? 'bg-[#30d158]/22 text-[#32d74b]' : 'bg-[#34c759]/14 text-[#28a745]'
        }`}
      >
        <Flame className={iconCls} />
      </div>
    );
  }
  if (item.kind === 'ai_chat') {
    return (
      <div
        className={`flex ${boxCls} shrink-0 items-center justify-center ${
          isActive
            ? 'bg-white/22 text-white'
            : systemDark
              ? 'bg-[#bf5af2]/22 text-[#da8fff]'
              : 'bg-[#af52de]/14 text-[#af52de]'
        }`}
      >
        <MessageSquare className={iconCls} />
      </div>
    );
  }
  if (item.kind === 'weather') {
    return (
      <div
        className={`flex ${boxCls} shrink-0 items-center justify-center ${
          isActive
            ? 'bg-white/22 text-white'
            : systemDark
              ? 'bg-[#64d2ff]/22 text-[#64d2ff]'
              : 'bg-[#5ac8f5]/18 text-[#007aff]'
        }`}
      >
        <CloudSun className={iconCls} />
      </div>
    );
  }
  if (item.kind === 'mail') {
    return (
      <div
        className={`flex ${boxCls} shrink-0 items-center justify-center ${
          isActive
            ? 'bg-white/22 text-white'
            : systemDark
              ? 'bg-[#0a84ff]/22 text-[#64d2ff]'
              : 'bg-[#007aff]/14 text-[#007aff]'
        }`}
      >
        <Mail className={iconCls} />
      </div>
    );
  }
  if (item.kind === 'browser_history') {
    return (
      <div
        className={`flex ${boxCls} shrink-0 items-center justify-center ${
          systemDark ? 'bg-white/12 text-white/80' : 'bg-black/[0.06] text-[#1c1c1e]/75'
        }`}
      >
        <History className={iconCls} />
      </div>
    );
  }
  if (item.kind === 'browser_bookmark') {
    const src = item.icon || (item.url ? getSafeFaviconUrl(item.url) : '');
    if (src) {
      return (
        <div
          className={`flex ${boxCls} shrink-0 items-center justify-center overflow-hidden border border-black/8 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]`}
        >
          <img
            src={src}
            alt=""
            draggable={false}
            className="h-5 w-5 object-contain"
          />
        </div>
      );
    }
    return (
      <div
        className={`flex ${boxCls} shrink-0 items-center justify-center ${
          systemDark ? 'bg-white/12 text-white/85' : 'bg-black/[0.06] text-[#1c1c1e]/80'
        }`}
      >
        <Bookmark className={iconCls} />
      </div>
    );
  }
  if (item.kind === 'folder') {
    return (
      <div
        className={`flex ${boxCls} shrink-0 items-center justify-center ${
          systemDark ? 'bg-white/14 text-white/90' : 'bg-black/[0.07] text-[#1c1c1e]/82'
        }`}
      >
        <Folder className={iconCls} />
      </div>
    );
  }
  if (item.kind === 'widget') {
    return (
      <div
        className={`flex ${boxCls} shrink-0 items-center justify-center ${
          systemDark ? 'bg-white/12 text-white/85' : 'bg-black/[0.06] text-[#1c1c1e]/80'
        }`}
      >
        <LayoutGrid className={iconCls} />
      </div>
    );
  }
  if (item.icon) {
    return (
      <div
        className={`flex ${boxCls} shrink-0 items-center justify-center overflow-hidden border border-black/8 shadow-[0_1px_2px_rgba(0,0,0,0.08)]`}
        style={{ backgroundColor: item.iconBg || item.background || '#ffffff' }}
      >
        <img
          src={item.icon}
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }
  return (
    <div
      className={`flex ${boxCls} shrink-0 items-center justify-center font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.12)] ${
        size === 'lg' ? 'text-[18px]' : 'text-[13px]'
      }`}
      style={{ backgroundColor: item.background || '#007aff' }}
    >
      {item.title.slice(0, 1).toUpperCase()}
    </div>
  );
};

export const DesktopSearchOverlay: React.FC<DesktopSearchOverlayProps> = ({
  open,
  originRect = null,
  resolveOriginRect,
  onExitStart,
  onOpenFolder,
  onOpenNote,
  onOpenTodo,
  onOpenCalendar,
  onOpenHabits,
  onOpenAiChat,
  onOpenWeather,
  onOpenMail,
  onClose,
}) => {
  const screens = useAppStore((s) => s.screens);
  const dock = useAppStore((s) => s.dock);
  const libraryItems = useAppStore((s) => s.libraryItems);
  const libraryGroups = useAppStore((s) => s.libraryGroups);
  const notes = useAppStore((s) => s.notes);
  const todos = useAppStore((s) => s.todos);
  const todoLists = useAppStore((s) => s.todoLists);
  const calendarEvents = useAppStore((s) => s.calendarEvents);
  const calendars = useAppStore((s) => s.calendars);
  const habits = useAppStore((s) => s.habits);
  const weatherCities = useAppStore((s) => s.weatherCities);
  const mailSettings = useAppStore((s) => s.settings.mail);
  const searchHistory = useAppStore((s) => s.searchHistory);
  const usageStats = useAppStore((s) => s.usageStats);
  const lang = useAppStore((s) => s.settings.lang);
  const openCase = useAppStore((s) => s.settings.openCase);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const addItemToActiveScreen = useAppStore((s) => s.addItemToActiveScreen);
  const addSearchHistory = useAppStore((s) => s.addSearchHistory);
  const removeSearchHistory = useAppStore((s) => s.removeSearchHistory);
  const clearSearchHistory = useAppStore((s) => s.clearSearchHistory);
  const recordUsage = useAppStore((s) => s.recordUsage);
  const showToast = useToastStore((s) => s.showToast);
  const systemDark = useSystemDark();
  const t = useT();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [rendered, setRendered] = useState(open);
  const [isClosing, setIsClosing] = useState(false);
  const [browserBookmarks, setBrowserBookmarks] = useState<DesktopSearchResult[]>([]);
  const [browserHistory, setBrowserHistory] = useState<DesktopSearchResult[]>([]);
  const [aiSessions, setAiSessions] = useState<AiChatSession[]>([]);
  const [mailResults, setMailResults] = useState<DesktopSearchResult[]>([]);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    item: DesktopSearchResult;
  } | null>(null);
  const hasConnectedMailRef = useRef<boolean | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const glassRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const borderRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const capsuleProxyRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const headerDividerRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const flightSpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const drawerSpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const modeRef = useRef<'enter' | 'exit'>('enter');
  const geomRef = useRef<SearchOverlayGeometry | null>(null);
  const isSettledOpenRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef(0);
  const fallbackTimerRef = useRef<number | null>(null);
  const staggerAnimsRef = useRef<Animation[]>([]);
  const reducedAnimsRef = useRef<Animation[]>([]);
  const isClosingRef = useRef(false);
  const originRectRef = useRef<OriginRect | null>(originRect);
  const resolveOriginRectRef = useRef(resolveOriginRect);
  const onExitStartRef = useRef(onExitStart);
  const systemDarkRef = useRef(systemDark);
  const onCloseRef = useRef(onClose);
  const openSessionRef = useRef(0);
  const prevOpenRef = useRef(false);
  const selectionSourceRef = useRef<'keyboard' | 'pointer'>('keyboard');

  originRectRef.current = originRect;
  resolveOriginRectRef.current = resolveOriginRect;
  onExitStartRef.current = onExitStart;
  systemDarkRef.current = systemDark;
  onCloseRef.current = onClose;

  const stopMotion = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (reducedAnimsRef.current.length > 0) {
      reducedAnimsRef.current.forEach((a) => a.cancel());
      reducedAnimsRef.current = [];
    }
  }, []);

  const stopStaggerAnimations = useCallback(() => {
    if (staggerAnimsRef.current.length > 0) {
      staggerAnimsRef.current.forEach((a) => a.cancel());
      staggerAnimsRef.current = [];
    }
  }, []);

  const measureBarHeight = useCallback((): number => {
    const h = headerRef.current?.offsetHeight ?? 0;
    return h > 20 ? h : DEFAULT_SEARCH_BAR_HEIGHT_PX;
  }, []);

  const syncShellToPanelBounds = useCallback(() => {
    const panelEl = panelRef.current;
    const shellEl = shellRef.current;
    if (!panelEl || !shellEl) return;
    const rect = getElementOriginRect(panelEl);
    if (!rect) return;
    const tx = `translate3d(${rect.left.toFixed(2)}px, ${rect.top.toFixed(2)}px, 0)`;
    const w = `${Math.max(1, rect.width).toFixed(2)}px`;
    const h = `${Math.max(1, rect.height).toFixed(2)}px`;

    shellEl.style.transform = tx;
    shellEl.style.width = w;
    shellEl.style.height = h;
    shellEl.style.opacity = '1';

    if (glassRef.current) {
      glassRef.current.style.transform = tx;
      glassRef.current.style.width = w;
      glassRef.current.style.height = h;
      glassRef.current.style.opacity = '1';
    }
    if (surfaceRef.current) {
      surfaceRef.current.style.transform = tx;
      surfaceRef.current.style.width = w;
      surfaceRef.current.style.height = h;
      surfaceRef.current.style.opacity = '1';
    }
    if (borderRef.current) {
      borderRef.current.style.transform = tx;
      borderRef.current.style.width = w;
      borderRef.current.style.height = h;
      borderRef.current.style.opacity = '1';
    }

    applyShellMaterial(
      shellEl,
      glassRef.current,
      surfaceRef.current,
      borderRef.current,
      systemDarkRef.current,
      TARGET_RADIUS_PX,
      APPLE_SQUIRCLE_SMOOTHING,
      1,
      true
    );
    applyLiveSquircle(panelEl, TARGET_RADIUS_PX, APPLE_SQUIRCLE_SMOOTHING);
  }, []);

  const applyFrame = useCallback((pf: number, pd: number) => {
    const geom = geomRef.current;
    const shellEl = shellRef.current;
    const glassEl = glassRef.current;
    const surfaceEl = surfaceRef.current;
    const borderEl = borderRef.current;
    const panelEl = panelRef.current;
    const proxyEl = capsuleProxyRef.current;
    const headerEl = headerRef.current;
    const dividerEl = headerDividerRef.current;
    const bodyEl = bodyRef.current;
    const backdropEl = backdropRef.current;
    if (!geom || !shellEl || !panelEl || !backdropEl) return;

    const cpf = clamp01(pf);
    const cpd = clamp01(pd);

    const curW = Math.max(16, geom.ow + (geom.tw - geom.ow) * pf);
    const curBarH = geom.oh + (geom.barH - geom.oh) * cpf;
    const drawerExtraH = Math.max(0, geom.th - geom.barH) * Math.max(0, pd);
    const curH = Math.max(16, curBarH + drawerExtraH);

    const startCx = geom.ol + geom.ow / 2;
    const targetCx = geom.tl + geom.tw / 2;
    const curCx = startCx + (targetCx - startCx) * pf;
    const curLeft = curCx - curW / 2;
    const curTop = geom.ot + (geom.tt - geom.ot) * pf;

    const capsuleHalfR = Math.min(curW, curBarH) / 2;
    const startR = geom.hasOrigin
      ? geom.or + (capsuleHalfR - geom.or) * smoothstep(0.0, 0.25, cpf)
      : capsuleHalfR;
    const drawerMorph = smoothstep(0.0, 0.76, cpd);
    const rawR = startR + (geom.tr - startR) * drawerMorph;
    const maxPhysicalR = Math.min(curW, curH) / 2;
    const curR = Math.max(0, Math.min(maxPhysicalR, rawR));
    const curSmoothing = APPLE_SQUIRCLE_SMOOTHING * smoothstep(0.08, 0.74, cpd);

    const shellOpacity = geom.hasOrigin ? 1 : smoothstep(0.0, 0.32, cpf);
    const matMix = smoothstep(0.0, 0.82, cpf);

    const tx = `translate3d(${curLeft.toFixed(2)}px, ${curTop.toFixed(2)}px, 0)`;
    const w = `${curW.toFixed(2)}px`;
    const h = `${curH.toFixed(2)}px`;
    const opStr = shellOpacity.toFixed(4);

    shellEl.style.transform = tx;
    shellEl.style.width = w;
    shellEl.style.height = h;
    shellEl.style.opacity = opStr;

    // 保持毛玻璃采样层全程 opacity: 1 且无 clip-path，避免创建 W3C Backdrop Root 截断底层壁纸采样
    if (glassEl) {
      glassEl.style.transform = tx;
      glassEl.style.width = w;
      glassEl.style.height = h;
      glassEl.style.opacity = geom.hasOrigin || cpf > 0.01 ? '1' : '0';
    }
    if (surfaceEl) {
      surfaceEl.style.transform = tx;
      surfaceEl.style.width = w;
      surfaceEl.style.height = h;
      surfaceEl.style.opacity = opStr;
    }
    if (borderEl) {
      borderEl.style.transform = tx;
      borderEl.style.width = w;
      borderEl.style.height = h;
      borderEl.style.opacity = opStr;
    }

    applyShellMaterial(
      shellEl,
      glassEl,
      surfaceEl,
      borderEl,
      systemDarkRef.current,
      curR,
      curSmoothing,
      matMix,
      geom.hasOrigin
    );

    panelEl.style.position = 'fixed';
    panelEl.style.left = '0px';
    panelEl.style.top = '0px';
    panelEl.style.width = w;
    panelEl.style.height = h;
    panelEl.style.maxWidth = 'none';
    panelEl.style.transform = tx;
    panelEl.style.borderRadius = `${curR.toFixed(2)}px`;
    panelEl.style.overflow = 'hidden';
    applyAdaptiveSquircle(panelEl, curR, curSmoothing);

    const visibleBarH = Math.min(curH, geom.barH);

    if (proxyEl) {
      if (!geom.hasOrigin) {
        proxyEl.style.opacity = '0';
        proxyEl.style.visibility = 'hidden';
      } else {
        const proxyOp = 1 - smoothstep(0.10, 0.46, cpf);
        if (proxyOp <= 0.003) {
          proxyEl.style.opacity = '0';
          proxyEl.style.visibility = 'hidden';
        } else {
          const proxyScale = 1 + 0.08 * smoothstep(0.0, 0.46, cpf);
          proxyEl.style.visibility = 'visible';
          proxyEl.style.height = `${visibleBarH.toFixed(2)}px`;
          proxyEl.style.opacity = proxyOp.toFixed(4);
          proxyEl.style.transform = `translate3d(0, 0, 0) scale(${proxyScale.toFixed(4)})`;
        }
      }
    }

    if (headerEl) {
      const headerOp = geom.hasOrigin
        ? smoothstep(0.18, 0.58, cpf)
        : smoothstep(0.0, 0.38, cpf);
      const headerOffsetY = (visibleBarH - geom.barH) * 0.5;
      const headerShiftX = geom.hasOrigin
        ? (1 - smoothstep(0.14, 0.64, cpf)) * Math.min(28, Math.max(0, (curW - geom.ow) * 0.1))
        : 0;
      headerEl.style.opacity = headerOp.toFixed(4);
      headerEl.style.transform = `translate3d(${headerShiftX.toFixed(2)}px, ${headerOffsetY.toFixed(2)}px, 0)`;
    }

    if (dividerEl) {
      dividerEl.style.opacity = smoothstep(0.18, 0.72, cpd).toFixed(4);
    }

    if (bodyEl) {
      const bodyOp = smoothstep(0.14, 0.78, cpd);
      const bodyOffsetX = (curW - geom.tw) * 0.5;
      const bodyOffsetY = -8 * (1 - smoothstep(0.05, 0.85, cpd));
      bodyEl.style.width = `${geom.tw.toFixed(2)}px`;
      bodyEl.style.opacity = bodyOp.toFixed(4);
      bodyEl.style.transform = `translate3d(${bodyOffsetX.toFixed(2)}px, ${bodyOffsetY.toFixed(2)}px, 0)`;
    }

    const backdropProgress = smoothstep(0.0, 0.85, cpf);
    const maxAlpha = systemDarkRef.current
      ? BACKDROP_MAX_ALPHA_DARK
      : BACKDROP_MAX_ALPHA_LIGHT;
    backdropEl.style.backgroundColor = `rgba(0, 0, 0, ${(maxAlpha * backdropProgress).toFixed(4)})`;
    const blurVal = (BACKDROP_MAX_BLUR_PX * backdropProgress).toFixed(2);
    backdropEl.style.backdropFilter = `blur(${blurVal}px)`;
    (backdropEl.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter =
      `blur(${blurVal}px)`;
  }, []);

  const applySettledOpenStyles = useCallback(() => {
    isSettledOpenRef.current = true;
    const panelEl = panelRef.current;
    if (panelEl) {
      panelEl.style.position = '';
      panelEl.style.left = '';
      panelEl.style.top = '';
      panelEl.style.width = '';
      panelEl.style.height = '';
      panelEl.style.maxWidth = '';
      panelEl.style.transform = '';
      panelEl.style.willChange = '';
      panelEl.style.borderRadius = `${TARGET_RADIUS_PX}px`;
      panelEl.style.overflow = 'hidden';
      panelEl.scrollTop = 0;
    }
    if (capsuleProxyRef.current) {
      capsuleProxyRef.current.style.opacity = '0';
      capsuleProxyRef.current.style.visibility = 'hidden';
      capsuleProxyRef.current.style.transform = '';
    }
    if (headerRef.current) {
      headerRef.current.style.opacity = '';
      headerRef.current.style.transform = '';
    }
    if (headerDividerRef.current) {
      headerDividerRef.current.style.opacity = '';
    }
    if (bodyRef.current) {
      bodyRef.current.style.width = '';
      bodyRef.current.style.opacity = '';
      bodyRef.current.style.transform = '';
    }
    if (shellRef.current) {
      shellRef.current.style.willChange = '';
    }
    if (backdropRef.current) {
      const maxAlpha = systemDarkRef.current
        ? BACKDROP_MAX_ALPHA_DARK
        : BACKDROP_MAX_ALPHA_LIGHT;
      backdropRef.current.style.backgroundColor = `rgba(0, 0, 0, ${maxAlpha})`;
      const blurCss = `blur(${BACKDROP_MAX_BLUR_PX}px)`;
      backdropRef.current.style.backdropFilter = blurCss;
      (backdropRef.current.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter =
        blurCss;
    }
    syncShellToPanelBounds();
  }, [syncShellToPanelBounds]);

  useEffect(() => {
    if (!rendered || !open) return;
    const panelEl = panelRef.current;
    if (!panelEl) return;

    let rafId: number | null = null;
    const handleSync = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (isSettledOpenRef.current && !isClosingRef.current) {
          syncShellToPanelBounds();
        }
      });
    };

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(handleSync);
      ro.observe(panelEl);
    }
    window.addEventListener('resize', handleSync);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', handleSync);
    };
  }, [rendered, open, systemDark, query, syncShellToPanelBounds]);

  const startSpringLoop = useCallback(
    (onExitComplete?: () => void) => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      isSettledOpenRef.current = false;
      if (shellRef.current) {
        shellRef.current.style.willChange = 'transform, width, height, opacity';
      }
      if (panelRef.current) {
        panelRef.current.style.willChange = 'transform, width, height';
      }
      lastTimeRef.current = performance.now();

      const tick = (now: number) => {
        if (!panelRef.current || !backdropRef.current || !shellRef.current) {
          rafRef.current = null;
          return;
        }
        const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTimeRef.current) / 1000));
        lastTimeRef.current = now;
        const mode = modeRef.current;

        const flightTarget = mode === 'enter' ? 1 : 0;
        const flightResp =
          mode === 'enter' ? FLIGHT_ENTER_RESPONSE : FLIGHT_EXIT_RESPONSE;
        const flightDamp =
          mode === 'enter' ? FLIGHT_ENTER_DAMPING : FLIGHT_EXIT_DAMPING;

        const drawerResp =
          mode === 'enter' ? DRAWER_ENTER_RESPONSE : DRAWER_EXIT_RESPONSE;
        const drawerDamp =
          mode === 'enter' ? DRAWER_ENTER_DAMPING : DRAWER_EXIT_DAMPING;

        const subSteps = Math.max(1, Math.ceil(rawDt / (1 / 120)));
        const subDt = rawDt / subSteps;
        let nextFlight = flightSpringRef.current;
        let nextDrawer = drawerSpringRef.current;

        for (let i = 0; i < subSteps; i += 1) {
          nextFlight = stepSpring(
            nextFlight,
            flightTarget,
            subDt,
            flightResp,
            flightDamp
          );
          const drawerTarget =
            mode === 'enter'
              ? nextFlight.value >= DRAWER_UNLOCK_PROGRESS
                ? 1
                : 0
              : 0;
          nextDrawer = stepSpring(
            nextDrawer,
            drawerTarget,
            subDt,
            drawerResp,
            drawerDamp
          );
        }

        flightSpringRef.current = nextFlight;
        drawerSpringRef.current = nextDrawer;

        if (mode === 'enter') {
          const flightSettled =
            Math.abs(1 - nextFlight.value) < 0.0012 &&
            Math.abs(nextFlight.velocity) < 0.014;
          const drawerSettled =
            Math.abs(1 - nextDrawer.value) < 0.0012 &&
            Math.abs(nextDrawer.velocity) < 0.014;

          if (flightSettled && drawerSettled) {
            flightSpringRef.current = { value: 1, velocity: 0 };
            drawerSpringRef.current = { value: 1, velocity: 0 };
            rafRef.current = null;
            applySettledOpenStyles();
            return;
          }
          applyFrame(nextFlight.value, nextDrawer.value);
          rafRef.current = requestAnimationFrame(tick);
        } else {
          const flightSettled =
            Math.abs(nextFlight.value) <= 0.0003 &&
            Math.abs(nextFlight.velocity) <= 0.01;
          const drawerSettled =
            Math.abs(nextDrawer.value) <= 0.0003 &&
            Math.abs(nextDrawer.velocity) <= 0.01;

          if (flightSettled && drawerSettled) {
            flightSpringRef.current = { value: 0, velocity: 0 };
            drawerSpringRef.current = { value: 0, velocity: 0 };
            rafRef.current = null;
            if (fallbackTimerRef.current !== null) {
              window.clearTimeout(fallbackTimerRef.current);
              fallbackTimerRef.current = null;
            }
            if (onExitComplete) {
              onExitComplete();
            }
            return;
          }
          applyFrame(nextFlight.value, nextDrawer.value);
          rafRef.current = requestAnimationFrame(tick);
        }
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [applyFrame, applySettledOpenStyles]
  );

  const runListStagger = useCallback(() => {
    const listEl = listRef.current;
    if (!listEl || prefersReducedMotion()) return;
    stopStaggerAnimations();

    const items = listEl.querySelectorAll<HTMLElement>('[data-search-stagger-item="true"]');
    if (items.length === 0) return;

    const spring = sampleAnalyticSpring(
      0,
      1,
      computeLaunchVelocity(0, 1, 0.30, 0.85),
      {
        response: 0.30,
        dampingRatio: DRAWER_ENTER_DAMPING,
        maxDurationMs: 380,
      }
    );

    const keyframes: Keyframe[] = spring.values.map((p) => {
      const ty = 8 * (1 - p);
      const sc = 0.988 + 0.012 * p;
      const op = smoothstep(0.0, 0.65, clamp01(p));
      return {
        opacity: op,
        transform: `translate3d(0, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`,
      };
    });
    keyframes[keyframes.length - 1] = {
      opacity: 1,
      transform: 'translate3d(0, 0, 0) scale(1)',
    };

    const anims: Animation[] = [];
    const maxCount = Math.min(items.length, STAGGER_MAX_ITEMS);
    for (let i = 0; i < maxCount; i += 1) {
      const el = items[i];
      if (typeof el.animate !== 'function') continue;
      const delay = STAGGER_BASE_DELAY_MS + i * STAGGER_STEP_MS;
      const anim = el.animate(keyframes, {
        duration: spring.durationMs,
        delay,
        easing: 'linear',
        fill: 'backwards',
      });
      anims.push(anim);
    }
    staggerAnimsRef.current = anims;
  }, [stopStaggerAnimations]);

  const finishClose = useCallback(() => {
    stopMotion();
    stopStaggerAnimations();
    removeLiveSquircle(surfaceRef.current);
    removeLiveSquircle(panelRef.current);
    isClosingRef.current = false;
    isSettledOpenRef.current = false;
    prevOpenRef.current = false;
    flushSync(() => {
      setIsClosing(false);
      setRendered(false);
      setQuery('');
      setActiveIndex(-1);
      setContextMenu(null);
      onCloseRef.current();
    });
  }, [stopMotion, stopStaggerAnimations]);

  const requestClose = useCallback(() => {
    if (isClosingRef.current) return;
    const panelEl = panelRef.current;
    const shellEl = shellRef.current;
    const backdropEl = backdropRef.current;
    onExitStartRef.current?.();

    if (!panelEl || !shellEl || !backdropEl) {
      finishClose();
      return;
    }

    const wasSettled = isSettledOpenRef.current;
    isClosingRef.current = true;
    isSettledOpenRef.current = false;
    modeRef.current = 'exit';
    setIsClosing(true);
    stopStaggerAnimations();

    if (prefersReducedMotion()) {
      stopMotion();
      const anims: Animation[] = [];
      [shellEl, glassRef.current, surfaceRef.current, borderRef.current, panelEl, backdropEl].forEach(
        (el) => {
          if (el && typeof el.animate === 'function') {
            anims.push(
              el.animate([{ opacity: 1 }, { opacity: 0 }], {
                duration: 130,
                easing: 'ease-out',
                fill: 'forwards',
              })
            );
          }
        }
      );
      reducedAnimsRef.current = anims;
      if (anims[0]) {
        anims[0].onfinish = finishClose;
      }
      fallbackTimerRef.current = window.setTimeout(finishClose, 180);
      return;
    }

    const latestOrigin =
      resolveOriginRectRef.current?.() ?? originRectRef.current;
    const barH = measureBarHeight();

    if (wasSettled) {
      const targetRect = getElementOriginRect(panelEl);
      if (targetRect) {
        geomRef.current = computeOverlayGeometry(latestOrigin, targetRect, barH);
      }
      flightSpringRef.current = { value: 1, velocity: 0 };
      drawerSpringRef.current = { value: 1, velocity: 0 };
    } else if (geomRef.current) {
      if (latestOrigin && latestOrigin.width > 0 && latestOrigin.height > 0) {
        const oh = latestOrigin.height;
        const capR = oh / 2;
        const rawOriginRadius =
          typeof latestOrigin.radiusPx === 'number' && latestOrigin.radiusPx >= 0
            ? Math.min(capR, latestOrigin.radiusPx)
            : capR;
        geomRef.current = {
          ...geomRef.current,
          hasOrigin: true,
          ol: latestOrigin.left,
          ot: latestOrigin.top,
          ow: latestOrigin.width,
          oh,
          or: Math.max(capR * 0.92, rawOriginRadius),
        };
      }
    } else {
      const targetRect = getElementOriginRect(panelEl);
      if (targetRect) {
        geomRef.current = computeOverlayGeometry(latestOrigin, targetRect, barH);
      }
    }

    if (
      flightSpringRef.current.value <= 0.001 &&
      drawerSpringRef.current.value <= 0.001
    ) {
      flightSpringRef.current = { value: 1, velocity: 0 };
      drawerSpringRef.current = { value: 1, velocity: 0 };
    }

    applyFrame(flightSpringRef.current.value, drawerSpringRef.current.value);
    startSpringLoop(finishClose);

    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
    }
    fallbackTimerRef.current = window.setTimeout(finishClose, 560);
  }, [
    applyFrame,
    finishClose,
    measureBarHeight,
    startSpringLoop,
    stopMotion,
    stopStaggerAnimations,
  ]);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setIsClosing(false);
      isClosingRef.current = false;
    } else if (rendered && !isClosingRef.current) {
      requestClose();
    }
  }, [open, rendered, requestClose]);

  useEffect(() => {
    return () => {
      stopMotion();
      stopStaggerAnimations();
      removeLiveSquircle(surfaceRef.current);
      removeLiveSquircle(panelRef.current);
    };
  }, [stopMotion, stopStaggerAnimations]);

  const defaultEngine = useMemo(() => getDefaultSearchEngine(screens), [screens]);

  const trimmedQuery = query.trim();
  const hasQuery = trimmedQuery.length > 0;

  const suggestionResults = useMemo(() => {
    if (!open || hasQuery) return [];
    return getSpotlightSuggestions({
      screens,
      dock,
      libraryItems,
      libraryGroups,
      usageStats,
      lang,
      t,
      limit: SPOTLIGHT_MAX_SUGGESTIONS,
    });
  }, [open, hasQuery, screens, dock, libraryItems, libraryGroups, usageStats, lang, t]);

  const recentSearchResults = useMemo<DesktopSearchResult[]>(() => {
    if (hasQuery) return [];
    return searchHistory.slice(0, SPOTLIGHT_MAX_RECENT_SEARCHES).map((term) => ({
      id: `recent-${term}`,
      kind: 'recent_search' as const,
      title: term,
      subtitle: defaultEngine.toUpperCase(),
      query: term,
      engine: defaultEngine,
    }));
  }, [hasQuery, searchHistory, defaultEngine]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void loadAiSessions()
      .then((loaded) => {
        if (!cancelled) setAiSessions(loaded);
      })
      .catch(() => {
        if (!cancelled) setAiSessions([]);
      });
    void getAllMailAccountStatuses()
      .then((statuses) => {
        if (!cancelled) {
          hasConnectedMailRef.current = Boolean(
            statuses.gmail?.connected || statuses.outlook?.connected
          );
        }
      })
      .catch(() => {
        if (!cancelled) hasConnectedMailRef.current = false;
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const {
    calcResult,
    desktopResults,
    libraryResults,
    noteResults,
    todoResults,
    calendarResults,
    habitResults,
    aiChatResults,
    weatherResults,
    webResult,
  } = useMemo(
    () =>
      searchDesktopAndLibrary({
        query,
        screens,
        dock,
        libraryItems,
        libraryGroups,
        notes,
        todos,
        todoLists,
        calendarEvents,
        calendars,
        habits,
        aiSessions,
        weatherCities,
        lang,
        t,
        defaultEngine,
      }),
    [
      query,
      screens,
      dock,
      libraryItems,
      libraryGroups,
      notes,
      todos,
      todoLists,
      calendarEvents,
      calendars,
      habits,
      aiSessions,
      weatherCities,
      lang,
      t,
      defaultEngine,
    ]
  );

  useEffect(() => {
    if (!open || trimmedQuery.length < 2) {
      setMailResults([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        if (hasConnectedMailRef.current === false) {
          if (!cancelled) setMailResults([]);
          return;
        }
        if (hasConnectedMailRef.current === null) {
          const statuses = await getAllMailAccountStatuses();
          if (cancelled) return;
          hasConnectedMailRef.current = Boolean(
            statuses.gmail?.connected || statuses.outlook?.connected
          );
          if (!hasConnectedMailRef.current) {
            setMailResults([]);
            return;
          }
        }
        const res = await queryMailMessages(
          { provider: 'all', query: trimmedQuery, maxResults: 4 },
          mailSettings
        );
        if (cancelled) return;
        setMailResults(
          res.messages.slice(0, 4).map((msg) => ({
            id: `mail-${msg.provider}-${msg.id}`,
            kind: 'mail',
            title: msg.subject || t.desktopSearchGroupMail,
            subtitle: [msg.from, msg.snippet].filter(Boolean).join(' · ') || msg.provider.toUpperCase(),
            url: msg.webUrl,
            mailProvider: msg.provider,
            mailMessageId: msg.id,
          }))
        );
      } catch {
        if (!cancelled) setMailResults([]);
      }
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, trimmedQuery, mailSettings, t.desktopSearchGroupMail]);

  useEffect(() => {
    if (!open || !hasQuery || !isExtensionEnv()) {
      setBrowserBookmarks([]);
      setBrowserHistory([]);
      return;
    }
    let cancelled = false;
    const qLower = trimmedQuery.toLowerCase();
    const timer = window.setTimeout(async () => {
      try {
        const [canHistory, canBookmarks] = await Promise.all([
          hasOptionalPermissions(['history']),
          hasOptionalPermissions(['bookmarks']),
        ]);
        if (cancelled) return;
        const [histEntries, bmTree] = await Promise.all([
          canHistory
            ? queryBrowserHistory({ query: trimmedQuery, range: 'all', sortBy: 'recent', maxResults: 4 })
            : Promise.resolve([]),
          canBookmarks ? getBrowserBookmarkTree() : Promise.resolve([]),
        ]);
        if (cancelled) return;
        setBrowserHistory(
          histEntries.map((entry) => ({
            id: `bhist-${entry.id}-${entry.url}`,
            kind: 'browser_history',
            title: entry.title || formatDisplayDomain(entry.url),
            subtitle: formatDisplayDomain(entry.url),
            url: entry.url,
          }))
        );
        if (bmTree.length > 0) {
          const flat = flattenBookmarkTree(bmTree);
          const matched: DesktopSearchResult[] = [];
          for (const bm of flat) {
            if (matched.length >= 4) break;
            if (
              bm.title.toLowerCase().includes(qLower) ||
              bm.url.toLowerCase().includes(qLower)
            ) {
              matched.push({
                id: `bbm-${bm.id}`,
                kind: 'browser_bookmark',
                title: bm.title || formatDisplayDomain(bm.url),
                subtitle: formatDisplayDomain(bm.url),
                url: bm.url,
              });
            }
          }
          setBrowserBookmarks(matched);
        } else {
          setBrowserBookmarks([]);
        }
      } catch {
        if (!cancelled) {
          setBrowserBookmarks([]);
          setBrowserHistory([]);
        }
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, hasQuery, trimmedQuery]);

  const flatResults = useMemo(() => {
    if (!hasQuery) {
      return [...suggestionResults, ...recentSearchResults];
    }
    const list: DesktopSearchResult[] = [];
    if (calcResult) list.push(calcResult);
    list.push(
      ...desktopResults,
      ...libraryResults,
      ...noteResults,
      ...todoResults,
      ...calendarResults,
      ...habitResults,
      ...aiChatResults,
      ...weatherResults,
      ...mailResults,
      ...browserBookmarks,
      ...browserHistory
    );
    if (webResult) list.push(webResult);
    return list;
  }, [
    hasQuery,
    suggestionResults,
    recentSearchResults,
    calcResult,
    desktopResults,
    libraryResults,
    noteResults,
    todoResults,
    calendarResults,
    habitResults,
    aiChatResults,
    weatherResults,
    mailResults,
    browserBookmarks,
    browserHistory,
    webResult,
  ]);

  useLayoutEffect(() => {
    if (!rendered || !open) return;
    const panelEl = panelRef.current;
    const shellEl = shellRef.current;
    const backdropEl = backdropRef.current;
    if (!panelEl || !shellEl || !backdropEl) return;

    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = true;
    const isInterruptingClose = isClosingRef.current;
    isClosingRef.current = false;
    modeRef.current = 'enter';
    setIsClosing(false);
    stopMotion();

    if (prefersReducedMotion()) {
      applySettledOpenStyles();
      const anims: Animation[] = [];
      [shellEl, surfaceRef.current, borderRef.current, panelEl, backdropEl].forEach((el) => {
        if (el && typeof el.animate === 'function') {
          anims.push(
            el.animate([{ opacity: 0 }, { opacity: 1 }], {
              duration: 140,
              easing: 'ease-out',
            })
          );
        }
      });
      reducedAnimsRef.current = anims;
      return;
    }

    if (!isInterruptingClose) {
      panelEl.style.position = '';
      panelEl.style.left = '';
      panelEl.style.top = '';
      panelEl.style.width = '';
      panelEl.style.height = '';
      panelEl.style.maxWidth = '';
      panelEl.style.transform = '';
      if (headerRef.current) {
        headerRef.current.style.opacity = '';
        headerRef.current.style.transform = '';
      }
      if (bodyRef.current) {
        bodyRef.current.style.width = '';
        bodyRef.current.style.opacity = '';
        bodyRef.current.style.transform = '';
      }
      const resolvedOrigin =
        originRectRef.current ?? resolveOriginRectRef.current?.() ?? null;
      const barH = measureBarHeight();
      const targetRect = getElementOriginRect(panelEl);
      if (targetRect) {
        geomRef.current = computeOverlayGeometry(resolvedOrigin, targetRect, barH);
      }
      flightSpringRef.current = {
        value: 0,
        velocity: FLIGHT_ENTER_LAUNCH_VELOCITY,
      };
      drawerSpringRef.current = {
        value: 0,
        velocity: 0,
      };
      applyFrame(0, 0);
    }

    startSpringLoop();

    if (!wasOpen || isInterruptingClose) {
      openSessionRef.current += 1;
      runListStagger();
    }
  }, [
    rendered,
    open,
    applyFrame,
    applySettledOpenStyles,
    measureBarHeight,
    runListStagger,
    startSpringLoop,
    stopMotion,
  ]);

  useLayoutEffect(() => {
    if (!rendered || !open) return;
    if (isSettledOpenRef.current || isClosingRef.current) return;
    const geom = geomRef.current;
    const bodyEl = bodyRef.current;
    if (!geom || !bodyEl) return;
    const barH = measureBarHeight();
    const nextTotalH = Math.max(barH, barH + bodyEl.offsetHeight);
    geom.barH = barH;
    geom.th = nextTotalH;
  }, [rendered, open, query, flatResults.length, measureBarHeight]);

  useEffect(() => {
    if (!open || !rendered) return;
    const focusInput = () => {
      if (isClosingRef.current) return;
      const el = inputRef.current;
      if (el && document.activeElement !== el) {
        el.focus({ preventScroll: true });
      }
      if (panelRef.current) {
        panelRef.current.scrollTop = 0;
      }
    };
    const frame = window.requestAnimationFrame(focusInput);
    const timer = window.setTimeout(focusInput, 80);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [open, rendered]);

  useEffect(() => {
    selectionSourceRef.current = 'keyboard';
    setActiveIndex(query.trim().length > 0 ? 0 : -1);
  }, [query]);

  useEffect(() => {
    if (!open || selectionSourceRef.current !== 'keyboard') return;
    const listEl = listRef.current;
    const node = itemRefs.current.get(activeIndex);
    if (!listEl || !node) return;

    const listRect = listEl.getBoundingClientRect();
    const nodeRect = node.getBoundingClientRect();
    const topEdge = listRect.top + 6;
    const bottomEdge = listRect.bottom - 6;

    if (nodeRect.top < topEdge) {
      listEl.scrollTop -= topEdge - nodeRect.top;
    } else if (nodeRect.bottom > bottomEdge) {
      listEl.scrollTop += nodeRect.bottom - bottomEdge;
    }
  }, [activeIndex, open]);

  const executeResult = useCallback(
    (item: DesktopSearchResult, forceOpenCase?: 'current' | 'newTab') => {
      if (item.kind === 'calc' && item.calcValue) {
        if (navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(item.calcValue);
        }
        showToast({
          message: t.desktopSearchCopiedToast.replace('{value}', item.calcValue),
        });
        requestClose();
        return;
      }
      if ((item.kind === 'web' || item.kind === 'recent_search') && item.query && item.engine) {
        addSearchHistory(item.query);
        if (forceOpenCase === 'newTab') {
          openLink(buildSearchUrl(item.query, item.engine, 'web', lang), 'newTab');
        } else {
          performSearch(item.query, item.engine, 'web', lang);
        }
        requestClose();
        return;
      }
      if (item.kind === 'note' && item.noteId) {
        onOpenNote?.(item.noteId);
        requestClose();
        return;
      }
      if (item.kind === 'todo' && item.todoId) {
        onOpenTodo?.(item.todoId);
        requestClose();
        return;
      }
      if (item.kind === 'calendar' && item.eventId) {
        onOpenCalendar?.(item.eventId);
        requestClose();
        return;
      }
      if (item.kind === 'habit') {
        onOpenHabits?.();
        requestClose();
        return;
      }
      if (item.kind === 'ai_chat' && item.aiSessionId) {
        onOpenAiChat?.(item.aiSessionId);
        requestClose();
        return;
      }
      if (item.kind === 'weather') {
        onOpenWeather?.();
        requestClose();
        return;
      }
      if (item.kind === 'mail') {
        if (onOpenMail && item.mailProvider && item.mailMessageId) {
          onOpenMail({ provider: item.mailProvider, messageId: item.mailMessageId });
        } else if (item.url) {
          openLink(item.url, forceOpenCase ?? openCase);
        }
        requestClose();
        return;
      }
      if (
        item.kind === 'bookmark' ||
        item.kind === 'library' ||
        item.kind === 'browser_bookmark' ||
        item.kind === 'browser_history'
      ) {
        if (item.url) {
          recordUsage(buildUrlUsageKey(item.url));
          openLink(item.url, forceOpenCase ?? openCase);
        } else if (item.screenId) {
          setActiveScreen(item.screenId);
        }
        requestClose();
        return;
      }
      if (item.kind === 'folder' && item.itemId) {
        recordUsage(buildFolderUsageKey(item.itemId));
        if (onOpenFolder) {
          onOpenFolder(item.screenId ? 'grid' : 'dock', item.itemId, item.screenId);
        } else if (item.screenId) {
          setActiveScreen(item.screenId);
        }
        requestClose();
        return;
      }
      if (item.kind === 'widget' && item.screenId) {
        setActiveScreen(item.screenId);
        requestClose();
      }
    },
    [
      addSearchHistory,
      lang,
      onOpenAiChat,
      onOpenCalendar,
      onOpenFolder,
      onOpenHabits,
      onOpenNote,
      onOpenTodo,
      onOpenWeather,
      onOpenMail,
      openCase,
      recordUsage,
      requestClose,
      setActiveScreen,
      showToast,
      t.desktopSearchCopiedToast,
    ]
  );

  const handleItemContextMenu = useCallback(
    (e: React.MouseEvent, item: DesktopSearchResult, idx: number) => {
      e.preventDefault();
      e.stopPropagation();
      selectionSourceRef.current = 'pointer';
      setActiveIndex(idx);
      setContextMenu({ x: e.clientX, y: e.clientY, item });
    },
    []
  );

  const buildContextMenuEntries = useCallback(
    (item: DesktopSearchResult): ContextMenuEntry[] => {
      const copyText = (value: string) => {
        if (navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(value);
        }
        showToast({
          message: t.desktopSearchCopiedToast.replace('{value}', value),
        });
      };

      if (item.kind === 'calc') {
        return [
          {
            key: 'copy-result',
            label: t.desktopSearchMenuCopyResult,
            onClick: () => {
              if (item.calcValue) copyText(item.calcValue);
            },
          },
          {
            key: 'copy-expr',
            label: t.desktopSearchMenuCopyExpr,
            onClick: () => {
              if (item.calcExpression) copyText(item.calcExpression);
            },
          },
        ];
      }

      if (item.kind === 'web' || item.kind === 'recent_search') {
        const entries: ContextMenuEntry[] = [
          {
            key: 'search',
            label: t.desktopSearchButton,
            onClick: () => executeResult(item, 'current'),
          },
          {
            key: 'search-new-tab',
            label: t.desktopSearchMenuOpenNewTabSearch,
            onClick: () => executeResult(item, 'newTab'),
          },
          { key: 'sep-1', separator: true },
          {
            key: 'copy-query',
            label: t.desktopSearchMenuCopyQuery,
            onClick: () => {
              if (item.query) copyText(item.query);
            },
          },
        ];
        if (item.kind === 'recent_search' && item.query) {
          entries.push({
            key: 'remove',
            label: t.removeSearchHistoryItem,
            danger: true,
            onClick: () => removeSearchHistory(item.query!),
          });
        }
        return entries;
      }

      if (item.url) {
        const entries: ContextMenuEntry[] = [
          {
            key: 'open',
            label: t.appLibraryMenuOpenApp,
            onClick: () => executeResult(item, openCase),
          },
          {
            key: 'open-new-tab',
            label: t.appLibraryMenuOpenNewTab,
            onClick: () => executeResult(item, 'newTab'),
          },
          { key: 'sep-1', separator: true },
          {
            key: 'copy-url',
            label: t.desktopSearchMenuCopyUrl,
            onClick: () => copyText(item.url!),
          },
        ];
        if (item.kind === 'library' && item.bookmark) {
          entries.push({
            key: 'add-to-desktop',
            label: t.desktopSearchAddToDesktop,
            onClick: () => {
              const added = addItemToActiveScreen(item.bookmark!, 1, 1);
              if (added) {
                showToast({
                  message: t.desktopSearchAddedToast.replace('{name}', item.title),
                });
              }
            },
          });
        }
        return entries;
      }

      return [
        {
          key: 'open',
          label: t.appLibraryMenuOpenApp,
          onClick: () => executeResult(item),
        },
      ];
    },
    [
      addItemToActiveScreen,
      executeResult,
      openCase,
      removeSearchHistory,
      showToast,
      t.appLibraryMenuOpenApp,
      t.appLibraryMenuOpenNewTab,
      t.desktopSearchAddToDesktop,
      t.desktopSearchAddedToast,
      t.desktopSearchButton,
      t.desktopSearchCopiedToast,
      t.desktopSearchMenuCopyExpr,
      t.desktopSearchMenuCopyQuery,
      t.desktopSearchMenuCopyResult,
      t.desktopSearchMenuCopyUrl,
      t.desktopSearchMenuOpenNewTabSearch,
      t.removeSearchHistoryItem,
    ]
  );

  const handleAddLibraryToDesktop = useCallback(
    (e: React.MouseEvent, item: DesktopSearchResult) => {
      e.stopPropagation();
      if (!item.bookmark) return;
      const added = addItemToActiveScreen(item.bookmark, 1, 1);
      if (added) {
        showToast({
          message: t.desktopSearchAddedToast.replace('{name}', item.title),
        });
      }
    },
    [addItemToActiveScreen, showToast, t.desktopSearchAddedToast]
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        requestClose();
        return;
      }
      const gridCount = !hasQuery ? suggestionResults.length : 0;
      if (e.key === 'ArrowRight' && gridCount > 0 && activeIndex < gridCount) {
        if (query.length === 0) {
          e.preventDefault();
          selectionSourceRef.current = 'keyboard';
          setActiveIndex((prev) => (prev < 0 ? 0 : Math.min(gridCount - 1, prev + 1)));
          return;
        }
      }
      if (e.key === 'ArrowLeft' && gridCount > 0 && activeIndex >= 0 && activeIndex < gridCount) {
        if (query.length === 0) {
          e.preventDefault();
          selectionSourceRef.current = 'keyboard';
          setActiveIndex((prev) => Math.max(0, prev - 1));
          return;
        }
      }
      if (e.key === 'ArrowDown') {
        if (flatResults.length === 0) return;
        e.preventDefault();
        selectionSourceRef.current = 'keyboard';
        if (activeIndex < 0) {
          setActiveIndex(0);
        } else if (gridCount > 0 && activeIndex < gridCount) {
          const nextInGrid = activeIndex + SUGGESTION_GRID_COLS;
          setActiveIndex(nextInGrid < gridCount ? nextInGrid : gridCount < flatResults.length ? gridCount : activeIndex);
        } else {
          setActiveIndex((prev) => (prev + 1) % flatResults.length);
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        if (flatResults.length === 0) return;
        e.preventDefault();
        selectionSourceRef.current = 'keyboard';
        if (activeIndex < 0) {
          setActiveIndex(flatResults.length - 1);
        } else if (gridCount > 0 && activeIndex < gridCount) {
          const prevInGrid = activeIndex - SUGGESTION_GRID_COLS;
          if (prevInGrid >= 0) {
            setActiveIndex(prevInGrid);
          }
        } else if (gridCount > 0 && activeIndex === gridCount) {
          setActiveIndex(Math.max(0, gridCount - 1));
        } else {
          setActiveIndex((prev) => (prev - 1 + flatResults.length) % flatResults.length);
        }
        return;
      }
      if (e.key === 'Enter') {
        const picked = flatResults[activeIndex];
        if (!picked) return;
        e.preventDefault();
        executeResult(picked, e.metaKey || e.ctrlKey ? 'newTab' : undefined);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, hasQuery, query.length, suggestionResults.length, flatResults, activeIndex, executeResult, requestClose]);

  if (!rendered) return null;

  const hasLocalMatches =
    Boolean(calcResult) ||
    desktopResults.length > 0 ||
    libraryResults.length > 0 ||
    noteResults.length > 0 ||
    todoResults.length > 0 ||
    calendarResults.length > 0 ||
    habitResults.length > 0 ||
    aiChatResults.length > 0 ||
    weatherResults.length > 0 ||
    mailResults.length > 0 ||
    browserBookmarks.length > 0 ||
    browserHistory.length > 0;
  let runningIdx = 0;

  const renderSuggestionsGrid = (items: DesktopSearchResult[]) => {
    if (items.length === 0) return null;
    return (
      <div className="mb-2">
        <div
          data-search-stagger-item="true"
          className={`px-3 pb-1.5 pt-1 text-[11px] font-semibold tracking-wide ${
            systemDark ? 'text-white/45' : 'text-[#8e8e93]'
          }`}
        >
          {t.desktopSearchGroupSuggestions}
        </div>
        <div className="grid grid-cols-4 gap-1.5 px-1.5">
          {items.map((item) => {
            const idx = runningIdx;
            runningIdx += 1;
            const isActive = idx === activeIndex;
            return (
              <div
                key={item.id}
                data-search-stagger-item="true"
                ref={(el) => {
                  if (el) itemRefs.current.set(idx, el);
                  else itemRefs.current.delete(idx);
                }}
                role="option"
                aria-selected={isActive}
                onMouseMove={() => {
                  if (activeIndex !== idx) {
                    selectionSourceRef.current = 'pointer';
                    setActiveIndex(idx);
                  }
                }}
                onMouseLeave={() => {
                  if (selectionSourceRef.current === 'pointer') {
                    setActiveIndex(-1);
                  }
                }}
                onClick={() => executeResult(item)}
                onContextMenu={(e) => handleItemContextMenu(e, item, idx)}
                className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-[14px] px-2 py-2.5 transition-colors ${
                  isActive
                    ? systemDark
                      ? 'bg-[#0a84ff]/85 text-white'
                      : 'bg-[#007aff] text-white'
                    : systemDark
                      ? 'text-white/90 hover:bg-white/8'
                      : 'text-[#1c1c1e] hover:bg-black/[0.045]'
                }`}
              >
                <ResultIcon item={item} systemDark={systemDark} size="lg" isActive={isActive} />
                <span className="w-full truncate text-center text-[11.5px] font-medium leading-tight">
                  {item.title}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderSection = (
    title: string,
    items: DesktopSearchResult[],
    options?: {
      headerAction?: React.ReactNode;
      onRemoveItem?: (item: DesktopSearchResult) => void;
    }
  ) => {
    if (items.length === 0) return null;
    return (
      <div className="mb-2 last:mb-0">
        <div
          data-search-stagger-item="true"
          className={`flex items-center justify-between px-3 pb-1 pt-2 text-[11px] font-semibold tracking-wide ${
            systemDark ? 'text-white/45' : 'text-[#8e8e93]'
          }`}
        >
          <span>{title}</span>
          {options?.headerAction}
        </div>
        {items.map((item) => {
          const idx = runningIdx;
          runningIdx += 1;
          const isActive = idx === activeIndex;
          return (
            <div
              key={item.id}
              data-search-stagger-item="true"
              ref={(el) => {
                if (el) itemRefs.current.set(idx, el);
                else itemRefs.current.delete(idx);
              }}
              role="option"
              aria-selected={isActive}
              onMouseMove={() => {
                if (activeIndex !== idx) {
                  selectionSourceRef.current = 'pointer';
                  setActiveIndex(idx);
                }
              }}
              onMouseLeave={() => {
                if (selectionSourceRef.current === 'pointer') {
                  setActiveIndex(-1);
                }
              }}
              onClick={() => executeResult(item)}
              onContextMenu={(e) => handleItemContextMenu(e, item, idx)}
              className={`group flex cursor-pointer items-center gap-3 rounded-[12px] px-2.5 py-2 transition-colors ${
                isActive
                  ? systemDark
                    ? 'bg-[#0a84ff]/85 text-white'
                    : 'bg-[#007aff] text-white'
                  : systemDark
                    ? 'text-white/92 hover:bg-white/8'
                    : 'text-[#1c1c1e] hover:bg-black/[0.045]'
              }`}
            >
              <ResultIcon item={item} systemDark={systemDark} isActive={isActive} />
              <div className="min-w-0 flex-1">
                <div
                  className={`truncate font-medium leading-tight ${
                    item.kind === 'calc' ? 'text-[17px] tabular-nums' : 'text-[13.5px]'
                  }`}
                >
                  {item.title}
                </div>
                <div
                  className={`mt-0.5 truncate text-[11.5px] leading-tight ${
                    isActive
                      ? 'text-white/80'
                      : systemDark
                        ? 'text-white/48'
                        : 'text-[#8e8e93]'
                  }`}
                >
                  {item.subtitle}
                </div>
              </div>
              {options?.onRemoveItem ? (
                <button
                  type="button"
                  title={t.removeSearchHistoryItem}
                  aria-label={t.removeSearchHistoryItem}
                  onClick={(e) => {
                    e.stopPropagation();
                    options.onRemoveItem?.(item);
                  }}
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full opacity-0 transition group-hover:opacity-100 cursor-pointer ${
                    isActive
                      ? 'bg-white/20 text-white hover:bg-white/30 opacity-100'
                      : systemDark
                        ? 'bg-white/10 text-white/75 hover:bg-white/18'
                        : 'bg-black/[0.06] text-[#1c1c1e]/70 hover:bg-black/[0.12]'
                  }`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : item.kind === 'library' && item.bookmark ? (
                <button
                  type="button"
                  title={t.desktopSearchAddToDesktop}
                  aria-label={t.desktopSearchAddToDesktop}
                  onClick={(e) => handleAddLibraryToDesktop(e, item)}
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                    isActive
                      ? 'bg-white/22 text-white hover:bg-white/32'
                      : systemDark
                        ? 'bg-white/10 text-white/75 hover:bg-white/18 hover:text-white'
                        : 'bg-black/[0.06] text-[#1c1c1e]/70 hover:bg-black/[0.12]'
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              ) : (
                <ArrowUpRight
                  className={`h-4 w-4 shrink-0 transition-opacity ${
                    isActive ? 'opacity-90' : 'opacity-0 group-hover:opacity-55'
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return createPortal(
    <div
      ref={backdropRef}
      data-desktop-search-overlay="true"
      onMouseDown={requestClose}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{ fontFamily: MAC_SYSTEM_FONT }}
      className={`fixed inset-0 z-[12000] flex items-start justify-center bg-black/20 pt-[14vh] backdrop-blur-[10px] px-4 ${
        isClosing ? 'pointer-events-none' : ''
      }`}
    >
      <div
        ref={shellRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0"
      />
      <div
        ref={glassRef}
        aria-hidden="true"
        data-theme={systemDark ? 'dark' : 'light'}
        style={{
          backdropFilter: 'blur(24px) saturate(190%)',
          WebkitBackdropFilter: 'blur(24px) saturate(190%)',
        }}
        className="mac-modal-glass pointer-events-none fixed left-0 top-0"
      />
      <div
        ref={surfaceRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0"
      />
      <div
        ref={borderRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-20"
      />

      <div
        ref={panelRef}
        onMouseDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          if (e.target !== inputRef.current) {
            e.preventDefault();
          }
          e.stopPropagation();
        }}
        className="relative z-10 w-full max-w-[580px] overflow-hidden"
      >
        <div
          ref={capsuleProxyRef}
          aria-hidden="true"
          style={{ opacity: 0, visibility: 'hidden' }}
          className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-center gap-1 whitespace-nowrap text-[11.5px] font-medium text-white select-none"
        >
          <Search className="h-3 w-3 shrink-0 opacity-95" />
          <span>{t.desktopSearchButton}</span>
        </div>

        <div ref={contentRef} className="flex flex-col">
          <div
            ref={headerRef}
            className="relative flex items-center gap-3 px-4 py-3.5"
          >
            <Search
              className={`h-5 w-5 shrink-0 ${
                systemDark ? 'text-white/55' : 'text-[#6c6c70]'
              }`}
            />
            <input
              ref={inputRef}
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.desktopSearchPlaceholder}
              aria-label={t.desktopSearchPlaceholder}
              className={`min-w-0 flex-1 bg-transparent text-[16px] font-medium outline-none ${
                systemDark
                  ? 'text-white placeholder:text-white/38'
                  : 'text-[#1c1c1e] placeholder:text-[#8e8e93]'
              }`}
            />
            {hasQuery && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                aria-label={t.cancel}
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                  systemDark
                    ? 'bg-white/12 text-white/75 hover:bg-white/20 hover:text-white'
                    : 'bg-black/[0.07] text-[#6c6c70] hover:bg-black/[0.12]'
                }`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <div
              ref={headerDividerRef}
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-0 bottom-0 h-px ${
                systemDark ? 'bg-white/10' : 'bg-black/[0.08]'
              }`}
            />
          </div>

          <div ref={bodyRef} className="flex flex-col">
            <div
              ref={listRef}
              role="listbox"
              onMouseLeave={() => {
                if (selectionSourceRef.current === 'pointer') {
                  setActiveIndex(-1);
                }
              }}
              className="max-h-[min(56vh,420px)] overflow-y-auto px-2 py-2"
            >
              {!hasQuery ? (
                <>
                  {renderSuggestionsGrid(suggestionResults)}
                  {renderSection(t.desktopSearchGroupRecentSearches, recentSearchResults, {
                    headerAction: (
                      <button
                        type="button"
                        onClick={() => clearSearchHistory()}
                        className={`text-[11px] font-medium transition cursor-pointer ${
                          systemDark ? 'text-[#64d2ff] hover:text-white' : 'text-[#007aff] hover:opacity-75'
                        }`}
                      >
                        {t.clearSearchHistory}
                      </button>
                    ),
                    onRemoveItem: (item) => {
                      if (item.query) removeSearchHistory(item.query);
                    },
                  })}
                </>
              ) : (
                <>
                  {!hasLocalMatches && (
                    <div
                      className={`px-3 py-2 text-[12px] ${
                        systemDark ? 'text-white/50' : 'text-[#8e8e93]'
                      }`}
                    >
                      {t.desktopSearchEmptyHint}
                    </div>
                  )}
                  {calcResult && renderSection(t.desktopSearchGroupCalculator, [calcResult])}
                  {renderSection(t.desktopSearchGroupDesktop, desktopResults)}
                  {renderSection(t.desktopSearchGroupLibrary, libraryResults)}
                  {renderSection(t.desktopSearchGroupNotes, noteResults)}
                  {renderSection(t.desktopSearchGroupTodos, todoResults)}
                  {renderSection(t.desktopSearchGroupCalendar, calendarResults)}
                  {renderSection(t.desktopSearchGroupHabits, habitResults)}
                  {renderSection(t.desktopSearchGroupAiChats, aiChatResults)}
                  {renderSection(t.desktopSearchGroupWeather, weatherResults)}
                  {renderSection(t.desktopSearchGroupMail, mailResults)}
                  {renderSection(t.desktopSearchGroupBrowserBookmarks, browserBookmarks)}
                  {renderSection(t.desktopSearchGroupBrowserHistory, browserHistory)}
                  {webResult && renderSection(t.desktopSearchGroupWeb, [webResult])}
                </>
              )}
            </div>

            <div
              className={`flex items-center justify-between border-t px-4 py-2 text-[11px] ${
                systemDark
                  ? 'border-white/10 text-white/42'
                  : 'border-black/[0.06] text-[#8e8e93]'
              }`}
            >
              <span>{t.desktopSearchShortcutHint}</span>
              <span className="font-medium">/</span>
            </div>
          </div>
        </div>
      </div>
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          isDark={systemDark}
          entries={buildContextMenuEntries(contextMenu.item)}
          zIndex={12100}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>,
    document.body
  );
};
