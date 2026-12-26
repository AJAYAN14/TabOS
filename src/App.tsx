import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
  type DropAnimationFunction,
} from '@dnd-kit/core';
import { Plus } from 'lucide-react';
import { DOCK_MAX_LENGTH, useAppStore } from './store/useAppStore';
import { initSyncBridge } from './services/sync/storeBridge';
import { useNextWallpaper } from './hooks/useNextWallpaper';
import {
  DND_MODIFIERS,
  SquircleBorderOverlay,
  SquircleClipBox,
  buildSearchOriginKey,
  buildSpringDropKeyframes,
  clampVelocity,
  resolveWidgetDisplayLabel,
  type DropMeta,
  type PointerSample,
  type WidgetTargetRef,
} from './components/desktop/desktopDndUtils';
import { useT } from './i18n';
import { useSystemDark } from './hooks/useSystemDark';
import { BackgroundLayer } from './components/desktop/BackgroundLayer';
import { ScreenSwitcher } from './components/desktop/ScreenSwitcher';
import { ScreenGrid } from './components/desktop/ScreenGrid';
import { MobileScreenFlow } from './components/desktop/MobileScreenFlow';
import { Dock } from './components/desktop/Dock';
import { DesktopContextMenu } from './components/desktop/DesktopContextMenu';
import { WidgetContextMenu } from './components/desktop/WidgetContextMenu';
import { ScreenSaverOverlay } from './components/desktop/ScreenSaverOverlay';
import { AiPetCompanion } from './components/desktop/AiPetCompanion';
import { ToastContainer } from './components/ui/ToastContainer';
import {
  getScreenItemLabel,
  removeScreenItemWithUndo,
  removeScreenWithUndo,
  unstackWidgetWithUndo,
} from './utils/undoableDesktop';
import { MAC_SYSTEM_FONT, MAC_WIDGET_RADIUS_CLASS } from './components/widgets/widgetTheme';
import { BookmarkWidget } from './components/widgets/BookmarkWidget';
import { FolderWidget } from './components/widgets/FolderWidget';
import {
  getSearchOriginElement,
  getUnscaledElementOriginRect,
  primeRecentOriginRect,
  type OriginRect,
} from './utils/originRect';
import { ClockWidget } from './components/widgets/ClockWidget';
import { SearchWidget, type SearchOriginRect } from './components/widgets/SearchWidget';
import { SearchWidgetModal } from './components/modals/SearchWidgetModal';
import { FolderModal } from './components/modals/FolderModal';
import { TodoWidget } from './components/widgets/TodoWidget';
import { NotepadWidget } from './components/widgets/NotepadWidget';
import { HabitsWidget } from './components/widgets/HabitsWidget';
import { CountdownWidget } from './components/widgets/CountdownWidget';
import { WeatherWidget } from './components/widgets/WeatherWidget';
import { CalendarWidget } from './components/widgets/CalendarWidget';
import { useGridMetrics } from './hooks/useGridMetrics';
import { useGlobalDesktopEffects } from './hooks/useGlobalDesktopEffects';
import { useViewportMode } from './hooks/useViewportMode';
import {
  prefersReducedMotion,
  rubberBand,
  stepSpring,
  type SpringState,
} from './utils/spring';
import {
  GRID_COLS,
  GRID_ROWS,
  canStackWidgets,
  findStackLimitCandidate,
  findStackMergeCandidate,
  resolveGridInsert,
  resolveGridMove,
} from './engine/grid';
import type {
  BookmarkData,
  BookmarkFolderWidgetData,
  CalculatorWidgetData,
  CalendarWidgetData,
  ClockData,
  CountdownWidgetData,
  DockItem,
  FolderData,
  NotepadWidgetData,
  RssWidgetData,
  ScreenItem,
  SearchData,
  ShortcutsWidgetData,
  StackChildWidgetData,
  TodoWidgetData,
  TranslateWidgetData,
  WeatherWidgetData,
  WidgetData,
  WidgetStackData,
} from './types';

import { AddWidgetModal } from './components/modals/AddWidgetModal';
import {
  WidgetGalleryPanel,
  type WidgetReplaceTarget,
} from './components/modals/WidgetGalleryPanel';
import { BookmarkEditModal } from './components/modals/BookmarkEditModal';
import { SettingsModal, type SettingsTab } from './components/modals/SettingsModal';
import { TodoModal } from './components/modals/TodoModal';
import { NotepadModal } from './components/modals/NotepadModal';
import { HabitsModal } from './components/modals/HabitsModal';
import { CountdownModal } from './components/modals/CountdownModal';
import { WeatherModal } from './components/modals/WeatherModal';
import { CalendarModal } from './components/modals/CalendarModal';
import { ClockWidgetModal } from './components/modals/ClockWidgetModal';
import { ShortcutsModal } from './components/modals/ShortcutsModal';
import { RssModal } from './components/modals/RssModal';
import { TranslateModal } from './components/modals/TranslateModal';
import { AiAssistantModal } from './components/modals/AiAssistantModal';
import { CalculatorModal } from './components/modals/CalculatorModal';
import { BookmarkFolderModal } from './components/modals/BookmarkFolderModal';
import { WidgetStackModal } from './components/modals/WidgetStackModal';
import { WidgetAppearanceModal } from './components/modals/WidgetAppearanceModal';
import { HistoryWidget } from './components/widgets/HistoryWidget';
import { ScreenTimeWidget } from './components/widgets/ScreenTimeWidget';
import { ShortcutsWidget } from './components/widgets/ShortcutsWidget';
import { CalculatorWidget } from './components/widgets/CalculatorWidget';
import { RssWidget } from './components/widgets/RssWidget';
import { BookmarkFolderWidget } from './components/widgets/BookmarkFolderWidget';
import { DownloadsWidget } from './components/widgets/DownloadsWidget';
import { TranslateWidget } from './components/widgets/TranslateWidget';
import { AiAssistantWidget } from './components/widgets/AiAssistantWidget';
import { WidgetStack } from './components/widgets/WidgetStack';

