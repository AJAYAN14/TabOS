import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDndContext, useDraggable, useDroppable } from '@dnd-kit/core';
import { Minus } from 'lucide-react';
import { DOCK_MAX_LENGTH, useAppStore } from '../../store/useAppStore';
import type { DockItem } from '../../types';
import { useT } from '../../i18n';
import { useAccountDisplay } from '../../hooks/useAccountDisplay';
import { getDockSpacingTokens, useGridMetrics } from '../../hooks/useGridMetrics';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useViewportMode } from '../../hooks/useViewportMode';
import { getAppleIconRadiusPx, useSquircle } from '../../hooks/useSquircle';
import { getAccountAvatarInitialStyle } from '../../services/supabase/accountPreview';
import { AccountAvatar, AccountAvatarSkeleton } from '../ui/AccountAvatar';
import { TooltipBubble } from '../ui/Tooltip';
import type { MeasuredFinalMinimizedRect } from '../../hooks/motion/useGenieWindowManager';
import { BookmarkWidget } from '../widgets/BookmarkWidget';
import { FolderWidget } from '../widgets/FolderWidget';
import { getIconTileAppearance, MAC_ROUNDED_FONT } from '../widgets/widgetTheme';
import { getElementOriginRect, type OriginRect } from '../../utils/originRect';
import { prefersReducedMotion, solveAnalyticSpring } from '../../utils/spring';
import { removeDockItemWithUndo } from '../../utils/undoableDesktop';

const DockInsertSlot: React.FC<{ style: React.CSSProperties }> = ({ style }) => {
  const slotRef = useSquircle<HTMLDivElement>(null, {
    radius: getAppleIconRadiusPx,
  });
  return (
    <div
      ref={slotRef}
      style={style}
      className="shrink-0 rounded-[25.6%] bg-white/30"
    />
  );
};

const DockTooltip: React.FC<{ label: string }> = ({ label }) => {
  const isDark = useSystemDark();
  return (
    <TooltipBubble
      isDark={isDark}
      style={{
        bottom: 'calc(var(--dock-item-size) * var(--dock-scale, 1) + 12px)',
      }}
      className="absolute left-1/2 z-40 -translate-x-1/2 translate-y-1 opacity-0 transition-all duration-150 ease-out group-hover/dock-item:translate-y-0 group-hover/dock-item:opacity-100 whitespace-nowrap"
    >
      {label}
    </TooltipBubble>
  );
};

const DOCK_MAX_SCALE = 1.4;
const DOCK_MAGNIFY_RESPONSE = 0.2;
const DOCK_MAGNIFY_DAMPING = 0.92;
const DOCK_PRESENCE_RESPONSE = 0.22;
const DOCK_PRESENCE_DAMPING = 1.0;
const DOCK_MIN_FIT_SCALE = 0.56;
const DOCK_MIN_MAGNIFY_DISTANCE = 96;
const DOCK_HOVER_SAFETY_PX = 8;
const MOBILE_DOCK_SYS_GAP_PX = 8;
const MIN_SLOT_KEY_PREFIX = '__dock_min_';

export interface DockFitInput {
  viewportWidth: number;
  viewportHeight: number;
  dockItemSize: number;
  mainCount: number;
  hasMainSection: boolean;
  minimizedCount: number;
}

export interface DockFitMetrics {
  fitScale: number;
  effectiveItemSize: number;
  effectiveMaxScale: number;
  availableWidth: number;
  hoverExtraPx: number;
  restingWidth: number;
}

function computeMaxHoverWeightSum(baseSize: number, minGap: number, totalCount: number): number {
  const distanceLimit = Math.max(DOCK_MIN_MAGNIFY_DISTANCE, baseSize * 3.2);
  const step = Math.max(1, baseSize + minGap);
  const halfSpan = Math.min(
    Math.max(1, Math.ceil(totalCount)),
    Math.ceil(distanceLimit / step) + 1
  );
  let maxSum = 1;
  for (const offset of [0, step * 0.5]) {
    let sum = 0;
    for (let k = -halfSpan; k <= halfSpan; k += 1) {
      const dist = Math.abs(k * step + offset);
      if (dist < distanceLimit) {
        sum += Math.cos((dist / distanceLimit) * (Math.PI / 2));
      }
    }
    if (sum > maxSum) maxSum = sum;
  }
  return maxSum;
}

/**
 * 计算桌面端 Dock 在静止与悬停放大波峰值下均不超出 96vw 的缩放系数与最大倍率。
 */
