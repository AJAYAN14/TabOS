import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { APPLE_ICON_RADIUS_RATIO, applyLiveSquircle, removeLiveSquircle } from './useSquircle';
import {
  alignSeriesLength,
  prefersReducedMotion,
  sampleAnalyticSpring,
  smoothstep,
  stepSpring,
  type SpringState,
} from '../utils/spring';
import {
  computeOriginOffset,
  computeOriginScale,
  consumeRecentOriginRect,
  getElementOriginRect,
  type OriginRect,
} from '../utils/originRect';

export interface UseMacWindowMotionOptions {
  open: boolean;
  onClose: () => void;
  originRect?: OriginRect | null;
  resolveOriginRect?: () => OriginRect | null;
  offsetDamp?: number;
  maxOffsetPx?: number;
  matchOriginScale?: boolean;
  initialScale?: number;
  response?: number;
  dampingRatio?: number;
  exitDurationMs?: number;
  fullscreen?: boolean;
  autoCaptureOrigin?: boolean;
  animateOpacity?: boolean;
  onExitStart?: () => void;
  onEnterComplete?: () => void;
}

export interface UseMacWindowMotionResult {
  dialogRef: React.RefObject<HTMLDivElement | null>;
  backdropRef: React.RefObject<HTMLDivElement | null>;
  isClosing: boolean;
  requestClose: () => void;
}

function parseTransformPose(transform: string): { tx: number; ty: number; scale: number } {
  if (!transform || transform === 'none' || typeof DOMMatrixReadOnly === 'undefined') {
    return { tx: 0, ty: 0, scale: 1 };
  }
  try {
    const matrix = new DOMMatrixReadOnly(transform);
    const scaleX = Math.hypot(matrix.a, matrix.b);
    const scaleY = Math.hypot(matrix.c, matrix.d);
    const scale = (scaleX + scaleY) * 0.5;
    return {
      tx: Number.isFinite(matrix.m41) ? matrix.m41 : 0,
      ty: Number.isFinite(matrix.m42) ? matrix.m42 : 0,
      scale: Number.isFinite(scale) && scale > 0.01 ? scale : 1,
    };
  } catch {
    return { tx: 0, ty: 0, scale: 1 };
  }
}

