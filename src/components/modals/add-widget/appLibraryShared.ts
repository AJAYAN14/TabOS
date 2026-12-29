import type { OriginRect } from '../../../utils/originRect';
import type { LibraryDisplayEntry } from './ManualAndPresetPane';

export type BrowserSourceTab = 'tabs' | 'history' | 'bookmarks';
export type SubModalKind = 'new' | 'browser' | 'rename-group' | null;
export type AppLibraryOriginSource = 'dock' | 'external';

export type ContextMenuTarget =
  | { kind: 'entry'; entry: LibraryDisplayEntry }
  | { kind: 'pod'; podId: string; title: string; isCustomGroup: boolean };

export const OVERLAY_ENTER_RESPONSE = 0.34;
export const OVERLAY_ENTER_DAMPING = 0.96;
export const OVERLAY_ENTER_VELOCITY = 1.35;
export const OVERLAY_EXIT_RESPONSE = 0.26;
export const OVERLAY_EXIT_DAMPING = 1.0;
export const APP_LIBRARY_ICON_RADIUS_RATIO = 0.256;

export interface OverlayShellPose {
  left: number;
  top: number;
  width: number;
  height: number;
  radius: number;
}

export interface OverlayMorphGeometry {
  hasOrigin: boolean;
  from: OverlayShellPose;
  to: OverlayShellPose;
  viewportWidth: number;
  viewportHeight: number;
}

function isValidOriginRect(origin: OriginRect | null | undefined): origin is OriginRect {
  return Boolean(
    origin &&
      Number.isFinite(origin.left) &&
      Number.isFinite(origin.top) &&
      Number.isFinite(origin.width) &&
      Number.isFinite(origin.height) &&
      origin.width > 0 &&
      origin.height > 0
  );
}

export function resolveOriginCornerRadiusPx(
  origin: OriginRect,
  explicitRadiusPx?: number
): number {
  const halfShortSide = Math.min(origin.width, origin.height) / 2;
  const candidate =
    typeof explicitRadiusPx === 'number' && Number.isFinite(explicitRadiusPx) && explicitRadiusPx >= 0
      ? explicitRadiusPx
      : typeof origin.radiusPx === 'number' && Number.isFinite(origin.radiusPx) && origin.radiusPx >= 0
      ? origin.radiusPx
      : Math.min(origin.width, origin.height) * APP_LIBRARY_ICON_RADIUS_RATIO;
  return Math.max(0, Math.min(halfShortSide, candidate));
}

export function computeOverlayEnterGeometry(
  origin: OriginRect | null | undefined,
  viewportWidth: number,
  viewportHeight: number,
  explicitOriginRadiusPx?: number
): OverlayMorphGeometry {
  const vw = Math.max(1, Number.isFinite(viewportWidth) ? viewportWidth : 1);
  const vh = Math.max(1, Number.isFinite(viewportHeight) ? viewportHeight : 1);
  const to: OverlayShellPose = {
    left: 0,
    top: 0,
    width: vw,
    height: vh,
    radius: 0,
  };

  if (!isValidOriginRect(origin)) {
    const fallbackW = Math.max(1, vw * 0.94);
    const fallbackH = Math.max(1, vh * 0.94);
    return {
      hasOrigin: false,
      from: {
        left: (vw - fallbackW) / 2,
        top: (vh - fallbackH) / 2 + 16,
        width: fallbackW,
        height: fallbackH,
        radius: Math.min(24, Math.min(fallbackW, fallbackH) / 2),
      },
      to,
      viewportWidth: vw,
      viewportHeight: vh,
    };
  }

  return {
    hasOrigin: true,
    from: {
      left: origin.left,
      top: origin.top,
      width: origin.width,
      height: origin.height,
      radius: resolveOriginCornerRadiusPx(origin, explicitOriginRadiusPx),
    },
    to,
    viewportWidth: vw,
    viewportHeight: vh,
  };
}

