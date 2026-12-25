import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Minus,
  Plus,
  RefreshCw,
  Ungroup,
  X,
} from 'lucide-react';
import type { StackChildWidgetData, WidgetStackData, WidgetType } from '../../types';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  getUnscaledElementOriginRect,
  type OriginRect,
} from '../../utils/originRect';
import {
  prefersReducedMotion,
  sampleAnalyticSpring,
  smoothstep,
  solveAnalyticSpring,
  stepSpring,
  type SpringState,
} from '../../utils/spring';
import { WidgetErrorBoundary } from '../ui/WidgetErrorBoundary';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { WIDGET_VARIANTS, type WidgetKey, type WidgetSlideVariant } from './add-widget/constants';
import { renderWidgetLivePreview } from './add-widget/WidgetCatalogPane';

interface WidgetStackModalProps {
  open: boolean;
  data: WidgetStackData | null;
  widthCells: number;
  heightCells: number;
  originItemId?: string | null;
  screenCandidates?: Array<{ id: string; label: string }>;
  onUpdate: (patch: Partial<WidgetStackData>) => void;
  onMergeFromScreen?: (sourceId: string) => void;
  onReleaseChild?: (childIndex: number) => void;
  onUnstack: () => void;
  onClose: () => void;
}

interface TrackedStackEntry {
  uid: string;
  child: StackChildWidgetData;
}

interface PointerDragSession {
  pointerId: number;
  uid: string;
  sourceIdx: number;
  overIdx: number;
  startY: number;
  currentY: number;
  startScroll: number;
  active: boolean;
}

function getCardPreviewDimensions(widthCells: number, heightCells: number) {
  if (widthCells >= 2 && heightCells >= 2) {
    return { cardW: 252, cardH: 252, containerW: 348, containerH: 364 };
  }
  if (widthCells >= 2) {
    return { cardW: 284, cardH: 136, containerW: 364, containerH: 288 };
  }
  return { cardW: 192, cardH: 192, containerW: 298, containerH: 316 };
}

