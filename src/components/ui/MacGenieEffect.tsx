import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export interface GenieRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface GenieWindowSnapshot {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

export interface GenieAnimationPayload {
  id: number;
  mode: 'minimize' | 'restore';
  sourceRect: GenieRect;
  targetRect: GenieRect;
  snapshot: GenieWindowSnapshot | null;
  backdropEl?: HTMLElement | null;
}

interface MacGenieEffectProps {
  payload: GenieAnimationPayload | null;
  onFirstFrame?: (payload: GenieAnimationPayload) => void;
  onComplete: (payload: GenieAnimationPayload) => void;
}

const DURATION_MS = 540;
const REDUCED_DURATION_MS = 160;
const SLIDE_END = 0.46;
const TRANSLATE_START = 0.32;
const TRANSPARENT_PIXEL_DATA_URL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function quadEaseInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) * 0.5;
}

function cubicEaseInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) * 0.5;
}

function isReducedMotionPreferred(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

export interface GenieFinishResetState {
  dockThumbHidden: false;
  windowGenieHiding: false;
  skipEnterAnim: false;
  closeWindow: boolean;
  clearMinimized: boolean;
}

export function resolveGenieFinishResetState(
  mode: GenieAnimationPayload['mode']
): GenieFinishResetState {
  return mode === 'minimize'
    ? {
        dockThumbHidden: false,
        windowGenieHiding: false,
        skipEnterAnim: false,
        closeWindow: true,
        clearMinimized: false,
      }
    : {
        dockThumbHidden: false,
        windowGenieHiding: false,
        skipEnterAnim: false,
        closeWindow: false,
        clearMinimized: true,
      };
}

export function computeThumbnailRectInSlot(
  slotRect: GenieRect,
  snapshotWidth: number,
  snapshotHeight: number
): GenieRect {
  const sw = Math.max(1, snapshotWidth);
  const sh = Math.max(1, snapshotHeight);
  const scale = Math.min(slotRect.width / sw, slotRect.height / sh);
  const width = Math.max(1, sw * scale);
  const height = Math.max(1, sh * scale);
  return {
    left: slotRect.left + (slotRect.width - width) * 0.5,
    top: slotRect.top + (slotRect.height - height),
    width,
    height,
  };
}

interface FunnelRowBounds {
  topY: number;
  bottomY: number;
  winLeft: number;
  winRight: number;
  winTop: number;
  winBottom: number;
  dockTop: number;
  dockBottom: number;
  leftMouth: number;
  rightMouth: number;
  curveH: number;
  toTop: boolean;
}

function computeFunnelBounds(
  progress: number,
  win: GenieRect,
  dock: GenieRect
): FunnelRowBounds {
  const p = clamp(progress, 0, 1);
  const slide = quadEaseInOut(clamp(p / SLIDE_END, 0, 1));
  const translate = quadEaseInOut(
    clamp((p - TRANSLATE_START) / (1 - TRANSLATE_START), 0, 1)
  );

  const winLeft = win.left;
  const winRight = win.left + win.width;
  const winTop = win.top;
  const winBottom = win.top + win.height;

  const dockLeft = dock.left;
  const dockRight = dock.left + dock.width;
  const dockTop = dock.top;
  const dockBottom = dock.top + dock.height;

  const winCenterY = winTop + win.height * 0.5;
  const dockCenterY = dockTop + dock.height * 0.5;
  const toTop = dockCenterY < winCenterY && dockBottom <= winTop + win.height * 0.35;

  let topY: number;
  let bottomY: number;
  if (toTop) {
    const dy = dockBottom - winBottom;
    bottomY = winBottom + translate * dy;
    topY =
      winTop < dockTop
        ? lerp(winTop, dockTop, slide)
        : Math.max(winTop + translate * dy, dockTop);
  } else {
    const dy = dockTop - winTop;
    topY = winTop + translate * dy;
    bottomY =
      winBottom > dockBottom
        ? lerp(winBottom, dockBottom, slide)
        : Math.min(winBottom + translate * dy, dockBottom);
  }

  if (bottomY < topY + 0.5) {
    bottomY = topY + 0.5;
  }

  const leftMouth = lerp(winLeft, dockLeft, slide);
  const rightMouth = lerp(winRight, dockRight, slide);
  const curveH = Math.max(toTop ? winBottom - dockBottom : dockTop - winTop, 1);

  return {
    topY,
    bottomY,
    winLeft,
    winRight,
    winTop,
    winBottom,
    dockTop,
    dockBottom,
    leftMouth,
    rightMouth,
    curveH,
    toTop,
  };
}

function resolveFunnelEdgeX(
  y: number,
  farX: number,
  mouthX: number,
  bounds: FunnelRowBounds
): number {
  if (bounds.toTop) {
    if (y >= bounds.winBottom) return farX;
    if (y <= bounds.dockBottom) return mouthX;
    return lerp(farX, mouthX, quadEaseInOut((bounds.winBottom - y) / bounds.curveH));
  }
  if (y <= bounds.winTop) return farX;
  if (y >= bounds.dockTop) return mouthX;
  return lerp(farX, mouthX, quadEaseInOut((y - bounds.winTop) / bounds.curveH));
}

/**
 * Chromium 安全模型会将任何绘制过 `<svg><foreignObject>` 的画布标记为 tainted canvas，
 * 上传至 WebGL `texImage2D` 会抛出 `SecurityError`，且已获取过 WebGL 上下文的 `<canvas>` 无法再回退到 2D 上下文。
 * 因此此处固定使用纯 Canvas 2D 配合连续漏斗剪影与仿射斜切切片绘制。
 */
function drawGenieCanvas2D(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  progress: number,
  win: GenieRect,
  dock: GenieRect,
  dpr: number,
  alpha: number
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (alpha <= 0.002) return;

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';

  const bounds = computeFunnelBounds(progress, win, dock);
  const edgeSteps = 96;

  ctx.beginPath();
  for (let i = 0; i <= edgeSteps; i += 1) {
    const y = lerp(bounds.topY, bounds.bottomY, i / edgeSteps);
    const lx = resolveFunnelEdgeX(y, bounds.winLeft, bounds.leftMouth, bounds);
    if (i === 0) ctx.moveTo(lx, y);
    else ctx.lineTo(lx, y);
  }
  for (let i = edgeSteps; i >= 0; i -= 1) {
    const y = lerp(bounds.topY, bounds.bottomY, i / edgeSteps);
    const rx = resolveFunnelEdgeX(y, bounds.winRight, bounds.rightMouth, bounds);
    ctx.lineTo(rx, y);
  }
  ctx.closePath();
  ctx.clip();

  const spanH = Math.max(1, bounds.bottomY - bounds.topY);
  const strips = Math.max(72, Math.min(180, Math.ceil(spanH * 0.3)));
  const srcH = source.height;
  const srcW = source.width;

  for (let i = 0; i < strips; i += 1) {
    const v0 = i / strips;
    const v1 = (i + 1) / strips;
    const y0 = lerp(bounds.topY, bounds.bottomY, v0);
    const y1 = lerp(bounds.topY, bounds.bottomY, v1);
    const lx0 = resolveFunnelEdgeX(y0, bounds.winLeft, bounds.leftMouth, bounds);
    const rx0 = resolveFunnelEdgeX(y0, bounds.winRight, bounds.rightMouth, bounds);
    const lx1 = resolveFunnelEdgeX(y1, bounds.winLeft, bounds.leftMouth, bounds);
    const rx1 = resolveFunnelEdgeX(y1, bounds.winRight, bounds.rightMouth, bounds);

    const w0 = Math.max(1, rx0 - lx0);
    const w1 = Math.max(1, rx1 - lx1);
    const cx0 = (lx0 + rx0) * 0.5;
    const cx1 = (lx1 + rx1) * 0.5;
    const rawH = Math.max(0.25, y1 - y0);
    const shearX = clamp((cx1 - cx0) / rawH, -6, 6);
    const stripW = Math.max(1, Math.max(w0, w1) + 1.2);
    const startX = cx0 - stripW * 0.5;

    ctx.setTransform(
      dpr,
      0,
      dpr * shearX,
      dpr,
      dpr * startX,
      dpr * y0
    );

    ctx.drawImage(
      source,
      0,
      v0 * srcH,
      srcW,
      Math.max(1, (v1 - v0) * srcH),
      0,
      0,
      stripW,
      rawH + 0.65
    );
  }
  ctx.restore();
}

const HTML_STYLE_PROPS = [
  'display',
  'position',
  'box-sizing',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'flex',
  'flex-direction',
  'flex-wrap',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'align-items',
  'align-self',
  'justify-content',
  'gap',
  'row-gap',
  'column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'grid-column',
  'grid-column-start',
  'grid-column-end',
  'grid-row',
  'grid-row-start',
  'grid-row-end',
  'background',
  'background-color',
  'background-image',
  'background-size',
  'background-position',
  'background-repeat',
  'color',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-overflow',
  'white-space',
  'word-break',
  'overflow-wrap',
  'overflow',
  'overflow-x',
  'overflow-y',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-radius',
  'box-shadow',
  'object-fit',
  'object-position',
  'transform',
  'transform-origin',
  'mix-blend-mode',
  'filter',
  'mask-image',
  '-webkit-mask-image',
  'clip-path',
  'visibility',
  'z-index',
  'top',
  'right',
  'bottom',
  'left',
];

const SVG_STYLE_PROPS = [
  'display',
  'visibility',
  'opacity',
  'color',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-opacity',
  'transform',
  'transform-origin',
  'overflow',
];

function copyComputedStyles(from: Element, to: Element): void {
  let skipChildren = false;
  if (from instanceof HTMLElement && to instanceof HTMLElement) {
    const cs = getComputedStyle(from);
    skipChildren = cs.display === 'none';
    const parts: string[] = [];
    for (let i = 0; i < HTML_STYLE_PROPS.length; i += 1) {
      const key = HTML_STYLE_PROPS[i];
      const val = cs.getPropertyValue(key);
      if (!val) continue;
      if (
        (key === 'background' ||
          key === 'background-image' ||
          key === 'mask-image' ||
          key === '-webkit-mask-image' ||
          key === 'filter' ||
          key === 'clip-path') &&
        val.includes('url(') &&
        !val.includes('data:')
      ) {
        continue;
      }
      parts.push(`${key}:${val};`);
    }
    to.style.cssText = parts.join('');
    to.style.transition = 'none';
    to.style.animation = 'none';

    if (from instanceof HTMLInputElement && to instanceof HTMLInputElement) {
      to.setAttribute('value', from.value);
      if (from.checked) to.setAttribute('checked', 'checked');
    } else if (
      from instanceof HTMLTextAreaElement &&
      to instanceof HTMLTextAreaElement
    ) {
      to.textContent = from.value;
    }
  } else if (from instanceof SVGElement && to instanceof SVGElement) {
    const cs = getComputedStyle(from);
    const parts: string[] = [];
    if (from instanceof SVGSVGElement) {
      const box = from.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) {
        parts.push(`width:${box.width}px;`, `height:${box.height}px;`, 'flex-shrink:0;');
      }
    }
    for (let i = 0; i < SVG_STYLE_PROPS.length; i += 1) {
      const key = SVG_STYLE_PROPS[i];
      if (
        (key === 'fill' || key === 'stroke') &&
        from.getAttribute(key)?.trim().startsWith('url(#')
      ) {
        continue;
      }
      const val = cs.getPropertyValue(key);
      if (!val) continue;
      if (val.includes('url(') && !val.includes('url("#') && !val.includes('url(#')) {
        continue;
      }
      parts.push(`${key}:${val};`);
    }
    to.style.cssText = parts.join('');
    to.style.transition = 'none';
    to.style.animation = 'none';
  } else {
    return;
  }

  if (skipChildren) {
    return;
  }

  const fromKids = from.children;
  const toKids = to.children;
  const count = Math.min(fromKids.length, toKids.length);
  for (let i = 0; i < count; i += 1) {
    copyComputedStyles(fromKids[i], toKids[i]);
  }
}

