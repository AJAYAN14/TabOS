import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export interface GenieRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface GenieShadowParams {
  blurCss: number;
  offsetXCss?: number;
  offsetYCss: number;
  rawAlpha: number;
}

export interface GenieWindowSnapshot {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  borderRadius?: number;
  restShadow?: GenieShadowParams;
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

interface FunnelGeometry {
  bounds: FunnelRowBounds;
  minX: number;
  maxX: number;
  topY: number;
  bottomY: number;
  leftXs: number[];
  rightXs: number[];
  ys: number[];
}

function sampleFunnelGeometry(
  progress: number,
  win: GenieRect,
  dock: GenieRect,
  edgeSteps = 96
): FunnelGeometry {
  const bounds = computeFunnelBounds(progress, win, dock);
  const ys: number[] = new Array(edgeSteps + 1);
  const leftXs: number[] = new Array(edgeSteps + 1);
  const rightXs: number[] = new Array(edgeSteps + 1);
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;

  for (let i = 0; i <= edgeSteps; i += 1) {
    const y = lerp(bounds.topY, bounds.bottomY, i / edgeSteps);
    const lx = resolveFunnelEdgeX(y, bounds.winLeft, bounds.leftMouth, bounds);
    const rx = resolveFunnelEdgeX(y, bounds.winRight, bounds.rightMouth, bounds);
    ys[i] = y;
    leftXs[i] = lx;
    rightXs[i] = rx;
    if (lx < minX) minX = lx;
    if (rx > maxX) maxX = rx;
  }

  return {
    bounds,
    minX: Number.isFinite(minX) ? minX : Math.min(win.left, dock.left),
    maxX: Number.isFinite(maxX)
      ? maxX
      : Math.max(win.left + win.width, dock.left + dock.width),
    topY: bounds.topY,
    bottomY: bounds.bottomY,
    leftXs,
    rightXs,
    ys,
  };
}

export interface GenieOffscreenBuffers {
  layerCanvas: HTMLCanvasElement;
  layerCtx: CanvasRenderingContext2D;
  shadowCanvas: HTMLCanvasElement;
  shadowCtx: CanvasRenderingContext2D;
}

export interface GenieLayerBounds {
  originX: number;
  originY: number;
  layerW: number;
  layerH: number;
  padLeftPx: number;
  padTopPx: number;
  padRightPx: number;
  padBottomPx: number;
  shadowW: number;
  shadowH: number;
}

const DEFAULT_REST_SHADOW: GenieShadowParams = {
  blurCss: 48,
  offsetYCss: 24,
  rawAlpha: 0.32,
};

const DOCK_THUMB_SHADOW: GenieShadowParams = {
  blurCss: 10,
  offsetYCss: 3,
  rawAlpha: 0.36,
};

export function computeGenieShadowParams(
  progress: number,
  restShadow?: GenieShadowParams
): GenieShadowParams {
  const p = clamp(progress, 0, 1);
  const start = restShadow ?? DEFAULT_REST_SHADOW;
  const offsetXCss = lerp(start.offsetXCss ?? 0, DOCK_THUMB_SHADOW.offsetXCss ?? 0, p);
  const result: GenieShadowParams = {
    blurCss: lerp(start.blurCss, DOCK_THUMB_SHADOW.blurCss, p),
    offsetYCss: lerp(start.offsetYCss, DOCK_THUMB_SHADOW.offsetYCss, p),
    rawAlpha: lerp(start.rawAlpha, DOCK_THUMB_SHADOW.rawAlpha, p),
  };
  if (Math.abs(offsetXCss) > 0.001) {
    result.offsetXCss = offsetXCss;
  }
  return result;
}

export function computeGenieLayerBounds(
  progress: number,
  win: GenieRect,
  dock: GenieRect,
  dpr: number,
  envelope?: { minX: number; maxX: number; topY: number; bottomY: number },
  restShadow?: GenieShadowParams
): GenieLayerBounds {
  const p = clamp(progress, 0, 1);
  const safeDpr = Math.max(0.001, dpr);
  let minX: number;
  let maxX: number;
  let topY: number;
  let bottomY: number;

  if (envelope) {
    minX = envelope.minX;
    maxX = envelope.maxX;
    topY = envelope.topY;
    bottomY = envelope.bottomY;
  } else if (p <= 0.002) {
    minX = win.left;
    maxX = win.left + win.width;
    topY = win.top;
    bottomY = win.top + win.height;
  } else {
    const geom = sampleFunnelGeometry(p, win, dock);
    minX = geom.minX;
    maxX = geom.maxX;
    topY = geom.topY;
    bottomY = geom.bottomY;
  }

  const edgeMarginCss = 2;
  const originX = Math.floor((minX - edgeMarginCss) * safeDpr);
  const originY = Math.floor((topY - edgeMarginCss) * safeDpr);
  const endX = Math.ceil((maxX + edgeMarginCss) * safeDpr);
  const endY = Math.ceil((bottomY + edgeMarginCss) * safeDpr);
  const layerW = Math.max(1, endX - originX);
  const layerH = Math.max(1, endY - originY);

  const shadow = computeGenieShadowParams(p, restShadow);
  // Canvas 2D 高斯模糊标准差为 blur / 2，按 2 * blur 预留 4σ 扩散空间避免边缘裁切
  const spreadPx = Math.ceil(shadow.blurCss * safeDpr * 2);
  const offsetXPx = (shadow.offsetXCss ?? 0) * safeDpr;
  const offsetYPx = shadow.offsetYCss * safeDpr;
  const padLeftPx = Math.max(0, Math.ceil(spreadPx - offsetXPx));
  const padRightPx = Math.max(0, Math.ceil(spreadPx + offsetXPx));
  const padTopPx = Math.max(0, Math.ceil(spreadPx - offsetYPx));
  const padBottomPx = Math.ceil(spreadPx + Math.max(0, offsetYPx));

  return {
    originX,
    originY,
    layerW,
    layerH,
    padLeftPx,
    padTopPx,
    padRightPx,
    padBottomPx,
    shadowW: layerW + padLeftPx + padRightPx,
    shadowH: layerH + padTopPx + padBottomPx,
  };
}

function ensureOffscreenCanvasSize(
  canvas: HTMLCanvasElement,
  minWidth: number,
  minHeight: number
): void {
  const w = Math.max(1, Math.ceil(minWidth));
  const h = Math.max(1, Math.ceil(minHeight));
  if (canvas.width < w) canvas.width = w;
  if (canvas.height < h) canvas.height = h;
}

/**
 * 创建可复用的双离屏画布；初始宽高置零，仅在当前渲染路径实际需要时按局部包围盒扩容。
 */
export function createGenieOffscreenBuffers(): GenieOffscreenBuffers | null {
  if (typeof document === 'undefined') return null;
  const layerCanvas = document.createElement('canvas');
  const shadowCanvas = document.createElement('canvas');
  layerCanvas.width = 0;
  layerCanvas.height = 0;
  shadowCanvas.width = 0;
  shadowCanvas.height = 0;
  const layerCtx = layerCanvas.getContext('2d');
  const shadowCtx = shadowCanvas.getContext('2d');
  if (!layerCtx || !shadowCtx) return null;
  return { layerCanvas, layerCtx, shadowCanvas, shadowCtx };
}

export function releaseGenieOffscreenBuffers(
  buffers: GenieOffscreenBuffers | null
): void {
  if (!buffers) return;
  buffers.layerCanvas.width = 0;
  buffers.layerCanvas.height = 0;
  buffers.shadowCanvas.width = 0;
  buffers.shadowCanvas.height = 0;
}

function isFunnelEffectivelyFlat(
  funnel: FunnelGeometry,
  win: GenieRect,
  dpr: number
): boolean {
  const safeDpr = Math.max(0.001, dpr);
  const edgeTol = 0.75 / safeDpr;
  const topBottomTol = 0.5 / safeDpr;
  if (
    Math.abs(funnel.topY - win.top) > topBottomTol ||
    Math.abs(funnel.bottomY - (win.top + win.height)) > topBottomTol
  ) {
    return false;
  }
  const winRight = win.left + win.width;
  for (let i = 0; i < funnel.leftXs.length; i += 1) {
    if (
      Math.abs(funnel.leftXs[i] - win.left) > edgeTol ||
      Math.abs(funnel.rightXs[i] - winRight) > edgeTol
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Chromium 安全模型会将任何绘制过 `<svg><foreignObject>` 的画布标记为 tainted canvas，
 * 上传至 WebGL `texImage2D` 会抛出 `SecurityError`，且已获取过 WebGL 上下文的 `<canvas>` 无法再回退到 2D 上下文。
 * 因此此处固定使用纯 Canvas 2D，并通过局部整数对齐双离屏画布分离本体与纯外阴影。
 */
export function drawGenieCanvas2D(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  progress: number,
  win: GenieRect,
  dock: GenieRect,
  dpr: number,
  alpha: number,
  _borderRadius = 0,
  buffers?: GenieOffscreenBuffers,
  restShadow?: GenieShadowParams
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (alpha <= 0.002) return;

  const ownsBuffers = !buffers;
  const activeBuffers = buffers ?? createGenieOffscreenBuffers();
  if (!activeBuffers) return;

  try {
    const p = clamp(progress, 0, 1);
    const shadowParams = computeGenieShadowParams(p, restShadow);
    const rawFunnel = p > 0.002 ? sampleFunnelGeometry(p, win, dock) : null;
    const funnel =
      rawFunnel && !(p <= 0.025 && isFunnelEffectivelyFlat(rawFunnel, win, dpr))
        ? rawFunnel
        : null;
    const layerBounds = computeGenieLayerBounds(
      p,
      win,
      dock,
      dpr,
      funnel
        ? {
            minX: funnel.minX,
            maxX: funnel.maxX,
            topY: funnel.topY,
            bottomY: funnel.bottomY,
          }
        : undefined,
      restShadow
    );

    ensureOffscreenCanvasSize(
      activeBuffers.layerCanvas,
      layerBounds.layerW,
      layerBounds.layerH
    );

    const { layerCtx, shadowCtx } = activeBuffers;
    layerCtx.save();
    layerCtx.setTransform(1, 0, 0, 1, 0, 0);
    layerCtx.globalCompositeOperation = 'source-over';
    layerCtx.globalAlpha = 1;
    layerCtx.shadowColor = 'transparent';
    layerCtx.shadowBlur = 0;
    layerCtx.shadowOffsetX = 0;
    layerCtx.shadowOffsetY = 0;
    layerCtx.clearRect(0, 0, layerBounds.layerW, layerBounds.layerH);

    if (!funnel) {
      layerCtx.setTransform(
        dpr,
        0,
        0,
        dpr,
        -layerBounds.originX,
        -layerBounds.originY
      );
      layerCtx.imageSmoothingEnabled = true;
      layerCtx.imageSmoothingQuality = 'high';
      layerCtx.drawImage(
        source,
        0,
        0,
        source.width,
        source.height,
        win.left,
        win.top,
        win.width,
        win.height
      );
    } else {
      const { bounds, leftXs, rightXs, ys } = funnel;
      const funnelPath = new Path2D();
      for (let i = 0; i < ys.length; i += 1) {
        if (i === 0) funnelPath.moveTo(leftXs[i], ys[i]);
        else funnelPath.lineTo(leftXs[i], ys[i]);
      }
      for (let i = ys.length - 1; i >= 0; i -= 1) {
        funnelPath.lineTo(rightXs[i], ys[i]);
      }
      funnelPath.closePath();

      layerCtx.setTransform(
        dpr,
        0,
        0,
        dpr,
        -layerBounds.originX,
        -layerBounds.originY
      );
      layerCtx.imageSmoothingEnabled = true;
      layerCtx.imageSmoothingQuality = 'high';
      layerCtx.clip(funnelPath);

      const spanH = Math.max(1, bounds.bottomY - bounds.topY);
      const strips = Math.max(72, Math.min(180, Math.ceil(spanH * 0.3)));
      const srcH = source.height;
      const srcW = source.width;

      for (let i = 0; i < strips; i += 1) {
        const v0 = i / strips;
        const v1 = (i + 1) / strips;
        const y0 = lerp(bounds.topY, bounds.bottomY, v0);
        const y1 = lerp(bounds.topY, bounds.bottomY, v1);
        const yPx0 = Math.round(y0 * dpr) - layerBounds.originY;
        const yPx1 = Math.round(y1 * dpr) - layerBounds.originY;
        const clipHpx = yPx1 - yPx0;
        if (clipHpx <= 0) continue;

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

        // 按严格互补的整数物理像素行裁剪条带，避免半透明毛玻璃快照在重叠区叠出横纹
        layerCtx.save();
        layerCtx.setTransform(1, 0, 0, 1, 0, 0);
        layerCtx.beginPath();
        layerCtx.rect(0, yPx0, layerBounds.layerW, clipHpx);
        layerCtx.clip();

        layerCtx.setTransform(
          dpr,
          0,
          dpr * shearX,
          dpr,
          dpr * startX - layerBounds.originX,
          dpr * y0 - layerBounds.originY
        );

        const srcPad = 0.5;
        const sy0 = Math.max(0, v0 * srcH - srcPad);
        const sy1 = Math.min(srcH, v1 * srcH + srcPad);
        const dyPad = srcPad / Math.max(1, srcH) * (bounds.bottomY - bounds.topY);
        layerCtx.drawImage(
          source,
          0,
          sy0,
          srcW,
          Math.max(1, sy1 - sy0),
          0,
          -dyPad,
          stripW,
          rawH + dyPad * 2
        );
        layerCtx.restore();
      }
    }
    layerCtx.restore();

    const shouldDrawShadow = shadowParams.rawAlpha > 0.004;
    const useOffscreenComposite = shouldDrawShadow && alpha < 0.999;

    // 避免使用 destination-out 挖空本体（抗锯齿半透明边缘会残留本体色并二次削弱阴影）：
    // 不透明帧直接在主画布带阴影绘制本体；淡出帧先在离屏画布以 alpha=1 合成为阴影+本体，再整体以 alpha 贴回。
    if (useOffscreenComposite) {
      ensureOffscreenCanvasSize(
        activeBuffers.shadowCanvas,
        layerBounds.shadowW,
        layerBounds.shadowH
      );
      shadowCtx.save();
      shadowCtx.setTransform(1, 0, 0, 1, 0, 0);
      shadowCtx.globalCompositeOperation = 'source-over';
      shadowCtx.globalAlpha = 1;
      shadowCtx.shadowColor = 'transparent';
      shadowCtx.shadowBlur = 0;
      shadowCtx.shadowOffsetX = 0;
      shadowCtx.shadowOffsetY = 0;
      shadowCtx.clearRect(0, 0, layerBounds.shadowW, layerBounds.shadowH);

      shadowCtx.shadowColor = `rgba(0, 0, 0, ${shadowParams.rawAlpha.toFixed(4)})`;
      shadowCtx.shadowBlur = shadowParams.blurCss * dpr;
      shadowCtx.shadowOffsetX = (shadowParams.offsetXCss ?? 0) * dpr;
      shadowCtx.shadowOffsetY = shadowParams.offsetYCss * dpr;
      shadowCtx.drawImage(
        activeBuffers.layerCanvas,
        0,
        0,
        layerBounds.layerW,
        layerBounds.layerH,
        layerBounds.padLeftPx,
        layerBounds.padTopPx,
        layerBounds.layerW,
        layerBounds.layerH
      );

      shadowCtx.shadowColor = 'transparent';
      shadowCtx.shadowBlur = 0;
      shadowCtx.shadowOffsetX = 0;
      shadowCtx.shadowOffsetY = 0;
      shadowCtx.restore();
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha;
    if (useOffscreenComposite) {
      ctx.drawImage(
        activeBuffers.shadowCanvas,
        0,
        0,
        layerBounds.shadowW,
        layerBounds.shadowH,
        layerBounds.originX - layerBounds.padLeftPx,
        layerBounds.originY - layerBounds.padTopPx,
        layerBounds.shadowW,
        layerBounds.shadowH
      );
    } else {
      if (shouldDrawShadow) {
        ctx.shadowColor = `rgba(0, 0, 0, ${shadowParams.rawAlpha.toFixed(4)})`;
        ctx.shadowBlur = shadowParams.blurCss * dpr;
        ctx.shadowOffsetX = (shadowParams.offsetXCss ?? 0) * dpr;
        ctx.shadowOffsetY = shadowParams.offsetYCss * dpr;
      }
      ctx.drawImage(
        activeBuffers.layerCanvas,
        0,
        0,
        layerBounds.layerW,
        layerBounds.layerH,
        layerBounds.originX,
        layerBounds.originY,
        layerBounds.layerW,
        layerBounds.layerH
      );
      if (shouldDrawShadow) {
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      }
    }
    ctx.restore();
  } finally {
    if (ownsBuffers) {
      releaseGenieOffscreenBuffers(activeBuffers);
    }
  }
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
  'align-content',
  'justify-content',
  'justify-items',
  'justify-self',
  'place-items',
  'place-content',
  'place-self',
  'gap',
  'row-gap',
  'column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'grid-auto-flow',
  'grid-auto-columns',
  'grid-auto-rows',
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
  'font-variant-numeric',
  'font-feature-settings',
  'font-variation-settings',
  'font-kerning',
  'font-optical-sizing',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-align',
  'text-overflow',
  'text-decoration-line',
  'text-decoration-color',
  'text-decoration-thickness',
  'text-underline-offset',
  'text-rendering',
  '-webkit-font-smoothing',
  'vertical-align',
  'direction',
  'writing-mode',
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
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'outline',
  'outline-offset',
  'box-shadow',
  'object-fit',
  'object-position',
  'aspect-ratio',
  'list-style-type',
  'list-style-position',
  'transform',
  'transform-origin',
  'translate',
  'rotate',
  'scale',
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
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'z-index',
  'box-sizing',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'flex-shrink',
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
  'font-family',
  'font-size',
  'font-weight',
  'letter-spacing',
  'text-anchor',
  'dominant-baseline',
  'transform',
  'transform-origin',
  'translate',
  'rotate',
  'scale',
  'overflow',
];

const NON_LOCK_INLINE_SKIP_PROPS = new Set([
  'width',
  'height',
  'min-width',
  'min-height',
]);

const SKIP_NOWRAP_TAGS = new Set([
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'PRE',
  'CODE',
]);

function shouldProtectSingleLineText(el: HTMLElement, cs: CSSStyleDeclaration): boolean {
  if (SKIP_NOWRAP_TAGS.has(el.tagName)) return false;
  if (cs.whiteSpace !== 'normal') return false;
  const nodes = el.childNodes;
  if (nodes.length === 0) return false;
  let hasText = false;
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (node.nodeType === 3) {
      if (node.textContent && node.textContent.trim().length > 0) {
        hasText = true;
      }
    } else if (node.nodeType === 1) {
      return false;
    }
  }
  if (!hasText) return false;
  try {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = range.getClientRects();
    let lineCount = 0;
    let firstMidY = 0;
    for (let i = 0; i < rects.length; i += 1) {
      const r = rects[i];
      if (r.width <= 0.5 || r.height <= 0.5) continue;
      const midY = r.top + r.height * 0.5;
      if (lineCount === 0) {
        firstMidY = midY;
        lineCount = 1;
      } else if (Math.abs(midY - firstMidY) > Math.max(4, r.height * 0.45)) {
        return false;
      }
    }
    return lineCount === 1;
  } catch {
    return false;
  }
}

const MARGIN_STYLE_PROPS = new Set([
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
]);

const PSEUDO_STYLE_PROPS = [
  'content',
  'display',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'width',
  'height',
  'min-width',
  'min-height',
  'box-sizing',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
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
  'white-space',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-radius',
  'box-shadow',
  'transform',
  'transform-origin',
  'z-index',
  'pointer-events',
  'flex-shrink',
  'vertical-align',
  'filter',
];

const PLACEHOLDER_STYLE_PROPS = [
  'color',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'vertical-align',
  'text-indent',
];

const SCROLL_WRAPPER_LAYOUT_PROPS = [
  'display',
  'flex-direction',
  'flex-wrap',
  'align-items',
  'align-content',
  'justify-content',
  'justify-items',
  'place-items',
  'place-content',
  'gap',
  'row-gap',
  'column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'grid-auto-flow',
  'grid-auto-columns',
  'grid-auto-rows',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'box-sizing',
  'text-align',
];

export const SNAPSHOT_DEFAULT_SCROLLBAR_CSS =
  '::-webkit-scrollbar{width:6px;height:6px;}' +
  '::-webkit-scrollbar-track{background:transparent;}' +
  '::-webkit-scrollbar-thumb{background:rgba(0,0,0,0.18);border-radius:999px;}' +
  '[data-genie-nosb="1"]::-webkit-scrollbar{display:none;width:0;height:0;}';

interface SnapshotStyleCollector {
  extraCss: string[];
  placeholderSeq: number;
  pseudoSeq: number;
}

function readAutoMarginProp(
  el: HTMLElement,
  key: string,
  styleMap: StylePropertyMapReadOnly | null
): boolean {
  if (!styleMap || !MARGIN_STYLE_PROPS.has(key)) return false;
  try {
    return styleMap.get(key)?.toString() === 'auto';
  } catch {
    return false;
  }
}

function collectPlaceholderStyle(
  from: HTMLInputElement | HTMLTextAreaElement,
  to: HTMLInputElement | HTMLTextAreaElement,
  collector: SnapshotStyleCollector
): void {
  if (from.value || !from.placeholder) return;
  try {
    const pcs = getComputedStyle(from, '::placeholder');
    const parts: string[] = [];
    for (let i = 0; i < PLACEHOLDER_STYLE_PROPS.length; i += 1) {
      const key = PLACEHOLDER_STYLE_PROPS[i];
      const val = pcs.getPropertyValue(key);
      if (!val || (val.includes('url(') && !val.includes('data:'))) continue;
      parts.push(`${key}:${val};`);
    }
    if (parts.length === 0) return;
    collector.placeholderSeq += 1;
    const id = String(collector.placeholderSeq);
    to.setAttribute('data-genie-ph', id);
    collector.extraCss.push(`[data-genie-ph="${id}"]::placeholder{${parts.join('')}}`);
  } catch {
    // 忽略不支持伪元素样式读取的环境
  }
}

function collectPseudoElementStyles(
  from: Element,
  to: Element,
  collector: SnapshotStyleCollector
): void {
  let pseudoId: string | null = null;
  for (const pseudo of ['::before', '::after'] as const) {
    try {
      const pcs = getComputedStyle(from, pseudo);
      const content = pcs.getPropertyValue('content');
      if (
        !content ||
        content === 'none' ||
        content === 'normal' ||
        pcs.display === 'none' ||
        pcs.visibility === 'hidden'
      ) {
        continue;
      }
      const isEmptyContent = content === '""' || content === "''";
      const hasVisualBox =
        pcs.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
        pcs.backgroundColor !== 'transparent' ||
        (pcs.backgroundImage && pcs.backgroundImage !== 'none') ||
        (pcs.boxShadow && pcs.boxShadow !== 'none') ||
        parseFloat(pcs.borderTopWidth) > 0 ||
        parseFloat(pcs.borderRightWidth) > 0 ||
        parseFloat(pcs.borderBottomWidth) > 0 ||
        parseFloat(pcs.borderLeftWidth) > 0;
      if (isEmptyContent && !hasVisualBox) {
        continue;
      }
      const parts: string[] = [];
      for (let i = 0; i < PSEUDO_STYLE_PROPS.length; i += 1) {
        const key = PSEUDO_STYLE_PROPS[i];
        const val = pcs.getPropertyValue(key);
        if (!val) continue;
        if (
          val === 'none' &&
          (key === 'transform' ||
            key === 'filter' ||
            key === 'box-shadow' ||
            key === 'background-image')
        ) {
          continue;
        }
        if (
          (key === 'background' || key === 'background-image' || key === 'filter') &&
          val.includes('url(') &&
          !val.includes('data:')
        ) {
          continue;
        }
        parts.push(`${key}:${val};`);
      }
      if (parts.length === 0) continue;
      if (!pseudoId) {
        collector.pseudoSeq += 1;
        pseudoId = String(collector.pseudoSeq);
        to.setAttribute('data-genie-ps', pseudoId);
      }
      collector.extraCss.push(`[data-genie-ps="${pseudoId}"]${pseudo}{${parts.join('')}}`);
    } catch {
      // 忽略不支持伪元素读取的环境
    }
  }
}

function copyComputedStyles(
  from: Element,
  to: Element,
  collector?: SnapshotStyleCollector
): void {
  let skipChildren = false;
  if (from instanceof HTMLElement && to instanceof HTMLElement) {
    const cs = getComputedStyle(from);
    skipChildren = cs.display === 'none';
    const isPlainInline =
      cs.display === 'inline' &&
      !(from instanceof HTMLImageElement) &&
      !(from instanceof HTMLCanvasElement) &&
      !(from instanceof HTMLInputElement) &&
      !(from instanceof HTMLTextAreaElement) &&
      !(from instanceof HTMLSelectElement);
    // CSS Grid/Flex 子项的 margin: auto 在 Chromium getComputedStyle 中可能被解析为 0px，
    // 通过 CSS Typed OM 的 computedStyleMap 还原 auto 关键字避免居中子元素在快照中错位。
    let styleMap: StylePropertyMapReadOnly | null = null;
    if (typeof from.computedStyleMap === 'function') {
      try {
        styleMap = from.computedStyleMap();
      } catch {
        styleMap = null;
      }
    }
    const parts: string[] = [];
    for (let i = 0; i < HTML_STYLE_PROPS.length; i += 1) {
      const key = HTML_STYLE_PROPS[i];
      if (isPlainInline && NON_LOCK_INLINE_SKIP_PROPS.has(key)) {
        continue;
      }
      if (readAutoMarginProp(from, key, styleMap)) {
        parts.push(`${key}:auto;`);
        continue;
      }
      const val = cs.getPropertyValue(key);
      if (!val) continue;
      if (
        val === 'none' &&
        (key === 'transform' ||
          key === 'translate' ||
          key === 'rotate' ||
          key === 'scale' ||
          key === 'filter' ||
          key === 'clip-path' ||
          key === 'mask-image' ||
          key === '-webkit-mask-image' ||
          key === 'box-shadow' ||
          key === 'background-image' ||
          key === 'outline' ||
          key === 'text-decoration-line')
      ) {
        continue;
      }
      if (key === 'mix-blend-mode' && val === 'normal') {
        continue;
      }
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
    if (!skipChildren && shouldProtectSingleLineText(from, cs)) {
      to.style.whiteSpace = 'nowrap';
    }
    if (cs.getPropertyValue('scrollbar-width') === 'none') {
      to.setAttribute('data-genie-nosb', '1');
    }

    if (from instanceof HTMLInputElement && to instanceof HTMLInputElement) {
      to.setAttribute('value', from.value);
      if (from.checked) to.setAttribute('checked', 'checked');
      if (collector) collectPlaceholderStyle(from, to, collector);
    } else if (
      from instanceof HTMLTextAreaElement &&
      to instanceof HTMLTextAreaElement
    ) {
      to.textContent = from.value;
      if (collector) collectPlaceholderStyle(from, to, collector);
    }
    if (collector && !skipChildren) {
      collectPseudoElementStyles(from, to, collector);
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
      if (
        val === 'none' &&
        (key === 'transform' ||
          key === 'translate' ||
          key === 'rotate' ||
          key === 'scale')
      ) {
        continue;
      }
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
    copyComputedStyles(fromKids[i], toKids[i], collector);
  }
}

/**
 * 克隆 DOM 不会保留子容器的 scrollTop/scrollLeft，后序遍历将已滚动容器的内容
 * 包裹进平移层并隐藏原生滚动条，避免恢复动画结束时内容从顶部闪回原滚动位置。
 */
function preserveCloneScrollOffsets(sourceNode: Element, cloneNode: Element): void {
  const fromKids = sourceNode.children;
  const toKids = cloneNode.children;
  const count = Math.min(fromKids.length, toKids.length);
  for (let i = 0; i < count; i += 1) {
    preserveCloneScrollOffsets(fromKids[i], toKids[i]);
  }
  if (
    !(sourceNode instanceof HTMLElement) ||
    !(cloneNode instanceof HTMLElement) ||
    sourceNode instanceof HTMLInputElement ||
    sourceNode instanceof HTMLTextAreaElement ||
    sourceNode instanceof HTMLSelectElement
  ) {
    return;
  }
  const scrollTop = sourceNode.scrollTop;
  const scrollLeft = sourceNode.scrollLeft;
  if (scrollTop <= 0.5 && scrollLeft <= 0.5) return;
  if (!cloneNode.firstChild) return;

  const wrapper = document.createElement('div');
  const wrapperParts: string[] = [];
  for (let i = 0; i < SCROLL_WRAPPER_LAYOUT_PROPS.length; i += 1) {
    const prop = SCROLL_WRAPPER_LAYOUT_PROPS[i];
    const val = cloneNode.style.getPropertyValue(prop);
    if (val) wrapperParts.push(`${prop}:${val};`);
  }
  const wrapperWidth = sourceNode.clientWidth;
  const wrapperHeight = sourceNode.clientHeight;
  wrapperParts.push(
    wrapperWidth > 0 ? `width:${wrapperWidth}px;` : 'width:100%;',
    wrapperHeight > 0 ? `min-height:${wrapperHeight}px;` : 'min-height:100%;',
    `transform:translate3d(${-scrollLeft}px,${-scrollTop}px,0);`
  );
  wrapper.style.cssText = wrapperParts.join('');
  while (cloneNode.firstChild) {
    wrapper.appendChild(cloneNode.firstChild);
  }
  cloneNode.appendChild(wrapper);
  cloneNode.style.display = 'block';
  cloneNode.style.padding = '0px';
  cloneNode.style.overflow = 'hidden';
  cloneNode.style.overflowX = 'hidden';
  cloneNode.style.overflowY = 'hidden';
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

export function resolveFallbackSnapshotRadius(
  width: number,
  height: number,
  dpr: number,
  cssBorderRadius?: number
): { radiusPx: number; cssBorderRadius: number } {
  const safeDpr = Math.max(0.001, dpr);
  const maxR = Math.min(width, height) * 0.5;
  const hasExplicitRadius =
    typeof cssBorderRadius === 'number' &&
    Number.isFinite(cssBorderRadius) &&
    cssBorderRadius >= 0;
  const rawPx = hasExplicitRadius
    ? cssBorderRadius * safeDpr
    : Math.min(24, width * 0.04, height * 0.04);
  const radiusPx = clamp(rawPx, 0, maxR);
  return {
    radiusPx,
    cssBorderRadius: radiusPx / safeDpr,
  };
}

/**
 * foreignObject 宽高处于 transform="scale(dpr)" 的局部坐标系内，
 * 必须使用逻辑像素尺寸，避免超宽屏 dpr < 1 时百分比尺寸被二次缩小导致右侧与底部裁切。
 */
export function buildSnapshotSvgMarkup(
  serialized: string,
  width: number,
  height: number,
  logicalWidth: number,
  logicalHeight: number,
  dpr: number,
  extraCss?: string
): string {
  const safeStyle = extraCss
    ? `<defs><style><![CDATA[${extraCss.replace(/\]\]>/g, '')}]]></style></defs>`
    : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
    safeStyle +
    `<foreignObject width="${logicalWidth}" height="${logicalHeight}" transform="scale(${dpr})">${serialized}</foreignObject>` +
    `</svg>`
  );
}

function parseCssColorAlpha(colorStr: string): number | null {
  const trimmed = colorStr.trim();
  const rgbMatch = trimmed.match(
    /^rgba?\(\s*\d+(?:\.\d+)?\s*[,\s]\s*\d+(?:\.\d+)?\s*[,\s]\s*\d+(?:\.\d+)?(?:\s*[,/]\s*(\d+(?:\.\d+)?))?\s*\)$/i
  );
  if (rgbMatch) {
    const a = rgbMatch[1] !== undefined ? Number(rgbMatch[1]) : 1;
    return Number.isFinite(a) ? clamp(a, 0, 1) : null;
  }
  const slashMatch = trimmed.match(/\/\s*(\d+(?:\.\d+)?)\s*\)$/);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    return Number.isFinite(a) ? clamp(a, 0, 1) : null;
  }
  if (/^(oklab|oklch|lab|lch|color)\(/i.test(trimmed)) {
    return 1;
  }
  return null;
}

function splitTopLevelCommas(raw: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '(') depth += 1;
    else if (ch === ')' && depth > 0) depth -= 1;
    else if (ch === ',' && depth === 0) {
      parts.push(raw.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = raw.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function parseSingleShadowEntry(entry: string): GenieShadowParams | null {
  if (!entry || entry === 'none') return null;
  if (/\binset\b/i.test(entry)) return null;
  const colorMatch = entry.match(/(?:rgba?|oklab|oklch|lab|lch|color)\([^)]*\)/i);
  const rawAlpha = colorMatch ? parseCssColorAlpha(colorMatch[0]) : null;
  if (rawAlpha === null || rawAlpha <= 0.004) return null;
  const withoutColor = colorMatch ? entry.replace(colorMatch[0], ' ') : entry;
  const lengthMatches = withoutColor.match(/-?\d+(?:\.\d+)?px|-?\b0\b/g);
  if (!lengthMatches || lengthMatches.length < 2) return null;
  const offsetXCss = parseFloat(lengthMatches[0]);
  const offsetYCss = parseFloat(lengthMatches[1]);
  const blurCss = lengthMatches.length >= 3 ? parseFloat(lengthMatches[2]) : 0;
  if (
    !Number.isFinite(offsetXCss) ||
    !Number.isFinite(offsetYCss) ||
    !Number.isFinite(blurCss)
  ) {
    return null;
  }
  const parsed: GenieShadowParams = {
    blurCss: Math.max(0, blurCss),
    offsetYCss,
    rawAlpha,
  };
  if (Math.abs(offsetXCss) > 0.001) {
    parsed.offsetXCss = offsetXCss;
  }
  return parsed;
}

export function parseCssShadowValue(raw: string): GenieShadowParams | null {
  if (!raw || raw === 'none') return null;
  const dropMatch = raw.match(/drop-shadow\(([^()]*(?:\([^()]*\)[^()]*)*)\)/i);
  const isDropShadow = Boolean(dropMatch);
  const target = dropMatch ? dropMatch[1] : raw;
  const entries = splitTopLevelCommas(target);
  let best: GenieShadowParams | null = null;
  for (let i = 0; i < entries.length; i += 1) {
    const parsed = parseSingleShadowEntry(entries[i]);
    if (!parsed) continue;
    // W3C 规范中 filter: drop-shadow 的 blur 参数为 σ，而 Canvas 2D shadowBlur 与 box-shadow 约为 2σ
    if (isDropShadow) {
      parsed.blurCss *= 2;
    }
    if (!best || parsed.blurCss > best.blurCss) {
      best = parsed;
    }
  }
  return best;
}

function parseWindowRestShadow(el: HTMLElement): GenieShadowParams | undefined {
  const candidates: string[] = [];
  const elCs = getComputedStyle(el);
  if (elCs.filter && elCs.filter !== 'none') {
    candidates.push(elCs.filter);
  }
  if (elCs.boxShadow && elCs.boxShadow !== 'none') {
    candidates.push(elCs.boxShadow);
  }
  const firstSurface = el.firstElementChild;
  if (firstSurface instanceof HTMLElement) {
    const fsCs = getComputedStyle(firstSurface);
    if (fsCs.filter && fsCs.filter !== 'none') {
      candidates.push(fsCs.filter);
    }
    if (fsCs.boxShadow && fsCs.boxShadow !== 'none') {
      candidates.push(fsCs.boxShadow);
    }
    for (let i = 0; i < firstSurface.children.length; i += 1) {
      const layer = firstSurface.children[i];
      if (
        layer instanceof HTMLElement &&
        layer.getAttribute('aria-hidden') === 'true' &&
        !layer.classList.contains('mac-modal-glass')
      ) {
        const lCs = getComputedStyle(layer);
        if (lCs.boxShadow && lCs.boxShadow !== 'none') {
          candidates.push(lCs.boxShadow);
        }
      }
    }
  }
  for (let i = 0; i < candidates.length; i += 1) {
    const parsed = parseCssShadowValue(candidates[i]);
    if (parsed && parsed.blurCss > 0) {
      return parsed;
    }
  }
  return undefined;
}

const inlineFontDataUrlCache = new Map<string, Promise<string | null>>();

function normalizeFontFamilyName(raw: string): string {
  return raw.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function inferFontMime(url: string, formatHint: string): string {
  const lower = `${formatHint} ${url}`.toLowerCase();
  if (lower.includes('woff2')) return 'font/woff2';
  if (lower.includes('woff')) return 'font/woff';
  if (lower.includes('opentype') || lower.includes('.otf')) return 'font/otf';
  if (lower.includes('truetype') || lower.includes('.ttf')) return 'font/ttf';
  return 'application/octet-stream';
}

function fetchFontAsDataUrl(absUrl: string, formatHint: string): Promise<string | null> {
  const cached = inlineFontDataUrlCache.get(absUrl);
  if (cached) return cached;
  const task = (async () => {
    try {
      const parsed = new URL(absUrl);
      if (parsed.origin !== window.location.origin) return null;
      const resp = await fetch(absUrl);
      if (!resp.ok) return null;
      const buf = await resp.arrayBuffer();
      const mime = inferFontMime(absUrl, formatHint);
      return `data:${mime};base64,${arrayBufferToBase64(buf)}`;
    } catch {
      return null;
    }
  })();
  inlineFontDataUrlCache.set(absUrl, task);
  return task;
}

function collectFontFaceRulesFromList(
  rules: CSSRuleList,
  baseHref: string,
  out: Array<{ rule: CSSFontFaceRule; baseHref: string }>
): void {
  for (let i = 0; i < rules.length; i += 1) {
    const rule = rules[i];
    if (rule instanceof CSSFontFaceRule) {
      out.push({ rule, baseHref });
    } else if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules) {
      collectFontFaceRulesFromList((rule as CSSGroupingRule).cssRules, baseHref, out);
    }
  }
}

function matchesFontWeight(ruleWeight: string, usedWeights: Set<string>): boolean {
  const norm = ruleWeight.trim() || '400';
  if (usedWeights.has(norm)) return true;
  if (norm === 'normal' && usedWeights.has('400')) return true;
  if (norm === 'bold' && usedWeights.has('700')) return true;
  return false;
}

/**
 * 独立 Blob SVG `<foreignObject>` 无法加载外部或同源 `/fonts/*` 资源，
 * 会导致本地 `@font-face`（如 San Francisco Display/Text）回退为宽体系统字并引发折行跳变。
 * 仅内联目标窗口实际使用且浏览器已完成加载的同源字体，按绝对 URL 模块级缓存避免重复读取。
 */
async function collectInlineFontFaceCss(sourceRoot: HTMLElement): Promise<string> {
  if (typeof document === 'undefined' || !document.fonts || !document.styleSheets) {
    return '';
  }
  const loadedKeys = new Set<string>();
  document.fonts.forEach((face) => {
    if (face.status === 'loaded') {
      loadedKeys.add(
        `${normalizeFontFamilyName(face.family)}|${face.weight}|${face.style || 'normal'}`
      );
    }
  });
  if (loadedKeys.size === 0) return '';

  const usedFamilies = new Set<string>();
  const usedWeights = new Set<string>();
  const visit = (node: Element) => {
    if (!(node instanceof HTMLElement) && !(node instanceof SVGElement)) return;
    const cs = getComputedStyle(node);
    if (cs.display === 'none') return;
    const famParts = cs.fontFamily.split(',');
    for (let i = 0; i < famParts.length; i += 1) {
      const name = normalizeFontFamilyName(famParts[i]);
      if (name) usedFamilies.add(name);
    }
    if (cs.fontWeight) usedWeights.add(cs.fontWeight.trim());
    for (let i = 0; i < node.children.length; i += 1) {
      visit(node.children[i]);
    }
  };
  visit(sourceRoot);
  if (usedFamilies.size === 0) return '';

  const faceRules: Array<{ rule: CSSFontFaceRule; baseHref: string }> = [];
  for (let i = 0; i < document.styleSheets.length; i += 1) {
    const sheet = document.styleSheets[i];
    try {
      const baseHref = sheet.href || document.baseURI;
      if (sheet.cssRules) {
        collectFontFaceRulesFromList(sheet.cssRules, baseHref, faceRules);
      }
    } catch {
      // 忽略跨域样式表访问异常
    }
  }

  const pendingCss: Array<Promise<string | null>> = [];
  for (let i = 0; i < faceRules.length; i += 1) {
    const { rule, baseHref } = faceRules[i];
    const familyRaw = rule.style.getPropertyValue('font-family');
    const familyNorm = normalizeFontFamilyName(familyRaw);
    if (!familyNorm || !usedFamilies.has(familyNorm)) continue;
    const weight = rule.style.getPropertyValue('font-weight').trim() || '400';
    const style = rule.style.getPropertyValue('font-style').trim() || 'normal';
    if (!matchesFontWeight(weight, usedWeights)) continue;
    if (!loadedKeys.has(`${familyNorm}|${weight}|${style}`)) continue;

    const srcVal = rule.style.getPropertyValue('src');
    const urlMatch = srcVal.match(
      /url\(\s*['"]?([^'")]+)['"]?\s*\)(?:\s*format\(\s*['"]?([^'")]+)['"]?\s*\))?/i
    );
    if (!urlMatch) continue;
    const rawUrl = urlMatch[1];
    if (rawUrl.startsWith('data:')) {
      pendingCss.push(Promise.resolve(rule.cssText));
      continue;
    }
    const formatHint = urlMatch[2] ?? '';
    let absUrl: string;
    try {
      absUrl = new URL(rawUrl, baseHref).href;
    } catch {
      continue;
    }
    const unicodeRange = rule.style.getPropertyValue('unicode-range').trim();
    pendingCss.push(
      fetchFontAsDataUrl(absUrl, formatHint).then((dataUrl) => {
        if (!dataUrl) return null;
        const fmt = formatHint ? ` format("${formatHint}")` : '';
        const rangeCss = unicodeRange ? `unicode-range:${unicodeRange};` : '';
        return (
          `@font-face{font-family:${familyRaw};font-style:${style};font-weight:${weight};` +
          `${rangeCss}src:url("${dataUrl}")${fmt};}`
        );
      })
    );
  }

  if (pendingCss.length === 0) return '';
  const resolved = await Promise.all(pendingCss);
  return resolved.filter((item): item is string => Boolean(item)).join('');
}

function createFallbackSnapshotCanvas(
  width: number,
  height: number,
  isDark: boolean,
  borderRadiusPx: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const r = clamp(borderRadiusPx, 0, Math.min(canvas.width, canvas.height) * 0.5);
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

function resolveWindowSurfaceBorderRadius(
  el: HTMLElement,
  width: number,
  height: number
): number {
  const maxR = Math.min(width, height) * 0.5;
  const readRadius = (node: HTMLElement): number => {
    const raw = parseFloat(getComputedStyle(node).borderTopLeftRadius);
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  };
  const selfR = readRadius(el);
  if (selfR > 0) {
    return clamp(selfR, 0, maxR);
  }
  const firstChild = el.firstElementChild;
  if (firstChild instanceof HTMLElement) {
    const childR = readRadius(firstChild);
    if (childR > 0) {
      return clamp(childR, 0, maxR);
    }
  }
  return 0;
}

export async function captureWindowSnapshot(
  el: HTMLElement
): Promise<GenieWindowSnapshot> {
  const rect = el.getBoundingClientRect();
  const logicalWidth = el.offsetWidth >= 1 ? el.offsetWidth : rect.width;
  const logicalHeight = el.offsetHeight >= 1 ? el.offsetHeight : rect.height;
  const baseDpr = Math.min(window.devicePixelRatio || 1, 2);
  // 覆盖 1440p Retina 下桌面主窗口的 1:1 物理像素快照，避免降采样拉伸导致交接瞬间文字从模糊跳回锐利
  const maxSnapshotEdge = 3200;
  const maxLogicalEdge = Math.max(1, logicalWidth, logicalHeight);
  const dpr = Math.min(baseDpr, maxSnapshotEdge / maxLogicalEdge);
  const width = Math.max(1, Math.round(logicalWidth * dpr));
  const height = Math.max(1, Math.round(logicalHeight * dpr));
  const borderRadius = resolveWindowSurfaceBorderRadius(el, logicalWidth, logicalHeight);
  const restShadow = parseWindowRestShadow(el);
  const isDark =
    el.getAttribute('data-theme') === 'dark' ||
    Boolean(el.querySelector('[data-theme="dark"]'));

  const firstLiveSurface = el.firstElementChild;
  const hasSquircleClipPath = Boolean(
    firstLiveSurface instanceof HTMLElement &&
      getComputedStyle(firstLiveSurface).clipPath?.trim().startsWith('path(')
  );

  try {
    const clone = el.cloneNode(true) as HTMLElement;
    const styleCollector: SnapshotStyleCollector = {
      extraCss: [],
      placeholderSeq: 0,
      pseudoSeq: 0,
    };
    const fontFaceCssPromise = collectInlineFontFaceCss(el);
    withElementVisibleForSnapshot(
      el.style,
      getComputedStyle(el).visibility,
      () => copyComputedStyles(el, clone, styleCollector)
    );
    preserveCloneScrollOffsets(el, clone);
    inlineCloneMediaElements(el, clone);

    clone.style.margin = '0';
    clone.style.width = `${logicalWidth}px`;
    clone.style.height = `${logicalHeight}px`;
    clone.style.transform = 'none';
    clone.style.translate = 'none';
    clone.style.rotate = 'none';
    clone.style.scale = 'none';
    clone.style.filter = 'none';
    clone.style.boxShadow = 'none';
    clone.style.setProperty('visibility', 'visible', 'important');
    clone.style.setProperty('opacity', '1', 'important');
    if (!clone.namespaceURI) {
      clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    }

    const firstSurface = clone.firstElementChild;
    if (firstSurface instanceof HTMLElement) {
      firstSurface.style.boxShadow = 'none';
      firstSurface.style.filter = 'none';
      for (let i = 0; i < firstSurface.children.length; i += 1) {
        const layer = firstSurface.children[i];
        if (
          layer instanceof HTMLElement &&
          layer.getAttribute('aria-hidden') === 'true' &&
          !layer.classList.contains('mac-modal-glass') &&
          layer.style.boxShadow &&
          !layer.style.boxShadow.includes('inset')
        ) {
          layer.style.boxShadow = 'none';
        }
      }
    }

    const fontFaceCss = await fontFaceCssPromise;
    const combinedSvgCss =
      fontFaceCss +
      SNAPSHOT_DEFAULT_SCROLLBAR_CSS +
      styleCollector.extraCss.join('');
    const serialized = new XMLSerializer().serializeToString(clone);
    const svg = buildSnapshotSvgMarkup(
      serialized,
      width,
      height,
      logicalWidth,
      logicalHeight,
      dpr,
      combinedSvgCss
    );

    const url = URL.createObjectURL(
      new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    );
    try {
      const img = new Image();
      img.decoding = 'sync';
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(
          () => reject(new Error('snapshot timeout')),
          1800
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
      if (borderRadius > 0 && !hasSquircleClipPath) {
        const snapR = clamp(borderRadius * dpr, 0, Math.min(width, height) * 0.5);
        ctx.save();
        ctx.globalCompositeOperation = 'destination-in';
        ctx.beginPath();
        ctx.roundRect(0, 0, width, height, snapR);
        ctx.fillStyle = '#000';
        ctx.fill();
        ctx.restore();
      }
      return {
        canvas,
        width: logicalWidth,
        height: logicalHeight,
        borderRadius,
        restShadow,
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    const fallbackRadius = resolveFallbackSnapshotRadius(
      width,
      height,
      dpr,
      borderRadius
    );
    return {
      canvas: createFallbackSnapshotCanvas(
        width,
        height,
        isDark,
        fallbackRadius.radiusPx
      ),
      width: logicalWidth,
      height: logicalHeight,
      borderRadius: fallbackRadius.cssBorderRadius,
      restShadow,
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
    const offscreenBuffers = createGenieOffscreenBuffers();
    if (!offscreenBuffers) {
      finalizeBackdrop();
      onFirstFrameRef.current?.(payload);
      onCompleteRef.current(payload);
      return;
    }

    const syncCanvasSize = (): number => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
        alpha,
        snapshot.borderRadius ?? 0,
        offscreenBuffers,
        snapshot.restShadow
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
        if (mode === 'minimize') {
          finalizeBackdrop();
        }
        onCompleteRef.current(payload);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      releaseGenieOffscreenBuffers(offscreenBuffers);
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