export function useMacWindowMotion({
  open,
  onClose,
  originRect = null,
  resolveOriginRect,
  offsetDamp = 0.26,
  maxOffsetPx = 220,
  matchOriginScale = false,
  initialScale = 0.9,
  response = 0.28,
  dampingRatio = 1.0,
  exitDurationMs = 190,
  fullscreen = false,
  autoCaptureOrigin = true,
  animateOpacity = true,
  onExitStart,
  onEnterComplete,
}: UseMacWindowMotionOptions): UseMacWindowMotionResult {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);

  const [isClosing, setIsClosing] = useState(false);
  const isClosingRef = useRef(false);
  const prevOpenRef = useRef(false);
  const capturedOriginRef = useRef<OriginRect | null>(null);
  const baseRectRef = useRef<OriginRect | null>(null);
  const activeAnimsRef = useRef<Animation[]>([]);
  const closeTimerRef = useRef<number | null>(null);

  const onCloseRef = useRef(onClose);
  const onExitStartRef = useRef(onExitStart);
  const onEnterCompleteRef = useRef(onEnterComplete);
  const resolveOriginRef = useRef(resolveOriginRect);
  const originRectRef = useRef(originRect);
  const fullscreenRef = useRef(fullscreen);
  const configRef = useRef({
    offsetDamp,
    maxOffsetPx,
    matchOriginScale,
    initialScale,
    response,
    dampingRatio,
    exitDurationMs,
    autoCaptureOrigin,
    animateOpacity,
  });

  onCloseRef.current = onClose;
  onExitStartRef.current = onExitStart;
  onEnterCompleteRef.current = onEnterComplete;
  resolveOriginRef.current = resolveOriginRect;
  originRectRef.current = originRect;
  fullscreenRef.current = fullscreen;
  configRef.current = {
    offsetDamp,
    maxOffsetPx,
    matchOriginScale,
    initialScale,
    response,
    dampingRatio,
    exitDurationMs,
    autoCaptureOrigin,
    animateOpacity,
  };

  const clearPendingAnimations = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (activeAnimsRef.current.length > 0) {
      activeAnimsRef.current.forEach((a) => a.cancel());
      activeAnimsRef.current = [];
    }
  }, []);

  useEffect(() => {
    if (!open) {
      prevOpenRef.current = false;
      capturedOriginRef.current = null;
      baseRectRef.current = null;
      isClosingRef.current = false;
      setIsClosing(false);
      clearPendingAnimations();
      if (dialogRef.current) {
        dialogRef.current.style.opacity = '';
        dialogRef.current.style.visibility = '';
      }
      if (backdropRef.current) {
        backdropRef.current.style.opacity = '';
      }
    }
  }, [open, clearPendingAnimations]);

  useLayoutEffect(() => {
    if (!open) return;
    if (prevOpenRef.current) return;
    prevOpenRef.current = true;
    isClosingRef.current = false;
    setIsClosing(false);

    const cfg = configRef.current;
    // 在 StrictMode 二次挂载时保留首次锁存的源矩形，避免 consumeRecentOriginRect 返回 null
    if (!capturedOriginRef.current) {
      capturedOriginRef.current =
        originRectRef.current ??
        resolveOriginRef.current?.() ??
        (cfg.autoCaptureOrigin ? consumeRecentOriginRect() : null);
    }
    const resolvedOrigin = capturedOriginRef.current;

    const dialogEl = dialogRef.current;
    const backdropEl = backdropRef.current;
    if (!dialogEl || typeof dialogEl.animate !== 'function') {
      onEnterCompleteRef.current?.();
      return;
    }

    dialogEl.style.opacity = '';
    dialogEl.style.visibility = '';
    if (backdropEl) {
      backdropEl.style.opacity = '';
    }

    clearPendingAnimations();
    const anims: Animation[] = [];

    if (prefersReducedMotion()) {
      const dialogAnim = dialogEl.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 150,
        easing: 'ease-out',
      });
      anims.push(dialogAnim);
      if (backdropEl && typeof backdropEl.animate === 'function') {
        anims.push(
          backdropEl.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 150,
            easing: 'ease-out',
          })
        );
      }
      dialogAnim.onfinish = () => onEnterCompleteRef.current?.();
      activeAnimsRef.current = anims;
      return () => {
        if (!isClosingRef.current) {
          prevOpenRef.current = false;
          clearPendingAnimations();
        } else if (closeTimerRef.current !== null) {
          window.clearTimeout(closeTimerRef.current);
          closeTimerRef.current = null;
        }
      };
    }

    const targetRect = getElementOriginRect(dialogEl);
    baseRectRef.current = targetRect;
    const hasOrigin = Boolean(!fullscreenRef.current && resolvedOrigin && targetRect);
    const { dx, dy } = hasOrigin
      ? computeOriginOffset(
          resolvedOrigin,
          targetRect,
          cfg.offsetDamp,
          cfg.matchOriginScale ? undefined : cfg.maxOffsetPx
        )
      : { dx: 0, dy: fullscreenRef.current ? 0 : 12 };
    const startScale =
      hasOrigin && cfg.matchOriginScale
        ? computeOriginScale(resolvedOrigin, targetRect)
        : fullscreenRef.current
        ? 0.97
        : cfg.initialScale;

    const isFullscreen = fullscreenRef.current;
    const targetResponse = isFullscreen ? 0.3 : cfg.response;
    const targetDamping = isFullscreen ? 1.0 : cfg.dampingRatio;
    const posSpring = sampleAnalyticSpring(0, 1, 0, {
      response: targetResponse,
      dampingRatio: targetDamping,
      maxDurationMs: isFullscreen ? 380 : 540,
    });
    const scaleSpring = sampleAnalyticSpring(0, 1, 0, {
      response: isFullscreen ? 0.3 : Math.min(0.42, targetResponse * 1.06),
      dampingRatio: targetDamping,
      maxDurationMs: isFullscreen ? 380 : 580,
    });
    const opacitySpring = sampleAnalyticSpring(0, 1, 0, {
      response: 0.3,
      dampingRatio: 1.0,
      maxDurationMs: 420,
    });

    const frameCount = Math.max(
      posSpring.values.length,
      scaleSpring.values.length,
      opacitySpring.values.length
    );
    const durationMs = Math.max(
      posSpring.durationMs,
      scaleSpring.durationMs,
      opacitySpring.durationMs
    );

    const posSeries = alignSeriesLength(posSpring.values, frameCount, 1);
    const scaleSeries = alignSeriesLength(scaleSpring.values, frameCount, 1);
    const opacitySeries = alignSeriesLength(opacitySpring.values, frameCount, 1);

    const keyframes: Keyframe[] = posSeries.map((posP, i) => {
      const tx = dx * (1 - posP);
      const ty = dy * (1 - posP);
      const sc = Math.max(0.05, startScale + (1 - startScale) * scaleSeries[i]);
      const transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
      if (!cfg.animateOpacity) {
        return { transform };
      }
      const presence = smoothstep(0.02, 0.88, opacitySeries[i]);
      const op = cfg.matchOriginScale ? 0.52 + 0.48 * presence : presence;
      return {
        transform,
        opacity: Math.min(1, Math.max(0, op)),
      };
    });
    keyframes[keyframes.length - 1] = cfg.animateOpacity
      ? { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 }
      : { transform: 'translate3d(0, 0, 0) scale(1)' };

    const dialogAnim = dialogEl.animate(keyframes, {
      duration: durationMs,
      easing: 'linear',
    });
    anims.push(dialogAnim);
    dialogAnim.onfinish = () => {
      onEnterCompleteRef.current?.();
    };

    if (backdropEl && typeof backdropEl.animate === 'function') {
      anims.push(
        backdropEl.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: Math.min(260, durationMs),
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        })
      );
    }

    activeAnimsRef.current = anims;

    return () => {
      if (!isClosingRef.current) {
        prevOpenRef.current = false;
        clearPendingAnimations();
      } else if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open, clearPendingAnimations]);

  const requestClose = useCallback(() => {
    if (isClosingRef.current) return;
    const dialogEl = dialogRef.current;
    const backdropEl = backdropRef.current;

    if (!dialogEl || typeof dialogEl.animate !== 'function') {
      onExitStartRef.current?.();
      onCloseRef.current();
      return;
    }

    isClosingRef.current = true;
    setIsClosing(true);
    onExitStartRef.current?.();

    const cfg = configRef.current;
    const reduced = prefersReducedMotion();

    // 在取消进行中的入场动画前读取当前视觉呈现值，确保中途打断时无缝衔接
    const computedDialog = window.getComputedStyle(dialogEl);
    const currentTransform =
      computedDialog.transform && computedDialog.transform !== 'none'
        ? computedDialog.transform
        : 'translate3d(0, 0, 0) scale(1)';
    const currentOpacity = parseFloat(computedDialog.opacity);
    const startOpacity = Number.isFinite(currentOpacity) ? currentOpacity : 1;

    const currentBackdropOpacity = backdropEl
      ? parseFloat(window.getComputedStyle(backdropEl).opacity)
      : 1;
    const startBackdropOpacity = Number.isFinite(currentBackdropOpacity)
      ? currentBackdropOpacity
      : 1;

    clearPendingAnimations();

    let finished = false;
    const finishClose = () => {
      if (finished) return;
      finished = true;
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      // 保留 fill: forwards 并先锁定隐藏样式，避免卸载前一帧闪回原尺寸与不透明度
      dialogEl.style.opacity = '0';
      dialogEl.style.visibility = 'hidden';
      if (backdropEl) {
        backdropEl.style.opacity = '0';
      }
      onCloseRef.current();
    };

    const duration = reduced
      ? 140
      : cfg.matchOriginScale
      ? Math.max(230, cfg.exitDurationMs)
      : cfg.exitDurationMs;

    if (reduced) {
      const dialogAnim = dialogEl.animate([{ opacity: startOpacity }, { opacity: 0 }], {
        duration,
        easing: 'ease-out',
        fill: 'forwards',
      });
      const anims: Animation[] = [dialogAnim];
      if (backdropEl && typeof backdropEl.animate === 'function') {
        anims.push(
          backdropEl.animate([{ opacity: startBackdropOpacity }, { opacity: 0 }], {
            duration,
            easing: 'ease-out',
            fill: 'forwards',
          })
        );
      }
      activeAnimsRef.current = anims;
      dialogAnim.onfinish = finishClose;
      closeTimerRef.current = window.setTimeout(finishClose, duration + 50);
      return;
    }

    const latestOrigin = resolveOriginRef.current?.() ?? capturedOriginRef.current;
    const currentTargetRect: OriginRect | null =
      baseRectRef.current ??
      (dialogEl.offsetWidth > 0 && dialogEl.offsetHeight > 0
        ? {
            left: (window.innerWidth - dialogEl.offsetWidth) / 2,
            top: (window.innerHeight - dialogEl.offsetHeight) / 2,
            width: dialogEl.offsetWidth,
            height: dialogEl.offsetHeight,
          }
        : null);

    const hasOrigin = Boolean(!fullscreenRef.current && latestOrigin && currentTargetRect);
    const { dx, dy } = hasOrigin
      ? computeOriginOffset(
          latestOrigin,
          currentTargetRect,
          cfg.offsetDamp,
          cfg.matchOriginScale ? undefined : cfg.maxOffsetPx
        )
      : { dx: 0, dy: fullscreenRef.current ? 0 : 10 };
    const endScale =
      hasOrigin && cfg.matchOriginScale
        ? computeOriginScale(latestOrigin, currentTargetRect)
        : fullscreenRef.current
        ? 0.96
        : Math.max(0.88, cfg.initialScale);

    const startPose = parseTransformPose(currentTransform);
    const exitMotionSpring = sampleAnalyticSpring(0, 1, 0, {
      response: cfg.matchOriginScale ? 0.32 : 0.28,
      dampingRatio: 0.95,
      maxDurationMs: cfg.matchOriginScale ? Math.max(320, cfg.exitDurationMs + 100) : Math.max(260, cfg.exitDurationMs + 60),
    });
    const exitOpacitySpring = sampleAnalyticSpring(0, 1, 0, {
      response: 0.24,
      dampingRatio: 1.0,
      maxDurationMs: 240,
    });

    const exitFrameCount = Math.max(
      exitMotionSpring.values.length,
      exitOpacitySpring.values.length
    );
    const exitDuration = Math.max(exitMotionSpring.durationMs, exitOpacitySpring.durationMs);
    const exitMotionSeries = alignSeriesLength(exitMotionSpring.values, exitFrameCount, 1);
    const exitOpacitySeries = alignSeriesLength(exitOpacitySpring.values, exitFrameCount, 1);

    const exitKeyframes: Keyframe[] = exitMotionSeries.map((p, i) => {
      const tx = startPose.tx + (dx - startPose.tx) * p;
      const ty = startPose.ty + (dy - startPose.ty) * p;
      const sc = Math.max(0.05, startPose.scale + (endScale - startPose.scale) * p);
      const transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
      if (!cfg.animateOpacity) {
        return { transform };
      }
      const remain = 1 - smoothstep(0.0, 0.92, exitOpacitySeries[i]);
      return {
        transform,
        opacity: Math.max(0, startOpacity * remain),
      };
    });
    exitKeyframes[exitKeyframes.length - 1] = cfg.animateOpacity
      ? {
          transform: `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${endScale.toFixed(4)})`,
          opacity: 0,
        }
      : {
          transform: `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${endScale.toFixed(4)})`,
        };

    const dialogAnim = dialogEl.animate(exitKeyframes, {
      duration: exitDuration,
      easing: 'linear',
      fill: 'forwards',
    });

    const anims: Animation[] = [dialogAnim];
    if (backdropEl && typeof backdropEl.animate === 'function') {
      anims.push(
        backdropEl.animate([{ opacity: startBackdropOpacity }, { opacity: 0 }], {
          duration: Math.min(220, exitDuration),
          easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
          fill: 'forwards',
        })
      );
    }

    activeAnimsRef.current = anims;
    dialogAnim.onfinish = finishClose;
    closeTimerRef.current = window.setTimeout(finishClose, exitDuration + 60);
  }, [clearPendingAnimations]);

  return { dialogRef, backdropRef, isClosing, requestClose };
}