/**
 * SVG `<foreignObject>` 作为独立 Blob Image 解码时禁止请求外部 URL，且 `<canvas>` 序列化后无像素。
 * 预先将源节点中已就绪的图片与画布转为内联 `data:` URL，跨域受限资源降级为透明占位像素，避免触发整图解码失败。
 */
function inlineCloneMediaElements(
  sourceRoot: HTMLElement,
  cloneRoot: HTMLElement
): void {
  const srcImages = sourceRoot.querySelectorAll('img');
  const dstImages = cloneRoot.querySelectorAll('img');
  const imgCount = Math.min(srcImages.length, dstImages.length);

  for (let i = 0; i < imgCount; i += 1) {
    const srcImg = srcImages[i];
    const dstImg = dstImages[i];
    dstImg.removeAttribute('srcset');
    dstImg.removeAttribute('loading');

    const rawAttr = dstImg.getAttribute('src') ?? '';
    if (rawAttr.startsWith('data:')) continue;

    if (srcImg.complete && srcImg.naturalWidth > 0 && srcImg.naturalHeight > 0) {
      try {
        const w = Math.min(512, srcImg.naturalWidth);
        const h = Math.max(
          1,
          Math.round((srcImg.naturalHeight / srcImg.naturalWidth) * w)
        );
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const offCtx = off.getContext('2d');
        if (offCtx) {
          offCtx.drawImage(srcImg, 0, 0, w, h);
          dstImg.setAttribute('src', off.toDataURL('image/png'));
          continue;
        }
      } catch {
        // 跨域无 CORS 头的图片无法导出像素，降级为透明占位避免炸毁整张 SVG 快照
      }
    }
    dstImg.setAttribute('src', TRANSPARENT_PIXEL_DATA_URL);
  }

  const srcCanvases = sourceRoot.querySelectorAll('canvas');
  const dstCanvases = cloneRoot.querySelectorAll('canvas');
  const canvasCount = Math.min(srcCanvases.length, dstCanvases.length);

  for (let i = 0; i < canvasCount; i += 1) {
    const srcCanvas = srcCanvases[i];
    const dstCanvas = dstCanvases[i];
    if (srcCanvas.width <= 0 || srcCanvas.height <= 0) continue;
    try {
      const dataUrl = srcCanvas.toDataURL('image/png');
      const replacement = document.createElement('img');
      replacement.setAttribute('src', dataUrl);
      replacement.style.cssText = dstCanvas.style.cssText;
      replacement.setAttribute('aria-hidden', 'true');
      dstCanvas.replaceWith(replacement);
    } catch {
      // 受污染画布保持空节点
    }
  }
}

