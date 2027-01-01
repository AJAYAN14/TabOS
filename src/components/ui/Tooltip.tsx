import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSystemDark } from '../../hooks/useSystemDark';
import { prefersReducedMotion } from '../../utils/spring';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

export type TooltipSide = 'top' | 'bottom' | 'left' | 'right';
export type TooltipFollowMode = 'anchor' | 'cursor';

export interface TooltipBubbleProps {
  children: React.ReactNode;
  isDark: boolean;
  className?: string;
  style?: React.CSSProperties;
  id?: string;
}

export interface TooltipProps {
  content: string | null | undefined;
  side?: TooltipSide;
  offset?: number;
  follow?: TooltipFollowMode;
  dwellMs?: number;
  idleMs?: number;
  disabled?: boolean;
  children: React.ReactElement<Record<string, unknown>>;
}

const VIEWPORT_PADDING = 8;
const DEFAULT_OFFSET = 7;
const CURSOR_OFFSET_X = 14;
const CURSOR_OFFSET_Y = 16;
const CURSOR_IDLE_MOVE_THRESHOLD_PX = 2;
const DWELL_DISMISS_MOVE_THRESHOLD_PX = 8;
const SHOW_DELAY_MS = 120;
const WARM_WINDOW_MS = 320;
const EXIT_DURATION_MS = 120;

const savedTitles = new WeakMap<Element, string>();

export function getTooltipSurfaceClass(isDark: boolean): string {
  return isDark
    ? 'border border-white/[0.12] bg-[#2c2c2e] text-[#f5f5f7] shadow-[0_8px_22px_rgba(0,0,0,0.42),0_1px_2px_rgba(0,0,0,0.3)]'
    : 'border border-black/[0.08] bg-white text-[#1c1c1e] shadow-[0_6px_18px_rgba(0,0,0,0.09),0_1px_3px_rgba(0,0,0,0.05)]';
}

export const TooltipBubble: React.FC<TooltipBubbleProps> = ({
  children,
  isDark,
  className = '',
  style,
  id,
}) => (
  <span
    id={id}
    role="tooltip"
    style={{ fontFamily: MAC_SYSTEM_FONT, ...style }}
    className={`pointer-events-none select-none rounded-lg px-2.5 py-1 text-[12px] font-medium leading-tight ${getTooltipSurfaceClass(
      isDark
    )} ${className}`}
  >
    {children}
  </span>
);

export const Tooltip: React.FC<TooltipProps> = ({
  content,
  side = 'bottom',
  offset = DEFAULT_OFFSET,
  follow = 'anchor',
  dwellMs,
  idleMs,
  disabled = false,
  children,
}) => {
  const trimmed = typeof content === 'string' ? content.trim() : '';
  if (disabled || !trimmed) {
    return children;
  }

  const extraProps: Record<string, unknown> = {
    'data-tooltip': trimmed,
    'data-tooltip-side': side,
    'data-tooltip-offset': String(offset),
  };
  if (follow === 'cursor') {
    extraProps['data-tooltip-follow'] = 'cursor';
  }
  if (typeof dwellMs === 'number' && Number.isFinite(dwellMs) && dwellMs > 0) {
    extraProps['data-tooltip-dwell-ms'] = String(Math.round(dwellMs));
  }
  if (typeof idleMs === 'number' && Number.isFinite(idleMs) && idleMs > 0) {
    extraProps['data-tooltip-idle-ms'] = String(Math.round(idleMs));
  }

  return React.cloneElement(children, extraProps);
};

function parseSide(raw: string | null): TooltipSide {
  if (raw === 'top' || raw === 'bottom' || raw === 'left' || raw === 'right') {
    return raw;
  }
  return 'bottom';
}

function parseOffset(raw: string | null): number {
  if (!raw) return DEFAULT_OFFSET;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_OFFSET;
}

function parseFollowMode(raw: string | null): TooltipFollowMode {
  return raw === 'cursor' ? 'cursor' : 'anchor';
}

