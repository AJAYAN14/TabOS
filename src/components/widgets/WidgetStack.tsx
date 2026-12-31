import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { StackChildWidgetData, WidgetStackData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { isStackAutoRotateEnabled } from '../../engine/smartRotate';
import {
  buildSmartRotateStoreFingerprint,
  evaluateSmartStackFromStore,
} from '../../hooks/useSmartRotate';
import {
  recordStackAutoSwitch,
  recordStackInteraction,
  refreshBackgroundDownloadsSignal,
  refreshBackgroundScreenTimeSignal,
  setStackManualPin,
  subscribeSmartRotateMeta,
} from '../../platform/smartRotateStorage';
import { isExtensionEnv } from '../../platform/browser';
import { fetchRssFeed, PRESET_RSS_FEEDS } from '../../platform/rss';
import {
  fetchWeatherSnapshot,
  isWeatherCacheFresh,
} from '../../platform/weather';
import {
  prefersReducedMotion,
  smoothstep,
  solveAnalyticSpring,
  type SpringState,
} from '../../utils/spring';
import { getMacWidgetRadiusPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_WIDGET_RADIUS_CLASS } from './widgetTheme';

interface WidgetStackProps {
  stackId?: string;
  data: WidgetStackData;
  widthCells: number;
  heightCells: number;
  preview?: boolean;
  onChangeIndex: (nextIndex: number, source?: 'user' | 'smart') => void;
  onUpdateChild?: (childIndex: number, patch: Partial<StackChildWidgetData>) => void;
  renderChild: (childData: StackChildWidgetData, childIndex: number) => React.ReactNode;
}

const RSS_BG_TTL_MS = 15 * 60 * 1000;
const BG_FETCH_RETRY_COOLDOWN_MS = 10 * 60 * 1000;
const bgRefreshInFlightKeys = new Set<string>();
const bgRefreshFailedAtByKey = new Map<string, number>();

async function canFetchAutoWeatherSilently(hasCachedCoord: boolean): Promise<boolean> {
  if (hasCachedCoord) return true;
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return false;
  }
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' });
    return status.state === 'granted';
  } catch {
    return false;
  }
}

const DRUM_RESPONSE = 0.28;
const DRUM_DAMPING = 0.95;
const PEEK_RESPONSE = 0.22;
const PEEK_DAMPING = 1.0;

const DRUM_MAX_TILT_DEG = 26;
const PEEK_IDLE_TILT_DEG = 13;
const WHEEL_STEP_THRESHOLD_PX = 20;
const WHEEL_GESTURE_GAP_MS = 115;
const INDICATOR_HIDE_DELAY_MS = 1600;

function wrapIndex(virtualIdx: number, count: number): number {
  if (count <= 0) return 0;
  return ((virtualIdx % count) + count) % count;
}

function shortestWrappedDelta(fromWrapped: number, toWrapped: number, count: number): number {
  if (count <= 1) return 0;
  let diff = toWrapped - fromWrapped;
  const half = count / 2;
  if (diff > half) diff -= count;
  else if (diff < -half) diff += count;
  return diff;
}

interface ActiveSlotDescriptor {
  childIdx: number;
  virtualSlot: number;
}

/**
 * 计算当前滚筒弧面上需要挂载的卡片槽位（最多 3 张）；
 * 当 N = 2 时上下相邻槽位指向同一张后备卡，按更靠近视点的弧侧唯一分配以消除双影。
 */
function resolveVisibleSlots(
  count: number,
  centerSlot: number,
  drumValue: number,
  showNeighbors: boolean
): ActiveSlotDescriptor[] {
  if (count <= 0) return [];
  const centerChild = wrapIndex(centerSlot, count);
  if (count === 1 || !showNeighbors) {
    return [{ childIdx: centerChild, virtualSlot: centerSlot }];
  }

  if (count === 2) {
    const otherChild = 1 - centerChild;
    const frac = drumValue - centerSlot;
    const preferredNeighborSlot = frac < -0.01 ? centerSlot - 1 : centerSlot + 1;
    return [
      { childIdx: centerChild, virtualSlot: centerSlot },
      { childIdx: otherChild, virtualSlot: preferredNeighborSlot },
    ];
  }

  return [
    { childIdx: wrapIndex(centerSlot - 1, count), virtualSlot: centerSlot - 1 },
    { childIdx: centerChild, virtualSlot: centerSlot },
    { childIdx: wrapIndex(centerSlot + 1, count), virtualSlot: centerSlot + 1 },
  ];
}