export interface UseMacFolderMotionOptions {
  open: boolean;
  onClose: () => void;
  originRect?: OriginRect | null;
  resolveOriginRect?: () => OriginRect | null;
  getTargetRadiusPx: () => number;
  onExitStart?: () => void;
}

export interface UseMacFolderMotionResult {
  panelAnchorRef: React.RefObject<HTMLDivElement | null>;
  glassShellRef: React.RefObject<HTMLDivElement | null>;
  contentClipRef: React.RefObject<HTMLDivElement | null>;
  expandedContentRef: React.RefObject<HTMLDivElement | null>;
  miniPreviewRef: React.RefObject<HTMLDivElement | null>;
  titleRef: React.RefObject<HTMLInputElement | null>;
  backdropRef: React.RefObject<HTMLDivElement | null>;
  isClosing: boolean;
  requestClose: () => void;
}

interface FolderMorphGeometry {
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

function computeFolderMorphGeometry(
  origin: OriginRect | null | undefined,
  target: OriginRect | null | undefined,
  targetRadius: number
): FolderMorphGeometry {
  const safeTargetRadius = Math.max(12, targetRadius);
  const tw = Math.max(1, target?.width ?? 320);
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
      dy: 14,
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

  // 取覆盖源正方形所需的等比基准缩放，配合局部 inset 裁切实现无拉伸变形的正方形↔长方形形变
  const s0 = Math.min(0.96, Math.max(0.06, Math.max(ow / tw, oh / th)));
  const localW0 = Math.min(tw, ow / s0);
  const localH0 = Math.min(th, oh / s0);
  const insetX0 = Math.max(0, (tw - localW0) / 2);
  const insetY0 = Math.max(0, (th - localH0) / 2);
  const r0 = (Math.min(ow, oh) * APPLE_ICON_RADIUS_RATIO) / s0;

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

const FOLDER_ENTER_RESPONSE = 0.32;
const FOLDER_ENTER_DAMPING = 0.96;
const FOLDER_ENTER_LAUNCH_VELOCITY = 1.6;
const FOLDER_EXIT_RESPONSE = 0.22;
const FOLDER_EXIT_DAMPING = 1.0;

export function useMacFolderMotion({
  open,
  onClose,
  originRect = null,
  resolveOriginRect,
  getTargetRadiusPx,
  onExitStart,
}: UseMacFolderMotionOptions): UseMacFolderMotionResult {
  const panelAnchorRef = useRef<HTMLDivElement | null>(null);
  const glassShellRef = useRef<HTMLDivElement | null>(null);
  const contentClipRef = useRef<HTMLDivElement | null>(null);
  const expandedContentRef = useRef<HTMLDivElement | null>(null);
  const miniPreviewRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);

  const [isSettledOpen, setIsSettledOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const isSettledOpenRef = useRef(false);
  const isClosingRef = useRef(false);
  const prevOpenRef = useRef(false);
  const capturedOriginRef = useRef<OriginRect | null>(null);
  const baseRectRef = useRef<OriginRect | null>(null);
  const geomRef = useRef<FolderMorphGeometry | null>(null);
  const springRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const modeRef = useRef<'enter' | 'exit'>('enter');
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef(0);
  const fallbackTimerRef = useRef<number | null>(null);
  const reducedAnimsRef = useRef<Animation[]>([]);

  const onCloseRef = useRef(onClose);
  const onExitStartRef = useRef(onExitStart);
  const resolveOriginRef = useRef(resolveOriginRect);
  const originRectRef = useRef(originRect);
  const getTargetRadiusPxRef = useRef(getTargetRadiusPx);

  onCloseRef.current = onClose;
  onExitStartRef.current = onExitStart;
  resolveOriginRef.current = resolveOriginRect;
  originRectRef.current = originRect;
  getTargetRadiusPxRef.current = getTargetRadiusPx;

  const stopMotionHandles = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (reducedAnimsRef.current.length > 0) {
      reducedAnimsRef.current.forEach((a) => a.cancel());
      reducedAnimsRef.current = [];
    }
  }, []);

  const prepareMiniPreviewGeometry = useCallback((geom: FolderMorphGeometry) => {
    const miniEl = miniPreviewRef.current;
    if (!miniEl) return;
    if (!geom.hasOrigin) {
      miniEl.style.opacity = '0';
      miniEl.style.visibility = 'hidden';
      return;
    }
    const padPx = Math.min(geom.localW0, geom.localH0) * 0.15;
    miniEl.style.width = `${geom.localW0.toFixed(2)}px`;
    miniEl.style.height = `${geom.localH0.toFixed(2)}px`;
    miniEl.style.padding = `${padPx.toFixed(2)}px`;
    miniEl.style.setProperty('--mini-font-size', `calc(0.8vmin / ${geom.s0.toFixed(4)})`);
  }, []);

  const syncGlassShellToRect = useCallback(
    (left: number, top: number, width: number, height: number, radius: number, cp: number) => {
      const shellEl = glassShellRef.current;
      if (!shellEl) return;
      shellEl.style.transform = `translate3d(${left.toFixed(2)}px, ${top.toFixed(2)}px, 0)`;
      shellEl.style.width = `${Math.max(1, width).toFixed(2)}px`;
      shellEl.style.height = `${Math.max(1, height).toFixed(2)}px`;
      shellEl.style.borderRadius = `${Math.max(0, radius).toFixed(2)}px`;

      const shadowY = 6 + 22 * cp;
      const shadowBlur = 14 + 50 * cp;
      const shadowAlpha = 0.2 + 0.14 * cp;
      const borderAlpha = 0.44 - 0.1 * cp;
      const highlightAlpha = 0.45 - 0.05 * cp;
      shellEl.style.boxShadow = `0 ${shadowY.toFixed(1)}px ${shadowBlur.toFixed(1)}px rgba(0, 0, 0, ${shadowAlpha.toFixed(3)}), inset 0 0 0 1px rgba(255, 255, 255, ${borderAlpha.toFixed(3)}), inset 0 1px 0 rgba(255, 255, 255, ${highlightAlpha.toFixed(3)})`;
    },
    []
  );

  const applyBackdropProgress = useCallback((cp: number) => {
    const backdropEl = backdropRef.current;
    if (!backdropEl) return;
    const backdropP = smoothstep(0.0, 0.86, cp);
    backdropEl.style.opacity = backdropP.toFixed(4);
  }, []);

