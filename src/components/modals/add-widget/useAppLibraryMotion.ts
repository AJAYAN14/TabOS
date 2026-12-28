import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  consumeRecentOriginRect,
  getElementOriginRect,
  type OriginRect,
} from '../../../utils/originRect';
import {
  prefersReducedMotion,
  smoothstep,
  SPRING_DT,
  stepSpring,
  type SpringState,
} from '../../../utils/spring';
import {
  CATEGORY_PANEL_RADIUS_PX,
  computeCategoryMorphGeometry,
  OVERLAY_ENTER_DAMPING,
  OVERLAY_ENTER_RESPONSE,
  OVERLAY_EXIT_DAMPING,
  OVERLAY_EXIT_RESPONSE,
  POD_COLLAPSE_DAMPING,
  POD_COLLAPSE_RESPONSE,
  POD_EXPAND_DAMPING,
  POD_EXPAND_RESPONSE,
  POD_RADIUS_RATIO,
  type CategoryMorphGeometry,
} from './appLibraryShared';

export interface UseAppLibraryMotionOptions {
  open: boolean;
  isDark: boolean;
  activeCategoryId: string | null;
  setActiveCategoryId: (id: string | null) => void;
  setIsCategoryClosing: (closing: boolean) => void;
  onClearContextMenu: () => void;
  onClose: () => void;
  onExitStart?: () => void;
}

