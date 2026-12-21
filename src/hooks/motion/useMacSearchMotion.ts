import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { applyLiveSquircle, removeLiveSquircle } from '../useSquircle';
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