  const applyFrame = useCallback(
    (p: number, mode: 'enter' | 'exit') => {
      const geom = geomRef.current;
      const anchorEl = panelAnchorRef.current;
      const shellEl = glassShellRef.current;
      const clipEl = contentClipRef.current;
      const expandedEl = expandedContentRef.current;
      const miniEl = miniPreviewRef.current;
      const titleEl = titleRef.current;
      if (!geom || !anchorEl || !clipEl) return;

      const cp = Math.min(1, Math.max(0, p));
      const tx = geom.dx * (1 - p);
      const ty = geom.dy * (1 - p);
      const scale = Math.max(0.05, geom.s0 + (1 - geom.s0) * p);

      anchorEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;

      const ix = geom.insetX0 * (1 - cp);
      const iy = geom.insetY0 * (1 - cp);
      const localRadius = geom.r0 + (geom.targetRadius - geom.r0) * cp;
      clipEl.style.clipPath = `inset(${iy.toFixed(2)}px ${ix.toFixed(2)}px round ${localRadius.toFixed(2)}px)`;

      // 毛玻璃壳独立运行在 1:1 屏幕像素坐标系，不受父级 scale 压缩模糊半径，且与内部合成层完全隔离
      const screenW = (geom.tw - 2 * ix) * scale;
      const screenH = (geom.th - 2 * iy) * scale;
      const screenLeft = geom.targetCenterX + tx - screenW / 2;
      const screenTop = geom.targetCenterY + ty - screenH / 2;
      const screenRadius = localRadius * scale;
      syncGlassShellToRect(screenLeft, screenTop, screenW, screenH, screenRadius, cp);

      if (!geom.hasOrigin) {
        const fade = smoothstep(0.0, 0.9, cp);
        if (shellEl) shellEl.style.opacity = fade.toFixed(4);
        clipEl.style.opacity = fade.toFixed(4);
        if (expandedEl) {
          expandedEl.style.opacity = '1';
          expandedEl.style.transform = '';
        }
        if (miniEl) {
          miniEl.style.opacity = '0';
          miniEl.style.visibility = 'hidden';
        }
      } else {
        if (shellEl) shellEl.style.opacity = '';
        clipEl.style.opacity = '';

        if (expandedEl) {
          const contentOpacity =
            mode === 'enter' ? smoothstep(0.14, 0.74, cp) : smoothstep(0.34, 0.9, cp);
          const contentScale = 0.88 + 0.12 * cp;
          expandedEl.style.opacity = contentOpacity.toFixed(4);
          expandedEl.style.transform = `scale(${contentScale.toFixed(4)})`;
        }

        if (miniEl) {
          const miniOpacity =
            mode === 'enter' ? 1 - smoothstep(0.03, 0.42, cp) : 1 - smoothstep(0.02, 0.54, cp);
          const miniScale = 1 + 0.24 * cp;
          if (miniOpacity <= 0.002) {
            miniEl.style.opacity = '0';
            miniEl.style.visibility = 'hidden';
          } else {
            miniEl.style.visibility = 'visible';
            miniEl.style.opacity = miniOpacity.toFixed(4);
            miniEl.style.transform = `translate3d(-50%, -50%, 0) scale(${miniScale.toFixed(4)})`;
          }
        }
      }

      if (titleEl) {
        const titleP =
          mode === 'enter' ? smoothstep(0.32, 0.96, cp) : smoothstep(0.62, 0.98, cp);
        const titleY = (mode === 'enter' ? 10 : 6) * (1 - titleP);
        const titleScale = 0.96 + 0.04 * titleP;
        titleEl.style.opacity = titleP.toFixed(4);
        titleEl.style.transform = `translate3d(0, ${titleY.toFixed(2)}px, 0) scale(${titleScale.toFixed(4)})`;
      }

      applyBackdropProgress(cp);
    },
    [applyBackdropProgress, syncGlassShellToRect]
  );

  const syncSettledGlassBounds = useCallback(() => {
    const anchorEl = panelAnchorRef.current;
    if (!anchorEl) return;
    const rect = getElementOriginRect(anchorEl);
    if (!rect) return;
    baseRectRef.current = rect;
    const targetRadius = getTargetRadiusPxRef.current();
    syncGlassShellToRect(rect.left, rect.top, rect.width, rect.height, targetRadius, 1);
    if (contentClipRef.current) {
      contentClipRef.current.style.clipPath = `inset(0px 0px round ${targetRadius.toFixed(2)}px)`;
    }
  }, [syncGlassShellToRect]);

  const applySettledOpenStyles = useCallback(() => {
    if (panelAnchorRef.current) {
      panelAnchorRef.current.style.transform = '';
    }
    if (glassShellRef.current) {
      glassShellRef.current.style.opacity = '';
    }
    if (contentClipRef.current) {
      contentClipRef.current.style.opacity = '';
    }
    syncSettledGlassBounds();
    if (expandedContentRef.current) {
      expandedContentRef.current.style.opacity = '';
      expandedContentRef.current.style.transform = '';
    }
    if (miniPreviewRef.current) {
      miniPreviewRef.current.style.opacity = '0';
      miniPreviewRef.current.style.visibility = 'hidden';
    }
    if (titleRef.current) {
      titleRef.current.style.opacity = '';
      titleRef.current.style.transform = '';
    }
    if (backdropRef.current) {
      backdropRef.current.style.opacity = '';
    }
  }, [syncSettledGlassBounds]);