function createFallbackSnapshotCanvas(
  width: number,
  height: number,
  isDark: boolean
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const r = Math.min(24, canvas.width * 0.04, canvas.height * 0.04);
    ctx.beginPath();
    ctx.roundRect(0, 0, canvas.width, canvas.height, r);
    ctx.fillStyle = isDark ? '#1e1e22' : '#f5f5f7';
    ctx.fill();
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  return canvas;
}

export interface StyleVisibilityTarget {
  getPropertyValue(property: string): string;
  getPropertyPriority(property: string): string;
  setProperty(property: string, value: string, priority?: string): void;
  removeProperty(property: string): string;
}

/**
 * 节点处于 `visibility: hidden` 时，后代元素会继承该计算值并被逐层内联固化进克隆节点。
 * 在保持 `opacity: 0` 的前提下仅在同步读取样式期间临时置为 `visible`，结束后按原值与优先级还原。
 */
export function withElementVisibleForSnapshot<T>(
  style: StyleVisibilityTarget,
  computedVisibility: string,
  fn: () => T
): T {
  if (computedVisibility !== 'hidden') {
    return fn();
  }
  const prevValue = style.getPropertyValue('visibility');
  const prevPriority = style.getPropertyPriority('visibility');
  style.setProperty('visibility', 'visible', 'important');
  try {
    return fn();
  } finally {
    if (prevValue) {
      style.setProperty('visibility', prevValue, prevPriority);
    } else {
      style.removeProperty('visibility');
    }
  }
}

