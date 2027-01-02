import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  alignSeriesLength,
  computeLaunchVelocity,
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
  animateExitOpacity?: boolean;
  animateBackdropOpacity?: boolean;
  contentRef?: React.RefObject<HTMLElement | null>;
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
  skipEnterAnimation?: boolean,
  contentStyle?: WindowEnterStyleTarget | null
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
  if (contentStyle) {
    contentStyle.opacity = '';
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
  offsetDamp = 0.24,
  maxOffsetPx = 220,
  matchOriginScale = false,
  initialScale = 0.93,
  response = 0.21,
  dampingRatio = 1.0,
  exitDurationMs = 155,
  fullscreen = false,
  skipEnterAnimation = false,
  autoCaptureOrigin = true,
  animateOpacity = true,
  animateExitOpacity = true,
  animateBackdropOpacity = true,
  contentRef,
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
  const contentRefHolder = useRef(contentRef);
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
    animateExitOpacity,
    animateBackdropOpacity,
  });

  onCloseRef.current = onClose;
  onExitStartRef.current = onExitStart;
  onEnterCompleteRef.current = onEnterComplete;
  resolveOriginRef.current = resolveOriginRect;
  originRectRef.current = originRect;
  fullscreenRef.current = fullscreen;
  contentRefHolder.current = contentRef;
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
    animateExitOpacity,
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
      if (contentRefHolder.current?.current) {
        contentRefHolder.current.current.style.opacity = '';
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
    const contentEl = contentRefHolder.current?.current ?? null;
    if (!dialogEl || typeof dialogEl.animate !== 'function') {
      onEnterCompleteRef.current?.();
      return;
    }

    prepareWindowEnterStyles(
      dialogEl.style,
      backdropEl?.style,
      cfg.skipEnterAnimation,
      contentEl?.style ?? null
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
    const targetResponse = isFullscreen ? 0.21 : cfg.response;
    const targetDamping = isFullscreen ? 1.0 : cfg.dampingRatio;
    const launchVelocity = computeLaunchVelocity(0, 1, targetResponse, 0.85);
    const posSpring = sampleAnalyticSpring(0, 1, launchVelocity, {
      response: targetResponse,
      dampingRatio: targetDamping,
      precision: 0.0035,
      velocityThreshold: 0.08,
      maxDurationMs: isFullscreen ? 250 : 280,
    });
    const scaleResponse = isFullscreen ? 0.21 : Math.min(0.28, targetResponse * 1.04);
    const scaleSpring = sampleAnalyticSpring(
      0,
      1,
      computeLaunchVelocity(0, 1, scaleResponse, 0.85),
      {
        response: scaleResponse,
        dampingRatio: targetDamping,
        precision: 0.0035,
        velocityThreshold: 0.08,
        maxDurationMs: isFullscreen ? 250 : 290,
      }
    );

    const frameCount = Math.max(posSpring.values.length, scaleSpring.values.length);
    const durationMs = Math.max(posSpring.durationMs, scaleSpring.durationMs);

    const posSeries = alignSeriesLength(posSpring.values, frameCount, 1);
    const scaleSeries = alignSeriesLength(scaleSpring.values, frameCount, 1);
    const fadeInSpanFrames = Math.max(1, Math.round((Math.min(145, durationMs) / durationMs) * (frameCount - 1)));

    const keyframes: Keyframe[] = posSeries.map((posP, i) => {
      const tx = dx * (1 - posP);
      const ty = dy * (1 - posP);
      const sc = Math.max(0.05, startScale + (1 - startScale) * scaleSeries[i]);
      const transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
      if (!cfg.animateOpacity) {
        return { transform };
      }
      const presence = smoothstep(0, 1, Math.min(1, i / fadeInSpanFrames));
      const op = cfg.matchOriginScale ? 0.54 + 0.46 * presence : presence;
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
      !cfg.animateOpacity &&
      contentEl &&
      typeof contentEl.animate === 'function'
    ) {
      anims.push(
        contentEl.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: Math.min(145, durationMs),
          easing: 'cubic-bezier(0, 0, 0, 1)',
        })
      );
    }

    if (
      backdropEl &&
      cfg.animateBackdropOpacity &&
      typeof backdropEl.animate === 'function'
    ) {
      anims.push(
        backdropEl.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: Math.min(160, durationMs),
          easing: 'cubic-bezier(0, 0, 0, 1)',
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
      ? 115
      : cfg.matchOriginScale
      ? Math.max(195, cfg.exitDurationMs)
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
      closeTimerRef.current = window.setTimeout(finishClose, duration + 45);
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
      : { dx: 0, dy: fullscreenRef.current ? 0 : 8 };
    const endScale =
      hasOrigin && cfg.matchOriginScale
        ? computeOriginScale(latestOrigin, currentTargetRect)
        : fullscreenRef.current
        ? 0.97
        : Math.max(0.91, cfg.initialScale);

    const startPose = parseTransformPose(currentTransform);
    const startTransform = `translate3d(${startPose.tx.toFixed(2)}px, ${startPose.ty.toFixed(2)}px, 0) scale(${startPose.scale.toFixed(4)})`;
    const endTransform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${endScale.toFixed(4)})`;
    const shouldFadeOutDialog = cfg.animateOpacity || cfg.animateExitOpacity;

    const exitKeyframes: Keyframe[] = shouldFadeOutDialog
      ? [
          { transform: startTransform, opacity: startOpacity },
          { transform: endTransform, opacity: 0 },
        ]
      : [{ transform: startTransform }, { transform: endTransform }];

    const dialogAnim = dialogEl.animate(exitKeyframes, {
      duration,
      easing: 'cubic-bezier(0.3, 0, 0.8, 0.15)',
      fill: 'forwards',
    });

    const anims: Animation[] = [dialogAnim];
    if (backdropEl && typeof backdropEl.animate === 'function') {
      anims.push(
        backdropEl.animate([{ opacity: startBackdropOpacity }, { opacity: 0 }], {
          duration: Math.min(150, duration),
          easing: 'cubic-bezier(0.3, 0, 1, 1)',
          fill: 'forwards',
        })
      );
    }

    activeAnimsRef.current = anims;
    dialogAnim.onfinish = finishClose;
    closeTimerRef.current = window.setTimeout(finishClose, duration + 45);
  }, [clearPendingAnimations]);

  return { dialogRef, backdropRef, isClosing, requestClose };
}