interface StackDrumCardProps {
  childData: StackChildWidgetData;
  childIndex: number;
  promoteLayer?: boolean;
  renderChild: (childData: StackChildWidgetData, childIndex: number) => React.ReactNode;
  registerCardHandle: (
    childIndex: number,
    handle: { cardEl: HTMLDivElement; scrimEl: HTMLDivElement } | null
  ) => void;
}

const StackDrumCard: React.FC<StackDrumCardProps> = React.memo(
  ({ childData, childIndex, promoteLayer = false, renderChild, registerCardHandle }) => {
    const cardRef = useRef<HTMLDivElement | null>(null);
    const scrimRef = useRef<HTMLDivElement | null>(null);

    const isGlassChild =
      childData.type === 'system-monitor' && childData.surfaceStyle !== 'solid';

    const contentSquircleRef = useSquircle<HTMLDivElement>(null, {
      radius: getMacWidgetRadiusPx,
      target: 'first-child',
      enabled: !isGlassChild,
      syncKey: `${childData.type}-${childIndex}`,
    });

    const scrimSquircleRef = useSquircle<HTMLDivElement>(scrimRef, {
      radius: getMacWidgetRadiusPx,
    });

    const borderSquircleRef = useSquircle<HTMLDivElement>(null, {
      radius: getMacWidgetRadiusPx,
      border: { width: 1, color: 'rgba(255, 255, 255, 0.24)' },
    });

    useLayoutEffect(() => {
      const cardEl = cardRef.current;
      const scrimEl = scrimRef.current;
      if (cardEl && scrimEl) {
        registerCardHandle(childIndex, { cardEl, scrimEl });
      }
      return () => {
        registerCardHandle(childIndex, null);
      };
    }, [childIndex, registerCardHandle]);

    return (
      <div
        ref={cardRef}
        style={{
          transform: 'translate3d(0, 0, 0)',
          backfaceVisibility: 'hidden',
          WebkitBackfaceVisibility: 'hidden',
        }}
        className={`absolute inset-0 h-full w-full ${
          promoteLayer ? 'will-change-transform' : ''
        } ${MAC_WIDGET_RADIUS_CLASS}`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[0_14px_30px_rgba(15,23,42,0.20)]"
        />
        <div ref={contentSquircleRef} className="relative z-10 h-full w-full rounded-[inherit]">
          {renderChild(childData, childIndex)}
        </div>
        <div
          ref={scrimSquircleRef}
          aria-hidden="true"
          style={{ opacity: 0 }}
          className="pointer-events-none absolute inset-0 z-20 rounded-[inherit] bg-black"
        />
        <div
          ref={borderSquircleRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-30 rounded-[inherit]"
        />
      </div>
    );
  }
);

export const WidgetStack: React.FC<WidgetStackProps> = ({
  stackId,
  data,
  preview = false,
  onChangeIndex,
  onUpdateChild,
  renderChild,
}) => {
  const hydrated = useAppStore((s) => s.hydrated);
  const editMode = useAppStore((s) => s.editMode);
  const openModalCount = useAppStore((s) => s.openModalCount);
  const items = Array.isArray(data.items) ? data.items : [];
  const count = items.length;
  const activeIdx = count > 0 ? Math.max(0, Math.min(data.activeIndex ?? 0, count - 1)) : 0;
  const autoRotate = isStackAutoRotateEnabled(data);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const stackIdRef = useRef(stackId);
  stackIdRef.current = stackId;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const onUpdateChildRef = useRef(onUpdateChild);
  onUpdateChildRef.current = onUpdateChild;
  const smartEvalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardHandlesRef = useRef<
    Map<number, { cardEl: HTMLDivElement; scrimEl: HTMLDivElement }>
  >(new Map());

  const drumSpringRef = useRef<SpringState>({ value: activeIdx, velocity: 0 });
  const targetVirtualRef = useRef<number>(activeIdx);
  const committedActiveRef = useRef<number>(activeIdx);
  const prevCountRef = useRef<number>(count);

  const peekSpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const hoveredRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const indicatorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const wheelStateRef = useRef({
    lastEventTime: 0,
    lastAbs: 0,
    peakAbsSinceStep: 0,
    gestureArmed: true,
    accumPx: 0,
    lastDir: 0 as -1 | 0 | 1,
  });

  const [indicatorVisible, setIndicatorVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [renderWindow, setRenderWindow] = useState<{
    centerSlot: number;
    showNeighbors: boolean;
    neighborSide: -1 | 1;
  }>({
    centerSlot: activeIdx,
    showNeighbors: false,
    neighborSide: 1,
  });

  const applyDrumPoseToDom = useCallback(() => {
    if (count <= 0) return;
    const drumVal = drumSpringRef.current.value;
    const peekVal = peekSpringRef.current.value;
    const centerSlot = Math.round(drumVal);
    const frac = drumVal - centerSlot;
    const motionFactor = smoothstep(0.01, 0.2, Math.abs(frac));
    const showNeighbors = count > 1 && (peekVal > 0.004 || Math.abs(frac) > 0.004);

    const slots = resolveVisibleSlots(count, centerSlot, drumVal, showNeighbors);
    const activeSet = new Set<number>();

    for (const slot of slots) {
      activeSet.add(slot.childIdx);
      const handle = cardHandlesRef.current.get(slot.childIdx);
      if (!handle) continue;

      const u = slot.virtualSlot - drumVal;
      const absU = Math.abs(u);
      const clampedU = Math.max(-1.25, Math.min(1.25, u));
      const absClamped = Math.abs(clampedU);

      // 圆柱侧面投影包络：sin(πu) 在半程 |u|=0.5 外展交叠防漏底，在 |u|→1 绕回背面收进顶卡后方
      const arcSwingPct =
        absClamped <= 1 ? Math.sin(clampedU * Math.PI) * 28 : 0;
      const peekOffsetPct = clampedU * (9.5 * peekVal + 21 * motionFactor);
      const translateYPct = peekOffsetPct + arcSwingPct;

      const maxTilt =
        PEEK_IDLE_TILT_DEG * peekVal +
        (DRUM_MAX_TILT_DEG - PEEK_IDLE_TILT_DEG * peekVal) * motionFactor;
      const rotateXDeg =
        -Math.sin(Math.max(-1, Math.min(1, clampedU)) * (Math.PI * 0.5)) * maxTilt;

      const scale = 1 - Math.min(1, absClamped) * (0.085 * Math.max(peekVal, motionFactor));
      const scrimOp = Math.min(0.54, absClamped * (0.28 * peekVal + 0.22 * motionFactor + 0.14));
      const baseCardOp =
        absU <= 0.96 ? 1 : Math.max(0, 1 - (absU - 0.96) / 0.28);
      const isNeighborCard = absU > 0.5;
      const neighborFade = isNeighborCard
        ? smoothstep(0.004, 0.45, Math.max(peekVal, motionFactor))
        : 1;
      const cardOp = baseCardOp * neighborFade;
      const zOrder = Math.round(100 - absU * 45);
      const isTopInteractive = absU < 0.45 && Math.abs(frac) < 0.18;

      handle.cardEl.style.zIndex = String(zOrder);
      handle.cardEl.style.opacity = cardOp >= 0.999 ? '1' : cardOp.toFixed(3);
      handle.cardEl.style.pointerEvents = isTopInteractive ? 'auto' : 'none';
      if (
        Math.abs(translateYPct) < 0.02 &&
        Math.abs(rotateXDeg) < 0.03 &&
        Math.abs(scale - 1) < 0.0006
      ) {
        handle.cardEl.style.transform = 'translate3d(0, 0, 0)';
      } else {
        handle.cardEl.style.transform = `translate3d(0, ${translateYPct.toFixed(2)}%, 0) scale(${scale.toFixed(4)}) rotateX(${rotateXDeg.toFixed(2)}deg)`;
      }
      handle.scrimEl.style.opacity = scrimOp < 0.004 ? '0' : scrimOp.toFixed(3);
    }

    cardHandlesRef.current.forEach((handle, idx) => {
      if (!activeSet.has(idx)) {
        handle.cardEl.style.opacity = '0';
        handle.cardEl.style.pointerEvents = 'none';
      }
    });
  }, [count]);

  const startLoop = useCallback(() => {
    if (preview || count <= 1) return;
    if (prefersReducedMotion()) {
      drumSpringRef.current = { value: targetVirtualRef.current, velocity: 0 };
      peekSpringRef.current = { value: 0, velocity: 0 };
      const snapped = Math.round(targetVirtualRef.current);
      setRenderWindow((prev) =>
        prev.centerSlot === snapped && !prev.showNeighbors
          ? prev
          : { centerSlot: snapped, showNeighbors: false, neighborSide: 1 }
      );
      return;
    }

    if (rafRef.current !== null) return;
    lastTimeRef.current = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTimeRef.current) / 1000));
      lastTimeRef.current = now;

      const targetV = targetVirtualRef.current;
      const drumDisp = drumSpringRef.current.value - targetV;
      const solvedDrum = solveAnalyticSpring(
        drumDisp,
        drumSpringRef.current.velocity,
        dt,
        DRUM_RESPONSE,
        DRUM_DAMPING
      );
      let nextDrumVal = targetV + solvedDrum.value;
      let nextDrumVel = solvedDrum.velocity;
      const drumSettled =
        Math.abs(nextDrumVal - targetV) < 0.0012 && Math.abs(nextDrumVel) < 0.008;
      if (drumSettled) {
        nextDrumVal = targetV;
        nextDrumVel = 0;
      }
      drumSpringRef.current = { value: nextDrumVal, velocity: nextDrumVel };

      const targetPeek = hoveredRef.current || !drumSettled ? 1 : 0;
      const peekDisp = peekSpringRef.current.value - targetPeek;
      const solvedPeek = solveAnalyticSpring(
        peekDisp,
        peekSpringRef.current.velocity,
        dt,
        PEEK_RESPONSE,
        PEEK_DAMPING
      );
      let nextPeekVal = targetPeek + solvedPeek.value;
      let nextPeekVel = solvedPeek.velocity;
      const peekSettled =
        Math.abs(nextPeekVal - targetPeek) < 0.002 && Math.abs(nextPeekVel) < 0.01;
      if (peekSettled) {
        nextPeekVal = targetPeek;
        nextPeekVel = 0;
      }
      peekSpringRef.current = { value: nextPeekVal, velocity: nextPeekVel };

      const nextCenter = Math.round(nextDrumVal);
      const nextFrac = nextDrumVal - nextCenter;
      const nextShowNeighbors =
        count > 1 && (nextPeekVal > 0.004 || Math.abs(nextFrac) > 0.004);
      const nextSide: -1 | 1 = nextFrac < -0.01 ? -1 : 1;

      setRenderWindow((prev) =>
        prev.centerSlot === nextCenter &&
        prev.showNeighbors === nextShowNeighbors &&
        (count !== 2 || prev.neighborSide === nextSide)
          ? prev
          : {
              centerSlot: nextCenter,
              showNeighbors: nextShowNeighbors,
              neighborSide: nextSide,
            }
      );

      applyDrumPoseToDom();

      if (drumSettled && peekSettled) {
        rafRef.current = null;
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [applyDrumPoseToDom, count, preview]);

  const registerCardHandle = useCallback(
    (
      childIndex: number,
      handle: { cardEl: HTMLDivElement; scrimEl: HTMLDivElement } | null
    ) => {
      if (handle) {
        cardHandlesRef.current.set(childIndex, handle);
      } else {
        cardHandlesRef.current.delete(childIndex);
      }
    },
    []
  );

  useLayoutEffect(() => {
    applyDrumPoseToDom();
  }, [renderWindow, applyDrumPoseToDom, activeIdx]);

  // 弹窗打开期间（如全屏叠放编辑器）静默归位至最新焦点卡片，避免退出交接帧出现残余倾角或叠边闪烁
  useLayoutEffect(() => {
    if (preview || openModalCount <= 0) return;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (indicatorTimerRef.current) {
      clearTimeout(indicatorTimerRef.current);
      indicatorTimerRef.current = null;
    }
    hoveredRef.current = false;
    setHovered(false);
    setIndicatorVisible(false);
    prevCountRef.current = count;
    committedActiveRef.current = activeIdx;
    targetVirtualRef.current = activeIdx;
    drumSpringRef.current = { value: activeIdx, velocity: 0 };
    peekSpringRef.current = { value: 0, velocity: 0 };
    setRenderWindow((prev) =>
      prev.centerSlot === activeIdx && !prev.showNeighbors
        ? prev
        : { centerSlot: activeIdx, showNeighbors: false, neighborSide: 1 }
    );
    applyDrumPoseToDom();
  }, [openModalCount, activeIdx, count, preview, applyDrumPoseToDom]);

  // 同步来自外部（如全屏叠放编辑器增删卡片或撤销）的 activeIndex 与卡片总数变化
  useEffect(() => {
    if (count <= 0) {
      prevCountRef.current = 0;
      return;
    }
    if (preview || openModalCount > 0 || count <= 1 || prevCountRef.current !== count) {
      prevCountRef.current = count;
      committedActiveRef.current = activeIdx;
      targetVirtualRef.current = activeIdx;
      drumSpringRef.current = { value: activeIdx, velocity: 0 };
      if (openModalCount > 0) {
        peekSpringRef.current = { value: 0, velocity: 0 };
      }
      setRenderWindow({
        centerSlot: activeIdx,
        showNeighbors: hoveredRef.current && count > 1 && !preview && openModalCount <= 0,
        neighborSide: 1,
      });
      applyDrumPoseToDom();
      return;
    }
    const currentWrapped = wrapIndex(Math.round(targetVirtualRef.current), count);
    if (activeIdx === committedActiveRef.current && activeIdx === currentWrapped) {
      return;
    }
    committedActiveRef.current = activeIdx;
    if (activeIdx !== currentWrapped) {
      const delta = shortestWrappedDelta(currentWrapped, activeIdx, count);
      targetVirtualRef.current = Math.round(targetVirtualRef.current) + delta;
      startLoop();
    }
  }, [activeIdx, applyDrumPoseToDom, count, openModalCount, preview, startLoop]);

  useEffect(() => {
    if (editMode && hoveredRef.current) {
      hoveredRef.current = false;
      setHovered(false);
      startLoop();
    }
  }, [editMode, startLoop]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let rafId: number | null = null;
    const syncPerspective = () => {
      const h = el.offsetHeight || 160;
      el.style.perspective = `${Math.round(Math.max(520, h * 3.15))}px`;
    };
    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        syncPerspective();
      });
    };
    syncPerspective();
    const ro = new ResizeObserver(scheduleSync);
    ro.observe(el);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (indicatorTimerRef.current) {
        clearTimeout(indicatorTimerRef.current);
      }
    };
  }, []);

  const revealIndicatorTemporarily = useCallback(() => {
    if (indicatorTimerRef.current) {
      clearTimeout(indicatorTimerRef.current);
    }
    setIndicatorVisible(true);
    indicatorTimerRef.current = setTimeout(() => {
      setIndicatorVisible(false);
      indicatorTimerRef.current = null;
    }, INDICATOR_HIDE_DELAY_MS);
  }, []);

  const stepDrumBy = useCallback(
    (stepDelta: number, source: 'user' | 'smart' = 'user') => {
      if (count <= 1 || preview || stepDelta === 0) return;
      const currentWrapped = wrapIndex(Math.round(targetVirtualRef.current), count);
      const nextTarget = Math.round(targetVirtualRef.current) + stepDelta;
      targetVirtualRef.current = nextTarget;
      // 连续快速拨动时注入温和同向初速度，使滚筒顺滑加速而不突兀跳变
      const curVel = drumSpringRef.current.velocity;
      const boost = stepDelta * 2.1;
      drumSpringRef.current.velocity = Math.max(-14, Math.min(14, curVel + boost));

      const nextWrapped = wrapIndex(nextTarget, count);
      committedActiveRef.current = nextWrapped;
      const currentStackId = stackIdRef.current;
      if (currentStackId) {
        if (source === 'user' && autoRotateRef.current) {
          const latestDecision = evaluateSmartStackFromStore(
            currentStackId,
            { ...dataRef.current, activeIndex: currentWrapped },
            useAppStore.getState(),
            new Date()
          );
          const leavingScore = latestDecision.scores[currentWrapped];
          setStackManualPin(
            currentStackId,
            new Date(),
            leavingScore?.urgent ? leavingScore.urgentKey : undefined
          );
        } else if (source === 'smart') {
          recordStackAutoSwitch(currentStackId);
        }
      }
      onChangeIndex(nextWrapped, source);
      revealIndicatorTemporarily();
      startLoop();
    },
    [count, onChangeIndex, preview, revealIndicatorTemporarily, startLoop]
  );

  // 智能轮换调度：仅在可见且未处于编辑/弹窗/预览态时运行，并以业务字段摘要做防抖重评
  useEffect(() => {
    if (preview || !hydrated || !autoRotate || count <= 1 || editMode || openModalCount > 0) {
      return;
    }

    const evaluateAndRotate = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!autoRotateRef.current) return;
      const latestData = dataRef.current;
      const len = Array.isArray(latestData.items) ? latestData.items.length : 0;
      if (len <= 1) return;

      const currentWrapped = wrapIndex(Math.round(targetVirtualRef.current), len);
      const decision = evaluateSmartStackFromStore(
        stackIdRef.current,
        { ...latestData, activeIndex: currentWrapped },
        useAppStore.getState(),
        new Date()
      );
      if (decision.shouldSwitch && decision.recommendedIndex !== currentWrapped) {
        const delta = shortestWrappedDelta(currentWrapped, decision.recommendedIndex, len);
        stepDrumBy(delta, 'smart');
      }
    };

    const scheduleEval = (delayMs = 800) => {
      if (smartEvalTimerRef.current) {
        clearTimeout(smartEvalTimerRef.current);
      }
      smartEvalTimerRef.current = setTimeout(() => {
        smartEvalTimerRef.current = null;
        evaluateAndRotate();
      }, delayMs);
    };

    let lastFingerprint = buildSmartRotateStoreFingerprint(useAppStore.getState(), dataRef.current);
    evaluateAndRotate();

    const intervalId = window.setInterval(evaluateAndRotate, 60_000);
    const unsubStore = useAppStore.subscribe((state) => {
      const nextFingerprint = buildSmartRotateStoreFingerprint(state, dataRef.current);
      if (nextFingerprint === lastFingerprint) return;
      lastFingerprint = nextFingerprint;
      scheduleEval(800);
    });
    const unsubMeta = subscribeSmartRotateMeta(() => {
      scheduleEval(150);
    });
    const handleVisibility = () => {
      if (!document.hidden) {
        evaluateAndRotate();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      unsubStore();
      unsubMeta();
      document.removeEventListener('visibilitychange', handleVisibility);
      if (smartEvalTimerRef.current) {
        clearTimeout(smartEvalTimerRef.current);
        smartEvalTimerRef.current = null;
      }
    };
  }, [autoRotate, count, editMode, hydrated, openModalCount, preview, stepDrumBy]);

  const childTypesSignature = items.map((c) => c.type).join(',');

  // 为处于后台未挂载槽位的子组件（下载、屏幕使用时间、天气、RSS）执行静默数据保鲜
  useEffect(() => {
    if (preview || !hydrated || !autoRotate || count <= 1 || editMode || openModalCount > 0) {
      return;
    }

    const syncUnmountedChildSignals = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!autoRotateRef.current) return;
      const latestData = dataRef.current;
      const list = Array.isArray(latestData.items) ? latestData.items : [];
      if (list.length <= 1) return;

      const mountedIndices = new Set<number>(
        resolveVisibleSlots(
          list.length,
          Math.round(drumSpringRef.current.value),
          drumSpringRef.current.value,
          peekSpringRef.current.value > 0.004
        ).map((s) => s.childIdx)
      );

      let needDownloads = false;
      let needScreenTime = false;
      const nowMs = Date.now();
      const sid = stackIdRef.current ?? 'stack';

      list.forEach((child, idx) => {
        if (mountedIndices.has(idx)) return;
        if (child.type === 'downloads') {
          needDownloads = true;
          return;
        }
        if (child.type === 'screen-time') {
          needScreenTime = true;
          return;
        }
        if (child.type === 'weather' && onUpdateChildRef.current) {
          if (isWeatherCacheFresh(child.cached)) return;
          const locKey =
            child.locationMode === 'custom'
              ? `custom:${child.customLocationId ?? ''}`
              : 'auto';
          const taskKey = `weather:${sid}:${idx}:${locKey}`;
          if (bgRefreshInFlightKeys.has(taskKey)) return;
          const failedAt = bgRefreshFailedAtByKey.get(taskKey) ?? 0;
          if (nowMs - failedAt < BG_FETCH_RETRY_COOLDOWN_MS) return;

          bgRefreshInFlightKeys.add(taskKey);
          void (async () => {
            try {
              if (child.locationMode === 'auto') {
                const allowed = await canFetchAutoWeatherSilently(Boolean(child.cached?.coord));
                if (!allowed) {
                  bgRefreshFailedAtByKey.set(taskKey, Date.now());
                  return;
                }
              }
              const fresh = await fetchWeatherSnapshot({
                locationMode: child.locationMode,
                customLocationId: child.customLocationId,
                customLocationName: child.customLocationName,
                apiHost: child.apiHost,
                apiKey: child.apiKey,
                coord: child.cached?.coord,
              });
              bgRefreshFailedAtByKey.delete(taskKey);
              const curChild = dataRef.current.items?.[idx];
              if (
                curChild &&
                curChild.type === 'weather' &&
                curChild.locationMode === child.locationMode &&
                (curChild.customLocationId ?? '') === (child.customLocationId ?? '')
              ) {
                onUpdateChildRef.current?.(idx, { cached: fresh });
              }
            } catch {
              bgRefreshFailedAtByKey.set(taskKey, Date.now());
            } finally {
              bgRefreshInFlightKeys.delete(taskKey);
            }
          })();
          return;
        }
        if (child.type === 'rss' && onUpdateChildRef.current) {
          const feedUrl = child.feedUrl || PRESET_RSS_FEEDS[0].url;
          const fresh =
            Array.isArray(child.cachedItems) &&
            child.cachedItems.length > 0 &&
            typeof child.updatedAt === 'number' &&
            nowMs - child.updatedAt < RSS_BG_TTL_MS;
          if (fresh) return;
          const taskKey = `rss:${sid}:${idx}:${feedUrl}`;
          if (bgRefreshInFlightKeys.has(taskKey)) return;
          const failedAt = bgRefreshFailedAtByKey.get(taskKey) ?? 0;
          if (nowMs - failedAt < BG_FETCH_RETRY_COOLDOWN_MS) return;

          bgRefreshInFlightKeys.add(taskKey);
          void (async () => {
            try {
              const res = await fetchRssFeed(feedUrl, { requestPermissionIfNeeded: false });
              if (res.items.length > 0) {
                bgRefreshFailedAtByKey.delete(taskKey);
                const curChild = dataRef.current.items?.[idx];
                if (
                  curChild &&
                  curChild.type === 'rss' &&
                  (curChild.feedUrl || PRESET_RSS_FEEDS[0].url) === feedUrl
                ) {
                  onUpdateChildRef.current?.(idx, {
                    cachedItems: res.items,
                    updatedAt: Date.now(),
                  });
                }
              } else {
                bgRefreshFailedAtByKey.set(taskKey, Date.now());
              }
            } catch {
              bgRefreshFailedAtByKey.set(taskKey, Date.now());
            } finally {
              bgRefreshInFlightKeys.delete(taskKey);
            }
          })();
        }
      });

      if (needDownloads) {
        void refreshBackgroundDownloadsSignal();
      }
      if (needScreenTime) {
        void refreshBackgroundScreenTimeSignal();
      }
    };

    const hasDownloadsChild = items.some((c) => c.type === 'downloads');
    const hasBgPollTarget = items.some(
      (c) =>
        c.type === 'downloads' ||
        c.type === 'screen-time' ||
        c.type === 'weather' ||
        c.type === 'rss'
    );
    if (!hasBgPollTarget) return;

    const initialTimer = window.setTimeout(syncUnmountedChildSignals, 1200);
    const pollIntervalMs = hasDownloadsChild ? 6_000 : 60_000;
    const pollId = window.setInterval(syncUnmountedChildSignals, pollIntervalMs);

    let dlEventDebounce: ReturnType<typeof setTimeout> | null = null;
    const onChromeDownloadEvent = () => {
      if (dlEventDebounce) clearTimeout(dlEventDebounce);
      dlEventDebounce = setTimeout(() => {
        dlEventDebounce = null;
        void refreshBackgroundDownloadsSignal(true);
      }, 250);
    };

    const canListenDownloads =
      hasDownloadsChild &&
      isExtensionEnv() &&
      typeof chrome !== 'undefined' &&
      Boolean(chrome.downloads?.onCreated && chrome.downloads?.onChanged);

    if (canListenDownloads) {
      chrome.downloads.onCreated.addListener(onChromeDownloadEvent);
      chrome.downloads.onChanged.addListener(onChromeDownloadEvent);
    }

    const onVisible = () => {
      if (!document.hidden) {
        syncUnmountedChildSignals();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(pollId);
      if (dlEventDebounce) clearTimeout(dlEventDebounce);
      if (canListenDownloads) {
        chrome.downloads.onCreated.removeListener(onChromeDownloadEvent);
        chrome.downloads.onChanged.removeListener(onChromeDownloadEvent);
      }
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRotate, childTypesSignature, count, editMode, hydrated, openModalCount, preview]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (count <= 1 || preview || editMode) return;
    e.stopPropagation();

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

    // 区分触控板单次手势惯性尾波与新一轮拨动 / 机械鼠标离散连滚脉冲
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
    stepDrumBy(stepDir);
  };

  const handleDotClick = (targetIdx: number) => {
    const currentWrapped = wrapIndex(Math.round(targetVirtualRef.current), count);
    if (targetIdx === currentWrapped) return;
    const delta = shortestWrappedDelta(currentWrapped, targetIdx, count);
    stepDrumBy(delta);
  };

  if (count === 0) return null;

  if (preview || count === 1) {
    const singleChild = items[activeIdx];
    return (
      <div className={`group/stack relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS}`}>
        <StackDrumCard
          childData={singleChild}
          childIndex={activeIdx}
          renderChild={renderChild}
          registerCardHandle={registerCardHandle}
        />
        {preview && count > 1 && (
          <div
            data-stack-indicator="true"
            aria-hidden="true"
            className="pointer-events-none absolute right-[7px] top-1/2 z-[140] flex -translate-y-1/2 flex-col items-center gap-[4px] rounded-full bg-black/44 px-[4px] py-[5px] opacity-0 shadow-[0_2px_8px_rgba(0,0,0,0.22)] transition-opacity duration-250 group-hover/stack:opacity-100"
          >
            {items.map((child, idx) => {
              const active = idx === activeIdx;
              return (
                <span
                  key={`${child.type}-${idx}`}
                  className={`rounded-full ${
                    active
                      ? 'h-[12px] w-[5px] bg-white shadow-xs'
                      : 'h-[5px] w-[5px] bg-white/48'
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const visibleSlots = resolveVisibleSlots(
    count,
    renderWindow.centerSlot,
    drumSpringRef.current.value,
    renderWindow.showNeighbors
  );
  const displayedActiveIdx = wrapIndex(Math.round(targetVirtualRef.current), count);
  const showDots = (indicatorVisible || hovered) && !editMode;

  const handleStagePointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (preview || editMode || openModalCount > 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-stack-indicator="true"]')) return;
    const currentChild = items[displayedActiveIdx];
    if (currentChild) {
      recordStackInteraction(currentChild.type);
    }
  };

  return (
    <div
      ref={stageRef}
      data-widget-stack="true"
      onPointerDownCapture={handleStagePointerDownCapture}
      onWheel={handleWheel}
      onMouseEnter={() => {
        if (editMode || preview || openModalCount > 0) return;
        hoveredRef.current = true;
        setHovered(true);
        startLoop();
      }}
      onMouseLeave={() => {
        if (!hoveredRef.current) return;
        hoveredRef.current = false;
        setHovered(false);
        startLoop();
      }}
      style={{ perspective: '620px', perspectiveOrigin: '50% 50%' }}
      className={`group/stack relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS}`}
    >
      {visibleSlots.map((slot) => (
        <StackDrumCard
          key={slot.childIdx}
          childData={items[slot.childIdx]}
          childIndex={slot.childIdx}
          promoteLayer={renderWindow.showNeighbors}
          renderChild={renderChild}
          registerCardHandle={registerCardHandle}
        />
      ))}

      <div
        data-stack-indicator="true"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className={`absolute right-[7px] top-1/2 z-[140] flex -translate-y-1/2 flex-col items-center gap-[4px] rounded-full bg-black/44 px-[4px] py-[5px] shadow-[0_2px_8px_rgba(0,0,0,0.22)] transition-opacity duration-250 ${
          showDots
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 pointer-events-none'
        }`}
      >
        {items.map((child, idx) => {
          const active = idx === displayedActiveIdx;
          return (
            <button
              key={`${child.type}-${idx}`}
              type="button"
              onClick={() => handleDotClick(idx)}
              aria-label={`${idx + 1}/${count}`}
              className={`rounded-full transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                active
                  ? 'h-[12px] w-[5px] bg-white shadow-xs'
                  : 'h-[5px] w-[5px] bg-white/48 hover:bg-white/80'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
};
