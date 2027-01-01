import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { LayoutGrid, Minus, Plus, Trash2 } from 'lucide-react';
import { GRID_COLS, GRID_ROWS } from '../../engine/grid';
import type { Screen, ScreenItem } from '../../types';
import { useT } from '../../i18n';
import { useGridMetrics } from '../../hooks/useGridMetrics';
import { useSystemDark } from '../../hooks/useSystemDark';
import { getMacWidgetRadiusPx, useSquircle } from '../../hooks/useSquircle';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import { WidgetErrorBoundary } from '../ui/WidgetErrorBoundary';
import { ScreenIdContext } from './app/useScreenPager';
import {
  getStackSupportedSizes,
  getWidgetSupportedSizes,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
} from '../widgets/widgetTheme';
import { removeScreenItemWithUndo } from '../../utils/undoableDesktop';
import {
  DESKTOP_HOVER_TOOLTIP_DWELL_MS,
  DESKTOP_HOVER_TOOLTIP_IDLE_MS,
  DesktopIconHoverTooltipContext,
  resolveDesktopItemLabel,
} from '../../utils/desktopItemLabel';

function computeGridJiggleDelay(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) {
    h = (h * 31 + id.charCodeAt(i)) | 0;
  }
  return `${-((Math.abs(h) % 12) * 0.024).toFixed(3)}s`;
}

interface DraggableItemProps {
  screenId: string;
  item: ScreenItem;
  displayItem: ScreenItem;
  cellSize: number;
  gap: number;
  editMode: boolean;
  showIconLabels: boolean;
  systemDark: boolean;
  isLayoutAnimating: boolean;
  isEditingTarget?: boolean;
  isMergeTarget: boolean;
  isStackMergeTarget: boolean;
  isRightDragSource: boolean;
  isHiddenByMorph?: boolean;
  stackDropHint: string;
  removeLabel: string;
  resizeHandleLabel: string;
  resizeNoSpaceMessage: string;
  renderWidget: (item: ScreenItem, screenId: string) => React.ReactNode;
  onRemoveItem: (itemId: string) => void;
  onEnterEditMode: () => void;
  onEditWidget?: (screenId: string, item: ScreenItem) => void;
  onResizeItem?: (screenId: string, itemId: string, w: number, h: number) => boolean;
  onOpenWidgetMenu?: (screenId: string, item: ScreenItem, x: number, y: number) => void;
  onOpenIconMenu?: (screenId: string, item: ScreenItem, x: number, y: number) => void;
}

