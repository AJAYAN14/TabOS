import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { GRID_COLS } from '../../../engine/grid';
import type { Screen } from '../../../types';
import {
  prefersReducedMotion,
  rubberBand,
  stepSpring,
  type SpringState,
} from '../../../utils/spring';

export const ScreenIdContext = React.createContext<string | null>(null);

type ScreenWakeListener = (awake: boolean) => void;
const dormantScreenIds = new Set<string>();
const screenWakeListeners = new Map<string, Set<ScreenWakeListener>>();

export function isDesktopScreenAwake(screenId: string | null): boolean {
  if (!screenId) return true;
  return !dormantScreenIds.has(screenId);
}

export function subscribeDesktopScreenAwake(
  screenId: string | null,
  listener: ScreenWakeListener
): () => void {
  if (!screenId) return () => {};
  let listeners = screenWakeListeners.get(screenId);
  if (!listeners) {
    listeners = new Set();
    screenWakeListeners.set(screenId, listeners);
  }
  listeners.add(listener);
  return () => {
    const current = screenWakeListeners.get(screenId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      screenWakeListeners.delete(screenId);
    }
  };
}

function updateScreenDormantFlag(screenId: string | null, dormant: boolean): void {
  if (!screenId) return;
  const wasDormant = dormantScreenIds.has(screenId);
  if (wasDormant === dormant) return;
  if (dormant) {
    dormantScreenIds.add(screenId);
  } else {
    dormantScreenIds.delete(screenId);
  }
  const listeners = screenWakeListeners.get(screenId);
  if (listeners) {
    listeners.forEach((fn) => fn(!dormant));
  }
}

export interface UseScreenPagerOptions {
  hydrated: boolean;
  screens: Screen[];
  activeIdx: number;
  setActiveScreen: (screenId: string) => void;
  cellSize: number;
  gap: number;
  viewportMode: 'desktop' | 'tablet' | 'mobile';
  editMode: boolean;
  openModalCount: number;
  isDraggingRef: React.RefObject<boolean>;
  isContextMenuOpen: boolean;
}

