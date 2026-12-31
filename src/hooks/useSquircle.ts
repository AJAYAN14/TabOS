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
  width: number,
  height: number
): number {
  const raw = typeof radius === 'function' ? radius(width, height) : radius;
  if (!Number.isFinite(raw) || raw < 0) return 0;
  return Math.round(raw * 100) / 100;
}

interface SquircleResizeSubscriber {
  measure: () => (() => void) | null;
}

let sharedResizeObserver: ResizeObserver | null = null;
const observedElementMap = new Map<Element, Set<SquircleResizeSubscriber>>();
const windowResizeSubscribers = new Set<SquircleResizeSubscriber>();
const dirtySubscribers = new Set<SquircleResizeSubscriber>();
let sharedBatchRafId: number | null = null;
let windowResizeBound = false;

function flushDirtySquircleSubscribers(): void {
  sharedBatchRafId = null;
  if (dirtySubscribers.size === 0) return;
  const batch = Array.from(dirtySubscribers);
  dirtySubscribers.clear();

  // 两阶段读写分离：先批量读取几何尺寸，再统一写回 clip-path / SVG，避免百余个节点交替引发强制同步回流
  const writes: Array<() => void> = [];
  for (let i = 0; i < batch.length; i += 1) {
    const commitWrite = batch[i].measure();
    if (commitWrite) {
      writes.push(commitWrite);
    }
  }
  for (let i = 0; i < writes.length; i += 1) {
    writes[i]();
  }
}

function getSharedResizeObserver(): ResizeObserver | null {
  if (typeof ResizeObserver === 'undefined') return null;
  if (!sharedResizeObserver) {
    sharedResizeObserver = new ResizeObserver((entries) => {
      for (let i = 0; i < entries.length; i += 1) {
        const subs = observedElementMap.get(entries[i].target);
        if (!subs) continue;
        subs.forEach((sub) => {
          dirtySubscribers.add(sub);
        });
      }
      if (
        dirtySubscribers.size > 0 &&
        sharedBatchRafId === null &&
        typeof requestAnimationFrame !== 'undefined'
      ) {
        sharedBatchRafId = requestAnimationFrame(flushDirtySquircleSubscribers);
      }
    });
  }
  return sharedResizeObserver;
}

function observeSharedResize(el: Element, sub: SquircleResizeSubscriber): void {
  const ro = getSharedResizeObserver();
  if (!ro) return;
  let subs = observedElementMap.get(el);
  if (!subs) {
    subs = new Set();
    observedElementMap.set(el, subs);
    ro.observe(el);
  }
  subs.add(sub);
}

function unobserveSharedResize(el: Element, sub: SquircleResizeSubscriber): void {
  const subs = observedElementMap.get(el);
  if (!subs) return;
  subs.delete(sub);
  if (subs.size === 0) {
    observedElementMap.delete(el);
    sharedResizeObserver?.unobserve(el);
  }
}

function onSharedWindowResize(): void {
  if (windowResizeSubscribers.size === 0) return;
  windowResizeSubscribers.forEach((sub) => {
    dirtySubscribers.add(sub);
  });
  if (sharedBatchRafId === null && typeof requestAnimationFrame !== 'undefined') {
    sharedBatchRafId = requestAnimationFrame(flushDirtySquircleSubscribers);
  }
}

function registerWindowResizeSubscriber(sub: SquircleResizeSubscriber): void {
  if (typeof window === 'undefined') return;
  windowResizeSubscribers.add(sub);
  if (!windowResizeBound) {
    windowResizeBound = true;
    window.addEventListener('resize', onSharedWindowResize);
  }
}

function unregisterWindowResizeSubscriber(sub: SquircleResizeSubscriber): void {
  windowResizeSubscribers.delete(sub);
  if (windowResizeSubscribers.size === 0 && windowResizeBound && typeof window !== 'undefined') {
    windowResizeBound = false;
    window.removeEventListener('resize', onSharedWindowResize);
  }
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
    let lastSyncedEl: HTMLElement | null = null;
    let lastSyncedW = -1;
    let lastSyncedH = -1;

    const subscriber: SquircleResizeSubscriber = {
      measure: () => {
        const targetEl = resolveTargetEl();
        if (attachedElRef.current && attachedElRef.current !== targetEl) {
          const staleEl = attachedElRef.current;
          attachedElRef.current = null;
          if (ck.inspect(staleEl)) {
            ck.remove(staleEl);
          }
        }
        if (updateOnResize && observedTarget && observedTarget !== targetEl) {
          unobserveSharedResize(observedTarget, subscriber);
          observedTarget = null;
        }
        if (!targetEl) return null;
        if (updateOnResize && observedTarget !== targetEl) {
          observeSharedResize(targetEl, subscriber);
          observedTarget = targetEl;
        }
        const w = targetEl.offsetWidth;
        const h = targetEl.offsetHeight;
        if (w < 1 || h < 1) return null;
        const alreadyApplied = ck.inspect(targetEl);
        if (
          lastSyncedEl === targetEl &&
          w === lastSyncedW &&
          h === lastSyncedH &&
          alreadyApplied
        ) {
          return null;
        }
        const nextRadius = resolveRadius(radiusRef.current, w, h);
        const nextBorder = hasBorder ? borderRef.current : null;
        const config = {
          radius: nextRadius,
          smoothing,
          border: nextBorder,
        };
        return () => {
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
      },
    };

    const syncImmediate = (force = false) => {
      if (force) {
        lastSyncedW = -1;
        lastSyncedH = -1;
      }
      const commitWrite = subscriber.measure();
      if (commitWrite) {
        commitWrite();
      }
    };

    if (updateOnResize) {
      if (targetMode === 'first-child') {
        observeSharedResize(hostEl, subscriber);
      }
      registerWindowResizeSubscriber(subscriber);
    }

    syncImmediate(true);

    let mutationObserver: MutationObserver | null = null;
    if (targetMode === 'first-child' && typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(() => {
        syncImmediate(true);
      });
      mutationObserver.observe(hostEl, { childList: true });
    }

    return () => {
      dirtySubscribers.delete(subscriber);
      mutationObserver?.disconnect();
      if (updateOnResize) {
        if (observedTarget) {
          unobserveSharedResize(observedTarget, subscriber);
          observedTarget = null;
        }
        if (targetMode === 'first-child') {
          unobserveSharedResize(hostEl, subscriber);
        }
        unregisterWindowResizeSubscriber(subscriber);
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
