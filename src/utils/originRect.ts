export interface OriginRect {
  left: number;
  top: number;
  width: number;
  height: number;
  radiusPx?: number;
}

interface CapturedOrigin {
  rect: OriginRect;
  timestamp: number;
}

const DEFAULT_MAX_AGE_MS = 1200;
const INTERACTIVE_SELECTOR = [
  '[data-app-library-origin]',
  '[data-folder-origin-key]',
  '[data-search-origin-key]',
  '[data-icon-hitbox="true"]',
  '[data-draggable-grid-item="true"]',
  '[data-dock-container="true"] button',
  '[data-dock-container="true"] a',
  'button',
  'a',
  '[role="button"]',
].join(', ');

let listenerInstalled = false;
let lastCaptured: CapturedOrigin | null = null;

function isValidRect(rect: OriginRect | null | undefined): rect is OriginRect {
  return Boolean(
    rect &&
      Number.isFinite(rect.left) &&
      Number.isFinite(rect.top) &&
      Number.isFinite(rect.width) &&
      Number.isFinite(rect.height) &&
      rect.width > 0 &&
      rect.height > 0
  );
}

export function getElementOriginRect(el: Element | null | undefined): OriginRect | null {
  if (!el || typeof el.getBoundingClientRect !== 'function') return null;
  const r = el.getBoundingClientRect();
  const rect: OriginRect = {
    left: r.left,
    top: r.top,
    width: r.width,
    height: r.height,
  };
  return isValidRect(rect) ? rect : null;
}

/**
 * 抵消 `.folder-depth-layer` 当前瞬时缩放矩阵引起的向心偏移，还原元素在 scale(1) 静止态下的视口矩形。
 */
export function getUnscaledElementOriginRect(el: Element | null | undefined): OriginRect | null {
  const rect = getElementOriginRect(el);
  if (!rect || !el || typeof window === 'undefined' || typeof DOMMatrixReadOnly === 'undefined') {
    return rect;
  }
  const depthLayer = el.closest('.folder-depth-layer');
  if (!depthLayer) return rect;

  try {
    const transform = window.getComputedStyle(depthLayer).transform;
    if (!transform || transform === 'none') return rect;
    const matrix = new DOMMatrixReadOnly(transform);
    const sx = Math.hypot(matrix.a, matrix.b);
    const sy = Math.hypot(matrix.c, matrix.d);
    if (
      !Number.isFinite(sx) ||
      !Number.isFinite(sy) ||
      sx < 0.05 ||
      sy < 0.05 ||
      (Math.abs(sx - 1) < 1e-4 && Math.abs(sy - 1) < 1e-4)
    ) {
      return rect;
    }

    const depthRect = depthLayer.getBoundingClientRect();
    const cx = depthRect.left + depthRect.width / 2;
    const cy = depthRect.top + depthRect.height / 2;
    const rx = rect.left + rect.width / 2;
    const ry = rect.top + rect.height / 2;
    const ux = cx + (rx - cx) / sx;
    const uy = cy + (ry - cy) / sy;
    const uw = rect.width / sx;
    const uh = rect.height / sy;
    const unscaled: OriginRect = {
      left: ux - uw / 2,
      top: uy - uh / 2,
      width: uw,
      height: uh,
    };
    return isValidRect(unscaled) ? unscaled : rect;
  } catch {
    return rect;
  }
}

function captureFromEventTarget(target: EventTarget | null): void {
  if (!(target instanceof Element)) return;
  if (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.closest('[data-widget-context-menu="true"]')
  ) {
    return;
  }
  const anchor = target.closest(INTERACTIVE_SELECTOR) ?? target;
  const rect = getElementOriginRect(anchor);
  if (!rect) return;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const parsedRadius = parseFloat(window.getComputedStyle(anchor).borderTopLeftRadius);
    if (Number.isFinite(parsedRadius) && parsedRadius >= 0) {
      rect.radiusPx = parsedRadius;
    }
  }
  lastCaptured = { rect, timestamp: performance.now() };
}

export function primeRecentOriginRect(rect: OriginRect | null | undefined): void {
  if (!isValidRect(rect)) return;
  lastCaptured = { rect, timestamp: performance.now() };
}

export function installOriginRectTracker(): void {
  if (listenerInstalled || typeof window === 'undefined') return;
  listenerInstalled = true;
  window.addEventListener(
    'pointerdown',
    (e: PointerEvent) => {
      if (e.button !== 0) return;
      captureFromEventTarget(e.target);
    },
    true
  );
  window.addEventListener(
    'pointerup',
    (e: PointerEvent) => {
      if (e.button !== 0 || !lastCaptured) return;
      lastCaptured.timestamp = performance.now();
    },
    true
  );
}

export function consumeRecentOriginRect(maxAgeMs = DEFAULT_MAX_AGE_MS): OriginRect | null {
  if (!lastCaptured) return null;
  const age = performance.now() - lastCaptured.timestamp;
  const rect = lastCaptured.rect;
  lastCaptured = null;
  if (age > maxAgeMs) return null;
  return isValidRect(rect) ? rect : null;
}

export function computeOriginOffset(
  origin: OriginRect | null | undefined,
  target: OriginRect | null | undefined,
  damp = 1,
  maxOffsetPx?: number
): { dx: number; dy: number } {
  if (!isValidRect(origin) || !isValidRect(target)) {
    return { dx: 0, dy: 0 };
  }
  let dx = (origin.left + origin.width / 2 - (target.left + target.width / 2)) * damp;
  let dy = (origin.top + origin.height / 2 - (target.top + target.height / 2)) * damp;
  if (typeof maxOffsetPx === 'number' && maxOffsetPx > 0) {
    const dist = Math.hypot(dx, dy);
    if (dist > maxOffsetPx) {
      const ratio = maxOffsetPx / dist;
      dx *= ratio;
      dy *= ratio;
    }
  }
  return { dx, dy };
}

export function computeOriginScale(
  origin: OriginRect | null | undefined,
  target: OriginRect | null | undefined,
  minScale = 0.08,
  maxScale = 0.92
): number {
  if (!isValidRect(origin) || !isValidRect(target)) return 0.9;
  const sx = origin.width / target.width;
  const sy = origin.height / target.height;
  const avg = (sx + sy) / 2;
  return Math.max(minScale, Math.min(maxScale, avg));
}

export function getFolderOriginElement(originKey: string | null | undefined): HTMLElement | null {
  if (!originKey || typeof document === 'undefined') return null;
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(originKey)
      : originKey.replace(/["\\]/g, '\\$&');
  return document.querySelector<HTMLElement>(`[data-folder-origin-key="${escaped}"]`);
}

export function getSearchOriginElement(originKey: string | null | undefined): HTMLElement | null {
  if (!originKey || typeof document === 'undefined') return null;
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(originKey)
      : originKey.replace(/["\\]/g, '\\$&');
  return document.querySelector<HTMLElement>(`[data-search-origin-key="${escaped}"]`);
}

export function getAppLibraryDockOriginElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>('[data-app-library-origin="dock"]');
}

installOriginRectTracker();
