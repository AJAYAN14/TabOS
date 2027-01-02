import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  captureWindowSnapshot,
  computeThumbnailRectInSlot,
  type GenieAnimationPayload,
  type GenieRect,
  type GenieWindowSnapshot,
} from '../../components/ui/MacGenieEffect';
import { prefersReducedMotion } from '../../utils/spring';

export type GenieWindowId =
  | 'ai-assistant'
  | 'calendar'
  | 'clock'
  | 'notepad'
  | 'todo'
  | 'weather'
  | 'habits'
  | 'countdown'
  | 'calculator'
  | 'translate'
  | 'finance'
  | 'ai-quota'
  | 'mail'
  | 'settings';

export type GenieWindowPhase =
  | 'closed'
  | 'open'
  | 'minimizing'
  | 'minimized'
  | 'restoring';

export const GENIE_DISMISS_TRANSIENTS_EVENT = 'tabos:genie-dismiss-transients';
export const GENIE_RESTORE_COLLAPSE_DELAY_MS = 40;

export const GENIE_WINDOW_IDS: readonly GenieWindowId[] = [
  'ai-assistant',
  'calendar',
  'clock',
  'notepad',
  'todo',
  'weather',
  'habits',
  'countdown',
  'calculator',
  'translate',
  'finance',
  'ai-quota',
  'mail',
  'settings',
];

export interface GenieWindowEntry {
  phase: GenieWindowPhase;
  snapshot: GenieWindowSnapshot | null;
  minimizedOrder: number | null;
  genieHiding: boolean;
  dockThumbHidden: boolean;
  slotCollapsing: boolean;
}

export type GenieWindowAction =
  | { type: 'open' }
  | { type: 'start-minimize'; snapshot: GenieWindowSnapshot | null; order: number }
  | { type: 'complete-minimize-immediate'; order: number }
  | { type: 'first-frame-minimize' }
  | { type: 'finish-minimize' }
  | { type: 'start-restore' }
  | { type: 'cancel-restore-to-open' }
  | { type: 'first-frame-restore' }
  | { type: 'collapse-restore-slot' }
  | { type: 'finish-restore' }
  | { type: 'close' };

export interface GenieWindowFlags {
  mounted: boolean;
  open: boolean;
  minimized: boolean;
  hiddenForGenie: boolean;
  skipEnterAnimation: boolean;
  dockThumbHidden: boolean;
}

export interface MinimizedGenieDockItem {
  id: GenieWindowId;
  hiddenDuringGenie: boolean;
  collapsing: boolean;
  snapshot: GenieWindowSnapshot | null;
}

export interface GenieWindowBindingProps {
  mounted: boolean;
  open: boolean;
  minimized: boolean;
  hiddenForGenie: boolean;
  skipEnterAnimation: boolean;
  dockThumbHidden: boolean;
  dialogElementRef: React.MutableRefObject<HTMLDivElement | null>;
  backdropElementRef: React.MutableRefObject<HTMLDivElement | null>;
  onMinimizeWindow: (
    dialogEl: HTMLDivElement | null,
    onBeforeMinimize?: () => void
  ) => void;
  onClose: () => void;
}

export interface MeasuredFinalMinimizedRect {
  rect: GenieRect;
  isThumbCanvas: boolean;
}

export interface RestoreGenieWindowOptions {
  forceRecapture?: boolean;
}

export const CLOSED_GENIE_WINDOW_ENTRY: GenieWindowEntry = {
  phase: 'closed',
  snapshot: null,
  minimizedOrder: null,
  genieHiding: false,
  dockThumbHidden: false,
  slotCollapsing: false,
};

