import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronRight,
  CopyPlus,
  Layers,
  LayoutGrid,
  Maximize2,
  SlidersHorizontal,
  Trash2,
  Ungroup,
} from 'lucide-react';
import type { ScreenItem, WidgetType } from '../../types';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useMacMenuMotion } from '../../hooks/useMacMenuMotion';
import { GlassSurface } from '../ui/GlassSurface';
import { useToastStore } from '../../store/useToastStore';
import {
  getStackSupportedSizes,
  getWidgetSupportedSizes,
  MAC_SYSTEM_FONT,
} from '../widgets/widgetTheme';
import {
  isLocalClockView,
  isWorldClockView,
  normalizeClockViewType,
} from '../widgets/ClockWidget';

interface WidgetContextMenuProps {
  open: boolean;
  position: { x: number; y: number } | null;
  item: ScreenItem | null;
  editMode?: boolean;
  stackTargets?: Array<{ id: string; label: string }>;
  onClose: () => void;
  onEditWidget: (item: ScreenItem) => void;
  onReplaceWidget?: (item: ScreenItem) => void;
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
  onReplaceWidget,
  onEditStack,
  onResizeWidget,
  onMergeIntoStack,
  onUnstackWidget,
  onToggleEditMode,
  onRemoveWidget,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const [openSubmenu, setOpenSubmenu] = useState<'stack' | 'size' | null>(null);
  const stackListOpen = openSubmenu === 'stack';
  const sizeListOpen = openSubmenu === 'size';
  const { menuRef, coords, transformOrigin, isClosing, requestClose } = useMacMenuMotion({
    open: open && Boolean(item),
    position,
    onClose,
    viewportPadding: VIEWPORT_PADDING,
    fallbackWidth: 210,
    fallbackHeight: 240,
    recalcKey: `${item?.id ?? ''}:${openSubmenu ?? ''}`,
  });

