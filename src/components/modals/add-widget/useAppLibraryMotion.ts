import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  consumeRecentOriginRect,
  getAppLibraryDockOriginElement,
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
  APP_LIBRARY_ICON_RADIUS_RATIO,
  CATEGORY_PANEL_RADIUS_PX,
  computeCategoryMorphGeometry,
  computeOverlayEnterGeometry,
  interpolateOverlayShellPose,
  OVERLAY_ENTER_DAMPING,
  OVERLAY_ENTER_RESPONSE,
  OVERLAY_ENTER_VELOCITY,
  OVERLAY_EXIT_DAMPING,
  OVERLAY_EXIT_RESPONSE,
  POD_COLLAPSE_DAMPING,
  POD_COLLAPSE_RESPONSE,
  POD_EXPAND_DAMPING,
  POD_EXPAND_RESPONSE,
  POD_RADIUS_RATIO,
  unscaleStageOriginRect,
  type AppLibraryOriginSource,
  type CategoryMorphGeometry,
  type OverlayMorphGeometry,
  type OverlayShellPose,
} from './appLibraryShared';

export interface UseAppLibraryMotionOptions {
  open: boolean;
  isDark: boolean;
  originRect?: OriginRect | null;
  originSource?: AppLibraryOriginSource;
  activeCategoryId: string | null;
  setActiveCategoryId: (id: string | null) => void;
  setIsCategoryClosing: (closing: boolean) => void;
  onClearContextMenu: () => void;
  onCoverDockOrigin?: () => void;
  onClose: () => void;
  onExitStart?: () => void;
}

interface LiveOverlayVisualState {
  pose: OverlayShellPose;
  shellOpacity: number;
  skinOpacity: number;
  stageOpacity: number;
  stageScale: number;
  stageTx: number;
  stageTy: number;
}

const STAGE_MIN_SCALE = 0.84;
const STAGE_FOLLOW_RATIO = 0.52;
const PODS_STAGE_MIN_SCALE = 0.974;
const PODS_STAGE_DIM_OPACITY = 0.58;

function getViewportDimensions(): { vw: number; vh: number } {
  if (typeof window === 'undefined') {
    return { vw: 1440, vh: 900 };
  }
  return {
    vw: Math.max(1, window.innerWidth || 1440),
    vh: Math.max(1, window.innerHeight || 900),
  };
}

