import React, { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { LayoutGrid, Minus, Plus, Trash2 } from 'lucide-react';
import { GRID_COLS, GRID_ROWS } from '../../engine/grid';
import type { Screen, ScreenItem } from '../../types';
import { useT } from '../../i18n';
import { useGridMetrics } from '../../hooks/useGridMetrics';
import { useSystemDark } from '../../hooks/useSystemDark';
import { getMacWidgetRadiusPx, useSquircle } from '../../hooks/useSquircle';
import { WidgetErrorBoundary } from '../ui/WidgetErrorBoundary';
import { MAC_SYSTEM_FONT, MAC_WIDGET_RADIUS_CLASS } from '../widgets/widgetTheme';
import { removeScreenItemWithUndo } from '../../utils/undoableDesktop';

interface DraggableItemProps {
  screenId: string;
  item: ScreenItem;
  displayItem: ScreenItem;
  cellSize: number;
  gap: number;
  editMode: boolean;
  isMergeTarget: boolean;
  isStackMergeTarget: boolean;
  isRightDragSource: boolean;
  isHiddenByMorph?: boolean;
  stackDropHint: string;
  renderWidget: (item: ScreenItem) => React.ReactNode;
  onRemoveItem: (itemId: string) => void;
  onEnterEditMode: () => void;
  onOpenWidgetMenu?: (item: ScreenItem, x: number, y: number) => void;
}

const DraggableGridItem: React.FC<DraggableItemProps> = React.memo(({
  screenId,
  item,
  displayItem,
  cellSize,
  gap,
  editMode,
  isMergeTarget,
  isStackMergeTarget,
  isRightDragSource,
  isHiddenByMorph = false,
  stackDropHint,
  renderWidget,
  onRemoveItem,
  onEnterEditMode,
  onOpenWidgetMenu,
}) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: item.id,
    data: { kind: 'grid-item', screenId, item },
  });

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

  const isSmallIcon = item.data.type === 'bookmark' || item.data.type === 'folder';
  const isStack = item.data.type === 'stack';

  const contentSquircleRef = useSquircle<HTMLDivElement>(null, {
    radius: getMacWidgetRadiusPx,
    enabled: !isSmallIcon && !isStack,
    target: 'first-child',
  });

  const overlayBorder = isStackMergeTarget
    ? { width: 3, color: '#007aff' }
    : { width: 1, color: 'rgba(255, 255, 255, 0.24)' };

  const borderOverlayRef = useSquircle<HTMLDivElement>(null, {
    radius: getMacWidgetRadiusPx,
    enabled: !isSmallIcon,
    border: overlayBorder,
  });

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
        : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), width 200ms ease, height 200ms ease',
    willChange: isDragging ? 'auto' : 'transform',
    opacity: isDragging ? 0 : isRightDragSource ? 0.45 : 1,
    pointerEvents: isDragging ? 'none' : undefined,
    zIndex: isMergeTarget ? 30 : 10,
  };

  return (
    <div style={style} className={MAC_WIDGET_RADIUS_CLASS}>
      <div
        ref={setNodeRef}
        data-draggable-grid-item="true"
        data-item-id={item.id}
        {...attributes}
        {...listeners}
        onContextMenu={(e) => {
          if (isSmallIcon) {
            const target = e.target as HTMLElement | null;
            if (!target?.closest('[data-icon-hitbox="true"]')) {
              return;
            }
            e.preventDefault();
            e.stopPropagation();
            onEnterEditMode();
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          if (!editMode && onOpenWidgetMenu) {
            onOpenWidgetMenu(item, e.clientX, e.clientY);
          } else {
            onEnterEditMode();
          }
        }}
        className="h-full w-full rounded-[inherit]"
      >
        <div
          className={`relative h-full w-full rounded-[inherit] ${
            isHiddenByMorph
              ? 'opacity-0 pointer-events-none transition-none'
              : 'transition-transform duration-150'
          } ${
            isStackMergeTarget
              ? 'scale-[1.03]'
              : isMergeTarget
              ? 'scale-105'
              : ''
          } ${
            editMode && !isDragging && !isStackMergeTarget
              ? isSmallIcon
                ? 'edit-jiggle-bookmark'
                : 'edit-jiggle-widget'
              : ''
          }`}
        >
          {!isSmallIcon && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 rounded-[inherit] transition-shadow duration-150 ${
                isStackMergeTarget
                  ? 'shadow-[0_14px_30px_rgba(0,122,255,0.30)]'
                  : 'shadow-[0_12px_26px_rgba(15,23,42,0.16)]'
              }`}
            />
          )}
          <div
            ref={contentSquircleRef}
            className="relative h-full w-full rounded-[inherit]"
          >
            <WidgetErrorBoundary resetKey={item.id}>
              {renderWidget(displayItem)}
            </WidgetErrorBoundary>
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
                      width: '2.8vmin',
                      height: '2.8vmin',
                      minWidth: '20px',
                      minHeight: '20px',
                      left: '22%',
                      top: '10%',
                    }
                  : {
                      width: '3.2vmin',
                      height: '3.2vmin',
                      minWidth: '24px',
                      minHeight: '24px',
                      left: '-0.9vmin',
                      top: '-0.9vmin',
                    }
              }
              className="absolute z-30 flex items-center justify-center rounded-full bg-[#e5e5ea]/90 text-[#1d1d1f] shadow-[0_3px_10px_rgba(0,0,0,0.22),inset_0_0.5px_0_rgba(255,255,255,0.65)] ring-1 ring-black/10 backdrop-blur-xl hover:bg-[#ff3b30] hover:text-white active:scale-90 transition cursor-pointer"
              aria-label="Remove"
            >
              <Minus className="h-[56%] w-[56%] stroke-[2.8]" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

interface ScreenGridProps {
  screen: Screen;
  previewLayout: ScreenItem[] | null;
  mergeTargetId: string | null;
  mergeTargetKind?: 'folder' | 'stack' | null;
  rightDragSourceId?: string | null;
  hiddenItemId?: string | null;
  editMode: boolean;
  canDeleteScreen?: boolean;
  onSetEditMode: (active: boolean) => void;
  onAddWidget?: () => void;
  onDeleteScreen?: (screenId: string) => void;
  onOpenWidgetMenu?: (item: ScreenItem, x: number, y: number) => void;
  onNavigateEdge?: (direction: 'prev' | 'next') => void;
  renderWidget: (item: ScreenItem) => React.ReactNode;
}

export const ScreenGrid: React.FC<ScreenGridProps> = React.memo(({
  screen,
  previewLayout,
  mergeTargetId,
  mergeTargetKind = null,
  rightDragSourceId = null,
  hiddenItemId = null,
  editMode,
  canDeleteScreen = false,
  onSetEditMode,
  onAddWidget,
  onDeleteScreen,
  onOpenWidgetMenu,
  onNavigateEdge,
  renderWidget,
}) => {
  const { cellSize, gap } = useGridMetrics();
  const systemDark = useSystemDark();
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

  const handleBackgroundMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.button !== 0 || editMode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const gridLeft = (rect.width - totalW) / 2;
    const gridRight = gridLeft + totalW;
    const clickX = e.clientX - rect.left;
    if (clickX < gridLeft - 12) {
      onNavigateEdge?.('prev');
    } else if (clickX > gridRight + 12) {
      onNavigateEdge?.('next');
    }
  };

  return (
    <div
      ref={setGridDropRef}
      onMouseDown={handleBackgroundMouseDown}
      className="relative flex h-full w-full items-center justify-center pt-[2%] pb-[7%]"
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
                backgroundColor: systemDark
                  ? 'rgba(28, 28, 34, 0.56)'
                  : 'rgba(255, 255, 255, 0.62)',
                backdropFilter: 'blur(26px) saturate(180%)',
                WebkitBackdropFilter: 'blur(26px) saturate(180%)',
                boxShadow: systemDark
                  ? '0 20px 44px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.14)'
                  : '0 18px 40px rgba(15, 23, 42, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.72)',
              }}
              className={`flex max-w-[340px] flex-col items-center rounded-[24px] border px-7 py-6 text-center select-none ${
                systemDark
                  ? 'border-white/15 text-white/92'
                  : 'border-black/[0.08] text-[#1d1d1f]'
              }`}
            >
              <div
                className={`mb-3 flex h-12 w-12 items-center justify-center rounded-2xl ${
                  systemDark ? 'bg-white/10 text-[#64b5ff]' : 'bg-[#007aff]/12 text-[#007aff]'
                }`}
              >
                <LayoutGrid className="h-6 w-6" />
              </div>
              <h3 className="text-[15px] font-semibold tracking-[-0.01em]">
                {t.emptyScreenTitle}
              </h3>
              <p
                className={`mt-1.5 text-[12.5px] leading-relaxed ${
                  systemDark ? 'text-white/60' : 'text-[#6e6e73]'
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
                        ? 'bg-[#0a84ff] hover:bg-[#1e90ff]'
                        : 'bg-[#007aff] hover:bg-[#0066d6]'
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
            isMergeTarget={mergeTargetId === item.id}
            isStackMergeTarget={mergeTargetId === item.id && mergeTargetKind === 'stack'}
            isRightDragSource={rightDragSourceId === item.id}
            isHiddenByMorph={hiddenItemId === item.id}
            stackDropHint={t.stackDropHint}
            renderWidget={renderWidget}
            onRemoveItem={handleRemoveItem}
            onEnterEditMode={handleEnterEditMode}
            onOpenWidgetMenu={onOpenWidgetMenu}
          />
        ))}
      </div>
    </div>
  );
});