export function createInitialGenieWindows(): Record<GenieWindowId, GenieWindowEntry> {
  return {
    'ai-assistant': { ...CLOSED_GENIE_WINDOW_ENTRY },
    calendar: { ...CLOSED_GENIE_WINDOW_ENTRY },
    clock: { ...CLOSED_GENIE_WINDOW_ENTRY },
    notepad: { ...CLOSED_GENIE_WINDOW_ENTRY },
    todo: { ...CLOSED_GENIE_WINDOW_ENTRY },
    weather: { ...CLOSED_GENIE_WINDOW_ENTRY },
    habits: { ...CLOSED_GENIE_WINDOW_ENTRY },
    countdown: { ...CLOSED_GENIE_WINDOW_ENTRY },
    calculator: { ...CLOSED_GENIE_WINDOW_ENTRY },
    translate: { ...CLOSED_GENIE_WINDOW_ENTRY },
    finance: { ...CLOSED_GENIE_WINDOW_ENTRY },
    'ai-quota': { ...CLOSED_GENIE_WINDOW_ENTRY },
    mail: { ...CLOSED_GENIE_WINDOW_ENTRY },
    settings: { ...CLOSED_GENIE_WINDOW_ENTRY },
  };
}

export function transitionWindowPhase(
  entry: GenieWindowEntry,
  action: GenieWindowAction
): GenieWindowEntry {
  switch (action.type) {
    case 'open':
      if (entry.phase !== 'closed') return entry;
      return {
        phase: 'open',
        snapshot: null,
        minimizedOrder: null,
        genieHiding: false,
        dockThumbHidden: false,
        slotCollapsing: false,
      };
    case 'start-minimize':
      if (entry.phase !== 'open') return entry;
      return {
        phase: 'minimizing',
        snapshot: action.snapshot,
        minimizedOrder: action.order,
        genieHiding: false,
        dockThumbHidden: true,
        slotCollapsing: false,
      };
    case 'complete-minimize-immediate':
      if (entry.phase !== 'open' && entry.phase !== 'minimizing') return entry;
      return {
        phase: 'minimized',
        snapshot: null,
        minimizedOrder: entry.minimizedOrder ?? action.order,
        genieHiding: false,
        dockThumbHidden: false,
        slotCollapsing: false,
      };
    case 'first-frame-minimize':
      if (entry.phase !== 'minimizing' || entry.genieHiding) return entry;
      return { ...entry, genieHiding: true };
    case 'finish-minimize':
      if (entry.phase !== 'minimizing') return entry;
      return {
        ...entry,
        phase: 'minimized',
        genieHiding: false,
        dockThumbHidden: false,
        slotCollapsing: false,
      };
    case 'start-restore':
      if (entry.phase !== 'minimized') return entry;
      return {
        ...entry,
        phase: 'restoring',
        genieHiding: true,
        dockThumbHidden: false,
        slotCollapsing: false,
      };
    case 'cancel-restore-to-open':
      if (entry.phase !== 'restoring') return entry;
      return {
        phase: 'open',
        snapshot: null,
        minimizedOrder: null,
        genieHiding: false,
        dockThumbHidden: false,
        slotCollapsing: false,
      };
    case 'first-frame-restore':
      if (entry.phase !== 'restoring' || entry.dockThumbHidden) return entry;
      return { ...entry, dockThumbHidden: true };
    case 'collapse-restore-slot':
      if (entry.phase !== 'restoring' || entry.slotCollapsing) return entry;
      return { ...entry, slotCollapsing: true };
    case 'finish-restore':
      if (entry.phase !== 'restoring') return entry;
      return {
        phase: 'open',
        snapshot: null,
        minimizedOrder: null,
        genieHiding: false,
        dockThumbHidden: false,
        slotCollapsing: false,
      };
    case 'close':
      if (
        entry.phase === 'closed' &&
        entry.snapshot === null &&
        entry.minimizedOrder === null &&
        !entry.genieHiding &&
        !entry.dockThumbHidden &&
        !entry.slotCollapsing
      ) {
        return entry;
      }
      return { ...CLOSED_GENIE_WINDOW_ENTRY };
  }
}

export function resolveGenieWindowFlags(entry: GenieWindowEntry): GenieWindowFlags {
  return {
    mounted: entry.phase !== 'closed',
    open:
      entry.phase === 'open' ||
      entry.phase === 'minimizing' ||
      entry.phase === 'restoring',
    minimized: entry.phase === 'minimized' || entry.phase === 'minimizing',
    hiddenForGenie:
      entry.phase === 'restoring' ||
      (entry.phase === 'minimizing' && entry.genieHiding),
    skipEnterAnimation: entry.phase === 'restoring',
    dockThumbHidden: entry.dockThumbHidden,
  };
}

