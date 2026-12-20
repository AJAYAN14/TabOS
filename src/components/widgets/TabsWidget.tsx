import React, { useCallback, useEffect, useState } from 'react';
import { AppWindow, RefreshCw, X } from 'lucide-react';
import type { TabsWidgetData } from '../../types';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  activateBrowserTab,
  closeBrowserTab,
  formatDisplayDomain,
  hasOptionalPermissions,
  isExtensionEnv,
  queryBrowserTabs,
  type BrowserTabEntry,
} from '../../platform/browser';
import { ExtensionPermissionCard, SiteTinyFavicon } from './BrowserWidgetShared';
import {
  getMacWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';

interface TabsWidgetProps {
  data: TabsWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<TabsWidgetData>) => void;
}

const PREVIEW_TABS: BrowserTabEntry[] = [
  { id: 1, title: 'GitHub · TabOS Repository', url: 'https://github.com' },
  { id: 2, title: 'MDN Web Docs', url: 'https://developer.mozilla.org' },
  { id: 3, title: 'React 19 Documentation', url: 'https://react.dev' },
  { id: 4, title: 'Tailwind CSS v4', url: 'https://tailwindcss.com' },
];

export const TabsWidget: React.FC<TabsWidgetProps> = ({
  data,
  widthCells = 2,
  heightCells = 2,
  preview = false,
  onUpdate,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const [tabs, setTabs] = useState<BrowserTabEntry[]>(preview ? PREVIEW_TABS : []);
  const [hasFavicon, setHasFavicon] = useState(false);

  const isExt = isExtensionEnv();
  const scope = data.scope ?? 'all';
  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const refreshTabs = useCallback(async () => {
    if (preview || !isExt) return;
    const [rows, canFav] = await Promise.all([
      queryBrowserTabs(scope),
      hasOptionalPermissions(['favicon']),
    ]);
    setTabs(rows);
    setHasFavicon(canFav);
  }, [isExt, preview, scope]);

  useEffect(() => {
    if (preview || !isExt) return;
    void refreshTabs();
    const timer = window.setInterval(() => void refreshTabs(), 5000);
    return () => window.clearInterval(timer);
  }, [isExt, preview, refreshTabs]);

  const surfaceStyle: React.CSSProperties = {
    ...getMacWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
  };

  return (
    <div
      style={surfaceStyle}
      className={`flex h-full w-full flex-col justify-between p-[1.7vmin] select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1d1d1f]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 pb-[0.6vmin]">
        <div className="flex min-w-0 items-center gap-[0.65vmin]">
          <span className="flex h-[2.4vmin] w-[2.4vmin] shrink-0 items-center justify-center rounded-lg bg-[#007aff] text-white">
            <AppWindow className="h-[1.35vmin] w-[1.35vmin]" />
          </span>
          <span className="truncate text-[1.4vmin] font-semibold">{t.tabsWidget}</span>
        </div>

        <div className="flex items-center gap-[0.5vmin]">
          {isExt && !preview && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onUpdate?.({ scope: scope === 'all' ? 'current' : 'all' });
              }}
              className={`rounded-full px-[0.8vmin] py-[0.2vmin] text-[1vmin] font-medium cursor-pointer ${
                isDark ? 'bg-white/10 text-white/75' : 'bg-black/6 text-[#6e6e73]'
              }`}
            >
              {scope === 'all' ? t.allWindows : t.currentWindow}
            </button>
          )}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              void refreshTabs();
            }}
            className={`flex h-[2.4vmin] w-[2.4vmin] items-center justify-center rounded-full cursor-pointer ${
              isDark ? 'hover:bg-white/12 text-white/70' : 'hover:bg-black/6 text-[#6e6e73]'
            }`}
            aria-label="Refresh"
          >
            <RefreshCw className="h-[1.2vmin] w-[1.2vmin]" />
          </button>
        </div>
      </div>

      {!preview && !isExt ? (
        <ExtensionPermissionCard
          title={t.extensionRequiredTitle}
          desc={t.extensionOnlyCardDesc}
          isDark={isDark}
        />
      ) : tabs.length === 0 ? (
        <div className={`flex flex-1 items-center justify-center text-[1.2vmin] ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`}>
          {t.tabsEmptyTip}
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-start gap-[0.45vmin] overflow-hidden">
          {tabs.slice(0, is2x2 ? 5 : 2).map((tab, idx) => (
            <div
              key={`${tab.id ?? idx}-${tab.url}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                if (!preview && tab.id !== undefined) {
                  void activateBrowserTab(tab.id, tab.windowId);
                }
              }}
              className={`group flex items-center gap-[0.7vmin] rounded-lg px-[0.7vmin] py-[0.45vmin] cursor-pointer transition ${
                isDark ? 'hover:bg-white/10' : 'hover:bg-black/5'
              }`}
            >
              <SiteTinyFavicon
                url={tab.url}
                title={tab.title}
                iconSrc={tab.favIconUrl}
                useExtensionFavicon={hasFavicon}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[1.22vmin] font-medium">{tab.title}</div>
                {is2x2 && (
                  <div className={`truncate text-[1vmin] ${isDark ? 'text-white/45' : 'text-[#8e8e93]'}`}>
                    {formatDisplayDomain(tab.url)}
                  </div>
                )}
              </div>
              {tab.id !== undefined && !preview && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void closeBrowserTab(tab.id!).then(() => void refreshTabs());
                  }}
                  aria-label={t.tabsCloseTab}
                  className="opacity-0 group-hover:opacity-100 flex h-[2.2vmin] w-[2.2vmin] shrink-0 items-center justify-center rounded-full hover:bg-[#ff3b30]/15 hover:text-[#ff3b30] transition cursor-pointer"
                >
                  <X className="h-[1.2vmin] w-[1.2vmin]" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
