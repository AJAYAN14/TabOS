import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { APPLE_ICON_RADIUS_RATIO, removeLiveSquircle } from '../useSquircle';
import {
  prefersReducedMotion,
  smoothstep,
  stepSpring,
  type SpringState,
} from '../../utils/spring';
import {
  consumeRecentOriginRect,
  getElementOriginRect,
  type OriginRect,
} from '../../utils/originRect';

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
  footerRef: React.RefObject<HTMLButtonElement | null>;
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
  const footerRef = useRef<HTMLButtonElement | null>(null);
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

  const applyBackdropProgress = useCallback((cp: number, mode: 'enter' | 'exit') => {
    const backdropEl = backdropRef.current;
    if (!backdropEl) return;
    backdropEl.style.opacity =
      mode === 'exit' ? smoothstep(0.0, 0.86, cp).toFixed(4) : '1';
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
      const footerEl = footerRef.current;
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

      if (footerEl) {
        const footerP =
          mode === 'enter' ? smoothstep(0.32, 0.96, cp) : smoothstep(0.62, 0.98, cp);
        const footerY = -(mode === 'enter' ? 10 : 6) * (1 - footerP);
        const footerScale = 0.96 + 0.04 * footerP;
        footerEl.style.opacity = footerP.toFixed(4);
        footerEl.style.transform = `translate3d(0, ${footerY.toFixed(2)}px, 0) scale(${footerScale.toFixed(4)})`;
      }

      applyBackdropProgress(cp, mode);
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
    if (footerRef.current) {
      footerRef.current.style.opacity = '';
      footerRef.current.style.transform = '';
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
    let rafId: number | null = null;
    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        syncSettledGlassBounds();
      });
    };
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scheduleSync);
      ro.observe(anchorEl);
    }
    window.addEventListener('resize', scheduleSync);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', scheduleSync);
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
      const targets = [glassShellRef.current, clipEl, titleRef.current, footerRef.current, backdropRef.current];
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
      const targets = [glassShellRef.current, clipEl, titleRef.current, footerRef.current, backdropRef.current];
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
    footerRef,
    backdropRef,
    isClosing,
    requestClose,
  };
}
