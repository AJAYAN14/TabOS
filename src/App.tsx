import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DndContext, DragOverlay } from '@dnd-kit/core';
import { Sparkles } from 'lucide-react';
import { useAppStore } from './store/useAppStore';
import { initSyncBridge } from './services/sync/storeBridge';
import { useNextWallpaper } from './hooks/useNextWallpaper';
import {
  DND_MODIFIERS,
  SquircleBorderOverlay,
  SquircleClipBox,
  buildSearchOriginKey,
  resolveWidgetDisplayLabel,
  type WidgetTargetRef,
} from './components/desktop/desktopDndUtils';
import { useT } from './i18n';
import { useSystemDark } from './hooks/useSystemDark';
import { BackgroundLayer } from './components/desktop/BackgroundLayer';
import { ScreenSwitcher } from './components/desktop/ScreenSwitcher';
import { ScreenGrid } from './components/desktop/ScreenGrid';
import { MobileScreenFlow } from './components/desktop/MobileScreenFlow';
import { Dock, type MinimizedDockWindow } from './components/desktop/Dock';
import {
  MacGenieEffect,
  MacWindowThumbnail,
  captureWindowSnapshot,
  computeThumbnailRectInSlot,
  resolveGenieFinishResetState,
  type GenieAnimationPayload,
  type GenieRect,
  type GenieWindowSnapshot,
} from './components/ui/MacGenieEffect';
import { DesktopContextMenu } from './components/desktop/DesktopContextMenu';
import { WidgetContextMenu } from './components/desktop/WidgetContextMenu';
import { ScreenSaverOverlay } from './components/desktop/ScreenSaverOverlay';
import { AiPetCompanion } from './components/desktop/AiPetCompanion';
import { ToastContainer } from './components/ui/ToastContainer';
import { EditModeBar } from './components/desktop/app/EditModeBar';
import {
  SHARED_WIDGET_FIELDS,
  computeHiddenMorphItemId,
  resolveAppearanceItem,
  resolveTargetWidgetData,
  type AppearanceModalTarget,
  type SearchModalTarget,
  type StackModalTarget,
} from './components/desktop/app/desktopTargetHelpers';
import { useScreenPager } from './components/desktop/app/useScreenPager';
import { useDesktopDnd } from './components/desktop/app/useDesktopDnd';
import {
  getScreenItemLabel,
  removeScreenItemWithUndo,
  removeScreenWithUndo,
  unstackWidgetWithUndo,
} from './utils/undoableDesktop';
import { MAC_WIDGET_RADIUS_CLASS } from './components/widgets/widgetTheme';
import { BookmarkWidget } from './components/widgets/BookmarkWidget';
import { FolderWidget } from './components/widgets/FolderWidget';
import {
  getUnscaledElementOriginRect,
  primeRecentOriginRect,
  type OriginRect,
} from './utils/originRect';
import { ClockWidget } from './components/widgets/ClockWidget';
import { SearchWidget } from './components/widgets/SearchWidget';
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
import { canStackWidgets } from './engine/grid';
import type {
  BookmarkData,
  BookmarkFolderWidgetData,
  CalculatorWidgetData,
  CalendarWidgetData,
  ClockData,
  CountdownWidgetData,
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
import { SystemMonitorWidget } from './components/widgets/SystemMonitorWidget';
import { ShortcutsWidget } from './components/widgets/ShortcutsWidget';
import { CalculatorWidget } from './components/widgets/CalculatorWidget';
import { RssWidget } from './components/widgets/RssWidget';
import { BookmarkFolderWidget } from './components/widgets/BookmarkFolderWidget';
import { DownloadsWidget } from './components/widgets/DownloadsWidget';
import { TranslateWidget } from './components/widgets/TranslateWidget';
import { MailWidget } from './components/widgets/MailWidget';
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
  const [todoModalOpen, setTodoModalOpen] = useState(false);
  const [notepadModalOpen, setNotepadModalOpen] = useState(false);
  const [activeNotepadWidgetId, setActiveNotepadWidgetId] = useState<WidgetTargetRef | null>(null);

  useEffect(() => {
    const handleOpenNotesApp = () => {
      setActiveNotepadWidgetId(null);
      setNotepadModalOpen(true);
    };
    const handleOpenRemindersApp = () => {
      setActiveTodoModal(null);
      setTodoModalOpen(true);
    };
    window.addEventListener('tabos:open-notes', handleOpenNotesApp);
    window.addEventListener('tabos:open-reminders', handleOpenRemindersApp);
    return () => {
      window.removeEventListener('tabos:open-notes', handleOpenNotesApp);
      window.removeEventListener('tabos:open-reminders', handleOpenRemindersApp);
    };
  }, []);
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

  const [activeSearchModal, setActiveSearchModal] = useState<SearchModalTarget | null>(null);
  const [activeCountdownModal, setActiveCountdownModal] = useState<WidgetTargetRef | null>(null);
  const [activeWeatherModal, setActiveWeatherModal] = useState<WidgetTargetRef | null>(null);
  const [activeCalendarModal, setActiveCalendarModal] = useState<WidgetTargetRef | null>(null);
  const [activeShortcutsModal, setActiveShortcutsModal] = useState<WidgetTargetRef | null>(null);
  const [activeRssModal, setActiveRssModal] = useState<WidgetTargetRef | null>(null);
  const [activeTranslateModal, setActiveTranslateModal] = useState<WidgetTargetRef | null>(null);
  const [aiAssistantOpen, setAiAssistantOpen] = useState(false);
  const [aiAssistantMinimized, setAiAssistantMinimized] = useState(false);
  const [aiGenieHiding, setAiGenieHiding] = useState(false);
  const [aiSkipEnterAnim, setAiSkipEnterAnim] = useState(false);
  const [aiDockThumbHidden, setAiDockThumbHidden] = useState(false);
  const [aiMinimizedSnapshot, setAiMinimizedSnapshot] =
    useState<GenieWindowSnapshot | null>(null);
  const [geniePayload, setGeniePayload] = useState<GenieAnimationPayload | null>(null);
  const genieBusyRef = useRef(false);
  const genieSeqRef = useRef(0);
  const aiDialogElRef = useRef<HTMLDivElement | null>(null);
  const aiBackdropElRef = useRef<HTMLDivElement | null>(null);
  const minimizedSlotRefs = useRef<Record<string, HTMLElement | null>>({});
  const [aiInitialPrompt, setAiInitialPrompt] = useState<string>('');
  const [aiInitialDraftOnly, setAiInitialDraftOnly] = useState(false);

  const resolveDockGenieTargetRect = useCallback(
    (
      id: string,
      snapshot?: GenieWindowSnapshot | null,
      slotOverride?: HTMLElement | null
    ): GenieRect => {
      const slotEl = slotOverride ?? minimizedSlotRefs.current[id];
      if (slotEl) {
        const thumbCanvas = slotEl.querySelector<HTMLElement>(
          '[data-genie-thumb-canvas="true"]'
        );
        if (thumbCanvas) {
          const cr = thumbCanvas.getBoundingClientRect();
          if (cr.width > 2 && cr.height > 2) {
            return {
              left: cr.left,
              top: cr.top,
              width: cr.width,
              height: cr.height,
            };
          }
        }
        const rect = slotEl.getBoundingClientRect();
        if (rect.width > 4 && rect.height > 4) {
          const slotRect: GenieRect = {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          };
          return snapshot
            ? computeThumbnailRectInSlot(slotRect, snapshot.width, snapshot.height)
            : slotRect;
        }
      }
      const size = Math.max(40, dockItemSize || 52);
      const dockEl = document.querySelector<HTMLElement>('.glass-dock');
      const fallbackSlot: GenieRect = dockEl
        ? (() => {
            const dr = dockEl.getBoundingClientRect();
            return {
              left: dr.right - size - 14,
              top: dr.top + (dr.height - size) / 2,
              width: size,
              height: size,
            };
          })()
        : {
            left: Math.max(0, window.innerWidth / 2 + 120),
            top: Math.max(0, window.innerHeight - size - 24),
            width: size,
            height: size,
          };
      return snapshot
        ? computeThumbnailRectInSlot(fallbackSlot, snapshot.width, snapshot.height)
        : fallbackSlot;
    },
    [dockItemSize]
  );

  const handleMinimizeAiAssistant = useCallback(
    async (dialogEl: HTMLDivElement | null) => {
      if (geniePayload || genieBusyRef.current) return;
      const sourceEl = dialogEl ?? aiDialogElRef.current;
      if (!sourceEl) {
        setAiDockThumbHidden(false);
        setAiAssistantMinimized(true);
        setAiAssistantOpen(false);
        return;
      }
      const sr = sourceEl.getBoundingClientRect();
      if (sr.width < 4 || sr.height < 4) {
        setAiDockThumbHidden(false);
        setAiAssistantMinimized(true);
        setAiAssistantOpen(false);
        return;
      }
      genieBusyRef.current = true;
      try {
        const snapshot = await captureWindowSnapshot(sourceEl);
        const sourceRect: GenieRect = {
          left: sr.left,
          top: sr.top,
          width: sr.width,
          height: sr.height,
        };
        setAiDockThumbHidden(true);
        setAiMinimizedSnapshot(snapshot);
        setAiAssistantMinimized(true);
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve())
        );
        const targetRect = resolveDockGenieTargetRect('ai-assistant', snapshot);
        genieSeqRef.current += 1;
        setGeniePayload({
          id: genieSeqRef.current,
          mode: 'minimize',
          sourceRect,
          targetRect,
          snapshot,
          backdropEl: aiBackdropElRef.current,
        });
      } finally {
        genieBusyRef.current = false;
      }
    },
    [geniePayload, resolveDockGenieTargetRect]
  );

  const restoreMinimizedAiAssistant = useCallback(
    (slotEl?: HTMLElement | null) => {
      if (!aiAssistantMinimized || geniePayload || genieBusyRef.current) return;
      genieBusyRef.current = true;

      const targetRect = resolveDockGenieTargetRect(
        'ai-assistant',
        aiMinimizedSnapshot,
        slotEl ?? null
      );

      setAiSkipEnterAnim(true);
      setAiGenieHiding(true);
      setAiAssistantOpen(true);

      requestAnimationFrame(async () => {
        try {
          const dialogEl = aiDialogElRef.current;
          if (!dialogEl) {
            if (aiBackdropElRef.current) {
              aiBackdropElRef.current.style.opacity = '';
            }
            setAiGenieHiding(false);
            setAiDockThumbHidden(false);
            setAiSkipEnterAnim(false);
            setAiAssistantMinimized(false);
            setAiMinimizedSnapshot(null);
            return;
          }
          const sr = dialogEl.getBoundingClientRect();
          if (sr.width < 4 || sr.height < 4) {
            if (aiBackdropElRef.current) {
              aiBackdropElRef.current.style.opacity = '';
            }
            setAiGenieHiding(false);
            setAiDockThumbHidden(false);
            setAiSkipEnterAnim(false);
            setAiAssistantMinimized(false);
            setAiMinimizedSnapshot(null);
            return;
          }
          const sizeMismatch =
            !aiMinimizedSnapshot ||
            Math.abs(aiMinimizedSnapshot.width - sr.width) > 8 ||
            Math.abs(aiMinimizedSnapshot.height - sr.height) > 8;
          const snapshot = sizeMismatch
            ? await captureWindowSnapshot(dialogEl)
            : aiMinimizedSnapshot;
          genieSeqRef.current += 1;
          setGeniePayload({
            id: genieSeqRef.current,
            mode: 'restore',
            sourceRect: {
              left: sr.left,
              top: sr.top,
              width: sr.width,
              height: sr.height,
            },
            targetRect,
            snapshot,
            backdropEl: aiBackdropElRef.current,
          });
        } finally {
          genieBusyRef.current = false;
        }
      });
    },
    [aiAssistantMinimized, aiMinimizedSnapshot, geniePayload, resolveDockGenieTargetRect]
  );

  const handleRestoreMinimizedWindow = useCallback(
    (id: string, slotEl: HTMLElement | null) => {
      if (id !== 'ai-assistant') return;
      restoreMinimizedAiAssistant(slotEl);
    },
    [restoreMinimizedAiAssistant]
  );

  const handleGenieFirstFrame = useCallback((started: GenieAnimationPayload) => {
    if (started.mode === 'minimize') {
      setAiGenieHiding(true);
    } else {
      setAiDockThumbHidden(true);
    }
  }, []);

  const handleGenieComplete = useCallback((finished: GenieAnimationPayload) => {
    setGeniePayload((prev) => (prev && prev.id === finished.id ? null : prev));
    const reset = resolveGenieFinishResetState(finished.mode);
    setAiDockThumbHidden(reset.aiDockThumbHidden);
    setAiGenieHiding(reset.aiGenieHiding);
    setAiSkipEnterAnim(reset.aiSkipEnterAnim);
    if (reset.closeWindow) {
      setAiAssistantOpen(false);
    }
    if (reset.clearMinimized) {
      setAiAssistantMinimized(false);
      setAiMinimizedSnapshot(null);
    }
  }, []);

  const minimizedDockWindows = useMemo<MinimizedDockWindow[]>(() => {
    if (!aiAssistantMinimized) return [];
    const fallbackIcon = (
      <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-[25.6%] bg-gradient-to-br from-[#0a84ff] via-[#5e5ce6] to-[#bf5af2] text-white">
        <Sparkles className="h-[46%] w-[46%]" strokeWidth={2} />
      </span>
    );
    const badgeIcon = (
      <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#0a84ff] via-[#5e5ce6] to-[#bf5af2] text-white">
        <Sparkles className="h-[62%] w-[62%]" strokeWidth={2.2} />
      </span>
    );
    return [
      {
        id: 'ai-assistant',
        label: t.aiAssistantTitle ?? 'AI 助手',
        hiddenDuringGenie: aiDockThumbHidden,
        icon: (
          <MacWindowThumbnail
            snapshot={aiMinimizedSnapshot}
            badgeIcon={badgeIcon}
            fallbackIcon={fallbackIcon}
          />
        ),
      },
    ];
  }, [aiAssistantMinimized, aiDockThumbHidden, aiMinimizedSnapshot, t]);

  const openAiAssistant = useCallback(
    (prompt?: string, options?: { draftOnly?: boolean }) => {
      if (geniePayload || genieBusyRef.current) return;
      if (prompt) {
        setAiInitialPrompt(prompt);
        setAiInitialDraftOnly(Boolean(options?.draftOnly));
      } else {
        setAiInitialPrompt('');
        setAiInitialDraftOnly(false);
      }
      if (aiAssistantMinimized) {
        restoreMinimizedAiAssistant();
        return;
      }
      setAiSkipEnterAnim(false);
      setAiGenieHiding(false);
      setAiDockThumbHidden(false);
      setAiAssistantOpen(true);
    },
    [aiAssistantMinimized, geniePayload, restoreMinimizedAiAssistant]
  );

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        if (screensaverActive || geniePayload || genieBusyRef.current) return;
        e.preventDefault();
        if (aiAssistantOpen) {
          setAiSkipEnterAnim(false);
          setAiDockThumbHidden(false);
          setAiAssistantMinimized(false);
          setAiAssistantOpen(false);
        } else if (aiAssistantMinimized) {
          restoreMinimizedAiAssistant();
        } else if (openModalCount === 0) {
          setAiSkipEnterAnim(false);
          setAiDockThumbHidden(false);
          setAiAssistantMinimized(false);
          setAiAssistantOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [
    aiAssistantMinimized,
    aiAssistantOpen,
    geniePayload,
    openModalCount,
    restoreMinimizedAiAssistant,
    screensaverActive,
  ]);

  const [activeCalculatorModal, setActiveCalculatorModal] = useState<WidgetTargetRef | null>(null);
  const [activeBookmarkFolderModal, setActiveBookmarkFolderModal] =
    useState<WidgetTargetRef | null>(null);
  const [activeStackModal, setActiveStackModal] = useState<StackModalTarget | null>(null);
  const [activeAppearanceModal, setActiveAppearanceModal] =
    useState<AppearanceModalTarget | null>(null);

  const handleNextWallpaper = useNextWallpaper();

  useEffect(() => {
    hydrate();
    void initSyncBridge();
  }, [hydrate]);

  const activeIdx = Math.max(
    0,
    screens.findIndex((sc) => sc.id === activeScreenId)
  );
  const activeScreen = screens[activeIdx] ?? screens[0];

  const isContextMenuOpen = Boolean(contextMenuPos || widgetContextMenu);
  const isDraggingRef = useRef(false);

  const {
    viewportRef,
    screenTrackRef,
    resetViewportScroll,
    triggerScreenBounce,
    handleViewportPointerDown,
    handleViewportPointerUp,
    handleViewportPointerCancel,
  } = useScreenPager({
    hydrated,
    screens,
    activeIdx,
    setActiveScreen,
    cellSize,
    gap,
    viewportMode,
    editMode,
    openModalCount,
    screensaverActive,
    isDraggingRef,
    isContextMenuOpen,
  });

  const {
    sensors,
    dockPriorityCollision,
    activeDrag,
    previewLayout,
    setPreviewLayout,
    mergeTargetId,
    mergeTargetKind,
    dragHint,
    dockInsertIndex,
    dropAnimation,
    handleDragStart,
    handleDragMove,
    handleDragEnd,
    handleDragCancel,
  } = useDesktopDnd({
    screens,
    activeScreen,
    dock,
    cellSize,
    gap,
    dockItemSize,
    editMode,
    lang: settings.lang,
    stackLimitHint: t.stackLimitHint,
    resetViewportScroll,
    setActiveScreen,
    addScreen,
    commitGridLayout,
    mergeBookmarkIntoTarget,
    mergeWidgetsIntoStack,
    mergeWidgetsIntoStackAcrossScreens,
    moveScreenItemToScreen,
    moveScreenItemToDock,
    reorderDock,
    reorderDockToIndex,
    moveDockItemToScreen,
    onDragStartEditMode: () => setWidgetGalleryOpen(false),
  });

  isDraggingRef.current = Boolean(activeDrag);

  useGlobalDesktopEffects({
    onEdgeBounce: triggerScreenBounce,
    isDragging: Boolean(activeDrag),
    isContextMenuOpen,
  });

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
        case 'system-monitor':
          return (
            <SystemMonitorWidget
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
        case 'mail':
          return (
            <MailWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
              onOpenMailSettings={() => {
                if (!editMode) {
                  setSettingsInitialTab('mail');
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
      openAiAssistant,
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

  const liveSearchData = resolveTargetWidgetData<SearchData>(screens, activeSearchModal, 'search');
  const liveCountdownData = resolveTargetWidgetData<CountdownWidgetData>(
    screens,
    activeCountdownModal,
    'countdown'
  );
  const liveWeatherData = resolveTargetWidgetData<WeatherWidgetData>(
    screens,
    activeWeatherModal,
    'weather'
  );
  const liveTodoData = resolveTargetWidgetData<TodoWidgetData>(screens, activeTodoModal, 'todo');
  const liveCalendarData = resolveTargetWidgetData<CalendarWidgetData>(
    screens,
    activeCalendarModal,
    'calendar'
  );
  const liveClockData = resolveTargetWidgetData<ClockData>(screens, activeClockModal, 'clock');
  const liveNotepadData = resolveTargetWidgetData<NotepadWidgetData>(
    screens,
    activeNotepadWidgetId,
    'notepad'
  );
  const liveShortcutsData = resolveTargetWidgetData<ShortcutsWidgetData>(
    screens,
    activeShortcutsModal,
    'shortcuts'
  );
  const liveRssData = resolveTargetWidgetData<RssWidgetData>(screens, activeRssModal, 'rss');
  const liveTranslateData = resolveTargetWidgetData<TranslateWidgetData>(
    screens,
    activeTranslateModal,
    'translate'
  );
  const liveCalculatorData = resolveTargetWidgetData<CalculatorWidgetData>(
    screens,
    activeCalculatorModal,
    'calculator'
  );
  const liveBookmarkFolderData = resolveTargetWidgetData<BookmarkFolderWidgetData>(
    screens,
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

  const liveAppearanceItem = resolveAppearanceItem(screens, activeAppearanceModal);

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
        <EditModeBar
          systemDark={systemDark}
          widgetGalleryOpen={widgetGalleryOpen}
          addWidgetLabel={t.addWidget}
          doneLabel={t.done}
          onToggleGallery={() => {
            setReplaceWidgetTarget(null);
            setWidgetGalleryOpen((prev) => !prev);
          }}
          onDone={() => {
            setWidgetGalleryOpen(false);
            setReplaceWidgetTarget(null);
            setEditMode(false);
          }}
        />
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
          <div ref={screenTrackRef} className="flex h-full w-full will-change-transform">
            {screens.map((sc) => {
              const hiddenMorphItemId = computeHiddenMorphItemId(
                sc,
                activeStackModal,
                activeSearchModal
              );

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
          minimizedWindows={minimizedDockWindows}
          onRestoreMinimizedWindow={handleRestoreMinimizedWindow}
          minimizedSlotRefs={minimizedSlotRefs}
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
      {(activeTodoModal || todoModalOpen) && (
        <TodoModal
          open
          widgetData={activeTodoModal ? liveTodoData : null}
          onUpdateWidget={
            activeTodoModal
              ? (patch) => updateWidgetTarget(activeTodoModal, patch)
              : undefined
          }
          onClose={() => {
            setActiveTodoModal(null);
            setTodoModalOpen(false);
          }}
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
        minimized={aiAssistantMinimized}
        initialPrompt={aiInitialPrompt}
        initialDraftOnly={aiInitialDraftOnly}
        onConsumeInitialPrompt={() => {
          setAiInitialPrompt('');
          setAiInitialDraftOnly(false);
        }}
        onOpenAiSettings={() => {
          setAiSkipEnterAnim(false);
          setAiDockThumbHidden(false);
          setAiAssistantMinimized(false);
          setAiAssistantOpen(false);
          setSettingsInitialTab('ai');
          setSettingsOpen(true);
        }}
        onMinimize={() => {
          setAiSkipEnterAnim(false);
          setAiDockThumbHidden(false);
          setAiAssistantMinimized(true);
          setAiAssistantOpen(false);
        }}
        onMinimizeWindow={handleMinimizeAiAssistant}
        dialogElementRef={aiDialogElRef}
        backdropElementRef={aiBackdropElRef}
        hiddenForGenie={aiGenieHiding}
        skipEnterAnimation={aiSkipEnterAnim}
        onClose={() => {
          setAiSkipEnterAnim(false);
          setAiGenieHiding(false);
          setAiDockThumbHidden(false);
          setAiAssistantMinimized(false);
          setAiAssistantOpen(false);
        }}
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
        open={
          !!widgetContextMenu &&
          !!activeContextWidget &&
          openModalCount === 0 &&
          !screensaverActive
        }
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

      <MacGenieEffect
        payload={geniePayload}
        onFirstFrame={handleGenieFirstFrame}
        onComplete={handleGenieComplete}
      />
      <ToastContainer />
      <ScreenSaverOverlay />
    </div>
  );
};

export default App;