const DraggableGridItem: React.FC<DraggableItemProps> = React.memo(({
  screenId,
  item,
  displayItem,
  cellSize,
  gap,
  editMode,
  showIconLabels,
  systemDark,
  isLayoutAnimating,
  isEditingTarget = false,
  isMergeTarget,
  isStackMergeTarget,
  isRightDragSource,
  isHiddenByMorph = false,
  stackDropHint,
  removeLabel,
  resizeHandleLabel,
  resizeNoSpaceMessage,
  renderWidget,
  onRemoveItem,
  onEnterEditMode,
  onEditWidget,
  onResizeItem,
  onOpenWidgetMenu,
  onOpenIconMenu,
}) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: item.id,
    data: { kind: 'grid-item', screenId, item },
  });

  const rootCardRef = useRef<HTMLDivElement | null>(null);
  const editTapStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const [isResizing, setIsResizing] = useState(false);

  const displayPosition = displayItem.position;

  const step = cellSize + gap;
  const width = displayPosition.w * cellSize + (displayPosition.w - 1) * gap;
  const height = displayPosition.h * cellSize + (displayPosition.h - 1) * gap;

  const baseLeft = displayPosition.x * step;
  const baseTop = displayPosition.y * step;

  const prevDraggingRef = useRef(isDragging);
  const justDropped = prevDraggingRef.current && !isDragging;
  useLayoutEffect(() => {
    prevDraggingRef.current = isDragging;
  }, [isDragging]);

  const t = useT();
  const isSmallIcon = item.data.type === 'bookmark' || item.data.type === 'folder';
  const isStack = item.data.type === 'stack';
  const hoverTooltipLabel = useMemo(() => {
    if (showIconLabels || editMode || isDragging || isResizing) return undefined;
    const label = resolveDesktopItemLabel(displayItem.data, t);
    return label || undefined;
  }, [displayItem.data, editMode, isDragging, isResizing, showIconLabels, t]);

  const sizeOptions = useMemo(() => {
    if (isSmallIcon) return [];
    return item.data.type === 'stack'
      ? getStackSupportedSizes(item.data.items)
      : getWidgetSupportedSizes(item.data.type);
  }, [isSmallIcon, item.data]);

  const contentSquircleRef = useSquircle<HTMLDivElement>(null, {
    radius: getMacWidgetRadiusPx,
    enabled: !isSmallIcon && !isStack,
    target: 'first-child',
  });

  const overlayBorder = isStackMergeTarget
    ? { width: 3, color: '#007aff' }
    : isEditingTarget
    ? { width: 2, color: systemDark ? '#0a84ff' : '#007aff' }
    : { width: 1, color: 'rgba(255, 255, 255, 0.24)' };

  const borderOverlayRef = useSquircle<HTMLDivElement>(null, {
    radius: getMacWidgetRadiusPx,
    enabled: !isSmallIcon && (!isStack || isStackMergeTarget || isEditingTarget),
    border: overlayBorder,
  });

  const handleResizePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 || !onResizeItem || sizeOptions.length <= 1) return;
      e.stopPropagation();
      e.preventDefault();

      const cardEl = rootCardRef.current;
      if (!cardEl) return;
      let originRect = cardEl.getBoundingClientRect();
      let appliedW = item.position.w;
      let appliedH = item.position.h;
      let lastWarnAt = 0;
      const pointerId = e.pointerId;
      setIsResizing(true);

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId || step <= 0) return;
        const spanX = ev.clientX - originRect.left;
        const spanY = ev.clientY - originRect.top;
        const rawCols = Math.max(0.55, (spanX + gap) / step);
        const rawRows = Math.max(0.55, (spanY + gap) / step);

        let best = sizeOptions[0];
        let bestDist = Infinity;
        for (const opt of sizeOptions) {
          const dist = Math.hypot(rawCols - opt.w, rawRows - opt.h);
          if (dist < bestDist) {
            bestDist = dist;
            best = opt;
          }
        }

        if (!best || (best.w === appliedW && best.h === appliedH)) return;
        // 加入轻微跨格滞回，避免在两个尺寸分界线上来回闪烁
        const curDist = Math.hypot(rawCols - appliedW, rawRows - appliedH);
        if (curDist - bestDist < 0.14) return;

        const ok = onResizeItem(screenId, item.id, best.w, best.h);
        if (ok !== false) {
          appliedW = best.w;
          appliedH = best.h;
          requestAnimationFrame(() => {
            if (rootCardRef.current) {
              originRect = rootCardRef.current.getBoundingClientRect();
            }
          });
        } else {
          const now = Date.now();
          if (now - lastWarnAt > 1600) {
            lastWarnAt = now;
            useToastStore.getState().showToast({
              message: resizeNoSpaceMessage,
              variant: 'error',
              durationMs: 2200,
            });
          }
        }
      };

      const onEnd = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
        setIsResizing(false);
      };

      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    },
    [gap, item.id, item.position.h, item.position.w, onResizeItem, resizeNoSpaceMessage, screenId, sizeOptions, step]
  );

  const promoteOuterLayer =
    !isDragging && (editMode || isLayoutAnimating || isResizing);

  const style: React.CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: `${width}px`,
    height: `${height}px`,
    transform: `translate3d(${baseLeft}px, ${baseTop}px, 0)`,
    transition:
      isDragging || justDropped
        ? 'none'
        : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), width 200ms cubic-bezier(0.22, 1, 0.36, 1), height 200ms cubic-bezier(0.22, 1, 0.36, 1)',
    willChange: promoteOuterLayer ? 'transform' : 'auto',
    opacity: isDragging ? 0 : isRightDragSource ? 0.45 : 1,
    pointerEvents: isDragging ? 'none' : undefined,
    zIndex: isMergeTarget || isResizing || isEditingTarget ? 30 : 10,
  };

  const jiggleClass = isSmallIcon
    ? 'edit-jiggle-bookmark'
    : displayPosition.w >= 4 && displayPosition.h >= 4
    ? 'edit-jiggle-widget-lg'
    : displayPosition.w >= 4
    ? 'edit-jiggle-widget'
    : 'edit-jiggle-widget-sm';

  const shouldJiggle =
    editMode &&
    !isDragging &&
    !isResizing &&
    !isEditingTarget &&
    !isStackMergeTarget &&
    !isMergeTarget;

  return (
    <div ref={rootCardRef} style={style} className={MAC_WIDGET_RADIUS_CLASS}>
      <div
        ref={setNodeRef}
        data-draggable-grid-item="true"
        data-small-icon-item={isSmallIcon ? 'true' : undefined}
        data-item-id={item.id}
        data-tooltip={!isSmallIcon ? hoverTooltipLabel : undefined}
        data-tooltip-follow={!isSmallIcon && hoverTooltipLabel ? 'cursor' : undefined}
        data-tooltip-dwell-ms={
          !isSmallIcon && hoverTooltipLabel ? String(DESKTOP_HOVER_TOOLTIP_DWELL_MS) : undefined
        }
        data-tooltip-idle-ms={
          !isSmallIcon && hoverTooltipLabel ? String(DESKTOP_HOVER_TOOLTIP_IDLE_MS) : undefined
        }
        {...attributes}
        {...listeners}
        onPointerDownCapture={(e) => {
          editTapStartRef.current = null;
          if (!editMode || isSmallIcon || e.button !== 0) return;
          const target = e.target as HTMLElement | null;
          if (
            target?.closest('[data-widget-editmode-button]') ||
            target?.closest('[data-widget-resize-handle]')
          ) {
            return;
          }
          editTapStartRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
        }}
        onPointerUpCapture={(e) => {
          const start = editTapStartRef.current;
          editTapStartRef.current = null;
          if (!start || start.pointerId !== e.pointerId || e.button !== 0) return;
          if (!editMode || isSmallIcon || isDragging || isResizing || !onEditWidget) return;
          if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) {
            onEditWidget(screenId, item);
          }
        }}
        onContextMenu={(e) => {
          if (isSmallIcon) {
            const target = e.target as HTMLElement | null;
            if (!target?.closest('[data-icon-hitbox="true"]')) {
              return;
            }
            e.preventDefault();
            e.stopPropagation();
            if (onOpenIconMenu) {
              onOpenIconMenu(screenId, item, e.clientX, e.clientY);
            } else {
              onEnterEditMode();
            }
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          if (onOpenWidgetMenu) {
            onOpenWidgetMenu(screenId, item, e.clientX, e.clientY);
          } else {
            onEnterEditMode();
          }
        }}
        className={`h-full w-full rounded-[inherit] ${
          editMode && !isSmallIcon ? 'cursor-pointer' : ''
        }`}
      >
        <div
          style={{
            transform: isStackMergeTarget
              ? 'scale(1.03)'
              : isMergeTarget
              ? 'scale(1.14)'
              : isEditingTarget
              ? 'scale(1.015)'
              : 'scale(1)',
            transition: isHiddenByMorph
              ? 'none'
              : isMergeTarget || isStackMergeTarget
              ? 'transform 280ms cubic-bezier(0.34, 1.56, 0.64, 1)'
              : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
            transformOrigin: 'center center',
            willChange:
              isMergeTarget || isStackMergeTarget || isEditingTarget
                ? 'transform'
                : 'auto',
          }}
          className={`relative h-full w-full rounded-[inherit] ${
            isHiddenByMorph ? 'opacity-0 pointer-events-none' : ''
          }`}
        >
        <div
          style={shouldJiggle ? { animationDelay: computeGridJiggleDelay(item.id) } : undefined}
          className={`relative h-full w-full rounded-[inherit] ${
            shouldJiggle ? jiggleClass : ''
          }`}
        >
          {!isSmallIcon && (!isStack || isStackMergeTarget || isEditingTarget) && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 rounded-[inherit] transition-shadow duration-150 ${
                isStackMergeTarget
                  ? 'shadow-[0_14px_30px_rgba(0,122,255,0.30)]'
                  : isEditingTarget
                  ? 'shadow-[0_16px_36px_rgba(0,122,255,0.26)]'
                  : 'shadow-[0_12px_26px_rgba(15,23,42,0.16)]'
              }`}
            />
          )}
          <div
            ref={contentSquircleRef}
            className={`relative z-10 h-full w-full rounded-[inherit] ${
              editMode && !isSmallIcon ? 'pointer-events-none' : ''
            }`}
          >
            <DesktopIconHoverTooltipContext.Provider value={isSmallIcon ? hoverTooltipLabel : undefined}>
              <WidgetErrorBoundary resetKey={item.id}>
                {renderWidget(displayItem, screenId)}
              </WidgetErrorBoundary>
            </DesktopIconHoverTooltipContext.Provider>
          </div>

          {!isSmallIcon && (
            <div
              ref={borderOverlayRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20"
            />
          )}

          {isStackMergeTarget && (
            <div className="pointer-events-none absolute inset-x-0 -bottom-2.5 z-40 flex justify-center">
              <span className="rounded-full bg-[#007aff] px-2.5 py-0.5 text-[11px] font-semibold leading-tight text-white shadow-[0_4px_12px_rgba(0,122,255,0.4)] whitespace-nowrap">
                {stackDropHint}
              </span>
            </div>
          )}

          {editMode && !isDragging && (
            <button
              type="button"
              data-widget-editmode-button="true"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onRemoveItem(item.id);
              }}
              style={
                isSmallIcon
                  ? {
                      left: 'calc(50% - var(--icon-size, 56px) / 2 - 7px)',
                      top: showIconLabels
                        ? 'calc(50% - var(--icon-size, 56px) / 2 - (var(--icon-label-gap, 5px) + 16px) / 2 - 7px)'
                        : 'calc(50% - var(--icon-size, 56px) / 2 - 7px)',
                    }
                  : undefined
              }
              className={`absolute z-30 flex items-center justify-center rounded-full shadow-[0_3px_10px_rgba(0,0,0,0.24),inset_0_0.5px_0_rgba(255,255,255,0.55)] active:scale-90 transition cursor-pointer ${
                isSmallIcon ? 'h-[21px] w-[21px]' : '-left-2.5 -top-2.5 h-[24px] w-[24px]'
              } ${
                systemDark
                  ? 'bg-[#3a3a3c] text-white/92 ring-1 ring-white/18 hover:bg-[#ff453a] hover:text-white'
                  : 'bg-[#e5e5ea] text-[#1c1c1e] ring-1 ring-black/10 hover:bg-[#ff3b30] hover:text-white'
              }`}
              aria-label={removeLabel}
              title={removeLabel}
            >
              <Minus className={isSmallIcon ? 'h-3 w-3 stroke-[2.8]' : 'h-3.5 w-3.5 stroke-[2.8]'} />
            </button>
          )}

          {editMode && !isDragging && !isSmallIcon && sizeOptions.length > 1 && onResizeItem && (
            <button
              type="button"
              data-widget-editmode-button="true"
              data-widget-resize-handle="true"
              onPointerDown={handleResizePointerDown}
              onClick={(e) => e.stopPropagation()}
              aria-label={resizeHandleLabel}
              title={resizeHandleLabel}
              className={`group/resize absolute -bottom-[7px] -right-[7px] z-30 flex h-[28px] w-[28px] items-center justify-center cursor-nwse-resize focus:outline-none transition-transform duration-150 ${
                isResizing ? 'scale-110' : 'hover:scale-108'
              }`}
            >
              <svg
                viewBox="0 0 28 28"
                className="h-full w-full overflow-visible drop-shadow-[0_2px_5px_rgba(0,0,0,0.38)]"
                aria-hidden="true"
              >
                <path
                  d="M 23.5 9.5 A 14 14 0 0 1 9.5 23.5"
                  fill="none"
                  stroke={systemDark ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.28)'}
                  strokeWidth="6.2"
                  strokeLinecap="round"
                />
                <path
                  d="M 23.5 9.5 A 14 14 0 0 1 9.5 23.5"
                  fill="none"
                  stroke={
                    isResizing
                      ? systemDark
                        ? '#0a84ff'
                        : '#007aff'
                      : systemDark
                      ? 'rgba(255,255,255,0.94)'
                      : '#ffffff'
                  }
                  strokeWidth="4.4"
                  strokeLinecap="round"
                  className="transition-colors duration-150 group-hover/resize:stroke-[#0a84ff]"
                />
              </svg>
            </button>
          )}
        </div>
        </div>
      </div>
    </div>
  );
});

interface ScreenGridProps {
  screen: Screen;
  previewLayout: ScreenItem[] | null;
  editingItemId?: string | null;
  mergeTargetId: string | null;
  mergeTargetKind?: 'folder' | 'stack' | null;
  rightDragSourceId?: string | null;
  hiddenItemId?: string | null;
  editMode: boolean;
  canDeleteScreen?: boolean;
  onSetEditMode: (active: boolean) => void;
  onAddWidget?: () => void;
  onDeleteScreen?: (screenId: string) => void;
  onEditWidget?: (screenId: string, item: ScreenItem) => void;
  onResizeItem?: (screenId: string, itemId: string, w: number, h: number) => boolean;
  onOpenWidgetMenu?: (screenId: string, item: ScreenItem, x: number, y: number) => void;
  onOpenIconMenu?: (screenId: string, item: ScreenItem, x: number, y: number) => void;
  renderWidget: (item: ScreenItem, screenId: string) => React.ReactNode;
}

export const ScreenGrid: React.FC<ScreenGridProps> = React.memo(({
  screen,
  previewLayout,
  editingItemId = null,
  mergeTargetId,
  mergeTargetKind = null,
  rightDragSourceId = null,
  hiddenItemId = null,
  editMode,
  canDeleteScreen = false,
  onSetEditMode,
  onAddWidget,
  onDeleteScreen,
  onEditWidget,
  onResizeItem,
  onOpenWidgetMenu,
  onOpenIconMenu,
  renderWidget,
}) => {
  const { cellSize, gap, topInset, gridBottomOffset } = useGridMetrics();
  const systemDark = useSystemDark();
  const showIconLabels = useAppStore((s) => s.settings.showIconLabels !== false);
  const t = useT();

  const { setNodeRef: setGridDropRef } = useDroppable({
    id: `screen-drop-${screen.id}`,
    data: { kind: 'screen', screenId: screen.id },
  });

  const totalW = GRID_COLS * cellSize + (GRID_COLS - 1) * gap;
  const totalH = GRID_ROWS * cellSize + (GRID_ROWS - 1) * gap;

  const previewMap = useMemo(
    () => new Map((previewLayout ?? screen.layout).map((it) => [it.id, it])),
    [previewLayout, screen.layout]
  );

  const handleRemoveItem = useCallback(
    (itemId: string) => removeScreenItemWithUndo(screen.id, itemId),
    [screen.id]
  );

  const handleEnterEditMode = useCallback(() => {
    onSetEditMode(true);
  }, [onSetEditMode]);

  const hasPreviewLayout = previewLayout !== null;

  return (
    <ScreenIdContext.Provider value={screen.id}>
    <div
      ref={setGridDropRef}
      data-screen-background="true"
      className="relative flex h-full w-full items-end justify-center"
      style={{ paddingTop: `${topInset}px`, paddingBottom: `${gridBottomOffset}px` }}
    >
      <div
        id={`screen-grid-${screen.id}`}
        className="relative"
        style={{ width: `${totalW}px`, height: `${totalH}px` }}
      >
        {screen.layout.length === 0 && (
          <div
            style={{ fontFamily: MAC_SYSTEM_FONT }}
            className="absolute inset-0 flex items-center justify-center"
          >
            <div
              onMouseDown={(e) => e.stopPropagation()}
              style={{
                backgroundColor: systemDark ? '#1c1c1e' : '#ffffff',
                boxShadow: systemDark
                  ? '0 20px 44px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.08)'
                  : '0 18px 40px rgba(15, 23, 42, 0.14), inset 0 0 0 1px rgba(0, 0, 0, 0.06)',
              }}
              className={`flex max-w-[340px] flex-col items-center rounded-[24px] border px-7 py-6 text-center select-none ${
                systemDark
                  ? 'border-white/15 text-white/92'
                  : 'border-black/[0.08] text-[#1c1c1e]'
              }`}
            >
              <div
                className={`mb-3 flex h-12 w-12 items-center justify-center rounded-2xl ${
                  systemDark ? 'bg-white/10 text-[#1ea5fc]' : 'bg-[#007aff]/12 text-[#007aff]'
                }`}
              >
                <LayoutGrid className="h-6 w-6" />
              </div>
              <h3 className="text-[15px] font-semibold tracking-[-0.01em]">
                {t.emptyScreenTitle}
              </h3>
              <p
                className={`mt-1.5 text-[12.5px] leading-relaxed ${
                  systemDark ? 'text-white/60' : 'text-[#6c6c70]'
                }`}
              >
                {t.emptyScreenDesc}
              </p>
              <div className="mt-4 flex items-center gap-2">
                {onAddWidget && (
                  <button
                    type="button"
                    onClick={onAddWidget}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-semibold text-white transition active:scale-95 cursor-pointer ${
                      systemDark
                        ? 'bg-[#0a84ff] hover:bg-[#409cff]'
                        : 'bg-[#007aff] hover:bg-[#007aff]'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                    <span>{t.addWidget}</span>
                  </button>
                )}
                {canDeleteScreen && onDeleteScreen && (
                  <button
                    type="button"
                    onClick={() => onDeleteScreen(screen.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition active:scale-95 cursor-pointer ${
                      systemDark
                        ? 'bg-white/10 text-[#ff6961] hover:bg-[#ff453a]/20'
                        : 'bg-black/[0.06] text-[#ff3b30] hover:bg-[#ff3b30]/12'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t.emptyScreenDelete}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
        {screen.layout.map((item) => (
          <DraggableGridItem
            key={item.id}
            screenId={screen.id}
            item={item}
            displayItem={previewMap.get(item.id) ?? item}
            cellSize={cellSize}
            gap={gap}
            editMode={editMode}
            showIconLabels={showIconLabels}
            systemDark={systemDark}
            isLayoutAnimating={hasPreviewLayout}
            isEditingTarget={editingItemId === item.id}
            isMergeTarget={mergeTargetId === item.id}
            isStackMergeTarget={mergeTargetId === item.id && mergeTargetKind === 'stack'}
            isRightDragSource={rightDragSourceId === item.id}
            isHiddenByMorph={hiddenItemId === item.id}
            stackDropHint={t.stackDropHint}
            removeLabel={t.widgetRemove}
            resizeHandleLabel={t.widgetResizeHandleLabel}
            resizeNoSpaceMessage={t.widgetResizeNoSpace}
            renderWidget={renderWidget}
            onRemoveItem={handleRemoveItem}
            onEnterEditMode={handleEnterEditMode}
            onEditWidget={onEditWidget}
            onResizeItem={onResizeItem}
            onOpenWidgetMenu={onOpenWidgetMenu}
            onOpenIconMenu={onOpenIconMenu}
          />
        ))}
      </div>
    </div>
    </ScreenIdContext.Provider>
  );
});
