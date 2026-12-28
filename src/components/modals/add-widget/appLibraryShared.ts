import type { OriginRect } from '../../../utils/originRect';
import type { LibraryDisplayEntry } from './ManualAndPresetPane';

export type BrowserSourceTab = 'tabs' | 'history' | 'bookmarks';
export type SubModalKind = 'new' | 'browser' | 'rename-group' | null;

export type ContextMenuTarget =
  | { kind: 'entry'; entry: LibraryDisplayEntry }
  | { kind: 'pod'; podId: string; title: string; isCustomGroup: boolean };

export const OVERLAY_ENTER_RESPONSE = 0.36;
export const OVERLAY_ENTER_DAMPING = 0.86;
export const OVERLAY_EXIT_RESPONSE = 0.24;
export const OVERLAY_EXIT_DAMPING = 0.98;

export const POD_EXPAND_RESPONSE = 0.31;
export const POD_EXPAND_DAMPING = 0.96;
export const POD_COLLAPSE_RESPONSE = 0.22;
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
