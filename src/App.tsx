import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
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
} from '@dnd-kit/core';
import { DOCK_MAX_LENGTH, useAppStore } from './store/useAppStore';
import { BackgroundLayer } from './components/desktop/BackgroundLayer';
import { ScreenSwitcher } from './components/desktop/ScreenSwitcher';
import { ScreenGrid } from './components/desktop/ScreenGrid';
import { MobileScreenFlow } from './components/desktop/MobileScreenFlow';
import { Dock } from './components/desktop/Dock';
import { DesktopContextMenu } from './components/desktop/DesktopContextMenu';
import { ScreenSaverOverlay } from './components/desktop/ScreenSaverOverlay';
import { BookmarkWidget } from './components/widgets/BookmarkWidget';
import { FolderWidget } from './components/widgets/FolderWidget';
import { ClockWidget, ClockWidgetModal } from './components/widgets/ClockWidget';
import { SearchWidget, type SearchOriginRect } from './components/widgets/SearchWidget';
import { SearchWidgetModal } from './components/modals/SearchWidgetModal';
import { FolderModal } from './components/modals/FolderModal';
import { TodoWidget } from './components/widgets/TodoWidget';
import { NotepadWidget } from './components/widgets/NotepadWidget';
import { HabitsWidget } from './components/widgets/HabitsWidget';
import { ImageWidget } from './components/widgets/ImageWidget';
import { CountdownWidget } from './components/widgets/CountdownWidget';
import { WeatherWidget } from './components/widgets/WeatherWidget';
import { CalendarWidget } from './components/widgets/CalendarWidget';
import { useGridMetrics } from './hooks/useGridMetrics';
import { useGlobalDesktopEffects } from './hooks/useGlobalDesktopEffects';
import { useViewportMode } from './hooks/useViewportMode';
import { GRID_COLS, GRID_ROWS, resolveGridInsert, resolveGridMove } from './engine/grid';
import type {
  BookmarkData,
  CalendarWidgetData,
  CountdownWidgetData,
  DockItem,
  FolderData,
  ImageWidgetData,
  ScreenItem,
  SearchData,
  WeatherWidgetData,
} from './types';

