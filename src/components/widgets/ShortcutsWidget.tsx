import React from 'react';
import { ExternalLink, MoonStar, Settings, Sparkles, Zap } from 'lucide-react';
import type { ShortcutActionItem, ShortcutsWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { openLink } from '../../platform/browser';
import {
  getMacWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';

interface ShortcutsWidgetProps {
  data: ShortcutsWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onOpenModal?: () => void;
  onOpenSettings?: () => void;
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
      id: 'sc-saver',
      label: '开启屏保',
      color: '#34c759',
      actionType: 'start_screensaver',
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
  const theme = useAppStore((s) => s.settings.theme);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setScreensaverActive = useAppStore((s) => s.setScreensaverActive);
  const systemDark = useSystemDark();

  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const is1x1 = widthCells === 1 && heightCells === 1;
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const items = data.items && data.items.length > 0 ? data.items : createDefaultShortcutItems();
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
        updateSettings({ theme: theme === 'dark' ? 'light' : 'dark' });
        break;
      case 'start_screensaver':
        setScreensaverActive(true);
        break;
      case 'open_settings':
        onOpenSettings?.();
        break;
    }
  };

  const renderActionIcon = (item: ShortcutActionItem) => {
    switch (item.actionType) {
      case 'toggle_theme':
        return <Sparkles className="h-[1.7vmin] w-[1.7vmin]" />;
      case 'start_screensaver':
        return <MoonStar className="h-[1.7vmin] w-[1.7vmin]" />;
      case 'open_settings':
        return <Settings className="h-[1.7vmin] w-[1.7vmin]" />;
      case 'open_urls':
      default:
        return <ExternalLink className="h-[1.7vmin] w-[1.7vmin]" />;
    }
  };

  const surfaceStyle: React.CSSProperties = {
    ...getMacWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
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
        className={`flex h-full w-full flex-col justify-between p-[1.7vmin] text-white cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS}`}
      >
        <div className="flex items-center justify-between">
          <div className="flex h-[3.4vmin] w-[3.4vmin] items-center justify-center rounded-full bg-white/22">
            {renderActionIcon(first)}
          </div>
          <Zap className="h-[1.5vmin] w-[1.5vmin] opacity-70" />
        </div>
        <div className="truncate text-[1.45vmin] font-semibold leading-tight">{first.label}</div>
      </div>
    );
  }

  return (
    <div
      onClick={onOpenModal}
      style={surfaceStyle}
      className={`flex h-full w-full flex-col justify-between p-[1.5vmin] cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1d1d1f]'
      }`}
    >
      {is2x2 && (
        <div className="flex items-center justify-between px-[0.4vmin] pb-[0.6vmin]">
          <div className="flex items-center gap-[0.6vmin]">
            <Zap className="h-[1.5vmin] w-[1.5vmin] text-[#007aff]" />
            <span className="truncate text-[1.35vmin] font-semibold">
              {data.title?.trim() || t.shortcutsWidget}
            </span>
          </div>
          <span className={`text-[1.1vmin] ${isDark ? 'text-white/50' : 'text-[#8e8e93]'}`}>
            {items.length}
          </span>
        </div>
      )}

      <div
        className={`grid flex-1 gap-[1vmin] ${
          is2x2 ? 'grid-cols-2 grid-rows-2' : 'grid-cols-2 grid-rows-1'
        }`}
      >
        {visibleItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => runAction(e, item)}
            style={{ backgroundColor: item.color }}
            className="flex flex-col justify-between rounded-[1.4vmin] p-[1.2vmin] text-left text-white shadow-sm hover:brightness-105 active:scale-[0.98] transition cursor-pointer overflow-hidden"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-[2.8vmin] w-[2.8vmin] items-center justify-center rounded-full bg-white/22">
                {renderActionIcon(item)}
              </span>
              {item.actionType === 'open_urls' && item.urls && item.urls.length > 0 && (
                <span className="rounded-full bg-black/18 px-[0.6vmin] py-[0.15vmin] text-[1vmin] font-medium">
                  {item.urls.length}
                </span>
              )}
            </div>
            <span className="truncate text-[1.3vmin] font-semibold leading-tight">{item.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
