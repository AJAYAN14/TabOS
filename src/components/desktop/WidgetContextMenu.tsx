import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  CopyPlus,
  Layers,
  LayoutGrid,
  SlidersHorizontal,
  Trash2,
  Ungroup,
} from 'lucide-react';
import type { ScreenItem, WidgetType } from '../../types';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useSquircle } from '../../hooks/useSquircle';
import { useMacMenuMotion } from '../../hooks/useMacMenuMotion';
import { useToastStore } from '../../store/useToastStore';
import {
  getStackSupportedSizes,
  getWidgetSupportedSizes,
  MAC_SYSTEM_FONT,
} from '../widgets/widgetTheme';

interface WidgetContextMenuProps {
  open: boolean;
  position: { x: number; y: number } | null;
  item: ScreenItem | null;
  editMode?: boolean;
  stackTargets?: Array<{ id: string; label: string }>;
  onClose: () => void;
  onEditWidget: (item: ScreenItem) => void;
  onEditStack?: (item: ScreenItem) => void;
  onResizeWidget: (item: ScreenItem, w: number, h: number) => boolean | void;
  onMergeIntoStack?: (sourceItem: ScreenItem, targetId: string) => void;
  onUnstackWidget?: (item: ScreenItem) => void;
  onToggleEditMode: () => void;
  onRemoveWidget: (item: ScreenItem) => void;
}

const VIEWPORT_PADDING = 10;

export const WidgetContextMenu: React.FC<WidgetContextMenuProps> = ({
  open,
  position,
  item,
  editMode = false,
  stackTargets = [],
  onClose,
  onEditWidget,
  onEditStack,
  onResizeWidget,
  onMergeIntoStack,
  onUnstackWidget,
  onToggleEditMode,
  onRemoveWidget,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const [stackListOpen, setStackListOpen] = useState(false);
  const { menuRef, coords, transformOrigin, isClosing, requestClose } = useMacMenuMotion({
    open: open && Boolean(item),
    position,
    onClose,
    viewportPadding: VIEWPORT_PADDING,
    fallbackWidth: 210,
    fallbackHeight: 240,
    recalcKey: `${item?.id ?? ''}:${stackListOpen ? 1 : 0}`,
  });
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

  useEffect(() => {
    setStackListOpen(false);
  }, [open, item?.id]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (menuRef.current && target && menuRef.current.contains(target)) {
        return;
      }
      requestClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
      }
    };

    const handleWindowChange = () => requestClose();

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
  }, [open, menuRef, requestClose]);

  if (!open || !position || !item) return null;

  const widgetTypeTitleMap: Partial<Record<WidgetType, string>> = {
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

  let editMenuLabel = t.widgetEditConfig;
  if (item.data.type === 'stack' && item.data.items.length > 0) {
    const idx = Math.max(0, Math.min(item.data.activeIndex ?? 0, item.data.items.length - 1));
    const childType = item.data.items[idx]?.type;
    const childName = childType ? widgetTypeTitleMap[childType] : undefined;
    if (childName) {
      editMenuLabel = t.widgetEditNamed.replace('{name}', childName);
    }
  } else if (item.data.type !== 'stack') {
    const selfName = widgetTypeTitleMap[item.data.type];
    if (selfName) {
      editMenuLabel = t.widgetEditNamed.replace('{name}', selfName);
    }
  }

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
    requestClose();
    action();
  };

  const menuSurfaceClass = systemDark ? 'text-white/92' : 'text-[#1d1d1f]';

  const menuSurfaceStyle: React.CSSProperties = {
    backgroundColor: systemDark ? 'rgba(32, 32, 36, 0.68)' : 'rgba(255, 255, 255, 0.72)',
    backdropFilter: 'blur(28px) saturate(190%)',
    WebkitBackdropFilter: 'blur(28px) saturate(190%)',
    boxShadow: systemDark
      ? 'inset 0 1px 0 rgba(255, 255, 255, 0.16)'
      : 'inset 0 1px 0 rgba(255, 255, 255, 0.75)',
  };

  const menuShadowClass = systemDark
    ? 'shadow-[0_18px_36px_rgba(0,0,0,0.48)]'
    : 'shadow-[0_16px_32px_rgba(15,23,42,0.18)]';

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
        transformOrigin,
        fontFamily: MAC_SYSTEM_FONT,
      }}
      className={`fixed z-[11050] min-w-[196px] select-none will-change-transform ${
        isClosing ? 'pointer-events-none' : ''
      }`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 rounded-[14px] ${menuShadowClass}`}
      />
      <div
        ref={menuSurfaceRef}
        style={menuSurfaceStyle}
        className={`relative rounded-[14px] p-1.5 ${menuSurfaceClass}`}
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
        <span className="truncate">{editMenuLabel}</span>
      </button>

      {item.data.type === 'stack' && onEditStack && (
        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onEditStack(item))}
          className={`flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
        >
          <Layers className="h-3.5 w-3.5 shrink-0 opacity-80" />
          <span className="truncate">{t.stackEditMenu}</span>
        </button>
      )}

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
              <CopyPlus className="h-3.5 w-3.5 shrink-0 opacity-80" />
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
          <Ungroup className="h-3.5 w-3.5 shrink-0 opacity-80" />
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
                  onClick={() =>
                    runAction(() => {
                      if (active) return;
                      const ok = onResizeWidget(item, opt.w, opt.h);
                      if (ok === false) {
                        useToastStore.getState().showToast({
                          message: t.widgetResizeNoSpace,
                          variant: 'error',
                          durationMs: 2200,
                        });
                      }
                    })
                  }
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
        onClick={() => runAction(onToggleEditMode)}
        className={`flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
      >
        {editMode ? (
          <Check className="h-3.5 w-3.5 shrink-0 opacity-80" />
        ) : (
          <LayoutGrid className="h-3.5 w-3.5 shrink-0 opacity-80" />
        )}
        <span className="truncate">{editMode ? t.exitEditMode : t.enterEditMode}</span>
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