const AddWidgetModal = lazy(() =>
  import('./components/modals/AddWidgetModal').then((m) => ({ default: m.AddWidgetModal }))
);
const BookmarkEditModal = lazy(() =>
  import('./components/modals/BookmarkEditModal').then((m) => ({ default: m.BookmarkEditModal }))
);
import type { SettingsTab } from './components/modals/SettingsModal';
const SettingsModal = lazy(() =>
  import('./components/modals/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const TodoModal = lazy(() =>
  import('./components/modals/TodoModal').then((m) => ({ default: m.TodoModal }))
);
const NotepadModal = lazy(() =>
  import('./components/modals/NotepadModal').then((m) => ({ default: m.NotepadModal }))
);
const HabitsModal = lazy(() =>
  import('./components/modals/HabitsModal').then((m) => ({ default: m.HabitsModal }))
);
const ImageConfigModal = lazy(() =>
  import('./components/modals/ImageConfigModal').then((m) => ({ default: m.ImageConfigModal }))
);
const CountdownModal = lazy(() =>
  import('./components/modals/CountdownModal').then((m) => ({ default: m.CountdownModal }))
);
const WeatherModal = lazy(() =>
  import('./components/modals/WeatherModal').then((m) => ({ default: m.WeatherModal }))
);
const CalendarModal = lazy(() =>
  import('./components/modals/CalendarModal').then((m) => ({ default: m.CalendarModal }))
);

export const App: React.FC = () => {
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
  const openModalCount = useAppStore((s) => s.openModalCount);
  const screensaverActive = useAppStore((s) => s.screensaverActive);
  const setScreensaverActive = useAppStore((s) => s.setScreensaverActive);
  const commitGridLayout = useAppStore((s) => s.commitGridLayout);
  const mergeBookmarkIntoTarget = useAppStore((s) => s.mergeBookmarkIntoTarget);
  const moveScreenItemToScreen = useAppStore((s) => s.moveScreenItemToScreen);
  const moveScreenItemToDock = useAppStore((s) => s.moveScreenItemToDock);
  const reorderDock = useAppStore((s) => s.reorderDock);
  const moveDockItemToScreen = useAppStore((s) => s.moveDockItemToScreen);
  const updateDockBookmark = useAppStore((s) => s.updateDockBookmark);
  const updateScreenItem = useAppStore((s) => s.updateScreenItem);
  const { cellSize, gap, dockItemSize } = useGridMetrics();
  const viewportMode = useViewportMode();

  const [previewLayout, setPreviewLayout] = useState<ScreenItem[] | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState<string | null>(null);
  const [dockInsertIndex, setDockInsertIndex] = useState<number | null>(null);
  const [activeDrag, setActiveDrag] = useState<
    | { kind: 'grid-item'; item: ScreenItem }
    | { kind: 'dock-item'; item: DockItem }
    | null
  >(null);

  const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dwellCandidateRef = useRef<string | null>(null);
  const edgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const edgeDirRef = useRef<'left' | 'right' | null>(null);
  const crossScreenMovedRef = useRef(false);
  const latestPreviewRef = useRef<ScreenItem[] | null>(null);
  const mergeTargetRef = useRef<string | null>(null);
  const dockInsertIndexRef = useRef<number | null>(null);
  const dockPreviewKeyRef = useRef<string | null>(null);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('general');
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [todoModalOpen, setTodoModalOpen] = useState(false);
  const [notepadModalOpen, setNotepadModalOpen] = useState(false);
  const [habitsModalOpen, setHabitsModalOpen] = useState(false);
  const [clockModalOpen, setClockModalOpen] = useState(false);

  const [openFolderState, setOpenFolderState] = useState<{
    location: 'grid' | 'dock';
    id: string;
  } | null>(null);

  const [editingBookmark, setEditingBookmark] = useState<
    | { location: 'grid'; screenId: string; itemId: string; data: BookmarkData }
    | { location: 'dock'; dockId: string; data: BookmarkData }
    | null
  >(null);

  const [activeSearchModal, setActiveSearchModal] = useState<{
    screenId: string;
    itemId: string;
    originRect?: SearchOriginRect;
  } | null>(null);

  const [editingImage, setEditingImage] = useState<{
    screenId: string;
    itemId: string;
  } | null>(null);

  const [activeCountdownModal, setActiveCountdownModal] = useState<{
    screenId: string;
    itemId: string;
  } | null>(null);

  const [activeWeatherModal, setActiveWeatherModal] = useState<{
    screenId: string;
    itemId: string;
  } | null>(null);

  const [activeCalendarModal, setActiveCalendarModal] = useState<{
    screenId: string;
    itemId: string;
  } | null>(null);

  const [screenTransitionReady, setScreenTransitionReady] = useState(false);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!hydrated) return;
    const rafId = requestAnimationFrame(() => {
      setScreenTransitionReady(true);
    });
    return () => cancelAnimationFrame(rafId);
  }, [hydrated]);

  useGlobalDesktopEffects();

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

  const handleNavigateEdge = useCallback(
    (dir: 'prev' | 'next') => {
      if (dir === 'prev' && activeIdx > 0) {
        setActiveScreen(screens[activeIdx - 1].id);
      } else if (dir === 'next' && activeIdx < screens.length - 1) {
        setActiveScreen(screens[activeIdx + 1].id);
      }
    },
    [activeIdx, screens, setActiveScreen]
  );

  const clearDwellTimer = () => {
    if (dwellTimerRef.current) {
      clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
    dwellCandidateRef.current = null;
  };

  const clearEdgeTimer = () => {
    if (edgeTimerRef.current) {
      clearTimeout(edgeTimerRef.current);
      edgeTimerRef.current = null;
    }
    edgeDirRef.current = null;
  };

  const computeDockInsertIndex = (dragCenterX: number, hasActiveSlot: boolean): number => {
    if (dock.length === 0) return 0;
    const listEl = document.getElementById('dock-items-list');
    if (!listEl) return dock.length;
    const listRect = listEl.getBoundingClientRect();
    const gapPx = parseFloat(getComputedStyle(listEl).columnGap) || 0;
    const step = dockItemSize + gapPx;
    if (step <= 0) return dock.length;
    const raw = hasActiveSlot
      ? (dragCenterX - listRect.left - dockItemSize / 2) / step
      : (dragCenterX - listRect.left) / step;
    return Math.max(0, Math.min(dock.length, Math.round(raw)));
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

  const handleDragStart = (e: DragStartEvent) => {
    clearDwellTimer();
    clearEdgeTimer();
    crossScreenMovedRef.current = false;
    setMergeTargetId(null);
    mergeTargetRef.current = null;
    setDockInsertIndex(null);
    dockInsertIndexRef.current = null;
    dockPreviewKeyRef.current = null;
    const activeData = e.active.data.current as
      | { kind: 'grid-item'; screenId: string; item: ScreenItem }
      | { kind: 'dock-item'; dockId: string; item: DockItem }
      | undefined;
    if (activeData?.kind === 'grid-item') {
      setActiveDrag({ kind: 'grid-item', item: activeData.item });
      setPreviewLayout(activeScreen.layout);
      latestPreviewRef.current = activeScreen.layout;
    } else if (activeData?.kind === 'dock-item') {
      setActiveDrag({ kind: 'dock-item', item: activeData.item });
    } else {
      setActiveDrag(null);
    }
  };

  const handleDragMove = (e: DragMoveEvent) => {
    if (crossScreenMovedRef.current) return;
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
    const rect = e.active.rect.current.translated;
    const overKind = (e.over?.data.current as { kind?: string } | undefined)?.kind;
    const isOverDock = overKind === 'dock' || overKind === 'dock-slot';
    const canInsertDock =
      (item.data.type === 'bookmark' || item.data.type === 'folder') &&
      dock.length < DOCK_MAX_LENGTH;

    if (isOverDock && canInsertDock && rect) {
      clearDwellTimer();
      clearEdgeTimer();
      if (mergeTargetRef.current) {
        mergeTargetRef.current = null;
        setMergeTargetId(null);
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

    // Edge drag cross-screen paging (800ms)
    if (rect) {
      const centerX = rect.left + rect.width / 2;
      const gridEl = document.getElementById(`screen-grid-${activeScreen.id}`);
      const gridRect = gridEl?.getBoundingClientRect();
      const leftEdge = gridRect ? Math.max(40, gridRect.left) : 48;
      const rightEdge = gridRect ? Math.min(window.innerWidth - 40, gridRect.right) : window.innerWidth - 48;

      const dir: 'left' | 'right' | null =
        centerX < leftEdge ? 'left' : centerX > rightEdge ? 'right' : null;
      if (dir) {
        if (edgeDirRef.current !== dir) {
          clearEdgeTimer();
          edgeDirRef.current = dir;
          edgeTimerRef.current = setTimeout(() => {
            const latest = useAppStore.getState();
            const idx = latest.screens.findIndex((s) => s.id === latest.activeScreenId);
            let moved = false;
            if (dir === 'left' && idx > 0) {
              moved = moveScreenItemToScreen(activeData.screenId, item.id, latest.screens[idx - 1].id);
            } else if (dir === 'right') {
              const isLastAndOnlyItem =
                idx === latest.screens.length - 1 && latest.screens[idx].layout.length <= 1;
              if (!isLastAndOnlyItem) {
                const targetId =
                  idx < latest.screens.length - 1 ? latest.screens[idx + 1].id : addScreen();
                moved = moveScreenItemToScreen(activeData.screenId, item.id, targetId);
              }
            }
            if (moved) {
              crossScreenMovedRef.current = true;
              clearDwellTimer();
              setActiveDrag(null);
              setDockInsertIndex(null);
              dockInsertIndexRef.current = null;
              setMergeTargetId(null);
              mergeTargetRef.current = null;
              setPreviewLayout(null);
              latestPreviewRef.current = null;
            }
            clearEdgeTimer();
          }, 800);
        }
      } else {
        clearEdgeTimer();
      }
    }

    const step = cellSize + gap;
    const rawX = item.position.x + e.delta.x / step;
    const rawY = item.position.y + e.delta.y / step;

    if (item.data.type === 'bookmark') {
      const draggedBm = item.data;
      const centerTarget = activeScreen.layout.find(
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
            setMergeTargetId(centerTarget.id);

            const previewWithFolder: ScreenItem[] = activeScreen.layout.map((entry) => {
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
          setMergeTargetId(null);
        }
      }
    }

    const targetX = Math.max(0, Math.min(Math.round(rawX), GRID_COLS - item.position.w));
    const targetY = Math.max(0, Math.min(Math.round(rawY), GRID_ROWS - item.position.h));

    const next = resolveGridMove(activeScreen.layout, item.id, targetX, targetY);
    if (next) {
      latestPreviewRef.current = next;
      setPreviewLayout(next);
    }
  };

  const handleDragEnd = (e: DragEndEvent) => {
    clearDwellTimer();
    clearEdgeTimer();
    const activeData = e.active.data.current as
      | { kind: 'grid-item'; screenId: string; item: ScreenItem }
      | { kind: 'dock-item'; dockId: string }
      | undefined;
    const overData = e.over?.data.current as
      | { kind: 'dock' }
      | { kind: 'dock-slot'; dockId: string }
      | { kind: 'screen'; screenId: string }
      | undefined;

    const wasCrossScreenMoved = crossScreenMovedRef.current;
    crossScreenMovedRef.current = false;

    const finalMergeTarget = mergeTargetRef.current;
    const finalPreview = latestPreviewRef.current;
    const finalDockInsertIndex = dockInsertIndexRef.current;

    setActiveDrag(null);
    setDockInsertIndex(null);
    dockInsertIndexRef.current = null;
    dockPreviewKeyRef.current = null;
    setMergeTargetId(null);
    mergeTargetRef.current = null;
    setPreviewLayout(null);
    latestPreviewRef.current = null;

    if (!activeData || wasCrossScreenMoved) return;

    // Dock item dragged: reorder in Dock OR move out to exact desktop cell under cursor
    if (activeData.kind === 'dock-item') {
      if (overData?.kind === 'dock-slot') {
        reorderDock(activeData.dockId, overData.dockId);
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
      return;
    }

    if (finalMergeTarget) {
      mergeBookmarkIntoTarget(activeData.screenId, activeData.item.id, finalMergeTarget);
      return;
    }

    if (finalPreview) {
      commitGridLayout(activeData.screenId, finalPreview);
    }
  };

  const handleDragCancel = () => {
    clearDwellTimer();
    clearEdgeTimer();
    setActiveDrag(null);
    setDockInsertIndex(null);
    dockInsertIndexRef.current = null;
    dockPreviewKeyRef.current = null;
    setMergeTargetId(null);
    mergeTargetRef.current = null;
    setPreviewLayout(null);
    latestPreviewRef.current = null;
  };

  const renderWidget = useCallback(
    (item: ScreenItem) => {
      switch (item.data.type) {
        case 'bookmark':
          return (
            <BookmarkWidget
              data={item.data}
              editMode={editMode}
              onEdit={() =>
                setEditingBookmark({
                  location: 'grid',
                  screenId: activeScreen.id,
                  itemId: item.id,
                  data: item.data as BookmarkData,
                })
              }
            />
          );
        case 'folder':
          return (
            <FolderWidget
              data={item.data}
              onOpen={() => {
                if (!editMode) setOpenFolderState({ location: 'grid', id: item.id });
              }}
            />
          );
        case 'clock':
          return (
            <ClockWidget
              data={item.data}
              onOpenModal={() => {
                if (!editMode) setClockModalOpen(true);
              }}
            />
          );
        case 'search':
          return (
            <SearchWidget
              data={item.data}
              hidden={
                activeSearchModal?.screenId === activeScreen.id &&
                activeSearchModal?.itemId === item.id
              }
              onUpdate={(patch) => updateScreenItem(activeScreen.id, item.id, patch)}
              onOpenModal={(originRect) => {
                if (!editMode) {
                  setActiveSearchModal({
                    screenId: activeScreen.id,
                    itemId: item.id,
                    originRect,
                  });
                }
              }}
            />
          );
        case 'todo':
          return (
            <TodoWidget
              data={item.data}
              widthCells={item.position.w}
              heightCells={item.position.h}
              onOpenModal={() => {
                if (!editMode) setTodoModalOpen(true);
              }}
            />
          );
        case 'notepad':
          return (
            <NotepadWidget
              data={item.data}
              widthCells={item.position.w}
              onOpenModal={() => {
                if (!editMode) setNotepadModalOpen(true);
              }}
            />
          );
        case 'habits':
          return (
            <HabitsWidget
              data={item.data}
              widthCells={item.position.w}
              heightCells={item.position.h}
              onOpenModal={() => {
                if (!editMode) setHabitsModalOpen(true);
              }}
            />
          );
        case 'image':
          return (
            <ImageWidget
              data={item.data}
              onUpdate={(patch) => updateScreenItem(activeScreen.id, item.id, patch)}
              onOpenConfig={() => {
                if (!editMode) setEditingImage({ screenId: activeScreen.id, itemId: item.id });
              }}
            />
          );
        case 'countdown':
          return (
            <CountdownWidget
              data={item.data}
              widthCells={item.position.w}
              onUpdate={(patch) => updateScreenItem(activeScreen.id, item.id, patch)}
              onOpenModal={() => {
                if (!editMode) {
                  setActiveCountdownModal({ screenId: activeScreen.id, itemId: item.id });
                }
              }}
            />
          );
        case 'weather':
          return (
            <WeatherWidget
              data={item.data}
              widthCells={item.position.w}
              heightCells={item.position.h}
              onUpdate={(patch) => updateScreenItem(activeScreen.id, item.id, patch)}
              onOpenModal={() => {
                if (!editMode) {
                  setActiveWeatherModal({ screenId: activeScreen.id, itemId: item.id });
                }
              }}
            />
          );
        case 'calendar':
          return (
            <CalendarWidget
              data={item.data}
              widthCells={item.position.w}
              heightCells={item.position.h}
              onOpenModal={() => {
                if (!editMode) {
                  setActiveCalendarModal({ screenId: activeScreen.id, itemId: item.id });
                }
              }}
            />
          );
      }
    },
    [
      activeScreen.id,
      activeSearchModal?.itemId,
      activeSearchModal?.screenId,
      editMode,
      updateScreenItem,
    ]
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

  const liveSearchData = activeSearchModal
    ? (activeScreen.layout.find((i) => i.id === activeSearchModal.itemId)?.data as
        | SearchData
        | undefined) ?? null
    : null;

  const liveImageData = editingImage
    ? (activeScreen.layout.find((i) => i.id === editingImage.itemId)?.data as
        | ImageWidgetData
        | undefined) ?? null
    : null;

  const liveCountdownData = activeCountdownModal
    ? (activeScreen.layout.find((i) => i.id === activeCountdownModal.itemId)?.data as
        | CountdownWidgetData
        | undefined) ?? null
    : null;

  const liveWeatherData = activeWeatherModal
    ? (activeScreen.layout.find((i) => i.id === activeWeatherModal.itemId)?.data as
        | WeatherWidgetData
        | undefined) ?? null
    : null;

  const liveCalendarData = activeCalendarModal
    ? (activeScreen.layout.find((i) => i.id === activeCalendarModal.itemId)?.data as
        | CalendarWidgetData
        | undefined) ?? null
    : null;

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
        return;
      }
      if (target?.closest('[data-dock-container="true"]')) {
        setContextMenuPos(null);
        return;
      }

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
      className={`app-root ${settings.theme} relative h-screen w-screen overflow-hidden`}
    >
      <BackgroundLayer />
      <ScreenSwitcher />

      <DndContext
        sensors={sensors}
        collisionDetection={dockPriorityCollision}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="h-full w-full overflow-hidden">
          <div
            className="flex h-full w-full"
            style={{
              transform: `translate3d(-${activeIdx * 100}%, 0, 0)`,
              transition: screenTransitionReady
                ? 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)'
                : 'none',
            }}
          >
            {screens.map((sc) => (
              <div key={sc.id} className="h-full w-full shrink-0">
                {viewportMode === 'mobile' ? (
                  <MobileScreenFlow
                    screen={sc}
                    editMode={editMode}
                    onSetEditMode={setEditMode}
                    renderWidget={renderWidget}
                  />
                ) : (
                  <ScreenGrid
                    screen={sc}
                    previewLayout={sc.id === activeScreen.id ? previewLayout : null}
                    mergeTargetId={sc.id === activeScreen.id ? mergeTargetId : null}
                    editMode={editMode}
                    onSetEditMode={setEditMode}
                    onNavigateEdge={handleNavigateEdge}
                    renderWidget={renderWidget}
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        <Dock
          editMode={editMode}
          insertIndex={dockInsertIndex}
          onSetEditMode={setEditMode}
          onOpenFolder={(id) => setOpenFolderState({ location: 'dock', id })}
          onEditBookmark={(dockId) => {
            const found = dock.find((d) => d.id === dockId);
            if (found?.data.type === 'bookmark') {
              setEditingBookmark({ location: 'dock', dockId, data: found.data });
            }
          }}
          onOpenAddModal={() => setAddModalOpen(true)}
          onOpenSettings={() => {
            setSettingsInitialTab('general');
            setSettingsOpen(true);
          }}
        />

        <DragOverlay zIndex={50} dropAnimation={null}>
          {activeDrag?.kind === 'grid-item' ? (
            <div
              className="pointer-events-none rounded-[3vmin]"
              style={{
                width: `${
                  activeDrag.item.position.w * cellSize +
                  (activeDrag.item.position.w - 1) * gap
                }px`,
                height: `${
                  activeDrag.item.position.h * cellSize +
                  (activeDrag.item.position.h - 1) * gap
                }px`,
              }}
            >
              {renderWidget(activeDrag.item)}
            </div>
          ) : activeDrag?.kind === 'dock-item' ? (
            <div
              className="pointer-events-none opacity-90"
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

      <Suspense fallback={null}>
        {addModalOpen && (
          <AddWidgetModal open={addModalOpen} onClose={() => setAddModalOpen(false)} />
        )}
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
            onClose={() => setOpenFolderState(null)}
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
        {todoModalOpen && <TodoModal open={todoModalOpen} onClose={() => setTodoModalOpen(false)} />}
        {notepadModalOpen && (
          <NotepadModal open={notepadModalOpen} onClose={() => setNotepadModalOpen(false)} />
        )}
        {habitsModalOpen && (
          <HabitsModal open={habitsModalOpen} onClose={() => setHabitsModalOpen(false)} />
        )}
        {liveImageData && (
          <ImageConfigModal
            open
            data={liveImageData}
            onUpdate={(patch) => {
              if (editingImage) {
                updateScreenItem(editingImage.screenId, editingImage.itemId, patch);
              }
            }}
            onClose={() => setEditingImage(null)}
          />
        )}
        {liveCountdownData && (
          <CountdownModal
            open
            data={liveCountdownData}
            onUpdate={(patch) => {
              if (activeCountdownModal) {
                updateScreenItem(
                  activeCountdownModal.screenId,
                  activeCountdownModal.itemId,
                  patch
                );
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
                updateScreenItem(activeWeatherModal.screenId, activeWeatherModal.itemId, patch);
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
                updateScreenItem(activeCalendarModal.screenId, activeCalendarModal.itemId, patch);
              }
            }}
            onClose={() => setActiveCalendarModal(null)}
          />
        )}
      </Suspense>

      {liveSearchData && (
        <SearchWidgetModal
          open
          data={liveSearchData}
          originRect={activeSearchModal?.originRect ?? null}
          onUpdate={(patch) => {
            if (activeSearchModal) {
              updateScreenItem(activeSearchModal.screenId, activeSearchModal.itemId, patch);
            }
          }}
          onClose={() => setActiveSearchModal(null)}
        />
      )}

      {clockModalOpen && (
        <ClockWidgetModal open={clockModalOpen} onClose={() => setClockModalOpen(false)} />
      )}

      <DesktopContextMenu
        open={!!contextMenuPos && openModalCount === 0 && !screensaverActive}
        position={contextMenuPos}
        editMode={editMode}
        onClose={() => setContextMenuPos(null)}
        onAddWidget={() => setAddModalOpen(true)}
        onOpenWallpaper={() => {
          setSettingsInitialTab('background');
          setSettingsOpen(true);
        }}
        onToggleEditMode={() => setEditMode(!editMode)}
        onAddScreen={() => addScreen()}
        onStartScreensaver={() => setScreensaverActive(true)}
        onOpenSettings={() => {
          setSettingsInitialTab('general');
          setSettingsOpen(true);
        }}
      />

      <ScreenSaverOverlay />
    </div>
  );
};

export default App;
