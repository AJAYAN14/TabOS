import { useLayoutEffect, useRef } from 'react';
import CornerKit, { type BorderConfig } from '@cornerkit/core';

export const APPLE_SQUIRCLE_SMOOTHING = 0.6;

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

export function getMacWidgetRadiusPx(): number {
  return Math.max(18, Math.min(24, getViewportVminPx(2.4)));
}

export interface UseSquircleOptions {
  radius: number | ((width: number, height: number) => number);
  smoothing?: number;
  border?: BorderConfig | null;
  enabled?: boolean;
  updateOnResize?: boolean;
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
  const attachedElRef = useRef<T | null>(null);
  const radiusRef = useRef(options.radius);
  radiusRef.current = options.radius;

  const smoothing = options.smoothing ?? APPLE_SQUIRCLE_SMOOTHING;
  const enabled = options.enabled ?? true;
  const updateOnResize = options.updateOnResize ?? true;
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
    const el = ref.current;
    if (!el) return;
    const ck = getCornerKit();

    if (!enabled) {
      if (ck.inspect(el)) {
        ck.remove(el);
      }
      attachedElRef.current = null;
      return;
    }

    const sync = () => {
      if (el.offsetWidth < 1 || el.offsetHeight < 1) return;
      const nextRadius = resolveRadius(radiusRef.current, el);
      const nextBorder = hasBorder ? borderRef.current : null;
      const config = {
        radius: nextRadius,
        smoothing,
        border: nextBorder,
      };
      if (ck.inspect(el)) {
        ck.update(el, config);
      } else {
        ck.apply(el, config);
      }
      attachedElRef.current = el;
    };

    sync();

    let rafId: number | null = null;
    const scheduleSync = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        sync();
      });
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleSync);
      resizeObserver.observe(el);
    }

    if (updateOnResize && typeof window !== 'undefined') {
      window.addEventListener('resize', scheduleSync);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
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
      const el = attachedElRef.current ?? ref.current;
      if (el && sharedCornerKit && sharedCornerKit.inspect(el)) {
        sharedCornerKit.remove(el);
      }
      attachedElRef.current = null;
    };
  }, [ref]);

  return ref;
}
