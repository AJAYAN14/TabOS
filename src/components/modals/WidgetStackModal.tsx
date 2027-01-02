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
import { useGridMetrics } from '../../hooks/useGridMetrics';
import { useSystemDark } from '../../hooks/useSystemDark';
import { getMacWidgetRadiusPx, useSquircle } from '../../hooks/useSquircle';
import { isStackAutoRotateEnabled } from '../../engine/smartRotate';
import {
  buildSmartRotateStoreFingerprint,
  evaluateSmartStackFromStore,
  formatShortTimeHHMM,
  formatSmartRotateReasonText,
} from '../../hooks/useSmartRotate';
import {
  clearStackManualPin,
  setStackManualPin,
  subscribeSmartRotateMeta,
} from '../../platform/smartRotateStorage';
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
import { MAC_SYSTEM_FONT, MAC_WIDGET_RADIUS_CLASS } from '../widgets/widgetTheme';
import {
  WIDGET_VARIANTS,
  resolveWidgetVariantForLang,
  type WidgetKey,
} from './add-widget/constants';
import { renderWidgetLivePreview } from './add-widget/WidgetCatalogPane';

interface StackScreenCandidate {
  id: string;
  label: string;
  isStack?: boolean;
  items?: StackChildWidgetData[];
}

interface WidgetStackModalProps {
  open: boolean;
  stackId?: string;
  data: WidgetStackData | null;
  widthCells: number;
  heightCells: number;
  originItemId?: string | null;
  screenCandidates?: StackScreenCandidate[];
  renderCard?: (childData: StackChildWidgetData, childIndex: number) => React.ReactNode;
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

function sanitizeTemplateChild(child: StackChildWidgetData): StackChildWidgetData {
  if (child.type === 'notepad' && 'previewData' in child) {
    const clean = { ...child };
    delete clean.previewData;
    return clean;
  }
  return child;
}

const SPLIT_VIEWPORT_BREAKPOINT = 1024;

function computeEditorGeometry(
  widthCells: number,
  heightCells: number,
  cellSize: number,
  gap: number,
  viewportW: number,
  viewportH: number
) {
  const cardW = widthCells * cellSize + (widthCells - 1) * gap;
  const cardH = heightCells * cellSize + (heightCells - 1) * gap;
  const padX = Math.max(44, Math.round(cardW * 0.22));
  const padY =
    heightCells <= 2
      ? Math.max(66, Math.round(cardH * 0.52))
      : Math.max(54, Math.round(cardH * 0.26));
  const containerW = cardW + padX * 2;
  const containerH = cardH + padY * 2;
  const slotStride = cardH + Math.max(30, Math.round(cardH * 0.22));
  const availH = Math.max(240, viewportH - 208);
  const isSplit = viewportW >= SPLIT_VIEWPORT_BREAKPOINT;
  const halfW = isSplit
    ? Math.max(320, Math.round((viewportW - 64 - 28) * 0.5))
    : Math.max(280, viewportW - 116);
  const availW = isSplit ? Math.max(280, halfW - 120) : Math.max(280, viewportW - 116);
  const focusedScale = Math.max(
    0.58,
    Math.min(1.12, availH / containerH, availW / containerW)
  );
  return { cardW, cardH, containerW, containerH, slotStride, focusedScale, isSplit, leftPaneW: halfW };
}

interface StackModalCardProps {
  entry: TrackedStackEntry;
  idx: number;
  totalCount: number;
  cardW: number;
  cardH: number;
  isDragged: boolean;
  shouldJiggle: boolean;
  systemDark: boolean;
  label: string;
  removeLabel: string;
  registerSlotNodes: (
    uid: string,
    nodes: {
      slotEl: HTMLDivElement;
      labelEl: HTMLSpanElement | null;
      controlsEl: HTMLDivElement | null;
      elevatedShadowEl: HTMLDivElement | null;
    } | null
  ) => void;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onClick: () => void;
  onRemove: () => void;
  renderContent: () => React.ReactNode;
}

const StackModalCard: React.FC<StackModalCardProps> = React.memo(
  ({
    entry,
    idx,
    totalCount,
    cardW,
    cardH,
    isDragged,
    shouldJiggle,
    systemDark,
    label,
    removeLabel,
    registerSlotNodes,
    onPointerDown,
    onClick,
    onRemove,
    renderContent,
  }) => {
    const slotRef = useRef<HTMLDivElement | null>(null);
    const labelRef = useRef<HTMLSpanElement | null>(null);
    const controlsRef = useRef<HTMLDivElement | null>(null);
    const elevatedShadowRef = useRef<HTMLDivElement | null>(null);

    const contentSquircleRef = useSquircle<HTMLDivElement>(null, {
      radius: getMacWidgetRadiusPx,
      target: 'first-child',
      syncKey: `${entry.uid}-${cardW}x${cardH}`,
    });

    const borderOverlay = isDragged
      ? { width: 2, color: systemDark ? '#0a84ff' : '#007aff' }
      : { width: 1, color: 'rgba(255, 255, 255, 0.24)' };

    const borderSquircleRef = useSquircle<HTMLDivElement>(null, {
      radius: getMacWidgetRadiusPx,
      border: borderOverlay,
      syncKey: `${cardW}x${cardH}`,
    });

    useLayoutEffect(() => {
      const slotEl = slotRef.current;
      if (slotEl) {
        registerSlotNodes(entry.uid, {
          slotEl,
          labelEl: labelRef.current,
          controlsEl: controlsRef.current,
          elevatedShadowEl: elevatedShadowRef.current,
        });
      }
      return () => {
        registerSlotNodes(entry.uid, null);
      };
    }, [entry.uid, registerSlotNodes]);

    return (
      <div
        ref={slotRef}
        onPointerDown={onPointerDown}
        onClick={onClick}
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
          totalCount > 1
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
          className={`relative ${MAC_WIDGET_RADIUS_CLASS} ${shouldJiggle ? 'edit-jiggle-widget' : ''}`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[0_14px_30px_rgba(15,23,42,0.20)]"
          />
          <div
            ref={elevatedShadowRef}
            aria-hidden="true"
            style={{ opacity: 0 }}
            className={`pointer-events-none absolute inset-0 rounded-[inherit] transition-shadow duration-150 ${
              isDragged
                ? 'shadow-[0_24px_48px_rgba(0,0,0,0.46)]'
                : 'shadow-[0_18px_36px_rgba(0,0,0,0.26)]'
            }`}
          />

          <div
            ref={contentSquircleRef}
            className="pointer-events-none relative z-10 h-full w-full rounded-[inherit]"
          >
            <WidgetErrorBoundary resetKey={entry.uid}>
              {renderContent()}
            </WidgetErrorBoundary>
          </div>

          <div
            ref={borderSquircleRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 rounded-[inherit]"
          />

          {totalCount > 1 && (
            <div
              ref={controlsRef}
              data-stack-card-controls="true"
              className="pointer-events-none absolute inset-0 z-30"
            >
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove();
                }}
                aria-label={removeLabel}
                title={removeLabel}
                className={`pointer-events-auto absolute -left-2.5 -top-2.5 flex h-[24px] w-[24px] items-center justify-center rounded-full shadow-[0_3px_10px_rgba(0,0,0,0.28),inset_0_0.5px_0_rgba(255,255,255,0.5)] transition active:scale-90 cursor-pointer ${
                  systemDark
                    ? 'bg-[#3a3a3c] text-white/92 ring-1 ring-white/18 hover:bg-[#ff453a] hover:text-white'
                    : 'bg-[#e5e5ea] text-[#1c1c1e] ring-1 ring-black/10 hover:bg-[#ff3b30] hover:text-white'
                }`}
              >
                <Minus className="h-3.5 w-3.5 stroke-[2.8]" />
              </button>
            </div>
          )}
        </div>

        <span
          ref={labelRef}
          data-stack-card-label="true"
          className="pointer-events-none absolute top-full mt-2 whitespace-nowrap text-[12px] font-semibold tracking-[-0.01em] text-white/95 drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]"
        >
          {label}
        </span>
      </div>
    );
  }
);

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
  stackId,
  data,
  widthCells,
  heightCells,
  originItemId = null,
  screenCandidates = [],
  renderCard,
  onUpdate,
  onMergeFromScreen,
  onReleaseChild,
  onUnstack,
  onClose,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const { cellSize, gap } = useGridMetrics();
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const lang = useAppStore((s) => s.settings.lang);

  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1440, h: 900 }
  );

  const items = data?.items ?? [];
  const autoRotate = isStackAutoRotateEnabled(data);
  const stackIdRef = useRef(stackId);
  stackIdRef.current = stackId;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const [smartEvalTick, setSmartEvalTick] = useState(0);
  const { cardW, cardH, containerW, containerH, slotStride, focusedScale, isSplit, leftPaneW } = useMemo(
    () =>
      computeEditorGeometry(
        widthCells,
        heightCells,
        cellSize,
        gap,
        viewportSize.w,
        viewportSize.h
      ),
    [widthCells, heightCells, cellSize, gap, viewportSize.w, viewportSize.h]
  );
  const focusedScaleRef = useRef(focusedScale);
  focusedScaleRef.current = focusedScale;

  const [focusedIdx, setFocusedIdx] = useState(0);
  const [isClosing, setIsClosing] = useState(false);
  const [isMorphSettled, setIsMorphSettled] = useState(false);
  const [draggingUid, setDraggingUid] = useState<string | null>(null);
  const [removingUid, setRemovingUid] = useState<string | null>(null);

  const validCandidates = useMemo(
    () =>
      screenCandidates.filter(
        (cand) => (cand.items?.length ?? 0) > 0 || !cand.isStack
      ),
    [screenCandidates]
  );
  const hasScreenCandidates = validCandidates.length > 0 && Boolean(onMergeFromScreen);
  const [addTab, setAddTab] = useState<'screen' | 'new'>(() =>
    hasScreenCandidates ? 'screen' : 'new'
  );
  const [mobilePane, setMobilePane] = useState<'stack' | 'add'>('stack');
  const effectiveAddTab: 'screen' | 'new' = hasScreenCandidates ? addTab : 'new';
  const [previewIdxByCandidate, setPreviewIdxByCandidate] = useState<Record<string, number>>({});
  const [hoveredDeckId, setHoveredDeckId] = useState<string | null>(null);
  const [tplDrag, setTplDrag] = useState<{
    childData: StackChildWidgetData;
    label: string;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    previewW: number;
    previewH: number;
    radiusPx: number;
    overDropZone: boolean;
  } | null>(null);
  const tplDragCleanupRef = useRef<(() => void) | null>(null);
  const [stackDragOut, setStackDragOut] = useState<{
    uid: string;
    childData: StackChildWidgetData;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    previewW: number;
    previewH: number;
    radiusPx: number;
    overLeftPane: boolean;
  } | null>(null);

  const [entries, setEntries] = useState<TrackedStackEntry[]>(() =>
    items.map((child) => ({ uid: nextEntryUid(), child }))
  );
  const entriesRef = useRef<TrackedStackEntry[]>(entries);
  entriesRef.current = entries;

  const modalRootRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const topBarRef = useRef<HTMLDivElement | null>(null);
  const bottomBarRef = useRef<HTMLDivElement | null>(null);
  const stageAnchorRef = useRef<HTMLDivElement | null>(null);
  const chamberShellRef = useRef<HTMLDivElement | null>(null);
  const dotsBarRef = useRef<HTMLDivElement | null>(null);
  const sideRailRef = useRef<HTMLDivElement | null>(null);
  const rightPaneRef = useRef<HTMLDivElement | null>(null);
  const rightPaneShellRef = useRef<HTMLDivElement | null>(null);
  const leftPaneRef = useRef<HTMLElement | null>(null);

  const cardSlotNodesRef = useRef<
    Map<
      string,
      {
        slotEl: HTMLDivElement;
        labelEl: HTMLSpanElement | null;
        controlsEl: HTMLDivElement | null;
        elevatedShadowEl: HTMLDivElement | null;
      }
    >
  >(new Map());

  const registerSlotNodes = useCallback(
    (
      uid: string,
      nodes: {
        slotEl: HTMLDivElement;
        labelEl: HTMLSpanElement | null;
        controlsEl: HTMLDivElement | null;
        elevatedShadowEl: HTMLDivElement | null;
      } | null
    ) => {
      if (nodes) {
        cardSlotNodesRef.current.set(uid, nodes);
      } else {
        cardSlotNodesRef.current.delete(uid);
      }
    },
    []
  );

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

  const pinManualSwitchFrom = useCallback((leavingIdx?: number) => {
    if (!stackIdRef.current || !autoRotateRef.current || !dataRef.current) return;
    if (typeof leavingIdx === 'number') {
      const curDecision = evaluateSmartStackFromStore(
        stackIdRef.current,
        { ...dataRef.current, activeIndex: leavingIdx },
        useAppStore.getState(),
        new Date()
      );
      const leavingScore = curDecision.scores[leavingIdx];
      setStackManualPin(
        stackIdRef.current,
        new Date(),
        leavingScore?.urgent ? leavingScore.urgentKey : undefined
      );
      return;
    }
    setStackManualPin(stackIdRef.current);
  }, []);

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
      // 入场阶段保持毛玻璃底板首帧不透明就绪；退场阶段跟随平滑淡出
      backdropRef.current.style.opacity =
        morphModeRef.current === 'exit'
          ? smoothstep(0.0, 0.85, clampedP).toFixed(4)
          : '1';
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
    if (sideRailRef.current) {
      sideRailRef.current.style.opacity = chromeAlpha.toFixed(4);
      sideRailRef.current.style.visibility = chromeAlpha <= 0.01 ? 'hidden' : '';
    }

    const anchorEl = stageAnchorRef.current;
    const targetScale = focusedScaleRef.current;
    if (anchorEl) {
      const origin = capturedOriginRef.current;
      const center = stageCenterRef.current;
      if (dissolvedExitRef.current && morphModeRef.current === 'exit') {
        const sc = (0.91 + 0.09 * clampedP) * targetScale;
        anchorEl.style.transform = `scale(${sc.toFixed(4)})`;
        anchorEl.style.opacity = clampedP.toFixed(4);
      } else if (origin && center && cardW > 0 && cardH > 0) {
        const dx = origin.left + origin.width * 0.5 - center.x;
        const dy = origin.top + origin.height * 0.5 - center.y;
        const sx0 = Math.max(0.12, origin.width / cardW);
        const sy0 = Math.max(0.12, origin.height / cardH);
        const tx = dx * (1 - morphP);
        const ty = dy * (1 - morphP);
        const sx = Math.max(0.08, sx0 + (targetScale - sx0) * morphP);
        const sy = Math.max(0.08, sy0 + (targetScale - sy0) * morphP);
        anchorEl.style.opacity = '';
        if (
          morphModeRef.current === 'settled' &&
          Math.abs(1 - morphP) < 0.0008
        ) {
          anchorEl.style.transform =
            Math.abs(targetScale - 1) < 0.001
              ? 'none'
              : `scale(${targetScale.toFixed(4)})`;
        } else {
          anchorEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
        }
      } else {
        const sc = (0.9 + 0.1 * morphP) * targetScale;
        anchorEl.style.transform = `scale(${sc.toFixed(4)})`;
        anchorEl.style.opacity = clampedP.toFixed(4);
      }
    }

    const chamberAlpha =
      morphModeRef.current === 'exit'
        ? smoothstep(0.32, 0.92, clampedP)
        : 1;
    const isExitingWithMotion = morphModeRef.current === 'exit' && !prefersReducedMotion();

    if (chamberShellRef.current) {
      const chamberScaleX = (cardW / containerW) + (1 - cardW / containerW) * smoothstep(0.05, 0.95, clampedP);
      const chamberScaleY = (cardH / containerH) + (1 - cardH / containerH) * smoothstep(0.05, 0.95, clampedP);
      chamberShellRef.current.style.opacity = chamberAlpha.toFixed(4);
      chamberShellRef.current.style.transform =
        morphModeRef.current !== 'exit' && Math.abs(1 - clampedP) < 0.001
          ? 'none'
          : `scale(${chamberScaleX.toFixed(4)}, ${chamberScaleY.toFixed(4)})`;
    }

    if (rightPaneShellRef.current) {
      rightPaneShellRef.current.style.opacity = chamberAlpha.toFixed(4);
      rightPaneShellRef.current.style.visibility = chamberAlpha <= 0.005 ? 'hidden' : '';
      rightPaneShellRef.current.style.transform = isExitingWithMotion
        ? `translate3d(${(12 * (1 - chamberAlpha)).toFixed(2)}px, 0, 0) scale(${(0.985 + 0.015 * chamberAlpha).toFixed(4)})`
        : 'none';
    }

    if (leftPaneRef.current) {
      leftPaneRef.current.style.opacity = chamberAlpha.toFixed(4);
      leftPaneRef.current.style.visibility = chamberAlpha <= 0.005 ? 'hidden' : '';
      leftPaneRef.current.style.transform = isExitingWithMotion
        ? `translate3d(${(-12 * (1 - chamberAlpha)).toFixed(2)}px, 0, 0) scale(${(0.985 + 0.015 * chamberAlpha).toFixed(4)})`
        : 'none';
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
      let focusVisibility = 1;

      if (isDragged && drag) {
        const pointerDelta = (drag.currentY - drag.startY) / Math.max(0.1, targetScale);
        const scrollCompPx = (scrollVal - drag.startScroll) * slotStride;
        const rawSlotOffset = drag.sourceIdx - scrollVal;
        yPx = rawSlotOffset * slotStride + pointerDelta + scrollCompPx;
        rotateXDeg = 0;
        depthScale = 1.05 * entryScale;
        cardAlpha = 1;
        zOrder = 220;
        focusVisibility = 0;
      } else {
        const visualSlot = i + shiftPx / slotStride;
        const rawRel = visualSlot - scrollVal;
        const rel = rawRel * spread;
        const absRel = Math.abs(rel);
        const absRawRel = Math.abs(rawRel);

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
        zOrder = Math.round(120 - absRawRel * 30);
        focusVisibility = 1 - smoothstep(0.18, 0.52, absRawRel);
      }

      nodes.slotEl.style.zIndex = String(zOrder);
      nodes.slotEl.style.opacity = cardAlpha >= 0.999 ? '1' : cardAlpha.toFixed(3);
      nodes.slotEl.style.pointerEvents = cardAlpha < 0.08 ? 'none' : 'auto';
      if (
        Math.abs(yPx) < 0.02 &&
        Math.abs(rotateXDeg) < 0.03 &&
        Math.abs(depthScale - 1) < 0.0006
      ) {
        nodes.slotEl.style.transform = 'none';
      } else {
        nodes.slotEl.style.transform = `translate3d(0, ${yPx.toFixed(2)}px, 0) scale(${depthScale.toFixed(4)}) rotateX(${rotateXDeg.toFixed(2)}deg)`;
      }

      const chromeFocusAlpha = chromeAlpha * focusVisibility;
      if (nodes.elevatedShadowEl) {
        nodes.elevatedShadowEl.style.opacity = chromeAlpha.toFixed(3);
      }
      if (nodes.labelEl) {
        nodes.labelEl.style.opacity = chromeFocusAlpha.toFixed(3);
        nodes.labelEl.style.visibility = chromeFocusAlpha <= 0.01 ? 'hidden' : '';
      }
      if (nodes.controlsEl) {
        nodes.controlsEl.style.opacity = chromeFocusAlpha.toFixed(3);
        nodes.controlsEl.style.visibility = chromeFocusAlpha <= 0.01 ? 'hidden' : '';
      }
    }
  }, [cardH, cardW, containerH, containerW, focusedScale, removingUid, slotStride]);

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
            setIsMorphSettled(true);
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

      isClosingRef.current = true;
      setIsMorphSettled(false);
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
        const rootEl = modalRootRef.current ?? backdropRef.current;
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
    setIsMorphSettled(false);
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
      setIsMorphSettled(true);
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
      setMobilePane('stack');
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
        if (!isSplit && mobilePane === 'add') {
          setMobilePane('stack');
        } else {
          requestClose({ commitActive: true });
        }
      } else if (e.key === 'ArrowDown' && (isSplit || mobilePane === 'stack')) {
        e.preventDefault();
        const prevIdx = focusedIdxRef.current;
        const maxIdx = Math.max(0, entriesRef.current.length - 1);
        const next = Math.min(maxIdx, Math.round(scrollTargetRef.current) + 1);
        scrollTargetRef.current = next;
        focusedIdxRef.current = next;
        setFocusedIdx(next);
        if (next !== prevIdx) {
          pinManualSwitchFrom(prevIdx);
          onUpdateRef.current({ activeIndex: next });
        }
        startPhysicsLoop();
      } else if (e.key === 'ArrowUp' && (isSplit || mobilePane === 'stack')) {
        e.preventDefault();
        const prevIdx = focusedIdxRef.current;
        const next = Math.max(0, Math.round(scrollTargetRef.current) - 1);
        scrollTargetRef.current = next;
        focusedIdxRef.current = next;
        setFocusedIdx(next);
        if (next !== prevIdx) {
          pinManualSwitchFrom(prevIdx);
          onUpdateRef.current({ activeIndex: next });
        }
        startPhysicsLoop();
      }
    };
    const handleResize = () => {
      setViewportSize({ w: window.innerWidth, h: window.innerHeight });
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
  }, [open, isSplit, mobilePane, pinManualSwitchFrom, requestClose, startPhysicsLoop]);

  useEffect(() => {
    return () => {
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
      tplDragCleanupRef.current?.();
      tplDragCleanupRef.current = null;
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
        calculator: t.calculatorWidget,
        rss: t.rssWidget,
        translate: t.translateWidget,
        mail: t.mailWidget,
        ai: t.aiWidget,
        'ai-quota': t.aiQuotaWidget,
        history: t.historyWidget,
        'bookmarks-folder': t.bookmarksFolderWidget,
        'screen-time': t.screenTimeWidget,
        'system-monitor': t.systemMonitorWidget,
        downloads: t.downloadsWidget,
        finance: t.financeWidget,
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
          return match ? { key, variant: resolveWidgetVariantForLang(match, lang) } : null;
        })
        .filter((v): v is NonNullable<typeof v> => v !== null),
    [widthCells, heightCells, lang]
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

      const prevIdx = focusedIdxRef.current;
      scrollTargetRef.current = nextTarget;
      scrollSpringRef.current.velocity = Math.max(
        -12,
        Math.min(12, scrollSpringRef.current.velocity + stepDir * 1.8)
      );
      focusedIdxRef.current = nextTarget;
      setFocusedIdx(nextTarget);
      pinManualSwitchFrom(prevIdx);
      onUpdateRef.current({ activeIndex: nextTarget });
      startPhysicsLoop();
    },
    [pinManualSwitchFrom, startPhysicsLoop]
  );

  const focusCardAt = useCallback(
    (idx: number) => {
      const count = entriesRef.current.length;
      if (count === 0) return;
      const safe = Math.max(0, Math.min(idx, count - 1));
      const prevIdx = focusedIdxRef.current;
      scrollTargetRef.current = safe;
      focusedIdxRef.current = safe;
      setFocusedIdx(safe);
      if (safe !== prevIdx) {
        pinManualSwitchFrom(prevIdx);
      }
      onUpdate({ activeIndex: safe });
      startPhysicsLoop();
    },
    [onUpdate, pinManualSwitchFrom, startPhysicsLoop]
  );

  useEffect(() => {
    if (!open || !autoRotate || items.length <= 1) return;
    let lastFp = dataRef.current
      ? buildSmartRotateStoreFingerprint(useAppStore.getState(), dataRef.current)
      : '';
    const unsubStore = useAppStore.subscribe((state) => {
      if (!dataRef.current) return;
      const nextFp = buildSmartRotateStoreFingerprint(state, dataRef.current);
      if (nextFp === lastFp) return;
      lastFp = nextFp;
      setSmartEvalTick((n) => n + 1);
    });
    const unsubMeta = subscribeSmartRotateMeta(() => {
      setSmartEvalTick((n) => n + 1);
    });
    const intervalId = window.setInterval(() => {
      setSmartEvalTick((n) => n + 1);
    }, 60_000);
    return () => {
      unsubStore();
      unsubMeta();
      window.clearInterval(intervalId);
    };
  }, [open, autoRotate, items.length]);

  const smartDecision = useMemo(() => {
    if (!open || !data || !autoRotate || items.length <= 1) return null;
    void smartEvalTick;
    return evaluateSmartStackFromStore(stackId, data, useAppStore.getState(), new Date());
  }, [open, data, autoRotate, items.length, stackId, smartEvalTick]);

  const handleToggleSmartRotate = useCallback(() => {
    const curData = dataRef.current;
    if (!curData) return;
    if (autoRotateRef.current) {
      onUpdate({ autoRotate: false });
      return;
    }
    if (stackIdRef.current) {
      clearStackManualPin(stackIdRef.current);
    }
    const nextDecision = evaluateSmartStackFromStore(
      stackIdRef.current,
      { ...curData, autoRotate: true },
      useAppStore.getState(),
      new Date()
    );
    const nextIdx = nextDecision.recommendedIndex;
    scrollTargetRef.current = nextIdx;
    focusedIdxRef.current = nextIdx;
    setFocusedIdx(nextIdx);
    setSmartEvalTick((n) => n + 1);
    onUpdate({ autoRotate: true, activeIndex: nextIdx });
    startPhysicsLoop();
  }, [onUpdate, startPhysicsLoop]);

  const handleResumeSmartRotate = useCallback(() => {
    const curData = dataRef.current;
    if (!curData) return;
    if (stackIdRef.current) {
      clearStackManualPin(stackIdRef.current);
    }
    const nextDecision = evaluateSmartStackFromStore(
      stackIdRef.current,
      { ...curData, autoRotate: true },
      useAppStore.getState(),
      new Date()
    );
    const nextIdx = nextDecision.recommendedIndex;
    scrollTargetRef.current = nextIdx;
    focusedIdxRef.current = nextIdx;
    setFocusedIdx(nextIdx);
    setSmartEvalTick((n) => n + 1);
    onUpdate({ activeIndex: nextIdx });
    startPhysicsLoop();
  }, [onUpdate, startPhysicsLoop]);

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
      pinManualSwitchFrom();
      onUpdate({
        items: nextEntries.map((e) => e.child),
        activeIndex: toIdx,
      });
      startPhysicsLoop();
    },
    [onUpdate, pinManualSwitchFrom, slotStride, startPhysicsLoop]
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
      if (!isSplit) {
        setMobilePane('stack');
      }

      scrollTargetRef.current = nextIdx;
      focusedIdxRef.current = nextIdx;
      setFocusedIdx(nextIdx);
      if (stackIdRef.current && autoRotateRef.current) {
        setStackManualPin(stackIdRef.current);
      }
      onUpdate({
        items: nextEntries.map((e) => e.child),
        activeIndex: nextIdx,
      });
      startPhysicsLoop();
    },
    [isSplit, onUpdate, startPhysicsLoop]
  );

  const handleTemplatePointerDown = useCallback(
    (
      e: React.PointerEvent<HTMLDivElement>,
      childData: StackChildWidgetData,
      label: string,
      previewW: number,
      previewH: number,
      radiusPx: number
    ) => {
      if (e.button !== 0 || entriesRef.current.length >= 8) return;
      if ((e.target as HTMLElement | null)?.closest('[data-tpl-plus="true"]')) return;

      const cardEl = e.currentTarget;
      const rect = cardEl.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const offsetX = e.clientX - rect.left;
      const offsetY = e.clientY - rect.top;
      let dragging = false;
      let overZone = false;
      const pointerId = e.pointerId;

      tplDragCleanupRef.current?.();

      const checkOverDropZone = (clientX: number) => {
        if (isSplit && rightPaneRef.current) {
          const rightRect = rightPaneRef.current.getBoundingClientRect();
          return clientX >= rightRect.left + 12;
        }
        return clientX - startX > 84;
      };

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        if (!dragging) {
          const dist = Math.hypot(dx, dy);
          if (dist < 6) return;
          // 明显垂直滚动时不拦截左栏网格滚屏
          if (Math.abs(dy) > Math.abs(dx) * 1.35 && dx <= 0) {
            cleanup();
            return;
          }
          dragging = true;
        }

        overZone = checkOverDropZone(ev.clientX);
        setTplDrag({
          childData,
          label,
          x: ev.clientX,
          y: ev.clientY,
          offsetX,
          offsetY,
          previewW,
          previewH,
          radiusPx,
          overDropZone: overZone,
        });
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        if (tplDragCleanupRef.current === cleanup) {
          tplDragCleanupRef.current = null;
        }
        setTplDrag(null);
      };

      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const wasDragging = dragging;
        const shouldDrop = wasDragging && checkOverDropZone(ev.clientX);
        cleanup();
        if (!wasDragging) {
          addTemplate(childData);
        } else if (shouldDrop) {
          addTemplate(childData);
        }
      };

      const onCancel = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        cleanup();
      };

      tplDragCleanupRef.current = cleanup;
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    },
    [addTemplate, isSplit]
  );

  const handleCardPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, entry: TrackedStackEntry, idx: number) => {
      if (e.button !== 0 || entriesRef.current.length <= 1 || isClosingRef.current || removingUid) {
        return;
      }
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('button')) return;

      const cardRect = e.currentTarget.getBoundingClientRect();
      const startX = e.clientX;
      const offsetX = e.clientX - cardRect.left;
      const offsetY = e.clientY - cardRect.top;
      const previewScale = Math.min(180 / Math.max(1, cardW), 180 / Math.max(1, cardH));
      const previewW = Math.round(cardW * previewScale);
      const previewH = Math.round(cardH * previewScale);
      const radiusPx = Math.max(8, Math.round(getMacWidgetRadiusPx(cardW, cardH) * previewScale));
      let dragOutMode = false;
      let overLeft = false;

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
        const dx = ev.clientX - startX;

        if (!dragOutMode) {
          if (!isSplit || dx > -8) return;
          dragOutMode = true;
          cur.active = true;
          setDraggingUid(cur.uid);
        }

        const leftEl = leftPaneRef.current;
        overLeft = leftEl ? ev.clientX <= leftEl.getBoundingClientRect().right - 12 : false;
        setStackDragOut({
          uid: entry.uid,
          childData: entry.child,
          x: ev.clientX,
          y: ev.clientY,
          offsetX: Math.min(previewW * 0.5, Math.max(16, offsetX * previewScale)),
          offsetY: Math.min(previewH * 0.5, Math.max(16, offsetY * previewScale)),
          previewW,
          previewH,
          radiusPx,
          overLeftPane: overLeft,
        });
      };

      const onEnd = (ev: PointerEvent) => {
        const cur = dragSessionRef.current;
        if (!cur || ev.pointerId !== cur.pointerId) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);

        dragSessionRef.current = null;
        setDraggingUid(null);
        setStackDragOut(null);

        if (!dragOutMode) return;

        suppressCardClickRef.current = true;
        window.setTimeout(() => {
          suppressCardClickRef.current = false;
        }, 80);

        if (overLeft && entriesRef.current.length > 1) {
          removeItem(cur.sourceIdx);
        }
      };

      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    },
    [cardH, cardW, isSplit, removeItem, removingUid]
  );

  if (!open || !data) return null;

  return createPortal(
    <div
      ref={modalRootRef}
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
        if (e.target === e.currentTarget && !isSplit && mobilePane === 'add') {
          setMobilePane('stack');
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
          if (!isSplit && mobilePane === 'add') {
            setMobilePane('stack');
          } else {
            requestClose({ commitActive: true });
          }
        }}
        style={{
          backgroundColor: systemDark
            ? 'rgba(16, 20, 28, 0.36)'
            : 'rgba(255, 255, 255, 0.10)',
          backdropFilter: 'blur(26px) saturate(185%)',
          WebkitBackdropFilter: 'blur(26px) saturate(185%)',
        }}
        className="mac-modal-glass fixed inset-0 z-0"
        data-theme={systemDark ? 'dark' : 'light'}
      />

      <div ref={topBarRef} className="relative z-20 flex items-center justify-center will-change-transform">
        <div
          className={`flex items-center gap-2 rounded-full border p-1 backdrop-blur-2xl ${
            systemDark
              ? 'border-white/[0.16] bg-[#1c1c1e]/86 shadow-[0_12px_28px_rgba(0,0,0,0.42)]'
              : 'border-white/40 bg-black/28 shadow-[0_10px_24px_rgba(15,23,42,0.22)]'
          }`}
        >
          {!isSplit ? (
            <button
              type="button"
              onClick={() => setMobilePane((p) => (p === 'add' ? 'stack' : 'add'))}
              aria-label={mobilePane === 'add' ? t.stackEditTitle : t.stackAddCard}
              className={`inline-flex items-center gap-1 rounded-full px-3.5 h-[28px] text-[12.5px] font-medium text-white transition active:scale-[0.96] cursor-pointer ${
                mobilePane === 'add' ? 'bg-white/22' : 'hover:bg-white/14'
              }`}
            >
              {mobilePane === 'add' ? (
                <span>返回叠放</span>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5 stroke-[2.3]" />
                  <span>{t.stackAddCard}</span>
                </>
              )}
            </button>
          ) : (
            <span className="px-3 text-[12px] font-medium text-white/80 tabular-nums">
              {widthCells}×{heightCells} · {entries.length}/8
            </span>
          )}

          <button
            type="button"
            onClick={() => requestClose({ commitActive: true })}
            aria-label={t.done}
            title={t.done}
            className={`rounded-full px-4 h-[28px] text-[12.5px] font-medium text-white transition active:scale-[0.96] cursor-pointer ${
              systemDark ? 'bg-[#0a84ff] hover:bg-[#409cff]' : 'bg-[#007aff] hover:bg-[#007aff]'
            }`}
          >
            {t.done}
          </button>
        </div>
      </div>

      <div
        className={`relative z-10 w-full min-h-0 flex-1 px-2 py-2 ${
          isSplit
            ? 'grid grid-cols-2 items-stretch gap-6'
            : 'flex items-stretch justify-center'
        }`}
      >
        {(isSplit || mobilePane === 'add') && (() => {
          const aspect = cardH > 0 ? cardW / cardH : 1;
          const remainCount = Math.max(0, 8 - entries.length);
          const baseWidgetRadius = getMacWidgetRadiusPx(cardW, cardH);
          const useThreeCols = isSplit && aspect <= 1.25 && leftPaneW >= 500;
          const effectivePaneW = isSplit ? leftPaneW : Math.min(leftPaneW, 520);
          const paneInnerW = Math.max(220, effectivePaneW - 76);
          const deckW =
            aspect >= 1
              ? Math.max(118, Math.min(220, Math.round(paneInnerW * 0.34)))
              : Math.max(84, Math.min(132, Math.round(132 * aspect)));
          const deckH =
            aspect >= 1
              ? Math.max(64, Math.round(deckW / aspect))
              : Math.max(104, Math.round(deckW / aspect));
          const tplCols = useThreeCols ? 3 : 2;
          const tplGapX = 16;
          const tplCellW = Math.floor((paneInnerW - tplGapX * (tplCols - 1) - 16) / tplCols);
          const tplW =
            aspect >= 1
              ? Math.max(160, Math.min(300, tplCellW))
              : Math.max(96, Math.min(180, Math.round(Math.min(tplCellW, 200 * aspect))));
          const tplH =
            aspect >= 1
              ? Math.max(80, Math.round(tplW / aspect))
              : Math.max(112, Math.round(tplW / aspect));

          const getPreviewRadiusPx = (targetW: number, targetH: number) => {
            const safeScale = Math.min(targetW / Math.max(1, cardW), targetH / Math.max(1, cardH));
            return Math.max(6, Math.round(baseWidgetRadius * safeScale));
          };

          const renderScaledPreview = (
            childData: StackChildWidgetData,
            targetW: number,
            targetH: number
          ) => {
            const safeScale = Math.min(targetW / Math.max(1, cardW), targetH / Math.max(1, cardH));
            const innerW = Math.round(cardW * safeScale);
            const innerH = Math.round(cardH * safeScale);
            return (
              <div
                className="relative overflow-hidden"
                style={{
                  width: `${innerW}px`,
                  height: `${innerH}px`,
                  borderRadius: `${getPreviewRadiusPx(targetW, targetH)}px`,
                }}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none origin-top-left"
                  style={{
                    width: `${cardW}px`,
                    height: `${cardH}px`,
                    transform: `scale(${safeScale})`,
                  }}
                >
                  <WidgetErrorBoundary>
                    {renderWidgetLivePreview({
                      w: widthCells,
                      h: heightCells,
                      data: childData,
                    })}
                  </WidgetErrorBoundary>
                </div>
              </div>
            );
          };

          const deckRadius = getPreviewRadiusPx(deckW, deckH);
          const tplRadius = getPreviewRadiusPx(tplW, tplH);

          return (
            <aside
              ref={leftPaneRef}
              data-stack-add-pane="true"
              onWheel={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{
                transition: 'box-shadow 0.18s ease, border-color 0.18s ease',
                background: systemDark
                  ? 'linear-gradient(155deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.06) 55%, rgba(255,255,255,0.11) 100%)'
                  : 'linear-gradient(155deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.14) 55%, rgba(255,255,255,0.24) 100%)',
                boxShadow: stackDragOut?.overLeftPane
                  ? '0 0 0 2px rgba(255,69,58,0.82), 0 28px 68px rgba(255,69,58,0.18), inset 0 1px 0 rgba(255,255,255,0.36)'
                  : systemDark
                  ? '0 28px 68px rgba(0,0,0,0.36), inset 0 1px 0 rgba(255,255,255,0.36), inset 0 -1px 0 rgba(255,255,255,0.12)'
                  : '0 24px 60px rgba(15,23,42,0.16), inset 0 1px 0 rgba(255,255,255,0.62), inset 0 -1px 0 rgba(255,255,255,0.24)',
              }}
              className={`relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[36px] border pt-6 px-6 pb-0 backdrop-blur-2xl ${
                isSplit ? 'w-full' : 'flex-1 max-w-[520px]'
              } ${
                stackDragOut?.overLeftPane
                  ? 'border-[#ff453a]/70'
                  : systemDark
                  ? 'border-white/25'
                  : 'border-white/48'
              }`}
            >
              {stackDragOut?.overLeftPane && (
                <div className="pointer-events-none absolute top-5 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[#ff453a] px-3.5 py-1 text-[12px] font-medium text-white shadow-lg">
                  松开移出叠放
                </div>
              )}
              {/* 顶部：有同尺寸可并入卡片时显示轻量两段切换，否则只显示标题 */}
              <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
                {hasScreenCandidates ? (
                  <div
                    role="tablist"
                    aria-label={t.stackAddCard}
                    className={`relative grid w-full grid-cols-2 rounded-full border p-0.5 ${
                      systemDark
                        ? 'border-white/14 bg-black/22'
                        : 'border-white/45 bg-black/[0.08]'
                    }`}
                  >
                    <div
                      aria-hidden="true"
                      style={{
                        transform:
                          effectiveAddTab === 'new'
                            ? 'translate3d(100%, 0, 0)'
                            : 'translate3d(0, 0, 0)',
                        transition: 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                      className={`pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-full shadow-sm motion-reduce:transition-none ${
                        systemDark ? 'bg-white/24' : 'bg-white/88'
                      }`}
                    />
                    <button
                      type="button"
                      role="tab"
                      aria-selected={effectiveAddTab === 'screen'}
                      onClick={() => setAddTab('screen')}
                      className={`relative z-10 h-7 rounded-full text-[12px] font-medium transition-colors duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0a84ff]/70 ${
                        effectiveAddTab === 'screen'
                          ? systemDark
                            ? 'text-white'
                            : 'text-[#1c1c1e]'
                          : systemDark
                          ? 'text-white/70 hover:text-white'
                          : 'text-[#1c1c1e]/68 hover:text-[#1c1c1e]'
                      }`}
                    >
                      当前屏幕 ({validCandidates.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={effectiveAddTab === 'new'}
                      onClick={() => setAddTab('new')}
                      className={`relative z-10 h-7 rounded-full text-[12px] font-medium transition-colors duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0a84ff]/70 ${
                        effectiveAddTab === 'new'
                          ? systemDark
                            ? 'text-white'
                            : 'text-[#1c1c1e]'
                          : systemDark
                          ? 'text-white/70 hover:text-white'
                          : 'text-[#1c1c1e]/68 hover:text-[#1c1c1e]'
                      }`}
                    >
                      新建卡片
                    </button>
                  </div>
                ) : (
                  <div className="flex w-full items-center justify-between px-1">
                    <span
                      className={`text-[13px] font-semibold ${
                        systemDark ? 'text-white/92' : 'text-[#1c1c1e]/88'
                      }`}
                    >
                      {t.stackNewCompatibleCard}
                    </span>
                    <span
                      className={`text-[11.5px] tabular-nums ${
                        systemDark ? 'text-white/55' : 'text-[#1c1c1e]/52'
                      }`}
                    >
                      {widthCells}×{heightCells}
                    </span>
                  </div>
                )}
              </div>

              {/* 主内容区：同一时间只专注一件事 */}
              {effectiveAddTab === 'screen' && hasScreenCandidates ? (
                <div
                  className={`min-h-0 flex-1 divide-y overflow-y-auto pl-3.5 pr-2 pt-2 pb-6 ${
                    systemDark ? 'divide-white/[0.07]' : 'divide-black/[0.06]'
                  }`}
                >
                  {validCandidates.map((cand) => {
                    const items = cand.items ?? [];
                    const itemCount = items.length;
                    const overflow = itemCount > remainCount;
                    const activeIdx =
                      itemCount > 0 ? (previewIdxByCandidate[cand.id] ?? 0) % itemCount : 0;
                    const isHovered = hoveredDeckId === cand.id;
                    const namesSummary =
                      itemCount > 0
                        ? items.map((it) => getWidgetLabel(it.type)).join(' · ')
                        : cand.label;

                    return (
                      <div
                        key={cand.id}
                        onMouseEnter={() => setHoveredDeckId(cand.id)}
                        onMouseLeave={() =>
                          setHoveredDeckId((cur) => (cur === cand.id ? null : cur))
                        }
                        className={`flex items-center gap-3.5 py-3 first:pt-1 last:pb-1 transition ${
                          overflow ? 'opacity-45' : ''
                        }`}
                      >
                        {itemCount > 0 && (
                          <div
                            role="button"
                            tabIndex={itemCount > 1 ? 0 : -1}
                            aria-label={namesSummary}
                            title={itemCount > 1 ? '点击切换预览' : undefined}
                            onClick={() => {
                              if (itemCount <= 1) return;
                              setPreviewIdxByCandidate((prev) => ({
                                ...prev,
                                [cand.id]: (activeIdx + 1) % itemCount,
                              }));
                            }}
                            onKeyDown={(e) => {
                              if (itemCount <= 1) return;
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setPreviewIdxByCandidate((prev) => ({
                                  ...prev,
                                  [cand.id]: (activeIdx + 1) % itemCount,
                                }));
                              }
                            }}
                            className={`relative shrink-0 focus:outline-none ${
                              itemCount > 1 ? 'cursor-pointer' : 'cursor-default'
                            }`}
                            style={{ width: `${deckW}px`, height: `${deckH}px` }}
                          >
                            {items.map((layerData, originalIdx) => {
                              const pos = (originalIdx - activeIdx + itemCount) % itemCount;
                              if (pos > 2) return null;
                              let layerTransform = 'translate3d(0,0,0) scale(1)';
                              let layerOpacity = 1;
                              if (pos === 1) {
                                layerTransform = isHovered
                                  ? 'translate3d(-8px,-3px,0) rotate(-6deg) scale(0.94)'
                                  : 'translate3d(5px,-3px,0) rotate(3deg) scale(0.94)';
                                layerOpacity = 0.88;
                              } else if (pos === 2) {
                                layerTransform = isHovered
                                  ? 'translate3d(8px,-4px,0) rotate(6deg) scale(0.91)'
                                  : 'translate3d(8px,-5px,0) rotate(6deg) scale(0.88)';
                                layerOpacity = 0.68;
                              } else if (isHovered && itemCount > 1) {
                                layerTransform = 'translate3d(0,-3px,0) scale(1.02)';
                              }
                              return (
                                <div
                                  key={`${cand.id}-card-${originalIdx}`}
                                  style={{
                                    transform: layerTransform,
                                    opacity: layerOpacity,
                                    zIndex: 30 - pos * 10,
                                    borderRadius: `${deckRadius}px`,
                                    transformOrigin: 'center bottom',
                                    transition:
                                      'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease',
                                    boxShadow: systemDark
                                      ? '0 6px 16px rgba(0,0,0,0.34)'
                                      : '0 6px 14px rgba(15,23,42,0.12)',
                                  }}
                                  className="absolute inset-0 overflow-hidden"
                                >
                                  {renderScaledPreview(layerData, deckW, deckH)}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-[12.5px] font-medium truncate ${
                              systemDark ? 'text-white/92' : 'text-[#1c1c1e]/92'
                            }`}
                          >
                            {namesSummary}
                          </div>
                          <div
                            className={`mt-1 text-[11.5px] tabular-nums ${
                              systemDark ? 'text-white/45' : 'text-[#1c1c1e]/48'
                            }`}
                          >
                            {itemCount > 1
                              ? `${itemCount} 张 · ${activeIdx + 1}/${itemCount}`
                              : `${widthCells}×${heightCells}`}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={overflow}
                          onClick={() => {
                            onMergeFromScreen?.(cand.id);
                            pinManualSwitchFrom();
                            if (!isSplit) setMobilePane('stack');
                            requestAnimationFrame(() => {
                              const nextIdx = Math.max(0, entriesRef.current.length - 1);
                              scrollTargetRef.current = nextIdx;
                              focusedIdxRef.current = nextIdx;
                              setFocusedIdx(nextIdx);
                              startPhysicsLoop();
                            });
                          }}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 h-7 text-[12px] font-medium transition ${
                            overflow
                              ? systemDark
                                ? 'bg-white/10 text-white/40 cursor-not-allowed'
                                : 'bg-black/[0.06] text-[#1c1c1e]/38 cursor-not-allowed'
                              : systemDark
                              ? 'bg-[#0a84ff] hover:bg-[#3395ff] text-white active:scale-95 cursor-pointer'
                              : 'bg-[#007aff] hover:bg-[#006be0] text-white active:scale-95 cursor-pointer'
                          }`}
                        >
                          <Plus className="h-3 w-3" />
                          <span>并入</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div
                  className={`grid min-h-0 flex-1 content-start gap-x-4 gap-y-5 overflow-y-auto px-1 pt-1 pb-6 ${
                    useThreeCols ? 'grid-cols-3' : 'grid-cols-2'
                  }`}
                >
                  {compatibleTemplates.map(({ key, variant }) => {
                    if (
                      variant.data.type === 'bookmark' ||
                      variant.data.type === 'folder' ||
                      variant.data.type === 'stack'
                    ) {
                      return null;
                    }
                    const childData = sanitizeTemplateChild(
                      variant.data as StackChildWidgetData
                    );
                    const full = remainCount <= 0;
                    const label = getWidgetLabel(childData.type);
                    return (
                      <div
                        key={key}
                        role="button"
                        tabIndex={full ? -1 : 0}
                        aria-disabled={full}
                        aria-label={label}
                        onPointerDown={(e) => {
                          if (full) return;
                          handleTemplatePointerDown(e, childData, label, tplW, tplH, tplRadius);
                        }}
                        onKeyDown={(e) => {
                          if (full) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            addTemplate(childData);
                          }
                        }}
                        className={`group flex flex-col items-center text-center focus:outline-none select-none ${
                          full
                            ? 'opacity-40 cursor-not-allowed'
                            : 'cursor-grab active:cursor-grabbing'
                        }`}
                      >
                        <div className="relative">
                          <div
                            style={{
                              borderRadius: `${tplRadius}px`,
                              boxShadow: systemDark
                                ? '0 6px 16px rgba(0,0,0,0.28)'
                                : '0 6px 14px rgba(15,23,42,0.12)',
                            }}
                            className={`overflow-hidden transition duration-200 ${
                              full
                                ? ''
                                : 'group-hover:scale-[1.03] group-active:scale-[0.98]'
                            }`}
                          >
                            {renderScaledPreview(childData, tplW, tplH)}
                          </div>
                          {!full && (
                            <button
                              type="button"
                              data-tpl-plus="true"
                              aria-label={`${t.stackAddCard} ${label}`}
                              title={label}
                              onClick={(e) => {
                                e.stopPropagation();
                                addTemplate(childData);
                              }}
                              className={`absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full shadow-md transition duration-150 cursor-pointer opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100 group-focus-visible:opacity-100 group-focus-visible:scale-100 hover:scale-110 active:scale-95 ${
                                systemDark
                                  ? 'bg-[#0a84ff] text-white'
                                  : 'bg-[#007aff] text-white'
                              }`}
                            >
                              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                            </button>
                          )}
                        </div>
                        <div
                          className={`mt-1.5 text-[12px] font-medium truncate max-w-full transition ${
                            systemDark
                              ? 'text-white/88 group-hover:text-white'
                              : 'text-[#1c1c1e]/86 group-hover:text-[#1c1c1e]'
                          }`}
                        >
                          {label}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </aside>
          );
        })()}

        <div
          ref={rightPaneRef}
          className={`relative z-10 flex min-w-0 items-center justify-center ${
            isSplit ? 'w-full' : ''
          } ${!isSplit && mobilePane === 'add' ? 'hidden' : ''}`}
        >
        {isSplit && (
          <div
            ref={rightPaneShellRef}
            aria-hidden="true"
            style={{
              background: systemDark
                ? 'linear-gradient(155deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.06) 55%, rgba(255,255,255,0.11) 100%)'
                : 'linear-gradient(155deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.14) 55%, rgba(255,255,255,0.24) 100%)',
              boxShadow: tplDrag?.overDropZone
                ? '0 0 0 2px rgba(10,132,255,0.85), 0 28px 68px rgba(10,132,255,0.22), inset 0 1px 0 rgba(255,255,255,0.38)'
                : systemDark
                ? '0 28px 68px rgba(0,0,0,0.36), inset 0 1px 0 rgba(255,255,255,0.36), inset 0 -1px 0 rgba(255,255,255,0.12)'
                : '0 24px 60px rgba(15,23,42,0.16), inset 0 1px 0 rgba(255,255,255,0.62), inset 0 -1px 0 rgba(255,255,255,0.24)',
              transition: 'box-shadow 0.18s ease, border-color 0.18s ease',
            }}
            className={`pointer-events-none absolute inset-0 rounded-[36px] border backdrop-blur-2xl will-change-transform ${
              tplDrag?.overDropZone
                ? 'border-[#0a84ff]/70'
                : systemDark
                ? 'border-white/25'
                : 'border-white/48'
            }`}
          />
        )}
        {isSplit && tplDrag?.overDropZone && (
          <div className="pointer-events-none absolute top-5 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[#0a84ff] px-3.5 py-1 text-[12px] font-medium text-white shadow-lg">
            松开放入叠放
          </div>
        )}
        <div className="group/stage relative flex items-center justify-center">
        <div
          ref={stageAnchorRef}
          style={{ width: `${containerW}px`, height: `${containerH}px` }}
          className="relative flex items-center justify-center will-change-transform"
        >
          <div
            ref={chamberShellRef}
            aria-hidden="true"
            style={{
              background: isSplit
                ? 'transparent'
                : systemDark
                ? 'linear-gradient(155deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.06) 55%, rgba(255,255,255,0.11) 100%)'
                : 'linear-gradient(155deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.14) 55%, rgba(255,255,255,0.24) 100%)',
              boxShadow: isSplit
                ? 'none'
                : systemDark
                ? '0 28px 68px rgba(0,0,0,0.36), inset 0 1px 0 rgba(255,255,255,0.36), inset 0 -1px 0 rgba(255,255,255,0.12)'
                : '0 24px 60px rgba(15,23,42,0.16), inset 0 1px 0 rgba(255,255,255,0.62), inset 0 -1px 0 rgba(255,255,255,0.24)',
            }}
            className={`pointer-events-none absolute inset-0 rounded-[40px] will-change-transform ${
              isSplit
                ? ''
                : `border backdrop-blur-2xl ${systemDark ? 'border-white/25' : 'border-white/48'}`
            }`}
          />

          <div
            style={{
              perspective: '820px',
              perspectiveOrigin: '50% 50%',
              maskImage:
                'linear-gradient(to bottom, transparent 0%, black 10%, black 90%, transparent 100%)',
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, black 10%, black 90%, transparent 100%)',
            }}
            className="relative h-full w-full overflow-hidden rounded-[40px]"
          >
            {entries.map((entry, idx) => (
              <StackModalCard
                key={entry.uid}
                entry={entry}
                idx={idx}
                totalCount={entries.length}
                cardW={cardW}
                cardH={cardH}
                isDragged={draggingUid === entry.uid}
                shouldJiggle={isMorphSettled && draggingUid !== entry.uid && !isClosing}
                systemDark={systemDark}
                label={getWidgetLabel(entry.child.type)}
                removeLabel={t.widgetRemove}
                registerSlotNodes={registerSlotNodes}
                onPointerDown={(e) => handleCardPointerDown(e, entry, idx)}
                onClick={() => {
                  if (suppressCardClickRef.current || isClosingRef.current) return;
                  focusCardAt(idx);
                }}
                onRemove={() => removeItem(idx)}
                renderContent={() =>
                  renderCard
                    ? renderCard(entry.child, idx)
                    : renderWidgetLivePreview({
                        w: widthCells,
                        h: heightCells,
                        data: entry.child,
                      })
                }
              />
            ))}
          </div>
        </div>

        {entries.length > 1 && (() => {
          const stageRightOutset = Math.round(
            containerW * Math.max(0, focusedScale - 1) * 0.5
          );
          return (
            <div
              ref={sideRailRef}
              style={{ left: `calc(100% + ${stageRightOutset + 12}px)` }}
              className="absolute top-1/2 -translate-y-1/2 flex items-center gap-3 pl-2"
            >
              <div ref={dotsBarRef} className="flex flex-col items-center gap-2">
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

              <div
                className={`flex flex-col items-center gap-2.5 transition-all duration-200 ${
                  draggingUid
                    ? 'opacity-0 pointer-events-none'
                    : 'opacity-0 -translate-x-1 group-hover/stage:opacity-100 group-hover/stage:translate-x-0 focus-within:opacity-100 focus-within:translate-x-0'
                }`}
              >
                <div
                  className={`flex w-[42px] flex-col items-center overflow-hidden rounded-full py-1 ${
                    systemDark
                      ? 'bg-[#2c2c2e] text-white ring-1 ring-white/[0.12] shadow-[0_10px_24px_rgba(0,0,0,0.38)]'
                      : 'bg-white text-[#1c1c1e] ring-1 ring-black/[0.06] shadow-[0_8px_22px_rgba(15,23,42,0.16)]'
                  }`}
                >
                  <button
                    type="button"
                    disabled={focusedIdx <= 0}
                    onClick={() => moveItem(focusedIdx, focusedIdx - 1)}
                    aria-label={t.stackMoveUp}
                    title={t.stackMoveUp}
                    className={`flex h-[38px] w-[36px] items-center justify-center rounded-full transition cursor-pointer disabled:cursor-default disabled:opacity-28 active:scale-90 ${
                      systemDark
                        ? 'hover:bg-white/[0.12] disabled:hover:bg-transparent'
                        : 'hover:bg-black/[0.06] disabled:hover:bg-transparent'
                    }`}
                  >
                    <ArrowUp className="h-[18px] w-[18px] stroke-[2.2]" />
                  </button>
                  <div
                    className={`h-px w-6 ${
                      systemDark ? 'bg-white/[0.12]' : 'bg-black/[0.09]'
                    }`}
                  />
                  <button
                    type="button"
                    disabled={focusedIdx >= entries.length - 1}
                    onClick={() => moveItem(focusedIdx, focusedIdx + 1)}
                    aria-label={t.stackMoveDown}
                    title={t.stackMoveDown}
                    className={`flex h-[38px] w-[36px] items-center justify-center rounded-full transition cursor-pointer disabled:cursor-default disabled:opacity-28 active:scale-90 ${
                      systemDark
                        ? 'hover:bg-white/[0.12] disabled:hover:bg-transparent'
                        : 'hover:bg-black/[0.06] disabled:hover:bg-transparent'
                    }`}
                  >
                    <ArrowDown className="h-[18px] w-[18px] stroke-[2.2]" />
                  </button>
                </div>

                {onReleaseChild && (
                  <button
                    type="button"
                    onClick={() => {
                      if (entries.length <= 2) {
                        requestClose({
                          commitActive: false,
                          dissolved: true,
                          onAfterClose: () => onReleaseChild(focusedIdx),
                        });
                      } else {
                        onReleaseChild(focusedIdx);
                      }
                    }}
                    title={t.stackReleaseCard}
                    aria-label={t.stackReleaseCard}
                    className={`flex h-[42px] w-[42px] items-center justify-center rounded-full text-white transition active:scale-90 cursor-pointer shadow-[0_8px_20px_rgba(0,122,255,0.34)] ${
                      systemDark
                        ? 'bg-[#0a84ff] hover:bg-[#409cff]'
                        : 'bg-[#007aff] hover:bg-[#007aff]'
                    }`}
                  >
                    <ArrowUpRight className="h-[18px] w-[18px] stroke-[2.3]" />
                  </button>
                )}
              </div>
            </div>
          );
        })()}
        </div>
        </div>
      </div>

      <div
        ref={bottomBarRef}
        className="relative z-20 flex flex-col items-center gap-3 pb-2 will-change-transform"
      >
        {autoRotate && smartDecision?.topReason && (
          <div
            data-smart-rotate-status="true"
            className="flex items-center gap-2 rounded-full border border-white/15 bg-black/38 px-3.5 py-1 text-[12px] font-medium text-white/88 shadow-[0_6px_18px_rgba(0,0,0,0.22)] backdrop-blur-md"
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                smartDecision.isPinned
                  ? 'bg-white/48'
                  : smartDecision.topReason.urgent
                  ? 'bg-[#0a84ff]'
                  : 'bg-[#30d158]'
              }`}
            />
            {smartDecision.isPinned &&
            smartDecision.pinnedUntil &&
            !smartDecision.shouldSwitch ? (
              <>
                <span className="text-white/76">
                  {t.stackSmartPinnedUntil.replace(
                    '{time}',
                    formatShortTimeHHMM(smartDecision.pinnedUntil)
                  )}
                </span>
                <span aria-hidden="true" className="text-white/30">
                  ·
                </span>
                <button
                  type="button"
                  onClick={handleResumeSmartRotate}
                  className="font-semibold text-[#5ab0ff] hover:text-[#8cc8ff] cursor-pointer transition"
                >
                  {t.stackSmartResume}
                </button>
              </>
            ) : (
              <span>
                {t.stackSmartCurrentPrefix
                  .replace('{name}', getWidgetLabel(smartDecision.topReason.type))
                  .replace(
                    '{reason}',
                    formatSmartRotateReasonText(smartDecision.topReason, t)
                  )}
              </span>
            )}
          </div>
        )}

        <div className="flex items-start justify-center gap-16">
          <button
            type="button"
            data-smart-rotate-toggle="true"
            aria-pressed={autoRotate}
            onClick={handleToggleSmartRotate}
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
      </div>
      {tplDrag && (() => {
        const safeScale = Math.min(
          tplDrag.previewW / Math.max(1, cardW),
          tplDrag.previewH / Math.max(1, cardH)
        );
        const innerW = Math.round(cardW * safeScale);
        const innerH = Math.round(cardH * safeScale);
        return createPortal(
          <div
            aria-hidden="true"
            style={{
              position: 'fixed',
              left: `${tplDrag.x - tplDrag.offsetX}px`,
              top: `${tplDrag.y - tplDrag.offsetY}px`,
              width: `${innerW}px`,
              height: `${innerH}px`,
              borderRadius: `${tplDrag.radiusPx}px`,
              transform: tplDrag.overDropZone ? 'scale(1.06)' : 'scale(0.95)',
              opacity: tplDrag.overDropZone ? 1 : 0.78,
              transition: 'transform 0.14s ease, opacity 0.14s ease',
              boxShadow: tplDrag.overDropZone
                ? '0 20px 44px rgba(10,132,255,0.34), 0 0 0 2px rgba(10,132,255,0.72)'
                : '0 16px 36px rgba(0,0,0,0.32)',
              zIndex: 11050,
            }}
            className="pointer-events-none overflow-hidden select-none"
          >
            <div
              className="origin-top-left"
              style={{
                width: `${cardW}px`,
                height: `${cardH}px`,
                transform: `scale(${safeScale})`,
              }}
            >
              <WidgetErrorBoundary>
                {renderWidgetLivePreview({
                  w: widthCells,
                  h: heightCells,
                  data: tplDrag.childData,
                })}
              </WidgetErrorBoundary>
            </div>
          </div>,
          document.body
        );
      })()}
      {stackDragOut && (() => {
        const safeScale = Math.min(
          stackDragOut.previewW / Math.max(1, cardW),
          stackDragOut.previewH / Math.max(1, cardH)
        );
        const innerW = Math.round(cardW * safeScale);
        const innerH = Math.round(cardH * safeScale);
        return createPortal(
          <div
            aria-hidden="true"
            style={{
              position: 'fixed',
              left: `${stackDragOut.x - stackDragOut.offsetX}px`,
              top: `${stackDragOut.y - stackDragOut.offsetY}px`,
              width: `${innerW}px`,
              height: `${innerH}px`,
              borderRadius: `${stackDragOut.radiusPx}px`,
              transform: stackDragOut.overLeftPane ? 'scale(0.92)' : 'scale(1.0)',
              opacity: stackDragOut.overLeftPane ? 0.9 : 0.85,
              transition: 'transform 0.14s ease, opacity 0.14s ease',
              boxShadow: stackDragOut.overLeftPane
                ? '0 20px 44px rgba(255,69,58,0.30), 0 0 0 2px rgba(255,69,58,0.75)'
                : '0 16px 36px rgba(0,0,0,0.32)',
              zIndex: 11050,
            }}
            className="pointer-events-none overflow-hidden select-none"
          >
            <div
              className="origin-top-left"
              style={{
                width: `${cardW}px`,
                height: `${cardH}px`,
                transform: `scale(${safeScale})`,
              }}
            >
              <WidgetErrorBoundary>
                {renderWidgetLivePreview({
                  w: widthCells,
                  h: heightCells,
                  data: stackDragOut.childData,
                })}
              </WidgetErrorBoundary>
            </div>
          </div>,
          document.body
        );
      })()}
    </div>,
    document.body
  );
};
