import React, { useMemo } from 'react';
import { LayoutGrid, Minus, Plus, Trash2 } from 'lucide-react';
import type { Screen, ScreenItem } from '../../types';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { WidgetErrorBoundary } from '../ui/WidgetErrorBoundary';
import { ScreenIdContext } from './app/useScreenPager';
import { MAC_SYSTEM_FONT, MAC_WIDGET_RADIUS_CLASS } from '../widgets/widgetTheme';
import { removeScreenItemWithUndo } from '../../utils/undoableDesktop';

interface MobileScreenFlowProps {
  screen: Screen;
  hiddenItemId?: string | null;
  editMode: boolean;
  canDeleteScreen?: boolean;
  onSetEditMode: (active: boolean) => void;
  onAddWidget?: () => void;
  onDeleteScreen?: (screenId: string) => void;
  onOpenWidgetMenu?: (screenId: string, item: ScreenItem, x: number, y: number) => void;
  onEditWidget?: (screenId: string, item: ScreenItem) => void;
  renderWidget: (item: ScreenItem, screenId: string) => React.ReactNode;
}

function computeMobileJiggleDelay(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) {
    h = (h * 31 + id.charCodeAt(i)) | 0;
  }
  return `${-((Math.abs(h) % 11) * 0.025).toFixed(3)}s`;
}

export const MobileScreenFlow: React.FC<MobileScreenFlowProps> = React.memo(
  ({
    screen,
    hiddenItemId = null,
    editMode,
    canDeleteScreen = false,
    onSetEditMode,
    onAddWidget,
    onDeleteScreen,
    onOpenWidgetMenu,
    onEditWidget,
    renderWidget,
  }) => {
    const t = useT();
    const systemDark = useSystemDark();

    const orderedItems = useMemo(
      () =>
        [...screen.layout].sort((a, b) => {
          if (a.position.y !== b.position.y) return a.position.y - b.position.y;
          return a.position.x - b.position.x;
        }),
      [screen.layout]
    );

    if (orderedItems.length === 0) {
      return (
        <div
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className="flex h-full w-full items-center justify-center px-6 pb-24"
        >
          <div
            style={{
              backgroundColor: systemDark ? '#1c1c1e' : '#ffffff',
            }}
            className={`flex w-full max-w-[320px] flex-col items-center rounded-[22px] border px-6 py-6 text-center shadow-lg ${
              systemDark
                ? 'border-white/15 text-white/92'
                : 'border-black/[0.08] text-[#1c1c1e]'
            }`}
          >
            <div
              className={`mb-3 flex h-11 w-11 items-center justify-center rounded-2xl ${
                systemDark ? 'bg-white/10 text-[#1ea5fc]' : 'bg-[#007aff]/12 text-[#007aff]'
              }`}
            >
              <LayoutGrid className="h-5 w-5" />
            </div>
            <h3 className="text-[15px] font-semibold">{t.emptyScreenTitle}</h3>
            <p
              className={`mt-1.5 text-[12.5px] leading-relaxed ${
                systemDark ? 'text-white/60' : 'text-[#6c6c70]'
              }`}
            >
              {t.emptyScreenDesc}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {onAddWidget && (
                <button
                  type="button"
                  onClick={onAddWidget}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-semibold text-white transition active:scale-95 cursor-pointer ${
                    systemDark ? 'bg-[#0a84ff]' : 'bg-[#007aff]'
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
                      ? 'bg-white/10 text-[#ff6961]'
                      : 'bg-black/[0.06] text-[#ff3b30]'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t.emptyScreenDelete}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <ScreenIdContext.Provider value={screen.id}>
      <div className="h-full w-full overflow-y-auto px-4 pt-12 pb-28">
        <div className="mx-auto grid max-w-[520px] grid-cols-2 gap-3.5">
          {orderedItems.map((item) => {
            const isWide = item.position.w >= 4;
            const isTall = item.position.h >= 4;
            const isSmallIcon = item.data.type === 'bookmark' || item.data.type === 'folder';

            const spanClass = isWide ? 'col-span-2' : 'col-span-1';
            const heightClass = isWide
              ? isTall
                ? 'h-[260px]'
                : 'h-[136px]'
              : 'aspect-square';

            const jiggleClass = isSmallIcon
              ? 'edit-jiggle-bookmark'
              : isWide && isTall
              ? 'edit-jiggle-widget-lg'
              : isWide
              ? 'edit-jiggle-widget'
              : 'edit-jiggle-widget-sm';

            return (
              <div
                key={item.id}
                onClick={(e) => {
                  if (!editMode || isSmallIcon || !onEditWidget) return;
                  const target = e.target as HTMLElement | null;
                  if (target?.closest('[data-widget-editmode-button]')) return;
                  onEditWidget(screen.id, item);
                }}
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
                  if (onOpenWidgetMenu) {
                    onOpenWidgetMenu(screen.id, item, e.clientX, e.clientY);
                  } else {
                    onSetEditMode(true);
                  }
                }}
                className={`relative ${MAC_WIDGET_RADIUS_CLASS} ${spanClass} ${heightClass} ${
                  hiddenItemId === item.id ? 'opacity-0 pointer-events-none' : ''
                } ${editMode && !isSmallIcon ? 'cursor-pointer' : ''}`}
              >
                <div
                  style={
                    editMode ? { animationDelay: computeMobileJiggleDelay(item.id) } : undefined
                  }
                  className={`relative h-full w-full rounded-[inherit] ${
                    editMode ? jiggleClass : ''
                  }`}
                >
                  <div className={`h-full w-full ${editMode && !isSmallIcon ? 'pointer-events-none' : ''}`}>
                    <WidgetErrorBoundary resetKey={item.id}>
                      {renderWidget(item, screen.id)}
                    </WidgetErrorBoundary>
                  </div>

                  {editMode && (
                    <button
                      type="button"
                      data-widget-editmode-button="true"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeScreenItemWithUndo(screen.id, item.id);
                      }}
                      className={`absolute -left-2 -top-2 z-30 flex h-[24px] w-[24px] items-center justify-center rounded-full shadow-[0_3px_10px_rgba(0,0,0,0.24),inset_0_0.5px_0_rgba(255,255,255,0.5)] transition active:scale-90 cursor-pointer ${
                        systemDark
                          ? 'bg-[#3a3a3c] text-white/92 ring-1 ring-white/18 hover:bg-[#ff453a] hover:text-white'
                          : 'bg-[#e5e5ea] text-[#1c1c1e] ring-1 ring-black/10 hover:bg-[#ff3b30] hover:text-white'
                      }`}
                      aria-label={t.widgetRemove}
                    >
                      <Minus className="h-3.5 w-3.5 stroke-[2.8]" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      </ScreenIdContext.Provider>
    );
  }
);