export function interpolateOverlayShellPose(
  from: OverlayShellPose,
  to: OverlayShellPose,
  progress: number
): OverlayShellPose {
  const p = Number.isFinite(progress) ? progress : 0;
  const cp = Math.max(0, Math.min(1, p));
  const width = Math.max(1, from.width + (to.width - from.width) * p);
  const height = Math.max(1, from.height + (to.height - from.height) * p);
  const left = from.left + (to.left - from.left) * p;
  const top = from.top + (to.top - from.top) * p;
  const rawRadius = from.radius + (to.radius - from.radius) * cp;
  const radius = Math.max(0, Math.min(Math.min(width, height) / 2, rawRadius));
  return { left, top, width, height, radius };
}

export const POD_EXPAND_RESPONSE = 0.31;
export const POD_EXPAND_DAMPING = 0.96;
export const POD_COLLAPSE_RESPONSE = 0.26;
export const POD_COLLAPSE_DAMPING = 1.0;
export const CATEGORY_PANEL_RADIUS_PX = 30;
export const POD_RADIUS_RATIO = 0.225;

export interface CategoryMorphGeometry {
  hasOrigin: boolean;
  targetCenterX: number;
  targetCenterY: number;
  tw: number;
  th: number;
  dx: number;
  dy: number;
  s0: number;
  localW0: number;
  localH0: number;
  insetX0: number;
  insetY0: number;
  r0: number;
  targetRadius: number;
}

export function computeCategoryMorphGeometry(
  origin: OriginRect | null | undefined,
  target: OriginRect | null | undefined,
  targetRadius: number
): CategoryMorphGeometry {
  const safeTargetRadius = Math.max(12, targetRadius);
  const tw = Math.max(1, target?.width ?? 640);
  const th = Math.max(1, target?.height ?? 320);
  const targetCenterX = (target?.left ?? 0) + tw / 2;
  const targetCenterY = (target?.top ?? 0) + th / 2;

  if (
    !origin ||
    !target ||
    origin.width <= 0 ||
    origin.height <= 0 ||
    target.width <= 0 ||
    target.height <= 0
  ) {
    return {
      hasOrigin: false,
      targetCenterX,
      targetCenterY,
      tw,
      th,
      dx: 0,
      dy: 16,
      s0: 0.9,
      localW0: tw,
      localH0: th,
      insetX0: 0,
      insetY0: 0,
      r0: safeTargetRadius,
      targetRadius: safeTargetRadius,
    };
  }

  const ow = origin.width;
  const oh = origin.height;
  const dx = origin.left + ow / 2 - targetCenterX;
  const dy = origin.top + oh / 2 - targetCenterY;

  // 等比覆盖源正方形，允许面板比卡片矮时 s0 > 1，避免起止帧尺寸被截断产生突变
  const s0 = Math.max(0.08, Math.max(ow / tw, oh / th));
  const localW0 = ow / s0;
  const localH0 = oh / s0;
  const insetX0 = Math.max(0, (tw - localW0) / 2);
  const insetY0 = Math.max(0, (th - localH0) / 2);
  const r0 = (Math.min(ow, oh) * POD_RADIUS_RATIO) / s0;

  return {
    hasOrigin: true,
    targetCenterX,
    targetCenterY,
    tw,
    th,
    dx,
    dy,
    s0,
    localW0,
    localH0,
    insetX0,
    insetY0,
    r0,
    targetRadius: safeTargetRadius,
  };
}

export function unscaleStageOriginRect(
  podRect: OriginRect | null | undefined,
  stageRect: OriginRect | null | undefined,
  stageScale: number
): OriginRect | null {
  if (!isValidOriginRect(podRect)) return null;
  if (
    !isValidOriginRect(stageRect) ||
    !Number.isFinite(stageScale) ||
    stageScale <= 0.05 ||
    Math.abs(stageScale - 1) < 1e-4
  ) {
    return podRect;
  }
  const stageCx = stageRect.left + stageRect.width / 2;
  const stageCy = stageRect.top + stageRect.height / 2;
  const podCx = podRect.left + podRect.width / 2;
  const podCy = podRect.top + podRect.height / 2;
  const ux = stageCx + (podCx - stageCx) / stageScale;
  const uy = stageCy + (podCy - stageCy) / stageScale;
  const uw = podRect.width / stageScale;
  const uh = podRect.height / stageScale;
  return {
    left: ux - uw / 2,
    top: uy - uh / 2,
    width: uw,
    height: uh,
  };
}