export function getOrderedMinimizedWindowIds(
  windows: Record<GenieWindowId, GenieWindowEntry>
): GenieWindowId[] {
  return GENIE_WINDOW_IDS.filter((id) => {
    const phase = windows[id].phase;
    return phase === 'minimized' || phase === 'minimizing' || phase === 'restoring';
  }).sort((a, b) => (windows[a].minimizedOrder ?? 0) - (windows[b].minimizedOrder ?? 0));
}

function isGenieWindowId(id: string): id is GenieWindowId {
  return (GENIE_WINDOW_IDS as readonly string[]).includes(id);
}

function waitNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function createWindowRefMap(): Record<
  GenieWindowId,
  React.MutableRefObject<HTMLDivElement | null>
> {
  return {
    'ai-assistant': { current: null },
    calendar: { current: null },
    clock: { current: null },
    notepad: { current: null },
    todo: { current: null },
    weather: { current: null },
    habits: { current: null },
    countdown: { current: null },
    calculator: { current: null },
    translate: { current: null },
    finance: { current: null },
    'ai-quota': { current: null },
    mail: { current: null },
    settings: { current: null },
  };
}

interface UseGenieWindowManagerOptions {
  dockItemSize: number;
}

interface ActiveCapture {
  seq: number;
  windowId: GenieWindowId;
}

interface ActiveFlight {
  id: number;
  windowId: GenieWindowId;
}

interface PendingMinimizeFlight {
  captureSeq: number;
  windowId: GenieWindowId;
  sourceRect: GenieRect;
  snapshot: GenieWindowSnapshot;
}

