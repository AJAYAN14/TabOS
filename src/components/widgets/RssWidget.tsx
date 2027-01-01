import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Rss } from 'lucide-react';
import type { RssFeedItem, RssWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT, type SupportedLang } from '../../i18n';
import { getIntlLocale, isZhLang } from '../../i18n/types';
import { openLink } from '../../platform/browser';
import {
  fetchRssFeed,
  OFFLINE_DEMO_RSS_ITEMS,
  PRESET_RSS_FEEDS,
} from '../../platform/rss';
import {
  getWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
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

function extractShortDomain(rawUrl: string): string {
  try {
    const hostname = new URL(rawUrl).hostname.replace(/^www\./i, '');
    const parts = hostname.split('.');
    return parts.length >= 2 ? parts[0] : hostname;
  } catch {
    return '';
  }
}

function formatCompactRelativeTime(
  value: string | number | undefined,
  lang: SupportedLang,
  justNowLabel: string,
  yesterdayLabel: string,
  omitAgoSuffix = false
): string {
  if (value === undefined || value === '') return '';
  const ts = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(ts)) return '';
  const diffMs = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return justNowLabel;
  if (mins < 60) {
    if (isZhLang(lang)) return omitAgoSuffix ? `${mins}分` : `${mins}分钟前`;
    return `${mins}m`;
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    if (isZhLang(lang)) return omitAgoSuffix ? `${hours}时` : `${hours}小时前`;
    return `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  if (days === 1) return yesterdayLabel;
  if (days < 30) {
    if (isZhLang(lang)) return omitAgoSuffix ? `${days}天` : `${days}天前`;
    return `${days}d`;
  }
  const date = new Date(ts);
  return date.toLocaleDateString(getIntlLocale(lang), { month: 'numeric', day: 'numeric' });
}

function getRowMeta(
  item: RssFeedItem,
  is2x2: boolean,
  lang: SupportedLang,
  justNowLabel: string,
  yesterdayLabel: string
): string {
  if (item.source && /^\d+万?$/.test(item.source)) {
    return item.source;
  }
  if (is2x2) {
    return (
      extractShortDomain(item.link) ||
      item.source ||
      formatCompactRelativeTime(item.pubDate, lang, justNowLabel, yesterdayLabel, true)
    );
  }
  return (
    formatCompactRelativeTime(item.pubDate, lang, justNowLabel, yesterdayLabel, true) ||
    extractShortDomain(item.link) ||
    item.source ||
    ''
  );
}

export const RssWidget: React.FC<RssWidgetProps> = ({
  data,
  widthCells = 2,
  heightCells = 2,
  preview = false,
  onUpdate,
  onOpenModal,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const openCase = useAppStore((s) => s.settings.openCase);
  const surface = useWidgetSurface();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(false);
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const autoAttemptedUrlRef = useRef<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isDark = surface.isDark;
  const is2x2 = widthCells >= 2 && heightCells >= 2;
  const feedUrl = data.feedUrl || PRESET_RSS_FEEDS[0].url;
  const hasCachedItems = Array.isArray(data.cachedItems) && data.cachedItems.length > 0;

  const refreshFeed = useCallback(
    async (askPerm: boolean) => {
      if (preview) return;
      const reqId = ++requestIdRef.current;
      setLoading(true);
      if (askPerm) {
        setErrorMsg(false);
      }
      const res = await fetchRssFeed(feedUrl, { requestPermissionIfNeeded: askPerm });
      if (!mountedRef.current || reqId !== requestIdRef.current) return;
      setLoading(false);
      if (res.items.length > 0) {
        setErrorMsg(false);
        onUpdateRef.current?.({ cachedItems: res.items, updatedAt: Date.now() });
      } else if (res.error) {
        setErrorMsg(true);
      }
    },
    [feedUrl, preview]
  );

  useEffect(() => {
    if (preview) return;
    if (autoAttemptedUrlRef.current && autoAttemptedUrlRef.current !== feedUrl) {
      setErrorMsg(false);
    }
    const fresh =
      hasCachedItems &&
      typeof data.updatedAt === 'number' &&
      Date.now() - data.updatedAt < RSS_TTL_MS;
    if (fresh) {
      autoAttemptedUrlRef.current = null;
      return;
    }
    if (autoAttemptedUrlRef.current === feedUrl) return;
    autoAttemptedUrlRef.current = feedUrl;
    void refreshFeed(false);
  }, [feedUrl, hasCachedItems, data.updatedAt, preview, refreshFeed]);

  const items = hasCachedItems ? data.cachedItems! : OFFLINE_DEMO_RSS_ITEMS;
  const isScrollable = items.length > (is2x2 ? 6 : 3);
  const updatedLabel = preview
    ? ''
    : formatCompactRelativeTime(data.updatedAt, lang, t.widgetJustNow, t.widgetYesterday);

  const surfaceStyle: React.CSSProperties = {
    ...getWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
    containerType: 'size',
  };

  const dividerClass = isDark ? 'border-white/[0.085]' : 'border-black/[0.06]';
  const rowHoverClass = isDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.04]';
  const mutedTextClass = isDark ? 'text-white/45' : 'text-[#1c1c1e]/45';
  const rankMutedClass = isDark ? 'text-white/35' : 'text-[#1c1c1e]/35';

  return (
    <div
      onClick={onOpenModal}
      style={surfaceStyle}
      className={`h-full w-full cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1c1c1e]'
      }`}
    >
      <div
        className={`flex h-full w-full flex-col justify-between ${
          is2x2 ? 'px-[5.5cqw] py-[4.6cqh]' : 'px-[5.5cqw] py-[9.2cqh]'
        }`}
      >
        <div
          className={`flex shrink-0 items-center justify-between gap-[2cqw] ${
            is2x2 ? 'pb-[2cqh]' : 'pb-[2.6cqh]'
          }`}
        >
          <div className={`flex min-w-0 items-center ${is2x2 ? 'gap-[1.8cqw]' : 'gap-[1.6cqw]'}`}>
            <Rss
              className={`shrink-0 text-[#ff9500] ${
                is2x2 ? 'h-[4.4cqh] w-[4.4cqh]' : 'h-[8.4cqh] w-[8.4cqh]'
              }`}
              strokeWidth={2.3}
            />
            <span
              className={`truncate font-bold tracking-[-0.02em] ${
                is2x2 ? 'text-[4.8cqh]' : 'text-[9cqh]'
              }`}
            >
              {data.title?.trim() || t.rssWidget}
            </span>
          </div>

          <div className={`flex shrink-0 items-center ${is2x2 ? 'gap-[1.5cqw]' : 'gap-[1.2cqw]'}`}>
            {updatedLabel && (
              <span
                className={`shrink-0 tabular-nums ${rankMutedClass} ${
                  is2x2 ? 'text-[3.2cqh]' : 'text-[6.4cqh]'
                }`}
              >
                {updatedLabel}
              </span>
            )}
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                void refreshFeed(true);
              }}
              className={`-mr-[1.2cqw] flex shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors duration-150 ${
                is2x2 ? 'h-[6.6cqh] w-[6.6cqh]' : 'h-[13cqh] w-[13cqh]'
              } ${
                isDark
                  ? 'text-white/55 hover:bg-white/10 hover:text-white'
                  : 'text-[#1c1c1e]/45 hover:bg-black/[0.06] hover:text-[#1c1c1e]'
              }`}
              aria-label={t.rssRefresh}
            >
              <RefreshCw
                className={`${is2x2 ? 'h-[3.7cqh] w-[3.7cqh]' : 'h-[7.4cqh] w-[7.4cqh]'} ${
                  loading ? 'animate-spin' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {errorMsg && !hasCachedItems ? (
          <div
            className={`flex flex-1 items-center justify-center text-center leading-snug ${mutedTextClass} ${
              is2x2 ? 'px-[4cqw] text-[3.6cqh]' : 'px-[2cqw] text-[7.2cqh]'
            }`}
          >
            {t.rssFetchFailedTip}
          </div>
        ) : (
          <div
            onWheel={(e) => {
              if (e.currentTarget.scrollHeight > e.currentTarget.clientHeight) {
                e.stopPropagation();
              }
            }}
            style={
              isScrollable
                ? {
                    maskImage: 'linear-gradient(to bottom, #000 0%, #000 88%, transparent 100%)',
                    WebkitMaskImage:
                      'linear-gradient(to bottom, #000 0%, #000 88%, transparent 100%)',
                  }
                : undefined
            }
            className={`-mx-[2.2cqw] flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
              isScrollable ? (is2x2 ? 'pb-[3cqh]' : 'pb-[6cqh]') : ''
            }`}
          >
            {items.map((item, idx) => {
              const meta = getRowMeta(item, is2x2, lang, t.widgetJustNow, t.widgetYesterday);
              return (
                <button
                  key={`${item.link}-${idx}`}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!preview) openLink(item.link, openCase);
                  }}
                  className={`flex shrink-0 cursor-pointer items-center text-left transition-[transform,background-color] duration-150 active:scale-[0.985] ${rowHoverClass} ${
                    idx > 0 ? `border-t ${dividerClass}` : ''
                  } ${
                    is2x2
                      ? 'h-[16.66%] gap-[2.8cqw] rounded-[2.8cqh] px-[2.2cqw]'
                      : 'h-[33.33%] gap-[2.6cqw] rounded-[5cqh] px-[2.2cqw]'
                  }`}
                >
                  <span
                    className={`shrink-0 text-center font-bold tabular-nums ${
                      idx < 3 ? 'text-[#ff9500]' : rankMutedClass
                    } ${
                      is2x2 ? 'w-[3.4cqw] text-[3.4cqh]' : 'w-[3.4cqw] text-[7cqh]'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span
                    className={`min-w-0 flex-1 truncate font-medium ${
                      is2x2 ? 'text-[3.9cqh]' : 'text-[7.8cqh]'
                    }`}
                  >
                    {item.title}
                  </span>
                  {meta && (
                    <span
                      className={`shrink-0 tabular-nums ${mutedTextClass} ${
                        is2x2 ? 'text-[3.2cqh]' : 'text-[6.6cqh]'
                      }`}
                    >
                      {meta}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