  useEffect(() => {
    if (!open || !isSettledOpen) return;
    const anchorEl = panelAnchorRef.current;
    if (!anchorEl) return;

    syncSettledGlassBounds();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => syncSettledGlassBounds());
      ro.observe(anchorEl);
    }
    window.addEventListener('resize', syncSettledGlassBounds);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncSettledGlassBounds);
    };
  }, [open, isSettledOpen, syncSettledGlassBounds]);

  const startSpringLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastTimeRef.current = performance.now();

    const tick = (now: number) => {
      const anchorEl = panelAnchorRef.current;
      if (!anchorEl) {
        rafRef.current = null;
        return;
      }

      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTimeRef.current) / 1000));
      lastTimeRef.current = now;
      const mode = modeRef.current;
      const target = mode === 'enter' ? 1 : 0;
      const response = mode === 'enter' ? FOLDER_ENTER_RESPONSE : FOLDER_EXIT_RESPONSE;
      const damping = mode === 'enter' ? FOLDER_ENTER_DAMPING : FOLDER_EXIT_DAMPING;

      const subSteps = Math.max(1, Math.ceil(rawDt / (1 / 120)));
      const subDt = rawDt / subSteps;
      let next = springRef.current;
      for (let i = 0; i < subSteps; i++) {
        next = stepSpring(next, target, subDt, response, damping);
      }
      springRef.current = next;

      if (mode === 'enter') {
        if (Math.abs(1 - next.value) < 0.0012 && Math.abs(next.velocity) < 0.014) {
          springRef.current = { value: 1, velocity: 0 };
          rafRef.current = null;
          isSettledOpenRef.current = true;
          applySettledOpenStyles();
          setIsSettledOpen(true);
          return;
        }
        applyFrame(next.value, 'enter');
        rafRef.current = requestAnimationFrame(tick);
      } else {
        if (next.value <= 0.0028 && next.velocity <= 0.04) {
          springRef.current = { value: 0, velocity: 0 };
          rafRef.current = null;
          if (fallbackTimerRef.current !== null) {
            window.clearTimeout(fallbackTimerRef.current);
            fallbackTimerRef.current = null;
          }
          applyFrame(0, 'exit');
          onCloseRef.current();
          return;
        }
        applyFrame(next.value, 'exit');
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [applyFrame, applySettledOpenStyles]);

  useEffect(() => {
    if (!open) {
      const surfaceEl =
        glassShellRef.current?.firstElementChild instanceof HTMLElement
          ? glassShellRef.current.firstElementChild
          : null;
      removeLiveSquircle(surfaceEl);
      prevOpenRef.current = false;
      capturedOriginRef.current = null;
      baseRectRef.current = null;
      geomRef.current = null;
      isClosingRef.current = false;
      isSettledOpenRef.current = false;
      setIsClosing(false);
      setIsSettledOpen(false);
      stopMotionHandles();
    }
  }, [open, stopMotionHandles]);

  useEffect(() => {
    const shell = glassShellRef;
    return () => {
      const surfaceEl =
        shell.current?.firstElementChild instanceof HTMLElement
          ? shell.current.firstElementChild
          : null;
      removeLiveSquircle(surfaceEl);
    };
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    if (prevOpenRef.current) return;
    prevOpenRef.current = true;
    isClosingRef.current = false;
    isSettledOpenRef.current = false;
    modeRef.current = 'enter';
    setIsClosing(false);
    setIsSettledOpen(false);

    if (!capturedOriginRef.current) {
      capturedOriginRef.current =
        originRectRef.current ?? resolveOriginRef.current?.() ?? consumeRecentOriginRect();
    }

    const anchorEl = panelAnchorRef.current;
    const clipEl = contentClipRef.current;
    if (!anchorEl || !clipEl) return;

    stopMotionHandles();

    if (prefersReducedMotion()) {
      isSettledOpenRef.current = true;
      applySettledOpenStyles();
      setIsSettledOpen(true);
      const targets = [glassShellRef.current, clipEl, titleRef.current, backdropRef.current];
      const anims: Animation[] = [];
      targets.forEach((el) => {
        if (el && typeof el.animate === 'function') {
          anims.push(
            el.animate([{ opacity: 0 }, { opacity: 1 }], {
              duration: 150,
              easing: 'ease-out',
            })
          );
        }
      });
      reducedAnimsRef.current = anims;
      return () => {
        if (!isClosingRef.current) {
          prevOpenRef.current = false;
          stopMotionHandles();
        }
      };
    }

    anchorEl.style.transform = '';
    const targetRect = getElementOriginRect(anchorEl);
    baseRectRef.current = targetRect;
    const geom = computeFolderMorphGeometry(
      capturedOriginRef.current,
      targetRect,
      getTargetRadiusPxRef.current()
    );
    geomRef.current = geom;
    prepareMiniPreviewGeometry(geom);

    springRef.current = { value: 0, velocity: FOLDER_ENTER_LAUNCH_VELOCITY };
    applyFrame(0, 'enter');
    startSpringLoop();

    return () => {
      if (!isClosingRef.current) {
        prevOpenRef.current = false;
        stopMotionHandles();
      } else if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
    };
  }, [open, applyFrame, applySettledOpenStyles, prepareMiniPreviewGeometry, startSpringLoop, stopMotionHandles]);

  const requestClose = useCallback(() => {
    if (isClosingRef.current) return;
    const anchorEl = panelAnchorRef.current;
    const clipEl = contentClipRef.current;
    if (!anchorEl || !clipEl) {
      onExitStartRef.current?.();
      onCloseRef.current();
      return;
    }

    const wasSettled = isSettledOpenRef.current;
    isClosingRef.current = true;
    isSettledOpenRef.current = false;
    modeRef.current = 'exit';
    setIsClosing(true);
    onExitStartRef.current?.();

    if (prefersReducedMotion()) {
      stopMotionHandles();
      let finished = false;
      const finishReduced = () => {
        if (finished) return;
        finished = true;
        stopMotionHandles();
        onCloseRef.current();
      };
      const targets = [glassShellRef.current, clipEl, titleRef.current, backdropRef.current];
      const anims: Animation[] = [];
      targets.forEach((el) => {
        if (el && typeof el.animate === 'function') {
          anims.push(
            el.animate([{ opacity: 1 }, { opacity: 0 }], {
              duration: 135,
              easing: 'ease-out',
              fill: 'forwards',
            })
          );
        }
      });
      reducedAnimsRef.current = anims;
      if (anims[0]) {
        anims[0].onfinish = finishReduced;
      }
      fallbackTimerRef.current = window.setTimeout(finishReduced, 185);
      return;
    }

    if (wasSettled) {
      anchorEl.style.transform = '';
      baseRectRef.current = getElementOriginRect(anchorEl) ?? baseRectRef.current;
      springRef.current = { value: 1, velocity: 0 };
    }

    const latestOrigin = resolveOriginRef.current?.() ?? capturedOriginRef.current;
    const geom = computeFolderMorphGeometry(
      latestOrigin,
      baseRectRef.current,
      getTargetRadiusPxRef.current()
    );
    geomRef.current = geom;
    prepareMiniPreviewGeometry(geom);

    setIsSettledOpen(false);
    applyFrame(springRef.current.value, 'exit');
    startSpringLoop();

    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
    }
    fallbackTimerRef.current = window.setTimeout(() => {
      stopMotionHandles();
      onCloseRef.current();
    }, 520);
  }, [applyFrame, prepareMiniPreviewGeometry, startSpringLoop, stopMotionHandles]);

  return {
    panelAnchorRef,
    glassShellRef,
    contentClipRef,
    expandedContentRef,
    miniPreviewRef,
    titleRef,
    backdropRef,
    isClosing,
    requestClose,
  };
}

export type SearchSurfaceTone = 'light' | 'dark' | 'glass' | 'glass-light' | 'glass-dark';

export interface UseMacSearchMotionOptions {
  open: boolean;
  onClose: () => void;
  originRect?: OriginRect | null;
  resolveOriginRect?: () => OriginRect | null;
  getOriginRadiusPx: () => number;
  getTargetRadiusPx: () => number;
  surfaceTone: SearchSurfaceTone;
  onExitStart?: () => void;
}

export interface UseMacSearchMotionResult {
  panelAnchorRef: React.RefObject<HTMLDivElement | null>;
  glassShellRef: React.RefObject<HTMLDivElement | null>;
  contentClipRef: React.RefObject<HTMLDivElement | null>;
  expandedContentRef: React.RefObject<HTMLDivElement | null>;
  compactPreviewRef: React.RefObject<HTMLDivElement | null>;
  dropdownMotionRef: React.RefObject<HTMLDivElement | null>;
  backdropRef: React.RefObject<HTMLDivElement | null>;
  isSettledOpen: boolean;
  isClosing: boolean;
  requestClose: () => void;
}

interface SearchMorphGeometry {
  hasOrigin: boolean;
  ow: number;
  oh: number;
  targetCenterX: number;
  targetCenterY: number;
  tw: number;
  th: number;
  dx: number;
  dy: number;
  s0: number;
  originRadius: number;
  targetRadius: number;
}

function computeSearchMorphGeometry(
  origin: OriginRect | null | undefined,
  target: OriginRect | null | undefined,
  originRadius: number,
  targetRadius: number
): SearchMorphGeometry {
  const safeOriginRadius = Math.max(12, originRadius);
  const safeTargetRadius = Math.max(14, targetRadius);
  const tw = Math.max(1, target?.width ?? 640);
  const th = Math.max(1, target?.height ?? 132);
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
      ow: tw,
      oh: th,
      targetCenterX,
      targetCenterY,
      tw,
      th,
      dx: 0,
      dy: -10,
      s0: 0.96,
      originRadius: safeTargetRadius,
      targetRadius: safeTargetRadius,
    };
  }

  const ow = origin.width;
  const oh = origin.height;
  const dx = origin.left + ow / 2 - targetCenterX;
  const dy = origin.top + oh / 2 - targetCenterY;
  // 以高度比作为等比缩放基准，横向通过流体布局宽度连续伸缩，杜绝非等比挤压与 clip-path 裁掉两侧按钮
  const s0 = Math.max(0.12, oh / th);

  return {
    hasOrigin: true,
    ow,
    oh,
    targetCenterX,
    targetCenterY,
    tw,
    th,
    dx,
    dy,
    s0,
    originRadius: safeOriginRadius,
    targetRadius: safeTargetRadius,
  };
}