function queryOriginCardRect(itemId: string | null | undefined): OriginRect | null {
  if (!itemId || typeof document === 'undefined') return null;
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(itemId)
      : itemId.replace(/["\\]/g, '\\$&');
  const el = document.querySelector<HTMLElement>(`[data-item-id="${escaped}"]`);
  return getUnscaledElementOriginRect(el);
}

const MORPH_ENTER_RESPONSE = 0.32;
const MORPH_ENTER_DAMPING = 0.96;
const MORPH_ENTER_LAUNCH_VELOCITY = 1.45;
const MORPH_EXIT_RESPONSE = 0.23;
const MORPH_EXIT_DAMPING = 1.0;

const ROLLER_RESPONSE = 0.26;
const ROLLER_DAMPING = 0.96;
const SHIFT_RESPONSE = 0.2;
const SHIFT_DAMPING = 0.98;
const SCALE_RESPONSE = 0.22;
const SCALE_DAMPING = 0.92;

const WHEEL_STEP_THRESHOLD_PX = 20;
const WHEEL_GESTURE_GAP_MS = 115;

let entrySeq = 0;
function nextEntryUid(): string {
  entrySeq += 1;
  return `stack_entry_${entrySeq}`;
}

export const WidgetStackModal: React.FC<WidgetStackModalProps> = ({
  open,
  data,
  widthCells,
  heightCells,
  originItemId = null,
  screenCandidates = [],
  onUpdate,
  onMergeFromScreen,
  onReleaseChild,
  onUnstack,
  onClose,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const items = data?.items ?? [];
  const autoRotate = Boolean(data?.autoRotate);
  const { cardW, cardH, containerW, containerH } = useMemo(
    () => getCardPreviewDimensions(widthCells, heightCells),
    [widthCells, heightCells]
  );
  const slotStride = cardH + 38;

  const [focusedIdx, setFocusedIdx] = useState(0);
  const [isClosing, setIsClosing] = useState(false);
  const [draggingUid, setDraggingUid] = useState<string | null>(null);
  const [removingUid, setRemovingUid] = useState<string | null>(null);

  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [sheetRendered, setSheetRendered] = useState(false);
  const [prevAddSheetOpen, setPrevAddSheetOpen] = useState(false);
  if (addSheetOpen !== prevAddSheetOpen) {
    setPrevAddSheetOpen(addSheetOpen);
    if (addSheetOpen) {
      setSheetRendered(true);
    }
  }

  const [entries, setEntries] = useState<TrackedStackEntry[]>(() =>
    items.map((child) => ({ uid: nextEntryUid(), child }))
  );
  const entriesRef = useRef<TrackedStackEntry[]>(entries);
  entriesRef.current = entries;

  const backdropRef = useRef<HTMLDivElement | null>(null);
  const topBarRef = useRef<HTMLDivElement | null>(null);
  const bottomBarRef = useRef<HTMLDivElement | null>(null);
  const stageAnchorRef = useRef<HTMLDivElement | null>(null);
  const chamberShellRef = useRef<HTMLDivElement | null>(null);
  const dotsBarRef = useRef<HTMLDivElement | null>(null);
  const addSheetRef = useRef<HTMLDivElement | null>(null);
  const addSheetAnimRef = useRef<Animation | null>(null);
  const addSheetTimerRef = useRef<number | null>(null);

  const cardSlotNodesRef = useRef<
    Map<
      string,
      {
        slotEl: HTMLDivElement;
        labelEl: HTMLSpanElement | null;
        controlsEl: HTMLDivElement | null;
      }
    >
  >(new Map());

  const shiftSpringsRef = useRef<Map<string, SpringState>>(new Map());
  const scaleSpringsRef = useRef<Map<string, SpringState>>(new Map());
  const dragSessionRef = useRef<PointerDragSession | null>(null);
  const suppressCardClickRef = useRef(false);

  const morphSpringRef = useRef<SpringState>({ value: 1, velocity: 0 });
  const morphModeRef = useRef<'enter' | 'exit' | 'settled'>('settled');
  const capturedOriginRef = useRef<OriginRect | null>(null);
  const stageCenterRef = useRef<{ x: number; y: number } | null>(null);
  const dissolvedExitRef = useRef(false);
  const isClosingRef = useRef(false);

  const scrollSpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const scrollTargetRef = useRef<number>(0);
  const focusedIdxRef = useRef<number>(0);
  focusedIdxRef.current = focusedIdx;

  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const closeFallbackTimerRef = useRef<number | null>(null);
  const removeCommitTimerRef = useRef<number | null>(null);
  const afterCloseActionRef = useRef<(() => void) | null>(null);

  const wheelStateRef = useRef({
    lastEventTime: 0,
    lastAbs: 0,
    peakAbsSinceStep: 0,
    gestureArmed: true,
    accumPx: 0,
    lastDir: 0 as -1 | 0 | 1,
  });

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const dataRef = useRef(data);
  dataRef.current = data;

  // 同步外部 data.items 变更（如从当前屏幕并入卡片）并保持既有卡片的稳定 uid
  useLayoutEffect(() => {
    if (!open || !data) return;
    setEntries((prev) => {
      if (
        prev.length === data.items.length &&
        prev.every((e, i) => e.child === data.items[i])
      ) {
        return prev;
      }
      const pool = [...prev];
      const nextList: TrackedStackEntry[] = data.items.map((child) => {
        const exactIdx = pool.findIndex((p) => p.child === child);
        if (exactIdx !== -1) {
          const [matched] = pool.splice(exactIdx, 1);
          return { uid: matched.uid, child };
        }
        const sameTypeIdx = pool.findIndex((p) => p.child.type === child.type);
        if (sameTypeIdx !== -1) {
          const [matched] = pool.splice(sameTypeIdx, 1);
          return { uid: matched.uid, child };
        }
        const freshUid = nextEntryUid();
        if (!prefersReducedMotion()) {
          scaleSpringsRef.current.set(freshUid, { value: 0.78, velocity: 1.6 });
        }
        return { uid: freshUid, child };
      });
      entriesRef.current = nextList;
      return nextList;
    });
  }, [open, data]);

  const applySceneFrame = useCallback(() => {
    const morphP = morphSpringRef.current.value;
    const clampedP = Math.max(0, Math.min(1, morphP));
    const spread = smoothstep(0.06, 0.92, clampedP);
    const scrollVal = scrollSpringRef.current.value;
    const list = entriesRef.current;
    const drag = dragSessionRef.current;
    const focusIdx = focusedIdxRef.current;

    if (backdropRef.current) {
      const bgAlpha = smoothstep(0.0, 0.85, clampedP);
      backdropRef.current.style.opacity = bgAlpha.toFixed(4);
    }

    const chromeAlpha =
      morphModeRef.current === 'exit'
        ? smoothstep(0.45, 0.96, clampedP)
        : smoothstep(0.28, 0.94, clampedP);

    if (topBarRef.current) {
      const ty = -12 * (1 - chromeAlpha);
      topBarRef.current.style.opacity = chromeAlpha.toFixed(4);
      topBarRef.current.style.transform = `translate3d(0, ${ty.toFixed(2)}px, 0)`;
    }
    if (bottomBarRef.current) {
      const by = 14 * (1 - chromeAlpha);
      bottomBarRef.current.style.opacity = chromeAlpha.toFixed(4);
      bottomBarRef.current.style.transform = `translate3d(0, ${by.toFixed(2)}px, 0)`;
    }
    if (dotsBarRef.current) {
      dotsBarRef.current.style.opacity = chromeAlpha.toFixed(4);
    }

    const anchorEl = stageAnchorRef.current;
    if (anchorEl) {
      const origin = capturedOriginRef.current;
      const center = stageCenterRef.current;
      if (dissolvedExitRef.current && morphModeRef.current === 'exit') {
        const sc = 0.91 + 0.09 * clampedP;
        anchorEl.style.transform = `scale(${sc.toFixed(4)})`;
        anchorEl.style.opacity = clampedP.toFixed(4);
      } else if (origin && center && cardW > 0 && cardH > 0) {
        const dx = origin.left + origin.width * 0.5 - center.x;
        const dy = origin.top + origin.height * 0.5 - center.y;
        const sx0 = Math.max(0.12, origin.width / cardW);
        const sy0 = Math.max(0.12, origin.height / cardH);
        const tx = dx * (1 - morphP);
        const ty = dy * (1 - morphP);
        const sx = Math.max(0.08, sx0 + (1 - sx0) * morphP);
        const sy = Math.max(0.08, sy0 + (1 - sy0) * morphP);
        anchorEl.style.opacity = '';
        if (
          morphModeRef.current === 'settled' &&
          Math.abs(1 - morphP) < 0.0008
        ) {
          anchorEl.style.transform = 'none';
        } else {
          anchorEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
        }
      } else {
        const sc = 0.9 + 0.1 * morphP;
        anchorEl.style.transform = `scale(${sc.toFixed(4)})`;
        anchorEl.style.opacity = clampedP.toFixed(4);
      }
    }

    if (chamberShellRef.current) {
      const chamberAlpha =
        morphModeRef.current === 'exit'
          ? smoothstep(0.32, 0.92, clampedP)
          : smoothstep(0.14, 0.84, clampedP);
      const chamberScaleX = (cardW / containerW) + (1 - cardW / containerW) * smoothstep(0.05, 0.95, clampedP);
      const chamberScaleY = (cardH / containerH) + (1 - cardH / containerH) * smoothstep(0.05, 0.95, clampedP);
      chamberShellRef.current.style.opacity = chamberAlpha.toFixed(4);
      chamberShellRef.current.style.transform =
        chamberAlpha >= 0.999
          ? 'none'
          : `scale(${chamberScaleX.toFixed(4)}, ${chamberScaleY.toFixed(4)})`;
    }

    for (let i = 0; i < list.length; i += 1) {
      const entry = list[i];
      const nodes = cardSlotNodesRef.current.get(entry.uid);
      if (!nodes) continue;

      const isDragged = Boolean(drag?.active && drag.uid === entry.uid);
      const shiftPx = shiftSpringsRef.current.get(entry.uid)?.value ?? 0;
      const entryScale = scaleSpringsRef.current.get(entry.uid)?.value ?? 1;

      let yPx: number;
      let rotateXDeg: number;
      let depthScale: number;
      let cardAlpha: number;
      let zOrder: number;

      if (isDragged && drag) {
        const pointerDelta = drag.currentY - drag.startY;
        const scrollCompPx = (scrollVal - drag.startScroll) * slotStride;
        const rawSlotOffset = drag.sourceIdx - scrollVal;
        yPx = rawSlotOffset * slotStride + pointerDelta + scrollCompPx;
        rotateXDeg = 0;
        depthScale = 1.055 * entryScale;
        cardAlpha = 1;
        zOrder = 220;
      } else {
        const visualSlot = i + shiftPx / slotStride;
        const rawRel = visualSlot - scrollVal;
        const rel = rawRel * spread;
        const absRel = Math.abs(rel);

        // 圆柱弧面投影：中心等距舒展，上下远端按正弦曲率自然内收并向后仰倾
        const arcArg = Math.max(-1.45, Math.min(1.45, rel * 0.56));
        yPx = Math.sin(arcArg * (Math.PI * 0.5)) * (slotStride * 1.54);
        rotateXDeg = Math.max(-32, Math.min(32, -rel * 20.5));
        depthScale = Math.max(0.72, 1 - absRel * 0.145) * entryScale;

        const baseDepthAlpha = Math.max(0, Math.min(1, 1 - absRel * 0.4));
        const neighborMorphFade =
          i === focusIdx
            ? 1
            : morphModeRef.current === 'exit'
            ? smoothstep(0.28, 0.88, clampedP)
            : smoothstep(0.16, 0.82, clampedP);
        const removingFade =
          removingUid === entry.uid ? smoothstep(0.72, 0.98, entryScale) : 1;
        cardAlpha = baseDepthAlpha * neighborMorphFade * removingFade;
        zOrder = Math.round(120 - Math.abs(rawRel) * 30);
      }

      nodes.slotEl.style.zIndex = String(zOrder);
      nodes.slotEl.style.opacity = cardAlpha >= 0.999 ? '1' : cardAlpha.toFixed(3);
      nodes.slotEl.style.pointerEvents = cardAlpha < 0.08 ? 'none' : 'auto';
      nodes.slotEl.style.transform = `translate3d(0, ${yPx.toFixed(2)}px, 0) scale(${depthScale.toFixed(4)}) rotateX(${rotateXDeg.toFixed(2)}deg)`;

      if (nodes.labelEl) {
        nodes.labelEl.style.opacity = chromeAlpha.toFixed(3);
      }
      if (nodes.controlsEl) {
        nodes.controlsEl.style.opacity = chromeAlpha.toFixed(3);
      }
    }
  }, [cardH, cardW, containerH, containerW, removingUid, slotStride]);

  const startPhysicsLoop = useCallback(() => {
    if (rafRef.current !== null) return;
    lastFrameTimeRef.current = performance.now();

    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastFrameTimeRef.current) / 1000));
      lastFrameTimeRef.current = now;

      let activeMotion = false;

      // 1. 空间飞入/飞回弹簧（120Hz 子步积分）
      const mMode = morphModeRef.current;
      if (mMode === 'enter' || mMode === 'exit') {
        const targetM = mMode === 'enter' ? 1 : 0;
        const resp = mMode === 'enter' ? MORPH_ENTER_RESPONSE : MORPH_EXIT_RESPONSE;
        const damp = mMode === 'enter' ? MORPH_ENTER_DAMPING : MORPH_EXIT_DAMPING;
        const subSteps = Math.max(1, Math.ceil(rawDt / (1 / 120)));
        const subDt = rawDt / subSteps;
        let nextM = morphSpringRef.current;
        for (let s = 0; s < subSteps; s += 1) {
          nextM = stepSpring(nextM, targetM, subDt, resp, damp);
        }
        morphSpringRef.current = nextM;

        if (mMode === 'enter') {
          if (Math.abs(1 - nextM.value) < 0.0012 && Math.abs(nextM.velocity) < 0.015) {
            morphSpringRef.current = { value: 1, velocity: 0 };
            morphModeRef.current = 'settled';
          } else {
            activeMotion = true;
          }
        } else {
          if (nextM.value <= 0.003 && nextM.velocity <= 0.04) {
            morphSpringRef.current = { value: 0, velocity: 0 };
            applySceneFrame();
            rafRef.current = null;
            if (closeFallbackTimerRef.current !== null) {
              window.clearTimeout(closeFallbackTimerRef.current);
              closeFallbackTimerRef.current = null;
            }
            flushSync(() => {
              const afterFn = afterCloseActionRef.current;
              afterCloseActionRef.current = null;
              afterFn?.();
              onCloseRef.current();
            });
            return;
          }
          activeMotion = true;
        }
      }

      // 2. 3D 滚筒垂直焦点滚动弹簧
      const maxIdx = Math.max(0, entriesRef.current.length - 1);
      const clampedTargetScroll = Math.max(0, Math.min(scrollTargetRef.current, maxIdx));
      scrollTargetRef.current = clampedTargetScroll;
      const sDisp = scrollSpringRef.current.value - clampedTargetScroll;
      const solvedScroll = solveAnalyticSpring(
        sDisp,
        scrollSpringRef.current.velocity,
        rawDt,
        ROLLER_RESPONSE,
        ROLLER_DAMPING
      );
      let nextScrollVal = clampedTargetScroll + solvedScroll.value;
      let nextScrollVel = solvedScroll.velocity;
      if (
        Math.abs(nextScrollVal - clampedTargetScroll) < 0.001 &&
        Math.abs(nextScrollVel) < 0.008
      ) {
        nextScrollVal = clampedTargetScroll;
        nextScrollVel = 0;
      } else {
        activeMotion = true;
      }
      scrollSpringRef.current = { value: nextScrollVal, velocity: nextScrollVel };

      const nearestIdx = Math.max(0, Math.min(Math.round(nextScrollVal), maxIdx));
      if (nearestIdx !== focusedIdxRef.current && !dragSessionRef.current?.active) {
        focusedIdxRef.current = nearestIdx;
        setFocusedIdx(nearestIdx);
      }

      // 3. 拖拽实时让位与按钮换位位移弹簧
      const drag = dragSessionRef.current;
      const list = entriesRef.current;
      for (let i = 0; i < list.length; i += 1) {
        const uid = list[i].uid;
        let targetShift = 0;
        if (drag?.active && uid !== drag.uid) {
          if (drag.sourceIdx < drag.overIdx && i > drag.sourceIdx && i <= drag.overIdx) {
            targetShift = -slotStride;
          } else if (
            drag.sourceIdx > drag.overIdx &&
            i >= drag.overIdx &&
            i < drag.sourceIdx
          ) {
            targetShift = slotStride;
          }
        }
        const curShift = shiftSpringsRef.current.get(uid) ?? { value: 0, velocity: 0 };
        if (
          Math.abs(curShift.value - targetShift) > 0.15 ||
          Math.abs(curShift.velocity) > 0.5
        ) {
          const solved = solveAnalyticSpring(
            curShift.value - targetShift,
            curShift.velocity,
            rawDt,
            SHIFT_RESPONSE,
            SHIFT_DAMPING
          );
          shiftSpringsRef.current.set(uid, {
            value: targetShift + solved.value,
            velocity: solved.velocity,
          });
          activeMotion = true;
        } else if (curShift.value !== targetShift || curShift.velocity !== 0) {
          shiftSpringsRef.current.set(uid, { value: targetShift, velocity: 0 });
        }
      }

      // 4. 新增/移除卡片局部缩放弹簧
      scaleSpringsRef.current.forEach((st, uid) => {
        const targetSc = removingUid === uid ? 0.72 : 1;
        if (Math.abs(st.value - targetSc) > 0.002 || Math.abs(st.velocity) > 0.012) {
          const solved = solveAnalyticSpring(
            st.value - targetSc,
            st.velocity,
            rawDt,
            SCALE_RESPONSE,
            SCALE_DAMPING
          );
          scaleSpringsRef.current.set(uid, {
            value: targetSc + solved.value,
            velocity: solved.velocity,
          });
          activeMotion = true;
        } else if (targetSc === 1) {
          scaleSpringsRef.current.delete(uid);
        } else {
          scaleSpringsRef.current.set(uid, { value: targetSc, velocity: 0 });
        }
      });

      if (drag?.active) {
        activeMotion = true;
      }

      applySceneFrame();

      if (!activeMotion) {
        rafRef.current = null;
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [applySceneFrame, removingUid, slotStride]);

  const requestClose = useCallback(
    (options?: {
      commitActive?: boolean;
      dissolved?: boolean;
      onAfterClose?: () => void;
    }) => {
      if (isClosingRef.current) return;
      const shouldCommit = options?.commitActive ?? true;
      if (options?.dissolved) {
        dissolvedExitRef.current = true;
      }
      afterCloseActionRef.current = options?.onAfterClose ?? null;

      const curData = dataRef.current;
      const curList = entriesRef.current;
      if (shouldCommit && curData && curList.length > 0) {
        const safeIdx = Math.max(0, Math.min(focusedIdxRef.current, curList.length - 1));
        if (curData.activeIndex !== safeIdx) {
          onUpdateRef.current({ activeIndex: safeIdx });
        }
        scrollTargetRef.current = safeIdx;
      }

      setAddSheetOpen(false);
      isClosingRef.current = true;
      setIsClosing(true);

      const finishCloseWithAction = () => {
        const afterFn = afterCloseActionRef.current;
        afterCloseActionRef.current = null;
        afterFn?.();
        onCloseRef.current();
      };

      if (prefersReducedMotion()) {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        const rootEl = backdropRef.current;
        if (rootEl && typeof rootEl.animate === 'function') {
          let done = false;
          const runOnce = () => {
            if (done) return;
            done = true;
            if (closeFallbackTimerRef.current !== null) {
              window.clearTimeout(closeFallbackTimerRef.current);
              closeFallbackTimerRef.current = null;
            }
            finishCloseWithAction();
          };
          const anim = rootEl.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 135,
            easing: 'ease-out',
            fill: 'forwards',
          });
          anim.onfinish = runOnce;
          closeFallbackTimerRef.current = window.setTimeout(runOnce, 180);
        } else {
          finishCloseWithAction();
        }
        return;
      }

      if (!dissolvedExitRef.current && originItemId) {
        capturedOriginRef.current =
          queryOriginCardRect(originItemId) ?? capturedOriginRef.current;
      }
      if (stageAnchorRef.current && morphModeRef.current === 'settled') {
        stageAnchorRef.current.style.transform = 'none';
        const r = stageAnchorRef.current.getBoundingClientRect();
        stageCenterRef.current = {
          x: r.left + r.width * 0.5,
          y: r.top + r.height * 0.5,
        };
      }

      morphModeRef.current = 'exit';
      startPhysicsLoop();

      if (closeFallbackTimerRef.current !== null) {
        window.clearTimeout(closeFallbackTimerRef.current);
      }
      closeFallbackTimerRef.current = window.setTimeout(() => {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        finishCloseWithAction();
      }, 520);
    },
    [originItemId, startPhysicsLoop]
  );

  useEffect(() => {
    if (!open) return;
    registerModal();
    return () => {
      unregisterModal();
    };
  }, [open, registerModal, unregisterModal]);

  // 打开首帧初始化源坐标与入场空间形变
  useLayoutEffect(() => {
    if (!open || !data) return;

    isClosingRef.current = false;
    dissolvedExitRef.current = false;
    afterCloseActionRef.current = null;
    setIsClosing(false);
    setDraggingUid(null);
    setRemovingUid(null);
    dragSessionRef.current = null;
    shiftSpringsRef.current.clear();
    scaleSpringsRef.current.clear();

    const safeIdx = Math.max(0, Math.min(data.activeIndex ?? 0, Math.max(0, data.items.length - 1)));
    focusedIdxRef.current = safeIdx;
    setFocusedIdx(safeIdx);
    scrollTargetRef.current = safeIdx;
    scrollSpringRef.current = { value: safeIdx, velocity: 0 };

    const anchorEl = stageAnchorRef.current;
    if (anchorEl) {
      anchorEl.style.transform = 'none';
      const r = anchorEl.getBoundingClientRect();
      stageCenterRef.current = {
        x: r.left + r.width * 0.5,
        y: r.top + r.height * 0.5,
      };
    }
    capturedOriginRef.current = queryOriginCardRect(originItemId);

    if (prefersReducedMotion()) {
      morphModeRef.current = 'settled';
      morphSpringRef.current = { value: 1, velocity: 0 };
      applySceneFrame();
      return;
    }

    morphModeRef.current = 'enter';
    morphSpringRef.current = { value: 0, velocity: MORPH_ENTER_LAUNCH_VELOCITY };
    applySceneFrame();
    startPhysicsLoop();
    // 仅在弹窗新打开时执行一次入场初始化
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !data) return;
    applySceneFrame();
  }, [open, data, entries, applySceneFrame]);

  useEffect(() => {
    if (!open) {
      setAddSheetOpen(false);
      setSheetRendered(false);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (closeFallbackTimerRef.current !== null) {
        window.clearTimeout(closeFallbackTimerRef.current);
        closeFallbackTimerRef.current = null;
      }
      if (removeCommitTimerRef.current !== null) {
        window.clearTimeout(removeCommitTimerRef.current);
        removeCommitTimerRef.current = null;
      }
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (addSheetOpen) {
          setAddSheetOpen(false);
        } else {
          requestClose({ commitActive: true });
        }
      } else if (e.key === 'ArrowDown' && !addSheetOpen) {
        e.preventDefault();
        const maxIdx = Math.max(0, entriesRef.current.length - 1);
        const next = Math.min(maxIdx, Math.round(scrollTargetRef.current) + 1);
        scrollTargetRef.current = next;
        focusedIdxRef.current = next;
        setFocusedIdx(next);
        startPhysicsLoop();
      } else if (e.key === 'ArrowUp' && !addSheetOpen) {
        e.preventDefault();
        const next = Math.max(0, Math.round(scrollTargetRef.current) - 1);
        scrollTargetRef.current = next;
        focusedIdxRef.current = next;
        setFocusedIdx(next);
        startPhysicsLoop();
      }
    };
    const handleResize = () => {
      const anchorEl = stageAnchorRef.current;
      if (anchorEl && morphModeRef.current === 'settled') {
        anchorEl.style.transform = 'none';
        const r = anchorEl.getBoundingClientRect();
        stageCenterRef.current = {
          x: r.left + r.width * 0.5,
          y: r.top + r.height * 0.5,
        };
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [open, addSheetOpen, requestClose, startPhysicsLoop]);

  // 顶部「向叠放中添加卡片」二级浮层弹簧开合动画
  useLayoutEffect(() => {
    const el = addSheetRef.current;
    if (!sheetRendered || !el) return;

    if (addSheetTimerRef.current !== null) {
      window.clearTimeout(addSheetTimerRef.current);
      addSheetTimerRef.current = null;
    }
    if (addSheetAnimRef.current) {
      addSheetAnimRef.current.cancel();
      addSheetAnimRef.current = null;
    }

    if (addSheetOpen) {
      el.style.visibility = '';
      el.style.pointerEvents = '';
      el.style.opacity = '';
      el.style.transform = '';
      if (prefersReducedMotion() || typeof el.animate !== 'function') return;

      const sample = sampleAnalyticSpring(0, 1, 0.5, {
        response: 0.24,
        dampingRatio: 0.96,
      });
      const keyframes: Keyframe[] = sample.values.map((p) => ({
        opacity: smoothstep(0, 0.4, p),
        transform: `translate3d(-50%, ${(-10 * (1 - p)).toFixed(2)}px, 0) scale(${(0.92 + 0.08 * p).toFixed(4)})`,
      }));
      keyframes[keyframes.length - 1] = {
        opacity: 1,
        transform: 'translate3d(-50%, 0, 0) scale(1)',
      };
      const anim = el.animate(keyframes, { duration: sample.durationMs, easing: 'linear' });
      addSheetAnimRef.current = anim;
      anim.onfinish = () => {
        if (addSheetAnimRef.current === anim) {
          addSheetAnimRef.current = null;
        }
      };
    } else {
      el.style.pointerEvents = 'none';
      if (prefersReducedMotion() || typeof el.animate !== 'function') {
        setSheetRendered(false);
        return;
      }

      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (addSheetTimerRef.current !== null) {
          window.clearTimeout(addSheetTimerRef.current);
          addSheetTimerRef.current = null;
        }
        el.style.opacity = '0';
        el.style.visibility = 'hidden';
        if (addSheetAnimRef.current) {
          addSheetAnimRef.current.cancel();
          addSheetAnimRef.current = null;
        }
        setSheetRendered(false);
      };

      const sample = sampleAnalyticSpring(0, 1, 0, {
        response: 0.17,
        dampingRatio: 1.0,
      });
      const keyframes: Keyframe[] = sample.values.map((p) => ({
        opacity: 1 - smoothstep(0, 0.88, p),
        transform: `translate3d(-50%, ${(-8 * p).toFixed(2)}px, 0) scale(${(1 - 0.06 * p).toFixed(4)})`,
      }));
      keyframes[keyframes.length - 1] = {
        opacity: 0,
        transform: 'translate3d(-50%, -8px, 0) scale(0.94)',
      };
      const anim = el.animate(keyframes, {
        duration: sample.durationMs,
        easing: 'linear',
        fill: 'forwards',
      });
      addSheetAnimRef.current = anim;
      anim.onfinish = finish;
      addSheetTimerRef.current = window.setTimeout(finish, sample.durationMs + 50);
    }
  }, [addSheetOpen, sheetRendered]);

  useEffect(() => {
    return () => {
      if (addSheetTimerRef.current !== null) window.clearTimeout(addSheetTimerRef.current);
      if (addSheetAnimRef.current) addSheetAnimRef.current.cancel();
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (closeFallbackTimerRef.current !== null) window.clearTimeout(closeFallbackTimerRef.current);
      if (removeCommitTimerRef.current !== null) window.clearTimeout(removeCommitTimerRef.current);
    };
  }, []);

  const getWidgetLabel = useCallback(
    (type: WidgetType): string => {
      const map: Partial<Record<WidgetType, string>> = {
        calendar: t.calendarWidget,
        clock: t.clockWidget,
        search: t.searchWidget,
        notepad: t.notepadWidget,
        todo: t.todoWidget,
        habits: t.habitsWidget,
        countdown: t.countdownWidget,
        weather: t.weatherWidget,
        shortcuts: t.shortcutsWidget,
        calculator: t.calculatorWidget,
        rss: t.rssWidget,
        translate: t.translateWidget,
        ai: t.aiWidget,
        history: t.historyWidget,
        'bookmarks-folder': t.bookmarksFolderWidget,
        'screen-time': t.screenTimeWidget,
        downloads: t.downloadsWidget,
      };
      return map[type] ?? type;
    },
    [t]
  );

  const compatibleTemplates = useMemo(
    () =>
      (Object.keys(WIDGET_VARIANTS) as WidgetKey[])
        .filter((k) => k !== 'stack')
        .map((key) => {
          const match = WIDGET_VARIANTS[key].find((v) => v.w === widthCells && v.h === heightCells);
          return match ? { key, variant: match } : null;
        })
        .filter((v): v is NonNullable<typeof v> => v !== null),
    [widthCells, heightCells]
  );

  const handleRollerWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (isClosingRef.current || dragSessionRef.current?.active) return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('[data-stack-add-sheet="true"]')) return;
      e.stopPropagation();

      const count = entriesRef.current.length;
      if (count <= 1) return;

      const unitPx =
        e.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 36
          : e.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? 240
          : 1;
      const dy = e.deltaY * unitPx;
      const absDy = Math.abs(dy);
      if (absDy < 0.5) return;

      const dir: -1 | 1 = dy > 0 ? 1 : -1;
      const now = performance.now();
      const ws = wheelStateRef.current;
      const dt = now - ws.lastEventTime;

      const isNewGesture = dt > WHEEL_GESTURE_GAP_MS;
      const isReversed = ws.lastDir !== 0 && dir !== ws.lastDir && absDy >= 8;
      const isDiscreteWheelTick =
        e.deltaMode !== WheelEvent.DOM_DELTA_PIXEL ||
        (dt >= 46 && absDy >= 48 && absDy >= ws.lastAbs - 4);
      const isReaccelerated =
        !ws.gestureArmed &&
        ws.peakAbsSinceStep > 0 &&
        ws.lastAbs < ws.peakAbsSinceStep * 0.55 &&
        absDy > ws.lastAbs * 1.35 + 10;

      if (isNewGesture || isReversed || isDiscreteWheelTick || isReaccelerated) {
        ws.gestureArmed = true;
        ws.accumPx = 0;
        ws.peakAbsSinceStep = 0;
      }

      ws.lastEventTime = now;
      ws.lastAbs = absDy;
      ws.lastDir = dir;

      if (!ws.gestureArmed) {
        if (absDy > ws.peakAbsSinceStep) ws.peakAbsSinceStep = absDy;
        return;
      }

      ws.accumPx += dy;
      if (Math.abs(ws.accumPx) < WHEEL_STEP_THRESHOLD_PX) return;

      const stepDir: -1 | 1 = ws.accumPx > 0 ? 1 : -1;
      ws.gestureArmed = false;
      ws.accumPx = 0;
      ws.peakAbsSinceStep = absDy;

      const curTarget = Math.round(scrollTargetRef.current);
      const nextTarget = curTarget + stepDir;

      if (nextTarget < 0 || nextTarget >= count) {
        // 列表首尾越界时注入温和速度脉冲，产生 3D 滚筒弧面橡皮筋微倾回弹
        scrollSpringRef.current.velocity = Math.max(
          -5,
          Math.min(5, scrollSpringRef.current.velocity + stepDir * 1.9)
        );
        startPhysicsLoop();
        return;
      }

      scrollTargetRef.current = nextTarget;
      scrollSpringRef.current.velocity = Math.max(
        -12,
        Math.min(12, scrollSpringRef.current.velocity + stepDir * 1.8)
      );
      focusedIdxRef.current = nextTarget;
      setFocusedIdx(nextTarget);
      onUpdateRef.current({ activeIndex: nextTarget });
      startPhysicsLoop();
    },
    [startPhysicsLoop]
  );

  const focusCardAt = useCallback(
    (idx: number) => {
      const count = entriesRef.current.length;
      if (count === 0) return;
      const safe = Math.max(0, Math.min(idx, count - 1));
      scrollTargetRef.current = safe;
      focusedIdxRef.current = safe;
      setFocusedIdx(safe);
      onUpdate({ activeIndex: safe });
      startPhysicsLoop();
    },
    [onUpdate, startPhysicsLoop]
  );

  const moveItem = useCallback(
    (fromIdx: number, toIdx: number) => {
      const cur = entriesRef.current;
      if (toIdx < 0 || toIdx >= cur.length || fromIdx === toIdx) return;

      if (!prefersReducedMotion()) {
        for (let i = Math.min(fromIdx, toIdx); i <= Math.max(fromIdx, toIdx); i += 1) {
          const entry = cur[i];
          const prevShift = shiftSpringsRef.current.get(entry.uid)?.value ?? 0;
          let nextIdxForEntry = i;
          if (i === fromIdx) nextIdxForEntry = toIdx;
          else if (fromIdx < toIdx) nextIdxForEntry = i - 1;
          else nextIdxForEntry = i + 1;
          const deltaPx = (i - nextIdxForEntry) * slotStride;
          shiftSpringsRef.current.set(entry.uid, {
            value: prevShift + deltaPx,
            velocity: 0,
          });
        }
      }

      const nextEntries = [...cur];
      const [moved] = nextEntries.splice(fromIdx, 1);
      nextEntries.splice(toIdx, 0, moved);
      entriesRef.current = nextEntries;
      setEntries(nextEntries);

      scrollTargetRef.current = toIdx;
      focusedIdxRef.current = toIdx;
      setFocusedIdx(toIdx);
      onUpdate({
        items: nextEntries.map((e) => e.child),
        activeIndex: toIdx,
      });
      startPhysicsLoop();
    },
    [onUpdate, slotStride, startPhysicsLoop]
  );

  const removeItem = useCallback(
    (idx: number) => {
      const cur = entriesRef.current;
      if (cur.length <= 1 || removingUid !== null) return;
      const targetEntry = cur[idx];
      if (!targetEntry) return;

      const commitRemoval = () => {
        removeCommitTimerRef.current = null;
        const latest = entriesRef.current;
        const removePos = latest.findIndex((e) => e.uid === targetEntry.uid);
        if (removePos === -1 || latest.length <= 1) {
          setRemovingUid(null);
          return;
        }

        if (!prefersReducedMotion()) {
          for (let i = removePos + 1; i < latest.length; i += 1) {
            const follower = latest[i];
            const prevShift = shiftSpringsRef.current.get(follower.uid)?.value ?? 0;
            shiftSpringsRef.current.set(follower.uid, {
              value: prevShift + slotStride,
              velocity: 0,
            });
          }
        }

        scaleSpringsRef.current.delete(targetEntry.uid);
        const nextEntries = latest.filter((e) => e.uid !== targetEntry.uid);
        const nextActive = Math.max(0, Math.min(removePos, nextEntries.length - 1));
        entriesRef.current = nextEntries;
        setRemovingUid(null);
        setEntries(nextEntries);

        scrollTargetRef.current = nextActive;
        focusedIdxRef.current = nextActive;
        setFocusedIdx(nextActive);
        onUpdate({
          items: nextEntries.map((e) => e.child),
          activeIndex: nextActive,
        });
        startPhysicsLoop();
      };

      if (prefersReducedMotion()) {
        commitRemoval();
        return;
      }

      setRemovingUid(targetEntry.uid);
      const curScale = scaleSpringsRef.current.get(targetEntry.uid) ?? { value: 1, velocity: 0 };
      scaleSpringsRef.current.set(targetEntry.uid, curScale);
      startPhysicsLoop();

      if (removeCommitTimerRef.current !== null) {
        window.clearTimeout(removeCommitTimerRef.current);
      }
      removeCommitTimerRef.current = window.setTimeout(commitRemoval, 175);
    },
    [onUpdate, removingUid, slotStride, startPhysicsLoop]
  );

  const addTemplate = useCallback(
    (child: StackChildWidgetData) => {
      const cur = entriesRef.current;
      if (cur.length >= 8) return;
      const freshUid = nextEntryUid();
      if (!prefersReducedMotion()) {
        scaleSpringsRef.current.set(freshUid, { value: 0.78, velocity: 1.7 });
      }
      const nextEntries = [...cur, { uid: freshUid, child }];
      const nextIdx = nextEntries.length - 1;
      entriesRef.current = nextEntries;
      setEntries(nextEntries);
      setAddSheetOpen(false);

      scrollTargetRef.current = nextIdx;
      focusedIdxRef.current = nextIdx;
      setFocusedIdx(nextIdx);
      onUpdate({
        items: nextEntries.map((e) => e.child),
        activeIndex: nextIdx,
      });
      startPhysicsLoop();
    },
    [onUpdate, startPhysicsLoop]
  );

  const handleCardPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, entry: TrackedStackEntry, idx: number) => {
      if (e.button !== 0 || entriesRef.current.length <= 1 || isClosingRef.current || removingUid) {
        return;
      }
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('button')) return;

      const session: PointerDragSession = {
        pointerId: e.pointerId,
        uid: entry.uid,
        sourceIdx: idx,
        overIdx: idx,
        startY: e.clientY,
        currentY: e.clientY,
        startScroll: scrollSpringRef.current.value,
        active: false,
      };
      dragSessionRef.current = session;

      const onMove = (ev: PointerEvent) => {
        const cur = dragSessionRef.current;
        if (!cur || ev.pointerId !== cur.pointerId) return;
        const dist = Math.abs(ev.clientY - cur.startY);
        if (!cur.active && dist < 6) return;

        if (!cur.active) {
          cur.active = true;
          setDraggingUid(cur.uid);
        }
        cur.currentY = ev.clientY;

        // 拖至玻璃滚筒舱上下边缘时温和自动推进滚筒，支持跨多卡长距离重排
        const chamberEl = stageAnchorRef.current;
        if (chamberEl) {
          const rect = chamberEl.getBoundingClientRect();
          const maxIdx = Math.max(0, entriesRef.current.length - 1);
          if (ev.clientY < rect.top + 38 && scrollTargetRef.current > 0) {
            scrollTargetRef.current = Math.max(0, scrollTargetRef.current - 0.065);
          } else if (ev.clientY > rect.bottom - 38 && scrollTargetRef.current < maxIdx) {
            scrollTargetRef.current = Math.min(maxIdx, scrollTargetRef.current + 0.065);
          }
        }

        const totalDeltaPx =
          cur.currentY - cur.startY + (scrollSpringRef.current.value - cur.startScroll) * slotStride;
        const count = entriesRef.current.length;
        const nextOver = Math.max(
          0,
          Math.min(count - 1, Math.round(cur.sourceIdx + totalDeltaPx / slotStride))
        );
        cur.overIdx = nextOver;
        startPhysicsLoop();
      };

      const onEnd = (ev: PointerEvent) => {
        const cur = dragSessionRef.current;
        if (!cur || ev.pointerId !== cur.pointerId) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);

        dragSessionRef.current = null;
        setDraggingUid(null);

        if (!cur.active) return;

        suppressCardClickRef.current = true;
        window.setTimeout(() => {
          suppressCardClickRef.current = false;
        }, 80);

        const list = entriesRef.current;
        const totalDeltaPx =
          cur.currentY - cur.startY + (scrollSpringRef.current.value - cur.startScroll) * slotStride;
        const fromIdx = cur.sourceIdx;
        const toIdx = cur.overIdx;

        if (fromIdx === toIdx) {
          shiftSpringsRef.current.set(cur.uid, {
            value: totalDeltaPx,
            velocity: 0,
          });
          scrollTargetRef.current = Math.round(scrollTargetRef.current);
          startPhysicsLoop();
          return;
        }

        // 将松手瞬间的真实屏幕坐标无缝转换为新下标下的残余弹簧偏移，确保 0 像素跳变吸附落槽
        for (let i = 0; i < list.length; i += 1) {
          const itemEntry = list[i];
          if (i === fromIdx) {
            const residualPx = (fromIdx - toIdx) * slotStride + totalDeltaPx;
            shiftSpringsRef.current.set(itemEntry.uid, {
              value: residualPx,
              velocity: 0,
            });
          } else {
            const curShift = shiftSpringsRef.current.get(itemEntry.uid)?.value ?? 0;
            let nextIdxForEntry = i;
            if (fromIdx < toIdx && i > fromIdx && i <= toIdx) nextIdxForEntry = i - 1;
            else if (fromIdx > toIdx && i >= toIdx && i < fromIdx) nextIdxForEntry = i + 1;
            const indexChangeCompensation = (i - nextIdxForEntry) * slotStride;
            shiftSpringsRef.current.set(itemEntry.uid, {
              value: curShift + indexChangeCompensation,
              velocity: 0,
            });
          }
        }

        const nextEntries = [...list];
        const [moved] = nextEntries.splice(fromIdx, 1);
        nextEntries.splice(toIdx, 0, moved);
        entriesRef.current = nextEntries;
        setEntries(nextEntries);

        scrollTargetRef.current = toIdx;
        focusedIdxRef.current = toIdx;
        setFocusedIdx(toIdx);
        onUpdate({
          items: nextEntries.map((ent) => ent.child),
          activeIndex: toIdx,
        });
        startPhysicsLoop();
      };

      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    },
    [onUpdate, removingUid, slotStride, startPhysicsLoop]
  );

  if (!open || !data) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.stackEditTitle}
      data-widget-stack-editor="true"
      onWheel={handleRollerWheel}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          if (addSheetOpen) {
            setAddSheetOpen(false);
          }
        }
      }}
      style={{ fontFamily: MAC_SYSTEM_FONT }}
      className={`fixed inset-0 z-[10980] flex flex-col items-center justify-between px-6 py-7 select-none text-white ${
        isClosing ? 'pointer-events-none' : ''
      }`}
    >
      <div
        ref={backdropRef}
        aria-hidden="true"
        onClick={() => {
          if (addSheetOpen) {
            setAddSheetOpen(false);
          } else {
            requestClose({ commitActive: true });
          }
        }}
        style={{
          backgroundColor: systemDark
            ? 'rgba(16, 20, 28, 0.36)'
            : 'rgba(255, 255, 255, 0.10)',
          backdropFilter: 'blur(48px) saturate(185%)',
          WebkitBackdropFilter: 'blur(48px) saturate(185%)',
        }}
        className="fixed inset-0 z-0 will-change-[opacity]"
      />

      <div ref={topBarRef} className="relative z-20 flex items-center justify-center will-change-transform">
        <div
          className={`flex items-center gap-2 rounded-full border p-1 backdrop-blur-2xl ${
            systemDark
              ? 'border-white/[0.16] bg-[#1e1e22]/86 shadow-[0_12px_28px_rgba(0,0,0,0.42)]'
              : 'border-white/40 bg-black/28 shadow-[0_10px_24px_rgba(15,23,42,0.22)]'
          }`}
        >
          <button
            type="button"
            onClick={() => setAddSheetOpen((v) => !v)}
            disabled={entries.length >= 8}
            aria-label={t.stackAddCard}
            title={t.stackAddCard}
            className={`inline-flex items-center gap-1 rounded-full px-3.5 h-[28px] text-[12.5px] font-medium text-white transition active:scale-[0.96] ${
              entries.length >= 8
                ? 'opacity-40 cursor-default'
                : 'hover:bg-white/14 cursor-pointer'
            } ${addSheetOpen ? 'bg-white/20' : ''}`}
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.3]" />
            <span>{t.stackAddCard}</span>
          </button>

          <button
            type="button"
            onClick={() => requestClose({ commitActive: true })}
            aria-label={t.done}
            title={t.done}
            className={`rounded-full px-4 h-[28px] text-[12.5px] font-medium text-white transition active:scale-[0.96] cursor-pointer ${
              systemDark ? 'bg-[#0a84ff] hover:bg-[#1e90ff]' : 'bg-[#007aff] hover:bg-[#0066d6]'
            }`}
          >
            {t.done}
          </button>
        </div>
      </div>

      {sheetRendered && (
        <div
          ref={addSheetRef}
          data-stack-add-sheet="true"
          onClick={(e) => e.stopPropagation()}
          style={{ transform: 'translate3d(-50%, 0, 0)', transformOrigin: '50% 0%' }}
          className="fixed left-1/2 top-[76px] z-[10995] w-[min(420px,calc(100vw-32px))] rounded-[24px] border border-white/22 bg-[#1e242c]/90 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-2xl will-change-transform"
        >
          <div className="mb-3 flex items-center justify-between px-1">
            <span className="text-[13.5px] font-semibold text-white/95">
              {t.stackAddCard}
            </span>
            <button
              type="button"
              onClick={() => setAddSheetOpen(false)}
              aria-label={t.close}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/75 hover:bg-white/18 hover:text-white cursor-pointer transition"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="max-h-[260px] space-y-3 overflow-y-auto pr-1">
            {screenCandidates.length > 0 && onMergeFromScreen && (
              <div>
                <div className="mb-1.5 px-1 text-[11.5px] font-medium text-white/55">
                  {t.stackMergeFromScreen}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {screenCandidates.map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => {
                        onMergeFromScreen(cand.id);
                        setAddSheetOpen(false);
                        requestAnimationFrame(() => {
                          const nextIdx = Math.max(0, entriesRef.current.length);
                          scrollTargetRef.current = nextIdx;
                          focusedIdxRef.current = nextIdx;
                          setFocusedIdx(nextIdx);
                          startPhysicsLoop();
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[#0a84ff]/45 bg-[#0a84ff]/22 px-3 py-1.5 text-[12px] font-medium text-[#8cc8ff] hover:bg-[#0a84ff]/34 active:scale-95 transition cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{cand.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {compatibleTemplates.length > 0 && (
              <div>
                <div className="mb-1.5 px-1 text-[11.5px] font-medium text-white/55">
                  {t.stackNewCompatibleCard}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {compatibleTemplates.map(({ key, variant }) => {
                    if (
                      variant.data.type === 'bookmark' ||
                      variant.data.type === 'folder' ||
                      variant.data.type === 'stack'
                    ) {
                      return null;
                    }
                    const childData = variant.data as StackChildWidgetData;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => addTemplate(childData)}
                        className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[12px] font-medium text-white/90 hover:border-white/30 hover:bg-white/18 active:scale-95 transition cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        <span>{getWidgetLabel(childData.type)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="relative z-10 flex items-center justify-center">
        <div
          ref={stageAnchorRef}
          style={{ width: `${containerW}px`, height: `${containerH}px` }}
          className="relative flex items-center justify-center will-change-transform"
        >
          <div
            ref={chamberShellRef}
            aria-hidden="true"
            style={{
              background: systemDark
                ? 'linear-gradient(155deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.06) 55%, rgba(255,255,255,0.11) 100%)'
                : 'linear-gradient(155deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.14) 55%, rgba(255,255,255,0.24) 100%)',
              boxShadow: systemDark
                ? '0 28px 68px rgba(0,0,0,0.36), inset 0 1px 0 rgba(255,255,255,0.36), inset 0 -1px 0 rgba(255,255,255,0.12)'
                : '0 24px 60px rgba(15,23,42,0.16), inset 0 1px 0 rgba(255,255,255,0.62), inset 0 -1px 0 rgba(255,255,255,0.24)',
            }}
            className={`pointer-events-none absolute inset-0 rounded-[44px] border backdrop-blur-2xl will-change-transform ${
              systemDark ? 'border-white/25' : 'border-white/48'
            }`}
          />

          <div
            style={{ perspective: '820px', perspectiveOrigin: '50% 50%' }}
            className="relative h-full w-full overflow-hidden rounded-[44px]"
          >
            {entries.map((entry, idx) => {
              const previewVariant: WidgetSlideVariant = {
                w: widthCells,
                h: heightCells,
                data: entry.child,
              };
              const isDragged = draggingUid === entry.uid;

              return (
                <div
                  key={entry.uid}
                  ref={(slotEl) => {
                    if (slotEl) {
                      const labelEl = slotEl.querySelector<HTMLSpanElement>(
                        '[data-stack-card-label="true"]'
                      );
                      const controlsEl = slotEl.querySelector<HTMLDivElement>(
                        '[data-stack-card-controls="true"]'
                      );
                      cardSlotNodesRef.current.set(entry.uid, {
                        slotEl,
                        labelEl,
                        controlsEl,
                      });
                    } else {
                      cardSlotNodesRef.current.delete(entry.uid);
                    }
                  }}
                  onPointerDown={(e) => handleCardPointerDown(e, entry, idx)}
                  onClick={() => {
                    if (suppressCardClickRef.current || isClosingRef.current) return;
                    focusCardAt(idx);
                  }}
                  style={{
                    left: '50%',
                    top: '50%',
                    marginLeft: `${-cardW * 0.5}px`,
                    marginTop: `${-cardH * 0.5}px`,
                    width: `${cardW}px`,
                    height: `${cardH}px`,
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                  }}
                  className={`group absolute flex flex-col items-center will-change-transform ${
                    entries.length > 1
                      ? isDragged
                        ? 'cursor-grabbing'
                        : 'cursor-grab'
                      : 'cursor-pointer'
                  }`}
                >
                  <div
                    style={{
                      width: `${cardW}px`,
                      height: `${cardH}px`,
                      animationDelay: `${-((idx % 5) * 0.032).toFixed(3)}s`,
                    }}
                    className={`relative rounded-[26px] transition-shadow duration-150 ${
                      isDragged
                        ? 'shadow-[0_24px_48px_rgba(0,0,0,0.48)] ring-2 ring-[#0a84ff]/80'
                        : 'shadow-[0_14px_34px_rgba(0,0,0,0.34)]'
                    } ${!isDragged && !isClosing ? 'edit-jiggle-widget' : ''}`}
                  >
                    <div className="pointer-events-none h-full w-full overflow-hidden rounded-[26px]">
                      <WidgetErrorBoundary resetKey={entry.uid}>
                        {renderWidgetLivePreview(previewVariant)}
                      </WidgetErrorBoundary>
                    </div>

                    {entries.length > 1 && (
                      <div data-stack-card-controls="true">
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            removeItem(idx);
                          }}
                          aria-label={t.widgetRemove}
                          title={t.widgetRemove}
                          className={`absolute -left-2.5 -top-2.5 z-20 flex h-[24px] w-[24px] items-center justify-center rounded-full shadow-[0_3px_10px_rgba(0,0,0,0.28),inset_0_0.5px_0_rgba(255,255,255,0.5)] transition active:scale-90 cursor-pointer ${
                            systemDark
                              ? 'bg-[#3a3a3c] text-white/92 ring-1 ring-white/18 hover:bg-[#ff453a] hover:text-white'
                              : 'bg-[#e5e5ea] text-[#1d1d1f] ring-1 ring-black/10 hover:bg-[#ff3b30] hover:text-white'
                          }`}
                        >
                          <Minus className="h-3.5 w-3.5 stroke-[2.8]" />
                        </button>

                        <div
                          className={`absolute -right-2.5 top-2 z-20 flex flex-col gap-1 transition-opacity duration-150 ${
                            isDragged ? 'opacity-0 pointer-events-none' : 'opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={idx === 0}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              moveItem(idx, idx - 1);
                            }}
                            aria-label={t.stackMoveUp}
                            title={t.stackMoveUp}
                            className="flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md hover:bg-black/75 disabled:opacity-30 cursor-pointer transition"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === entries.length - 1}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              moveItem(idx, idx + 1);
                            }}
                            aria-label={t.stackMoveDown}
                            title={t.stackMoveDown}
                            className="flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md hover:bg-black/75 disabled:opacity-30 cursor-pointer transition"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          {onReleaseChild && (
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (entries.length <= 2) {
                                  requestClose({
                                    commitActive: false,
                                    dissolved: true,
                                    onAfterClose: () => onReleaseChild(idx),
                                  });
                                } else {
                                  onReleaseChild(idx);
                                }
                              }}
                              title={t.stackReleaseCard}
                              aria-label={t.stackReleaseCard}
                              className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0a84ff]/85 text-white backdrop-blur-md hover:bg-[#0a84ff] cursor-pointer transition"
                            >
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <span
                    data-stack-card-label="true"
                    className="pointer-events-none absolute top-full mt-2 whitespace-nowrap text-[13px] font-semibold tracking-[-0.01em] text-white/95 drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]"
                  >
                    {getWidgetLabel(entry.child.type)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {entries.length > 1 && (
          <div
            ref={dotsBarRef}
            className="absolute -right-7 top-1/2 flex -translate-y-1/2 flex-col items-center gap-2"
          >
            {entries.map((entry, idx) => {
              const active = idx === focusedIdx;
              return (
                <button
                  key={`dot-${entry.uid}`}
                  type="button"
                  onClick={() => focusCardAt(idx)}
                  aria-label={`${idx + 1}. ${getWidgetLabel(entry.child.type)}`}
                  className={`rounded-full transition-all duration-200 cursor-pointer ${
                    active
                      ? 'h-4 w-2 bg-white shadow-[0_0_6px_rgba(255,255,255,0.65)]'
                      : 'h-2 w-2 bg-white/40 hover:bg-white/72'
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>

      <div
        ref={bottomBarRef}
        className="relative z-20 flex items-start justify-center gap-16 pb-2 will-change-transform"
      >
        <button
          type="button"
          onClick={() => onUpdate({ autoRotate: !autoRotate })}
          className="flex flex-col items-center gap-2 group cursor-pointer"
        >
          <div
            className={`flex h-13 w-13 items-center justify-center rounded-full shadow-[0_8px_22px_rgba(0,0,0,0.28)] transition active:scale-95 ${
              autoRotate
                ? 'bg-[#0a84ff] text-white'
                : 'bg-white/16 text-white/82 hover:bg-white/24'
            }`}
          >
            <RefreshCw className="h-5.5 w-5.5 stroke-[2]" />
          </div>
          <div className="text-center leading-tight">
            <div className="text-[13px] font-semibold text-white">
              {t.stackSmartRotate}
            </div>
            <div className="mt-0.5 text-[12px] text-white/70">
              {autoRotate ? t.stackSmartRotateOn : t.stackSmartRotateOff}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            requestClose({
              commitActive: false,
              dissolved: true,
              onAfterClose: () => onUnstack(),
            });
          }}
          className="flex flex-col items-center gap-2 group cursor-pointer"
        >
          <div className="flex h-13 w-13 items-center justify-center rounded-full bg-white/16 text-white shadow-[0_8px_22px_rgba(0,0,0,0.28)] transition hover:bg-[#ff453a] active:scale-95">
            <Ungroup className="h-5.5 w-5.5 stroke-[2]" />
          </div>
          <div className="text-center leading-tight">
            <div className="text-[13px] font-semibold text-white">{t.stackUnstack}</div>
            <div className="mt-0.5 text-[12px] text-white/70">
              {t.stackSeparateHint}
            </div>
          </div>
        </button>
      </div>
    </div>,
    document.body
  );
};