function parsePositiveMs(raw: string | null): number {
  if (!raw) return 0;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function resolveTooltipTarget(node: EventTarget | null): Element | null {
  if (!(node instanceof Element)) return null;
  let current: Element | null = node;
  while (current) {
    const custom = current.getAttribute('data-tooltip');
    if (custom && custom.trim().length > 0) return current;

    const native = current.getAttribute('title');
    if (native && native.trim().length > 0) return current;

    if (savedTitles.has(current)) return current;
    current = current.parentElement;
  }
  return null;
}

function readTooltipText(el: Element): string {
  const custom = el.getAttribute('data-tooltip');
  if (custom && custom.trim().length > 0) return custom.trim();

  const native = el.getAttribute('title');
  if (native && native.trim().length > 0) return native.trim();

  return savedTitles.get(el)?.trim() ?? '';
}

function suppressNativeTitle(el: Element): void {
  const native = el.getAttribute('title');
  if (native !== null) {
    savedTitles.set(el, native);
    el.removeAttribute('title');
  }
}

function restoreNativeTitle(el: Element): void {
  const original = savedTitles.get(el);
  if (original === undefined) return;
  savedTitles.delete(el);
  if (el.isConnected && !el.hasAttribute('title')) {
    el.setAttribute('title', original);
  }
}

function resolveTooltipIsDark(el: Element | null, systemDark: boolean): boolean {
  let current: Element | null = el;
  while (current) {
    const theme = current.getAttribute('data-theme');
    if (theme === 'dark') return true;
    if (theme === 'light') return false;
    if (current.classList.contains('dark')) return true;
    current = current.parentElement;
  }

  const root = document.documentElement;
  if (root.dataset.theme === 'dark') return true;
  if (root.dataset.theme === 'light') return false;
  if (root.classList.contains('dark')) return true;
  return systemDark;
}

interface ActiveTooltipState {
  target: Element;
  text: string;
  side: TooltipSide;
  offset: number;
  follow: TooltipFollowMode;
  idleMs: number;
  isDark: boolean;
}

export interface ComputedPosition {
  left: number;
  top: number;
  resolvedSide: TooltipSide;
}

function computeTooltipPosition(
  anchorRect: DOMRect,
  tipWidth: number,
  tipHeight: number,
  preferredSide: TooltipSide,
  offset: number
): ComputedPosition {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const fits = (side: TooltipSide): boolean => {
    if (side === 'bottom') {
      return anchorRect.bottom + offset + tipHeight + VIEWPORT_PADDING <= vh;
    }
    if (side === 'top') {
      return anchorRect.top - offset - tipHeight - VIEWPORT_PADDING >= 0;
    }
    if (side === 'right') {
      return anchorRect.right + offset + tipWidth + VIEWPORT_PADDING <= vw;
    }
    return anchorRect.left - offset - tipWidth - VIEWPORT_PADDING >= 0;
  };

  let resolvedSide = preferredSide;
  if (!fits(preferredSide)) {
    const opposite: Record<TooltipSide, TooltipSide> = {
      top: 'bottom',
      bottom: 'top',
      left: 'right',
      right: 'left',
    };
    if (fits(opposite[preferredSide])) {
      resolvedSide = opposite[preferredSide];
    }
  }

  let left = 0;
  let top = 0;

  if (resolvedSide === 'bottom' || resolvedSide === 'top') {
    left = anchorRect.left + anchorRect.width / 2 - tipWidth / 2;
    top =
      resolvedSide === 'bottom'
        ? anchorRect.bottom + offset
        : anchorRect.top - offset - tipHeight;
  } else {
    top = anchorRect.top + anchorRect.height / 2 - tipHeight / 2;
    left =
      resolvedSide === 'right'
        ? anchorRect.right + offset
        : anchorRect.left - offset - tipWidth;
  }

  const maxLeft = Math.max(VIEWPORT_PADDING, vw - tipWidth - VIEWPORT_PADDING);
  const maxTop = Math.max(VIEWPORT_PADDING, vh - tipHeight - VIEWPORT_PADDING);

  return {
    left: Math.min(Math.max(VIEWPORT_PADDING, left), maxLeft),
    top: Math.min(Math.max(VIEWPORT_PADDING, top), maxTop),
    resolvedSide,
  };
}

export function computeCursorTooltipPosition(
  cursorX: number,
  cursorY: number,
  tipWidth: number,
  tipHeight: number,
  viewportWidth: number = window.innerWidth,
  viewportHeight: number = window.innerHeight
): ComputedPosition {
  let left = cursorX + CURSOR_OFFSET_X;
  if (left + tipWidth + VIEWPORT_PADDING > viewportWidth) {
    left = cursorX - CURSOR_OFFSET_X - tipWidth;
  }

  let top = cursorY + CURSOR_OFFSET_Y;
  let resolvedSide: TooltipSide = 'bottom';
  if (top + tipHeight + VIEWPORT_PADDING > viewportHeight) {
    top = cursorY - CURSOR_OFFSET_Y - tipHeight;
    resolvedSide = 'top';
  }

  const maxLeft = Math.max(VIEWPORT_PADDING, viewportWidth - tipWidth - VIEWPORT_PADDING);
  const maxTop = Math.max(VIEWPORT_PADDING, viewportHeight - tipHeight - VIEWPORT_PADDING);

  return {
    left: Math.min(Math.max(VIEWPORT_PADDING, left), maxLeft),
    top: Math.min(Math.max(VIEWPORT_PADDING, top), maxTop),
    resolvedSide,
  };
}

function getHiddenTransform(side: TooltipSide): string {
  if (side === 'top') return 'translateY(3px) scale(0.96)';
  if (side === 'bottom') return 'translateY(-3px) scale(0.96)';
  if (side === 'left') return 'translateX(3px) scale(0.96)';
  return 'translateX(-3px) scale(0.96)';
}

export const GlobalTooltipHost: React.FC = () => {
  const systemDark = useSystemDark();
  const systemDarkRef = useRef(systemDark);
  systemDarkRef.current = systemDark;

  const [state, setState] = useState<ActiveTooltipState | null>(null);
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState<ComputedPosition | null>(null);

  const tipRef = useRef<HTMLSpanElement | null>(null);
  const activeTargetRef = useRef<Element | null>(null);
  const activeFollowRef = useRef<TooltipFollowMode>('anchor');
  const activeDwellMsRef = useRef(0);
  const activeIdleMsRef = useRef(0);
  const pointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastDwellMovePosRef = useRef<{ x: number; y: number } | null>(null);
  const dwellOpenPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastIdleMovePosRef = useRef<{ x: number; y: number } | null>(null);
  const idleDismissedTargetRef = useRef<Element | null>(null);
  const pendingOpenFnRef = useRef<(() => void) | null>(null);
  const showTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const moveRafRef = useRef<number | null>(null);
  const lastHiddenAtRef = useRef(0);
  const observerRef = useRef<MutationObserver | null>(null);

  useEffect(() => {
    const clearIdleTimer = () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };

    const clearMoveRaf = () => {
      if (moveRafRef.current !== null) {
        window.cancelAnimationFrame(moveRafRef.current);
        moveRafRef.current = null;
      }
    };

    const clearTimers = () => {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      clearIdleTimer();
      clearMoveRaf();
    };

    const disconnectObserver = () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
    };

    const hide = (immediate = false) => {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
      clearIdleTimer();
      clearMoveRaf();

      disconnectObserver();

      const prevTarget = activeTargetRef.current;
      activeTargetRef.current = null;
      activeFollowRef.current = 'anchor';
      activeDwellMsRef.current = 0;
      activeIdleMsRef.current = 0;
      lastDwellMovePosRef.current = null;
      dwellOpenPosRef.current = null;
      lastIdleMovePosRef.current = null;
      pendingOpenFnRef.current = null;
      if (prevTarget) {
        restoreNativeTitle(prevTarget);
      }

      setVisible(false);
      lastHiddenAtRef.current = Date.now();

      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }

      if (immediate || prefersReducedMotion()) {
        setState(null);
        setPos(null);
        return;
      }

      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        if (!activeTargetRef.current) {
          setState(null);
          setPos(null);
        }
      }, EXIT_DURATION_MS);
    };

    const scheduleIdleDismiss = (target: Element, idleMs: number) => {
      clearIdleTimer();
      if (idleMs <= 0) return;
      idleTimerRef.current = window.setTimeout(() => {
        idleTimerRef.current = null;
        if (activeTargetRef.current !== target) return;
        idleDismissedTargetRef.current = target;
        hide(false);
      }, idleMs);
    };

    const showFor = (target: Element, immediate = false, fromPointer = true) => {
      const text = readTooltipText(target);
      if (!text) return;

      suppressNativeTitle(target);

      if (activeTargetRef.current === target) {
        return;
      }

      if (activeTargetRef.current && activeTargetRef.current !== target) {
        restoreNativeTitle(activeTargetRef.current);
      }

      disconnectObserver();
      clearIdleTimer();
      clearMoveRaf();
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }

      activeTargetRef.current = target;
      const initialFollow: TooltipFollowMode = fromPointer
        ? parseFollowMode(target.getAttribute('data-tooltip-follow'))
        : 'anchor';
      const initialDwellMs = fromPointer
        ? parsePositiveMs(target.getAttribute('data-tooltip-dwell-ms'))
        : 0;
      const initialIdleMs = fromPointer
        ? parsePositiveMs(target.getAttribute('data-tooltip-idle-ms'))
        : 0;
      activeFollowRef.current = initialFollow;
      activeDwellMsRef.current = initialDwellMs;
      activeIdleMsRef.current = initialIdleMs;
      lastDwellMovePosRef.current = pointerPosRef.current ? { ...pointerPosRef.current } : null;
      dwellOpenPosRef.current = null;

      const observer = new MutationObserver(() => {
        if (activeTargetRef.current !== target) return;
        if (!target.isConnected) {
          hide(true);
          return;
        }
        const incomingNative = target.getAttribute('title');
        if (incomingNative !== null) {
          suppressNativeTitle(target);
        }
        const nextText = readTooltipText(target);
        if (!nextText) {
          hide(true);
          return;
        }
        const nextSide = parseSide(target.getAttribute('data-tooltip-side'));
        const nextOffset = parseOffset(target.getAttribute('data-tooltip-offset'));
        const nextFollow: TooltipFollowMode = fromPointer
          ? parseFollowMode(target.getAttribute('data-tooltip-follow'))
          : 'anchor';
        const nextDwellMs = fromPointer
          ? parsePositiveMs(target.getAttribute('data-tooltip-dwell-ms'))
          : 0;
        const nextIdleMs = fromPointer
          ? parsePositiveMs(target.getAttribute('data-tooltip-idle-ms'))
          : 0;
        const nextIsDark = resolveTooltipIsDark(target, systemDarkRef.current);
        activeFollowRef.current = nextFollow;
        activeDwellMsRef.current = nextDwellMs;
        activeIdleMsRef.current = nextIdleMs;

        setState((prev) => {
          if (
            prev &&
            prev.target === target &&
            prev.text === nextText &&
            prev.side === nextSide &&
            prev.offset === nextOffset &&
            prev.follow === nextFollow &&
            prev.idleMs === nextIdleMs &&
            prev.isDark === nextIsDark
          ) {
            return prev;
          }
          if (prev && prev.text !== nextText && nextIdleMs > 0 && showTimerRef.current === null) {
            scheduleIdleDismiss(target, nextIdleMs);
          }
          return {
            target,
            text: nextText,
            side: nextSide,
            offset: nextOffset,
            follow: nextFollow,
            idleMs: nextIdleMs,
            isDark: nextIsDark,
          };
        });
      });
      observer.observe(target, {
        attributes: true,
        attributeFilter: [
          'title',
          'data-tooltip',
          'data-tooltip-side',
          'data-tooltip-offset',
          'data-tooltip-follow',
          'data-tooltip-dwell-ms',
          'data-tooltip-idle-ms',
        ],
      });
      observerRef.current = observer;

      const open = () => {
        showTimerRef.current = null;
        pendingOpenFnRef.current = null;
        if (activeTargetRef.current !== target || !target.isConnected) {
          hide(true);
          return;
        }
        const latestText = readTooltipText(target);
        if (!latestText) {
          hide(true);
          return;
        }
        const resolvedFollow: TooltipFollowMode = fromPointer
          ? parseFollowMode(target.getAttribute('data-tooltip-follow'))
          : 'anchor';
        const resolvedDwellMs = fromPointer
          ? parsePositiveMs(target.getAttribute('data-tooltip-dwell-ms'))
          : 0;
        const resolvedIdleMs = fromPointer
          ? parsePositiveMs(target.getAttribute('data-tooltip-idle-ms'))
          : 0;
        activeFollowRef.current = resolvedFollow;
        activeDwellMsRef.current = resolvedDwellMs;
        activeIdleMsRef.current = resolvedIdleMs;
        lastIdleMovePosRef.current = pointerPosRef.current ? { ...pointerPosRef.current } : null;
        dwellOpenPosRef.current = pointerPosRef.current ? { ...pointerPosRef.current } : null;

        setPos(null);
        setState({
          target,
          text: latestText,
          side: parseSide(target.getAttribute('data-tooltip-side')),
          offset: parseOffset(target.getAttribute('data-tooltip-offset')),
          follow: resolvedFollow,
          idleMs: resolvedIdleMs,
          isDark: resolveTooltipIsDark(target, systemDarkRef.current),
        });
        setVisible(true);
        scheduleIdleDismiss(target, resolvedIdleMs);
      };

      const isWarm = initialDwellMs === 0 && Date.now() - lastHiddenAtRef.current < WARM_WINDOW_MS;
      if (immediate || isWarm) {
        open();
      } else {
        pendingOpenFnRef.current = open;
        const delay = initialDwellMs > 0 ? initialDwellMs : SHOW_DELAY_MS;
        showTimerRef.current = window.setTimeout(open, delay);
      }
    };

    const handlePointerOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pointerPosRef.current = { x: e.clientX, y: e.clientY };
      const target = resolveTooltipTarget(e.target);
      if (!target) return;
      if (target === idleDismissedTargetRef.current) return;
      if (target === activeTargetRef.current) return;
      showFor(target, false, true);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pointerPosRef.current = { x: e.clientX, y: e.clientY };

      const currentTarget = activeTargetRef.current;
      if (!currentTarget) return;

      // Dwell mode: require pointer stillness before opening, and keep fixed once opened.
      if (activeDwellMsRef.current > 0) {
        if (showTimerRef.current !== null && pendingOpenFnRef.current) {
          const prev = lastDwellMovePosRef.current;
          if (
            !prev ||
            Math.hypot(e.clientX - prev.x, e.clientY - prev.y) >= CURSOR_IDLE_MOVE_THRESHOLD_PX
          ) {
            lastDwellMovePosRef.current = { x: e.clientX, y: e.clientY };
            window.clearTimeout(showTimerRef.current);
            showTimerRef.current = window.setTimeout(
              pendingOpenFnRef.current,
              activeDwellMsRef.current
            );
          }
        } else if (dwellOpenPosRef.current) {
          if (
            Math.hypot(
              e.clientX - dwellOpenPosRef.current.x,
              e.clientY - dwellOpenPosRef.current.y
            ) >= DWELL_DISMISS_MOVE_THRESHOLD_PX
          ) {
            idleDismissedTargetRef.current = currentTarget;
            hide(false);
          }
        }
        return;
      }

      if (activeIdleMsRef.current > 0 && showTimerRef.current === null) {
        const prev = lastIdleMovePosRef.current;
        if (
          !prev ||
          Math.hypot(e.clientX - prev.x, e.clientY - prev.y) >= CURSOR_IDLE_MOVE_THRESHOLD_PX
        ) {
          lastIdleMovePosRef.current = { x: e.clientX, y: e.clientY };
          scheduleIdleDismiss(currentTarget, activeIdleMsRef.current);
        }
      }

      if (activeFollowRef.current !== 'cursor') return;
      if (moveRafRef.current !== null) return;

      moveRafRef.current = window.requestAnimationFrame(() => {
        moveRafRef.current = null;
        const tip = tipRef.current;
        const pointer = pointerPosRef.current;
        if (!tip || !pointer || !activeTargetRef.current || activeFollowRef.current !== 'cursor') {
          return;
        }
        const tipRect = tip.getBoundingClientRect();
        if (tipRect.width === 0 && tipRect.height === 0) return;
        const nextPos = computeCursorTooltipPosition(
          pointer.x,
          pointer.y,
          tipRect.width,
          tipRect.height
        );
        tip.style.left = `${nextPos.left}px`;
        tip.style.top = `${nextPos.top}px`;
        tip.setAttribute('data-tooltip-side', nextPos.resolvedSide);
      });
    };

    const handlePointerOut = (e: PointerEvent) => {
      const related = e.relatedTarget;
      const dismissed = idleDismissedTargetRef.current;
      if (dismissed && !(related instanceof Node && dismissed.contains(related))) {
        idleDismissedTargetRef.current = null;
      }

      const current = activeTargetRef.current;
      if (!current) return;
      if (related instanceof Node && current.contains(related)) return;
      const nextTarget = resolveTooltipTarget(related);
      if (nextTarget === current) return;
      hide(false);
    };

    const handlePointerDown = () => {
      idleDismissedTargetRef.current = null;
      if (activeTargetRef.current || showTimerRef.current !== null) {
        hide(true);
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (!(e.target instanceof Element)) return;
      let isFocusVisible = false;
      try {
        isFocusVisible = e.target.matches(':focus-visible');
      } catch {
        isFocusVisible = false;
      }
      if (!isFocusVisible) return;
      const target = resolveTooltipTarget(e.target);
      if (target) showFor(target, true, false);
    };

    const handleFocusOut = () => {
      if (activeTargetRef.current) hide(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeTargetRef.current) {
        hide(true);
      }
    };

    const handleViewportChange = () => {
      idleDismissedTargetRef.current = null;
      if (activeTargetRef.current || showTimerRef.current !== null) {
        hide(true);
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) handleViewportChange();
    };

    document.addEventListener('pointerover', handlePointerOver, true);
    document.addEventListener('pointermove', handlePointerMove, true);
    document.addEventListener('pointerout', handlePointerOut, true);
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('blur', handleViewportChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearTimers();
      disconnectObserver();
      idleDismissedTargetRef.current = null;
      if (activeTargetRef.current) {
        restoreNativeTitle(activeTargetRef.current);
        activeTargetRef.current = null;
      }
      document.removeEventListener('pointerover', handlePointerOver, true);
      document.removeEventListener('pointermove', handlePointerMove, true);
      document.removeEventListener('pointerout', handlePointerOut, true);
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('blur', handleViewportChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  useLayoutEffect(() => {
    if (!state || !tipRef.current) return;
    if (!state.target.isConnected) {
      setState(null);
      setPos(null);
      setVisible(false);
      return;
    }

    const tipRect = tipRef.current.getBoundingClientRect();
    if (state.follow === 'cursor' && pointerPosRef.current) {
      const nextPos = computeCursorTooltipPosition(
        pointerPosRef.current.x,
        pointerPosRef.current.y,
        tipRect.width,
        tipRect.height
      );
      setPos(nextPos);
      return;
    }

    const anchorRect = state.target.getBoundingClientRect();
    if (anchorRect.width === 0 && anchorRect.height === 0) return;

    const nextPos = computeTooltipPosition(
      anchorRect,
      tipRect.width,
      tipRect.height,
      state.side,
      state.offset
    );
    setPos(nextPos);
  }, [state]);

  if (!state) return null;

  const reduced = prefersReducedMotion();
  const isReady = pos !== null;
  const resolvedSide = pos?.resolvedSide ?? state.side;
  const isShown = visible && isReady;

  return createPortal(
    <span
      ref={tipRef}
      role="tooltip"
      aria-hidden={!isShown}
      data-global-tooltip="true"
      data-tooltip-side={resolvedSide}
      style={{
        fontFamily: MAC_SYSTEM_FONT,
        position: 'fixed',
        left: pos ? `${pos.left}px` : '-9999px',
        top: pos ? `${pos.top}px` : '-9999px',
        opacity: isShown ? 1 : 0,
        transform: isShown || reduced ? 'translate3d(0, 0, 0) scale(1)' : getHiddenTransform(resolvedSide),
        transition: reduced
          ? 'none'
          : 'opacity 150ms cubic-bezier(0.16, 1, 0.3, 1), transform 170ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      className={`pointer-events-none z-[11900] max-w-[min(320px,calc(100vw-16px))] whitespace-pre-line break-words rounded-lg px-2.5 py-1 text-[12px] font-medium leading-tight select-none ${getTooltipSurfaceClass(
        state.isDark
      )}`}
    >
      {state.text}
    </span>,
    document.body
  );
};
