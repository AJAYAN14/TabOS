import React from 'react';
import { ExternalLink, Settings, Sparkles, Zap } from 'lucide-react';
import type { ShortcutActionItem, ShortcutActionType, ShortcutsWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { openLink } from '../../platform/browser';
import {
  getWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';

interface ShortcutsWidgetProps {
  data: ShortcutsWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onOpenModal?: () => void;
  onOpenSettings?: () => void;
}

const SUPPORTED_SHORTCUT_ACTIONS = new Set<ShortcutActionType>([
  'open_urls',
  'toggle_theme',
  'open_settings',
]);

export function filterSupportedShortcutItems(items?: ShortcutActionItem[]): ShortcutActionItem[] {
  const valid = (items || []).filter((it) => SUPPORTED_SHORTCUT_ACTIONS.has(it.actionType));
  return valid.length > 0 ? valid : createDefaultShortcutItems();
}

export function createDefaultShortcutItems(): ShortcutActionItem[] {
  return [
    {
      id: 'sc-dev',
      label: '工作台',
      color: '#007aff',
      actionType: 'open_urls',
      urls: ['https://github.com', 'https://chatgpt.com'],
    },
    {
      id: 'sc-theme',
      label: '深浅外观',
      color: '#5856d6',
      actionType: 'toggle_theme',
    },
    {
      id: 'sc-settings',
      label: '系统设置',
      color: '#ff9500',
      actionType: 'open_settings',
    },
  ];
}

export const ShortcutsWidget: React.FC<ShortcutsWidgetProps> = ({
  data,
  widthCells = 2,
  heightCells = 1,
  preview = false,
  onOpenModal,
  onOpenSettings,
}) => {
  const t = useT();
  const updateSettings = useAppStore((s) => s.updateSettings);
  const surface = useWidgetSurface();

  const isDark = surface.isDark;
  const is1x1 = widthCells === 1 && heightCells === 1;
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const resolveShortcutLabel = (item: ShortcutActionItem): string => {
    if (item.id === 'sc-dev' && item.label === '工作台') return t.widgetShortcutWorkspace;
    if (item.id === 'sc-theme' && item.label === '深浅外观') return t.widgetShortcutAppearance;
    if (item.id === 'sc-settings' && item.label === '系统设置') return t.widgetShortcutSettings;
    return item.label;
  };

  const items = filterSupportedShortcutItems(data.items);
  const visibleItems = is1x1 ? items.slice(0, 1) : is2x2 ? items.slice(0, 4) : items.slice(0, 2);

  const runAction = (e: React.MouseEvent, item: ShortcutActionItem) => {
    e.stopPropagation();
    if (preview) return;
    switch (item.actionType) {
      case 'open_urls': {
        const urls = (item.urls || []).filter(Boolean);
        urls.forEach((url) => openLink(url, 'newTab'));
        break;
      }
      case 'toggle_theme':
        updateSettings({ theme: isDark ? 'light' : 'dark' });
        break;
      case 'open_settings':
        onOpenSettings?.();
        break;
    }
  };

  const renderActionIcon = (item: ShortcutActionItem) => {
    const iconCls = is2x2
      ? 'h-[clamp(14px,4.5cqmin,19px)] w-[clamp(14px,4.5cqmin,19px)]'
      : 'h-[clamp(13px,8.5cqmin,18px)] w-[clamp(13px,8.5cqmin,18px)]';
    switch (item.actionType) {
      case 'toggle_theme':
        return <Sparkles className={iconCls} />;
      case 'open_settings':
        return <Settings className={iconCls} />;
      case 'open_urls':
      default:
        return <ExternalLink className={iconCls} />;
    }
  };

  const surfaceStyle: React.CSSProperties = {
    ...getWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
    containerType: 'size',
  };

  if (is1x1) {
    const first = visibleItems[0];
    return (
      <div
        onClick={(e) => runAction(e, first)}
        onDoubleClick={onOpenModal}
        style={{
          ...surfaceStyle,
          background: first.color,
          boxShadow: '0 12px 28px rgba(0,0,0,0.2), inset 0 0 0 1px rgba(255,255,255,0.2)',
        }}
        className={`h-full w-full text-white cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS}`}
      >
        <div className="flex h-full w-full flex-col justify-between p-[8.5cqmin]">
          <div className="flex items-center justify-between">
            <div className="flex h-[18cqmin] w-[18cqmin] items-center justify-center rounded-full bg-white/22">
              {renderActionIcon(first)}
            </div>
            <Zap className="h-[8cqmin] w-[8cqmin] opacity-70" />
          </div>
          <div className="truncate text-[clamp(11px,8.2cqmin,16px)] font-semibold leading-tight">{resolveShortcutLabel(first)}</div>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onOpenModal}
      style={surfaceStyle}
      className={`h-full w-full cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1c1c1e]'
      }`}
    >
      <div className={`flex h-full w-full flex-col justify-between ${is2x2 ? 'p-[4.5cqmin]' : 'p-[6.5cqmin]'}`}>
        {is2x2 && (
          <div className="flex items-center justify-between px-[1cqmin] pb-[1.6cqmin]">
            <div className="flex items-center gap-[1.6cqmin]">
              <Zap className="h-[4cqmin] w-[4cqmin] text-[#007aff]" />
              <span className="truncate text-[clamp(11px,3.6cqmin,14.5px)] font-semibold">
                {data.title?.trim() || t.shortcutsWidget}
              </span>
            </div>
            <span className={`text-[clamp(10px,3cqmin,12px)] ${isDark ? 'text-white/50' : 'text-[#8e8e93]'}`}>
              {items.length}
            </span>
          </div>
        )}

        <div
          className={`grid flex-1 ${
            is2x2 ? 'grid-cols-2 grid-rows-2 gap-[2.8cqmin]' : 'grid-cols-2 grid-rows-1 gap-[4.5cqmin]'
          }`}
        >
          {visibleItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => runAction(e, item)}
              style={{ backgroundColor: item.color }}
              className={`flex flex-col justify-between rounded-[clamp(12px,8cqmin,18px)] text-left text-white shadow-sm hover:brightness-105 active:scale-[0.98] transition cursor-pointer overflow-hidden ${
                is2x2 ? 'p-[3.4cqmin]' : 'p-[6cqmin]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`flex items-center justify-center rounded-full bg-white/22 ${is2x2 ? 'h-[8cqmin] w-[8cqmin]' : 'h-[15cqmin] w-[15cqmin]'}`}>
                  {renderActionIcon(item)}
                </span>
                {item.actionType === 'open_urls' && item.urls && item.urls.length > 0 && (
                  <span className={`rounded-full bg-black/18 font-medium ${is2x2 ? 'px-[1.8cqmin] py-[0.4cqmin] text-[clamp(9px,2.7cqmin,11px)]' : 'px-[3cqmin] py-[0.7cqmin] text-[clamp(9px,5.2cqmin,11.5px)]'}`}>
                    {item.urls.length}
                  </span>
                )}
              </div>
              <span className={`truncate font-semibold leading-tight ${is2x2 ? 'text-[clamp(11px,3.6cqmin,14.5px)]' : 'text-[clamp(11px,6.8cqmin,14px)]'}`}>
                {resolveShortcutLabel(item)}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
