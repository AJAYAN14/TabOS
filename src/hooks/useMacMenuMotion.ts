import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  SPRING_PRESETS,
  computeLaunchVelocity,
  prefersReducedMotion,
  sampleAnalyticSpring,
  smoothstep,
} from '../utils/spring';

export interface MenuPosition {
  x: number;
  y: number;
}

export interface UseMacMenuMotionOptions {
  open: boolean;
  position: MenuPosition | null;
  onClose: () => void;
  viewportPadding?: number;
  fallbackWidth?: number;
  fallbackHeight?: number;
  recalcKey?: string | number;
}

export interface UseMacMenuMotionResult {
  menuRef: React.RefObject<HTMLDivElement | null>;
  coords: { left: number; top: number };
  transformOrigin: string;
  isClosing: boolean;
  requestClose: () => void;
}

function parseMenuScale(transform: string): number {
  if (!transform || transform === 'none' || typeof DOMMatrixReadOnly === 'undefined') {
    return 1;
  }
  try {
    const matrix = new DOMMatrixReadOnly(transform);
    const sx = Math.hypot(matrix.a, matrix.b);
    const sy = Math.hypot(matrix.c, matrix.d);
    const scale = (sx + sy) * 0.5;
    return Number.isFinite(scale) && scale > 0.05 ? scale : 1;
  } catch {
    return 1;
  }
}

export function useMacMenuMotion({
  open,
  position,
  onClose,
  viewportPadding = 8,
  fallbackWidth = 200,
  fallbackHeight = 240,
  recalcKey,
}: UseMacMenuMotionOptions): UseMacMenuMotionResult {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [transformOrigin, setTransformOrigin] = useState('0% 0%');
  const [isClosing, setIsClosing] = useState(false);

  const isClosingRef = useRef(false);
  const animRef = useRef<Animation | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const lastTriggerKeyRef = useRef<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const clearMotion = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (animRef.current) {
      animRef.current.cancel();
      animRef.current = null;
    }
  }, []);

  const posX = position?.x ?? null;
  const posY = position?.y ?? null;
  const hasPosition = posX !== null && posY !== null;

  useEffect(() => {
    if (!open || !hasPosition) {
      const wasClosing = isClosingRef.current;
      lastTriggerKeyRef.current = null;
      isClosingRef.current = false;
      setIsClosing(false);
      clearMotion();
      if (menuRef.current) {
        menuRef.current.style.opacity = '';
        menuRef.current.style.visibility = '';
      }
      if (wasClosing) {
        onCloseRef.current();
      }
    }
  }, [open, hasPosition, clearMotion]);

  useLayoutEffect(() => {
    if (!open || posX === null || posY === null) return;
    const el = menuRef.current;
    const width = el?.offsetWidth || fallbackWidth;
    const height = el?.offsetHeight || fallbackHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = posX;
    let top = posY;
    if (left + width + viewportPadding > vw) {
      left = Math.max(viewportPadding, vw - width - viewportPadding);
    }
    if (top + height + viewportPadding > vh) {
      top = Math.max(viewportPadding, vh - height - viewportPadding);
    }

    const ox = Math.min(width, Math.max(0, posX - left));
    const oy = Math.min(height, Math.max(0, posY - top));
    const origin = `${ox.toFixed(1)}px ${oy.toFixed(1)}px`;

    setCoords((prev) =>
      prev.left === left && prev.top === top ? prev : { left, top }
    );
    setTransformOrigin(origin);

    const triggerKey = `${posX},${posY}`;
    if (lastTriggerKeyRef.current === triggerKey) return;
    lastTriggerKeyRef.current = triggerKey;

    isClosingRef.current = false;
    setIsClosing(false);

    if (!el || typeof el.animate !== 'function') return;

    el.style.opacity = '';
    el.style.visibility = '';
    el.style.transformOrigin = origin;
    clearMotion();

    if (prefersReducedMotion()) {
      animRef.current = el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 110,
        easing: 'ease-out',
      });
      return;
    }

    const startScale = 0.18;
    const emerge = SPRING_PRESETS.EMERGE;
    const scaleSpring = sampleAnalyticSpring(
      0,
      1,
      computeLaunchVelocity(0, 1, emerge.response, emerge.launch),
      {
        response: emerge.response,
        dampingRatio: emerge.dampingRatio,
        maxDurationMs: 280,
      }
    );

    const keyframes: Keyframe[] = scaleSpring.values.map((p) => {
      const sc = Math.max(0.08, startScale + (1 - startScale) * p);
      return {
        transform: `scale(${sc.toFixed(4)})`,
      };
    });
    keyframes[keyframes.length - 1] = {
      transform: 'scale(1)',
    };

    animRef.current = el.animate(keyframes, {
      duration: scaleSpring.durationMs,
      easing: 'linear',
    });
  }, [open, position, viewportPadding, fallbackWidth, fallbackHeight, recalcKey, clearMotion]);

  const requestClose = useCallback(() => {
    if (isClosingRef.current) return;
    const el = menuRef.current;
    if (!el || typeof el.animate !== 'function') {
      onCloseRef.current();
      return;
    }

    isClosingRef.current = true;
    setIsClosing(true);

    const computed = window.getComputedStyle(el);
    const currentScale = parseMenuScale(computed.transform);
    const parsedOpacity = parseFloat(computed.opacity);
    const startOpacity = Number.isFinite(parsedOpacity) ? parsedOpacity : 1;

    clearMotion();

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      isClosingRef.current = false;
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      el.style.opacity = '0';
      el.style.visibility = 'hidden';
      onCloseRef.current();
    };

    if (prefersReducedMotion()) {
      const anim = el.animate([{ opacity: startOpacity }, { opacity: 0 }], {
        duration: 95,
        easing: 'ease-out',
        fill: 'forwards',
      });
      animRef.current = anim;
      anim.onfinish = finish;
      closeTimerRef.current = window.setTimeout(finish, 140);
      return;
    }

    const recede = SPRING_PRESETS.RECEDE;
    const targetScale = 0.84;
    const motionSpring = sampleAnalyticSpring(
      0,
      1,
      computeLaunchVelocity(0, 1, recede.response, recede.launch),
      {
        response: recede.response,
        dampingRatio: recede.dampingRatio,
        maxDurationMs: 165,
      }
    );

    const keyframes: Keyframe[] = motionSpring.values.map((p) => {
      const sc = currentScale + (targetScale - currentScale) * p;
      const op = startOpacity * (1 - smoothstep(0.0, 0.9, p));
      return {
        transform: `scale(${Math.max(0.1, sc).toFixed(4)})`,
        opacity: Math.max(0, op),
      };
    });
    keyframes[keyframes.length - 1] = {
      transform: `scale(${targetScale})`,
      opacity: 0,
    };

    const anim = el.animate(keyframes, {
      duration: motionSpring.durationMs,
      easing: 'linear',
      fill: 'forwards',
    });
    animRef.current = anim;
    anim.onfinish = finish;
    closeTimerRef.current = window.setTimeout(finish, motionSpring.durationMs + 50);
  }, [clearMotion]);

  useEffect(() => {
    return () => clearMotion();
  }, [clearMotion]);

  return {
    menuRef,
    coords,
    transformOrigin,
    isClosing,
    requestClose,
  };
}
