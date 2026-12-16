import React, { useCallback, useMemo } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { X } from 'lucide-react';
import { GRID_COLS, GRID_ROWS } from '../../engine/grid';
import type { Screen, ScreenItem } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useGridMetrics } from '../../hooks/useGridMetrics';
import { WidgetErrorBoundary } from '../ui/WidgetErrorBoundary';

interface DraggableItemProps {
  screenId: string;
  item: ScreenItem;
  displayItem: ScreenItem;
  cellSize: number;
  gap: number;
  editMode: boolean;
  isMergeTarget: boolean;
  renderWidget: (item: ScreenItem) => React.ReactNode;
  onRemoveItem: (itemId: string) => void;
  onEnterEditMode: () => void;
}

const DraggableGridItem: React.FC<DraggableItemProps> = React.memo(({
  screenId,
  item,
  displayItem,
  cellSize,
  gap,
  editMode,
  isMergeTarget,
  renderWidget,
  onRemoveItem,
  onEnterEditMode,
}) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: item.id,
    data: { kind: 'grid-item', screenId, item },
    disabled: editMode,
  });

  const displayPosition = displayItem.position;

  const step = cellSize + gap;
  const width = displayPosition.w * cellSize + (displayPosition.w - 1) * gap;
  const height = displayPosition.h * cellSize + (displayPosition.h - 1) * gap;

  const baseLeft = (isDragging ? item.position.x : displayPosition.x) * step;
  const baseTop = (isDragging ? item.position.y : displayPosition.y) * step;

  const isSmallIcon = item.data.type === 'bookmark' || item.data.type === 'folder';

  const style: React.CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: `${width}px`,
    height: `${height}px`,
    transform: `translate3d(${baseLeft}px, ${baseTop}px, 0)`,
    transition: isDragging
      ? 'none'
      : 'transform 200ms cubic-bezier(0.2, 0.85, 0.25, 1), width 200ms ease, height 200ms ease',
    willChange: isDragging ? 'auto' : 'transform',
    opacity: isDragging ? 0 : 1,
    pointerEvents: isDragging ? 'none' : undefined,
    zIndex: isMergeTarget ? 30 : 10,
  };

  return (
    <div style={style} className="rounded-[3vmin]">
      <div
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        onContextMenu={(e) => {
          if (isSmallIcon) {
            const target = e.target as HTMLElement | null;
            if (!target?.closest('[data-icon-hitbox="true"]')) {
              return;
            }
          }
          e.preventDefault();
          e.stopPropagation();
          onEnterEditMode();
        }}
        className="h-full w-full rounded-[inherit]"
      >
        <div
          className={`relative h-full w-full rounded-[inherit] transition-transform duration-150 ${
            isMergeTarget ? 'scale-105' : ''
          } ${
            editMode && !isDragging
              ? isSmallIcon
                ? 'edit-jiggle-bookmark'
                : 'edit-jiggle-widget'
              : ''
          }`}
        >
          <div className="relative h-full w-full rounded-[inherit]">
            <WidgetErrorBoundary resetKey={item.id}>
              {renderWidget(displayItem)}
            </WidgetErrorBoundary>
          </div>

          {/* Exact Tabrr remove button: 5vmin for widgets, 3vmin for bookmarks/folders */}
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
                      width: '3vmin',
                      height: '3vmin',
                      right: '24%',
                      top: '10%',
                    }
                  : {
                      width: '5vmin',
                      height: '5vmin',
                      right: '-2vmin',
                      top: '-1.8vmin',
                    }
              }
              className="absolute z-30 flex items-center justify-center rounded-full bg-[#f7f7f7] text-[#6946ff] shadow-md hover:bg-white transition cursor-pointer"
              aria-label="Remove"
            >
              <X className={isSmallIcon ? 'h-[55%] w-[55%] stroke-[2.6]' : 'h-[45%] w-[45%] stroke-[2.4]'} />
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
  editMode: boolean;
  onSetEditMode: (active: boolean) => void;
  onNavigateEdge?: (direction: 'prev' | 'next') => void;
  renderWidget: (item: ScreenItem) => React.ReactNode;
}

export const ScreenGrid: React.FC<ScreenGridProps> = React.memo(({
  screen,
  previewLayout,
  mergeTargetId,
  editMode,
  onSetEditMode,
  onNavigateEdge,
  renderWidget,
}) => {
  const { cellSize, gap } = useGridMetrics();
  const removeScreenItem = useAppStore((s) => s.removeScreenItem);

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
    (itemId: string) => removeScreenItem(screen.id, itemId),
    [removeScreenItem, screen.id]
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
            renderWidget={renderWidget}
            onRemoveItem={handleRemoveItem}
            onEnterEditMode={handleEnterEditMode}
          />
        ))}
      </div>
    </div>
  );
});