export function useGenieWindowManager({ dockItemSize }: UseGenieWindowManagerOptions) {
  const [windows, setWindows] = useState<Record<GenieWindowId, GenieWindowEntry>>(
    createInitialGenieWindows
  );
  const [geniePayload, setGeniePayload] = useState<GenieAnimationPayload | null>(null);

  const windowsRef = useRef(windows);
  windowsRef.current = windows;

  const captureSeqRef = useRef(0);
  const activeCaptureRef = useRef<ActiveCapture | null>(null);
  const pendingMinimizeFlightRef = useRef<PendingMinimizeFlight | null>(null);
  const genieSeqRef = useRef(0);
  const minimizedSeqRef = useRef(0);
  const activeFlightRef = useRef<ActiveFlight | null>(null);
  const minimizedSlotRefs = useRef<Record<string, HTMLElement | null>>({});
  const minimizedSlotFinalRectMeasurerRef = useRef<
    ((id: string) => MeasuredFinalMinimizedRect | null) | null
  >(null);
  const restoreCollapseTimerRef = useRef<number | null>(null);

  const clearRestoreCollapseTimer = useCallback(() => {
    if (restoreCollapseTimerRef.current !== null) {
      window.clearTimeout(restoreCollapseTimerRef.current);
      restoreCollapseTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearRestoreCollapseTimer();
    };
  }, [clearRestoreCollapseTimer]);

  const dialogRefsRef = useRef(createWindowRefMap());
  const backdropRefsRef = useRef(createWindowRefMap());
  const dockItemSizeRef = useRef(dockItemSize);
  dockItemSizeRef.current = dockItemSize;

  const dispatchWindow = useCallback((id: GenieWindowId, action: GenieWindowAction) => {
    setWindows((prev) => {
      const current = prev[id];
      const nextEntry = transitionWindowPhase(current, action);
      if (nextEntry === current) return prev;
      const next = { ...prev, [id]: nextEntry };
      windowsRef.current = next;
      return next;
    });
  }, []);

  const isBusy = useCallback(
    () =>
      Boolean(
        activeFlightRef.current ||
          activeCaptureRef.current ||
          pendingMinimizeFlightRef.current
      ),
    []
  );

  const getPhase = useCallback(
    (id: GenieWindowId): GenieWindowPhase => windowsRef.current[id].phase,
    []
  );

  const resolveDockGenieTargetRect = useCallback(
    (
      id: GenieWindowId,
      snapshot?: GenieWindowSnapshot | null,
      slotOverride?: HTMLElement | null,
      preferFinalRestRect = false
    ): GenieRect => {
      if (preferFinalRestRect && !slotOverride) {
        const measuredFinal =
          minimizedSlotFinalRectMeasurerRef.current?.(id) ?? null;
        if (
          measuredFinal &&
          measuredFinal.rect.width > 2 &&
          measuredFinal.rect.height > 2
        ) {
          if (measuredFinal.isThumbCanvas) {
            return measuredFinal.rect;
          }
          return snapshot
            ? computeThumbnailRectInSlot(
                measuredFinal.rect,
                snapshot.width,
                snapshot.height
              )
            : measuredFinal.rect;
        }
      }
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
      const size = Math.max(40, dockItemSizeRef.current || 52);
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
    []
  );

  // 子组件 Dock 的 useLayoutEffect 先注册好新插槽与静止坐标测量器后，在同一绘制帧内同步注入神灯动画，杜绝 Dock 抢跑
  useLayoutEffect(() => {
    const pending = pendingMinimizeFlightRef.current;
    if (!pending) return;
    if (windows[pending.windowId].phase !== 'minimizing') {
      pendingMinimizeFlightRef.current = null;
      return;
    }
    pendingMinimizeFlightRef.current = null;
    const targetRect = resolveDockGenieTargetRect(
      pending.windowId,
      pending.snapshot,
      null,
      true
    );
    genieSeqRef.current += 1;
    const flightId = genieSeqRef.current;
    activeFlightRef.current = { id: flightId, windowId: pending.windowId };
    setGeniePayload({
      id: flightId,
      mode: 'minimize',
      sourceRect: pending.sourceRect,
      targetRect,
      snapshot: pending.snapshot,
      backdropEl: backdropRefsRef.current[pending.windowId].current,
    });
  }, [resolveDockGenieTargetRect, windows]);

  const minimizeWindow = useCallback(
    async (
      id: GenieWindowId,
      dialogEl?: HTMLDivElement | null,
      onBeforeMinimize?: () => void
    ) => {
      if (isBusy()) return;
      if (getPhase(id) !== 'open') return;
      captureSeqRef.current += 1;
      const captureSeq = captureSeqRef.current;
      activeCaptureRef.current = { seq: captureSeq, windowId: id };
      try {
        const initialSourceEl = dialogEl ?? dialogRefsRef.current[id].current;
        if (
          initialSourceEl &&
          typeof document !== 'undefined' &&
          document.activeElement instanceof HTMLElement &&
          initialSourceEl.contains(document.activeElement)
        ) {
          document.activeElement.blur();
        }
        window.dispatchEvent(new CustomEvent(GENIE_DISMISS_TRANSIENTS_EVENT));
        onBeforeMinimize?.();
        await waitNextFrame();
        if (activeCaptureRef.current?.seq !== captureSeq || getPhase(id) !== 'open') {
          return;
        }

        const sourceEl = dialogEl ?? dialogRefsRef.current[id].current;
        if (!sourceEl) {
          minimizedSeqRef.current += 1;
          dispatchWindow(id, {
            type: 'complete-minimize-immediate',
            order: minimizedSeqRef.current,
          });
          return;
        }
        const sr = sourceEl.getBoundingClientRect();
        if (sr.width < 4 || sr.height < 4) {
          minimizedSeqRef.current += 1;
          dispatchWindow(id, {
            type: 'complete-minimize-immediate',
            order: minimizedSeqRef.current,
          });
          return;
        }

        const snapshot = await captureWindowSnapshot(sourceEl);
        if (activeCaptureRef.current?.seq !== captureSeq || getPhase(id) !== 'open') {
          return;
        }

        const sourceRect: GenieRect = {
          left: sr.left,
          top: sr.top,
          width: sr.width,
          height: sr.height,
        };
        minimizedSeqRef.current += 1;
        pendingMinimizeFlightRef.current = {
          captureSeq,
          windowId: id,
          sourceRect,
          snapshot,
        };
        dispatchWindow(id, {
          type: 'start-minimize',
          snapshot,
          order: minimizedSeqRef.current,
        });
      } catch {
        if (pendingMinimizeFlightRef.current?.captureSeq === captureSeq) {
          pendingMinimizeFlightRef.current = null;
        }
        if (activeCaptureRef.current?.seq === captureSeq) {
          const phase = getPhase(id);
          if (phase === 'open' || phase === 'minimizing') {
            minimizedSeqRef.current += 1;
            dispatchWindow(id, {
              type: 'complete-minimize-immediate',
              order: minimizedSeqRef.current,
            });
          }
        }
      } finally {
        if (activeCaptureRef.current?.seq === captureSeq) {
          activeCaptureRef.current = null;
        }
      }
    },
    [dispatchWindow, getPhase, isBusy]
  );

  const restoreWindow = useCallback(
    (
      id: GenieWindowId,
      slotEl?: HTMLElement | null,
      options?: RestoreGenieWindowOptions
    ) => {
      if (isBusy()) return;
      const entry = windowsRef.current[id];
      if (entry.phase !== 'minimized') return;
      clearRestoreCollapseTimer();

      const cachedSnapshot = entry.snapshot;
      const targetRect = resolveDockGenieTargetRect(
        id,
        cachedSnapshot,
        slotEl ?? null
      );

      const dormantDialogEl = dialogRefsRef.current[id].current;
      const dormantBackdropEl = backdropRefsRef.current[id].current;
      if (!options?.forceRecapture && cachedSnapshot && dormantDialogEl) {
        const sr = dormantDialogEl.getBoundingClientRect();
        const canInstantLaunch =
          sr.width >= 4 &&
          sr.height >= 4 &&
          Math.abs(cachedSnapshot.width - sr.width) <= 1.5 &&
          Math.abs(cachedSnapshot.height - sr.height) <= 1.5;
        if (canInstantLaunch) {
          if (dormantBackdropEl) {
            dormantBackdropEl.style.opacity = '0';
          }
          genieSeqRef.current += 1;
          const flightId = genieSeqRef.current;
          activeFlightRef.current = { id: flightId, windowId: id };
          dispatchWindow(id, { type: 'start-restore' });
          setGeniePayload({
            id: flightId,
            mode: 'restore',
            sourceRect: {
              left: sr.left,
              top: sr.top,
              width: sr.width,
              height: sr.height,
            },
            targetRect,
            snapshot: cachedSnapshot,
            backdropEl: dormantBackdropEl,
          });
          return;
        }
      }

      captureSeqRef.current += 1;
      const captureSeq = captureSeqRef.current;
      activeCaptureRef.current = { seq: captureSeq, windowId: id };
      if (dormantBackdropEl) {
        dormantBackdropEl.style.opacity = '0';
      }

      dispatchWindow(id, { type: 'start-restore' });

      requestAnimationFrame(async () => {
        try {
          if (
            activeCaptureRef.current?.seq !== captureSeq ||
            windowsRef.current[id].phase !== 'restoring'
          ) {
            return;
          }
          const dialogEl = dialogRefsRef.current[id].current;
          const backdropEl = backdropRefsRef.current[id].current;
          if (!dialogEl) {
            if (backdropEl) backdropEl.style.opacity = '';
            dispatchWindow(id, { type: 'cancel-restore-to-open' });
            return;
          }
          const sr = dialogEl.getBoundingClientRect();
          if (sr.width < 4 || sr.height < 4) {
            if (backdropEl) backdropEl.style.opacity = '';
            dispatchWindow(id, { type: 'cancel-restore-to-open' });
            return;
          }
          const sizeMismatch =
            !cachedSnapshot ||
            Math.abs(cachedSnapshot.width - sr.width) > 1.5 ||
            Math.abs(cachedSnapshot.height - sr.height) > 1.5;
          const snapshot =
            options?.forceRecapture || sizeMismatch
              ? await captureWindowSnapshot(dialogEl)
              : cachedSnapshot;
          if (
            activeCaptureRef.current?.seq !== captureSeq ||
            windowsRef.current[id].phase !== 'restoring'
          ) {
            return;
          }

          genieSeqRef.current += 1;
          const flightId = genieSeqRef.current;
          activeFlightRef.current = { id: flightId, windowId: id };
          setGeniePayload({
            id: flightId,
            mode: 'restore',
            sourceRect: {
              left: sr.left,
              top: sr.top,
              width: sr.width,
              height: sr.height,
            },
            targetRect,
            snapshot,
            backdropEl: backdropRefsRef.current[id].current,
          });
        } catch {
          if (activeCaptureRef.current?.seq === captureSeq) {
            clearRestoreCollapseTimer();
            const backdropEl = backdropRefsRef.current[id].current;
            if (backdropEl) backdropEl.style.opacity = '';
            dispatchWindow(id, { type: 'cancel-restore-to-open' });
          }
        } finally {
          if (activeCaptureRef.current?.seq === captureSeq) {
            activeCaptureRef.current = null;
          }
        }
      });
    },
    [clearRestoreCollapseTimer, dispatchWindow, isBusy, resolveDockGenieTargetRect]
  );

  const openWindow = useCallback(
    (id: GenieWindowId, options?: RestoreGenieWindowOptions) => {
      if (isBusy()) return;
      const phase = windowsRef.current[id].phase;
      if (phase === 'minimized') {
        restoreWindow(id, null, options);
        return;
      }
      if (phase === 'closed') {
        dispatchWindow(id, { type: 'open' });
      }
    },
    [dispatchWindow, isBusy, restoreWindow]
  );

  const closeWindow = useCallback(
    (id: GenieWindowId) => {
      const flight = activeFlightRef.current;
      if (flight && flight.windowId === id) {
        clearRestoreCollapseTimer();
        activeFlightRef.current = null;
        setGeniePayload((prev) => (prev && prev.id === flight.id ? null : prev));
      }
      if (activeCaptureRef.current?.windowId === id) {
        activeCaptureRef.current = null;
      }
      if (pendingMinimizeFlightRef.current?.windowId === id) {
        pendingMinimizeFlightRef.current = null;
      }
      dispatchWindow(id, { type: 'close' });
    },
    [clearRestoreCollapseTimer, dispatchWindow]
  );

  const handleRestoreMinimizedById = useCallback(
    (id: string, slotEl: HTMLElement | null) => {
      if (!isGenieWindowId(id)) return;
      restoreWindow(id, slotEl);
    },
    [restoreWindow]
  );

  const handleGenieFirstFrame = useCallback(
    (started: GenieAnimationPayload) => {
      const flight = activeFlightRef.current;
      if (!flight || flight.id !== started.id) return;
      const targetWindowId = flight.windowId;
      dispatchWindow(targetWindowId, {
        type:
          started.mode === 'minimize'
            ? 'first-frame-minimize'
            : 'first-frame-restore',
      });
      if (started.mode === 'restore') {
        clearRestoreCollapseTimer();
        if (prefersReducedMotion()) {
          dispatchWindow(targetWindowId, { type: 'collapse-restore-slot' });
        } else {
          const flightId = started.id;
          restoreCollapseTimerRef.current = window.setTimeout(() => {
            restoreCollapseTimerRef.current = null;
            if (activeFlightRef.current?.id === flightId) {
              dispatchWindow(targetWindowId, { type: 'collapse-restore-slot' });
            }
          }, GENIE_RESTORE_COLLAPSE_DELAY_MS);
        }
      }
    },
    [clearRestoreCollapseTimer, dispatchWindow]
  );

  const handleGenieComplete = useCallback(
    (finished: GenieAnimationPayload) => {
      const flight = activeFlightRef.current;
      if (flight && flight.id === finished.id) {
        clearRestoreCollapseTimer();
        activeFlightRef.current = null;
        setGeniePayload((prev) => (prev && prev.id === finished.id ? null : prev));
        dispatchWindow(flight.windowId, {
          type:
            finished.mode === 'minimize'
              ? 'finish-minimize'
              : 'finish-restore',
        });
      } else {
        setGeniePayload((prev) => (prev && prev.id === finished.id ? null : prev));
      }
    },
    [clearRestoreCollapseTimer, dispatchWindow]
  );

  const minimizeCallbacksRef = useRef<
    Record<
      GenieWindowId,
      (dialogEl: HTMLDivElement | null, onBeforeMinimize?: () => void) => void
    > | null
  >(null);
  const closeCallbacksRef = useRef<Record<GenieWindowId, () => void> | null>(null);

  const minimizeWindowRef = useRef(minimizeWindow);
  minimizeWindowRef.current = minimizeWindow;
  const closeWindowRef = useRef(closeWindow);
  closeWindowRef.current = closeWindow;

  if (!minimizeCallbacksRef.current) {
    minimizeCallbacksRef.current = {
      'ai-assistant': (el, before) =>
        void minimizeWindowRef.current('ai-assistant', el, before),
      calendar: (el, before) => void minimizeWindowRef.current('calendar', el, before),
      clock: (el, before) => void minimizeWindowRef.current('clock', el, before),
      notepad: (el, before) => void minimizeWindowRef.current('notepad', el, before),
      todo: (el, before) => void minimizeWindowRef.current('todo', el, before),
      weather: (el, before) => void minimizeWindowRef.current('weather', el, before),
      habits: (el, before) => void minimizeWindowRef.current('habits', el, before),
      countdown: (el, before) => void minimizeWindowRef.current('countdown', el, before),
      calculator: (el, before) => void minimizeWindowRef.current('calculator', el, before),
      translate: (el, before) => void minimizeWindowRef.current('translate', el, before),
      finance: (el, before) => void minimizeWindowRef.current('finance', el, before),
      'ai-quota': (el, before) => void minimizeWindowRef.current('ai-quota', el, before),
      mail: (el, before) => void minimizeWindowRef.current('mail', el, before),
      settings: (el, before) => void minimizeWindowRef.current('settings', el, before),
    };
  }
  if (!closeCallbacksRef.current) {
    closeCallbacksRef.current = {
      'ai-assistant': () => closeWindowRef.current('ai-assistant'),
      calendar: () => closeWindowRef.current('calendar'),
      clock: () => closeWindowRef.current('clock'),
      notepad: () => closeWindowRef.current('notepad'),
      todo: () => closeWindowRef.current('todo'),
      weather: () => closeWindowRef.current('weather'),
      habits: () => closeWindowRef.current('habits'),
      countdown: () => closeWindowRef.current('countdown'),
      calculator: () => closeWindowRef.current('calculator'),
      translate: () => closeWindowRef.current('translate'),
      finance: () => closeWindowRef.current('finance'),
      'ai-quota': () => closeWindowRef.current('ai-quota'),
      mail: () => closeWindowRef.current('mail'),
      settings: () => closeWindowRef.current('settings'),
    };
  }

  const getWindowProps = useCallback(
    (id: GenieWindowId): GenieWindowBindingProps => {
      const flags = resolveGenieWindowFlags(windows[id]);
      return {
        ...flags,
        dialogElementRef: dialogRefsRef.current[id],
        backdropElementRef: backdropRefsRef.current[id],
        onMinimizeWindow: minimizeCallbacksRef.current![id],
        onClose: closeCallbacksRef.current![id],
      };
    },
    [windows]
  );

  const minimizedDockItems = useMemo<MinimizedGenieDockItem[]>(() => {
    return getOrderedMinimizedWindowIds(windows).map((id) => ({
      id,
      hiddenDuringGenie: windows[id].dockThumbHidden,
      collapsing: windows[id].slotCollapsing,
      snapshot: windows[id].snapshot,
    }));
  }, [windows]);

  return {
    windows,
    geniePayload,
    minimizedSlotRefs,
    minimizedSlotFinalRectMeasurerRef,
    minimizedDockItems,
    isBusy,
    getPhase,
    getWindowProps,
    openWindow,
    minimizeWindow,
    restoreWindow,
    closeWindow,
    handleRestoreMinimizedById,
    handleGenieFirstFrame,
    handleGenieComplete,
  };
}
