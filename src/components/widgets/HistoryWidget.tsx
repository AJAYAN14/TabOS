import React, { useCallback, useEffect, useState } from 'react';
import { History } from 'lucide-react';
import type { HistoryWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  formatDisplayDomain,
  hasOptionalPermissions,
  isExtensionEnv,
  openLink,
  queryBrowserHistory,
  requestOptionalPermissions,
  type BrowserHistoryEntry,
} from '../../platform/browser';
import { ExtensionPermissionCard, SiteTinyFavicon } from './BrowserWidgetShared';
import {
  getMacWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';

interface HistoryWidgetProps {
  data: HistoryWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<HistoryWidgetData>) => void;
}

const PREVIEW_HISTORY: BrowserHistoryEntry[] = [
  { id: '1', title: 'GitHub', url: 'https://github.com', lastVisitTime: Date.now(), visitCount: 24 },
  { id: '2', title: 'ChatGPT', url: 'https://chatgpt.com', lastVisitTime: Date.now(), visitCount: 18 },
  { id: '3', title: '哔哩哔哩', url: 'https://www.bilibili.com', lastVisitTime: Date.now(), visitCount: 15 },
  { id: '4', title: '知乎', url: 'https://www.zhihu.com', lastVisitTime: Date.now(), visitCount: 9 },
];

export const HistoryWidget: React.FC<HistoryWidgetProps> = ({
  data,
  widthCells = 2,
  heightCells = 2,
  preview = false,
  onUpdate,
}) => {
  const t = useT();
  const openCase = useAppStore((s) => s.settings.openCase);
  const systemDark = useSystemDark();
  const [hasPerm, setHasPerm] = useState<boolean | null>(preview ? true : null);
  const [hasFavicon, setHasFavicon] = useState(false);
  const [items, setItems] = useState<BrowserHistoryEntry[]>(preview ? PREVIEW_HISTORY : []);

  const isExt = isExtensionEnv();
  const sortBy = data.sortBy ?? 'recent';
  const range = data.range ?? 'week';
  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const loadHistory = useCallback(async () => {
    if (preview || !isExt) return;
    const [canHist, canFav] = await Promise.all([
      hasOptionalPermissions(['history']),
      hasOptionalPermissions(['favicon']),
    ]);
    setHasPerm(canHist);
    setHasFavicon(canFav);
    if (canHist) {
      const rows = await queryBrowserHistory({ range, sortBy, maxResults: 12 });
      setItems(rows);
    }
  }, [isExt, preview, range, sortBy]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleGrant = async () => {
    await requestOptionalPermissions(['history', 'favicon']);
    await loadHistory();
  };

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
          <span className="flex h-[2.4vmin] w-[2.4vmin] shrink-0 items-center justify-center rounded-lg bg-[#5856d6] text-white">
            <History className="h-[1.35vmin] w-[1.35vmin]" />
          </span>
          <span className="truncate text-[1.4vmin] font-semibold">{t.historyWidget}</span>
        </div>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onUpdate?.({ sortBy: sortBy === 'recent' ? 'frequent' : 'recent' });
          }}
          className={`rounded-full px-[0.85vmin] py-[0.2vmin] text-[1vmin] font-medium cursor-pointer ${
            isDark ? 'bg-white/10 text-white/75' : 'bg-black/6 text-[#6e6e73]'
          }`}
        >
          {sortBy === 'recent' ? t.sortRecent : t.sortFrequent}
        </button>
      </div>

      {!preview && !isExt ? (
        <ExtensionPermissionCard
          title={t.extensionRequiredTitle}
          desc={t.extensionOnlyCardDesc}
          isDark={isDark}
        />
      ) : hasPerm === false ? (
        <ExtensionPermissionCard
          title={t.historyAuthTitle}
          desc={t.historyAuthDesc}
          actionLabel={t.grantHistoryPermission}
          isDark={isDark}
          onAction={() => void handleGrant()}
        />
      ) : items.length === 0 ? (
        <div className={`flex flex-1 items-center justify-center text-[1.2vmin] ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`}>
          {t.emptyHistory}
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-start gap-[0.45vmin] overflow-hidden">
          {items.slice(0, is2x2 ? 5 : 2).map((entry) => (
            <button
              key={entry.id}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                if (!preview) openLink(entry.url, openCase);
              }}
              className={`flex items-center gap-[0.7vmin] rounded-lg px-[0.7vmin] py-[0.45vmin] text-left cursor-pointer transition ${
                isDark ? 'hover:bg-white/10' : 'hover:bg-black/5'
              }`}
            >
              <SiteTinyFavicon
                url={entry.url}
                title={entry.title}
                useExtensionFavicon={hasFavicon}
              />
              <span className="min-w-0 flex-1 truncate text-[1.22vmin] font-medium">
                {entry.title}
              </span>
              <span className={`shrink-0 text-[1.05vmin] ${isDark ? 'text-white/45' : 'text-[#8e8e93]'}`}>
                {sortBy === 'frequent'
                  ? `${entry.visitCount}`
                  : formatDisplayDomain(entry.url)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
