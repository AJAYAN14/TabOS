export interface OriginRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface CapturedOrigin {
  rect: OriginRect;
  timestamp: number;
}

const DEFAULT_MAX_AGE_MS = 600;
const INTERACTIVE_SELECTOR = [
  '[data-folder-origin-key]',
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

function captureFromEventTarget(target: EventTarget | null): void {
  if (!(target instanceof Element)) return;
  if (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  ) {
    return;
  }
  const anchor = target.closest(INTERACTIVE_SELECTOR) ?? target;
  const rect = getElementOriginRect(anchor);
  if (!rect) return;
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

installOriginRectTracker();
