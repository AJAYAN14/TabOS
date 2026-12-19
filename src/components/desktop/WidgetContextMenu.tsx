import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Layers, LayoutGrid, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { ScreenItem } from '../../types';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useSquircle } from '../../hooks/useSquircle';
import {
  getStackSupportedSizes,
  getWidgetSupportedSizes,
  MAC_SYSTEM_FONT,
} from '../widgets/widgetTheme';

interface WidgetContextMenuProps {
  open: boolean;
  position: { x: number; y: number } | null;
  item: ScreenItem | null;
  stackTargets?: Array<{ id: string; label: string }>;
  onClose: () => void;
  onEditWidget: (item: ScreenItem) => void;
  onResizeWidget: (item: ScreenItem, w: number, h: number) => void;
  onMergeIntoStack?: (sourceItem: ScreenItem, targetId: string) => void;
  onUnstackWidget?: (item: ScreenItem) => void;
  onEnterEditMode: () => void;
  onRemoveWidget: (item: ScreenItem) => void;
}

const VIEWPORT_PADDING = 10;

export const WidgetContextMenu: React.FC<WidgetContextMenuProps> = ({
  open,
  position,
  item,
  stackTargets = [],
  onClose,
  onEditWidget,
  onResizeWidget,
  onMergeIntoStack,
  onUnstackWidget,
  onEnterEditMode,
  onRemoveWidget,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuSurfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: 14,
    enabled: open && Boolean(position) && Boolean(item),
  });
  const menuBorderRef = useSquircle<HTMLDivElement>(null, {
    radius: 14,
    enabled: open && Boolean(position) && Boolean(item),
    border: {
      width: 1,
      color: systemDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.08)',
    },
  });
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [stackListOpen, setStackListOpen] = useState(false);

  useEffect(() => {
    setStackListOpen(false);
  }, [open, item?.id]);

  useLayoutEffect(() => {
    if (!open || !position) return;
    const el = menuRef.current;
    const width = el?.offsetWidth ?? 210;
    const height = el?.offsetHeight ?? 240;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = position.x;
    let top = position.y;
    if (left + width + VIEWPORT_PADDING > vw) {
      left = Math.max(VIEWPORT_PADDING, vw - width - VIEWPORT_PADDING);
    }
    if (top + height + VIEWPORT_PADDING > vh) {
      top = Math.max(VIEWPORT_PADDING, vh - height - VIEWPORT_PADDING);
    }
    setCoords({ left, top });
  }, [open, position, item?.id, stackListOpen]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (menuRef.current && target && menuRef.current.contains(target)) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    const handleWindowChange = () => onClose();

    window.addEventListener('mousedown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleWindowChange);
    window.addEventListener('blur', handleWindowChange);

    return () => {
      window.removeEventListener('mousedown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleWindowChange);
      window.removeEventListener('blur', handleWindowChange);
    };
  }, [open, onClose]);

  if (!open || !position || !item) return null;

  const sizeOptions =
    item.data.type === 'stack'
      ? getStackSupportedSizes(item.data.items)
      : getWidgetSupportedSizes(item.data.type);
  const sizeLabels: Record<'small' | 'medium' | 'large', string> = {
    small: t.widgetResizeSmall,
    medium: t.widgetResizeMedium,
    large: t.widgetResizeLarge,
  };

  const runAction = (action: () => void) => {
    onClose();
    action();
  };

  const menuSurfaceClass = systemDark
    ? 'bg-[#242426]/86 text-white/92'
    : 'bg-white/86 text-[#1d1d1f]';

  const menuShadowClass = systemDark
    ? 'drop-shadow-[0_18px_36px_rgba(0,0,0,0.48)]'
    : 'drop-shadow-[0_16px_32px_rgba(15,23,42,0.18)]';

  const itemHoverClass = systemDark
    ? 'hover:bg-[#0a84ff] hover:text-white'
    : 'hover:bg-[#007aff] hover:text-white';

  const dividerClass = systemDark ? 'bg-white/12' : 'bg-black/8';

  return (
    <div
      ref={menuRef}
      role="menu"
      data-widget-context-menu="true"
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        fontFamily: MAC_SYSTEM_FONT,
      }}
      className={`fixed z-[11050] min-w-[196px] select-none animate-fade ${menuShadowClass}`}
    >
      <div
        ref={menuSurfaceRef}
        className={`relative rounded-[14px] p-1.5 backdrop-blur-2xl ${menuSurfaceClass}`}
      >
        <div
          ref={menuBorderRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
        />
      <button
        type="button"
        role="menuitem"
        onClick={() => runAction(() => onEditWidget(item))}
        className={`flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
      >
        <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 opacity-80" />
        <span className="truncate">{t.widgetEditConfig}</span>
      </button>

      {onMergeIntoStack && (
        <div className="space-y-0.5">
          <button
            type="button"
            role="menuitem"
            aria-expanded={stackTargets.length > 0 ? stackListOpen : undefined}
            disabled={stackTargets.length === 0}
            onClick={() => setStackListOpen((v) => !v)}
            className={`flex w-full items-center justify-between gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors ${
              stackTargets.length === 0
                ? 'opacity-45 cursor-default'
                : `cursor-pointer ${itemHoverClass}`
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <Layers className="h-3.5 w-3.5 shrink-0 opacity-80" />
              <span className="truncate">
                {stackTargets.length === 0 ? t.stackNoCompatible : t.stackInto}
              </span>
            </span>
            {stackTargets.length > 0 &&
              (stackListOpen ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-75" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-75" />
              ))}
          </button>

          {stackListOpen && stackTargets.length > 0 && (
            <div
              className={`ml-2 space-y-0.5 rounded-[10px] p-1 max-h-[180px] overflow-y-auto ${
                systemDark ? 'bg-white/6' : 'bg-black/[0.04]'
              }`}
            >
              {stackTargets.map((target) => (
                <button
                  key={target.id}
                  type="button"
                  role="menuitem"
                  onClick={() => runAction(() => onMergeIntoStack(item, target.id))}
                  className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-[12px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
                >
                  <span className="truncate">{target.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {item.data.type === 'stack' && onUnstackWidget && (
        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onUnstackWidget(item))}
          className={`flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
        >
          <Layers className="h-3.5 w-3.5 shrink-0 opacity-80" />
          <span className="truncate">{t.stackUnstack}</span>
        </button>
      )}

      {sizeOptions.length > 1 && (
        <>
          <div className={`my-1 h-px ${dividerClass}`} />
          <div className="space-y-0.5">
            {sizeOptions.map((opt) => {
              const active = item.position.w === opt.w && item.position.h === opt.h;
              return (
                <button
                  key={`${opt.w}x${opt.h}`}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => runAction(() => onResizeWidget(item, opt.w, opt.h))}
                  className={`flex w-full items-center justify-between gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
                >
                  <span>{sizeLabels[opt.key]}</span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.4]" />}
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className={`my-1 h-px ${dividerClass}`} />

      <button
        type="button"
        role="menuitem"
        onClick={() => runAction(onEnterEditMode)}
        className={`flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
      >
        <LayoutGrid className="h-3.5 w-3.5 shrink-0 opacity-80" />
        <span className="truncate">{t.enterEditMode}</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => runAction(() => onRemoveWidget(item))}
        className={`flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors cursor-pointer ${
          systemDark
            ? 'text-[#ff453a] hover:bg-[#ff453a] hover:text-white'
            : 'text-[#ff3b30] hover:bg-[#ff3b30] hover:text-white'
        }`}
      >
        <Trash2 className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{t.widgetRemove}</span>
      </button>
      </div>
    </div>
  );
};