export function computeDockFitMetrics({
  viewportWidth,
  viewportHeight,
  dockItemSize,
  mainCount,
  hasMainSection,
  minimizedCount,
}: DockFitInput): DockFitMetrics {
  const availableWidth = Math.floor(viewportWidth * 0.96);
  if (viewportWidth <= 0 || viewportHeight <= 0 || dockItemSize <= 0) {
    return {
      fitScale: 1,
      effectiveItemSize: dockItemSize,
      effectiveMaxScale: DOCK_MAX_SCALE,
      availableWidth,
      hoverExtraPx: 0,
      restingWidth: 0,
    };
  }
  const spacing = getDockSpacingTokens(dockItemSize);
  const padPx = spacing.pad;
  const sectionGapPx = spacing.sectionGap;
  const mainGapPx = spacing.gap;
  const sysGapPx = spacing.sysGap;
  const mainWidth = hasMainSection
    ? mainCount * dockItemSize + Math.max(0, mainCount - 1) * mainGapPx
    : 0;
  const clampedMinimizedCount = Math.max(0, minimizedCount);
  const sepFactor = Math.min(1, clampedMinimizedCount);
  const sysCount = 2 + clampedMinimizedCount;
  const minSepExtra = 5 * sepFactor;
  const sysWidth =
    sysCount * dockItemSize + (1 + clampedMinimizedCount + sepFactor) * sysGapPx;
  const scalableBaseWidth =
    2 * padPx + mainWidth + (hasMainSection ? sectionGapPx : 0) + sysWidth;
  const availableScalableWidth = Math.max(1, availableWidth - minSepExtra);
  const totalCount = (hasMainSection ? mainCount : 0) + sysCount;
  const minGapBase = Math.min(mainGapPx, sysGapPx);

  const hoverExtraAt = (scale: number, maxScale: number): number => {
    const itemPx = dockItemSize * scale;
    const weightSum = computeMaxHoverWeightSum(itemPx, minGapBase * scale, totalCount);
    return (maxScale - 1) * itemPx * weightSum + DOCK_HOVER_SAFETY_PX;
  };

  let fitScale = 1;
  let effectiveMaxScale = DOCK_MAX_SCALE;

  if (scalableBaseWidth + hoverExtraAt(1, DOCK_MAX_SCALE) > availableScalableWidth) {
    const minTotal =
      scalableBaseWidth * DOCK_MIN_FIT_SCALE +
      hoverExtraAt(DOCK_MIN_FIT_SCALE, DOCK_MAX_SCALE);
    if (minTotal <= availableScalableWidth) {
      let lo = DOCK_MIN_FIT_SCALE;
      let hi = 1;
      for (let i = 0; i < 14; i += 1) {
        const mid = (lo + hi) * 0.5;
        if (scalableBaseWidth * mid + hoverExtraAt(mid, DOCK_MAX_SCALE) <= availableScalableWidth) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      fitScale = lo;
    } else {
      fitScale = DOCK_MIN_FIT_SCALE;
      const itemPx = dockItemSize * fitScale;
      const weightSum = computeMaxHoverWeightSum(itemPx, minGapBase * fitScale, totalCount);
      const headroom = Math.max(
        0,
        availableScalableWidth - scalableBaseWidth * fitScale - DOCK_HOVER_SAFETY_PX
      );
      effectiveMaxScale = Math.max(
        1,
        Math.min(DOCK_MAX_SCALE, 1 + headroom / Math.max(1, itemPx * weightSum))
      );
    }
  }

  const effectiveItemSize = Math.floor(dockItemSize * fitScale * 100) / 100;
  const hoverExtraPx = hoverExtraAt(fitScale, effectiveMaxScale);
  const restingWidth = scalableBaseWidth * fitScale + minSepExtra;

  return {
    fitScale,
    effectiveItemSize,
    effectiveMaxScale,
    availableWidth,
    hoverExtraPx,
    restingWidth,
  };
}

interface SpringState {
  scale: number;
  velocity: number;
}

interface MagnifyTarget {
  slot: HTMLElement | null;
  content: HTMLElement | null;
}

interface MinimizedPresenceState {
  presence: number;
  velocity: number;
  target: 0 | 1;
  frozenScale: number | null;
}

interface RetainedMinimizedEntry {
  win: MinimizedDockWindow;
  exiting: boolean;
}

function applyDockContainerFitVars(
  containerEl: HTMLElement,
  effectiveItemSize: number,
  fitScale: number
): void {
  const base = getDockSpacingTokens(effectiveItemSize / Math.max(fitScale, 0.01));
  const scaled = (v: number) => `${(v * fitScale).toFixed(2)}px`;
  const radius = Math.round(effectiveItemSize * 0.256 + base.pad * fitScale);
  containerEl.style.setProperty('--dock-item-size', `${effectiveItemSize}px`);
  containerEl.style.setProperty('--dock-gap', scaled(base.gap));
  containerEl.style.setProperty('--dock-sys-gap', scaled(base.sysGap));
  containerEl.style.setProperty('--dock-section-gap', scaled(base.sectionGap));
  containerEl.style.setProperty('--dock-pad', scaled(base.pad));
  containerEl.style.setProperty('--dock-divider-offset', scaled(-base.sectionGap * 0.5));
  containerEl.style.setProperty('--dock-radius', `${radius}px`);
}

export interface MinimizedDockWindow {
  id: string;
  label: string;
  icon: React.ReactNode;
  hiddenDuringGenie?: boolean;
  collapsing?: boolean;
}

interface DockProps {
  editMode: boolean;
  forceHidden?: boolean;
  insertIndex?: number | null;
  hiddenFolderId?: string | null;
  folderClosing?: boolean;
  hiddenAppLibraryIcon?: boolean;
  minimizedWindows?: MinimizedDockWindow[];
  onRestoreMinimizedWindow?: (id: string, slotEl: HTMLElement | null) => void;
  minimizedSlotRefs?: React.MutableRefObject<Record<string, HTMLElement | null>>;
  minimizedSlotFinalRectMeasurerRef?: React.MutableRefObject<
    ((id: string) => MeasuredFinalMinimizedRect | null) | null
  >;
  onSetEditMode: (active: boolean) => void;
  onOpenFolder: (folderId: string, originRect?: OriginRect | null) => void;
  onEditBookmark?: (dockId: string) => void;
  onOpenItemMenu?: (dockId: string, x: number, y: number) => void;
  onOpenAddModal: (originRect?: OriginRect | null, source?: 'dock') => void;
  onOpenSettings: () => void;
}

interface DraggableDockTileProps {
  item: DockItem;
  editMode: boolean;
  isDark: boolean;
  showTooltip: boolean;
  hiddenFolder?: boolean;
  revealingFolder?: boolean;
  shiftSteps?: -1 | 0 | 1;
  animateShift?: boolean;
  onSetEditMode: (active: boolean) => void;
  onOpenFolder: (id: string, originRect?: OriginRect | null) => void;
  onEditBookmark?: (id: string) => void;
  onOpenItemMenu?: (id: string, x: number, y: number) => void;
  onRemove: (id: string) => void;
  onRegisterSlot: (key: string, el: HTMLElement | null) => void;
  onRegisterContent: (key: string, el: HTMLElement | null) => void;
}

function computeDockJiggleDelay(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) {
    h = (h * 31 + id.charCodeAt(i)) | 0;
  }
  return `${-((Math.abs(h) % 11) * 0.025).toFixed(3)}s`;
}

const DraggableDockTile: React.FC<DraggableDockTileProps> = ({
  item,
  editMode,
  isDark,
  showTooltip,
  hiddenFolder = false,
  revealingFolder = false,
  shiftSteps = 0,
  animateShift = false,
  onSetEditMode,
  onOpenFolder,
  onEditBookmark,
  onOpenItemMenu,
  onRemove,
  onRegisterSlot,
  onRegisterContent,
}) => {
  const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({
    id: `dock_${item.id}`,
    data: { kind: 'dock-item', dockId: item.id, item },
    disabled: editMode,
  });

  const { setNodeRef: setDropRef } = useDroppable({
    id: `dock_slot_${item.id}`,
    data: { kind: 'dock-slot', dockId: item.id },
  });

  const setRef = useCallback(
    (el: HTMLElement | null) => {
      setDragRef(el);
      setDropRef(el);
      onRegisterSlot(item.id, el);
    },
    [setDragRef, setDropRef, onRegisterSlot, item.id],
  );

  const setContentRef = useCallback(
    (el: HTMLElement | null) => {
      onRegisterContent(item.id, el);
    },
    [onRegisterContent, item.id],
  );

  const dragStyle: React.CSSProperties = {
    opacity: isDragging ? 0 : 1,
    pointerEvents: isDragging ? 'none' : undefined,
    animationDelay: editMode && !isDragging ? computeDockJiggleDelay(item.id) : undefined,
    transform:
      !isDragging && shiftSteps !== 0
        ? `translateX(calc(var(--dock-step) * ${shiftSteps}))`
        : undefined,
    transition: animateShift
      ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)'
      : 'none',
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onOpenItemMenu) {
      onOpenItemMenu(item.id, e.clientX, e.clientY);
      return;
    }
    onSetEditMode(true);
  };

  const tooltipLabel = item.data.title?.trim() ?? '';

  return (
    <div
      ref={setRef}
      data-dock-item-id={item.id}
      style={dragStyle}
      {...attributes}
      {...listeners}
      onContextMenu={handleContextMenu}
      className={`group/dock-item relative z-10 shrink-0 w-[var(--dock-item-size)] h-[var(--dock-item-size)] ${
        editMode && !isDragging ? 'edit-jiggle-bookmark' : ''
      }`}
    >
      {showTooltip && !isDragging && tooltipLabel && <DockTooltip label={tooltipLabel} />}
      <div
        ref={setContentRef}
        className="absolute bottom-0 left-0 h-full w-full"
      >
        {item.data.type === 'folder' ? (
          <FolderWidget
            data={item.data}
            compact
            originKey={`dock:${item.id}`}
            hidden={hiddenFolder}
            revealing={revealingFolder}
            onOpen={(originRect) => {
              if (!editMode) onOpenFolder(item.id, originRect);
            }}
          />
        ) : (
          <BookmarkWidget
            data={item.data}
            editMode={editMode}
            compact
            onEdit={onEditBookmark ? () => onEditBookmark(item.id) : undefined}
          />
        )}
      </div>

      {editMode && !isDragging && (
        <button
          type="button"
          data-widget-editmode-button="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(item.id);
          }}
          className={`absolute -left-1.5 -top-1.5 z-30 flex h-[20px] w-[20px] items-center justify-center rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.24),inset_0_0.5px_0_rgba(255,255,255,0.5)] transition active:scale-90 cursor-pointer ${
            isDark
              ? 'bg-[#3a3a3c] text-white/92 ring-1 ring-white/18 hover:bg-[#ff453a] hover:text-white'
              : 'bg-[#e5e5ea] text-[#1c1c1e] ring-1 ring-black/10 hover:bg-[#ff3b30] hover:text-white'
          }`}
          aria-label="Remove from Dock"
        >
          <Minus className="h-3 w-3 stroke-[2.8]" />
        </button>
      )}
    </div>
  );
};

interface DockMinimizedTileProps {
  win: MinimizedDockWindow;
  exiting: boolean;
  showTooltip: boolean;
  minimizedSlotRefs?: React.MutableRefObject<Record<string, HTMLElement | null>>;
  onRestoreMinimizedWindow?: (id: string, slotEl: HTMLElement | null) => void;
  onRegisterSlot: (key: string, el: HTMLElement | null) => void;
  onRegisterContent: (key: string, el: HTMLElement | null) => void;
}