export function useAppLibraryMotion({
  open,
  isDark,
  originRect = null,
  originSource = 'external',
  activeCategoryId,
  setActiveCategoryId,
  setIsCategoryClosing,
  onClearContextMenu,
  onCoverDockOrigin,
  onClose,
  onExitStart,
}: UseAppLibraryMotionOptions) {
  const overlayGlassShellRef = useRef<HTMLDivElement | null>(null);
  const overlayOriginSkinRef = useRef<HTMLDivElement | null>(null);
  const overlayClipRef = useRef<HTMLDivElement | null>(null);
  const stageContentRef = useRef<HTMLDivElement | null>(null);

  const overlaySpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const overlayModeRef = useRef<'enter' | 'exit'>('enter');
  const overlayIsSettledRef = useRef(false);
  const overlayRafRef = useRef<number | null>(null);
  const overlayLastTimeRef = useRef(0);
  const overlayEnterGeomRef = useRef<OverlayMorphGeometry | null>(null);
  const overlayEnterSourceRef = useRef<AppLibraryOriginSource>('external');
  const capturedEnterOriginRef = useRef<OriginRect | null>(null);
  const hasCapturedEnterOriginRef = useRef(false);
  const dockCoveredNotifiedRef = useRef(false);
  const liveVisualRef = useRef<LiveOverlayVisualState>({
    pose: { left: 0, top: 0, width: 1440, height: 900, radius: 0 },
    shellOpacity: 1,
    skinOpacity: 0,
    stageOpacity: 1,
    stageScale: 1,
    stageTx: 0,
    stageTy: 0,
  });
  const exitSnapshotRef = useRef<LiveOverlayVisualState | null>(null);
  const exitFallbackTargetRef = useRef<OverlayShellPose | null>(null);

  const podsGridStageRef = useRef<HTMLDivElement | null>(null);
  const podsStageScaleRef = useRef(1);
  const [isOverlayClosing, setIsOverlayClosing] = useState(false);
  const isOverlayClosingRef = useRef(false);

  const onCloseRef = useRef(onClose);
  const onExitStartRef = useRef(onExitStart);
  const onClearContextMenuRef = useRef(onClearContextMenu);
  const onCoverDockOriginRef = useRef(onCoverDockOrigin);
  const originRectPropRef = useRef(originRect);
  const originSourcePropRef = useRef(originSource);
  onCloseRef.current = onClose;
  onExitStartRef.current = onExitStart;
  onClearContextMenuRef.current = onClearContextMenu;
  onCoverDockOriginRef.current = onCoverDockOrigin;
  originRectPropRef.current = originRect;
  originSourcePropRef.current = originSource;

  const podElementsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const podTitleElementsRef = useRef<Record<string, HTMLElement | null>>({});
  const syncedTitleElRef = useRef<HTMLElement | null>(null);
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

  const registerPodTitleEl = useCallback(
    (catId: string, el: HTMLElement | null) => {
      podTitleElementsRef.current[catId] = el;
    },
    []
  );

  const notifyDockCoveredOnce = useCallback(() => {
    if (dockCoveredNotifiedRef.current) return;
    dockCoveredNotifiedRef.current = true;
    onCoverDockOriginRef.current?.();
  }, []);

  const applyCategoryBackdropBlur = useCallback((cp: number) => {
    const el = categoryBackdropBlurRef.current;
    if (!el) return;
    const blurOpacity = smoothstep(0, 0.85, Math.max(0, Math.min(1, cp)));
    el.style.opacity = blurOpacity.toFixed(4);
  }, []);

  const syncPodsStageDepth = useCallback((cp: number) => {
    const stageEl = podsGridStageRef.current;
    const clamped = Math.max(0, Math.min(1, cp));
    if (!stageEl) {
      podsStageScaleRef.current = 1;
      return;
    }
    if (clamped <= 0.001) {
      podsStageScaleRef.current = 1;
      stageEl.style.opacity = '';
      stageEl.style.transform = '';
      return;
    }
    const scale = 1 - (1 - PODS_STAGE_MIN_SCALE) * clamped;
    const opacity = 1 - (1 - PODS_STAGE_DIM_OPACITY) * clamped;
    podsStageScaleRef.current = scale;
    stageEl.style.opacity = opacity.toFixed(4);
    stageEl.style.transform = `scale(${scale.toFixed(4)})`;
  }, []);

  const syncOriginPodTitleOpacity = useCallback(
    (cp: number, mode: 'enter' | 'exit', activeId: string | null) => {
      const nextEl = activeId ? podTitleElementsRef.current[activeId] ?? null : null;
      if (syncedTitleElRef.current && syncedTitleElRef.current !== nextEl) {
        syncedTitleElRef.current.style.opacity = '';
        syncedTitleElRef.current = null;
      }
      if (!nextEl || cp <= 0.001) {
        if (nextEl) nextEl.style.opacity = '';
        syncedTitleElRef.current = null;
        return;
      }
      const clamped = Math.max(0, Math.min(1, cp));
      const titleOpacity =
        mode === 'enter'
          ? 1 - smoothstep(0, 0.28, clamped)
          : 1 - smoothstep(0.04, 0.32, clamped);
      nextEl.style.opacity = titleOpacity.toFixed(4);
      syncedTitleElRef.current = nextEl;
    },
    []
  );

  const writeOverlayDomVisuals = useCallback(
    (
      visual: LiveOverlayVisualState,
      vw: number,
      vh: number,
      blurProgress: number
    ) => {
      liveVisualRef.current = visual;
      const { pose, shellOpacity, skinOpacity, stageOpacity, stageScale, stageTx, stageTy } =
        visual;
      const dark = isDarkRef.current;

      const shellEl = overlayGlassShellRef.current;
      if (shellEl) {
        shellEl.style.transform = `translate3d(${pose.left.toFixed(2)}px, ${pose.top.toFixed(2)}px, 0)`;
        shellEl.style.width = `${pose.width.toFixed(2)}px`;
        shellEl.style.height = `${pose.height.toFixed(2)}px`;
        shellEl.style.borderRadius = `${pose.radius.toFixed(2)}px`;
        shellEl.style.opacity = shellOpacity.toFixed(4);

        const bp = Math.max(0, Math.min(1, blurProgress));
        const blurPx = 12 + 12 * bp;
        const satPct = 135 + 30 * bp;
        const filterStr = `blur(${blurPx.toFixed(1)}px) saturate(${satPct.toFixed(0)}%)`;
        shellEl.style.backdropFilter = filterStr;
        (
          shellEl.style as CSSStyleDeclaration & { WebkitBackdropFilter?: string }
        ).WebkitBackdropFilter = filterStr;

        // 飞行中段呈现悬浮景深投影与微弱玻璃内高光，贴合全屏视口边缘时平滑消散归零
        const edgeDetach = Math.max(0, Math.min(1, pose.radius / 14));
        if (edgeDetach <= 0.005) {
          shellEl.style.boxShadow = 'none';
        } else {
          const shadowY = (6 + 18 * bp) * edgeDetach;
          const shadowBlur = (16 + 44 * bp) * edgeDetach;
          const shadowAlpha = (dark ? 0.36 : 0.18) * edgeDetach;
          const ringAlpha = (dark ? 0.18 : 0.68) * edgeDetach;
          shellEl.style.boxShadow = `0 ${shadowY.toFixed(1)}px ${shadowBlur.toFixed(
            1
          )}px rgba(${
            dark ? '0, 0, 0' : '15, 23, 42'
          }, ${shadowAlpha.toFixed(3)}), inset 0 0 0 1px rgba(255, 255, 255, ${ringAlpha.toFixed(
            3
          )})`;
        }
      }

      const skinEl = overlayOriginSkinRef.current;
      if (skinEl) {
        if (skinOpacity <= 0.002) {
          skinEl.style.opacity = '0';
          skinEl.style.visibility = 'hidden';
        } else {
          skinEl.style.visibility = 'visible';
          skinEl.style.opacity = skinOpacity.toFixed(4);
          skinEl.style.transform = `translate3d(${pose.left.toFixed(2)}px, ${pose.top.toFixed(2)}px, 0)`;
          skinEl.style.width = `${pose.width.toFixed(2)}px`;
          skinEl.style.height = `${pose.height.toFixed(2)}px`;
          skinEl.style.borderRadius = `${pose.radius.toFixed(2)}px`;
        }
      }

      const clipEl = overlayClipRef.current;
      if (clipEl) {
        const insetTop = Math.max(0, pose.top);
        const insetLeft = Math.max(0, pose.left);
        const insetRight = Math.max(0, vw - (pose.left + pose.width));
        const insetBottom = Math.max(0, vh - (pose.top + pose.height));
        clipEl.style.clipPath = `inset(${insetTop.toFixed(2)}px ${insetRight.toFixed(
          2
        )}px ${insetBottom.toFixed(2)}px ${insetLeft.toFixed(2)}px round ${pose.radius.toFixed(
          2
        )}px)`;
      }

      const stageEl = stageContentRef.current;
      if (stageEl) {
        stageEl.style.opacity = stageOpacity.toFixed(4);
        stageEl.style.transform = `translate3d(${stageTx.toFixed(2)}px, ${stageTy.toFixed(
          2
        )}px, 0) scale(${stageScale.toFixed(4)})`;
      }
    },
    []
  );

  const applySettledOverlayStyles = useCallback(() => {
    const { vw, vh } = getViewportDimensions();
    liveVisualRef.current = {
      pose: { left: 0, top: 0, width: vw, height: vh, radius: 0 },
      shellOpacity: 1,
      skinOpacity: 0,
      stageOpacity: 1,
      stageScale: 1,
      stageTx: 0,
      stageTy: 0,
    };

    const shellEl = overlayGlassShellRef.current;
    if (shellEl) {
      shellEl.style.transform = 'translate3d(0px, 0px, 0)';
      shellEl.style.width = '100%';
      shellEl.style.height = '100%';
      shellEl.style.borderRadius = '0px';
      shellEl.style.opacity = '1';
      shellEl.style.boxShadow = 'none';
      shellEl.style.backdropFilter = 'blur(24px) saturate(165%)';
      (
        shellEl.style as CSSStyleDeclaration & { WebkitBackdropFilter?: string }
      ).WebkitBackdropFilter = 'blur(24px) saturate(165%)';
    }

    const skinEl = overlayOriginSkinRef.current;
    if (skinEl) {
      skinEl.style.opacity = '0';
      skinEl.style.visibility = 'hidden';
    }

    // 静止态移除 clip-path 与祖先 opacity/transform，确保顶部搜索栏与胶囊按钮的毛玻璃无 Backdrop Root 截断
    if (overlayClipRef.current) {
      overlayClipRef.current.style.clipPath = '';
    }
    if (stageContentRef.current) {
      stageContentRef.current.style.opacity = '1';
      stageContentRef.current.style.transform = '';
    }
  }, []);

  const applyEnterOverlayFrame = useCallback(
    (rawP: number) => {
      const geom = overlayEnterGeomRef.current;
      if (!geom) return;
      const p = Math.max(0, Math.min(1, rawP));
      const { vw, vh } = getViewportDimensions();
      const targetFull: OverlayShellPose = {
        left: 0,
        top: 0,
        width: vw,
        height: vh,
        radius: 0,
      };
      const pose = interpolateOverlayShellPose(geom.from, targetFull, p);
      const isDockOrigin = overlayEnterSourceRef.current === 'dock' && geom.hasOrigin;

      if (p >= 0.86) {
        notifyDockCoveredOnce();
      }

      const skinOpacity = isDockOrigin ? 1 - smoothstep(0.02, 0.34, p) : 0;
      const shellOpacity = !geom.hasOrigin
        ? smoothstep(0.0, 0.65, p)
        : isDockOrigin
        ? 1
        : 0.32 + 0.68 * smoothstep(0.0, 0.32, p);

      const stageOpacity = geom.hasOrigin
        ? smoothstep(0.12, 0.76, p)
        : smoothstep(0.0, 0.68, p);
      const scaleEase = smoothstep(0.04, 0.98, p);
      const stageScale = STAGE_MIN_SCALE + (1 - STAGE_MIN_SCALE) * scaleEase;
      const poseCenterX = pose.left + pose.width / 2;
      const poseCenterY = pose.top + pose.height / 2;
      const stageTx = (poseCenterX - vw / 2) * STAGE_FOLLOW_RATIO;
      const stageTy = (poseCenterY - vh / 2) * STAGE_FOLLOW_RATIO;

      writeOverlayDomVisuals(
        {
          pose,
          shellOpacity,
          skinOpacity,
          stageOpacity,
          stageScale,
          stageTx,
          stageTy,
        },
        vw,
        vh,
        smoothstep(0.0, 0.82, p)
      );
    },
    [notifyDockCoveredOnce, writeOverlayDomVisuals]
  );

  const resolveDockTargetPose = useCallback(
    (vw: number, vh: number): { pose: OverlayShellPose; hasDockTarget: boolean } => {
      const dockBtnEl = getAppLibraryDockOriginElement();
      const dockRect = getElementOriginRect(dockBtnEl);
      if (dockRect) {
        const radius =
          Math.min(dockRect.width, dockRect.height) * APP_LIBRARY_ICON_RADIUS_RATIO;
        return {
          pose: {
            left: dockRect.left,
            top: dockRect.top,
            width: dockRect.width,
            height: dockRect.height,
            radius,
          },
          hasDockTarget: true,
        };
      }
      const fallback =
        exitFallbackTargetRef.current ?? {
          left: vw * 0.04,
          top: vh * 0.04 + 18,
          width: Math.max(1, vw * 0.92),
          height: Math.max(1, vh * 0.92),
          radius: 24,
        };
      return { pose: fallback, hasDockTarget: false };
    },
    []
  );

  const applyExitOverlayFrame = useCallback(
    (rawRemain: number) => {
      const snap = exitSnapshotRef.current;
      if (!snap) return;
      const u = Math.max(0, Math.min(1, rawRemain));
      const { vw, vh } = getViewportDimensions();
      const { pose: targetPose, hasDockTarget } = resolveDockTargetPose(vw, vh);
      const pose = interpolateOverlayShellPose(targetPose, snap.pose, u);

      if (hasDockTarget && u <= 0.18) {
        notifyDockCoveredOnce();
      }

      let skinOpacity = 0;
      let shellOpacity = 1;
      if (hasDockTarget) {
        const reveal = 1 - smoothstep(0.04, 0.42, u);
        skinOpacity = snap.skinOpacity + (1 - snap.skinOpacity) * reveal;
        shellOpacity = snap.shellOpacity + (1 - snap.shellOpacity) * (1 - u);
      } else {
        skinOpacity = 0;
        shellOpacity = snap.shellOpacity * smoothstep(0.0, 0.92, u);
      }

      const stageOpacity = snap.stageOpacity * smoothstep(0.24, 0.98, u);
      const endCenterX = targetPose.left + targetPose.width / 2;
      const endCenterY = targetPose.top + targetPose.height / 2;
      const endTx = (endCenterX - vw / 2) * STAGE_FOLLOW_RATIO;
      const endTy = (endCenterY - vh / 2) * STAGE_FOLLOW_RATIO;
      const stageScale = STAGE_MIN_SCALE + (snap.stageScale - STAGE_MIN_SCALE) * u;
      const stageTx = endTx + (snap.stageTx - endTx) * u;
      const stageTy = endTy + (snap.stageTy - endTy) * u;

      writeOverlayDomVisuals(
        {
          pose,
          shellOpacity,
          skinOpacity,
          stageOpacity,
          stageScale,
          stageTx,
          stageTy,
        },
        vw,
        vh,
        smoothstep(0.0, 0.88, u)
      );
    },
    [notifyDockCoveredOnce, resolveDockTargetPose, writeOverlayDomVisuals]
  );

  const stopOverlayRaf = useCallback(() => {
    if (overlayRafRef.current !== null) {
      cancelAnimationFrame(overlayRafRef.current);
      overlayRafRef.current = null;
    }
  }, []);

  const stopCategoryRaf = useCallback(() => {
    if (categoryRafRef.current !== null) {
      cancelAnimationFrame(categoryRafRef.current);
      categoryRafRef.current = null;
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

      if (isEnter) {
        applyEnterOverlayFrame(state.value);
      } else {
        applyExitOverlayFrame(state.value);
      }

      const done = isEnter
        ? Math.abs(1 - state.value) < 0.0018 && Math.abs(state.velocity) < 0.02
        : state.value <= 0.003 && Math.abs(state.velocity) < 0.035;

      if (done) {
        overlaySpringRef.current = { value: target, velocity: 0 };
        overlayRafRef.current = null;
        if (isEnter) {
          overlayIsSettledRef.current = true;
          notifyDockCoveredOnce();
          applySettledOverlayStyles();
        } else {
          applyExitOverlayFrame(0);
          onCloseRef.current();
        }
        return;
      }

      overlayRafRef.current = requestAnimationFrame(tick);
    };

    overlayRafRef.current = requestAnimationFrame(tick);
  }, [
    applyEnterOverlayFrame,
    applyExitOverlayFrame,
    applySettledOverlayStyles,
    notifyDockCoveredOnce,
    stopOverlayRaf,
  ]);

  const requestClose = useCallback(() => {
    if (isOverlayClosingRef.current) return;
    isOverlayClosingRef.current = true;
    setIsOverlayClosing(true);
    onClearContextMenuRef.current();

    if (prevActiveCategoryIdRef.current) {
      stopCategoryRaf();
      if (categoryHeaderRef.current) {
        categoryHeaderRef.current.style.opacity = '';
      }
      syncOriginPodTitleOpacity(0, 'exit', null);
      syncPodsStageDepth(0);
      categoryIsClosingRef.current = false;
      categoryIsSettledRef.current = false;
      prevActiveCategoryIdRef.current = null;
      setActiveCategoryId(null);
      setIsCategoryClosing(false);
    }

    onExitStartRef.current?.();

    if (prefersReducedMotion()) {
      stopOverlayRaf();
      onCloseRef.current();
      return;
    }

    const { vw, vh } = getViewportDimensions();
    if (overlayIsSettledRef.current) {
      liveVisualRef.current = {
        pose: { left: 0, top: 0, width: vw, height: vh, radius: 0 },
        shellOpacity: 1,
        skinOpacity: 0,
        stageOpacity: 1,
        stageScale: 1,
        stageTx: 0,
        stageTy: 0,
      };
    }
    overlayIsSettledRef.current = false;

    const current = liveVisualRef.current;
    exitSnapshotRef.current = {
      ...current,
      pose: { ...current.pose },
    };
    exitFallbackTargetRef.current = {
      left: vw * 0.04,
      top: vh * 0.04 + 18,
      width: Math.max(1, vw * 0.92),
      height: Math.max(1, vh * 0.92),
      radius: 24,
    };

    overlayModeRef.current = 'exit';
    overlaySpringRef.current = { value: 1, velocity: 0 };
    applyExitOverlayFrame(1);
    runOverlayLoop();
  }, [
    applyExitOverlayFrame,
    runOverlayLoop,
    setActiveCategoryId,
    setIsCategoryClosing,
    stopCategoryRaf,
    stopOverlayRaf,
    syncOriginPodTitleOpacity,
    syncPodsStageDepth,
  ]);

  const syncCategoryGlassShellToRect = useCallback(
    (
      left: number,
      top: number,
      width: number,
      height: number,
      radius: number
    ) => {
      const shellEl = categoryGlassShellRef.current;
      if (!shellEl) return;
      shellEl.style.transform = `translate3d(${left.toFixed(2)}px, ${top.toFixed(2)}px, 0)`;
      shellEl.style.width = `${Math.max(1, width).toFixed(2)}px`;
      shellEl.style.height = `${Math.max(1, height).toFixed(2)}px`;
      shellEl.style.borderRadius = `${Math.max(0, radius).toFixed(2)}px`;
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
        screenRadius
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
              ? smoothstep(0.1, 0.68, cp)
              : smoothstep(0.18, 0.86, cp);
          const contentScale = 0.94 + 0.06 * cp;
          contentEl.style.opacity = contentOpacity.toFixed(4);
          contentEl.style.transform = `scale(${contentScale.toFixed(4)})`;
        }
        if (miniEl) {
          const miniOpacity =
            mode === 'enter'
              ? 1 - smoothstep(0.04, 0.46, cp)
              : 1 - smoothstep(0.04, 0.66, cp);
          if (miniOpacity <= 0.002) {
            miniEl.style.opacity = '0';
            miniEl.style.visibility = 'hidden';
          } else {
            const miniLeft = geom.targetCenterX + tx - screenOriginW / 2;
            const miniTop = geom.targetCenterY + ty - screenOriginH / 2;
            const miniScale = 1 + 0.08 * cp;
            miniEl.style.visibility = 'visible';
            miniEl.style.opacity = miniOpacity.toFixed(4);
            miniEl.style.transform = `translate3d(${miniLeft.toFixed(
              2
            )}px, ${miniTop.toFixed(2)}px, 0) scale(${miniScale.toFixed(4)})`;
          }
        }
      }

      if (categoryHeaderRef.current) {
        categoryHeaderRef.current.style.opacity = (1 - 0.65 * cp).toFixed(4);
      }
      applyCategoryBackdropBlur(cp);
      syncPodsStageDepth(cp);
      syncOriginPodTitleOpacity(cp, mode, prevActiveCategoryIdRef.current);
    },
    [
      applyCategoryBackdropBlur,
      syncCategoryGlassShellToRect,
      syncOriginPodTitleOpacity,
      syncPodsStageDepth,
    ]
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
      CATEGORY_PANEL_RADIUS_PX
    );
    if (categoryClipRef.current) {
      categoryClipRef.current.style.clipPath = `inset(0px 0px round ${CATEGORY_PANEL_RADIUS_PX}px)`;
    }
  }, [syncCategoryGlassShellToRect]);

  const applySettledCategoryStyles = useCallback(() => {
    if (categoryBackdropRef.current) {
      categoryBackdropRef.current.style.pointerEvents = '';
    }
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
    syncPodsStageDepth(1);
    syncOriginPodTitleOpacity(1, 'enter', prevActiveCategoryIdRef.current);
  }, [
    applyCategoryBackdropBlur,
    syncOriginPodTitleOpacity,
    syncPodsStageDepth,
    syncSettledCategoryGlass,
  ]);

  const measureUnscaledPodRect = useCallback(
    (catId: string): OriginRect | null => {
      const livePodEl = podElementsRef.current[catId] ?? null;
      const rawPodRect = getElementOriginRect(livePodEl);
      if (!rawPodRect) return null;
      const currentScale = podsStageScaleRef.current;
      if (Math.abs(currentScale - 1) < 1e-4) return rawPodRect;
      const stageRect = getElementOriginRect(podsGridStageRef.current);
      return unscaleStageOriginRect(rawPodRect, stageRect, currentScale);
    },
    []
  );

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

      const origin =
        measureUnscaledPodRect(catId) ??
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
    [measureUnscaledPodRect, prepareCategoryMiniPreview]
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
          if (categoryBackdropRef.current) {
            categoryBackdropRef.current.style.pointerEvents = '';
          }
          if (categoryHeaderRef.current) {
            categoryHeaderRef.current.style.opacity = '';
          }
          applyCategoryBackdropBlur(0);
          syncPodsStageDepth(0);
          syncOriginPodTitleOpacity(0, 'exit', null);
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
    syncOriginPodTitleOpacity,
    syncPodsStageDepth,
  ]);

  const handleExpandCategory = useCallback(
    (categoryId: string, originRectArg: OriginRect | null) => {
      onClearContextMenuRef.current();
      const currentScale = podsStageScaleRef.current;
      let normalizedArg = originRectArg;
      if (normalizedArg && Math.abs(currentScale - 1) >= 1e-4) {
        normalizedArg = unscaleStageOriginRect(
          normalizedArg,
          getElementOriginRect(podsGridStageRef.current),
          currentScale
        );
      }
      const nextOrigin = normalizedArg ?? measureUnscaledPodRect(categoryId);
      categoryOriginRef.current = nextOrigin;

      if (
        prevActiveCategoryIdRef.current === categoryId &&
        categoryIsClosingRef.current
      ) {
        categoryIsClosingRef.current = false;
        categoryIsSettledRef.current = false;
        categoryModeRef.current = 'enter';
        if (categoryBackdropRef.current) {
          categoryBackdropRef.current.style.pointerEvents = '';
        }
        syncCategoryGeometry(categoryId, nextOrigin);
        runCategoryLoop();
        return;
      }

      categoryIsClosingRef.current = false;
      categoryIsSettledRef.current = false;
      setIsCategoryClosing(false);
      setActiveCategoryId(categoryId);
    },
    [
      measureUnscaledPodRect,
      runCategoryLoop,
      setActiveCategoryId,
      setIsCategoryClosing,
      syncCategoryGeometry,
    ]
  );

  const closeExpandedCategory = useCallback((): boolean => {
    if (!activeCategoryId || categoryIsClosingRef.current) return false;
    onClearContextMenuRef.current();
    if (prefersReducedMotion()) {
      stopCategoryRaf();
      if (categoryBackdropRef.current) {
        categoryBackdropRef.current.style.pointerEvents = '';
      }
      if (categoryHeaderRef.current) {
        categoryHeaderRef.current.style.opacity = '';
      }
      syncPodsStageDepth(0);
      syncOriginPodTitleOpacity(0, 'exit', null);
      categoryIsClosingRef.current = false;
      categoryIsSettledRef.current = false;
      prevActiveCategoryIdRef.current = null;
      categoryGeomRef.current = null;
      categoryBaseRectRef.current = null;
      setActiveCategoryId(null);
      setIsCategoryClosing(false);
      return true;
    }
    const wasSettled = categoryIsSettledRef.current;
    if (wasSettled) {
      categorySpringRef.current = { value: 1, velocity: 0 };
    }
    syncCategoryGeometry(activeCategoryId, categoryOriginRef.current);
    categoryIsClosingRef.current = true;
    categoryIsSettledRef.current = false;
    categoryModeRef.current = 'exit';
    if (categoryBackdropRef.current) {
      categoryBackdropRef.current.style.pointerEvents = 'none';
    }
    applyCategoryFrame(categorySpringRef.current.value, 'exit');
    runCategoryLoop();
    return true;
  }, [
    activeCategoryId,
    applyCategoryFrame,
    runCategoryLoop,
    setActiveCategoryId,
    setIsCategoryClosing,
    stopCategoryRaf,
    syncCategoryGeometry,
    syncOriginPodTitleOpacity,
    syncPodsStageDepth,
  ]);

  useLayoutEffect(() => {
    if (!activeCategoryId) {
      prevActiveCategoryIdRef.current = null;
      categoryIsClosingRef.current = false;
      categoryIsSettledRef.current = false;
      if (categoryHeaderRef.current) {
        categoryHeaderRef.current.style.opacity = '';
      }
      syncPodsStageDepth(0);
      syncOriginPodTitleOpacity(0, 'exit', null);
      return;
    }
    if (prevActiveCategoryIdRef.current === activeCategoryId) return;
    prevActiveCategoryIdRef.current = activeCategoryId;
    categoryIsClosingRef.current = false;
    categoryIsSettledRef.current = false;
    if (categoryBackdropRef.current) {
      categoryBackdropRef.current.style.pointerEvents = '';
    }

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
    syncOriginPodTitleOpacity,
    syncPodsStageDepth,
  ]);

  useEffect(() => {
    if (!open || !activeCategoryId) return;
    let rafId: number | null = null;
    const handleResize = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (categoryIsSettledRef.current && !categoryIsClosingRef.current) {
          syncSettledCategoryGlass();
        }
      });
    };
    let ro: ResizeObserver | null = null;
    const anchorEl = categoryPanelRef.current;
    if (anchorEl && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(handleResize);
      ro.observe(anchorEl);
    }
    window.addEventListener('resize', handleResize);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', handleResize);
    };
  }, [open, activeCategoryId, syncSettledCategoryGlass]);

  useEffect(() => {
    if (!open) {
      capturedEnterOriginRef.current = null;
      hasCapturedEnterOriginRef.current = false;
    }
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    isOverlayClosingRef.current = false;
    overlayIsSettledRef.current = false;
    exitSnapshotRef.current = null;
    setIsOverlayClosing(false);

    const source = originSourcePropRef.current;
    overlayEnterSourceRef.current = source;
    dockCoveredNotifiedRef.current = source === 'dock';

    if (!hasCapturedEnterOriginRef.current) {
      const recentCaptured = consumeRecentOriginRect(800);
      capturedEnterOriginRef.current =
        originRectPropRef.current ??
        (source === 'dock'
          ? getElementOriginRect(getAppLibraryDockOriginElement()) ?? recentCaptured
          : recentCaptured ?? getElementOriginRect(getAppLibraryDockOriginElement()));
      hasCapturedEnterOriginRef.current = true;
    }
    const resolvedOrigin = capturedEnterOriginRef.current;

    const { vw, vh } = getViewportDimensions();
    const explicitRadius =
      source === 'dock' && resolvedOrigin
        ? Math.min(resolvedOrigin.width, resolvedOrigin.height) *
          APP_LIBRARY_ICON_RADIUS_RATIO
        : undefined;

    overlayEnterGeomRef.current = computeOverlayEnterGeometry(
      resolvedOrigin,
      vw,
      vh,
      explicitRadius
    );

    if (prefersReducedMotion()) {
      overlaySpringRef.current = { value: 1, velocity: 0 };
      overlayIsSettledRef.current = true;
      notifyDockCoveredOnce();
      applySettledOverlayStyles();
      return;
    }

    overlayModeRef.current = 'enter';
    overlaySpringRef.current = { value: 0, velocity: OVERLAY_ENTER_VELOCITY };
    applyEnterOverlayFrame(0);
    runOverlayLoop();

    return () => {
      stopOverlayRaf();
      stopCategoryRaf();
    };
  }, [
    open,
    applyEnterOverlayFrame,
    applySettledOverlayStyles,
    notifyDockCoveredOnce,
    runOverlayLoop,
    stopOverlayRaf,
    stopCategoryRaf,
  ]);

  return {
    overlayGlassShellRef,
    overlayOriginSkinRef,
    overlayClipRef,
    stageContentRef,
    podsGridStageRef,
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
    registerPodTitleEl,
    stopCategoryRaf,
    requestClose,
    handleExpandCategory,
    closeExpandedCategory,
  };
}