  useEffect(() => {
    setOpenSubmenu(null);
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

  const activeClockData =
    item.data.type === 'clock'
      ? item.data
      : item.data.type === 'stack' && item.data.items.length > 0
      ? (() => {
          const idx = Math.max(0, Math.min(item.data.activeIndex ?? 0, item.data.items.length - 1));
          const child = item.data.items[idx];
          return child?.type === 'clock' ? child : null;
        })()
      : null;

  const activeClockMode = activeClockData
    ? normalizeClockViewType(activeClockData.viewType)
    : null;
  const hideEditForLocalClock =
    activeClockData !== null && isLocalClockView(activeClockData.viewType);

  let editMenuLabel = t.widgetEditConfig;
  if (activeClockMode) {
    const named =
      activeClockMode === 'world-clock'
        ? t.clockWidgetWorldTitle
        : activeClockMode === 'city-digital'
        ? t.clockWidgetCityDigitalTitle
        : t.clockWidgetCityTitle;
    editMenuLabel = t.widgetEditNamed.replace('{name}', named);
  } else if (item.data.type === 'stack' && item.data.items.length > 0) {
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
    item.data.type === 'clock'
      ? isWorldClockView(item.data.viewType)
        ? getWidgetSupportedSizes('clock')
        : []
      : item.data.type === 'stack'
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

  const menuSurfaceClass = systemDark ? 'text-white/92' : 'text-[#1c1c1e]';
  const itemHoverClass = systemDark
    ? 'hover:bg-white/[0.1] focus-visible:bg-white/[0.1]'
    : 'hover:bg-black/[0.05] focus-visible:bg-black/[0.05]';
  const itemActiveBgClass = systemDark ? 'bg-white/[0.1]' : 'bg-black/[0.05]';
  const dividerClass = systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]';
  const submenuWidth = 176;
  const subOnLeft =
    typeof window !== 'undefined' &&
    coords.left + 210 + submenuWidth + 6 > window.innerWidth - VIEWPORT_PADDING;
  const sizeSubmenuWidth = 148;
  const sizeSubOnLeft =
    typeof window !== 'undefined' &&
    coords.left + 210 + sizeSubmenuWidth + 6 > window.innerWidth - VIEWPORT_PADDING;

  const surfaceBg = systemDark ? 'rgba(32, 32, 36, 0.68)' : 'rgba(255, 255, 255, 0.72)';
  const surfaceShadow = systemDark
    ? '0 18px 36px rgba(0, 0, 0, 0.48)'
    : '0 16px 32px rgba(15, 23, 42, 0.18)';
  const surfaceBorder = systemDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.08)';
  const surfaceInnerHighlight = systemDark
    ? 'inset 0 1px 0 rgba(255, 255, 255, 0.16)'
    : 'inset 0 1px 0 rgba(255, 255, 255, 0.75)';

  return (
    <GlassSurface
      ref={menuRef}
      role="menu"
      data-widget-context-menu="true"
      theme={systemDark ? 'dark' : 'light'}
      radius={14}
      squircle
      blurPx={24}
      saturate={190}
      surfaceBackground={surfaceBg}
      shadow={surfaceShadow}
      borderColor={surfaceBorder}
      innerHighlight={surfaceInnerHighlight}
      contentClassName={`p-1.5 ${menuSurfaceClass}`}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        position: 'fixed',
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        transformOrigin,
        fontFamily: MAC_SYSTEM_FONT,
      }}
      className={`fixed z-[11050] min-w-[196px] select-none will-change-transform ${
        isClosing ? 'pointer-events-none' : ''
      }`}
    >
      {!hideEditForLocalClock && (
        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onEditWidget(item))}
          className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 opacity-80" />
          <span className="truncate">{editMenuLabel}</span>
        </button>
      )}

      {item.data.type === 'stack' && onEditStack && (
        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onEditStack(item))}
          className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
        >
          <Layers className="h-3.5 w-3.5 shrink-0 opacity-80" />
          <span className="truncate">{t.stackEditMenu}</span>
        </button>
      )}

      {onReplaceWidget && (
        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onReplaceWidget(item))}
          className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
        >
          <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 opacity-80" />
          <span className="truncate">{t.widgetReplace}</span>
        </button>
      )}

      {onMergeIntoStack && (
        <div
          className="relative"
          onMouseEnter={() => {
            if (stackTargets.length > 0) setOpenSubmenu('stack');
          }}
          onMouseLeave={() => setOpenSubmenu((prev) => (prev === 'stack' ? null : prev))}
        >
          <button
            type="button"
            role="menuitem"
            aria-expanded={stackTargets.length > 0 ? stackListOpen : undefined}
            disabled={stackTargets.length === 0}
            onClick={() => setOpenSubmenu((prev) => (prev === 'stack' ? null : 'stack'))}
            className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors ${
              stackTargets.length === 0
                ? 'opacity-45 cursor-default'
                : `cursor-pointer ${stackListOpen ? itemActiveBgClass : itemHoverClass}`
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <CopyPlus className="h-3.5 w-3.5 shrink-0 opacity-80" />
              <span className="truncate">
                {stackTargets.length === 0 ? t.stackNoCompatible : t.stackInto}
              </span>
            </span>
            {stackTargets.length > 0 && (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-55" />
            )}
          </button>

          {stackListOpen && stackTargets.length > 0 && (
            <div
              className={`absolute top-0 z-20 ${subOnLeft ? 'right-full pr-1' : 'left-full pl-1'}`}
              style={{ width: submenuWidth }}
            >
              <GlassSurface
                role="menu"
                theme={systemDark ? 'dark' : 'light'}
                radius={14}
                squircle
                blurPx={24}
                saturate={190}
                surfaceBackground={surfaceBg}
                shadow={surfaceShadow}
                borderColor={surfaceBorder}
                innerHighlight={surfaceInnerHighlight}
                contentClassName={`p-1.5 max-h-[240px] overflow-y-auto ${menuSurfaceClass}`}
              >
                {stackTargets.map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    role="menuitem"
                    onClick={() => runAction(() => onMergeIntoStack(item, target.id))}
                    className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
                  >
                    <span className="truncate">{target.label}</span>
                  </button>
                ))}
              </GlassSurface>
            </div>
          )}
        </div>
      )}

      {item.data.type === 'stack' && onUnstackWidget && (
        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onUnstackWidget(item))}
          className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
        >
          <Ungroup className="h-3.5 w-3.5 shrink-0 opacity-80" />
          <span className="truncate">{t.stackUnstack}</span>
        </button>
      )}

      {sizeOptions.length > 1 && (
        <>
          <div className={`my-1 h-px ${dividerClass}`} />
          <div
            className="relative"
            onMouseEnter={() => setOpenSubmenu('size')}
            onMouseLeave={() => setOpenSubmenu((prev) => (prev === 'size' ? null : prev))}
          >
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={sizeListOpen}
              onClick={() => setOpenSubmenu((prev) => (prev === 'size' ? null : 'size'))}
              className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${
                sizeListOpen ? itemActiveBgClass : itemHoverClass
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Maximize2 className="h-3.5 w-3.5 shrink-0 opacity-80" />
                <span className="truncate">{t.widgetSizeLabel}</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-55" />
            </button>

            {sizeListOpen && (
              <div
                className={`absolute top-0 z-20 ${sizeSubOnLeft ? 'right-full pr-1' : 'left-full pl-1'}`}
                style={{ width: sizeSubmenuWidth }}
              >
                <GlassSurface
                  role="menu"
                  theme={systemDark ? 'dark' : 'light'}
                  radius={14}
                  squircle
                  blurPx={24}
                  saturate={190}
                  surfaceBackground={surfaceBg}
                  shadow={surfaceShadow}
                  borderColor={surfaceBorder}
                  innerHighlight={surfaceInnerHighlight}
                  contentClassName={`p-1.5 space-y-0.5 ${menuSurfaceClass}`}
                >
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
                        className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
                      >
                        <span>{sizeLabels[opt.key]}</span>
                        {active && <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.4]" />}
                      </button>
                    );
                  })}
                </GlassSurface>
              </div>
            )}
          </div>
        </>
      )}

      <div className={`my-1 h-px ${dividerClass}`} />

      <button
        type="button"
        role="menuitem"
        onClick={() => runAction(onToggleEditMode)}
        className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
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
        className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${
          systemDark
            ? 'text-[#ff453a] hover:bg-[#ff453a]/16 focus-visible:bg-[#ff453a]/16'
            : 'text-[#ff3b30] hover:bg-[#ff3b30]/10 focus-visible:bg-[#ff3b30]/10'
        }`}
      >
        <Trash2 className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{t.widgetRemove}</span>
      </button>
    </GlassSurface>
  );
};
