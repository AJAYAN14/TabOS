import { useLayoutEffect, useRef } from 'react';
import CornerKit, { type BorderConfig } from '@cornerkit/core';

export const APPLE_SQUIRCLE_SMOOTHING = 0.6;
export const APPLE_ICON_RADIUS_RATIO = 0.256;

let sharedCornerKit: CornerKit | null = null;

function getCornerKit(): CornerKit {
  if (!sharedCornerKit) {
    sharedCornerKit = new CornerKit({
      radius: 20,
      smoothing: APPLE_SQUIRCLE_SMOOTHING,
    });
  }
  return sharedCornerKit;
}

export function getViewportVminPx(value: number): number {
  if (typeof window === 'undefined') return value * 10;
  return (Math.min(window.innerWidth, window.innerHeight) * value) / 100;
}

export function getMacWidgetRadiusPx(width?: number, height?: number): number {
  if (
    typeof width === 'number' &&
    typeof height === 'number' &&
    width > 0 &&
    height > 0
  ) {
    return Math.max(18, Math.min(26, Math.round(Math.min(width, height) * 0.125)));
  }
  if (typeof document !== 'undefined') {
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--widget-radius');
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 22;
}

export function getAppleIconRadiusPx(width: number, height: number): number {
  return Math.min(width, height) * APPLE_ICON_RADIUS_RATIO;
}

export function applyLiveSquircle(
  element: HTMLElement,
  radius: number,
  smoothing = APPLE_SQUIRCLE_SMOOTHING
): void {
  if (element.offsetWidth < 1 || element.offsetHeight < 1) return;
  const ck = getCornerKit();
  const safeRadius =
    Number.isFinite(radius) && radius > 0 ? Math.round(radius * 100) / 100 : 0;
  const config = { radius: safeRadius, smoothing, border: null };
  if (ck.inspect(element)) {
    ck.update(element, config);
  } else {
    ck.apply(element, config);
  }
}

export function removeLiveSquircle(element: HTMLElement | null): void {
  if (!element || !sharedCornerKit) return;
  if (sharedCornerKit.inspect(element)) {
    sharedCornerKit.remove(element);
  }
}

export interface UseSquircleOptions {
  radius: number | ((width: number, height: number) => number);
  smoothing?: number;
  border?: BorderConfig | null;
  enabled?: boolean;
  updateOnResize?: boolean;
  target?: 'self' | 'first-child';
  syncKey?: string | number;
}

function resolveRadius(
  radius: UseSquircleOptions['radius'],
  element: HTMLElement
): number {
  const raw =
    typeof radius === 'function'
      ? radius(element.offsetWidth, element.offsetHeight)
      : radius;
  if (!Number.isFinite(raw) || raw < 0) return 0;
  return Math.round(raw * 100) / 100;
}

export function useSquircle<T extends HTMLElement = HTMLDivElement>(
  externalRef: React.RefObject<T | null> | null,
  options: UseSquircleOptions
): React.RefObject<T | null> {
  const internalRef = useRef<T | null>(null);
  const ref = externalRef ?? internalRef;
  const attachedElRef = useRef<HTMLElement | null>(null);
  const radiusRef = useRef(options.radius);
  radiusRef.current = options.radius;

  const smoothing = options.smoothing ?? APPLE_SQUIRCLE_SMOOTHING;
  const enabled = options.enabled ?? true;
  const updateOnResize = options.updateOnResize ?? true;
  const targetMode = options.target ?? 'self';
  const syncKey = options.syncKey;
  const borderWidth = options.border?.width ?? 0;
  const borderColor = options.border?.color;
  const borderStyle = options.border?.style;
  const borderDashArray = options.border?.dashArray;
  const borderGradientKey = options.border?.gradient
    ? JSON.stringify(options.border.gradient)
    : '';
  const hasBorder = Boolean(
    options.border &&
      borderWidth > 0 &&
      (borderColor || (options.border.gradient && options.border.gradient.length >= 2))
  );
  const borderRef = useRef(options.border ?? null);
  borderRef.current = options.border ?? null;

  useLayoutEffect(() => {
    const hostEl = ref.current;
    const ck = getCornerKit();

    const detachCurrent = () => {
      const prev = attachedElRef.current;
      if (prev && ck.inspect(prev)) {
        ck.remove(prev);
      }
      attachedElRef.current = null;
    };

    if (!hostEl || !enabled) {
      detachCurrent();
      return;
    }

    const resolveTargetEl = (): HTMLElement | null => {
      if (targetMode === 'first-child') {
        const first = hostEl.firstElementChild;
        return first instanceof HTMLElement ? first : null;
      }
      return hostEl;
    };

    let observedTarget: HTMLElement | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let lastSyncedEl: HTMLElement | null = null;
    let lastSyncedW = -1;
    let lastSyncedH = -1;

    const sync = (force = false) => {
      const targetEl = resolveTargetEl();
      if (attachedElRef.current && attachedElRef.current !== targetEl) {
        if (ck.inspect(attachedElRef.current)) {
          ck.remove(attachedElRef.current);
        }
        attachedElRef.current = null;
      }
      if (resizeObserver && observedTarget && observedTarget !== targetEl) {
        resizeObserver.unobserve(observedTarget);
        observedTarget = null;
      }
      if (!targetEl) return;
      if (resizeObserver && observedTarget !== targetEl) {
        resizeObserver.observe(targetEl);
        observedTarget = targetEl;
      }
      const w = targetEl.offsetWidth;
      const h = targetEl.offsetHeight;
      if (w < 1 || h < 1) return;
      if (
        !force &&
        lastSyncedEl === targetEl &&
        w === lastSyncedW &&
        h === lastSyncedH &&
        ck.inspect(targetEl)
      ) {
        return;
      }
      const nextRadius = resolveRadius(radiusRef.current, targetEl);
      const nextBorder = hasBorder ? borderRef.current : null;
      const config = {
        radius: nextRadius,
        smoothing,
        border: nextBorder,
      };
      if (ck.inspect(targetEl)) {
        ck.update(targetEl, config);
      } else {
        ck.apply(targetEl, config);
      }
      attachedElRef.current = targetEl;
      lastSyncedEl = targetEl;
      lastSyncedW = w;
      lastSyncedH = h;
    };

    let rafId: number | null = null;
    const scheduleSync = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        sync(false);
      });
    };

    if (updateOnResize && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver((entries) => {
        if (
          lastSyncedEl &&
          entries.length === 1 &&
          entries[0].target === lastSyncedEl &&
          entries[0].borderBoxSize &&
          entries[0].borderBoxSize.length > 0
        ) {
          const box = entries[0].borderBoxSize[0];
          if (
            Math.round(box.inlineSize) === lastSyncedW &&
            Math.round(box.blockSize) === lastSyncedH
          ) {
            return;
          }
        }
        scheduleSync();
      });
      if (targetMode === 'first-child') {
        resizeObserver.observe(hostEl);
      }
    }

    sync(true);

    let mutationObserver: MutationObserver | null = null;
    if (targetMode === 'first-child' && typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(() => {
        sync(true);
      });
      mutationObserver.observe(hostEl, { childList: true });
    }

    if (updateOnResize && typeof window !== 'undefined') {
      window.addEventListener('resize', scheduleSync);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      mutationObserver?.disconnect();
      resizeObserver?.disconnect();
      if (updateOnResize && typeof window !== 'undefined') {
        window.removeEventListener('resize', scheduleSync);
      }
    };
  }, [
    ref,
    enabled,
    smoothing,
    updateOnResize,
    targetMode,
    syncKey,
    hasBorder,
    borderWidth,
    borderColor,
    borderStyle,
    borderDashArray,
    borderGradientKey,
    typeof options.radius === 'number' ? options.radius : 'fn',
  ]);

  useLayoutEffect(() => {
    return () => {
      const el = attachedElRef.current ?? (targetMode === 'self' ? ref.current : null);
      if (el && sharedCornerKit && sharedCornerKit.inspect(el)) {
        sharedCornerKit.remove(el);
      }
      attachedElRef.current = null;
    };
  }, [ref, targetMode]);

  return ref;
}
