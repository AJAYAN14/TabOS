import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import type { ScreenTimeWidgetData } from '../../types';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  formatDisplayDomain,
  hasOptionalPermissions,
  isExtensionEnv,
  queryBrowserHistory,
  requestOptionalPermissions,
} from '../../platform/browser';
import { ExtensionPermissionCard } from './BrowserWidgetShared';
import {
  getMacWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';

interface ScreenTimeWidgetProps {
  data: ScreenTimeWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
}

interface DomainStat {
  domain: string;
  count: number;
  color: string;
}

const DOMAIN_COLORS = ['#007aff', '#34c759', '#ff9500', '#af52de'];
const EMPTY_BUCKETS = Array<number>(12).fill(0);

const PREVIEW_STATS = {
  totalVisits: 46,
  uniqueDomains: 12,
  topDomains: [
    { domain: 'github.com', count: 16, color: DOMAIN_COLORS[0] },
    { domain: 'react.dev', count: 11, color: DOMAIN_COLORS[1] },
    { domain: 'bilibili.com', count: 9, color: DOMAIN_COLORS[2] },
    { domain: 'zhihu.com', count: 5, color: DOMAIN_COLORS[3] },
  ],
  hourlyBuckets: [0, 0, 0, 2, 6, 9, 4, 11, 7, 4, 3, 0],
  deltaPercent: 18 as number | null,
};

export const ScreenTimeWidget: React.FC<ScreenTimeWidgetProps> = ({
  data,
  widthCells = 2,
  heightCells = 1,
  preview = false,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const [hasPerm, setHasPerm] = useState<boolean | null>(preview ? true : null);
  const [hoveredBucket, setHoveredBucket] = useState<number | null>(null);
  const [stats, setStats] = useState<{
    totalVisits: number;
    uniqueDomains: number;
    topDomains: DomainStat[];
    hourlyBuckets: number[];
    deltaPercent: number | null;
  }>(
    preview
      ? PREVIEW_STATS
      : {
          totalVisits: 0,
          uniqueDomains: 0,
          topDomains: [],
          hourlyBuckets: EMPTY_BUCKETS,
          deltaPercent: null,
        }
  );

  const isExt = isExtensionEnv();
  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const isGlass = surface === 'glass';
  const is1x1 = widthCells === 1 && heightCells === 1;
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const loadStats = useCallback(async () => {
    if (preview || !isExt) return;
    const canHist = await hasOptionalPermissions(['history']);
    setHasPerm(canHist);
    if (!canHist) return;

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
      }),
    ]);

    const domainCounts = new Map<string, number>();
    const hourlyBuckets = Array<number>(12).fill(0);
    for (const row of rows) {
      const domain = formatDisplayDomain(row.url);
      if (domain) {
        domainCounts.set(domain, (domainCounts.get(domain) ?? 0) + 1);
      }
      if (row.lastVisitTime > 0) {
        const hour = new Date(row.lastVisitTime).getHours();
        const bucketIdx = Math.min(11, Math.max(0, Math.floor(hour / 2)));
        hourlyBuckets[bucketIdx] += 1;
      }
    }

    const sorted = Array.from(domainCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([domain, count], idx) => ({
        domain,
        count,
        color: DOMAIN_COLORS[idx % DOMAIN_COLORS.length],
      }));

    const deltaPercent =
      yesterdayRows.length > 0
        ? Math.round(((rows.length - yesterdayRows.length) / yesterdayRows.length) * 100)
        : null;

    setStats({
      totalVisits: rows.length,
      uniqueDomains: domainCounts.size,
      topDomains: sorted,
      hourlyBuckets,
      deltaPercent,
    });
  }, [isExt, preview]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const handleGrant = async () => {
    await requestOptionalPermissions(['history']);
    await loadStats();
  };

  const surfaceStyle: React.CSSProperties = {
    ...getMacWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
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

  const deltaPillClass = (() => {
    if (stats.deltaPercent === null) return '';
    if (stats.deltaPercent >= 0) {
      if (isGlass) return 'bg-[#34c759]/25 text-[#86efac]';
      return isDark ? 'bg-[#34c759]/18 text-[#4ade80]' : 'bg-[#34c759]/13 text-[#1b8a39]';
    }
    if (isGlass) return 'bg-white/18 text-white/80';
    return isDark ? 'bg-white/12 text-white/70' : 'bg-black/6 text-[#636366]';
  })();

  const subTextClass = isGlass ? 'text-white/72' : isDark ? 'text-white/55' : 'text-[#8e8e93]';
  const emptyBarClass = isGlass ? 'bg-white/16' : isDark ? 'bg-white/11' : 'bg-black/6';

  return (
    <div
      style={surfaceStyle}
      className={`flex h-full w-full flex-col justify-between p-[1.7vmin] select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1d1d1f]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-[0.65vmin]">
          <span className="flex h-[2.4vmin] w-[2.4vmin] shrink-0 items-center justify-center rounded-lg bg-[#34c759] text-white">
            <BarChart3 className="h-[1.35vmin] w-[1.35vmin]" />
          </span>
          <span className="truncate text-[1.35vmin] font-semibold">{t.screenTimeWidget}</span>
        </div>
        {hasPerm && (isExt || preview) && (
          <span className={`shrink-0 text-[1.08vmin] tabular-nums ${subTextClass}`}>
            {is1x1
              ? hoveredBucket !== null
                ? formatBucketLabel(hoveredBucket)
                : `${stats.uniqueDomains} ${t.screenTimeSitesShort}`
              : `${stats.uniqueDomains} ${t.screenTimeUniqueSites}`}
          </span>
        )}
      </div>

      {!preview && !isExt ? (
        <ExtensionPermissionCard
          title={t.extensionRequiredTitle}
          desc={t.extensionOnlyCardDesc}
          isDark={isDark}
          compact={is1x1}
        />
      ) : hasPerm === false ? (
        <ExtensionPermissionCard
          title={t.historyAuthTitle}
          desc={t.historyAuthDesc}
          actionLabel={t.grantHistoryPermission}
          isDark={isDark}
          compact={is1x1}
          onAction={() => void handleGrant()}
        />
      ) : is1x1 ? (
        <div className="flex min-h-0 flex-1 flex-col justify-between pt-[0.45vmin]">
          <div className="flex items-baseline gap-[0.5vmin]">
            <span className="text-[3.4vmin] font-semibold leading-none tracking-tight tabular-nums">
              {stats.totalVisits}
            </span>
            <span className={`truncate text-[1.05vmin] ${subTextClass}`}>
              {t.screenTimeVisitsUnit}
            </span>
            {stats.deltaPercent !== null && (
              <span
                className={`ml-auto shrink-0 rounded-full px-[0.6vmin] py-[0.16vmin] text-[0.95vmin] font-medium leading-tight tabular-nums ${deltaPillClass}`}
              >
                {stats.deltaPercent >= 0 ? '↑' : '↓'}
                {Math.abs(stats.deltaPercent)}%
              </span>
            )}
          </div>

          <div className="mt-auto pt-[0.55vmin]">
            <div
              className="relative flex h-[6.6vmin] items-end gap-[0.42vmin]"
              onMouseLeave={() => setHoveredBucket(null)}
            >
              {avgLineBottomPct > 0 && (
                <div
                  className={`pointer-events-none absolute right-0 left-0 border-t border-dashed ${
                    isGlass ? 'border-white/30' : isDark ? 'border-white/18' : 'border-black/15'
                  }`}
                  style={{ bottom: `${avgLineBottomPct}%` }}
                />
              )}
              {stats.hourlyBuckets.map((count, idx) => {
                const isPeak = maxBucket > 0 && count === maxBucket;
                const isHovered = hoveredBucket === idx;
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
                      className={`w-full rounded-t-[0.35vmin] rounded-b-[0.18vmin] transition-all duration-150 ${
                        count === 0 ? emptyBarClass : ''
                      }`}
                      style={{
                        height: `${heightPct}%`,
                        ...(count > 0
                          ? {
                              backgroundColor:
                                isPeak || isHovered ? '#34c759' : 'rgba(52, 199, 89, 0.52)',
                            }
                          : undefined),
                      }}
                    />
                  </div>
                );
              })}
            </div>
            <div
              className={`mt-[0.45vmin] flex items-center justify-between text-[0.92vmin] leading-none tabular-nums ${subTextClass}`}
            >
              <span>00{t.screenTimeHourSuffix}</span>
              <span>12{t.screenTimeHourSuffix}</span>
              <span>24{t.screenTimeHourSuffix}</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-end gap-[0.65vmin] pt-[0.5vmin]">
          {is2x2 && (
            <div className="flex items-baseline gap-[0.8vmin] pb-[0.3vmin]">
              <span className="text-[3.6vmin] font-semibold leading-none tabular-nums">
                {stats.totalVisits}
              </span>
              <span className={`text-[1.2vmin] ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`}>
                {t.screenTimeVisitsToday}
              </span>
            </div>
          )}

          {stats.topDomains.slice(0, is2x2 ? 4 : 2).map((d) => (
            <div key={d.domain} className="space-y-[0.25vmin]">
              <div className="flex items-center justify-between text-[1.12vmin]">
                <span className="truncate font-medium">{d.domain}</span>
                <span className={`shrink-0 tabular-nums ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`}>
                  {d.count}
                </span>
              </div>
              <div className={`h-[0.55vmin] w-full overflow-hidden rounded-full ${isDark ? 'bg-white/10' : 'bg-black/6'}`}>
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.round((d.count / maxCount) * 100)}%`,
                    backgroundColor: d.color,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