export const App: React.FC = () => {
  const t = useT();
  const hydrated = useAppStore((s) => s.hydrated);
  const hydrate = useAppStore((s) => s.hydrate);
  const screens = useAppStore((s) => s.screens);
  const activeScreenId = useAppStore((s) => s.activeScreenId);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const addScreen = useAppStore((s) => s.addScreen);
  const dock = useAppStore((s) => s.dock);
  const settings = useAppStore((s) => s.settings);
  const editMode = useAppStore((s) => s.editMode);
  const setEditMode = useAppStore((s) => s.setEditMode);
  const systemDark = useSystemDark();
  const openModalCount = useAppStore((s) => s.openModalCount);
  const screensaverActive = useAppStore((s) => s.screensaverActive);
  const setScreensaverActive = useAppStore((s) => s.setScreensaverActive);
  const commitGridLayout = useAppStore((s) => s.commitGridLayout);
  const mergeBookmarkIntoTarget = useAppStore((s) => s.mergeBookmarkIntoTarget);
  const mergeWidgetsIntoStack = useAppStore((s) => s.mergeWidgetsIntoStack);
  const mergeWidgetsIntoStackAcrossScreens = useAppStore(
    (s) => s.mergeWidgetsIntoStackAcrossScreens
  );
  const releaseStackChildToScreen = useAppStore((s) => s.releaseStackChildToScreen);
  const setStackActiveIndex = useAppStore((s) => s.setStackActiveIndex);
  const moveScreenItemToScreen = useAppStore((s) => s.moveScreenItemToScreen);
  const moveScreenItemToDock = useAppStore((s) => s.moveScreenItemToDock);
  const reorderDock = useAppStore((s) => s.reorderDock);
  const reorderDockToIndex = useAppStore((s) => s.reorderDockToIndex);
  const moveDockItemToScreen = useAppStore((s) => s.moveDockItemToScreen);
  const updateDockBookmark = useAppStore((s) => s.updateDockBookmark);
  const updateScreenItem = useAppStore((s) => s.updateScreenItem);
  const syncWeatherWidgets = useAppStore((s) => s.syncWeatherWidgets);
  const syncWidgetsByType = useAppStore((s) => s.syncWidgetsByType);
  const resizeScreenItem = useAppStore((s) => s.resizeScreenItem);
  const { cellSize, gap, dockItemSize } = useGridMetrics();
  const viewportMode = useViewportMode();

  const [screenRenameRequest, setScreenRenameRequest] = useState<{
    screenId: string;
    nonce: number;
  } | null>(null);
  const [previewLayout, setPreviewLayout] = useState<ScreenItem[] | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState<string | null>(null);
  const [mergeTargetKind, setMergeTargetKind] = useState<'folder' | 'stack' | null>(null);
  const [dragHint, setDragHint] = useState<string | null>(null);
  const [dockInsertIndex, setDockInsertIndex] = useState<number | null>(null);
  const [activeDrag, setActiveDrag] = useState<
    | { kind: 'grid-item'; item: ScreenItem }
    | { kind: 'dock-item'; item: DockItem }
    | null
  >(null);

  useEffect(() => {
    const dragging = Boolean(activeDrag);
    document.body.classList.toggle('tabos-dragging', dragging);
    return () => {
      document.body.classList.remove('tabos-dragging');
    };
  }, [activeDrag]);

  const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dwellCandidateRef = useRef<string | null>(null);
  const gridMoveDwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gridMoveCandidateRef = useRef<{
    screenId: string;
    itemId: string;
    targetX: number;
    targetY: number;
  } | null>(null);
  const edgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const edgeDirRef = useRef<'left' | 'right' | null>(null);
  const dragSourceScreenIdRef = useRef<string | null>(null);
  const edgeCreatedScreenIdsRef = useRef<Set<string>>(new Set());
  const dragHintRef = useRef<string | null>(null);
  const latestPreviewRef = useRef<ScreenItem[] | null>(null);
  const mergeTargetRef = useRef<string | null>(null);
  const mergeKindRef = useRef<'folder' | 'stack' | null>(null);
  const dockInsertIndexRef = useRef<number | null>(null);
  const dockPreviewKeyRef = useRef<string | null>(null);
  const gridPreviewKeyRef = useRef<string | null>(null);
  const pointerHistoryRef = useRef<PointerSample[]>([]);
  const lastDropMetaRef = useRef<DropMeta | null>(null);
  const activeDropCleanupRef = useRef<(() => void) | null>(null);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalClosing, setAddModalClosing] = useState(false);
  const openAddLibraryModal = useCallback(() => {
    setAddModalClosing(false);
    setAddModalOpen(true);
  }, []);
  const [widgetGalleryOpen, setWidgetGalleryOpen] = useState(false);
  const [replaceWidgetTarget, setReplaceWidgetTarget] = useState<WidgetReplaceTarget | null>(null);
  const prevEditModeRef = useRef(editMode);
  useEffect(() => {
    if (prevEditModeRef.current && !editMode) {
      setWidgetGalleryOpen(false);
      setReplaceWidgetTarget(null);
    }
    prevEditModeRef.current = editMode;
  }, [editMode]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab | undefined>(undefined);
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [widgetContextMenu, setWidgetContextMenu] = useState<{
    screenId: string;
    itemId: string;
    x: number;
    y: number;
  } | null>(null);
  const [activeTodoModal, setActiveTodoModal] = useState<WidgetTargetRef | null>(null);
  const [notepadModalOpen, setNotepadModalOpen] = useState(false);
  const [activeNotepadWidgetId, setActiveNotepadWidgetId] = useState<WidgetTargetRef | null>(null);
  const [habitsModalOpen, setHabitsModalOpen] = useState(false);
  const [activeClockModal, setActiveClockModal] = useState<WidgetTargetRef | null>(null);

  const [openFolderState, setOpenFolderState] = useState<{
    location: 'grid' | 'dock';
    id: string;
    originKey: string;
    originRect: OriginRect | null;
  } | null>(null);
  const [folderClosing, setFolderClosing] = useState(false);

  const [editingBookmark, setEditingBookmark] = useState<
    | { location: 'grid'; screenId: string; itemId: string; data: BookmarkData }
    | { location: 'dock'; dockId: string; data: BookmarkData }
    | null
  >(null);

  const [activeSearchModal, setActiveSearchModal] = useState<
    (WidgetTargetRef & { originKey?: string; originRect?: SearchOriginRect | null }) | null
  >(null);

  const [activeCountdownModal, setActiveCountdownModal] = useState<WidgetTargetRef | null>(null);

  const [activeWeatherModal, setActiveWeatherModal] = useState<WidgetTargetRef | null>(null);

  const [activeCalendarModal, setActiveCalendarModal] = useState<WidgetTargetRef | null>(null);
  const [activeShortcutsModal, setActiveShortcutsModal] = useState<WidgetTargetRef | null>(null);
  const [activeRssModal, setActiveRssModal] = useState<WidgetTargetRef | null>(null);
  const [activeTranslateModal, setActiveTranslateModal] = useState<WidgetTargetRef | null>(null);
  const [aiAssistantOpen, setAiAssistantOpen] = useState(false);
  const [aiInitialPrompt, setAiInitialPrompt] = useState<string>('');
  const [aiInitialDraftOnly, setAiInitialDraftOnly] = useState(false);

  const openAiAssistant = useCallback(
    (prompt?: string, options?: { draftOnly?: boolean }) => {
      if (prompt) {
        setAiInitialPrompt(prompt);
        setAiInitialDraftOnly(Boolean(options?.draftOnly));
      } else {
        setAiInitialPrompt('');
        setAiInitialDraftOnly(false);
      }
      setAiAssistantOpen(true);
    },
    []
  );

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        if (screensaverActive) return;
        e.preventDefault();
        if (aiAssistantOpen) {
          setAiAssistantOpen(false);
        } else if (openModalCount === 0) {
          setAiAssistantOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [aiAssistantOpen, openModalCount, screensaverActive]);
  const [activeCalculatorModal, setActiveCalculatorModal] = useState<WidgetTargetRef | null>(null);
  const [activeBookmarkFolderModal, setActiveBookmarkFolderModal] =
    useState<WidgetTargetRef | null>(null);
  const [activeStackModal, setActiveStackModal] = useState<{
    screenId: string;
    itemId: string;
  } | null>(null);
  const [activeAppearanceModal, setActiveAppearanceModal] = useState<{
    screenId: string;
    itemId: string;
    stackChildIndex?: number;
  } | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const screenTrackRef = useRef<HTMLDivElement>(null);
  const screenSpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const screenTargetRef = useRef(0);
  const screenRafRef = useRef<number | null>(null);
  const screenLastTimeRef = useRef(0);
  const screenInitializedRef = useRef(false);
  const edgePressRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const handleNextWallpaper = useNextWallpaper();

  const resetViewportScroll = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    if (vp.scrollLeft !== 0) vp.scrollLeft = 0;
    if (vp.scrollTop !== 0) vp.scrollTop = 0;
  }, []);

  useEffect(() => {
    hydrate();
    void initSyncBridge();
  }, [hydrate]);

  useEffect(() => {
    return () => {
      if (screenRafRef.current !== null) {
        cancelAnimationFrame(screenRafRef.current);
        screenRafRef.current = null;
      }
    };
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    })
  );

  const dockPriorityCollision: CollisionDetection = (args) => {
    const hits = pointerWithin(args);
    if (hits.length === 0) return [];
    const dockSlot = hits.find(
      (h) => h.data?.droppableContainer?.data?.current?.kind === 'dock-slot'
    );
    if (dockSlot) return [dockSlot];
    const dockZone = hits.find(
      (h) => h.data?.droppableContainer?.data?.current?.kind === 'dock'
    );
    if (dockZone) return [dockZone];
    return hits;
  };

  const activeIdx = Math.max(
    0,
    screens.findIndex((sc) => sc.id === activeScreenId)
  );
  const activeScreen = screens[activeIdx] ?? screens[0];

  useLayoutEffect(() => {
    if (!hydrated) return;
    resetViewportScroll();
    const trackEl = screenTrackRef.current;
    screenTargetRef.current = activeIdx;
    if (!trackEl) return;

    if (!screenInitializedRef.current || prefersReducedMotion()) {
      screenInitializedRef.current = true;
      if (screenRafRef.current !== null) {
        cancelAnimationFrame(screenRafRef.current);
        screenRafRef.current = null;
      }
      screenSpringRef.current = { value: activeIdx, velocity: 0 };
      trackEl.style.transform = `translate3d(-${activeIdx * 100}%, 0, 0)`;
      return;
    }

    if (screenRafRef.current !== null) return;

    if (Math.abs(screenSpringRef.current.value - activeIdx) < 0.0008) {
      screenSpringRef.current = { value: activeIdx, velocity: 0 };
      trackEl.style.transform = `translate3d(-${activeIdx * 100}%, 0, 0)`;
      return;
    }

    screenLastTimeRef.current = performance.now();
    const tick = (now: number) => {
      const el = screenTrackRef.current;
      if (!el) {
        screenRafRef.current = null;
        return;
      }
      const rawDt = Math.min(0.05, Math.max(0.001, (now - screenLastTimeRef.current) / 1000));
      screenLastTimeRef.current = now;
      const target = screenTargetRef.current;
      // 高帧率/卡顿帧统一按 <=1/120s 子步积分，保证切屏弹簧数值稳定
      const subSteps = Math.max(1, Math.ceil(rawDt / (1 / 120)));
      const subDt = rawDt / subSteps;
      let next = screenSpringRef.current;
      for (let i = 0; i < subSteps; i++) {
        next = stepSpring(next, target, subDt, 0.34, 0.94);
      }

      if (Math.abs(next.value - target) < 0.0008 && Math.abs(next.velocity) < 0.004) {
        screenSpringRef.current = { value: target, velocity: 0 };
        el.style.transform = `translate3d(-${target * 100}%, 0, 0)`;
        resetViewportScroll();
        screenRafRef.current = null;
        return;
      }

      screenSpringRef.current = next;
      el.style.transform = `translate3d(-${(next.value * 100).toFixed(4)}%, 0, 0)`;
      screenRafRef.current = requestAnimationFrame(tick);
    };

    screenRafRef.current = requestAnimationFrame(tick);
  }, [activeIdx, hydrated, screens.length, resetViewportScroll]);

  const triggerScreenBounce = useCallback((dir: 'prev' | 'next') => {
    if (prefersReducedMotion()) return;
    const el = screenTrackRef.current;
    if (!el) return;
    const nudge = rubberBand(dir === 'prev' ? -0.14 : 0.14, 0.08);
    screenSpringRef.current = {
      value: screenTargetRef.current + nudge,
      velocity: dir === 'prev' ? -0.32 : 0.32,
    };
    if (screenRafRef.current !== null) return;
    screenLastTimeRef.current = performance.now();
    const tick = (now: number) => {
      const track = screenTrackRef.current;
      if (!track) {
        screenRafRef.current = null;
        return;
      }
      const rawDt = Math.min(0.05, Math.max(0.001, (now - screenLastTimeRef.current) / 1000));
      screenLastTimeRef.current = now;
      const target = screenTargetRef.current;
      const subSteps = Math.max(1, Math.ceil(rawDt / (1 / 120)));
      const subDt = rawDt / subSteps;
      let next = screenSpringRef.current;
      for (let i = 0; i < subSteps; i++) {
        next = stepSpring(next, target, subDt, 0.3, 0.86);
      }
      if (Math.abs(next.value - target) < 0.0008 && Math.abs(next.velocity) < 0.004) {
        screenSpringRef.current = { value: target, velocity: 0 };
        track.style.transform = `translate3d(-${target * 100}%, 0, 0)`;
        screenRafRef.current = null;
        return;
      }
      screenSpringRef.current = next;
      track.style.transform = `translate3d(-${(next.value * 100).toFixed(4)}%, 0, 0)`;
      screenRafRef.current = requestAnimationFrame(tick);
    };
    screenRafRef.current = requestAnimationFrame(tick);
  }, []);

  const handleNavigateEdge = useCallback(
    (dir: 'prev' | 'next') => {
      if (dir === 'prev') {
        if (activeIdx > 0) {
          setActiveScreen(screens[activeIdx - 1].id);
        } else {
          triggerScreenBounce('prev');
        }
      } else if (dir === 'next') {
        if (activeIdx < screens.length - 1) {
          setActiveScreen(screens[activeIdx + 1].id);
        } else {
          triggerScreenBounce('next');
        }
      }
    },
    [activeIdx, screens, setActiveScreen, triggerScreenBounce]
  );

  useGlobalDesktopEffects({
    onEdgeBounce: triggerScreenBounce,
    isDragging: Boolean(activeDrag),
    isContextMenuOpen: Boolean(contextMenuPos || widgetContextMenu),
  });

  const handleViewportPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      edgePressRef.current = null;
      if (
        e.button !== 0 ||
        viewportMode === 'mobile' ||
        editMode ||
        openModalCount > 0 ||
        screensaverActive ||
        activeDrag ||
        contextMenuPos ||
        widgetContextMenu
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.getAttribute('data-screen-background') !== 'true') return;
      edgePressRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    },
    [
      activeDrag,
      contextMenuPos,
      editMode,
      openModalCount,
      screensaverActive,
      viewportMode,
      widgetContextMenu,
    ]
  );

  const handleViewportPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const start = edgePressRef.current;
      edgePressRef.current = null;
      if (
        !start ||
        start.pointerId !== e.pointerId ||
        e.button !== 0 ||
        viewportMode === 'mobile' ||
        editMode ||
        openModalCount > 0 ||
        screensaverActive ||
        activeDrag ||
        contextMenuPos ||
        widgetContextMenu
      ) {
        return;
      }
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 8) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const totalW = GRID_COLS * cellSize + (GRID_COLS - 1) * gap;
      const gridLeft = (rect.width - totalW) / 2;
      const gridRight = gridLeft + totalW;
      const clickX = e.clientX - rect.left;
      if (clickX < gridLeft - 12) {
        handleNavigateEdge('prev');
      } else if (clickX > gridRight + 12) {
        handleNavigateEdge('next');
      }
    },
    [
      activeDrag,
      cellSize,
      contextMenuPos,
      editMode,
      gap,
      handleNavigateEdge,
      openModalCount,
      screensaverActive,
      viewportMode,
      widgetContextMenu,
    ]
  );

  const handleViewportPointerCancel = useCallback(() => {
    edgePressRef.current = null;
  }, []);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    let lastUpdate = 0;
    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastUpdate < 32) return;
      lastUpdate = now;
      const nx = e.clientX / Math.max(1, window.innerWidth) - 0.5;
      const ny = e.clientY / Math.max(1, window.innerHeight) - 0.5;
      const angle = 135 + nx * 36 - ny * 18;
      document.documentElement.style.setProperty('--glass-light-angle', `${angle.toFixed(1)}deg`);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, []);

  const clearDwellTimer = () => {
    if (dwellTimerRef.current) {
      clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
    dwellCandidateRef.current = null;
  };

  const clearGridMoveDwellTimer = () => {
    if (gridMoveDwellTimerRef.current) {
      clearTimeout(gridMoveDwellTimerRef.current);
      gridMoveDwellTimerRef.current = null;
    }
    gridMoveCandidateRef.current = null;
  };

  const clearEdgeTimer = () => {
    if (edgeTimerRef.current) {
      clearTimeout(edgeTimerRef.current);
      edgeTimerRef.current = null;
    }
    edgeDirRef.current = null;
  };

  const computeDockInsertIndex = (
    dragCenterX: number,
    hasActiveSlot: boolean,
    maxIndex = dock.length
  ): number => {
    if (maxIndex <= 0) return 0;
    const listEl = document.getElementById('dock-items-list');
    if (!listEl) return maxIndex;
    const listRect = listEl.getBoundingClientRect();
    const gapPx = parseFloat(getComputedStyle(listEl).columnGap) || 0;
    const step = dockItemSize + gapPx;
    if (step <= 0) return maxIndex;
    const raw = hasActiveSlot
      ? (dragCenterX - listRect.left - dockItemSize / 2) / step
      : (dragCenterX - listRect.left) / step;
    return Math.max(0, Math.min(maxIndex, Math.round(raw)));
  };

  const getGridCellFromRect = (
    screenId: string,
    rect: { left: number; top: number; width: number; height: number } | null | undefined
  ): { x: number; y: number } | undefined => {
    const gridEl = document.getElementById(`screen-grid-${screenId}`);
    const step = cellSize + gap;
    if (!gridEl || !rect || step <= 0) return undefined;
    const gRect = gridEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2 - gRect.left;
    const cy = rect.top + rect.height / 2 - gRect.top;
    return {
      x: Math.max(0, Math.min(GRID_COLS - 1, Math.floor(cx / step))),
      y: Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(cy / step))),
    };
  };

  const cancelActiveDropAnimation = useCallback(() => {
    const cleanup = activeDropCleanupRef.current;
    if (cleanup) {
      activeDropCleanupRef.current = null;
      cleanup();
    }
  }, []);

  useEffect(() => cancelActiveDropAnimation, [cancelActiveDropAnimation]);

  useEffect(() => {
    if (activeDrag?.kind !== 'grid-item') {
      pointerHistoryRef.current = [];
      return;
    }
    const handlePointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      const history = pointerHistoryRef.current;
      history.push({ x: ev.clientX, y: ev.clientY, t: now });
      while (history.length > 0 && now - history[0].t > 100) {
        history.shift();
      }
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
    };
  }, [activeDrag?.kind]);

  const computeReleaseVelocity = useCallback((): { vx: number; vy: number } => {
    const history = pointerHistoryRef.current;
    const now = performance.now();
    if (history.length < 2) return { vx: 0, vy: 0 };
    const last = history[history.length - 1];
    if (now - last.t > 80) return { vx: 0, vy: 0 };
    const first = history[0];
    const dt = (last.t - first.t) / 1000;
    if (dt < 0.008) return { vx: 0, vy: 0 };
    return {
      vx: clampVelocity((last.x - first.x) / dt),
      vy: clampVelocity((last.y - first.y) / dt),
    };
  }, []);

  const dropAnimation = useCallback<DropAnimationFunction>(
    ({ active, dragOverlay, transform }) => {
      const meta = lastDropMetaRef.current;
      lastDropMetaRef.current = null;
      if (!meta || meta.kind !== 'grid-settle' || meta.itemId !== active.id) {
        return;
      }
      if (prefersReducedMotion()) {
        return;
      }

      const gridEl = document.getElementById(`screen-grid-${meta.screenId}`);
      if (!gridEl) return;

      const gRect = gridEl.getBoundingClientRect();
      const step = cellSize + gap;
      const targetWidth = meta.targetPos.w * cellSize + (meta.targetPos.w - 1) * gap;
      const targetHeight = meta.targetPos.h * cellSize + (meta.targetPos.h - 1) * gap;
      const targetCenterX = gRect.left + meta.targetPos.x * step + targetWidth / 2;
      const targetCenterY = gRect.top + meta.targetPos.y * step + targetHeight / 2;

      const currentCenterX = dragOverlay.rect.left + dragOverlay.rect.width / 2;
      const currentCenterY = dragOverlay.rect.top + dragOverlay.rect.height / 2;

      const deltaX = targetCenterX - currentCenterX;
      const deltaY = targetCenterY - currentCenterY;

      if (Math.hypot(deltaX, deltaY) < 0.5 && Math.abs(meta.initialScale - 1) < 0.005) {
        return;
      }

      const finalTranslateX = transform.x + deltaX;
      const finalTranslateY = transform.y + deltaY;
      const { overlayKeyframes, cardKeyframes, durationMs } = buildSpringDropKeyframes(
        -deltaX,
        -deltaY,
        finalTranslateX,
        finalTranslateY,
        meta.velocityX,
        meta.velocityY,
        meta.initialScale
      );

      // 在首帧绘制前隐藏目标格内的原节点，待浮层精确落位完成再同帧切回显现
      const activeNode = active.node;
      const prevOpacity = activeNode.style.opacity;
      activeNode.style.opacity = '0';

      const cardEl = dragOverlay.node.querySelector<HTMLElement>('[data-drag-overlay-card="true"]');
      if (cardEl) {
        cardEl.style.transition = 'box-shadow 220ms cubic-bezier(0.22, 1, 0.36, 1), filter 220ms cubic-bezier(0.22, 1, 0.36, 1)';
        cardEl.style.boxShadow = meta.isSmallIcon
          ? 'none'
          : '0 12px 26px rgba(15, 23, 42, 0.16)';
        cardEl.style.filter = 'none';
      }

      const overlayAnim = dragOverlay.node.animate(overlayKeyframes, {
        duration: durationMs,
        easing: 'linear',
        fill: 'forwards',
      });
      const cardAnim = cardEl?.animate(cardKeyframes, {
        duration: durationMs,
        easing: 'linear',
        fill: 'forwards',
      });

      let finished = false;
      let resolvePromise: (() => void) | null = null;

      const restoreAndFinish = (interrupted: boolean) => {
        if (finished) return;
        finished = true;
        if (activeDropCleanupRef.current === interrupt) {
          activeDropCleanupRef.current = null;
        }
        activeNode.style.opacity = prevOpacity;
        dragOverlay.node.style.visibility = 'hidden';
        if (interrupted) {
          overlayAnim.cancel();
          cardAnim?.cancel();
        }
        resolvePromise?.();
      };

      const interrupt = () => restoreAndFinish(true);
      activeDropCleanupRef.current = interrupt;

      return new Promise<void>((resolve) => {
        resolvePromise = resolve;
        overlayAnim.onfinish = () => restoreAndFinish(false);
        overlayAnim.oncancel = () => restoreAndFinish(true);
      });
    },
    [cellSize, gap]
  );

  const handleDragStart = (e: DragStartEvent) => {
    if (editMode) {
      setWidgetGalleryOpen(false);
    }
    cancelActiveDropAnimation();
    clearDwellTimer();
    clearGridMoveDwellTimer();
    clearEdgeTimer();
    resetViewportScroll();
    pointerHistoryRef.current = [];
    lastDropMetaRef.current = null;
    dragSourceScreenIdRef.current = null;
    edgeCreatedScreenIdsRef.current.clear();
    setMergeTargetId(null);
    setMergeTargetKind(null);
    mergeTargetRef.current = null;
    mergeKindRef.current = null;
    setDragHint(null);
    dragHintRef.current = null;
    setDockInsertIndex(null);
    dockInsertIndexRef.current = null;
    dockPreviewKeyRef.current = null;
    gridPreviewKeyRef.current = null;
    const activeData = e.active.data.current as
      | { kind: 'grid-item'; screenId: string; item: ScreenItem }
      | { kind: 'dock-item'; dockId: string; item: DockItem }
      | undefined;
    if (activeData?.kind === 'grid-item') {
      dragSourceScreenIdRef.current = activeData.screenId;
      setActiveDrag({ kind: 'grid-item', item: activeData.item });
      setPreviewLayout(activeScreen.layout);
      latestPreviewRef.current = activeScreen.layout;
      gridPreviewKeyRef.current = `${activeScreen.id}:${activeData.item.id}:${activeData.item.position.x}:${activeData.item.position.y}`;
    } else if (activeData?.kind === 'dock-item') {
      setActiveDrag({ kind: 'dock-item', item: activeData.item });
      const startIdx = dock.findIndex((d) => d.id === activeData.dockId);
      if (startIdx !== -1) {
        dockInsertIndexRef.current = startIdx;
        setDockInsertIndex(startIdx);
      }
    } else {
      setActiveDrag(null);
    }
  };

  const getRawGridPosFromRect = (
    screenId: string,
    rect: { left: number; top: number } | null | undefined
  ): { x: number; y: number } | null => {
    const gridEl = document.getElementById(`screen-grid-${screenId}`);
    const step = cellSize + gap;
    if (!gridEl || !rect || step <= 0) return null;
    const gRect = gridEl.getBoundingClientRect();
    return {
      x: (rect.left - gRect.left) / step,
      y: (rect.top - gRect.top) / step,
    };
  };

  const scheduleEdgePageStep = (dir: 'left' | 'right') => {
    edgeTimerRef.current = setTimeout(() => {
      const latest = useAppStore.getState();
      const idx = latest.screens.findIndex((s) => s.id === latest.activeScreenId);
      let switched = false;
      if (dir === 'left' && idx > 0) {
        latest.setActiveScreen(latest.screens[idx - 1].id);
        switched = true;
      } else if (dir === 'right') {
        if (idx < latest.screens.length - 1) {
          latest.setActiveScreen(latest.screens[idx + 1].id);
          switched = true;
        } else {
          const isLastAndOnlySource =
            latest.screens[idx].id === dragSourceScreenIdRef.current &&
            latest.screens[idx].layout.length <= 1;
          const alreadyCreatedEmpty = edgeCreatedScreenIdsRef.current.has(latest.screens[idx].id);
          if (!isLastAndOnlySource && !alreadyCreatedEmpty) {
            const newId = addScreen();
            edgeCreatedScreenIdsRef.current.add(newId);
            switched = true;
          }
        }
      }
      if (switched) {
        clearDwellTimer();
        clearGridMoveDwellTimer();
        setMergeTargetId(null);
        setMergeTargetKind(null);
        mergeTargetRef.current = null;
        mergeKindRef.current = null;
        setDragHint(null);
        dragHintRef.current = null;
        setPreviewLayout(null);
        latestPreviewRef.current = null;
        gridPreviewKeyRef.current = null;
        scheduleEdgePageStep(dir);
      } else {
        clearEdgeTimer();
      }
    }, 650);
  };

  const handleDragMove = (e: DragMoveEvent) => {
    const activeData = e.active.data.current as
      | { kind: 'grid-item'; screenId: string; item: ScreenItem }
      | { kind: 'dock-item'; dockId: string; item: DockItem }
      | undefined;
    if (!activeData) return;

    if (activeData.kind === 'dock-item') {
      const overData = e.over?.data.current as
        | { kind: 'dock' }
        | { kind: 'dock-slot'; dockId: string }
        | { kind: 'screen'; screenId: string }
        | undefined;
      const isOverDockZone = overData?.kind === 'dock' || overData?.kind === 'dock-slot';
      const rect = e.active.rect.current.translated;
      if (isOverDockZone && rect) {
        const nextIdx = computeDockInsertIndex(
          rect.left + rect.width / 2,
          dockInsertIndexRef.current !== null,
          Math.max(0, dock.length - 1)
        );
        if (nextIdx !== dockInsertIndexRef.current) {
          dockInsertIndexRef.current = nextIdx;
          setDockInsertIndex(nextIdx);
        }
      } else if (dockInsertIndexRef.current !== null) {
        dockInsertIndexRef.current = null;
        setDockInsertIndex(null);
      }
      if (overData?.kind === 'screen') {
        const targetPos = getGridCellFromRect(overData.screenId, e.active.rect.current.translated);
        const dockItem = dock.find((d) => d.id === activeData.dockId) ?? activeData.item;
        if (targetPos && dockItem) {
          const nextKey = `${overData.screenId}:${targetPos.x}:${targetPos.y}`;
          if (dockPreviewKeyRef.current === nextKey) return;
          dockPreviewKeyRef.current = nextKey;

          const targetScreen = screens.find((sc) => sc.id === overData.screenId) ?? activeScreen;
          const preview = resolveGridInsert(targetScreen.layout, {
            id: '__dock_preview__',
            position: { x: targetPos.x, y: targetPos.y, w: 1, h: 1 },
            data: dockItem.data,
          });
          if (preview) {
            const existingOnly = preview.filter((it) => it.id !== '__dock_preview__');
            latestPreviewRef.current = existingOnly;
            setPreviewLayout(existingOnly);
            return;
          }
        }
      }
      if (dockPreviewKeyRef.current !== null || latestPreviewRef.current !== null) {
        dockPreviewKeyRef.current = null;
        latestPreviewRef.current = null;
        setPreviewLayout(null);
      }
      return;
    }

    const item = activeData.item;
    const isSmallIcon = item.data.type === 'bookmark' || item.data.type === 'folder';
    const rect = e.active.rect.current.translated;
    const overKind = (e.over?.data.current as { kind?: string } | undefined)?.kind;
    const isOverDock = overKind === 'dock' || overKind === 'dock-slot';
    const canInsertDock = isSmallIcon && dock.length < DOCK_MAX_LENGTH;

    const setNextDragHint = (hint: string | null) => {
      if (dragHintRef.current !== hint) {
        dragHintRef.current = hint;
        setDragHint(hint);
      }
    };

    if (isOverDock && canInsertDock && rect) {
      clearDwellTimer();
      clearEdgeTimer();
      setNextDragHint(null);
      if (mergeTargetRef.current) {
        mergeTargetRef.current = null;
        mergeKindRef.current = null;
        setMergeTargetId(null);
        setMergeTargetKind(null);
      }
      const nextIdx = computeDockInsertIndex(
        rect.left + rect.width / 2,
        dockInsertIndexRef.current !== null
      );
      if (nextIdx !== dockInsertIndexRef.current) {
        dockInsertIndexRef.current = nextIdx;
        setDockInsertIndex(nextIdx);
      }
      return;
    }

    if (dockInsertIndexRef.current !== null) {
      dockInsertIndexRef.current = null;
      setDockInsertIndex(null);
    }

    const latestState = useAppStore.getState();
    const targetScreen =
      latestState.screens.find((sc) => sc.id === latestState.activeScreenId) ?? activeScreen;
    const isCrossScreen = targetScreen.id !== activeData.screenId;

    // 拖至网格左右边缘时连续翻页，保持拖拽态不中断，松手后再提交落位或堆叠
    if (rect) {
      const centerX = rect.left + rect.width / 2;
      const gridEl = document.getElementById(`screen-grid-${targetScreen.id}`);
      const gridRect = gridEl?.getBoundingClientRect();
      const leftEdge = gridRect ? Math.max(40, gridRect.left) : 48;
      const rightEdge = gridRect
        ? Math.min(window.innerWidth - 40, gridRect.right)
        : window.innerWidth - 48;

      const dir: 'left' | 'right' | null =
        centerX < leftEdge ? 'left' : centerX > rightEdge ? 'right' : null;
      if (dir) {
        if (edgeDirRef.current !== dir) {
          clearEdgeTimer();
          edgeDirRef.current = dir;
          scheduleEdgePageStep(dir);
        }
      } else {
        clearEdgeTimer();
      }
    }

    const rawFromRect = getRawGridPosFromRect(targetScreen.id, rect);
    const step = cellSize + gap;
    const rawX = rawFromRect ? rawFromRect.x : item.position.x + e.delta.x / step;
    const rawY = rawFromRect ? rawFromRect.y : item.position.y + e.delta.y / step;

    if (item.data.type === 'bookmark' && !isCrossScreen) {
      setNextDragHint(null);
      const draggedBm = item.data;
      const centerTarget = targetScreen.layout.find(
        (other) =>
          other.id !== item.id &&
          (other.data.type === 'bookmark' || other.data.type === 'folder') &&
          Math.abs(rawX - other.position.x) < 0.34 &&
          Math.abs(rawY - other.position.y) < 0.34
      );

      if (centerTarget) {
        if (dwellCandidateRef.current !== centerTarget.id) {
          clearDwellTimer();
          dwellCandidateRef.current = centerTarget.id;
          // Exact Tabrr delays: 70ms to add into existing folder, 350ms to create new folder
          const delayMs = centerTarget.data.type === 'folder' ? 70 : 350;
          dwellTimerRef.current = setTimeout(() => {
            mergeTargetRef.current = centerTarget.id;
            mergeKindRef.current = 'folder';
            setMergeTargetId(centerTarget.id);
            setMergeTargetKind('folder');

            const previewWithFolder: ScreenItem[] = targetScreen.layout.map((entry) => {
              if (entry.id !== centerTarget.id) return entry;
              if (entry.data.type === 'folder') {
                return {
                  ...entry,
                  data: {
                    ...entry.data,
                    items: [...entry.data.items, { id: '__preview__', data: draggedBm }],
                  },
                };
              }
              if (entry.data.type === 'bookmark') {
                return {
                  ...entry,
                  data: {
                    type: 'folder',
                    title: settings.lang === 'zh-CN' ? '文件夹' : 'Folder',
                    items: [
                      { id: '__preview_target__', data: entry.data },
                      { id: '__preview_drag__', data: draggedBm },
                    ],
                  },
                };
              }
              return entry;
            });

            latestPreviewRef.current = previewWithFolder;
            gridPreviewKeyRef.current = null;
            setPreviewLayout(previewWithFolder);
          }, delayMs);
        }
        if (mergeTargetRef.current === centerTarget.id) {
          return;
        }
      } else {
        clearDwellTimer();
        if (mergeTargetRef.current) {
          mergeTargetRef.current = null;
          mergeKindRef.current = null;
          setMergeTargetId(null);
          setMergeTargetKind(null);
        }
      }
    } else if (!isSmallIcon) {
      clearDwellTimer();
      const stackCandidate = findStackMergeCandidate(targetScreen.layout, item, rawX, rawY);
      if (stackCandidate) {
        clearGridMoveDwellTimer();
        setNextDragHint(null);
        if (
          mergeTargetRef.current !== stackCandidate.id ||
          mergeKindRef.current !== 'stack'
        ) {
          mergeTargetRef.current = stackCandidate.id;
          mergeKindRef.current = 'stack';
          setMergeTargetId(stackCandidate.id);
          setMergeTargetKind('stack');
        }
        if (gridPreviewKeyRef.current !== null || latestPreviewRef.current !== null) {
          gridPreviewKeyRef.current = null;
          latestPreviewRef.current = null;
          setPreviewLayout(null);
        }
        return;
      }

      if (mergeTargetRef.current && mergeKindRef.current === 'stack') {
        mergeTargetRef.current = null;
        mergeKindRef.current = null;
        setMergeTargetId(null);
        setMergeTargetKind(null);
      }

      const limitCandidate = findStackLimitCandidate(targetScreen.layout, item, rawX, rawY);
      setNextDragHint(limitCandidate ? t.stackLimitHint : null);
    } else {
      clearDwellTimer();
      setNextDragHint(null);
      if (mergeTargetRef.current) {
        mergeTargetRef.current = null;
        mergeKindRef.current = null;
        setMergeTargetId(null);
        setMergeTargetKind(null);
      }
    }

    const targetX = Math.max(0, Math.min(Math.round(rawX), GRID_COLS - item.position.w));
    const targetY = Math.max(0, Math.min(Math.round(rawY), GRID_ROWS - item.position.h));
    const nextGridKey = `${targetScreen.id}:${item.id}:${targetX}:${targetY}`;
    if (gridPreviewKeyRef.current === nextGridKey) {
      return;
    }
    const prevCandidate = gridMoveCandidateRef.current;
    if (
      prevCandidate &&
      prevCandidate.screenId === targetScreen.id &&
      prevCandidate.itemId === item.id &&
      prevCandidate.targetX === targetX &&
      prevCandidate.targetY === targetY
    ) {
      return;
    }
    clearGridMoveDwellTimer();
    gridMoveCandidateRef.current = {
      screenId: targetScreen.id,
      itemId: item.id,
      targetX,
      targetY,
    };
    const isInitialCell = gridPreviewKeyRef.current === null;
    const isImmediateMove =
      !isCrossScreen && targetX === item.position.x && targetY === item.position.y;
    const dwellMs = isInitialCell || isImmediateMove ? 0 : 120;
    const applyMovePreview = () => {
      gridMoveDwellTimerRef.current = null;
      gridMoveCandidateRef.current = null;
      if (gridPreviewKeyRef.current === nextGridKey) return;
      gridPreviewKeyRef.current = nextGridKey;
      if (isCrossScreen) {
        const preview = resolveGridInsert(targetScreen.layout, {
          id: '__cross_screen_preview__',
          position: { x: targetX, y: targetY, w: item.position.w, h: item.position.h },
          data: item.data,
        });
        if (preview) {
          const existingOnly = preview.filter((it) => it.id !== '__cross_screen_preview__');
          latestPreviewRef.current = existingOnly;
          setPreviewLayout(existingOnly);
        }
      } else {
        const next = resolveGridMove(targetScreen.layout, item.id, targetX, targetY);
        if (next) {
          latestPreviewRef.current = next;
          setPreviewLayout(next);
        }
      }
    };
    if (dwellMs === 0) {
      applyMovePreview();
    } else {
      gridMoveDwellTimerRef.current = setTimeout(applyMovePreview, dwellMs);
    }
  };

  const handleDragEnd = (e: DragEndEvent) => {
    const pendingGridMove = gridMoveCandidateRef.current;
    clearDwellTimer();
    clearGridMoveDwellTimer();
    clearEdgeTimer();
    resetViewportScroll();
    const activeData = e.active.data.current as
      | { kind: 'grid-item'; screenId: string; item: ScreenItem }
      | { kind: 'dock-item'; dockId: string }
      | undefined;
    const overData = e.over?.data.current as
      | { kind: 'dock' }
      | { kind: 'dock-slot'; dockId: string }
      | { kind: 'screen'; screenId: string }
      | undefined;

    const finalMergeTarget = mergeTargetRef.current;
    const finalMergeKind = mergeKindRef.current;
    const finalPreview = latestPreviewRef.current;
    const finalDockInsertIndex = dockInsertIndexRef.current;
    const createdEmptyIds = new Set(edgeCreatedScreenIdsRef.current);
    edgeCreatedScreenIdsRef.current.clear();
    dragSourceScreenIdRef.current = null;
    const releaseVelocity = computeReleaseVelocity();
    pointerHistoryRef.current = [];
    lastDropMetaRef.current = null;

    setActiveDrag(null);
    setDragHint(null);
    dragHintRef.current = null;
    setDockInsertIndex(null);
    dockInsertIndexRef.current = null;
    dockPreviewKeyRef.current = null;
    gridPreviewKeyRef.current = null;
    setMergeTargetId(null);
    setMergeTargetKind(null);
    mergeTargetRef.current = null;
    mergeKindRef.current = null;
    setPreviewLayout(null);
    latestPreviewRef.current = null;

    if (!activeData) {
      if (createdEmptyIds.size > 0) {
        useAppStore.getState().removeEmptyScreens();
      }
      return;
    }

    // Dock item dragged: reorder in Dock OR move out to exact desktop cell under cursor
    if (activeData.kind === 'dock-item') {
      if (overData?.kind === 'dock' || overData?.kind === 'dock-slot') {
        const rect = e.active.rect.current.translated;
        const targetIdx =
          finalDockInsertIndex ??
          (rect
            ? computeDockInsertIndex(
                rect.left + rect.width / 2,
                false,
                Math.max(0, dock.length - 1)
              )
            : null);
        if (targetIdx !== null) {
          reorderDockToIndex(activeData.dockId, targetIdx);
        } else if (overData?.kind === 'dock-slot') {
          reorderDock(activeData.dockId, overData.dockId);
        }
      } else if (overData?.kind === 'screen') {
        const targetPos = getGridCellFromRect(overData.screenId, e.active.rect.current.translated);
        moveDockItemToScreen(activeData.dockId, overData.screenId, targetPos);
      }
      return;
    }

    // Grid bookmark/folder dropped onto Dock
    if (overData?.kind === 'dock' || overData?.kind === 'dock-slot') {
      if (
        activeData.item.data.type === 'bookmark' ||
        activeData.item.data.type === 'folder'
      ) {
        const rect = e.active.rect.current.translated;
        const insertIdx =
          finalDockInsertIndex ??
          (rect ? computeDockInsertIndex(rect.left + rect.width / 2, false) : dock.length);
        const insertBeforeDockId =
          insertIdx >= 0 && insertIdx < dock.length ? dock[insertIdx].id : undefined;
        moveScreenItemToDock(activeData.screenId, activeData.item.id, insertBeforeDockId);
      }
      if (createdEmptyIds.size > 0) {
        useAppStore.getState().removeEmptyScreens();
      }
      return;
    }

    const latestState = useAppStore.getState();
    const targetScreen =
      latestState.screens.find((sc) => sc.id === latestState.activeScreenId) ?? activeScreen;
    const isCrossScreen = targetScreen.id !== activeData.screenId;
    const isSmallIcon =
      activeData.item.data.type === 'bookmark' || activeData.item.data.type === 'folder';
    const rect = e.active.rect.current.translated;
    const rawPos = getRawGridPosFromRect(targetScreen.id, rect);

    let resolvedMergeTarget = finalMergeTarget;
    let resolvedMergeKind = finalMergeKind;
    if (!isSmallIcon && rawPos) {
      const freshStackCandidate = findStackMergeCandidate(
        targetScreen.layout,
        activeData.item,
        rawPos.x,
        rawPos.y
      );
      if (freshStackCandidate) {
        resolvedMergeTarget = freshStackCandidate.id;
        resolvedMergeKind = 'stack';
      } else if (resolvedMergeKind === 'stack') {
        resolvedMergeTarget = null;
        resolvedMergeKind = null;
      }
    }

    if (resolvedMergeTarget) {
      if (resolvedMergeKind === 'stack') {
        if (isCrossScreen) {
          mergeWidgetsIntoStackAcrossScreens(
            activeData.screenId,
            activeData.item.id,
            targetScreen.id,
            resolvedMergeTarget
          );
        } else {
          mergeWidgetsIntoStack(activeData.screenId, activeData.item.id, resolvedMergeTarget);
        }
      } else if (!isCrossScreen) {
        mergeBookmarkIntoTarget(activeData.screenId, activeData.item.id, resolvedMergeTarget);
      }
      if (createdEmptyIds.size > 0) {
        useAppStore.getState().removeEmptyScreens();
      }
      return;
    }

    if (isCrossScreen) {
      const targetPos = rawPos
        ? {
            x: Math.max(0, Math.min(Math.round(rawPos.x), GRID_COLS - activeData.item.position.w)),
            y: Math.max(0, Math.min(Math.round(rawPos.y), GRID_ROWS - activeData.item.position.h)),
          }
        : undefined;
      const moved = moveScreenItemToScreen(
        activeData.screenId,
        activeData.item.id,
        targetScreen.id,
        targetPos
      );
      if (moved) {
        const afterMove = useAppStore
          .getState()
          .screens.find((sc) => sc.id === targetScreen.id)
          ?.layout.find((it) => it.id === activeData.item.id);
        if (afterMove) {
          lastDropMetaRef.current = {
            kind: 'grid-settle',
            screenId: targetScreen.id,
            itemId: activeData.item.id,
            targetPos: afterMove.position,
            isSmallIcon,
            initialScale: isSmallIcon ? 1.06 : 1.035,
            velocityX: releaseVelocity.vx,
            velocityY: releaseVelocity.vy,
          };
        }
      }
      if (createdEmptyIds.size > 0) {
        useAppStore.getState().removeEmptyScreens();
      }
      return;
    }

    const resolvedFinalPreview =
      pendingGridMove &&
      pendingGridMove.screenId === activeData.screenId &&
      pendingGridMove.itemId === activeData.item.id
        ? resolveGridMove(
            targetScreen.layout,
            activeData.item.id,
            pendingGridMove.targetX,
            pendingGridMove.targetY
          ) ?? finalPreview
        : finalPreview;

    if (resolvedFinalPreview) {
      const targetItem = resolvedFinalPreview.find((it) => it.id === activeData.item.id);
      if (targetItem) {
        lastDropMetaRef.current = {
          kind: 'grid-settle',
          screenId: activeData.screenId,
          itemId: activeData.item.id,
          targetPos: targetItem.position,
          isSmallIcon,
          initialScale: isSmallIcon ? 1.06 : 1.035,
          velocityX: releaseVelocity.vx,
          velocityY: releaseVelocity.vy,
        };
      }
      commitGridLayout(activeData.screenId, resolvedFinalPreview);
    }
    if (createdEmptyIds.size > 0) {
      useAppStore.getState().removeEmptyScreens();
    }
  };

  const handleDragCancel = () => {
    clearDwellTimer();
    clearGridMoveDwellTimer();
    clearEdgeTimer();
    resetViewportScroll();
    const releaseVelocity = computeReleaseVelocity();
    pointerHistoryRef.current = [];
    const sourceScreenId = dragSourceScreenIdRef.current;
    dragSourceScreenIdRef.current = null;
    const createdEmptyIds = new Set(edgeCreatedScreenIdsRef.current);
    edgeCreatedScreenIdsRef.current.clear();

    if (activeDrag?.kind === 'grid-item' && sourceScreenId) {
      const isSmallIcon =
        activeDrag.item.data.type === 'bookmark' || activeDrag.item.data.type === 'folder';
      if (useAppStore.getState().activeScreenId !== sourceScreenId) {
        setActiveScreen(sourceScreenId);
      } else {
        lastDropMetaRef.current = {
          kind: 'grid-settle',
          screenId: sourceScreenId,
          itemId: activeDrag.item.id,
          targetPos: activeDrag.item.position,
          isSmallIcon,
          initialScale: isSmallIcon ? 1.06 : 1.035,
          velocityX: releaseVelocity.vx,
          velocityY: releaseVelocity.vy,
        };
      }
    } else {
      lastDropMetaRef.current = null;
    }
    setActiveDrag(null);
    setDragHint(null);
    dragHintRef.current = null;
    setDockInsertIndex(null);
    dockInsertIndexRef.current = null;
    dockPreviewKeyRef.current = null;
    gridPreviewKeyRef.current = null;
    setMergeTargetId(null);
    setMergeTargetKind(null);
    mergeTargetRef.current = null;
    mergeKindRef.current = null;
    setPreviewLayout(null);
    latestPreviewRef.current = null;
    if (createdEmptyIds.size > 0) {
      useAppStore.getState().removeEmptyScreens();
    }
  };

  const updateWidgetTarget = useCallback(
    (ref: WidgetTargetRef, patch: Partial<WidgetData>) => {
      const targetScreen = screens.find((sc) => sc.id === ref.screenId);
      const targetItem = targetScreen?.layout.find((it) => it.id === ref.itemId);
      if (!targetItem) return;

      const currentData =
        ref.stackChildIndex === undefined
          ? targetItem.data
          : targetItem.data.type === 'stack'
          ? targetItem.data.items[ref.stackChildIndex]
          : undefined;

      if (currentData?.type === 'weather') {
        const weatherPatch = patch as Partial<WeatherWidgetData>;
        const applySelf = (selfPatch: Partial<WeatherWidgetData>) => {
          if (ref.stackChildIndex === undefined) {
            updateScreenItem(ref.screenId, ref.itemId, selfPatch);
          } else if (targetItem.data.type === 'stack') {
            const idx = ref.stackChildIndex;
            const nextItems = targetItem.data.items.map((sub, i) =>
              i === idx ? ({ ...sub, ...selfPatch } as StackChildWidgetData) : sub
            );
            updateScreenItem(ref.screenId, ref.itemId, { items: nextItems });
          }
        };

        const credPatch: Partial<WeatherWidgetData> = {};
        if ('apiHost' in weatherPatch) credPatch.apiHost = weatherPatch.apiHost;
        if ('apiKey' in weatherPatch) credPatch.apiKey = weatherPatch.apiKey;
        if (Object.keys(credPatch).length > 0) {
          syncWeatherWidgets(credPatch);
        }

        const isLocalInstanceChange =
          'viewMode' in weatherPatch ||
          'detailSlot' in weatherPatch ||
          'locationMode' in weatherPatch ||
          'customLocationId' in weatherPatch ||
          'customLocationName' in weatherPatch;

        if (isLocalInstanceChange) {
          applySelf(weatherPatch);
          return;
        }

        if ('cached' in weatherPatch) {
          syncWeatherWidgets(
            { cached: weatherPatch.cached },
            { ...currentData, ...credPatch }
          );
        }
        return;
      }

      const SHARED_WIDGET_FIELDS: Partial<Record<WidgetData['type'], readonly string[]>> = {
        search: ['searchEngine', 'searchCategory', 'searchCategories'],
        calendar: ['weekStartsOn'],
      };

      let sharedPatch: Record<string, unknown> | null = null;
      let localPatch: Record<string, unknown> = patch as Record<string, unknown>;
      const sharedKeys = currentData ? SHARED_WIDGET_FIELDS[currentData.type] : undefined;
      if (sharedKeys) {
        const nextShared: Record<string, unknown> = {};
        const nextLocal: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(patch)) {
          if (sharedKeys.includes(k)) nextShared[k] = v;
          else nextLocal[k] = v;
        }
        if (Object.keys(nextShared).length > 0) {
          sharedPatch = nextShared;
          localPatch = nextLocal;
        }
      }

      if (Object.keys(localPatch).length > 0) {
        if (ref.stackChildIndex === undefined) {
          updateScreenItem(ref.screenId, ref.itemId, localPatch as Partial<WidgetData>);
        } else if (targetItem.data.type === 'stack') {
          const idx = ref.stackChildIndex;
          const nextItems = targetItem.data.items.map((sub, i) =>
            i === idx ? ({ ...sub, ...localPatch } as StackChildWidgetData) : sub
          );
          updateScreenItem(ref.screenId, ref.itemId, { items: nextItems });
        }
      }

      if (sharedPatch && currentData) {
        syncWidgetsByType(
          currentData.type as 'search' | 'calendar',
          sharedPatch as Partial<SearchData | CalendarWidgetData>
        );
      }
    },
    [screens, syncWeatherWidgets, syncWidgetsByType, updateScreenItem]
  );

  const renderWidgetDataNode = useCallback(
    (
      widgetData: WidgetData,
      itemId: string,
      widthCells: number,
      heightCells: number,
      stackChildIndex?: number,
      isOverlay = false
    ): React.ReactNode => {
      const targetRef: WidgetTargetRef = {
        screenId: activeScreen.id,
        itemId,
        ...(stackChildIndex !== undefined ? { stackChildIndex } : {}),
      };
      const patchSelf = (patch: Partial<WidgetData>) => updateWidgetTarget(targetRef, patch);

      switch (widgetData.type) {
        case 'bookmark':
          return (
            <BookmarkWidget
              data={widgetData}
              editMode={editMode}
              onEdit={() =>
                setEditingBookmark({
                  location: 'grid',
                  screenId: activeScreen.id,
                  itemId,
                  data: widgetData,
                })
              }
            />
          );
        case 'folder': {
          const isFolderTarget =
            openFolderState?.location === 'grid' && openFolderState.id === itemId;
          return (
            <FolderWidget
              data={widgetData}
              originKey={`grid:${itemId}`}
              hidden={isFolderTarget && !folderClosing}
              revealing={isFolderTarget && folderClosing}
              onOpen={(originRect) => {
                if (!editMode) {
                  setFolderClosing(false);
                  setOpenFolderState({
                    location: 'grid',
                    id: itemId,
                    originKey: `grid:${itemId}`,
                    originRect: originRect ?? null,
                  });
                }
              }}
            />
          );
        }
        case 'clock':
          return (
            <ClockWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenModal={() => {
                if (!editMode) setActiveClockModal(targetRef);
              }}
            />
          );
        case 'search': {
          const searchOriginKey = buildSearchOriginKey(
            activeScreen.id,
            itemId,
            stackChildIndex
          );
          const isSearchHidden =
            !isOverlay &&
            activeSearchModal?.screenId === activeScreen.id &&
            activeSearchModal?.itemId === itemId &&
            activeSearchModal?.stackChildIndex === stackChildIndex;
          return (
            <SearchWidget
              data={widgetData}
              originKey={isOverlay ? undefined : searchOriginKey}
              hidden={isSearchHidden}
              onUpdate={patchSelf}
              onOpenModal={(originRect) => {
                if (!editMode) {
                  setActiveSearchModal({
                    ...targetRef,
                    originKey: searchOriginKey,
                    originRect: originRect ?? null,
                  });
                }
              }}
            />
          );
        }
        case 'todo':
          return (
            <TodoWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenModal={() => {
                if (!editMode) setActiveTodoModal(targetRef);
              }}
            />
          );
        case 'notepad':
          return (
            <NotepadWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenModal={() => {
                if (!editMode) {
                  setActiveNotepadWidgetId(targetRef);
                  setNotepadModalOpen(true);
                }
              }}
            />
          );
        case 'habits':
          return (
            <HabitsWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenModal={() => {
                if (!editMode) setHabitsModalOpen(true);
              }}
            />
          );
        case 'countdown':
          return (
            <CountdownWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
              onOpenModal={() => {
                if (!editMode) setActiveCountdownModal(targetRef);
              }}
            />
          );
        case 'weather':
          return (
            <WeatherWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
              onOpenModal={() => {
                if (!editMode) setActiveWeatherModal(targetRef);
              }}
            />
          );
        case 'calendar':
          return (
            <CalendarWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenModal={() => {
                if (!editMode) setActiveCalendarModal(targetRef);
              }}
            />
          );
        case 'shortcuts':
          return (
            <ShortcutsWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenModal={() => {
                if (!editMode) setActiveShortcutsModal(targetRef);
              }}
              onOpenSettings={() => {
                setSettingsInitialTab(undefined);
                setSettingsOpen(true);
              }}
            />
          );
        case 'calculator':
          return (
            <CalculatorWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
              onOpenModal={() => {
                if (!editMode) setActiveCalculatorModal(targetRef);
              }}
            />
          );
        case 'rss':
          return (
            <RssWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
              onOpenModal={() => {
                if (!editMode) setActiveRssModal(targetRef);
              }}
            />
          );
        case 'history':
          return (
            <HistoryWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
            />
          );
        case 'bookmarks-folder':
          return (
            <BookmarkFolderWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenModal={() => {
                if (!editMode) setActiveBookmarkFolderModal(targetRef);
              }}
            />
          );
        case 'screen-time':
          return (
            <ScreenTimeWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
            />
          );
        case 'downloads':
          return (
            <DownloadsWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
            />
          );
        case 'translate':
          return (
            <TranslateWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
              onOpenModal={() => {
                if (!editMode) setActiveTranslateModal(targetRef);
              }}
              onOpenAiSettings={() => {
                if (!editMode) {
                  setSettingsInitialTab('ai');
                  setSettingsOpen(true);
                }
              }}
            />
          );
        case 'ai':
          return (
            <AiAssistantWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenAssistant={(prompt) => {
                if (!editMode) {
                  openAiAssistant(prompt);
                }
              }}
              onOpenAiSettings={() => {
                if (!editMode) {
                  setSettingsInitialTab('ai');
                  setSettingsOpen(true);
                }
              }}
            />
          );
        case 'stack': {
          return (
            <WidgetStack
              stackId={itemId}
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onChangeIndex={(nextIdx) => setStackActiveIndex(activeScreen.id, itemId, nextIdx)}
              onUpdateChild={(childIdx, patch) =>
                updateWidgetTarget(
                  {
                    screenId: activeScreen.id,
                    itemId,
                    stackChildIndex: childIdx,
                  },
                  patch
                )
              }
              renderChild={(childData, childIdx) =>
                renderWidgetDataNode(
                  childData,
                  itemId,
                  widthCells,
                  heightCells,
                  childIdx,
                  isOverlay
                )
              }
            />
          );
        }
      }
    },
    [
      activeScreen.id,
      activeSearchModal?.itemId,
      activeSearchModal?.screenId,
      activeSearchModal?.stackChildIndex,
      editMode,
      folderClosing,
      openFolderState?.id,
      openFolderState?.location,
      setStackActiveIndex,
      updateWidgetTarget,
    ]
  );

  const renderWidget = useCallback(
    (item: ScreenItem) =>
      renderWidgetDataNode(item.data, item.id, item.position.w, item.position.h),
    [renderWidgetDataNode]
  );

  const renderOverlayWidget = useCallback(
    (item: ScreenItem) =>
      renderWidgetDataNode(
        item.data,
        item.id,
        item.position.w,
        item.position.h,
        undefined,
        true
      ),
    [renderWidgetDataNode]
  );

  const openFolderData: FolderData | null = (() => {
    if (!openFolderState) return null;
    if (openFolderState.location === 'dock') {
      const found = dock.find((d) => d.id === openFolderState.id);
      return found?.data.type === 'folder' ? found.data : null;
    }
    const found = activeScreen.layout.find((i) => i.id === openFolderState.id);
    return found?.data.type === 'folder' ? found.data : null;
  })();

  const resolveTargetWidgetData = <T extends WidgetData>(
    ref: WidgetTargetRef | null,
    expectedType: T['type']
  ): T | null => {
    if (!ref) return null;
    const sc = screens.find((s) => s.id === ref.screenId);
    const item = sc?.layout.find((i) => i.id === ref.itemId);
    if (!item) return null;
    if (ref.stackChildIndex === undefined) {
      return item.data.type === expectedType ? (item.data as T) : null;
    }
    if (item.data.type !== 'stack') return null;
    const child = item.data.items[ref.stackChildIndex];
    return child && child.type === expectedType ? (child as T) : null;
  };

  const liveSearchData = resolveTargetWidgetData<SearchData>(activeSearchModal, 'search');
  const liveCountdownData = resolveTargetWidgetData<CountdownWidgetData>(
    activeCountdownModal,
    'countdown'
  );
  const liveWeatherData = resolveTargetWidgetData<WeatherWidgetData>(activeWeatherModal, 'weather');
  const liveTodoData = resolveTargetWidgetData<TodoWidgetData>(activeTodoModal, 'todo');
  const liveCalendarData = resolveTargetWidgetData<CalendarWidgetData>(
    activeCalendarModal,
    'calendar'
  );
  const liveClockData = resolveTargetWidgetData<ClockData>(activeClockModal, 'clock');
  const liveNotepadData = resolveTargetWidgetData<NotepadWidgetData>(
    activeNotepadWidgetId,
    'notepad'
  );
  const liveShortcutsData = resolveTargetWidgetData<ShortcutsWidgetData>(
    activeShortcutsModal,
    'shortcuts'
  );
  const liveRssData = resolveTargetWidgetData<RssWidgetData>(activeRssModal, 'rss');
  const liveTranslateData = resolveTargetWidgetData<TranslateWidgetData>(
    activeTranslateModal,
    'translate'
  );
  const liveCalculatorData = resolveTargetWidgetData<CalculatorWidgetData>(
    activeCalculatorModal,
    'calculator'
  );
  const liveBookmarkFolderData = resolveTargetWidgetData<BookmarkFolderWidgetData>(
    activeBookmarkFolderModal,
    'bookmarks-folder'
  );
  const getWidgetDisplayLabel = useCallback(
    (target: ScreenItem): string => resolveWidgetDisplayLabel(target, t),
    [t]
  );

  const liveStackScreen = activeStackModal
    ? screens.find((sc) => sc.id === activeStackModal.screenId) ?? null
    : null;
  const liveStackItem = liveStackScreen
    ? liveStackScreen.layout.find((i) => i.id === activeStackModal!.itemId) ?? null
    : null;
  const liveStackData: WidgetStackData | null =
    liveStackItem?.data.type === 'stack' ? liveStackItem.data : null;
  const modalScreenCandidates =
    liveStackScreen && liveStackItem
      ? liveStackScreen.layout
          .filter((other) => canStackWidgets(other, liveStackItem))
          .map((other) => ({ id: other.id, label: getWidgetDisplayLabel(other) }))
      : [];

  const liveAppearanceItem = (() => {
    if (!activeAppearanceModal) return null;
    const baseItem =
      screens
        .find((sc) => sc.id === activeAppearanceModal.screenId)
        ?.layout.find((i) => i.id === activeAppearanceModal.itemId) ?? null;
    if (!baseItem) return null;
    if (
      activeAppearanceModal.stackChildIndex !== undefined &&
      baseItem.data.type === 'stack'
    ) {
      const child = baseItem.data.items[activeAppearanceModal.stackChildIndex];
      if (!child) return null;
      return {
        ...baseItem,
        data: child,
      };
    }
    return baseItem;
  })();

  const activeContextScreen = widgetContextMenu
    ? screens.find((sc) => sc.id === widgetContextMenu.screenId) ?? null
    : null;
  const activeContextWidget = activeContextScreen
    ? activeContextScreen.layout.find((i) => i.id === widgetContextMenu!.itemId) ?? null
    : null;
  const contextStackTargets =
    activeContextScreen && activeContextWidget
      ? activeContextScreen.layout
          .filter((other) => canStackWidgets(activeContextWidget, other))
          .map((other) => ({ id: other.id, label: getWidgetDisplayLabel(other) }))
      : [];

  const openWidgetEditor = useCallback((screenId: string, item: ScreenItem) => {
    const escapedId =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(item.id)
        : item.id.replace(/["\\]/g, '\\$&');
    const cardEl = document.querySelector<HTMLElement>(`[data-item-id="${escapedId}"]`);
    primeRecentOriginRect(getUnscaledElementOriginRect(cardEl));

    let targetData: WidgetData = item.data;
    let stackChildIndex: number | undefined;
    if (item.data.type === 'stack' && item.data.items.length > 0) {
      const idx = Math.max(
        0,
        Math.min(item.data.activeIndex ?? 0, item.data.items.length - 1)
      );
      targetData = item.data.items[idx];
      stackChildIndex = idx;
    }
    if (targetData.type === 'stack') {
      setActiveStackModal({ screenId, itemId: item.id });
      return;
    }

    setActiveAppearanceModal({
      screenId,
      itemId: item.id,
      ...(stackChildIndex !== undefined ? { stackChildIndex } : {}),
    });
  }, []);

  const handleOpenWidgetMenu = useCallback(
    (screenId: string) => (item: ScreenItem, x: number, y: number) => {
      if (openModalCount > 0 || screensaverActive || activeDrag) return;
      setContextMenuPos(null);
      setWidgetContextMenu({ screenId, itemId: item.id, x, y });
    },
    [openModalCount, screensaverActive, activeDrag]
  );

  const handleDesktopContextMenu = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('[contenteditable="true"]'))
      ) {
        return;
      }

      e.preventDefault();

      if (openModalCount > 0 || screensaverActive || activeDrag) {
        setContextMenuPos(null);
        setWidgetContextMenu(null);
        return;
      }
      if (
        target?.closest('[data-dock-container="true"]') ||
        target?.closest('[data-ai-pet-layer="true"]')
      ) {
        setContextMenuPos(null);
        setWidgetContextMenu(null);
        return;
      }

      setWidgetContextMenu(null);
      setContextMenuPos({ x: e.clientX, y: e.clientY });
    },
    [openModalCount, screensaverActive, activeDrag]
  );

  if (!hydrated) {
    return <div className="app-root relative h-screen w-screen overflow-hidden" />;
  }

  return (
    <div
      onContextMenu={handleDesktopContextMenu}
      className={`app-root ${systemDark ? 'dark' : 'light'} relative h-screen w-screen overflow-hidden`}
    >
      <BackgroundLayer />
      <ScreenSwitcher renameRequest={screenRenameRequest} />

      {editMode && openModalCount === 0 && !screensaverActive && (
        <div
          data-edit-mode-bar="true"
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className="pointer-events-none fixed inset-x-0 top-3.5 z-[10350] flex justify-center px-4"
        >
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="pointer-events-auto relative flex items-center gap-2 rounded-full p-1"
          >
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 rounded-full border ${
                systemDark
                  ? 'border-white/[0.14] bg-[#1e1e22]/88 shadow-[0_12px_28px_rgba(0,0,0,0.42)]'
                  : 'border-black/[0.08] bg-[#f4f4f7]/90 shadow-[0_10px_24px_rgba(15,23,42,0.16)]'
              }`}
              style={{
                backdropFilter: 'blur(36px) saturate(180%)',
                WebkitBackdropFilter: 'blur(36px) saturate(180%)',
              }}
            />
            <button
              type="button"
              onClick={() => {
                setReplaceWidgetTarget(null);
                setWidgetGalleryOpen((prev) => !prev);
              }}
              className={`relative z-10 inline-flex items-center gap-1 rounded-full px-3.5 h-[28px] text-[12.5px] font-medium active:scale-[0.96] transition-colors cursor-pointer ${
                widgetGalleryOpen
                  ? systemDark
                    ? 'bg-white/[0.14] text-white'
                    : 'bg-black/[0.08] text-[#1d1d1f]'
                  : systemDark
                  ? 'text-white/88 hover:bg-white/[0.09]'
                  : 'text-[#1d1d1f] hover:bg-black/[0.055]'
              }`}
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.2]" />
              <span>{t.addWidget}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setWidgetGalleryOpen(false);
                setReplaceWidgetTarget(null);
                setEditMode(false);
              }}
              className={`relative z-10 rounded-full px-4 h-[28px] text-[12.5px] font-medium text-white active:scale-[0.96] transition-colors cursor-pointer ${
                systemDark ? 'bg-[#0a84ff] hover:bg-[#1e90ff]' : 'bg-[#007aff] hover:bg-[#0066d6]'
              }`}
            >
              {t.done}
            </button>
          </div>
        </div>
      )}

      <DndContext
        sensors={sensors}
        modifiers={DND_MODIFIERS}
        collisionDetection={dockPriorityCollision}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div
          ref={viewportRef}
          onScroll={resetViewportScroll}
          onPointerDown={handleViewportPointerDown}
          onPointerUp={handleViewportPointerUp}
          onPointerCancel={handleViewportPointerCancel}
          className={`folder-depth-layer h-full w-full overflow-hidden ${
            (openFolderData && !folderClosing) || (addModalOpen && !addModalClosing)
              ? 'folder-depth-active'
              : ''
          }`}
        >
          <div
            ref={screenTrackRef}
            className="flex h-full w-full will-change-transform"
          >
            {screens.map((sc) => {
              let hiddenMorphItemId: string | null = null;
              if (activeStackModal && activeStackModal.screenId === sc.id) {
                hiddenMorphItemId = activeStackModal.itemId;
              } else if (activeSearchModal && activeSearchModal.screenId === sc.id) {
                if (activeSearchModal.stackChildIndex === undefined) {
                  hiddenMorphItemId = activeSearchModal.itemId;
                } else {
                  const stackItem = sc.layout.find((it) => it.id === activeSearchModal.itemId);
                  if (stackItem?.data.type === 'stack') {
                    const stackItems = stackItem.data.items;
                    const activeChildIdx =
                      stackItems.length > 0
                        ? Math.max(
                            0,
                            Math.min(stackItem.data.activeIndex ?? 0, stackItems.length - 1)
                          )
                        : 0;
                    if (activeChildIdx === activeSearchModal.stackChildIndex) {
                      hiddenMorphItemId = stackItem.id;
                    }
                  }
                }
              }

              return (
                <div key={sc.id} className="h-full w-full shrink-0">
                  {viewportMode === 'mobile' ? (
                    <MobileScreenFlow
                      screen={sc}
                      hiddenItemId={hiddenMorphItemId}
                      editMode={editMode}
                      canDeleteScreen={screens.length > 1}
                      onSetEditMode={setEditMode}
                      onAddWidget={() => {
                        setReplaceWidgetTarget(null);
                        setWidgetGalleryOpen(true);
                      }}
                      onDeleteScreen={(id) => removeScreenWithUndo(id)}
                      onEditWidget={(item) => openWidgetEditor(sc.id, item)}
                      onOpenWidgetMenu={handleOpenWidgetMenu(sc.id)}
                      renderWidget={renderWidget}
                    />
                  ) : (
                    <ScreenGrid
                      screen={sc}
                      previewLayout={sc.id === activeScreen.id ? previewLayout : null}
                      editingItemId={
                        activeAppearanceModal?.screenId === sc.id
                          ? activeAppearanceModal.itemId
                          : null
                      }
                      mergeTargetId={sc.id === activeScreen.id ? mergeTargetId : null}
                      mergeTargetKind={sc.id === activeScreen.id ? mergeTargetKind : null}
                      hiddenItemId={hiddenMorphItemId}
                      editMode={editMode}
                      canDeleteScreen={screens.length > 1}
                      onSetEditMode={setEditMode}
                      onAddWidget={() => {
                        setReplaceWidgetTarget(null);
                        setWidgetGalleryOpen(true);
                      }}
                      onDeleteScreen={(id) => removeScreenWithUndo(id)}
                      onEditWidget={(item) => openWidgetEditor(sc.id, item)}
                      onResizeItem={(itemId, w, h) => resizeScreenItem(sc.id, itemId, w, h)}
                      onOpenWidgetMenu={handleOpenWidgetMenu(sc.id)}
                      renderWidget={renderWidget}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <Dock
          editMode={editMode}
          forceHidden={widgetGalleryOpen || (addModalOpen && !addModalClosing)}
          insertIndex={dockInsertIndex}
          hiddenFolderId={openFolderState?.location === 'dock' ? openFolderState.id : null}
          folderClosing={folderClosing}
          onSetEditMode={setEditMode}
          onOpenFolder={(id, originRect) => {
            setFolderClosing(false);
            setOpenFolderState({
              location: 'dock',
              id,
              originKey: `dock:${id}`,
              originRect: originRect ?? null,
            });
          }}
          onEditBookmark={(dockId) => {
            const found = dock.find((d) => d.id === dockId);
            if (found?.data.type === 'bookmark') {
              setEditingBookmark({ location: 'dock', dockId, data: found.data });
            }
          }}
          onOpenAddModal={openAddLibraryModal}
          onOpenSettings={() => {
            setSettingsInitialTab(undefined);
            setSettingsOpen(true);
          }}
        />

        <DragOverlay zIndex={50} dropAnimation={dropAnimation}>
          {activeDrag?.kind === 'grid-item' ? (() => {
            const isSmallIcon =
              activeDrag.item.data.type === 'bookmark' ||
              activeDrag.item.data.type === 'folder';
            const isStackPreview = Boolean(mergeTargetId && mergeTargetKind === 'stack');
            const liftedScale = isStackPreview ? 0.92 : isSmallIcon ? 1.06 : 1.035;
            return (
              <div
                data-drag-overlay-card="true"
                className={`relative pointer-events-none ${MAC_WIDGET_RADIUS_CLASS} ${
                  activeDrag.item.data.type === 'folder'
                    ? ''
                    : isSmallIcon
                    ? 'drop-shadow-[0_14px_24px_rgba(0,0,0,0.24)]'
                    : isStackPreview
                    ? 'shadow-[0_16px_32px_rgba(0,122,255,0.28)]'
                    : 'shadow-[0_22px_40px_rgba(0,0,0,0.28)]'
                }`}
                style={{
                  width: `${
                    activeDrag.item.position.w * cellSize +
                    (activeDrag.item.position.w - 1) * gap
                  }px`,
                  height: `${
                    activeDrag.item.position.h * cellSize +
                    (activeDrag.item.position.h - 1) * gap
                  }px`,
                  transform: `scale(${liftedScale})`,
                  transition: 'box-shadow 150ms ease-out',
                }}
              >
                <SquircleClipBox
                  enabled={!isSmallIcon && activeDrag.item.data.type !== 'stack'}
                >
                  {renderOverlayWidget(activeDrag.item)}
                </SquircleClipBox>
                {!isSmallIcon && <SquircleBorderOverlay />}
                {dragHint && (
                  <div className="pointer-events-none absolute inset-x-0 -bottom-6 flex justify-center">
                    <span className="rounded-full bg-[#ff3b30]/92 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-md backdrop-blur-md whitespace-nowrap">
                      {dragHint}
                    </span>
                  </div>
                )}
              </div>
            );
          })() : activeDrag?.kind === 'dock-item' ? (
            <div
              className={`pointer-events-none ${
                activeDrag.item.data.type === 'folder' ? '' : 'opacity-90'
              }`}
              style={{
                width: `${dockItemSize}px`,
                height: `${dockItemSize}px`,
              }}
            >
              {activeDrag.item.data.type === 'folder' ? (
                <FolderWidget data={activeDrag.item.data} compact onOpen={() => {}} />
              ) : (
                <BookmarkWidget data={activeDrag.item.data} compact />
              )}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

        {addModalOpen && (
          <AddWidgetModal
            open={addModalOpen}
            onExitStart={() => setAddModalClosing(true)}
            onClose={() => {
              setAddModalClosing(false);
              setAddModalOpen(false);
            }}
          />
        )}
        <WidgetGalleryPanel
          open={widgetGalleryOpen && openModalCount === 0 && !screensaverActive}
          replaceTarget={replaceWidgetTarget}
          onClose={() => {
            setWidgetGalleryOpen(false);
            setReplaceWidgetTarget(null);
          }}
          onOpenBookmarksModal={openAddLibraryModal}
          onPreviewDropLayout={setPreviewLayout}
        />
        {settingsOpen && (
          <SettingsModal
            open={settingsOpen}
            initialTab={settingsInitialTab}
            onClose={() => setSettingsOpen(false)}
          />
        )}
        {openFolderData && (
          <FolderModal
            open
            location={openFolderState?.location ?? 'grid'}
            folderId={openFolderState?.id ?? null}
            folder={openFolderData}
            originKey={openFolderState?.originKey ?? null}
            originRect={openFolderState?.originRect ?? null}
            onExitStart={() => setFolderClosing(true)}
            onClose={() => {
              setFolderClosing(false);
              setOpenFolderState(null);
            }}
          />
        )}
        {editingBookmark && (
          <BookmarkEditModal
            open
            initial={editingBookmark.data}
            onClose={() => setEditingBookmark(null)}
            onSave={(updated) => {
              if (editingBookmark.location === 'dock') {
                updateDockBookmark(editingBookmark.dockId, updated);
              } else {
                updateScreenItem(editingBookmark.screenId, editingBookmark.itemId, updated);
              }
            }}
          />
        )}
        {activeTodoModal && (
          <TodoModal
            open
            widgetData={liveTodoData}
            onUpdateWidget={(patch) => {
              if (activeTodoModal) {
                updateWidgetTarget(activeTodoModal, patch);
              }
            }}
            onClose={() => setActiveTodoModal(null)}
          />
        )}
        {notepadModalOpen && (
          <NotepadModal
            open={notepadModalOpen}
            widgetData={liveNotepadData}
            onUpdateWidget={
              liveNotepadData && activeNotepadWidgetId
                ? (patch) => updateWidgetTarget(activeNotepadWidgetId, patch)
                : undefined
            }
            onClose={() => {
              setNotepadModalOpen(false);
              setActiveNotepadWidgetId(null);
            }}
          />
        )}
        {habitsModalOpen && (
          <HabitsModal open={habitsModalOpen} onClose={() => setHabitsModalOpen(false)} />
        )}
        {liveCountdownData && (
          <CountdownModal
            open
            data={liveCountdownData}
            onUpdate={(patch) => {
              if (activeCountdownModal) {
                updateWidgetTarget(activeCountdownModal, patch);
              }
            }}
            onClose={() => setActiveCountdownModal(null)}
          />
        )}
        {liveWeatherData && (
          <WeatherModal
            open
            data={liveWeatherData}
            onUpdate={(patch) => {
              if (activeWeatherModal) {
                updateWidgetTarget(activeWeatherModal, patch);
              }
            }}
            onClose={() => setActiveWeatherModal(null)}
          />
        )}
        {liveCalendarData && (
          <CalendarModal
            open
            data={liveCalendarData}
            onUpdate={(patch) => {
              if (activeCalendarModal) {
                updateWidgetTarget(activeCalendarModal, patch);
                if (patch.weekStartsOn !== undefined) {
                  syncWidgetsByType('calendar', { weekStartsOn: patch.weekStartsOn });
                }
              }
            }}
            onClose={() => setActiveCalendarModal(null)}
          />
        )}
        {liveClockData && activeClockModal && (
          <ClockWidgetModal
            open
            data={liveClockData}
            onUpdate={(patch) => updateWidgetTarget(activeClockModal, patch)}
            onClose={() => setActiveClockModal(null)}
          />
        )}
        {liveShortcutsData && activeShortcutsModal && (
          <ShortcutsModal
            open
            data={liveShortcutsData}
            onUpdate={(patch) => updateWidgetTarget(activeShortcutsModal, patch)}
            onClose={() => setActiveShortcutsModal(null)}
          />
        )}
        {liveRssData && activeRssModal && (
          <RssModal
            open
            data={liveRssData}
            onUpdate={(patch) => updateWidgetTarget(activeRssModal, patch)}
            onClose={() => setActiveRssModal(null)}
          />
        )}
        {liveTranslateData && activeTranslateModal && (
          <TranslateModal
            open
            data={liveTranslateData}
            onUpdate={(patch) => updateWidgetTarget(activeTranslateModal, patch)}
            onOpenAiSettings={() => {
              setSettingsInitialTab('ai');
              setSettingsOpen(true);
            }}
            onClose={() => setActiveTranslateModal(null)}
          />
        )}
        <AiAssistantModal
          open={aiAssistantOpen}
          initialPrompt={aiInitialPrompt}
          initialDraftOnly={aiInitialDraftOnly}
          onConsumeInitialPrompt={() => {
            setAiInitialPrompt('');
            setAiInitialDraftOnly(false);
          }}
          onOpenAiSettings={() => {
            setAiAssistantOpen(false);
            setSettingsInitialTab('ai');
            setSettingsOpen(true);
          }}
          onClose={() => setAiAssistantOpen(false)}
        />
        {liveCalculatorData && activeCalculatorModal && (
          <CalculatorModal
            open
            data={liveCalculatorData}
            onUpdate={(patch) => updateWidgetTarget(activeCalculatorModal, patch)}
            onClose={() => setActiveCalculatorModal(null)}
          />
        )}
        {liveBookmarkFolderData && activeBookmarkFolderModal && (
          <BookmarkFolderModal
            open
            data={liveBookmarkFolderData}
            onUpdate={(patch) => updateWidgetTarget(activeBookmarkFolderModal, patch)}
            onClose={() => setActiveBookmarkFolderModal(null)}
          />
        )}
        {liveStackData && liveStackItem && activeStackModal && (
          <WidgetStackModal
            open
            stackId={activeStackModal.itemId}
            data={liveStackData}
            widthCells={liveStackItem.position.w}
            heightCells={liveStackItem.position.h}
            originItemId={activeStackModal.itemId}
            screenCandidates={modalScreenCandidates}
            renderCard={(childData, childIdx) =>
              renderWidgetDataNode(
                childData,
                liveStackItem.id,
                liveStackItem.position.w,
                liveStackItem.position.h,
                childIdx,
                true
              )
            }
            onUpdate={(patch) =>
              updateScreenItem(activeStackModal.screenId, activeStackModal.itemId, patch)
            }
            onMergeFromScreen={(sourceId) =>
              mergeWidgetsIntoStack(activeStackModal.screenId, sourceId, activeStackModal.itemId)
            }
            onReleaseChild={(childIdx) =>
              releaseStackChildToScreen(
                activeStackModal.screenId,
                activeStackModal.itemId,
                childIdx
              )
            }
            onUnstack={() =>
              unstackWidgetWithUndo(activeStackModal.screenId, activeStackModal.itemId)
            }
            onClose={() => setActiveStackModal(null)}
          />
        )}
        {liveAppearanceItem && activeAppearanceModal && (
          <WidgetAppearanceModal
            open
            item={liveAppearanceItem}
            anchorItemId={activeAppearanceModal.itemId}
            title={getWidgetDisplayLabel(liveAppearanceItem)}
            onUpdateData={(patch) =>
              updateWidgetTarget(
                {
                  screenId: activeAppearanceModal.screenId,
                  itemId: activeAppearanceModal.itemId,
                  ...(activeAppearanceModal.stackChildIndex !== undefined
                    ? { stackChildIndex: activeAppearanceModal.stackChildIndex }
                    : {}),
                },
                patch
              )
            }
            onResize={(w, h) =>
              resizeScreenItem(activeAppearanceModal.screenId, activeAppearanceModal.itemId, w, h)
            }
            onClose={() => setActiveAppearanceModal(null)}
          />
        )}

      {liveSearchData && (
        <SearchWidgetModal
          open
          data={liveSearchData}
          originKey={activeSearchModal?.originKey ?? null}
          originRect={activeSearchModal?.originRect ?? null}
          onUpdate={(patch) => {
            if (activeSearchModal) {
              updateWidgetTarget(activeSearchModal, patch);
            }
          }}
          onClose={() => setActiveSearchModal(null)}
        />
      )}

      <WidgetContextMenu
        open={!!widgetContextMenu && !!activeContextWidget && openModalCount === 0 && !screensaverActive}
        position={
          widgetContextMenu ? { x: widgetContextMenu.x, y: widgetContextMenu.y } : null
        }
        item={activeContextWidget}
        editMode={editMode}
        stackTargets={contextStackTargets}
        onClose={() => setWidgetContextMenu(null)}
        onEditWidget={(targetItem) => {
          if (widgetContextMenu) {
            const targetScreenId = widgetContextMenu.screenId;
            setWidgetContextMenu(null);
            openWidgetEditor(targetScreenId, targetItem);
          }
        }}
        onReplaceWidget={(targetItem) => {
          if (widgetContextMenu) {
            const targetScreenId = widgetContextMenu.screenId;
            setWidgetContextMenu(null);
            setReplaceWidgetTarget({
              screenId: targetScreenId,
              itemId: targetItem.id,
              w: targetItem.position.w,
              h: targetItem.position.h,
              label: getScreenItemLabel(targetItem) ?? t.widgetEditConfig,
            });
            setWidgetGalleryOpen(true);
          }
        }}
        onEditStack={(targetItem) => {
          if (widgetContextMenu) {
            const targetScreenId = widgetContextMenu.screenId;
            setWidgetContextMenu(null);
            setActiveStackModal({ screenId: targetScreenId, itemId: targetItem.id });
          }
        }}
        onResizeWidget={(targetItem, w, h) => {
          if (widgetContextMenu) {
            return resizeScreenItem(widgetContextMenu.screenId, targetItem.id, w, h);
          }
          return false;
        }}
        onMergeIntoStack={(sourceItem, targetId) => {
          if (widgetContextMenu) {
            mergeWidgetsIntoStack(widgetContextMenu.screenId, sourceItem.id, targetId);
          }
        }}
        onUnstackWidget={(targetItem) => {
          if (widgetContextMenu) {
            unstackWidgetWithUndo(widgetContextMenu.screenId, targetItem.id);
          }
        }}
        onToggleEditMode={() => {
          if (editMode) {
            setWidgetGalleryOpen(false);
          }
          setEditMode(!editMode);
        }}
        onRemoveWidget={(targetItem) => {
          if (widgetContextMenu) {
            removeScreenItemWithUndo(widgetContextMenu.screenId, targetItem.id);
          }
        }}
      />

      <DesktopContextMenu
        open={!!contextMenuPos && openModalCount === 0 && !screensaverActive}
        position={contextMenuPos}
        editMode={editMode}
        canDeleteScreen={screens.length > 1}
        onClose={() => setContextMenuPos(null)}
        onAddWidget={() => {
          setContextMenuPos(null);
          setReplaceWidgetTarget(null);
          setWidgetGalleryOpen(true);
        }}
        onOpenBookmarks={() => {
          setContextMenuPos(null);
          openAddLibraryModal();
        }}
        onNextWallpaper={() => {
          setContextMenuPos(null);
          void handleNextWallpaper();
        }}
        onOpenWallpaper={() => {
          setContextMenuPos(null);
          setSettingsInitialTab('background');
          setSettingsOpen(true);
        }}
        onToggleEditMode={() => {
          setContextMenuPos(null);
          if (editMode) {
            setWidgetGalleryOpen(false);
          }
          setEditMode(!editMode);
        }}
        onAddScreen={() => {
          setContextMenuPos(null);
          addScreen();
        }}
        onRenameScreen={() => {
          setContextMenuPos(null);
          setScreenRenameRequest({ screenId: activeScreen.id, nonce: Date.now() });
        }}
        onDeleteScreen={() => {
          setContextMenuPos(null);
          removeScreenWithUndo(activeScreen.id);
        }}
        onStartScreensaver={() => {
          setContextMenuPos(null);
          setScreensaverActive(true);
        }}
        onOpenSettings={() => {
          setContextMenuPos(null);
          setSettingsInitialTab(undefined);
          setSettingsOpen(true);
        }}
      />

      {settings.aiPetEnabled !== false && (
        <AiPetCompanion
          visible={!editMode && !screensaverActive && openModalCount === 0 && !widgetGalleryOpen}
          isDark={systemDark}
          interactionSuppressed={Boolean(activeDrag || contextMenuPos || widgetContextMenu)}
          onOpenAssistant={openAiAssistant}
          onNextWallpaper={() => {
            void handleNextWallpaper();
          }}
        />
      )}

      <ToastContainer />
      <ScreenSaverOverlay />
    </div>
  );
};

export default App;