export function useScreenPager({
  hydrated,
  screens,
  activeIdx,
  setActiveScreen,
  cellSize,
  gap,
  viewportMode,
  editMode,
  openModalCount,
  isDraggingRef,
  isContextMenuOpen,
}: UseScreenPagerOptions) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const screenTrackRef = useRef<HTMLDivElement>(null);
  const screenSpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const screenTargetRef = useRef(0);
  const screenRafRef = useRef<number | null>(null);
  const screenLastTimeRef = useRef(0);
  const screenInitializedRef = useRef(false);
  const edgePressRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const editModeRef = useRef(editMode);
  editModeRef.current = editMode;

  const syncTrackActivity = useCallback(
    (currentValue: number, targetIdx: number, isAnimating: boolean) => {
      const trackEl = screenTrackRef.current;
      if (!trackEl) return;

      if (isAnimating) {
        if (trackEl.getAttribute('data-screen-paging') !== 'true') {
          trackEl.setAttribute('data-screen-paging', 'true');
        }
      } else if (trackEl.hasAttribute('data-screen-paging')) {
        trackEl.removeAttribute('data-screen-paging');
      }

      const forceAllAwake = Boolean(editModeRef.current || isDraggingRef.current);
      const children = trackEl.children;
      for (let i = 0; i < children.length; i += 1) {
        const pageEl = children[i] as HTMLElement;
        const screenId = pageEl.getAttribute('data-screen-id');
        const shouldAwake =
          forceAllAwake ||
          i === targetIdx ||
          (isAnimating && Math.abs(i - currentValue) < 1.05);
        const isCurrentlyDormant = pageEl.getAttribute('data-screen-dormant') === 'true';

        if (shouldAwake) {
          if (isCurrentlyDormant) {
            pageEl.removeAttribute('data-screen-dormant');
            pageEl.removeAttribute('inert');
            pageEl.removeAttribute('aria-hidden');
          }
          updateScreenDormantFlag(screenId, false);
        } else {
          if (!isCurrentlyDormant) {
            const active = document.activeElement;
            if (active instanceof HTMLElement && pageEl.contains(active)) {
              active.blur();
            }
            pageEl.setAttribute('data-screen-dormant', 'true');
            pageEl.setAttribute('inert', '');
            pageEl.removeAttribute('aria-hidden');
          }
          updateScreenDormantFlag(screenId, true);
        }
      }
    },
    [isDraggingRef]
  );

  const syncDraggingActivity = useCallback(
    (dragging: boolean) => {
      isDraggingRef.current = dragging;
      syncTrackActivity(
        screenSpringRef.current.value,
        screenTargetRef.current,
        screenRafRef.current !== null
      );
    },
    [isDraggingRef, syncTrackActivity]
  );

  const resetViewportScroll = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    if (vp.scrollLeft !== 0) vp.scrollLeft = 0;
    if (vp.scrollTop !== 0) vp.scrollTop = 0;
  }, []);

  useEffect(() => {
    return () => {
      if (screenRafRef.current !== null) {
        cancelAnimationFrame(screenRafRef.current);
        screenRafRef.current = null;
      }
      dormantScreenIds.clear();
    };
  }, []);

  useLayoutEffect(() => {
    if (!hydrated) return;
    syncTrackActivity(
      screenSpringRef.current.value,
      screenTargetRef.current,
      screenRafRef.current !== null
    );
  }, [editMode, hydrated, screens, syncTrackActivity]);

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
      syncTrackActivity(activeIdx, activeIdx, false);
      return;
    }

    if (screenRafRef.current !== null) {
      syncTrackActivity(screenSpringRef.current.value, activeIdx, true);
      return;
    }

    if (Math.abs(screenSpringRef.current.value - activeIdx) < 0.0008) {
      screenSpringRef.current = { value: activeIdx, velocity: 0 };
      trackEl.style.transform = `translate3d(-${activeIdx * 100}%, 0, 0)`;
      syncTrackActivity(activeIdx, activeIdx, false);
      return;
    }

    syncTrackActivity(screenSpringRef.current.value, activeIdx, true);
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
        syncTrackActivity(target, target, false);
        return;
      }

      screenSpringRef.current = next;
      el.style.transform = `translate3d(-${(next.value * 100).toFixed(4)}%, 0, 0)`;
      syncTrackActivity(next.value, target, true);
      screenRafRef.current = requestAnimationFrame(tick);
    };

    screenRafRef.current = requestAnimationFrame(tick);
  }, [activeIdx, hydrated, screens.length, resetViewportScroll, syncTrackActivity]);

  const triggerScreenBounce = useCallback(
    (dir: 'prev' | 'next') => {
      if (prefersReducedMotion()) return;
      const el = screenTrackRef.current;
      if (!el) return;
      const nudge = rubberBand(dir === 'prev' ? -0.14 : 0.14, 0.08);
      const bounceStart = screenTargetRef.current + nudge;
      screenSpringRef.current = {
        value: bounceStart,
        velocity: dir === 'prev' ? -0.32 : 0.32,
      };
      syncTrackActivity(bounceStart, screenTargetRef.current, true);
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
          syncTrackActivity(target, target, false);
          return;
        }
        screenSpringRef.current = next;
        track.style.transform = `translate3d(-${(next.value * 100).toFixed(4)}%, 0, 0)`;
        syncTrackActivity(next.value, target, true);
        screenRafRef.current = requestAnimationFrame(tick);
      };
      screenRafRef.current = requestAnimationFrame(tick);
    },
    [syncTrackActivity]
  );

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

  const handleViewportPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      edgePressRef.current = null;
      if (
        e.button !== 0 ||
        viewportMode === 'mobile' ||
        editMode ||
        openModalCount > 0 ||
        isDraggingRef.current ||
        isContextMenuOpen
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.getAttribute('data-screen-background') !== 'true') return;
      edgePressRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    },
    [editMode, isContextMenuOpen, isDraggingRef, openModalCount, viewportMode]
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
        isDraggingRef.current ||
        isContextMenuOpen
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
      cellSize,
      editMode,
      gap,
      handleNavigateEdge,
      isContextMenuOpen,
      isDraggingRef,
      openModalCount,
      viewportMode,
    ]
  );

  const handleViewportPointerCancel = useCallback(() => {
    edgePressRef.current = null;
  }, []);

  return {
    viewportRef,
    screenTrackRef,
    resetViewportScroll,
    triggerScreenBounce,
    syncDraggingActivity,
    handleViewportPointerDown,
    handleViewportPointerUp,
    handleViewportPointerCancel,
  };
}
