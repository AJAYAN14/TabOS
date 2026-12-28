import { useCallback, useEffect, useRef, useState } from 'react';
import {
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
import { DOCK_MAX_LENGTH, useAppStore } from '../../../store/useAppStore';
import {
  GRID_COLS,
  GRID_ROWS,
  findStackLimitCandidate,
  findStackMergeCandidate,
  resolveGridInsert,
  resolveGridMove,
} from '../../../engine/grid';
import type { DockItem, Screen, ScreenItem } from '../../../types';
import { prefersReducedMotion } from '../../../utils/spring';
import {
  buildSpringDropKeyframes,
  clampVelocity,
  type DropMeta,
  type PointerSample,
} from '../desktopDndUtils';

export type ActiveDragState =
  | { kind: 'grid-item'; item: ScreenItem }
  | { kind: 'dock-item'; item: DockItem }
  | null;

export interface UseDesktopDndOptions {
  screens: Screen[];
  activeScreen: Screen;
  dock: DockItem[];
  cellSize: number;
  gap: number;
  dockItemSize: number;
  editMode: boolean;
  lang: string;
  stackLimitHint: string;
  resetViewportScroll: () => void;
  setActiveScreen: (screenId: string) => void;
  addScreen: () => string;
  commitGridLayout: (screenId: string, layout: ScreenItem[]) => void;
  mergeBookmarkIntoTarget: (screenId: string, sourceId: string, targetId: string) => void;
  mergeWidgetsIntoStack: (screenId: string, sourceId: string, targetId: string) => void;
  mergeWidgetsIntoStackAcrossScreens: (
    sourceScreenId: string,
    sourceItemId: string,
    targetScreenId: string,
    targetItemId: string
  ) => void;
  moveScreenItemToScreen: (
    sourceScreenId: string,
    itemId: string,
    targetScreenId: string,
    targetPos?: { x: number; y: number }
  ) => boolean;
  moveScreenItemToDock: (
    screenId: string,
    itemId: string,
    insertBeforeDockId?: string
  ) => void;
  reorderDock: (activeDockId: string, overDockId: string) => void;
  reorderDockToIndex: (activeDockId: string, targetIndex: number) => void;
  moveDockItemToScreen: (
    dockId: string,
    screenId: string,
    targetPos?: { x: number; y: number }
  ) => void;
  onDragStartEditMode?: () => void;
}

export function useDesktopDnd({
  screens,
  activeScreen,
  dock,
  cellSize,
  gap,
  dockItemSize,
  editMode,
  lang,
  stackLimitHint,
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
  onDragStartEditMode,
}: UseDesktopDndOptions) {
  const [previewLayout, setPreviewLayout] = useState<ScreenItem[] | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState<string | null>(null);
  const [mergeTargetKind, setMergeTargetKind] = useState<'folder' | 'stack' | null>(null);
  const [dragHint, setDragHint] = useState<string | null>(null);
  const [dockInsertIndex, setDockInsertIndex] = useState<number | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveDragState>(null);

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
        cardEl.style.transition =
          'box-shadow 220ms cubic-bezier(0.22, 1, 0.36, 1), filter 220ms cubic-bezier(0.22, 1, 0.36, 1)';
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
      onDragStartEditMode?.();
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
                    title: lang === 'zh-CN' ? '文件夹' : 'Folder',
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
      setNextDragHint(limitCandidate ? stackLimitHint : null);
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

  return {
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
  };
}
