import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Rss } from 'lucide-react';
import type { RssWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { openLink } from '../../platform/browser';
import {
  fetchRssFeed,
  OFFLINE_DEMO_RSS_ITEMS,
  PRESET_RSS_FEEDS,
} from '../../platform/rss';
import {
  getMacWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';

interface RssWidgetProps {
  data: RssWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<RssWidgetData>) => void;
  onOpenModal?: () => void;
}

const RSS_TTL_MS = 15 * 60 * 1000;

export const RssWidget: React.FC<RssWidgetProps> = ({
  data,
  widthCells = 2,
  heightCells = 2,
  preview = false,
  onUpdate,
  onOpenModal,
}) => {
  const t = useT();
  const openCase = useAppStore((s) => s.settings.openCase);
  const systemDark = useSystemDark();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(false);

  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const is2x2 = widthCells >= 2 && heightCells >= 2;
  const feedUrl = data.feedUrl || PRESET_RSS_FEEDS[0].url;

  const refreshFeed = useCallback(
    async (askPerm: boolean) => {
      if (preview) return;
      setLoading(true);
      setErrorMsg(false);
      const res = await fetchRssFeed(feedUrl, { requestPermissionIfNeeded: askPerm });
      setLoading(false);
      if (res.items.length > 0) {
        onUpdate?.({ cachedItems: res.items, updatedAt: Date.now() });
      } else if (res.error) {
        setErrorMsg(true);
      }
    },
    [feedUrl, onUpdate, preview]
  );

  useEffect(() => {
    if (preview) return;
    const fresh =
      Array.isArray(data.cachedItems) &&
      data.cachedItems.length > 0 &&
      typeof data.updatedAt === 'number' &&
      Date.now() - data.updatedAt < RSS_TTL_MS;
    if (!fresh) {
      void refreshFeed(false);
    }
  }, [feedUrl, data.cachedItems, data.updatedAt, preview, refreshFeed]);

  const items =
    preview && (!data.cachedItems || data.cachedItems.length === 0)
      ? OFFLINE_DEMO_RSS_ITEMS
      : data.cachedItems && data.cachedItems.length > 0
      ? data.cachedItems
      : OFFLINE_DEMO_RSS_ITEMS;

  const displayItems = items.slice(0, is2x2 ? 5 : 2);

  const surfaceStyle: React.CSSProperties = {
    ...getMacWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
  };

  return (
    <div
      onClick={onOpenModal}
      style={surfaceStyle}
      className={`flex h-full w-full flex-col justify-between p-[1.7vmin] cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1d1d1f]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 pb-[0.6vmin]">
        <div className="flex min-w-0 items-center gap-[0.65vmin]">
          <span className="flex h-[2.4vmin] w-[2.4vmin] shrink-0 items-center justify-center rounded-lg bg-[#ff9500] text-white">
            <Rss className="h-[1.35vmin] w-[1.35vmin]" />
          </span>
          <span className="truncate text-[1.4vmin] font-semibold">
            {data.title?.trim() || t.rssWidget}
          </span>
        </div>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            void refreshFeed(true);
          }}
          className={`flex h-[2.6vmin] w-[2.6vmin] shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
            isDark ? 'hover:bg-white/12 text-white/70' : 'hover:bg-black/6 text-[#6e6e73]'
          }`}
          aria-label={t.rssRefresh}
        >
          <RefreshCw className={`h-[1.3vmin] w-[1.3vmin] ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {errorMsg && (!data.cachedItems || data.cachedItems.length === 0) ? (
        <div className={`flex flex-1 items-center text-[1.15vmin] ${isDark ? 'text-white/60' : 'text-[#8e8e93]'}`}>
          {t.rssFetchFailedTip}
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-center gap-[0.55vmin] overflow-hidden">
          {displayItems.map((item, idx) => (
            <button
              key={`${item.link}-${idx}`}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                if (!preview) openLink(item.link, openCase);
              }}
              className={`flex items-center gap-[0.7vmin] rounded-lg px-[0.7vmin] py-[0.45vmin] text-left transition cursor-pointer ${
                isDark ? 'hover:bg-white/10' : 'hover:bg-black/5'
              }`}
            >
              <span className="w-[1.6vmin] shrink-0 text-[1.1vmin] font-semibold text-[#ff9500] tabular-nums">
                {idx + 1}
              </span>
              <span className="min-w-0 flex-1 truncate text-[1.22vmin] font-medium">
                {item.title}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
