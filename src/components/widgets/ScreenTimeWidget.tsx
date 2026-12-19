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

const PREVIEW_STATS = {
  totalVisits: 46,
  uniqueDomains: 12,
  topDomains: [
    { domain: 'github.com', count: 16, color: DOMAIN_COLORS[0] },
    { domain: 'react.dev', count: 11, color: DOMAIN_COLORS[1] },
    { domain: 'bilibili.com', count: 9, color: DOMAIN_COLORS[2] },
    { domain: 'zhihu.com', count: 5, color: DOMAIN_COLORS[3] },
  ],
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
  const [stats, setStats] = useState<{
    totalVisits: number;
    uniqueDomains: number;
    topDomains: DomainStat[];
  }>(preview ? PREVIEW_STATS : { totalVisits: 0, uniqueDomains: 0, topDomains: [] });

  const isExt = isExtensionEnv();
  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark';
  const is1x1 = widthCells === 1 && heightCells === 1;
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const loadStats = useCallback(async () => {
    if (preview || !isExt) return;
    const canHist = await hasOptionalPermissions(['history']);
    setHasPerm(canHist);
    if (!canHist) return;

    const rows = await queryBrowserHistory({
      range: 'today',
      sortBy: 'recent',
      maxResults: 300,
    });
    const domainCounts = new Map<string, number>();
    for (const row of rows) {
      const domain = formatDisplayDomain(row.url);
      if (!domain) continue;
      domainCounts.set(domain, (domainCounts.get(domain) ?? 0) + 1);
    }

    const sorted = Array.from(domainCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([domain, count], idx) => ({
        domain,
        count,
        color: DOMAIN_COLORS[idx % DOMAIN_COLORS.length],
      }));

    setStats({
      totalVisits: rows.length,
      uniqueDomains: domainCounts.size,
      topDomains: sorted,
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
        {!is1x1 && hasPerm && (isExt || preview) && (
          <span className={`text-[1.1vmin] tabular-nums ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`}>
            {stats.uniqueDomains} {t.screenTimeUniqueSites}
          </span>
        )}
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
          actionLabel={is1x1 ? undefined : t.grantHistoryPermission}
          isDark={isDark}
          onAction={() => void handleGrant()}
        />
      ) : is1x1 ? (
        <div className="flex flex-1 flex-col justify-end">
          <div className="text-[4.2vmin] font-semibold leading-none text-[#34c759] tabular-nums">
            {stats.totalVisits}
          </div>
          <div className={`mt-[0.4vmin] truncate text-[1.15vmin] ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`}>
            {t.screenTimeVisitsToday} · {stats.uniqueDomains} {t.screenTimeUniqueSites}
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
