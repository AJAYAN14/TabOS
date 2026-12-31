import React, { useCallback, useEffect, useState } from 'react';
import type { ScreenTimeWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import {
  formatDisplayDomain,
  hasOptionalPermissions,
  isExtensionEnv,
  openLink,
  queryBrowserHistory,
  requestOptionalPermissions,
} from '../../platform/browser';
import { readWidgetSnapshot, writeWidgetSnapshot } from '../../platform/storage';
import { ExtensionPermissionCard, SiteTinyFavicon } from './BrowserWidgetShared';
import {
  getWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';

interface ScreenTimeWidgetProps {
  data: ScreenTimeWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
}

interface DomainStat {
  domain: string;
  label: string;
  sampleUrl: string;
  count: number;
  color: string;
}

const DOMAIN_COLORS = [
  '#007aff',
  '#34c759',
  '#ff9500',
  '#af52de',
  '#5856d6',
  '#00c7be',
  '#ff2d55',
  '#30b0c7',
];

const EMPTY_BUCKETS = Array<number>(12).fill(0);

const KNOWN_SITE_NAMES: Record<string, string> = {
  'x.com': 'X',
  'twitter.com': 'X',
  'github.com': 'GitHub',
  'chatgpt.com': 'ChatGPT',
  'openai.com': 'OpenAI',
  'bilibili.com': '哔哩哔哩',
  'zhihu.com': '知乎',
  'google.com': 'Google',
  'accounts.google.com': 'Google 账号',
  'translate.google.com': 'Google 翻译',
  'mail.google.com': 'Gmail',
  'docs.google.com': 'Google 文档',
  'drive.google.com': 'Google Drive',
  'gemini.google.com': 'Gemini',
  'aistudio.google.com': 'AI Studio',
  'youtube.com': 'YouTube',
  'developer.apple.com': 'Apple 开发者',
  'apple.com': 'Apple',
  'baidu.com': '百度',
  'pan.baidu.com': '百度网盘',
  'douyin.com': '抖音',
  'taobao.com': '淘宝',
  'jd.com': '京东',
  'weibo.com': '微博',
  'xiaohongshu.com': '小红书',
  'feishu.cn': '飞书',
  'notion.so': 'Notion',
  'figma.com': 'Figma',
  'vercel.com': 'Vercel',
  'react.dev': 'React',
  'stackoverflow.com': 'Stack Overflow',
  'reddit.com': 'Reddit',
};

const PREVIEW_STATS = {
  totalVisits: 121,
  uniqueDomains: 27,
  topDomains: [
    { domain: 'github.com', label: 'GitHub', sampleUrl: 'https://github.com', count: 28, color: DOMAIN_COLORS[0] },
    { domain: 'chatgpt.com', label: 'ChatGPT', sampleUrl: 'https://chatgpt.com', count: 22, color: DOMAIN_COLORS[1] },
    { domain: 'x.com', label: 'X', sampleUrl: 'https://x.com', count: 18, color: DOMAIN_COLORS[2] },
    { domain: 'bilibili.com', label: '哔哩哔哩', sampleUrl: 'https://www.bilibili.com', count: 14, color: DOMAIN_COLORS[3] },
    { domain: 'developer.apple.com', label: 'Apple 开发者', sampleUrl: 'https://developer.apple.com', count: 11, color: DOMAIN_COLORS[4] },
    { domain: 'translate.google.com', label: 'Google 翻译', sampleUrl: 'https://translate.google.com', count: 8, color: DOMAIN_COLORS[5] },
  ] as DomainStat[],
  hourlyBuckets: [0, 0, 0, 3, 8, 14, 10, 22, 19, 16, 18, 11],
  deltaPercent: 18 as number | null,
};

interface ScreenTimeStatsState {
  totalVisits: number;
  uniqueDomains: number;
  topDomains: DomainStat[];
  hourlyBuckets: number[];
  deltaPercent: number | null;
}

interface ScreenTimeSnapshot {
  hasPerm: boolean;
  hasFavicon: boolean;
  stats: ScreenTimeStatsState;
}

const SCREEN_TIME_SNAP_KEY = 'screen_time_v1';

function isScreenTimeSnapshot(value: unknown): value is ScreenTimeSnapshot {
  if (!value || typeof value !== 'object') return false;
  const parsed = value as Partial<ScreenTimeSnapshot>;
  return (
    typeof parsed.hasPerm === 'boolean' &&
    Boolean(parsed.stats) &&
    Array.isArray(parsed.stats?.topDomains) &&
    Array.isArray(parsed.stats?.hourlyBuckets)
  );
}

function readScreenTimeSnapshot(): ScreenTimeSnapshot | null {
  const snap = readWidgetSnapshot<ScreenTimeSnapshot>(
    SCREEN_TIME_SNAP_KEY,
    isScreenTimeSnapshot
  );
  if (!snap) return null;
  return {
    hasPerm: snap.hasPerm,
    hasFavicon: Boolean(snap.hasFavicon),
    stats: snap.stats,
  };
}

function writeScreenTimeSnapshot(snapshot: ScreenTimeSnapshot): void {
  writeWidgetSnapshot<ScreenTimeSnapshot>(SCREEN_TIME_SNAP_KEY, snapshot);
}

function prettifyDomainName(domain: string): string {
  const clean = domain.toLowerCase().replace(/^www\./, '');
  if (KNOWN_SITE_NAMES[clean]) return KNOWN_SITE_NAMES[clean];
  const parts = clean.split('.').filter(Boolean);
  if (parts.length >= 2) {
    const rootDomain = parts.slice(-2).join('.');
    if (KNOWN_SITE_NAMES[rootDomain]) return KNOWN_SITE_NAMES[rootDomain];
  }
  const stem = parts.length >= 2 ? parts[parts.length - 2] : parts[0] || clean;
  return stem ? stem.charAt(0).toUpperCase() + stem.slice(1) : clean;
}

/**
 * 从同一域名下的历史页面标题提取简洁站点名（优先匹配高频后缀如「页面 - 站点名」），无可靠标题时回退美化域名。
 */
function resolveSiteLabel(domain: string, titles: string[]): string {
  const clean = domain.toLowerCase().replace(/^www\./, '');
  if (KNOWN_SITE_NAMES[clean]) return KNOWN_SITE_NAMES[clean];

  const suffixCounts = new Map<string, number>();
  for (const raw of titles) {
    const trimmed = raw.trim();
    if (!trimmed || /^https?:\/\//i.test(trimmed)) continue;
    const segments = trimmed
      .split(/\s*(?:[-–—|·•]|::|\/)\s*/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && s.length <= 18);
    if (segments.length >= 2) {
      const tail = segments[segments.length - 1];
      suffixCounts.set(tail, (suffixCounts.get(tail) ?? 0) + 1);
    }
  }

  let bestSuffix = '';
  let bestCount = 0;
  for (const [candidate, count] of suffixCounts.entries()) {
    if (count > bestCount) {
      bestSuffix = candidate;
      bestCount = count;
    }
  }
  if (bestSuffix && bestCount >= 2) {
    return bestSuffix;
  }

  const shortTitle = titles.find((item) => {
    const s = item.trim();
    return s.length >= 2 && s.length <= 14 && !/^https?:\/\//i.test(s) && s.toLowerCase() !== clean;
  });
  if (shortTitle) return shortTitle.trim();

  return prettifyDomainName(clean);
}

export const ScreenTimeWidget: React.FC<ScreenTimeWidgetProps> = ({
  widthCells = 2,
  heightCells = 1,
  preview = false,
}) => {
  const t = useT();
  const openCase = useAppStore((s) => s.settings.openCase);
  const surface = useWidgetSurface();
  const isExt = isExtensionEnv();
  const [initialSnap] = useState<ScreenTimeSnapshot | null>(() =>
    preview || !isExt ? null : readScreenTimeSnapshot()
  );
  const [hasPerm, setHasPerm] = useState<boolean | null>(
    preview ? true : (initialSnap?.hasPerm ?? null)
  );
  const [hasFavicon, setHasFavicon] = useState<boolean>(initialSnap?.hasFavicon ?? false);
  const [hoveredBucket, setHoveredBucket] = useState<number | null>(null);
  const [stats, setStats] = useState<ScreenTimeStatsState>(
    preview
      ? PREVIEW_STATS
      : (initialSnap?.stats ?? {
          totalVisits: 0,
          uniqueDomains: 0,
          topDomains: [],
          hourlyBuckets: EMPTY_BUCKETS,
          deltaPercent: null,
        })
  );

  const isDark = surface.isDark;
  const is1x1 = widthCells === 1 && heightCells === 1;
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const loadStats = useCallback(async () => {
    if (preview || !isExt) return;
    const [canHist, canFav] = await Promise.all([
      hasOptionalPermissions(['history']),
      hasOptionalPermissions(['favicon']),
    ]);
    setHasPerm(canHist);
    setHasFavicon(canFav);
    if (!canHist) {
      writeScreenTimeSnapshot({
        hasPerm: false,
        hasFavicon: canFav,
        stats: {
          totalVisits: 0,
          uniqueDomains: 0,
          topDomains: [],
          hourlyBuckets: EMPTY_BUCKETS,
          deltaPercent: null,
        },
      });
      return;
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
    const yesterdaySameTime = startOfYesterday + Math.max(0, now.getTime() - startOfToday);

    const [rows, yesterdayRows] = await Promise.all([
      queryBrowserHistory({
        range: 'today',
        sortBy: 'recent',
        maxResults: 300,
      }),
      queryBrowserHistory({
        range: 'yesterday',
        sortBy: 'recent',
        maxResults: 300,
        startTime: startOfYesterday,
        endTime: yesterdaySameTime,
      }),
    ]);

    const domainAgg = new Map<string, { count: number; sampleUrl: string; titles: string[] }>();
    const hourlyBuckets = Array<number>(12).fill(0);

    for (const row of rows) {
      const domain = formatDisplayDomain(row.url);
      if (domain) {
        const current = domainAgg.get(domain);
        if (current) {
          current.count += 1;
          if (row.title && current.titles.length < 8) {
            current.titles.push(row.title);
          }
        } else {
          domainAgg.set(domain, {
            count: 1,
            sampleUrl: row.url,
            titles: row.title ? [row.title] : [],
          });
        }
      }
      if (row.lastVisitTime > 0) {
        const hour = new Date(row.lastVisitTime).getHours();
        const bucketIdx = Math.min(11, Math.max(0, Math.floor(hour / 2)));
        hourlyBuckets[bucketIdx] += 1;
      }
    }

    const sorted: DomainStat[] = Array.from(domainAgg.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 30)
      .map(([domain, info], idx) => ({
        domain,
        label: resolveSiteLabel(domain, info.titles),
        sampleUrl: info.sampleUrl,
        count: info.count,
        color: DOMAIN_COLORS[idx % DOMAIN_COLORS.length],
      }));

    const deltaPercent =
      rows.length > 0 && yesterdayRows.length > 0
        ? Math.round(((rows.length - yesterdayRows.length) / yesterdayRows.length) * 100)
        : null;

    const nextStats: ScreenTimeStatsState = {
      totalVisits: rows.length,
      uniqueDomains: domainAgg.size,
      topDomains: sorted,
      hourlyBuckets,
      deltaPercent,
    };
    setStats(nextStats);
    writeScreenTimeSnapshot({
      hasPerm: true,
      hasFavicon: canFav,
      stats: nextStats,
    });
  }, [isExt, preview]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const handleGrant = async () => {
    await requestOptionalPermissions(['history', 'favicon']);
    await loadStats();
  };

  const surfaceStyle: React.CSSProperties = {
    ...getWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
    containerType: 'size',
  };

  const maxCount = Math.max(1, stats.topDomains[0]?.count ?? 1);
  const maxBucket = Math.max(0, ...stats.hourlyBuckets);
  const activeBuckets = stats.hourlyBuckets.filter((v) => v > 0);
  const avgBucket =
    activeBuckets.length > 0
      ? activeBuckets.reduce((sum, v) => sum + v, 0) / activeBuckets.length
      : 0;
  const avgLineBottomPct =
    maxBucket > 0 ? Math.min(82, Math.max(20, Math.round((avgBucket / maxBucket) * 100))) : 0;

  const formatBucketLabel = (idx: number) => {
    const start = String(idx * 2).padStart(2, '0');
    const end = String((idx + 1) * 2).padStart(2, '0');
    return `${start}-${end}${t.screenTimeHourSuffix} · ${stats.hourlyBuckets[idx]}${t.screenTimeCountSuffix}`;
  };

  const subTextClass = isDark ? 'text-white/50' : 'text-[#1c1c1e]/50';
  const dividerClass = isDark ? 'border-white/[0.09]' : 'border-black/[0.07]';
  const trackClass = isDark ? 'bg-white/10' : 'bg-black/[0.06]';
  const emptyBarClass = isDark ? 'bg-white/10' : 'bg-black/[0.06]';
  const rowHoverClass = isDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.04]';
  const deltaTextClass =
    stats.deltaPercent !== null && stats.deltaPercent >= 0
      ? isDark
        ? 'text-[#30d158]'
        : 'text-[#1b8a39]'
      : subTextClass;
  const barPrimaryColor = isDark ? '#0a84ff' : '#007aff';
  const barSoftColor = isDark ? 'rgba(10, 132, 255, 0.45)' : 'rgba(0, 122, 255, 0.40)';
  const currentBucketBarColor = isDark ? 'rgba(10, 132, 255, 0.24)' : 'rgba(0, 122, 255, 0.22)';
  const currentBucketIdx = Math.min(11, Math.max(0, Math.floor(new Date().getHours() / 2)));
  const showDelta = stats.totalVisits > 0 && stats.deltaPercent !== null;

  const renderHourlyBars = (options: {
    barHeightClass: string;
    gapClass: string;
    tickTextClass: string;
    showFiveTicks: boolean;
  }) => (
    <div className="w-full">
      <div
        className={`relative flex items-end ${options.barHeightClass} ${options.gapClass}`}
        onMouseLeave={() => setHoveredBucket(null)}
      >
        {avgLineBottomPct > 0 && (
          <div
            className={`pointer-events-none absolute right-0 left-0 border-t border-dashed ${
              isDark ? 'border-white/20' : 'border-black/15'
            }`}
            style={{ bottom: `${avgLineBottomPct}%` }}
          />
        )}
        {stats.hourlyBuckets.map((count, idx) => {
          const isPeak = maxBucket > 0 && count === maxBucket;
          const isHovered = hoveredBucket === idx;
          const isCurrentEmpty = !preview && count === 0 && idx === currentBucketIdx;
          const isFutureEmpty = !preview && count === 0 && idx > currentBucketIdx;
          const heightPct =
            count === 0
              ? 10
              : Math.max(18, Math.round((count / Math.max(1, maxBucket)) * 100));
          return (
            <div
              key={idx}
              className="flex h-full flex-1 cursor-pointer items-end"
              onMouseEnter={() => setHoveredBucket(idx)}
            >
              <div
                className={`w-full rounded-t-[3px] rounded-b-[1.5px] transition-all duration-150 ${
                  count === 0 && !isCurrentEmpty ? emptyBarClass : ''
                } ${isFutureEmpty ? 'opacity-45' : ''}`}
                style={{
                  height: `${heightPct}%`,
                  ...(count > 0
                    ? { backgroundColor: isPeak || isHovered ? barPrimaryColor : barSoftColor }
                    : isCurrentEmpty
                      ? { backgroundColor: currentBucketBarColor }
                      : undefined),
                }}
              />
            </div>
          );
        })}
      </div>
      <div
        className={`mt-[1.6cqh] flex items-center justify-between leading-none tabular-nums ${options.tickTextClass} ${subTextClass}`}
      >
        {options.showFiveTicks ? (
          <>
            <span>00</span>
            <span>06</span>
            <span>12</span>
            <span>18</span>
            <span>24</span>
          </>
        ) : (
          <>
            <span>00{t.screenTimeHourSuffix}</span>
            <span>12{t.screenTimeHourSuffix}</span>
            <span>24{t.screenTimeHourSuffix}</span>
          </>
        )}
      </div>
    </div>
  );

  const isScrollableList = stats.topDomains.length > (is2x2 ? 4 : 3);
  const listFadeStyle: React.CSSProperties | undefined = isScrollableList
    ? {
        maskImage: 'linear-gradient(to bottom, #000 0%, #000 84%, transparent 100%)',
        WebkitMaskImage: 'linear-gradient(to bottom, #000 0%, #000 84%, transparent 100%)',
      }
    : undefined;

  return (
    <div
      style={surfaceStyle}
      className={`h-full w-full select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1c1c1e]'
      }`}
    >
      {!preview && !isExt ? (
        <div className="flex h-full w-full flex-col justify-between p-[8cqh]">
          <span className="truncate text-[8cqh] font-bold tracking-[-0.02em]">
            {t.screenTimeWidget}
          </span>
          <ExtensionPermissionCard
            title={t.extensionRequiredTitle}
            desc={t.extensionOnlyCardDesc}
            isDark={isDark}
            compact={is1x1}
          />
        </div>
      ) : hasPerm === false ? (
        <div className="flex h-full w-full flex-col justify-between p-[8cqh]">
          <span className="truncate text-[8cqh] font-bold tracking-[-0.02em]">
            {t.screenTimeWidget}
          </span>
          <ExtensionPermissionCard
            title={t.historyAuthTitle}
            desc={t.historyAuthDesc}
            actionLabel={t.grantHistoryPermission}
            isDark={isDark}
            compact={is1x1}
            onAction={() => void handleGrant()}
          />
        </div>
      ) : is1x1 ? (
        <div className="flex h-full w-full flex-col justify-between px-[8cqw] py-[8cqh]">
          <div className="flex items-baseline justify-between gap-1">
            <span className="truncate text-[8.5cqh] font-bold tracking-[-0.02em]">
              {hoveredBucket !== null ? formatBucketLabel(hoveredBucket) : t.screenTimeWidget}
            </span>
          </div>

          <div className="flex items-baseline gap-[3cqw]">
            <span className="text-[20cqh] font-bold leading-none tracking-tight tabular-nums">
              {stats.totalVisits}
            </span>
            {showDelta && (
              <span className={`text-[7.2cqh] font-semibold tabular-nums ${deltaTextClass}`}>
                {stats.deltaPercent! >= 0 ? '↑' : '↓'}
                {Math.abs(stats.deltaPercent!)}%
              </span>
            )}
          </div>

          {renderHourlyBars({
            barHeightClass: 'h-[32cqh]',
            gapClass: 'gap-[1.6cqw]',
            tickTextClass: 'text-[6cqh]',
            showFiveTicks: false,
          })}
        </div>
      ) : is2x2 ? (
        <div className="flex h-full w-full flex-col overflow-hidden px-[5.5cqw] py-[4.6cqh]">
          <div className="flex shrink-0 items-start justify-between gap-2">
            <div className="min-w-0">
              <div className={`truncate text-[3.7cqh] font-semibold ${subTextClass}`}>
                {t.screenTimeWidget}
              </div>
              <div className="mt-[1.1cqh] flex items-baseline gap-[2.2cqw]">
                <span className="text-[9.2cqh] font-bold leading-none tracking-tight tabular-nums">
                  {stats.totalVisits}
                </span>
                <span className={`text-[3.4cqh] ${subTextClass}`}>
                  {t.screenTimeVisitsUnit}
                </span>
                {showDelta && (
                  <span className={`text-[3.3cqh] font-semibold tabular-nums ${deltaTextClass}`}>
                    {stats.deltaPercent! >= 0 ? '↑' : '↓'}
                    {Math.abs(stats.deltaPercent!)}%
                  </span>
                )}
              </div>
              {stats.totalVisits === 0 && (
                <div className={`mt-[0.8cqh] truncate text-[3cqh] ${subTextClass}`}>
                  {t.screenTimeNewDayHint}
                </div>
              )}
            </div>

            <span className={`shrink-0 pt-[0.4cqh] text-[3.3cqh] tabular-nums ${subTextClass}`}>
              {hoveredBucket !== null
                ? formatBucketLabel(hoveredBucket)
                : `${stats.uniqueDomains} ${t.screenTimeSitesShort}`}
            </span>
          </div>

          <div className={`mt-[3.4cqh] shrink-0 border-b pb-[3cqh] ${dividerClass}`}>
            {renderHourlyBars({
              barHeightClass: 'h-[17.5cqh]',
              gapClass: 'gap-[1.2cqw]',
              tickTextClass: 'text-[2.85cqh]',
              showFiveTicks: true,
            })}
          </div>

          {stats.topDomains.length === 0 ? (
            <div className={`flex flex-1 flex-col items-center justify-center gap-[1cqh] px-2 text-center ${subTextClass}`}>
              <span className="text-[3.5cqh] font-medium">{t.screenTimeEmptyToday}</span>
              <span className="text-[2.9cqh] opacity-80">{t.screenTimeEmptySub}</span>
            </div>
          ) : (
            <div
              onWheel={(e) => {
                if (e.currentTarget.scrollHeight > e.currentTarget.clientHeight) {
                  e.stopPropagation();
                }
              }}
              style={listFadeStyle}
              className={`-mx-[2cqw] flex min-h-0 flex-1 flex-col gap-[2.2cqh] overflow-x-hidden overflow-y-auto overscroll-contain pt-[2.8cqh] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
                isScrollableList ? 'pb-[4cqh]' : ''
              }`}
            >
              {stats.topDomains.map((d) => (
                <button
                  key={d.domain}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!preview) openLink(d.sampleUrl, openCase);
                  }}
                  className={`flex shrink-0 items-center gap-[2.8cqw] rounded-[2.6cqh] px-[2cqw] py-[0.9cqh] text-left cursor-pointer transition-[transform,background-color] duration-150 active:scale-[0.985] ${rowHoverClass}`}
                >
                  <SiteTinyFavicon
                    url={d.sampleUrl}
                    title={d.label}
                    useExtensionFavicon={hasFavicon}
                    size={64}
                    className="h-[6.8cqh] w-[6.8cqh] rounded-[1.8cqh] shadow-[0_1px_3px_rgba(0,0,0,0.09)]"
                    textClassName="text-[3.1cqh]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[3.7cqh] font-medium leading-tight">
                        {d.label}
                      </span>
                      <span className={`shrink-0 text-[3.3cqh] tabular-nums ${subTextClass}`}>
                        {d.count}
                        {t.screenTimeCountSuffix ? ` ${t.screenTimeCountSuffix}` : ''}
                      </span>
                    </div>
                    <div className={`mt-[1.3cqh] h-[1.15cqh] w-full overflow-hidden rounded-full ${trackClass}`}>
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(6, Math.round((d.count / maxCount) * 100))}%`,
                          backgroundColor: d.color,
                        }}
                      />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex h-full w-full gap-[3.8cqw] overflow-hidden px-[4.5cqw] py-[8cqh]">
          <div className="flex w-[44%] min-w-0 flex-col justify-between">
            <div>
              <div className={`truncate text-[7cqh] font-semibold ${subTextClass}`}>
                {hoveredBucket !== null ? formatBucketLabel(hoveredBucket) : t.screenTimeWidget}
              </div>
              <div className="mt-[2.2cqh] flex items-baseline gap-[1.8cqw]">
                <span className="text-[16.5cqh] font-bold leading-none tracking-tight tabular-nums">
                  {stats.totalVisits}
                </span>
                {showDelta && (
                  <span className={`text-[6.4cqh] font-semibold tabular-nums ${deltaTextClass}`}>
                    {stats.deltaPercent! >= 0 ? '↑' : '↓'}
                    {Math.abs(stats.deltaPercent!)}%
                  </span>
                )}
              </div>
              {stats.totalVisits === 0 && (
                <div className={`mt-[2cqh] truncate text-[5.8cqh] ${subTextClass}`}>
                  {t.screenTimeNewDayHint}
                </div>
              )}
            </div>

            {renderHourlyBars({
              barHeightClass: 'h-[29cqh]',
              gapClass: 'gap-[0.9cqw]',
              tickTextClass: 'text-[5.8cqh]',
              showFiveTicks: false,
            })}
          </div>

          <div className={`w-px shrink-0 self-stretch border-l ${dividerClass}`} />

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center justify-between pb-[3cqh]">
              <span className={`truncate text-[6.6cqh] font-semibold ${subTextClass}`}>
                {t.screenTimeTopSites}
              </span>
              <span className={`shrink-0 text-[6.2cqh] tabular-nums ${subTextClass}`}>
                {stats.uniqueDomains} {t.screenTimeSitesShort}
              </span>
            </div>

            {stats.topDomains.length === 0 ? (
              <div className={`flex flex-1 flex-col items-center justify-center gap-[2cqh] px-1 text-center ${subTextClass}`}>
                <span className="text-[6.8cqh] font-medium">{t.screenTimeEmptyToday}</span>
                <span className="text-[5.6cqh] opacity-80">{t.screenTimeEmptySub}</span>
              </div>
            ) : (
              <div
                onWheel={(e) => {
                  if (e.currentTarget.scrollHeight > e.currentTarget.clientHeight) {
                    e.stopPropagation();
                  }
                }}
                style={listFadeStyle}
                className={`-mx-[1.6cqw] flex min-h-0 flex-1 flex-col gap-[4.2cqh] overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
                  isScrollableList ? 'pb-[7cqh]' : ''
                }`}
              >
                {stats.topDomains.map((d) => (
                  <button
                    key={d.domain}
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!preview) openLink(d.sampleUrl, openCase);
                    }}
                    className={`flex shrink-0 items-center gap-[2.2cqw] rounded-[4.5cqh] px-[1.6cqw] py-[1.4cqh] text-left cursor-pointer transition-[transform,background-color] duration-150 active:scale-[0.985] ${rowHoverClass}`}
                  >
                    <SiteTinyFavicon
                      url={d.sampleUrl}
                      title={d.label}
                      useExtensionFavicon={hasFavicon}
                      size={64}
                      className="h-[11.8cqh] w-[11.8cqh] rounded-[3.2cqh] shadow-[0_1px_3px_rgba(0,0,0,0.09)]"
                      textClassName="text-[5.8cqh]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-[6.8cqh] font-medium leading-tight">
                          {d.label}
                        </span>
                        <span className={`shrink-0 text-[6.4cqh] tabular-nums ${subTextClass}`}>
                          {d.count}
                        </span>
                      </div>
                      <div className={`mt-[2.2cqh] h-[2cqh] w-full overflow-hidden rounded-full ${trackClass}`}>
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(8, Math.round((d.count / maxCount) * 100))}%`,
                            backgroundColor: d.color,
                          }}
                        />
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