const DockMinimizedTile: React.FC<DockMinimizedTileProps> = ({
  win,
  exiting,
  showTooltip,
  minimizedSlotRefs,
  onRestoreMinimizedWindow,
  onRegisterSlot,
  onRegisterContent,
}) => {
  const key = `${MIN_SLOT_KEY_PREFIX}${win.id}__`;
  const isCollapsing = Boolean(exiting || win.collapsing);
  const ownSlotRef = useRef<HTMLElement | null>(null);

  const setSlotRef = useCallback(
    (el: HTMLElement | null) => {
      const prevEl = ownSlotRef.current;
      ownSlotRef.current = el;
      onRegisterSlot(key, el);
      if (!minimizedSlotRefs) return;
      if (el && !exiting) {
        minimizedSlotRefs.current[win.id] = el;
      } else if (!el && minimizedSlotRefs.current[win.id] === prevEl) {
        minimizedSlotRefs.current[win.id] = null;
      }
    },
    [exiting, key, minimizedSlotRefs, onRegisterSlot, win.id]
  );

  const setContentRef = useCallback(
    (el: HTMLElement | null) => {
      onRegisterContent(key, el);
    },
    [key, onRegisterContent]
  );

  return (
    <div
      ref={setSlotRef}
      className={`group/dock-item relative shrink-0 w-[var(--dock-item-size)] h-[var(--dock-item-size)] ${
        isCollapsing ? 'pointer-events-none' : ''
      } ${exiting && !win.hiddenDuringGenie ? 'overflow-hidden' : ''}`}
    >
      {showTooltip && !isCollapsing && <DockTooltip label={win.label} />}
      <div
        ref={setContentRef}
        className={`absolute bottom-0 left-1/2 -translate-x-1/2 h-full w-full ${
          win.hiddenDuringGenie
            ? 'pointer-events-none opacity-0'
            : 'opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={(e) => onRestoreMinimizedWindow?.(win.id, e.currentTarget)}
          aria-label={win.label}
          className="relative flex h-full w-full items-center justify-center overflow-visible cursor-pointer"
        >
          {win.icon}
        </button>
      </div>
    </div>
  );
};

export const Dock: React.FC<DockProps> = ({
  editMode,
  forceHidden = false,
  insertIndex = null,
  hiddenFolderId = null,
  folderClosing = false,
  hiddenAppLibraryIcon = false,
  minimizedWindows = [],
  onRestoreMinimizedWindow,
  minimizedSlotRefs,
  minimizedSlotFinalRectMeasurerRef,
  onSetEditMode,
  onOpenFolder,
  onEditBookmark,
  onOpenItemMenu,
  onOpenAddModal,
  onOpenSettings,
}) => {
  const dock = useAppStore((s) => s.dock);
  const iconStyle = useAppStore((s) => s.settings.iconStyle ?? 'default');
  const accountDisplay = useAccountDisplay();
  const isDark = useSystemDark();
  const iconAppearance = getIconTileAppearance(iconStyle);
  const systemButtonAppearance = iconAppearance.getSystemButtonAppearance(isDark);
  const t = useT();
  const { dockItemSize, dockBottomOffset } = useGridMetrics();
  const isMobile = useViewportMode() === 'mobile';

  const settingsButtonStyle: React.CSSProperties = {
    ...systemButtonAppearance.style,
    color: systemButtonAppearance.iconColor,
  };
  const accountFallbackStyle: React.CSSProperties | undefined =
    iconStyle !== 'dark'
      ? getAccountAvatarInitialStyle(
          accountDisplay.userId || accountDisplay.initial,
          isDark
        )
      : { color: iconAppearance.letterFill };

  const { active, over } = useDndContext();
  const { setNodeRef } = useDroppable({
    id: 'dock-dropzone',
    data: { kind: 'dock' },
  });

  const dockContainerRef = useRef<HTMLDivElement | null>(null);
  const dockSurfaceRef = useRef<HTMLDivElement | null>(null);
  const minSeparatorRef = useRef<HTMLSpanElement | null>(null);
  const addButtonSquircleRef = useSquircle<HTMLButtonElement>(null, {
    radius: getAppleIconRadiusPx,
  });
  const settingsButtonSquircleRef = useSquircle<HTMLButtonElement>(null, {
    radius: getAppleIconRadiusPx,
  });

  const itemTargetsRef = useRef<Map<string, MagnifyTarget>>(new Map());
  const springStatesRef = useRef<Map<string, SpringState>>(new Map());
  const minPresenceMapRef = useRef<Map<string, MinimizedPresenceState>>(new Map());
  const prevRenderedMinRef = useRef<MinimizedDockWindow[]>([]);
  const exitingSnapshotsRef = useRef<Map<string, MinimizedDockWindow>>(new Map());
  const [, bumpExitingRender] = useState(0);
  const isInitialMountRef = useRef(true);
  const mouseXRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);

  const liveMinById = new Map<string, MinimizedDockWindow>();
  for (let i = 0; i < minimizedWindows.length; i += 1) {
    liveMinById.set(minimizedWindows[i].id, minimizedWindows[i]);
  }
  const retainedMinimized: RetainedMinimizedEntry[] = [];
  if (exitingSnapshotsRef.current.size === 0) {
    for (let i = 0; i < minimizedWindows.length; i += 1) {
      retainedMinimized.push({ win: minimizedWindows[i], exiting: false });
    }
  } else {
    const placedIds = new Set<string>();
    const prevOrder = prevRenderedMinRef.current;
    for (let i = 0; i < prevOrder.length; i += 1) {
      const id = prevOrder[i].id;
      if (placedIds.has(id)) continue;
      const liveWin = liveMinById.get(id);
      if (liveWin) {
        placedIds.add(id);
        retainedMinimized.push({ win: liveWin, exiting: false });
      } else {
        const exitingWin = exitingSnapshotsRef.current.get(id);
        if (exitingWin) {
          placedIds.add(id);
          retainedMinimized.push({
            win: { ...exitingWin, collapsing: true },
            exiting: true,
          });
        }
      }
    }
    for (let i = 0; i < minimizedWindows.length; i += 1) {
      const win = minimizedWindows[i];
      if (!placedIds.has(win.id)) {
        placedIds.add(win.id);
        retainedMinimized.push({ win, exiting: false });
      }
    }
  }

  const pruneCompletedExiting = useCallback(() => {
    if (exitingSnapshotsRef.current.size === 0) return;
    let removed = false;
    exitingSnapshotsRef.current.forEach((_, id) => {
      const st = minPresenceMapRef.current.get(id);
      if (!st || (st.target === 0 && st.presence <= 0.001)) {
        exitingSnapshotsRef.current.delete(id);
        minPresenceMapRef.current.delete(id);
        removed = true;
      }
    });
    if (removed) {
      bumpExitingRender((n) => n + 1);
    }
  }, []);

  const canMagnify = !editMode && !active && !isMobile;
  const canMagnifyRef = useRef(canMagnify);
  canMagnifyRef.current = canMagnify;

  const dockItemSizeRef = useRef(dockItemSize);
  const effectiveMaxScaleRef = useRef(DOCK_MAX_SCALE);
  const fitContextRef = useRef({
    isMobile,
    viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1440,
    viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 900,
    rawDockItemSize: dockItemSize,
    mainCount: dock.length,
    hasMainSection: dock.length > 0,
  });
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));

  useLayoutEffect(() => {
    if (isMobile || typeof window === 'undefined') return;
    let rafId: number | null = null;
    const syncViewport = () => {
      const nextW = window.innerWidth;
      const nextH = window.innerHeight;
      setViewportSize((prev) =>
        prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }
      );
    };
    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        syncViewport();
      });
    };
    syncViewport();
    window.addEventListener('resize', scheduleSync);
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleSync) : null;
    observer?.observe(document.documentElement);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleSync);
      observer?.disconnect();
    };
  }, [isMobile]);

  const applyMinimizedDomFrame = useCallback(
    (presenceSum: number, maxPresence: number) => {
      const ctx = fitContextRef.current;
      let baseSize = ctx.rawDockItemSize;
      let fitScale = 1;
      let sysGapPx = MOBILE_DOCK_SYS_GAP_PX;

      if (!ctx.isMobile) {
        const metrics = computeDockFitMetrics({
          viewportWidth: ctx.viewportWidth,
          viewportHeight: ctx.viewportHeight,
          dockItemSize: ctx.rawDockItemSize,
          mainCount: ctx.mainCount,
          hasMainSection: ctx.hasMainSection,
          minimizedCount: presenceSum,
        });
        baseSize = metrics.effectiveItemSize;
        fitScale = metrics.fitScale;
        dockItemSizeRef.current = baseSize;
        effectiveMaxScaleRef.current = metrics.effectiveMaxScale;
        const baseSpacing = getDockSpacingTokens(ctx.rawDockItemSize);
        sysGapPx = baseSpacing.sysGap * fitScale;
        if (dockContainerRef.current) {
          applyDockContainerFitVars(dockContainerRef.current, baseSize, fitScale);
        }
      } else {
        dockItemSizeRef.current = baseSize;
        effectiveMaxScaleRef.current = DOCK_MAX_SCALE;
      }

      const sepEl = minSeparatorRef.current;
      if (sepEl) {
        if (maxPresence >= 0.9995) {
          sepEl.style.width = '1px';
          sepEl.style.marginLeft = ctx.isMobile
            ? `${MOBILE_DOCK_SYS_GAP_PX + 2}px`
            : 'calc(var(--dock-sys-gap) + 2px)';
          sepEl.style.marginRight = '2px';
          sepEl.style.opacity = '1';
        } else {
          sepEl.style.width = `${(1 * maxPresence).toFixed(3)}px`;
          sepEl.style.marginLeft = `${((sysGapPx + 2) * maxPresence).toFixed(2)}px`;
          sepEl.style.marginRight = `${(2 * maxPresence).toFixed(2)}px`;
          sepEl.style.opacity = maxPresence.toFixed(4);
        }
        if (!ctx.isMobile) {
          sepEl.style.height = `${Math.max(16, Math.round(baseSize * 0.48))}px`;
        }
      }

      return { baseSize, sysGapPx, isMobile: ctx.isMobile };
    },
    []
  );

  const stepSpring = useCallback(
    (now: number) => {
      const prev = lastFrameTimeRef.current ?? now;
      lastFrameTimeRef.current = now;
      const dt = Math.min((now - prev) / 1000, 0.032) || 1 / 60;
      const reducedMotion = prefersReducedMotion();

      let hasActiveMotion = false;
      let presenceSum = 0;
      let maxPresence = 0;
      let hasFinishedExiting = false;

      minPresenceMapRef.current.forEach((minState) => {
        if (reducedMotion) {
          minState.presence = minState.target;
          minState.velocity = 0;
        } else {
          const solved = solveAnalyticSpring(
            minState.presence - minState.target,
            minState.velocity,
            dt,
            DOCK_PRESENCE_RESPONSE,
            DOCK_PRESENCE_DAMPING
          );
          const nextP = minState.target + solved.value;
          minState.presence = Number.isFinite(nextP)
            ? Math.min(1, Math.max(0, nextP))
            : minState.target;
          minState.velocity = Number.isFinite(solved.velocity) ? solved.velocity : 0;

          if (
            Math.abs(minState.target - minState.presence) < 0.0008 &&
            Math.abs(minState.velocity) < 0.002
          ) {
            minState.presence = minState.target;
            minState.velocity = 0;
          } else {
            hasActiveMotion = true;
          }
        }
        presenceSum += minState.presence;
        if (minState.presence > maxPresence) {
          maxPresence = minState.presence;
        }
        if (minState.target === 0 && minState.presence <= 0.0008) {
          hasFinishedExiting = true;
        }
      });

      const { baseSize, sysGapPx, isMobile: mobileFrame } = applyMinimizedDomFrame(
        presenceSum,
        maxPresence
      );

      const pointerX = canMagnifyRef.current && !reducedMotion ? mouseXRef.current : null;
      const maxScale = effectiveMaxScaleRef.current;
      const distanceLimit = Math.max(DOCK_MIN_MAGNIFY_DISTANCE, baseSize * 3.2);

      const measuredCenters = new Map<string, number>();
      if (pointerX !== null) {
        itemTargetsRef.current.forEach((target, key) => {
          if (!target.slot) return;
          if (key.startsWith(MIN_SLOT_KEY_PREFIX)) {
            const winId = key.slice(MIN_SLOT_KEY_PREFIX.length, -2);
            const minState = minPresenceMapRef.current.get(winId);
            if (minState && minState.target === 0) return;
          }
          const rect = target.slot.getBoundingClientRect();
          measuredCenters.set(key, rect.left + rect.width / 2);
        });
      }

      itemTargetsRef.current.forEach((target, key) => {
        const { slot, content } = target;
        if (!slot || !content) return;

        const isMinSlot = key.startsWith(MIN_SLOT_KEY_PREFIX);
        const minWinId = isMinSlot ? key.slice(MIN_SLOT_KEY_PREFIX.length, -2) : '';
        const minState = isMinSlot ? minPresenceMapRef.current.get(minWinId) : undefined;

        let state = springStatesRef.current.get(key);
        if (!state || !Number.isFinite(state.scale) || !Number.isFinite(state.velocity)) {
          state = { scale: 1, velocity: 0 };
          springStatesRef.current.set(key, state);
        }

        if (minState && minState.target === 0) {
          const locked = minState.frozenScale ?? state.scale;
          state.scale = locked;
          state.velocity = 0;
        } else {
          let targetScale = 1;
          if (pointerX !== null) {
            const centerX = measuredCenters.get(key);
            if (centerX !== undefined) {
              const distance = Math.abs(pointerX - centerX);
              if (distance < distanceLimit) {
                const ratio = Math.cos((distance / distanceLimit) * (Math.PI / 2));
                targetScale = 1 + (maxScale - 1) * ratio;
              }
            }
          }

          if (reducedMotion) {
            state.scale = 1;
            state.velocity = 0;
          } else {
            const solved = solveAnalyticSpring(
              state.scale - targetScale,
              state.velocity,
              dt,
              DOCK_MAGNIFY_RESPONSE,
              DOCK_MAGNIFY_DAMPING
            );
            const nextScale = targetScale + solved.value;
            state.scale = Number.isFinite(nextScale)
              ? Math.min(maxScale + 0.04, Math.max(0.92, nextScale))
              : targetScale;
            state.velocity = Number.isFinite(solved.velocity) ? solved.velocity : 0;

            if (
              Math.abs(targetScale - state.scale) < 0.001 &&
              Math.abs(state.velocity) < 0.001
            ) {
              state.scale = targetScale;
              state.velocity = 0;
            } else {
              hasActiveMotion = true;
            }
          }
        }

        if (isMinSlot && minState) {
          const p = minState.presence;
          const effectiveScale =
            minState.target === 0 ? (minState.frozenScale ?? state.scale) : state.scale;
          const isRest =
            p >= 0.9995 && effectiveScale <= 1.0005 && effectiveScale >= 0.9995;

          if (isRest) {
            if (slot.style.width) slot.style.width = '';
            if (slot.style.height) slot.style.height = '';
            slot.style.marginLeft = mobileFrame
              ? `${MOBILE_DOCK_SYS_GAP_PX}px`
              : 'var(--dock-sys-gap)';
            if (slot.style.getPropertyValue('--dock-scale')) {
              slot.style.removeProperty('--dock-scale');
            }
            if (content.style.width) content.style.width = '';
            if (content.style.height) content.style.height = '';
            if (content.style.zIndex) content.style.zIndex = '';
          } else {
            const slotWidthPx = baseSize * effectiveScale * p;
            const contentSizePx = baseSize * effectiveScale;
            slot.style.width = `${slotWidthPx.toFixed(2)}px`;
            slot.style.height = `${baseSize.toFixed(2)}px`;
            slot.style.marginLeft =
              p >= 0.9995
                ? mobileFrame
                  ? `${MOBILE_DOCK_SYS_GAP_PX}px`
                  : 'var(--dock-sys-gap)'
                : `${(sysGapPx * p).toFixed(2)}px`;
            if (effectiveScale > 1.0005) {
              slot.style.setProperty('--dock-scale', effectiveScale.toFixed(4));
            } else if (slot.style.getPropertyValue('--dock-scale')) {
              slot.style.removeProperty('--dock-scale');
            }
            content.style.width = `${contentSizePx.toFixed(2)}px`;
            content.style.height = `${contentSizePx.toFixed(2)}px`;
            content.style.zIndex =
              effectiveScale > 1.0005
                ? String(Math.round((effectiveScale - 1) * 100) + 1)
                : '';
          }
          return;
        }

        if (state.scale <= 1.0005 && state.scale >= 0.9995) {
          if (slot.style.width) slot.style.width = '';
          if (slot.style.getPropertyValue('--dock-scale')) {
            slot.style.removeProperty('--dock-scale');
          }
          if (content.style.width) content.style.width = '';
          if (content.style.height) content.style.height = '';
          if (content.style.zIndex) content.style.zIndex = '';
        } else {
          const currentSize = `${(baseSize * state.scale).toFixed(2)}px`;
          slot.style.width = currentSize;
          slot.style.setProperty('--dock-scale', state.scale.toFixed(4));
          content.style.width = currentSize;
          content.style.height = currentSize;
          content.style.zIndex = String(Math.round((state.scale - 1) * 100) + 1);
        }
      });

      if (hasFinishedExiting) {
        pruneCompletedExiting();
      }

      if (hasActiveMotion) {
        rafIdRef.current = requestAnimationFrame(stepSpring);
      } else {
        rafIdRef.current = null;
        lastFrameTimeRef.current = null;
      }
    },
    [applyMinimizedDomFrame, pruneCompletedExiting]
  );

  const startAnimation = useCallback(() => {
    if (rafIdRef.current === null) {
      lastFrameTimeRef.current = null;
      rafIdRef.current = requestAnimationFrame(stepSpring);
    }
  }, [stepSpring]);

  const registerMagnifySlot = useCallback((key: string, el: HTMLElement | null) => {
    const existing = itemTargetsRef.current.get(key) ?? { slot: null, content: null };
    existing.slot = el;
    if (!existing.slot && !existing.content) {
      itemTargetsRef.current.delete(key);
      springStatesRef.current.delete(key);
    } else {
      itemTargetsRef.current.set(key, existing);
    }
  }, []);

  const registerMagnifyContent = useCallback((key: string, el: HTMLElement | null) => {
    const existing = itemTargetsRef.current.get(key) ?? { slot: null, content: null };
    existing.content = el;
    if (!existing.slot && !existing.content) {
      itemTargetsRef.current.delete(key);
      springStatesRef.current.delete(key);
    } else {
      itemTargetsRef.current.set(key, existing);
    }
  }, []);

  const addSlotRef = useCallback(
    (el: HTMLElement | null) => registerMagnifySlot('__dock_add__', el),
    [registerMagnifySlot],
  );
  const addContentRef = useCallback(
    (el: HTMLElement | null) => registerMagnifyContent('__dock_add__', el),
    [registerMagnifyContent],
  );
  const settingsSlotRef = useCallback(
    (el: HTMLElement | null) => registerMagnifySlot('__dock_settings__', el),
    [registerMagnifySlot],
  );
  const settingsContentRef = useCallback(
    (el: HTMLElement | null) => registerMagnifyContent('__dock_settings__', el),
    [registerMagnifyContent],
  );

  const handleDockMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const surfaceEl = dockSurfaceRef.current;
      if (surfaceEl) {
        const rect = surfaceEl.getBoundingClientRect();
        if (rect.width > 0) {
          const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
          surfaceEl.style.setProperty('--dock-glow-x', `${pct.toFixed(1)}%`);
          surfaceEl.style.setProperty('--dock-glow-opacity', '1');
        }
      }
      if (!canMagnifyRef.current) return;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      mouseXRef.current = e.clientX;
      startAnimation();
    },
    [dockSurfaceRef, startAnimation],
  );

  const handleDockMouseLeave = useCallback(() => {
    if (dockSurfaceRef.current) {
      dockSurfaceRef.current.style.setProperty('--dock-glow-opacity', '0');
    }
    mouseXRef.current = null;
    startAnimation();
  }, [dockSurfaceRef, startAnimation]);

  useEffect(() => {
    if (!canMagnify) {
      mouseXRef.current = null;
      startAnimation();
    }
  }, [canMagnify, startAnimation]);

  useEffect(() => {
    if (!hiddenAppLibraryIcon) return;
    if (dockSurfaceRef.current) {
      dockSurfaceRef.current.style.setProperty('--dock-glow-opacity', '0');
    }
    mouseXRef.current = null;
    startAnimation();
  }, [hiddenAppLibraryIcon, startAnimation]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  const activeData = active?.data.current as
    | { kind?: string; dockId?: string; item?: { data?: { type?: string } } }
    | undefined;
  const overKind = (over?.data.current as { kind?: string } | undefined)?.kind;
  const isOverDock = overKind === 'dock' || overKind === 'dock-slot';
  const isDraggingGridBookmarkOrFolder =
    activeData?.kind === 'grid-item' &&
    (activeData.item?.data?.type === 'bookmark' || activeData.item?.data?.type === 'folder');
  const draggingDockId = activeData?.kind === 'dock-item' ? (activeData.dockId ?? null) : null;
  const draggingDockIndex = draggingDockId
    ? dock.findIndex((item) => item.id === draggingDockId)
    : -1;
  const showDockInsertSlot =
    isOverDock && isDraggingGridBookmarkOrFolder && dock.length < DOCK_MAX_LENGTH;
  const effectiveInsertIndex = showDockInsertSlot
    ? Math.max(0, Math.min(insertIndex ?? dock.length, dock.length))
    : null;
  const reorderTargetIndex =
    draggingDockIndex !== -1 && insertIndex !== null && dock.length > 0
      ? Math.max(0, Math.min(insertIndex, dock.length - 1))
      : null;
  const showDockFullAlert =
    isOverDock && isDraggingGridBookmarkOrFolder && dock.length >= DOCK_MAX_LENGTH;

  const hasMainSection = dock.length > 0 || showDockInsertSlot;
  const mainCountWithInsert = dock.length + (showDockInsertSlot ? 1 : 0);
  fitContextRef.current = {
    isMobile,
    viewportWidth: viewportSize.width,
    viewportHeight: viewportSize.height,
    rawDockItemSize: dockItemSize,
    mainCount: mainCountWithInsert,
    hasMainSection,
  };

  let renderPresenceSum = 0;
  for (let i = 0; i < retainedMinimized.length; i += 1) {
    const entry = retainedMinimized[i];
    const known = minPresenceMapRef.current.get(entry.win.id);
    if (known) {
      renderPresenceSum += known.presence;
    } else if (
      prefersReducedMotion() ||
      (isInitialMountRef.current &&
        !entry.exiting &&
        !entry.win.hiddenDuringGenie &&
        !entry.win.collapsing)
    ) {
      renderPresenceSum += 1;
    }
  }

  const dockFitMetrics = isMobile
    ? {
        fitScale: 1,
        effectiveItemSize: dockItemSize,
        effectiveMaxScale: DOCK_MAX_SCALE,
        availableWidth: viewportSize.width,
        hoverExtraPx: 0,
        restingWidth: 0,
      }
    : computeDockFitMetrics({
        viewportWidth: viewportSize.width,
        viewportHeight: viewportSize.height,
        dockItemSize,
        mainCount: mainCountWithInsert,
        hasMainSection,
        minimizedCount: renderPresenceSum,
      });
  const dockFitScale = dockFitMetrics.fitScale;
  const effectiveDockItemSize = dockFitMetrics.effectiveItemSize;
  dockItemSizeRef.current = effectiveDockItemSize;
  effectiveMaxScaleRef.current = dockFitMetrics.effectiveMaxScale;

  const measureFinalMinimizedSlotRect = useCallback(
    (targetId: string): MeasuredFinalMinimizedRect | null => {
      const targetKey = `${MIN_SLOT_KEY_PREFIX}${targetId}__`;
      const targetEntry = itemTargetsRef.current.get(targetKey);
      const targetSlot = targetEntry?.slot;
      if (!targetSlot) return null;

      let finalMinCount = 0;
      itemTargetsRef.current.forEach((t, key) => {
        if (!t.slot || !key.startsWith(MIN_SLOT_KEY_PREFIX)) return;
        const winId = key.slice(MIN_SLOT_KEY_PREFIX.length, -2);
        const st = minPresenceMapRef.current.get(winId);
        const isExpandedInFinal =
          winId === targetId || (st ? st.target === 1 : !exitingSnapshotsRef.current.has(winId));
        if (isExpandedInFinal) {
          finalMinCount += 1;
        }
      });
      if (finalMinCount <= 0) {
        finalMinCount = 1;
      }

      const ctx = fitContextRef.current;
      let finalItemSize = ctx.rawDockItemSize;
      let finalFitScale = 1;
      let finalSysGapPx = MOBILE_DOCK_SYS_GAP_PX;

      if (!ctx.isMobile) {
        const finalMetrics = computeDockFitMetrics({
          viewportWidth: ctx.viewportWidth,
          viewportHeight: ctx.viewportHeight,
          dockItemSize: ctx.rawDockItemSize,
          mainCount: ctx.mainCount,
          hasMainSection: ctx.hasMainSection,
          minimizedCount: finalMinCount,
        });
        finalItemSize = finalMetrics.effectiveItemSize;
        finalFitScale = finalMetrics.fitScale;
        const baseSpacing = getDockSpacingTokens(ctx.rawDockItemSize);
        finalSysGapPx = baseSpacing.sysGap * finalFitScale;
      }

      const restoreFns: Array<() => void> = [];
      const saveInlineProps = (el: HTMLElement, props: readonly string[]) => {
        const saved = props.map((prop) => [prop, el.style.getPropertyValue(prop)] as const);
        restoreFns.push(() => {
          for (let i = 0; i < saved.length; i += 1) {
            const [prop, val] = saved[i];
            if (val) el.style.setProperty(prop, val);
            else el.style.removeProperty(prop);
          }
        });
      };

      try {
        const containerEl = dockContainerRef.current;
        if (containerEl && !ctx.isMobile) {
          saveInlineProps(containerEl, [
            '--dock-item-size',
            '--dock-gap',
            '--dock-sys-gap',
            '--dock-section-gap',
            '--dock-pad',
            '--dock-divider-offset',
          ]);
          applyDockContainerFitVars(containerEl, finalItemSize, finalFitScale);
        }

        const sepEl = minSeparatorRef.current;
        if (sepEl) {
          saveInlineProps(sepEl, ['width', 'margin-left', 'margin-right']);
          sepEl.style.width = '1px';
          sepEl.style.marginLeft = `${(finalSysGapPx + 2).toFixed(2)}px`;
          sepEl.style.marginRight = '2px';
        }

        itemTargetsRef.current.forEach((t, key) => {
          if (!t.slot) return;
          if (key.startsWith(MIN_SLOT_KEY_PREFIX)) {
            const winId = key.slice(MIN_SLOT_KEY_PREFIX.length, -2);
            const st = minPresenceMapRef.current.get(winId);
            const isExpandedInFinal =
              winId === targetId ||
              (st ? st.target === 1 : !exitingSnapshotsRef.current.has(winId));
            saveInlineProps(t.slot, ['width', 'height', 'margin-left']);
            t.slot.style.width = isExpandedInFinal ? `${finalItemSize.toFixed(2)}px` : '0px';
            t.slot.style.height = `${finalItemSize.toFixed(2)}px`;
            t.slot.style.marginLeft = isExpandedInFinal
              ? `${finalSysGapPx.toFixed(2)}px`
              : '0px';
            if (t.content && winId === targetId) {
              saveInlineProps(t.content, ['width', 'height']);
              t.content.style.width = `${finalItemSize.toFixed(2)}px`;
              t.content.style.height = `${finalItemSize.toFixed(2)}px`;
            }
          } else if (t.slot.style.width) {
            saveInlineProps(t.slot, ['width']);
            t.slot.style.width = '';
          }
        });

        const thumbCanvas = targetSlot.querySelector<HTMLElement>(
          '[data-genie-thumb-canvas="true"]'
        );
        if (thumbCanvas) {
          const cr = thumbCanvas.getBoundingClientRect();
          if (cr.width > 2 && cr.height > 2) {
            return {
              rect: {
                left: cr.left,
                top: cr.top,
                width: cr.width,
                height: cr.height,
              },
              isThumbCanvas: true,
            };
          }
        }

        const rect = targetSlot.getBoundingClientRect();
        return {
          rect: {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          },
          isThumbCanvas: false,
        };
      } finally {
        for (let i = restoreFns.length - 1; i >= 0; i -= 1) {
          restoreFns[i]();
        }
      }
    },
    []
  );

  useLayoutEffect(() => {
    if (!minimizedSlotFinalRectMeasurerRef) return;
    minimizedSlotFinalRectMeasurerRef.current = measureFinalMinimizedSlotRect;
    return () => {
      if (minimizedSlotFinalRectMeasurerRef.current === measureFinalMinimizedSlotRect) {
        minimizedSlotFinalRectMeasurerRef.current = null;
      }
    };
  }, [measureFinalMinimizedSlotRect, minimizedSlotFinalRectMeasurerRef]);

  useLayoutEffect(() => {
    const reducedMotion = prefersReducedMotion();
    const isFirstMount = isInitialMountRef.current;
    isInitialMountRef.current = false;

    const currentLiveIds = new Set<string>();
    for (let i = 0; i < minimizedWindows.length; i += 1) {
      const id = minimizedWindows[i].id;
      currentLiveIds.add(id);
      if (exitingSnapshotsRef.current.has(id)) {
        exitingSnapshotsRef.current.delete(id);
      }
    }

    let addedUnexpectedExit = false;
    if (!reducedMotion) {
      const prevRendered = prevRenderedMinRef.current;
      for (let i = 0; i < prevRendered.length; i += 1) {
        const prevWin = prevRendered[i];
        if (currentLiveIds.has(prevWin.id)) continue;
        const st = minPresenceMapRef.current.get(prevWin.id);
        if (st && st.presence > 0.002 && !exitingSnapshotsRef.current.has(prevWin.id)) {
          exitingSnapshotsRef.current.set(prevWin.id, prevWin);
          addedUnexpectedExit = true;
        }
      }
    } else if (exitingSnapshotsRef.current.size > 0) {
      exitingSnapshotsRef.current.clear();
    }

    prevRenderedMinRef.current = retainedMinimized.map((e) => e.win);
    if (addedUnexpectedExit) {
      bumpExitingRender((n) => n + 1);
      return;
    }

    const activeIds = new Set<string>();
    let needsAnim = false;
    let presenceSum = 0;
    let maxPresence = 0;

    for (let i = 0; i < retainedMinimized.length; i += 1) {
      const { win, exiting } = retainedMinimized[i];
      activeIds.add(win.id);
      const shouldCollapse = Boolean(exiting || win.collapsing);
      const nextTarget: 0 | 1 = shouldCollapse ? 0 : 1;
      const magnifyKey = `${MIN_SLOT_KEY_PREFIX}${win.id}__`;
      let st = minPresenceMapRef.current.get(win.id);

      if (!st) {
        const startAtRest =
          reducedMotion ||
          (isFirstMount && !shouldCollapse && !win.hiddenDuringGenie);
        const initPresence = startAtRest ? nextTarget : shouldCollapse ? 1 : 0;
        st = {
          presence: initPresence,
          velocity: 0,
          target: nextTarget,
          frozenScale: shouldCollapse
            ? (springStatesRef.current.get(magnifyKey)?.scale ?? 1)
            : null,
        };
        minPresenceMapRef.current.set(win.id, st);
      } else if (st.target !== nextTarget) {
        st.target = nextTarget;
        if (nextTarget === 0) {
          st.frozenScale = springStatesRef.current.get(magnifyKey)?.scale ?? 1;
        } else {
          st.frozenScale = null;
        }
        if (reducedMotion) {
          st.presence = nextTarget;
          st.velocity = 0;
        }
      }

      if (Math.abs(st.presence - st.target) > 0.0008 || Math.abs(st.velocity) > 0.002) {
        needsAnim = true;
      }
      presenceSum += st.presence;
      if (st.presence > maxPresence) {
        maxPresence = st.presence;
      }
    }

    minPresenceMapRef.current.forEach((_, id) => {
      if (!activeIds.has(id)) {
        minPresenceMapRef.current.delete(id);
      }
    });

    const { baseSize, sysGapPx, isMobile: mobileFrame } = applyMinimizedDomFrame(
      presenceSum,
      maxPresence
    );
    for (let i = 0; i < retainedMinimized.length; i += 1) {
      const { win } = retainedMinimized[i];
      const st = minPresenceMapRef.current.get(win.id);
      const magnifyKey = `${MIN_SLOT_KEY_PREFIX}${win.id}__`;
      const target = itemTargetsRef.current.get(magnifyKey);
      if (!st || !target?.slot || !target.content) continue;
      const p = st.presence;
      const magScale =
        st.target === 0
          ? (st.frozenScale ?? 1)
          : (springStatesRef.current.get(magnifyKey)?.scale ?? 1);
      const isRest = p >= 0.9995 && magScale <= 1.0005 && magScale >= 0.9995;

      if (isRest) {
        if (target.slot.style.width) target.slot.style.width = '';
        if (target.slot.style.height) target.slot.style.height = '';
        target.slot.style.marginLeft = mobileFrame
          ? `${MOBILE_DOCK_SYS_GAP_PX}px`
          : 'var(--dock-sys-gap)';
        if (target.content.style.width) target.content.style.width = '';
        if (target.content.style.height) target.content.style.height = '';
      } else {
        const slotW = baseSize * magScale * p;
        const contentSize = baseSize * magScale;
        target.slot.style.width = `${slotW.toFixed(2)}px`;
        target.slot.style.height = `${baseSize.toFixed(2)}px`;
        target.slot.style.marginLeft =
          p >= 0.9995
            ? mobileFrame
              ? `${MOBILE_DOCK_SYS_GAP_PX}px`
              : 'var(--dock-sys-gap)'
            : `${(sysGapPx * p).toFixed(2)}px`;
        target.content.style.width = `${contentSize.toFixed(2)}px`;
        target.content.style.height = `${contentSize.toFixed(2)}px`;
      }
    }

    pruneCompletedExiting();
    if (needsAnim) {
      startAnimation();
    }
  });

  const itemBoxStyle: React.CSSProperties = {
    width: `${effectiveDockItemSize}px`,
    height: `${effectiveDockItemSize}px`,
  };

  const shouldHideDock = forceHidden;

  const baseDockSpacing = getDockSpacingTokens(dockItemSize);
  const effectiveDockRadius = Math.round(
    effectiveDockItemSize * 0.256 + baseDockSpacing.pad * dockFitScale
  );

  return (
    <div
      style={{
        bottom: `${dockBottomOffset}px`,
      }}
      className="pointer-events-none fixed inset-x-0 z-30 flex justify-center"
    >
      <div
        ref={dockContainerRef}
        data-dock-container="true"
        data-dock-hidden={shouldHideDock ? 'true' : 'false'}
        style={
          {
            '--dock-item-size': `${effectiveDockItemSize}px`,
            '--dock-gap': `${(baseDockSpacing.gap * dockFitScale).toFixed(2)}px`,
            '--dock-sys-gap': `${(baseDockSpacing.sysGap * dockFitScale).toFixed(2)}px`,
            '--dock-section-gap': `${(baseDockSpacing.sectionGap * dockFitScale).toFixed(2)}px`,
            '--dock-pad': `${(baseDockSpacing.pad * dockFitScale).toFixed(2)}px`,
            '--dock-divider-offset': `${(-baseDockSpacing.sectionGap * 0.5 * dockFitScale).toFixed(2)}px`,
            '--dock-radius': `${effectiveDockRadius}px`,
            transform: shouldHideDock
              ? `translateY(calc(100% + ${dockBottomOffset + 24}px))`
              : 'none',
            opacity: shouldHideDock ? 0 : 1,
            transition:
              'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
          } as React.CSSProperties
        }
        className={`max-w-[96vw] ${
          isMobile ? 'w-[94vw]' : 'w-fit'
        } ${shouldHideDock ? 'pointer-events-none' : 'pointer-events-auto'}`}
      >
        <div
          className={`${
            isMobile ? 'w-full' : 'w-fit max-w-full'
          } ${showDockFullAlert ? 'dock-full-shake' : ''}`}
        >
          <div
            ref={setNodeRef}
            onMouseMove={handleDockMouseMove}
            onMouseLeave={handleDockMouseLeave}
            style={
              isMobile
                ? undefined
                : { gap: 'var(--dock-section-gap)', padding: 'var(--dock-pad)' }
            }
            className={`relative flex items-center transition-colors duration-200 ${
              isMobile ? 'w-full gap-2.5 px-2.5 py-2' : 'w-fit max-w-full'
            }`}
          >
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 z-0 ${
                isDark
                  ? 'shadow-[0_14px_34px_rgba(0,0,0,0.34)]'
                  : 'shadow-[0_10px_28px_rgba(15,23,42,0.14)]'
              } ${isMobile ? 'rounded-2xl' : 'rounded-[var(--dock-radius,20px)]'}`}
            />
            <div
              ref={dockSurfaceRef}
              aria-hidden="true"
              className={`glass-dock pointer-events-none absolute inset-0 z-0 ${
                isMobile ? 'rounded-2xl' : 'rounded-[var(--dock-radius,20px)]'
              }`}
              style={{
                background: isDark
                  ? 'var(--widget-glass-dark-bg, linear-gradient(155deg, rgba(44, 44, 48, 0.56) 0%, rgba(22, 22, 26, 0.48) 100%))'
                  : 'var(--widget-glass-light-bg, linear-gradient(155deg, rgba(255, 255, 255, 0.68) 0%, rgba(255, 255, 255, 0.48) 100%))',
                backdropFilter: 'blur(30px) saturate(190%)',
                WebkitBackdropFilter: 'blur(30px) saturate(190%)',
                border: 'none',
                boxShadow: 'none',
              }}
            />
          {(dock.length > 0 || showDockInsertSlot) && (
            <div
              id="dock-items-list"
              style={
                {
                  '--dock-step': isMobile
                    ? 'calc(var(--dock-item-size) + 0.625rem)'
                    : 'calc(var(--dock-item-size) + var(--dock-gap))',
                  ...(isMobile ? undefined : { gap: 'var(--dock-gap)' }),
                } as React.CSSProperties
              }
              className={`relative z-10 flex items-center ${
                isMobile ? 'min-w-0 flex-1 overflow-x-auto gap-2.5 py-0.5' : ''
              }`}
            >
              {reorderTargetIndex !== null && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 left-0 z-0"
                  style={{
                    transform: `translateX(calc(var(--dock-step) * ${reorderTargetIndex}))`,
                    transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                >
                  <DockInsertSlot style={itemBoxStyle} />
                </div>
              )}
              {dock.map((item, idx) => {
                let shiftSteps: -1 | 0 | 1 = 0;
                if (
                  draggingDockIndex !== -1 &&
                  reorderTargetIndex !== null &&
                  idx !== draggingDockIndex
                ) {
                  if (
                    draggingDockIndex < reorderTargetIndex &&
                    idx > draggingDockIndex &&
                    idx <= reorderTargetIndex
                  ) {
                    shiftSteps = -1;
                  } else if (
                    draggingDockIndex > reorderTargetIndex &&
                    idx >= reorderTargetIndex &&
                    idx < draggingDockIndex
                  ) {
                    shiftSteps = 1;
                  }
                }
                return (
                  <React.Fragment key={item.id}>
                    {effectiveInsertIndex === idx && (
                      <DockInsertSlot style={itemBoxStyle} />
                    )}
                    <DraggableDockTile
                      item={item}
                      editMode={editMode}
                      isDark={isDark}
                      showTooltip={canMagnify}
                      hiddenFolder={hiddenFolderId === item.id && !folderClosing}
                      revealingFolder={hiddenFolderId === item.id && folderClosing}
                      shiftSteps={shiftSteps}
                      animateShift={draggingDockIndex !== -1}
                      onSetEditMode={onSetEditMode}
                      onOpenFolder={onOpenFolder}
                      onEditBookmark={onEditBookmark}
                      onOpenItemMenu={onOpenItemMenu}
                      onRemove={removeDockItemWithUndo}
                      onRegisterSlot={registerMagnifySlot}
                      onRegisterContent={registerMagnifyContent}
                    />
                  </React.Fragment>
                );
              })}
              {effectiveInsertIndex === dock.length && (
                <DockInsertSlot style={itemBoxStyle} />
              )}
              {!isMobile && (
                <span
                  className={`pointer-events-none absolute top-[30%] h-[40%] w-px ${
                    isDark ? 'bg-white/24' : 'bg-black/14'
                  }`}
                  style={{ right: 'var(--dock-divider-offset)' }}
                />
              )}
            </div>
          )}

          {isMobile && (dock.length > 0 || showDockInsertSlot) && (
            <span className={`h-5 w-px shrink-0 ${isDark ? 'bg-white/24' : 'bg-black/14'}`} />
          )}

          <div className="relative z-10 flex items-center shrink-0">
            <div
              style={isMobile ? undefined : { gap: 'var(--dock-sys-gap)' }}
              className={`flex items-center shrink-0 ${isMobile ? 'gap-2' : ''}`}
            >
              <div
                ref={addSlotRef}
                className="group/dock-item relative shrink-0 w-[var(--dock-item-size)] h-[var(--dock-item-size)]"
              >
                {canMagnify && !hiddenAppLibraryIcon && (
                  <DockTooltip label={t.appLibraryTitle} />
                )}
                <div
                  ref={addContentRef}
                  className="absolute bottom-0 left-0 h-full w-full"
                >
                  <button
                    ref={addButtonSquircleRef}
                    type="button"
                    data-app-library-origin="dock"
                    onClick={(e) =>
                      onOpenAddModal(getElementOriginRect(e.currentTarget), 'dock')
                    }
                    aria-label={t.appLibraryTitle}
                    style={{
                      ...systemButtonAppearance.style,
                      color: systemButtonAppearance.iconColor,
                    }}
                    className={`mac-pressable relative flex h-full w-full items-center justify-center overflow-hidden rounded-[25.6%] cursor-pointer ${
                      hiddenAppLibraryIcon ? 'opacity-0 pointer-events-none' : ''
                    }`}
                  >
                    <svg viewBox="0 0 24 24" fill="currentColor" className="w-[44%] h-[44%]">
                      <rect x="3" y="3" width="7.6" height="7.6" rx="2.2" />
                      <rect x="13.4" y="3" width="7.6" height="7.6" rx="2.2" />
                      <rect x="3" y="13.4" width="7.6" height="7.6" rx="2.2" />
                      <rect x="13.4" y="13.4" width="3.2" height="3.2" rx="1" fillOpacity="0.78" />
                      <rect x="17.8" y="13.4" width="3.2" height="3.2" rx="1" fillOpacity="0.78" />
                      <rect x="13.4" y="17.8" width="3.2" height="3.2" rx="1" fillOpacity="0.78" />
                      <rect x="17.8" y="17.8" width="3.2" height="3.2" rx="1" fillOpacity="0.78" />
                    </svg>
                    {systemButtonAppearance.overlayRingShadow && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-[25.6%]"
                        style={{ boxShadow: systemButtonAppearance.overlayRingShadow }}
                      />
                    )}
                  </button>
                </div>
              </div>

              <div
                ref={settingsSlotRef}
                className="group/dock-item relative shrink-0 w-[var(--dock-item-size)] h-[var(--dock-item-size)]"
              >
                {canMagnify && <DockTooltip label={t.settings} />}
                <div
                  ref={settingsContentRef}
                  className="absolute bottom-0 left-0 h-full w-full"
                >
                  <button
                    ref={settingsButtonSquircleRef}
                    type="button"
                    onClick={onOpenSettings}
                    aria-label={t.settings}
                    style={settingsButtonStyle}
                    className="mac-pressable relative flex h-full w-full items-center justify-center overflow-hidden rounded-[25.6%] cursor-pointer"
                  >
                    {accountDisplay.mode === 'account' ? (
                      <AccountAvatar
                        src={accountDisplay.avatarUrl}
                        alt={accountDisplay.displayName || t.settings}
                        isDark={isDark}
                        imgStyle={iconAppearance.getMediaStyle(true)}
                        fallback={
                          <span
                            style={accountFallbackStyle}
                            className="flex h-full w-full items-center justify-center"
                            aria-hidden="true"
                          >
                            <svg
                              viewBox="0 0 200 200"
                              className="h-[58%] w-[58%] drop-shadow-[0_1px_1px_rgba(0,0,0,0.14)]"
                              aria-hidden="true"
                            >
                              <text
                                x="50%"
                                y="53%"
                                dominantBaseline="middle"
                                textAnchor="middle"
                                fill={iconAppearance.letterFill}
                                fontSize="108"
                                fontWeight="500"
                                fontFamily={MAC_ROUNDED_FONT}
                              >
                                {accountDisplay.initial}
                              </text>
                            </svg>
                          </span>
                        }
                      />
                    ) : accountDisplay.mode === 'pending' ? (
                      <AccountAvatarSkeleton isDark={isDark} />
                    ) : (
                      <svg viewBox="0 0 24 24" fill="currentColor" className="w-[42%] h-[42%]">
                        <circle cx="5" cy="5" r="2.1" />
                        <circle cx="12" cy="5" r="2.1" />
                        <circle cx="19" cy="5" r="2.1" />
                        <circle cx="5" cy="12" r="2.1" />
                        <circle cx="12" cy="12" r="2.1" />
                        <circle cx="19" cy="12" r="2.1" />
                        <circle cx="5" cy="19" r="2.1" />
                        <circle cx="12" cy="19" r="2.1" />
                        <circle cx="19" cy="19" r="2.1" />
                      </svg>
                    )}
                    {systemButtonAppearance.overlayRingShadow && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-[25.6%]"
                        style={{ boxShadow: systemButtonAppearance.overlayRingShadow }}
                      />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {retainedMinimized.length > 0 && (
              <>
                <span
                  ref={minSeparatorRef}
                  aria-hidden="true"
                  style={
                    isMobile
                      ? undefined
                      : { height: `${Math.max(16, Math.round(effectiveDockItemSize * 0.48))}px` }
                  }
                  className={`w-0 opacity-0 shrink-0 ${isMobile ? 'h-6' : ''} ${
                    isDark ? 'bg-white/24' : 'bg-black/14'
                  }`}
                />
                {retainedMinimized.map(({ win, exiting }) => (
                  <DockMinimizedTile
                    key={win.id}
                    win={win}
                    exiting={exiting}
                    showTooltip={canMagnify}
                    minimizedSlotRefs={minimizedSlotRefs}
                    onRestoreMinimizedWindow={onRestoreMinimizedWindow}
                    onRegisterSlot={registerMagnifySlot}
                    onRegisterContent={registerMagnifyContent}
                  />
                ))}
              </>
            )}
          </div>
          </div>
        </div>
      </div>
    </div>
  );
};