export function useAppLibraryMotion({
  open,
  isDark,
  activeCategoryId,
  setActiveCategoryId,
  setIsCategoryClosing,
  onClearContextMenu,
  onClose,
  onExitStart,
}: UseAppLibraryMotionOptions) {
  const backdropBlurRef = useRef<HTMLDivElement | null>(null);
  const stageContentRef = useRef<HTMLDivElement | null>(null);
  const overlaySpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const overlayModeRef = useRef<'enter' | 'exit'>('enter');
  const overlayRafRef = useRef<number | null>(null);
  const overlayLastTimeRef = useRef(0);
  const overlayOriginOffsetRef = useRef<{ dx: number; dy: number }>({
    dx: 0,
    dy: 42,
  });
  const podStaggerElementsRef = useRef<(HTMLDivElement | null)[]>([]);
  const podStaggerByIdRef = useRef<Record<string, HTMLDivElement | null>>({});
  const [isOverlayClosing, setIsOverlayClosing] = useState(false);
  const isOverlayClosingRef = useRef(false);

  const onCloseRef = useRef(onClose);
  const onExitStartRef = useRef(onExitStart);
  const onClearContextMenuRef = useRef(onClearContextMenu);
  onCloseRef.current = onClose;
  onExitStartRef.current = onExitStart;
  onClearContextMenuRef.current = onClearContextMenu;

  const podElementsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const categoryOriginRef = useRef<OriginRect | null>(null);
  const categoryBaseRectRef = useRef<OriginRect | null>(null);
  const categoryPanelRef = useRef<HTMLDivElement | null>(null);
  const categoryGlassShellRef = useRef<HTMLDivElement | null>(null);
  const categoryClipRef = useRef<HTMLDivElement | null>(null);
  const categoryContentRef = useRef<HTMLDivElement | null>(null);
  const categoryMiniPreviewRef = useRef<HTMLDivElement | null>(null);
  const categoryBackdropRef = useRef<HTMLDivElement | null>(null);
  const categoryBackdropBlurRef = useRef<HTMLDivElement | null>(null);
  const categoryHeaderRef = useRef<HTMLElement | null>(null);
  const categorySpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const categoryModeRef = useRef<'enter' | 'exit'>('enter');
  const categoryIsClosingRef = useRef(false);
  const categoryIsSettledRef = useRef(false);
  const prevActiveCategoryIdRef = useRef<string | null>(null);
  const categoryRafRef = useRef<number | null>(null);
  const categoryLastTimeRef = useRef(0);
  const categoryGeomRef = useRef<CategoryMorphGeometry | null>(null);
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;

  const registerPodEl = useCallback(
    (catId: string, el: HTMLDivElement | null) => {
      podElementsRef.current[catId] = el;
    },
    []
  );

  const applyCategoryBackdropBlur = useCallback((cp: number) => {
    const el = categoryBackdropBlurRef.current;
    if (!el) return;
    const blurP = smoothstep(0, 0.85, Math.max(0, Math.min(1, cp)));
    const blurPx = 14 * blurP;
    const filter = blurPx < 0.2 ? 'none' : `blur(${blurPx.toFixed(1)}px)`;
    el.style.backdropFilter = filter;
    (
      el.style as CSSStyleDeclaration & { WebkitBackdropFilter?: string }
    ).WebkitBackdropFilter = filter;
    el.style.backgroundColor = isDarkRef.current
      ? `rgba(0, 0, 0, ${(0.28 * blurP).toFixed(3)})`
      : `rgba(255, 255, 255, ${(0.16 * blurP).toFixed(3)})`;
  }, []);

  const syncSiblingPodsDim = useCallback((cp: number, activeId: string | null) => {
    const wraps = podStaggerByIdRef.current;
    const dimOpacity = 1 - 0.55 * cp;
    const dimScale = 1 - 0.04 * cp;
    Object.keys(wraps).forEach((id) => {
      const el = wraps[id];
      if (!el) return;
      if (!activeId || id === activeId || cp <= 0.001) {
        el.style.opacity = '';
        el.style.transform = '';
      } else {
        el.style.opacity = dimOpacity.toFixed(4);
        el.style.transform = `scale(${dimScale.toFixed(4)})`;
      }
    });
  }, []);

  const clearOverlayStaggerStyles = useCallback(() => {
    if (categoryHeaderRef.current) {
      categoryHeaderRef.current.style.transform = '';
      categoryHeaderRef.current.style.opacity = '';
    }
    podStaggerElementsRef.current.forEach((el) => {
      if (!el) return;
      el.style.transform = '';
      el.style.opacity = '';
    });
  }, []);

  const applyOverlayFrame = useCallback((rawP: number) => {
    const p = Math.max(0, Math.min(1.08, rawP));
    const clampedOpacity = Math.max(0, Math.min(1, p));
    const isExit = overlayModeRef.current === 'exit';
    const { dx, dy } = overlayOriginOffsetRef.current;

    if (backdropBlurRef.current) {
      // 打开阶段保持毛玻璃底板首帧不透明就绪，退场阶段跟随平滑淡出
      backdropBlurRef.current.style.opacity = isExit
        ? `${clampedOpacity.toFixed(4)}`
        : '1';
    }
    if (stageContentRef.current) {
      const scale = 0.91 + 0.09 * p;
      const tx = dx * (1 - p);
      const ty = dy * (1 - p);
      stageContentRef.current.style.opacity = `${smoothstep(
        0,
        0.58,
        clampedOpacity
      ).toFixed(4)}`;
      stageContentRef.current.style.transform = `translate3d(${tx.toFixed(
        2
      )}px, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    }

    if (categoryHeaderRef.current && !prevActiveCategoryIdRef.current) {
      const headerP = isExit ? clampedOpacity : smoothstep(0.0, 0.56, clampedOpacity);
      const headerY = (isExit ? -8 : -14) * (1 - headerP);
      categoryHeaderRef.current.style.opacity = headerP.toFixed(4);
      categoryHeaderRef.current.style.transform = `translate3d(0, ${headerY.toFixed(
        2
      )}px, 0)`;
    }

    const staggerEls = podStaggerElementsRef.current;
    for (let i = 0; i < staggerEls.length; i++) {
      const el = staggerEls[i];
      if (!el) continue;
      if (isExit) {
        const localScale = 0.93 + 0.07 * clampedOpacity;
        el.style.opacity = clampedOpacity.toFixed(4);
        el.style.transform = `translate3d(0, ${(14 * (1 - clampedOpacity)).toFixed(
          2
        )}px, 0) scale(${localScale.toFixed(4)})`;
      } else {
        const delay = Math.min(0.32, i * 0.026);
        const span = 0.62;
        const linear = Math.max(0, Math.min(1, (rawP - delay) / span));
        const eased = smoothstep(0, 1, linear);
        const overshoot = rawP > delay ? Math.max(0, rawP - 1) * 0.6 : 0;
        const y = 24 * (1 - eased) - overshoot * 8;
        const s = 0.88 + 0.12 * eased + overshoot * 0.02;
        el.style.opacity = smoothstep(0, 0.68, linear).toFixed(4);
        el.style.transform = `translate3d(0, ${y.toFixed(
          2
        )}px, 0) scale(${s.toFixed(4)})`;
      }
    }
  }, []);

  const stopOverlayRaf = useCallback(() => {
    if (overlayRafRef.current !== null) {
      cancelAnimationFrame(overlayRafRef.current);
      overlayRafRef.current = null;
    }
  }, []);

  const runOverlayLoop = useCallback(() => {
    stopOverlayRaf();
    overlayLastTimeRef.current = performance.now();

    const tick = (now: number) => {
      const dtTotal = Math.min(
        0.064,
        Math.max(0.001, (now - overlayLastTimeRef.current) / 1000)
      );
      overlayLastTimeRef.current = now;
      const isEnter = overlayModeRef.current === 'enter';
      const target = isEnter ? 1 : 0;
      const response = isEnter ? OVERLAY_ENTER_RESPONSE : OVERLAY_EXIT_RESPONSE;
      const damping = isEnter ? OVERLAY_ENTER_DAMPING : OVERLAY_EXIT_DAMPING;

      let rem = dtTotal;
      let state = overlaySpringRef.current;
      while (rem > 1e-5) {
        const step = Math.min(SPRING_DT, rem);
        state = stepSpring(state, target, step, response, damping);
        rem -= step;
      }
      overlaySpringRef.current = state;
      applyOverlayFrame(state.value);

      const done =
        Math.abs(state.value - target) < (isEnter ? 0.002 : 0.008) &&
        Math.abs(state.velocity) < 0.03;

      if (done) {
        overlaySpringRef.current = { value: target, velocity: 0 };
        applyOverlayFrame(target);
        overlayRafRef.current = null;
        if (isEnter) {
          if (stageContentRef.current) {
            stageContentRef.current.style.transform = '';
            stageContentRef.current.style.opacity = '1';
          }
          clearOverlayStaggerStyles();
        } else {
          onCloseRef.current();
        }
        return;
      }

      overlayRafRef.current = requestAnimationFrame(tick);
    };

    overlayRafRef.current = requestAnimationFrame(tick);
  }, [applyOverlayFrame, clearOverlayStaggerStyles, stopOverlayRaf]);

  const requestClose = useCallback(() => {
    if (isOverlayClosingRef.current) return;
    isOverlayClosingRef.current = true;
    setIsOverlayClosing(true);
    onClearContextMenuRef.current();
    onExitStartRef.current?.();

    if (prefersReducedMotion()) {
      stopOverlayRaf();
      onCloseRef.current();
      return;
    }

    overlayModeRef.current = 'exit';
    runOverlayLoop();
  }, [runOverlayLoop, stopOverlayRaf]);

  const stopCategoryRaf = useCallback(() => {
    if (categoryRafRef.current !== null) {
      cancelAnimationFrame(categoryRafRef.current);
      categoryRafRef.current = null;
    }
  }, []);

  const syncCategoryGlassShellToRect = useCallback(
    (
      left: number,
      top: number,
      width: number,
      height: number,
      radius: number,
      cp: number
    ) => {
      const shellEl = categoryGlassShellRef.current;
      if (!shellEl) return;
      const dark = isDarkRef.current;
      shellEl.style.transform = `translate3d(${left.toFixed(2)}px, ${top.toFixed(2)}px, 0)`;
      shellEl.style.width = `${Math.max(1, width).toFixed(2)}px`;
      shellEl.style.height = `${Math.max(1, height).toFixed(2)}px`;
      shellEl.style.borderRadius = `${Math.max(0, radius).toFixed(2)}px`;

      const blurProgress = smoothstep(0.06, 0.72, cp);
      const blurPx = 24 * blurProgress;
      const saturatePct = 100 + 80 * blurProgress;
      const blurFilter =
        blurPx < 0.2
          ? 'none'
          : `blur(${blurPx.toFixed(1)}px) saturate(${saturatePct.toFixed(0)}%)`;
      shellEl.style.backdropFilter = blurFilter;
      (
        shellEl.style as CSSStyleDeclaration & { WebkitBackdropFilter?: string }
      ).WebkitBackdropFilter = blurFilter;

      const shadowY = (dark ? 14 : 12) + (dark ? 14 : 12) * cp;
      const shadowBlur = (dark ? 32 : 28) + 40 * cp;
      const shadowAlpha = (dark ? 0.24 : 0.1) + (dark ? 0.32 : 0.12) * cp;
      const borderAlpha = dark ? 0.16 : 0.85;
      shellEl.style.boxShadow = `0 ${shadowY.toFixed(1)}px ${shadowBlur.toFixed(1)}px rgba(${
        dark ? '0, 0, 0' : '15, 23, 42'
      }, ${shadowAlpha.toFixed(3)}), inset 0 0 0 1px rgba(255, 255, 255, ${borderAlpha.toFixed(
        3
      )})`;
    },
    []
  );

  const prepareCategoryMiniPreview = useCallback(
    (geom: CategoryMorphGeometry) => {
      const miniEl = categoryMiniPreviewRef.current;
      if (!miniEl) return;
      if (!geom.hasOrigin) {
        miniEl.style.opacity = '0';
        miniEl.style.visibility = 'hidden';
        return;
      }
      // 固定为原卡片 1:1 屏幕像素尺寸，避免内层 p-[13.5%] 缩放失真
      const screenOriginW = geom.localW0 * geom.s0;
      const screenOriginH = geom.localH0 * geom.s0;
      miniEl.style.width = `${screenOriginW.toFixed(2)}px`;
      miniEl.style.height = `${screenOriginH.toFixed(2)}px`;
    },
    []
  );

  const applyCategoryFrame = useCallback(
    (rawP: number, mode: 'enter' | 'exit') => {
      const geom = categoryGeomRef.current;
      const anchorEl = categoryPanelRef.current;
      const shellEl = categoryGlassShellRef.current;
      const clipEl = categoryClipRef.current;
      const contentEl = categoryContentRef.current;
      const miniEl = categoryMiniPreviewRef.current;
      if (!geom || !anchorEl || !clipEl) return;

      const cp = Math.max(0, Math.min(1, rawP));
      const tx = geom.dx * (1 - rawP);
      const ty = geom.dy * (1 - rawP);

      // 外层仅做平移；形状变化由 1:1 屏幕像素的底壳与 clip-path 完成，避免内部图标被压小突变
      anchorEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(
        2
      )}px, 0)`;

      const screenOriginW = geom.localW0 * geom.s0;
      const screenOriginH = geom.localH0 * geom.s0;
      const screenW = Math.max(1, screenOriginW + (geom.tw - screenOriginW) * rawP);
      const screenH = Math.max(1, screenOriginH + (geom.th - screenOriginH) * rawP);
      const screenLeft = geom.targetCenterX + tx - screenW / 2;
      const screenTop = geom.targetCenterY + ty - screenH / 2;
      const originRadiusPx = Math.min(screenOriginW, screenOriginH) * POD_RADIUS_RATIO;
      const screenRadius = Math.max(
        0,
        originRadiusPx + (geom.targetRadius - originRadiusPx) * cp
      );

      const ix = Math.max(0, (geom.tw - screenW) / 2);
      const iy = Math.max(0, (geom.th - screenH) / 2);
      clipEl.style.clipPath = `inset(${iy.toFixed(2)}px ${ix.toFixed(
        2
      )}px round ${screenRadius.toFixed(2)}px)`;

      syncCategoryGlassShellToRect(
        screenLeft,
        screenTop,
        screenW,
        screenH,
        screenRadius,
        cp
      );

      if (!geom.hasOrigin) {
        const fade = smoothstep(0, 0.9, cp);
        if (shellEl) shellEl.style.opacity = fade.toFixed(4);
        clipEl.style.opacity = fade.toFixed(4);
        if (contentEl) {
          contentEl.style.opacity = '1';
          contentEl.style.transform = '';
        }
        if (miniEl) {
          miniEl.style.opacity = '0';
          miniEl.style.visibility = 'hidden';
        }
      } else {
        if (shellEl) shellEl.style.opacity = '';
        clipEl.style.opacity = '';
        if (contentEl) {
          const contentOpacity =
            mode === 'enter'
              ? smoothstep(0.18, 0.78, cp)
              : smoothstep(0.42, 0.94, cp);
          const contentScale = 0.94 + 0.06 * cp;
          contentEl.style.opacity = contentOpacity.toFixed(4);
          contentEl.style.transform = `scale(${contentScale.toFixed(4)})`;
        }
        if (miniEl) {
          const miniOpacity =
            mode === 'enter'
              ? 1 - smoothstep(0.02, 0.36, cp)
              : 1 - smoothstep(0.02, 0.56, cp);
          if (miniOpacity <= 0.002) {
            miniEl.style.opacity = '0';
            miniEl.style.visibility = 'hidden';
          } else {
            const miniLeft = geom.targetCenterX + tx - screenOriginW / 2;
            const miniTop = geom.targetCenterY + ty - screenOriginH / 2;
            miniEl.style.visibility = 'visible';
            miniEl.style.opacity = miniOpacity.toFixed(4);
            miniEl.style.transform = `translate3d(${miniLeft.toFixed(
              2
            )}px, ${miniTop.toFixed(2)}px, 0)`;
          }
        }
      }

      if (categoryHeaderRef.current) {
        categoryHeaderRef.current.style.opacity = (1 - 0.65 * cp).toFixed(4);
      }
      applyCategoryBackdropBlur(cp);
      syncSiblingPodsDim(cp, prevActiveCategoryIdRef.current);
    },
    [applyCategoryBackdropBlur, syncCategoryGlassShellToRect, syncSiblingPodsDim]
  );

  const syncSettledCategoryGlass = useCallback(() => {
    const anchorEl = categoryPanelRef.current;
    if (!anchorEl) return;
    const rect = getElementOriginRect(anchorEl);
    if (!rect) return;
    categoryBaseRectRef.current = rect;
    syncCategoryGlassShellToRect(
      rect.left,
      rect.top,
      rect.width,
      rect.height,
      CATEGORY_PANEL_RADIUS_PX,
      1
    );
    if (categoryClipRef.current) {
      categoryClipRef.current.style.clipPath = `inset(0px 0px round ${CATEGORY_PANEL_RADIUS_PX}px)`;
    }
  }, [syncCategoryGlassShellToRect]);

  const applySettledCategoryStyles = useCallback(() => {
    if (categoryPanelRef.current) {
      categoryPanelRef.current.style.transform = '';
    }
    if (categoryGlassShellRef.current) {
      categoryGlassShellRef.current.style.opacity = '';
    }
    if (categoryClipRef.current) {
      categoryClipRef.current.style.opacity = '';
    }
    syncSettledCategoryGlass();
    if (categoryContentRef.current) {
      categoryContentRef.current.style.opacity = '';
      categoryContentRef.current.style.transform = '';
    }
    if (categoryMiniPreviewRef.current) {
      categoryMiniPreviewRef.current.style.opacity = '0';
      categoryMiniPreviewRef.current.style.visibility = 'hidden';
    }
    if (categoryHeaderRef.current) {
      categoryHeaderRef.current.style.opacity = '0.35';
    }
    applyCategoryBackdropBlur(1);
    syncSiblingPodsDim(1, prevActiveCategoryIdRef.current);
  }, [applyCategoryBackdropBlur, syncSettledCategoryGlass, syncSiblingPodsDim]);

  const syncCategoryGeometry = useCallback(
    (catId: string, fallbackOrigin?: OriginRect | null) => {
      const panelEl = categoryPanelRef.current;
      if (!panelEl) return;
      const savedTransform = panelEl.style.transform;
      panelEl.style.transform = '';
      const targetRect = getElementOriginRect(panelEl);
      panelEl.style.transform = savedTransform;
      if (targetRect) {
        categoryBaseRectRef.current = targetRect;
      }

      const livePodEl = podElementsRef.current[catId] ?? null;
      const origin =
        getElementOriginRect(livePodEl) ??
        fallbackOrigin ??
        categoryOriginRef.current;

      const geom = computeCategoryMorphGeometry(
        origin,
        categoryBaseRectRef.current,
        CATEGORY_PANEL_RADIUS_PX
      );
      categoryGeomRef.current = geom;
      prepareCategoryMiniPreview(geom);
    },
    [prepareCategoryMiniPreview]
  );

  const runCategoryLoop = useCallback(() => {
    stopCategoryRaf();
    categoryLastTimeRef.current = performance.now();

    const tick = (now: number) => {
      const dtTotal = Math.min(
        0.05,
        Math.max(0.001, (now - categoryLastTimeRef.current) / 1000)
      );
      categoryLastTimeRef.current = now;
      const mode = categoryModeRef.current;
      const isEnter = mode === 'enter';
      const target = isEnter ? 1 : 0;
      const response = isEnter ? POD_EXPAND_RESPONSE : POD_COLLAPSE_RESPONSE;
      const damping = isEnter ? POD_EXPAND_DAMPING : POD_COLLAPSE_DAMPING;

      const subSteps = Math.max(1, Math.ceil(dtTotal / (1 / 120)));
      const subDt = dtTotal / subSteps;
      let state = categorySpringRef.current;
      for (let i = 0; i < subSteps; i++) {
        state = stepSpring(state, target, subDt, response, damping);
      }
      categorySpringRef.current = state;

      const done = isEnter
        ? Math.abs(1 - state.value) < 0.0015 && Math.abs(state.velocity) < 0.016
        : state.value <= 0.0028 && state.velocity <= 0.04;

      if (done) {
        categorySpringRef.current = { value: target, velocity: 0 };
        categoryRafRef.current = null;
        if (isEnter) {
          categoryIsSettledRef.current = true;
          applySettledCategoryStyles();
        } else {
          applyCategoryFrame(0, 'exit');
          if (categoryHeaderRef.current) {
            categoryHeaderRef.current.style.opacity = '';
          }
          applyCategoryBackdropBlur(0);
          syncSiblingPodsDim(0, null);
          categoryIsClosingRef.current = false;
          categoryIsSettledRef.current = false;
          prevActiveCategoryIdRef.current = null;
          categoryGeomRef.current = null;
          categoryBaseRectRef.current = null;
          setActiveCategoryId(null);
          setIsCategoryClosing(false);
        }
        return;
      }

      applyCategoryFrame(state.value, mode);
      categoryRafRef.current = requestAnimationFrame(tick);
    };

    categoryRafRef.current = requestAnimationFrame(tick);
  }, [
    applyCategoryBackdropBlur,
    applyCategoryFrame,
    applySettledCategoryStyles,
    setActiveCategoryId,
    setIsCategoryClosing,
    stopCategoryRaf,
    syncSiblingPodsDim,
  ]);

  const handleExpandCategory = useCallback(
    (categoryId: string, originRect: OriginRect | null) => {
      onClearContextMenuRef.current();
      const nextOrigin =
        originRect ??
        getElementOriginRect(podElementsRef.current[categoryId] ?? null);
      categoryOriginRef.current = nextOrigin;

      // 关闭途中再次点击同一分类时，直接从当前弹簧进度无缝反转回展开
      if (
        prevActiveCategoryIdRef.current === categoryId &&
        categoryIsClosingRef.current
      ) {
        categoryIsClosingRef.current = false;
        categoryIsSettledRef.current = false;
        categoryModeRef.current = 'enter';
        setIsCategoryClosing(false);
        syncCategoryGeometry(categoryId, nextOrigin);
        runCategoryLoop();
        return;
      }

      categoryIsClosingRef.current = false;
      categoryIsSettledRef.current = false;
      setIsCategoryClosing(false);
      setActiveCategoryId(categoryId);
    },
    [runCategoryLoop, setActiveCategoryId, setIsCategoryClosing, syncCategoryGeometry]
  );

  const closeExpandedCategory = useCallback(() => {
    if (!activeCategoryId || categoryIsClosingRef.current) return;
    onClearContextMenuRef.current();
    if (prefersReducedMotion()) {
      stopCategoryRaf();
      if (categoryHeaderRef.current) {
        categoryHeaderRef.current.style.opacity = '';
      }
      syncSiblingPodsDim(0, null);
      categoryIsClosingRef.current = false;
      categoryIsSettledRef.current = false;
      prevActiveCategoryIdRef.current = null;
      categoryGeomRef.current = null;
      categoryBaseRectRef.current = null;
      setActiveCategoryId(null);
      setIsCategoryClosing(false);
      return;
    }
    const wasSettled = categoryIsSettledRef.current;
    if (wasSettled) {
      categorySpringRef.current = { value: 1, velocity: 0 };
    }
    syncCategoryGeometry(activeCategoryId, categoryOriginRef.current);
    categoryIsClosingRef.current = true;
    categoryIsSettledRef.current = false;
    categoryModeRef.current = 'exit';
    setIsCategoryClosing(true);
    applyCategoryFrame(categorySpringRef.current.value, 'exit');
    runCategoryLoop();
  }, [
    activeCategoryId,
    applyCategoryFrame,
    runCategoryLoop,
    setActiveCategoryId,
    setIsCategoryClosing,
    stopCategoryRaf,
    syncCategoryGeometry,
    syncSiblingPodsDim,
  ]);

  useLayoutEffect(() => {
    if (!activeCategoryId) {
      prevActiveCategoryIdRef.current = null;
      categoryIsClosingRef.current = false;
      categoryIsSettledRef.current = false;
      if (categoryHeaderRef.current) {
        categoryHeaderRef.current.style.opacity = '';
      }
      syncSiblingPodsDim(0, null);
      return;
    }
    if (prevActiveCategoryIdRef.current === activeCategoryId) return;
    prevActiveCategoryIdRef.current = activeCategoryId;
    categoryIsClosingRef.current = false;
    categoryIsSettledRef.current = false;

    syncCategoryGeometry(activeCategoryId, categoryOriginRef.current);
    if (prefersReducedMotion()) {
      categorySpringRef.current = { value: 1, velocity: 0 };
      categoryIsSettledRef.current = true;
      applySettledCategoryStyles();
      return;
    }
    categoryModeRef.current = 'enter';
    categorySpringRef.current = { value: 0, velocity: 1.45 };
    applyCategoryFrame(0, 'enter');
    runCategoryLoop();
  }, [
    activeCategoryId,
    applyCategoryFrame,
    applySettledCategoryStyles,
    runCategoryLoop,
    syncCategoryGeometry,
    syncSiblingPodsDim,
  ]);

  useEffect(() => {
    if (!open || !activeCategoryId) return;
    const handleResize = () => {
      if (categoryIsSettledRef.current && !categoryIsClosingRef.current) {
        syncSettledCategoryGlass();
      }
    };
    let ro: ResizeObserver | null = null;
    const anchorEl = categoryPanelRef.current;
    if (anchorEl && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(handleResize);
      ro.observe(anchorEl);
    }
    window.addEventListener('resize', handleResize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', handleResize);
    };
  }, [open, activeCategoryId, syncSettledCategoryGlass]);

  useLayoutEffect(() => {
    if (!open) return;
    isOverlayClosingRef.current = false;
    setIsOverlayClosing(false);

    const recentOrigin = consumeRecentOriginRect(800);
    if (recentOrigin && typeof window !== 'undefined') {
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      const ox = recentOrigin.left + recentOrigin.width / 2 - vw / 2;
      const oy = recentOrigin.top + recentOrigin.height / 2 - vh / 2;
      overlayOriginOffsetRef.current = {
        dx: Math.max(-96, Math.min(96, ox * 0.22)),
        dy: Math.max(-64, Math.min(72, oy * 0.22)),
      };
    } else {
      overlayOriginOffsetRef.current = { dx: 0, dy: 42 };
    }

    if (prefersReducedMotion()) {
      overlaySpringRef.current = { value: 1, velocity: 0 };
      if (stageContentRef.current) {
        stageContentRef.current.style.transform = '';
        stageContentRef.current.style.opacity = '1';
      }
      if (backdropBlurRef.current) {
        backdropBlurRef.current.style.opacity = '1';
      }
      clearOverlayStaggerStyles();
      return;
    }

    overlayModeRef.current = 'enter';
    overlaySpringRef.current = { value: 0, velocity: 0.9 };
    applyOverlayFrame(0);
    runOverlayLoop();

    return () => {
      stopOverlayRaf();
      stopCategoryRaf();
    };
  }, [
    open,
    applyOverlayFrame,
    clearOverlayStaggerStyles,
    runOverlayLoop,
    stopOverlayRaf,
    stopCategoryRaf,
  ]);

  return {
    backdropBlurRef,
    stageContentRef,
    podStaggerElementsRef,
    podStaggerByIdRef,
    categoryPanelRef,
    categoryGlassShellRef,
    categoryClipRef,
    categoryContentRef,
    categoryMiniPreviewRef,
    categoryBackdropRef,
    categoryBackdropBlurRef,
    categoryHeaderRef,
    isOverlayClosing,
    registerPodEl,
    stopCategoryRaf,
    requestClose,
    handleExpandCategory,
    closeExpandedCategory,
  };
}