export async function captureWindowSnapshot(
  el: HTMLElement
): Promise<GenieWindowSnapshot> {
  const rect = el.getBoundingClientRect();
  const baseDpr = Math.min(window.devicePixelRatio || 1, 2);
  const maxSnapshotEdge = 1280;
  const maxLogicalEdge = Math.max(1, rect.width, rect.height);
  const dpr = Math.min(baseDpr, maxSnapshotEdge / maxLogicalEdge);
  const width = Math.max(1, Math.round(rect.width * dpr));
  const height = Math.max(1, Math.round(rect.height * dpr));
  const isDark =
    el.getAttribute('data-theme') === 'dark' ||
    Boolean(el.querySelector('[data-theme="dark"]'));

  try {
    const clone = el.cloneNode(true) as HTMLElement;
    withElementVisibleForSnapshot(
      el.style,
      getComputedStyle(el).visibility,
      () => copyComputedStyles(el, clone)
    );
    inlineCloneMediaElements(el, clone);

    clone.style.margin = '0';
    clone.style.width = `${rect.width}px`;
    clone.style.height = `${rect.height}px`;
    clone.style.transform = 'none';
    clone.style.boxShadow = 'none';
    clone.style.setProperty('visibility', 'visible', 'important');
    clone.style.setProperty('opacity', '1', 'important');
    if (!clone.namespaceURI) {
      clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    }

    const firstSurface = clone.firstElementChild;
    if (firstSurface instanceof HTMLElement) {
      firstSurface.style.boxShadow = 'none';
    }

    const serialized = new XMLSerializer().serializeToString(clone);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<foreignObject width="100%" height="100%" transform="scale(${dpr})">${serialized}</foreignObject>` +
      `</svg>`;

    const url = URL.createObjectURL(
      new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    );
    try {
      const img = new Image();
      img.decoding = 'sync';
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(
          () => reject(new Error('snapshot timeout')),
          1200
        );
        img.onload = () => {
          window.clearTimeout(timer);
          resolve();
        };
        img.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error('snapshot failed'));
        };
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2d context unavailable');
      ctx.drawImage(img, 0, 0);
      return { canvas, width: rect.width, height: rect.height };
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return {
      canvas: createFallbackSnapshotCanvas(width, height, isDark),
      width: rect.width,
      height: rect.height,
    };
  }
}

export interface MacWindowThumbnailProps {
  snapshot: GenieWindowSnapshot | null;
  badgeIcon: React.ReactNode;
  fallbackIcon: React.ReactNode;
}

export const MacWindowThumbnail: React.FC<MacWindowThumbnailProps> = ({
  snapshot,
  badgeIcon,
  fallbackIcon,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const out = canvasRef.current;
    if (!out || !snapshot) return;
    const { canvas: src } = snapshot;
    const aspect = Math.max(0.2, snapshot.width / Math.max(1, snapshot.height));
    const maxEdge = 256;
    const w = aspect >= 1 ? maxEdge : Math.max(1, Math.round(maxEdge * aspect));
    const h = aspect >= 1 ? Math.max(1, Math.round(maxEdge / aspect)) : maxEdge;
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, 0, 0, w, h);
    }
  }, [snapshot]);

  if (!snapshot) {
    return <>{fallbackIcon}</>;
  }

  const aspect = Math.max(0.2, snapshot.width / Math.max(1, snapshot.height));
  const sizeStyle: React.CSSProperties =
    aspect >= 1
      ? { width: '100%', height: `${(100 / aspect).toFixed(4)}%` }
      : { width: `${(100 * aspect).toFixed(4)}%`, height: '100%' };

  return (
    <div className="relative flex h-full w-full items-end justify-center overflow-visible">
      <canvas
        ref={canvasRef}
        data-genie-thumb-canvas="true"
        aria-hidden="true"
        style={sizeStyle}
        className="block rounded-[4px] shadow-[0_3px_10px_rgba(0,0,0,0.36)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[2px] -right-[2px] flex h-[38%] w-[38%] min-h-[11px] min-w-[11px] max-h-[24px] max-w-[24px] items-center justify-center overflow-hidden rounded-[26%] shadow-[0_1.5px_4px_rgba(0,0,0,0.4)] ring-1 ring-white/45"
      >
        {badgeIcon}
      </span>
    </div>
  );
};

const ActiveGenieCanvas: React.FC<{
  payload: GenieAnimationPayload;
  onFirstFrame?: (payload: GenieAnimationPayload) => void;
  onComplete: (payload: GenieAnimationPayload) => void;
}> = ({ payload, onFirstFrame, onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onFirstFrameRef = useRef(onFirstFrame);
  onFirstFrameRef.current = onFirstFrame;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const { sourceRect, targetRect, mode, snapshot, backdropEl } = payload;

    const finalizeBackdrop = () => {
      if (!backdropEl) return;
      if (mode === 'restore') {
        backdropEl.style.opacity = '';
      } else {
        backdropEl.style.opacity = '0';
      }
    };

    if (
      !canvas ||
      !snapshot ||
      sourceRect.width < 4 ||
      sourceRect.height < 4 ||
      targetRect.width < 2 ||
      targetRect.height < 2
    ) {
      finalizeBackdrop();
      onFirstFrameRef.current?.(payload);
      onCompleteRef.current(payload);
      return;
    }

    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) {
      finalizeBackdrop();
      onFirstFrameRef.current?.(payload);
      onCompleteRef.current(payload);
      return;
    }

    const reducedMotion = isReducedMotionPreferred();
    const durationMs = reducedMotion ? REDUCED_DURATION_MS : DURATION_MS;

    const syncCanvasSize = (): number => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.round(window.innerWidth * dpr));
      const h = Math.max(1, Math.round(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      return dpr;
    };

    const drawFrame = (rawT: number) => {
      const easedT = cubicEaseInOut(clamp(rawT, 0, 1));
      const progress = mode === 'minimize' ? easedT : 1 - easedT;
      const shapeProgress = reducedMotion ? 0 : progress;
      const alpha = reducedMotion ? 1 - progress : 1;

      if (backdropEl) {
        backdropEl.style.opacity = (1 - progress).toFixed(4);
      }

      const dpr = syncCanvasSize();
      drawGenieCanvas2D(
        ctx2d,
        snapshot.canvas,
        shapeProgress,
        sourceRect,
        targetRect,
        dpr,
        alpha
      );
    };

    drawFrame(0);
    onFirstFrameRef.current?.(payload);

    let rafId = 0;
    let cancelled = false;
    let startNow: number | null = null;

    const tick = (now: number) => {
      if (cancelled) return;
      if (startNow === null) {
        startNow = now;
      }
      const elapsedMs = Math.max(0, now - startNow);
      const rawT = clamp(elapsedMs / durationMs, 0, 1);
      drawFrame(rawT);

      if (rawT < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        finalizeBackdrop();
        onCompleteRef.current(payload);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (backdropEl && mode === 'restore') {
        backdropEl.style.opacity = '';
      }
    };
  }, [payload]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <canvas
      ref={canvasRef}
      data-genie-canvas="true"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[10020] h-screen w-screen"
    />,
    document.body
  );
};

export const MacGenieEffect: React.FC<MacGenieEffectProps> = ({
  payload,
  onFirstFrame,
  onComplete,
}) => {
  if (!payload) return null;
  return (
    <ActiveGenieCanvas
      key={payload.id}
      payload={payload}
      onFirstFrame={onFirstFrame}
      onComplete={onComplete}
    />
  );
};
