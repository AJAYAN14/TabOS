import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import type { Screen, ScreenItem } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { WidgetErrorBoundary } from '../ui/WidgetErrorBoundary';

interface MobileScreenFlowProps {
  screen: Screen;
  hiddenItemId?: string | null;
  editMode: boolean;
  onSetEditMode: (active: boolean) => void;
  onOpenWidgetMenu?: (item: ScreenItem, x: number, y: number) => void;
  renderWidget: (item: ScreenItem) => React.ReactNode;
}

export const MobileScreenFlow: React.FC<MobileScreenFlowProps> = React.memo(
  ({ screen, hiddenItemId = null, editMode, onSetEditMode, onOpenWidgetMenu, renderWidget }) => {
    const removeScreenItem = useAppStore((s) => s.removeScreenItem);

    const orderedItems = useMemo(
      () =>
        [...screen.layout].sort((a, b) => {
          if (a.position.y !== b.position.y) return a.position.y - b.position.y;
          return a.position.x - b.position.x;
        }),
      [screen.layout]
    );

    return (
      <div className="h-full w-full overflow-y-auto px-4 pt-12 pb-28">
        <div className="mx-auto grid max-w-[520px] grid-cols-2 gap-3.5">
          {orderedItems.map((item) => {
            const isWide = item.position.w >= 2;
            const isTall = item.position.h >= 2;
            const isSmallIcon = item.data.type === 'bookmark' || item.data.type === 'folder';

            const spanClass = isWide ? 'col-span-2' : 'col-span-1';
            const heightClass = isWide
              ? isTall
                ? 'h-[260px]'
                : 'h-[136px]'
              : 'aspect-square';

            return (
              <div
                key={item.id}
                onContextMenu={(e) => {
                  if (isSmallIcon) {
                    const target = e.target as HTMLElement | null;
                    if (!target?.closest('[data-icon-hitbox="true"]')) {
                      return;
                    }
                    e.preventDefault();
                    e.stopPropagation();
                    onSetEditMode(true);
                    return;
                  }
                  e.preventDefault();
                  e.stopPropagation();
                  if (!editMode && onOpenWidgetMenu) {
                    onOpenWidgetMenu(item, e.clientX, e.clientY);
                  } else {
                    onSetEditMode(true);
                  }
                }}
                className={`relative rounded-[20px] ${spanClass} ${heightClass} ${
                  hiddenItemId === item.id ? 'opacity-0 pointer-events-none' : ''
                }`}
              >
                <div
                  className={`relative h-full w-full rounded-[inherit] ${
                    editMode
                      ? isSmallIcon
                        ? 'edit-jiggle-bookmark'
                        : 'edit-jiggle-widget'
                      : ''
                  }`}
                >
                  <WidgetErrorBoundary resetKey={item.id}>
                    {renderWidget(item)}
                  </WidgetErrorBoundary>

                  {editMode && (
                    <button
                      type="button"
                      data-widget-editmode-button="true"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeScreenItem(screen.id, item.id);
                      }}
                      className="absolute -right-1.5 -top-1.5 z-30 flex h-6 w-6 items-center justify-center rounded-full bg-white/92 text-[#1d1d1f] shadow-md ring-1 ring-black/8 backdrop-blur-md hover:bg-[#ff3b30] hover:text-white transition cursor-pointer"
                      aria-label="Remove"
                    >
                      <X className="h-3.5 w-3.5 stroke-[2.5]" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
);
