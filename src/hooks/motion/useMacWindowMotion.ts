import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  alignSeriesLength,
  prefersReducedMotion,
  sampleAnalyticSpring,
  smoothstep,
} from '../../utils/spring';
import {
  computeOriginOffset,
  computeOriginScale,
  consumeRecentOriginRect,
  getElementOriginRect,
  type OriginRect,
} from '../../utils/originRect';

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
  skipEnterAnimation?: boolean;
  autoCaptureOrigin?: boolean;
  animateOpacity?: boolean;
  animateBackdropOpacity?: boolean;
  onExitStart?: () => void;
  onEnterComplete?: () => void;
}

export interface UseMacWindowMotionResult {
  dialogRef: React.RefObject<HTMLDivElement | null>;
  backdropRef: React.RefObject<HTMLDivElement | null>;
  isClosing: boolean;
  requestClose: () => void;
}

export interface WindowEnterStyleTarget {
  opacity: string;
  visibility?: string;
  transform?: string;
}

export function prepareWindowEnterStyles(
  dialogStyle: WindowEnterStyleTarget,
  backdropStyle: WindowEnterStyleTarget | null | undefined,
  skipEnterAnimation?: boolean
): void {
  if (skipEnterAnimation) {
    dialogStyle.transform = '';
    return;
  }
  dialogStyle.opacity = '';
  dialogStyle.visibility = '';
  if (backdropStyle) {
    backdropStyle.opacity = '';
  }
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
  skipEnterAnimation = false,
  autoCaptureOrigin = true,
  animateOpacity = true,
  animateBackdropOpacity = true,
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
    skipEnterAnimation,
    autoCaptureOrigin,
    animateOpacity,
    animateBackdropOpacity,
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
    skipEnterAnimation,
    autoCaptureOrigin,
    animateOpacity,
    animateBackdropOpacity,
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

    prepareWindowEnterStyles(
      dialogEl.style,
      backdropEl?.style,
      cfg.skipEnterAnimation
    );

    clearPendingAnimations();
    if (cfg.skipEnterAnimation) {
      baseRectRef.current = getElementOriginRect(dialogEl);
      onEnterCompleteRef.current?.();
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

    if (
      backdropEl &&
      cfg.animateBackdropOpacity &&
      typeof backdropEl.animate === 'function'
    ) {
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