function applySearchShellMaterial(
  shellEl: HTMLElement,
  surfaceEl: HTMLElement | null,
  tone: SearchSurfaceTone,
  radius: number,
  cp: number
): void {
  // 外层无裁剪壳体专门承载外部投影，cp=0 时精确收敛至桌面网格项外阴影 0 12px 26px rgba(15, 23, 42, 0.16)
  const isLightTone = tone === 'light' || tone === 'glass-light';
  const extY = 12 + 16 * cp;
  const extBlur = 26 + 42 * cp;
  const extR = isLightTone ? 15 : Math.round(15 * (1 - cp));
  const extG = isLightTone ? 23 : Math.round(23 * (1 - cp));
  const extB = isLightTone ? 42 : Math.round(42 * (1 - cp));
  const extAlpha =
    tone === 'dark'
      ? 0.16 + 0.34 * cp
      : tone === 'glass-dark'
      ? 0.34 + 0.12 * cp
      : tone === 'glass-light'
      ? 0.14 + 0.08 * cp
      : tone === 'glass'
      ? 0.16 + 0.26 * cp
      : 0.16 + 0.06 * cp;
  shellEl.style.borderRadius = `${Math.max(0, radius).toFixed(2)}px`;
  shellEl.style.boxShadow = `0 ${extY.toFixed(1)}px ${extBlur.toFixed(1)}px rgba(${extR}, ${extG}, ${extB}, ${extAlpha.toFixed(3)})`;

  const targetEl = surfaceEl ?? shellEl;
  targetEl.style.borderRadius = `${Math.max(0, radius).toFixed(2)}px`;
  if (surfaceEl) {
    applyLiveSquircle(surfaceEl, radius);
  }

  if (tone === 'glass-dark') {
    targetEl.style.backgroundColor = '';
    targetEl.style.background =
      'var(--widget-glass-dark-bg, linear-gradient(155deg, rgba(44, 44, 48, 0.56) 0%, rgba(22, 22, 26, 0.48) 100%))';
    const blurPx = 30 + 2 * cp;
    const filterVal = `blur(${blurPx.toFixed(1)}px) saturate(190%)`;
    targetEl.style.backdropFilter = filterVal;
    (targetEl.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter =
      filterVal;
    targetEl.style.boxShadow =
      'inset 0 1px 0.5px rgba(255, 255, 255, 0.24), inset 0 -1px 0 rgba(255, 255, 255, 0.06), inset 0 0 0 1px rgba(255, 255, 255, 0.16)';
    return;
  }

  if (tone === 'glass-light') {
    targetEl.style.backgroundColor = '';
    targetEl.style.background =
      'var(--widget-glass-light-bg, linear-gradient(155deg, rgba(255, 255, 255, 0.68) 0%, rgba(255, 255, 255, 0.48) 100%))';
    const blurPx = 30 + 2 * cp;
    const filterVal = `blur(${blurPx.toFixed(1)}px) saturate(190%)`;
    targetEl.style.backdropFilter = filterVal;
    (targetEl.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter =
      filterVal;
    targetEl.style.boxShadow =
      'inset 0 1px 0.5px rgba(255, 255, 255, 0.84), inset 0 -1px 0 rgba(255, 255, 255, 0.2), inset 0 0 0 1px rgba(255, 255, 255, 0.52)';
    return;
  }

  if (tone === 'glass') {
    targetEl.style.backgroundColor = '';
    targetEl.style.background =
      'var(--widget-glass-bg, linear-gradient(155deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0.06) 46%, rgba(16, 18, 24, 0.14) 100%), rgba(24, 26, 32, 0.28))';
    const blurPx = 28 + 4 * cp;
    const satPct = 200 - 5 * cp;
    const filterVal = `blur(${blurPx.toFixed(1)}px) saturate(${satPct.toFixed(0)}%)`;
    targetEl.style.backdropFilter = filterVal;
    (targetEl.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter =
      filterVal;
    const ringAlpha = 0.45 - 0.17 * cp;
    targetEl.style.boxShadow = `inset 0 1px 0.5px var(--glass-highlight, rgba(255, 255, 255, 0.46)), inset 0 -1px 0 rgba(255, 255, 255, 0.1), inset 0 0 0 1px rgba(255, 255, 255, ${ringAlpha.toFixed(3)})`;
    return;
  }

  targetEl.style.background = '';
  const blurPx = 26 + 6 * cp;
  const filterVal = `blur(${blurPx.toFixed(1)}px) saturate(185%)`;
  targetEl.style.backdropFilter = filterVal;
  (targetEl.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter =
    filterVal;

  if (tone === 'dark') {
    const r = Math.round(28 + 2 * cp);
    const g = Math.round(28 + 2 * cp);
    const b = Math.round(30 + 4 * cp);
    const bgAlpha = 0.68 + 0.16 * cp;
    targetEl.style.backgroundColor = `rgba(${r}, ${g}, ${b}, ${bgAlpha.toFixed(3)})`;
    // cp=0 时合成桌面本体 0.11 内环与外层 0.24 超椭圆白边（0.24 + 0.11 * 0.76 ≈ 0.324）
    const ring = 0.324 - 0.184 * cp;
    targetEl.style.boxShadow = `inset 0 1px 0 rgba(255, 255, 255, 0.16), inset 0 0 0 1px rgba(255, 255, 255, ${ring.toFixed(3)})`;
    return;
  }

  const r = Math.round(255 - 5 * cp);
  const g = Math.round(255 - 5 * cp);
  const b = Math.round(255 - 3 * cp);
  const bgAlpha = 0.72 + 0.14 * cp;
  targetEl.style.backgroundColor = `rgba(${r}, ${g}, ${b}, ${bgAlpha.toFixed(3)})`;
  const ring = 0.665 + 0.055 * cp;
  targetEl.style.boxShadow = `inset 0 1px 0 rgba(255, 255, 255, 0.8), inset 0 0 0 1px rgba(255, 255, 255, ${ring.toFixed(3)})`;
}

const SEARCH_ENTER_RESPONSE = 0.3;
const SEARCH_ENTER_DAMPING = 0.98;
const SEARCH_ENTER_LAUNCH_VELOCITY = 1.45;
const SEARCH_EXIT_RESPONSE = 0.22;
const SEARCH_EXIT_DAMPING = 1.0;

export function useMacSearchMotion({
  open,
  onClose,
  originRect = null,
  resolveOriginRect,
  getOriginRadiusPx,
  getTargetRadiusPx,
  surfaceTone,
  onExitStart,
}: UseMacSearchMotionOptions): UseMacSearchMotionResult {
  const panelAnchorRef = useRef<HTMLDivElement | null>(null);
  const glassShellRef = useRef<HTMLDivElement | null>(null);
  const contentClipRef = useRef<HTMLDivElement | null>(null);
  const expandedContentRef = useRef<HTMLDivElement | null>(null);
  const compactPreviewRef = useRef<HTMLDivElement | null>(null);
  const dropdownMotionRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);

  const [isSettledOpen, setIsSettledOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const isSettledOpenRef = useRef(false);
  const isClosingRef = useRef(false);
  const prevOpenRef = useRef(false);
  const capturedOriginRef = useRef<OriginRect | null>(null);
  const baseRectRef = useRef<OriginRect | null>(null);
  const geomRef = useRef<SearchMorphGeometry | null>(null);
  const springRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const modeRef = useRef<'enter' | 'exit'>('enter');
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef(0);
  const fallbackTimerRef = useRef<number | null>(null);
  const reducedAnimsRef = useRef<Animation[]>([]);

  const onCloseRef = useRef(onClose);
  const onExitStartRef = useRef(onExitStart);
  const resolveOriginRef = useRef(resolveOriginRect);
  const originRectRef = useRef(originRect);
  const getOriginRadiusPxRef = useRef(getOriginRadiusPx);
  const getTargetRadiusPxRef = useRef(getTargetRadiusPx);
  const surfaceToneRef = useRef(surfaceTone);

  onCloseRef.current = onClose;
  onExitStartRef.current = onExitStart;
  resolveOriginRef.current = resolveOriginRect;
  originRectRef.current = originRect;
  getOriginRadiusPxRef.current = getOriginRadiusPx;
  getTargetRadiusPxRef.current = getTargetRadiusPx;
  surfaceToneRef.current = surfaceTone;

  const stopMotionHandles = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (reducedAnimsRef.current.length > 0) {
      reducedAnimsRef.current.forEach((a) => a.cancel());
      reducedAnimsRef.current = [];
    }
  }, []);

  const syncGlassShellToRect = useCallback(
    (
      left: number,
      top: number,
      width: number,
      height: number,
      radius: number,
      cp: number
    ) => {
      const shellEl = glassShellRef.current;
      if (!shellEl) return;
      shellEl.style.transform = `translate3d(${left.toFixed(2)}px, ${top.toFixed(2)}px, 0)`;
      shellEl.style.width = `${Math.max(1, width).toFixed(2)}px`;
      shellEl.style.height = `${Math.max(1, height).toFixed(2)}px`;
      const surfaceEl =
        shellEl.firstElementChild instanceof HTMLElement ? shellEl.firstElementChild : null;
      applySearchShellMaterial(shellEl, surfaceEl, surfaceToneRef.current, radius, cp);
    },
    []
  );

  const applyFrame = useCallback(
    (p: number, mode: 'enter' | 'exit') => {
      const geom = geomRef.current;
      const anchorEl = panelAnchorRef.current;
      const shellEl = glassShellRef.current;
      const clipEl = contentClipRef.current;
      const expandedEl = expandedContentRef.current;
      const compactEl = compactPreviewRef.current;
      const dropdownEl = dropdownMotionRef.current;
      const backdropEl = backdropRef.current;
      if (!geom || !anchorEl || !clipEl) return;

      const cp = Math.min(1, Math.max(0, p));
      const tx = geom.dx * (1 - p);
      const ty = geom.dy * (1 - p);
      const scale = Math.max(0.08, geom.s0 + (1 - geom.s0) * p);

      const screenW = geom.hasOrigin
        ? Math.max(48, geom.ow + (geom.tw - geom.ow) * p)
        : geom.tw * scale;
      const screenH = geom.th * scale;
      const layoutW = screenW / scale;

      anchorEl.style.width = geom.hasOrigin ? `${layoutW.toFixed(2)}px` : '';
      anchorEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;

      const screenLeft = geom.targetCenterX + tx - screenW / 2;
      const screenTop = geom.targetCenterY + ty - screenH / 2;
      const screenRadius = geom.originRadius + (geom.targetRadius - geom.originRadius) * cp;
      syncGlassShellToRect(screenLeft, screenTop, screenW, screenH, screenRadius, cp);

      if (!geom.hasOrigin) {
        const fade = smoothstep(0.0, 0.9, cp);
        if (shellEl) shellEl.style.opacity = fade.toFixed(4);
        clipEl.style.opacity = fade.toFixed(4);
        if (expandedEl) {
          expandedEl.style.opacity = '1';
          expandedEl.style.transform = '';
        }
        if (compactEl) {
          compactEl.style.opacity = '0';
          compactEl.style.visibility = 'hidden';
        }
      } else {
        if (shellEl) shellEl.style.opacity = '';
        clipEl.style.opacity = '';

        // 等功率正余弦交叉叠化：两层流体宽度始终对齐四边，光学合成总不透明度全程 >= 91%，消除半途熄灭闪烁
        const mixT = smoothstep(0.04, 0.78, cp);
        const theta = mixT * (Math.PI * 0.5);
        const expandedOpacity = Math.sin(theta);
        const compactOpacity = Math.cos(theta);

        if (expandedEl) {
          expandedEl.style.opacity = expandedOpacity.toFixed(4);
          expandedEl.style.transform = '';
        }

        if (compactEl) {
          if (compactOpacity <= 0.002) {
            compactEl.style.opacity = '0';
            compactEl.style.visibility = 'hidden';
          } else {
            const invScale = 1 / scale;
            compactEl.style.visibility = 'visible';
            compactEl.style.width = `${screenW.toFixed(2)}px`;
            compactEl.style.height = `${screenH.toFixed(2)}px`;
            compactEl.style.opacity = compactOpacity.toFixed(4);
            compactEl.style.transform = `translate3d(-50%, -50%, 0) scale(${invScale.toFixed(4)})`;
          }
        }
      }

      if (dropdownEl && mode === 'exit') {
        const dropP = smoothstep(0.56, 0.98, cp);
        const dropY = -10 * (1 - dropP);
        const dropScale = 0.965 + 0.035 * dropP;
        dropdownEl.style.opacity = dropP.toFixed(4);
        dropdownEl.style.transform = `translate3d(0, ${dropY.toFixed(2)}px, 0) scale(${dropScale.toFixed(4)})`;
      }

      if (backdropEl) {
        const backdropP = smoothstep(0.0, 0.86, cp);
        backdropEl.style.opacity = backdropP.toFixed(4);
      }
    },
    [syncGlassShellToRect]
  );

  const syncSettledGlassBounds = useCallback(() => {
    const anchorEl = panelAnchorRef.current;
    if (!anchorEl) return;
    const rect = getElementOriginRect(anchorEl);
    if (!rect) return;
    baseRectRef.current = rect;
    const targetRadius = getTargetRadiusPxRef.current();
    syncGlassShellToRect(rect.left, rect.top, rect.width, rect.height, targetRadius, 1);
  }, [syncGlassShellToRect]);

  const applySettledOpenStyles = useCallback(() => {
    if (panelAnchorRef.current) {
      panelAnchorRef.current.style.width = '';
      panelAnchorRef.current.style.transform = '';
    }
    if (glassShellRef.current) {
      glassShellRef.current.style.opacity = '';
    }
    if (contentClipRef.current) {
      contentClipRef.current.style.opacity = '';
      contentClipRef.current.style.clipPath = '';
    }
    syncSettledGlassBounds();
    if (expandedContentRef.current) {
      expandedContentRef.current.style.opacity = '';
      expandedContentRef.current.style.transform = '';
    }
    if (compactPreviewRef.current) {
      compactPreviewRef.current.style.opacity = '0';
      compactPreviewRef.current.style.visibility = 'hidden';
    }
    if (dropdownMotionRef.current) {
      dropdownMotionRef.current.style.opacity = '';
      dropdownMotionRef.current.style.transform = '';
    }
    if (backdropRef.current) {
      backdropRef.current.style.opacity = '';
    }
  }, [syncSettledGlassBounds]);

  useEffect(() => {
    if (!open || !isSettledOpen) return;
    const anchorEl = panelAnchorRef.current;
    if (!anchorEl) return;

    syncSettledGlassBounds();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => syncSettledGlassBounds());
      ro.observe(anchorEl);
    }
    window.addEventListener('resize', syncSettledGlassBounds);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncSettledGlassBounds);
    };
  }, [open, isSettledOpen, surfaceTone, syncSettledGlassBounds]);

  const startSpringLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastTimeRef.current = performance.now();

    const tick = (now: number) => {
      const anchorEl = panelAnchorRef.current;
      if (!anchorEl) {
        rafRef.current = null;
        return;
      }

      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTimeRef.current) / 1000));
      lastTimeRef.current = now;
      const mode = modeRef.current;
      const target = mode === 'enter' ? 1 : 0;
      const response = mode === 'enter' ? SEARCH_ENTER_RESPONSE : SEARCH_EXIT_RESPONSE;
      const damping = mode === 'enter' ? SEARCH_ENTER_DAMPING : SEARCH_EXIT_DAMPING;

      const subSteps = Math.max(1, Math.ceil(rawDt / (1 / 120)));
      const subDt = rawDt / subSteps;
      let next = springRef.current;
      for (let i = 0; i < subSteps; i++) {
        next = stepSpring(next, target, subDt, response, damping);
      }
      springRef.current = next;

      if (mode === 'enter') {
        if (Math.abs(1 - next.value) < 0.0012 && Math.abs(next.velocity) < 0.014) {
          springRef.current = { value: 1, velocity: 0 };
          rafRef.current = null;
          isSettledOpenRef.current = true;
          applySettledOpenStyles();
          setIsSettledOpen(true);
          return;
        }
        applyFrame(next.value, 'enter');
        rafRef.current = requestAnimationFrame(tick);
      } else {
        if (next.value <= 0.0008 && Math.abs(next.velocity) <= 0.018) {
          springRef.current = { value: 0, velocity: 0 };
          rafRef.current = null;
          if (fallbackTimerRef.current !== null) {
            window.clearTimeout(fallbackTimerRef.current);
            fallbackTimerRef.current = null;
          }
          // 同帧同步提交 React 卸载与桌面源卡片显现，避免异步调度跨帧造成空窗或双层半透明叠加闪烁
          flushSync(() => {
            onCloseRef.current();
          });
          return;
        }
        applyFrame(next.value, 'exit');
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [applyFrame, applySettledOpenStyles]);

  useEffect(() => {
    if (!open) {
      const surfaceEl =
        glassShellRef.current?.firstElementChild instanceof HTMLElement
          ? glassShellRef.current.firstElementChild
          : null;
      removeLiveSquircle(surfaceEl);
      prevOpenRef.current = false;
      capturedOriginRef.current = null;
      baseRectRef.current = null;
      geomRef.current = null;
      isClosingRef.current = false;
      isSettledOpenRef.current = false;
      setIsClosing(false);
      setIsSettledOpen(false);
      stopMotionHandles();
    }
  }, [open, stopMotionHandles]);

  useEffect(() => {
    const shell = glassShellRef;
    return () => {
      const surfaceEl =
        shell.current?.firstElementChild instanceof HTMLElement
          ? shell.current.firstElementChild
          : null;
      removeLiveSquircle(surfaceEl);
    };
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    if (prevOpenRef.current) return;
    prevOpenRef.current = true;
    isClosingRef.current = false;
    isSettledOpenRef.current = false;
    modeRef.current = 'enter';
    setIsClosing(false);
    setIsSettledOpen(false);

    if (!capturedOriginRef.current) {
      capturedOriginRef.current =
        originRectRef.current ?? resolveOriginRef.current?.() ?? consumeRecentOriginRect();
    }

    const anchorEl = panelAnchorRef.current;
    const clipEl = contentClipRef.current;
    if (!anchorEl || !clipEl) return;

    stopMotionHandles();

    if (prefersReducedMotion()) {
      isSettledOpenRef.current = true;
      applySettledOpenStyles();
      setIsSettledOpen(true);
      const targets = [glassShellRef.current, clipEl, backdropRef.current];
      const anims: Animation[] = [];
      targets.forEach((el) => {
        if (el && typeof el.animate === 'function') {
          anims.push(
            el.animate([{ opacity: 0 }, { opacity: 1 }], {
              duration: 145,
              easing: 'ease-out',
            })
          );
        }
      });
      reducedAnimsRef.current = anims;
      return () => {
        if (!isClosingRef.current) {
          prevOpenRef.current = false;
          stopMotionHandles();
        }
      };
    }

    anchorEl.style.width = '';
    anchorEl.style.transform = '';
    const targetRect = getElementOriginRect(anchorEl);
    baseRectRef.current = targetRect;
    const geom = computeSearchMorphGeometry(
      capturedOriginRef.current,
      targetRect,
      getOriginRadiusPxRef.current(),
      getTargetRadiusPxRef.current()
    );
    geomRef.current = geom;

    springRef.current = { value: 0, velocity: SEARCH_ENTER_LAUNCH_VELOCITY };
    applyFrame(0, 'enter');
    startSpringLoop();

    return () => {
      if (!isClosingRef.current) {
        prevOpenRef.current = false;
        stopMotionHandles();
      } else if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
    };
  }, [
    open,
    applyFrame,
    applySettledOpenStyles,
    startSpringLoop,
    stopMotionHandles,
  ]);

  const requestClose = useCallback(() => {
    if (isClosingRef.current) return;
    const anchorEl = panelAnchorRef.current;
    const clipEl = contentClipRef.current;
    if (!anchorEl || !clipEl) {
      onExitStartRef.current?.();
      onCloseRef.current();
      return;
    }

    const wasSettled = isSettledOpenRef.current;
    isClosingRef.current = true;
    isSettledOpenRef.current = false;
    modeRef.current = 'exit';
    setIsClosing(true);
    onExitStartRef.current?.();

    if (prefersReducedMotion()) {
      stopMotionHandles();
      let finished = false;
      const finishReduced = () => {
        if (finished) return;
        finished = true;
        stopMotionHandles();
        onCloseRef.current();
      };
      const targets = [
        glassShellRef.current,
        clipEl,
        dropdownMotionRef.current,
        backdropRef.current,
      ];
      const anims: Animation[] = [];
      targets.forEach((el) => {
        if (el && typeof el.animate === 'function') {
          anims.push(
            el.animate([{ opacity: 1 }, { opacity: 0 }], {
              duration: 135,
              easing: 'ease-out',
              fill: 'forwards',
            })
          );
        }
      });
      reducedAnimsRef.current = anims;
      if (anims[0]) {
        anims[0].onfinish = finishReduced;
      }
      fallbackTimerRef.current = window.setTimeout(finishReduced, 185);
      return;
    }

    if (wasSettled) {
      anchorEl.style.width = '';
      anchorEl.style.transform = '';
      baseRectRef.current = getElementOriginRect(anchorEl) ?? baseRectRef.current;
      springRef.current = { value: 1, velocity: 0 };
    }

    const latestOrigin = resolveOriginRef.current?.() ?? capturedOriginRef.current;
    const geom = computeSearchMorphGeometry(
      latestOrigin,
      baseRectRef.current,
      getOriginRadiusPxRef.current(),
      getTargetRadiusPxRef.current()
    );
    geomRef.current = geom;

    setIsSettledOpen(false);
    applyFrame(springRef.current.value, 'exit');
    startSpringLoop();

    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
    }
    fallbackTimerRef.current = window.setTimeout(() => {
      stopMotionHandles();
      onCloseRef.current();
    }, 520);
  }, [applyFrame, startSpringLoop, stopMotionHandles]);

  return {
    panelAnchorRef,
    glassShellRef,
    contentClipRef,
    expandedContentRef,
    compactPreviewRef,
    dropdownMotionRef,
    backdropRef,
    isSettledOpen,
    isClosing,
    requestClose,
  };
}
