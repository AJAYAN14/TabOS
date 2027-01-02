import React, { useEffect, useMemo, useState } from 'react';
import { Gauge, Plus, RefreshCw } from 'lucide-react';
import type {
  AiQuotaAccountConfig,
  AiQuotaCacheMap,
  AiQuotaPercentageDisplay,
  AiQuotaSnapshot,
  AiQuotaStatus,
  AiQuotaWidgetData,
} from '../../types';
import { useAppStore } from '../../store/useAppStore';
import {
  createPreviewAiQuotaData,
  getAiQuotaProviderMeta,
  getDisplayPercent,
  sortAccountsForWidget,
} from '../../engine/aiQuota';
import {
  loadAiQuotaCache,
  refreshAllAiQuotas,
  subscribeAiQuotaCache,
} from '../../platform/aiQuotaService';
import {
  getWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';
import {
  formatCompactReset,
  getQuotaStatusMeta,
  ProviderBrandBadge,
  QuotaSegmentedBar,
  resolveQuotaAccentColor,
} from './aiQuotaVisuals';

interface AiQuotaWidgetProps {
  data: AiQuotaWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<AiQuotaWidgetData>) => void;
  onOpenModal?: () => void;
}

interface ResolvedMetric {
  mainValue: string;
  isPercent: boolean;
  isBalance: boolean;
  subText: string;
  barPercent: number;
  status: AiQuotaStatus;
  resetShort: string;
}

function getCompactStatusLabel(status: AiQuotaStatus): string {
  switch (status) {
    case 'ok':
      return '充裕';
    case 'warning':
      return '预警';
    case 'exceeded':
      return '将满';
    case 'auth-required':
      return '待授权';
    case 'error':
      return '异常';
    default:
      return '待同步';
  }
}

function resolveAccountMetric(
  snap: AiQuotaSnapshot | undefined,
  displayMode: AiQuotaPercentageDisplay
): ResolvedMetric {
  if (!snap) {
    return {
      mainValue: '--',
      isPercent: false,
      isBalance: false,
      subText: '点击刷新',
      barPercent: 0,
      status: 'idle',
      resetShort: '',
    };
  }
  if (snap.status === 'auth-required') {
    return {
      mainValue: '待授权',
      isPercent: false,
      isBalance: false,
      subText: '需登录或授权',
      barPercent: 100,
      status: snap.status,
      resetShort: '',
    };
  }
  if (snap.status === 'error') {
    return {
      mainValue: '异常',
      isPercent: false,
      isBalance: false,
      subText: snap.error || '查询失败',
      barPercent: 100,
      status: snap.status,
      resetShort: '',
    };
  }
  const primaryWin = snap.windows[0];
  if (primaryWin) {
    const shown = getDisplayPercent(primaryWin.percentage, displayMode);
    const resetShort = formatCompactReset(primaryWin.resetsAt);
    return {
      mainValue: `${Math.round(shown)}`,
      isPercent: true,
      isBalance: false,
      subText: resetShort
        ? `${resetShort}重置`
        : primaryWin.countLabel || primaryWin.label,
      barPercent: displayMode === 'remaining' ? shown : primaryWin.percentage,
      status: snap.status,
      resetShort,
    };
  }
  if (snap.balances[0]) {
    const bal = snap.balances[0];
    return {
      mainValue: bal.amount,
      isPercent: false,
      isBalance: true,
      subText: bal.detail || bal.label,
      barPercent: 100,
      status: snap.status,
      resetShort: '',
    };
  }
  return {
    mainValue: snap.summary || '正常',
    isPercent: false,
    isBalance: false,
    subText: snap.plan || '已连接',
    barPercent: 100,
    status: snap.status,
    resetShort: '',
  };
}

export const AiQuotaWidget: React.FC<AiQuotaWidgetProps> = ({
  data,
  widthCells = 2,
  heightCells = 2,
  preview = false,
  onOpenModal,
}) => {
  const surface = useWidgetSurface();
  const isDark = surface.isDark;
  const aiQuotaSettings = useAppStore((s) => s.aiQuota);
  const [cache, setCache] = useState<AiQuotaCacheMap>({});
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (preview) return;
    let active = true;
    void loadAiQuotaCache().then((loaded) => {
      if (active) setCache(loaded);
    });
    const unsub = subscribeAiQuotaCache((next) => {
      if (active) setCache(next);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [preview]);

  const previewData = useMemo(
    () => (preview ? createPreviewAiQuotaData() : null),
    [preview]
  );

  const displayMode = data.displayMode ?? aiQuotaSettings.percentageDisplay ?? 'used';
  const metricWord = displayMode === 'remaining' ? '剩余' : '已用';

  const effectiveAccounts: AiQuotaAccountConfig[] = useMemo(() => {
    if (preview && previewData) return previewData.accounts;
    return sortAccountsForWidget(
      aiQuotaSettings.accounts,
      cache,
      data.pinnedAccountIds
    );
  }, [preview, previewData, aiQuotaSettings.accounts, cache, data.pinnedAccountIds]);

  const effectiveCache: AiQuotaCacheMap =
    preview && previewData ? previewData.cache : cache;

  const isSmall = widthCells <= 2 && heightCells <= 2;
  const isMedium = widthCells > 2 && heightCells <= 2;

  const textPrimary = isDark ? 'text-white/95' : 'text-[#1c1c1e]';
  const textSecondary = isDark ? 'text-white/62' : 'text-[#66666b]';
  const textMuted = isDark ? 'text-white/44' : 'text-[#8c8c92]';
  const subtleCardBg = isDark ? 'bg-white/[0.055]' : 'bg-[#f4f5f7]';
  const trackColor = isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(120, 120, 128, 0.15)';
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';

  const warningCount = useMemo(
    () =>
      effectiveAccounts.filter((acc) => {
        const st = effectiveCache[acc.id]?.status;
        return (
          st === 'warning' ||
          st === 'exceeded' ||
          st === 'auth-required' ||
          st === 'error'
        );
      }).length,
    [effectiveAccounts, effectiveCache]
  );

  const handleRefresh = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (preview || refreshing || effectiveAccounts.length === 0) return;
    setRefreshing(true);
    void refreshAllAiQuotas(aiQuotaSettings.accounts)
      .then((next) => setCache(next))
      .finally(() => setRefreshing(false));
  };

  const surfaceStyle = getWidgetSurfaceStyle(surface);

  return (
    <div
      role="button"
      tabIndex={preview ? -1 : 0}
      className={`group/quota relative h-full w-full select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        preview ? 'pointer-events-none' : 'cursor-pointer'
      }`}
      style={{
        ...surfaceStyle,
        containerType: 'size',
        fontFamily: MAC_SYSTEM_FONT,
      }}
      onClick={() => {
        if (!preview) onOpenModal?.();
      }}
      onKeyDown={(e) => {
        if (!preview && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onOpenModal?.();
        }
      }}
    >
      {effectiveAccounts.length === 0 ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-[5cqh] p-[9cqh] text-center">
          <div
            className="flex h-[24cqh] w-[24cqh] items-center justify-center rounded-[7cqh]"
            style={{
              background: isDark
                ? 'linear-gradient(145deg, rgba(10, 132, 255, 0.22), rgba(94, 92, 230, 0.16))'
                : 'linear-gradient(145deg, rgba(0, 122, 255, 0.12), rgba(88, 86, 214, 0.08))',
              boxShadow: isDark
                ? 'inset 0 1px 0 rgba(255,255,255,0.14)'
                : 'inset 0 1px 0 rgba(255,255,255,0.8)',
            }}
          >
            <Gauge className="h-[12cqh] w-[12cqh] text-[#007aff]" strokeWidth={2} />
          </div>
          <div className="space-y-[1.8cqh]">
            <div className={`text-[8.2cqh] font-semibold tracking-tight leading-tight ${textPrimary}`}>
              AI 额度
            </div>
            <div className={`text-[5.8cqh] leading-snug ${textSecondary}`}>
              27+ 平台实时配额与余额
            </div>
          </div>
          <div className="inline-flex items-center gap-[1.8cqh] rounded-full bg-[#007aff] px-[6.5cqh] py-[2.6cqh] text-[5.8cqh] font-medium text-white shadow-xs">
            <Plus className="h-[5.8cqh] w-[5.8cqh]" strokeWidth={2.4} />
            <span>添加平台</span>
          </div>
        </div>
      ) : isSmall ? (
        (() => {
          const focus = effectiveAccounts[0];
          const meta = getAiQuotaProviderMeta(focus.providerId);
          const snap = effectiveCache[focus.id];
          const metric = resolveAccountMetric(snap, displayMode);
          const accent = resolveQuotaAccentColor(meta.color, metric.status, isDark);
          const statusMeta = getQuotaStatusMeta(metric.status, isDark);
          const secondWin = snap?.windows[1];
          const secondShown = secondWin
            ? Math.round(getDisplayPercent(secondWin.percentage, displayMode))
            : null;

          return (
            <div className="relative flex h-full w-full flex-col justify-between p-[9.5cqh]">
              <div className="flex items-center justify-between gap-[2.5cqh]">
                <div className="flex min-w-0 items-center gap-[3.5cqh]">
                  <ProviderBrandBadge
                    meta={meta}
                    isDark={isDark}
                    className="h-[16.5cqh] w-[16.5cqh] rounded-[4.6cqh]"
                    textClassName="text-[6cqh]"
                  />
                  <div className="min-w-0">
                    <div className={`truncate text-[7.6cqh] font-semibold leading-tight ${textPrimary}`}>
                      {focus.name}
                    </div>
                    <div className={`truncate text-[5.4cqh] leading-tight ${textMuted}`}>
                      {snap?.plan || (focus.authMode === 'browser' ? '浏览器登录' : 'API 密钥')}
                    </div>
                  </div>
                </div>

                <div className="relative shrink-0">
                  <span
                    className={`inline-flex items-center rounded-full px-[3.2cqh] py-[1.4cqh] text-[5.4cqh] font-medium leading-none transition-opacity duration-200 ${
                      !preview && !refreshing ? 'group-hover/quota:opacity-0' : ''
                    } ${refreshing ? 'opacity-0' : ''}`}
                    style={{
                      backgroundColor: statusMeta.softBg,
                      color: statusMeta.textColor,
                    }}
                  >
                    {getCompactStatusLabel(metric.status)}
                  </span>
                  {!preview && (
                    <button
                      type="button"
                      onClick={handleRefresh}
                      title="刷新额度"
                      className={`absolute inset-0 m-auto flex h-[11.5cqh] w-[11.5cqh] items-center justify-center rounded-full transition-opacity duration-200 cursor-pointer ${
                        refreshing
                          ? 'opacity-100'
                          : 'opacity-0 group-hover/quota:opacity-100'
                      } ${
                        isDark
                          ? 'bg-white/[0.1] text-white/85 hover:bg-white/[0.16]'
                          : 'bg-black/[0.06] text-[#1c1c1e] hover:bg-black/[0.1]'
                      }`}
                    >
                      <RefreshCw
                        className={`h-[5.6cqh] w-[5.6cqh] ${refreshing ? 'animate-spin' : ''}`}
                      />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-baseline gap-[1cqh] tabular-nums leading-none tracking-[-0.03em]">
                <span
                  className={`truncate font-semibold ${
                    metric.isPercent ? 'text-[23cqh]' : 'text-[16.5cqh]'
                  } ${textPrimary}`}
                >
                  {metric.mainValue}
                </span>
                {metric.isPercent && (
                  <span className={`text-[10cqh] font-medium ${textSecondary}`}>%</span>
                )}
                <span className={`ml-auto shrink-0 text-[5.6cqh] font-normal ${textMuted}`}>
                  {metric.isBalance ? '可用余额' : metricWord}
                </span>
              </div>

              <div className="space-y-[2.6cqh]">
                {!metric.isBalance ? (
                  <QuotaSegmentedBar
                    percent={metric.barPercent}
                    color={accent}
                    trackColor={trackColor}
                    segments={10}
                    heightClass="h-[3.8cqh]"
                    gapClass="gap-[1.4cqh]"
                  />
                ) : (
                  <div className={`h-[1px] w-full`} style={{ backgroundColor: dividerColor }} />
                )}
                <div className={`flex items-center justify-between gap-[2cqh] text-[5.5cqh] tabular-nums ${textMuted}`}>
                  <span className="truncate">
                    {metric.isPercent && metric.resetShort
                      ? `5h · ${metric.resetShort}`
                      : metric.subText}
                  </span>
                  {secondShown !== null ? (
                    <span className="shrink-0 font-medium">周 {secondShown}%</span>
                  ) : effectiveAccounts.length > 1 ? (
                    <span className="shrink-0">+{effectiveAccounts.length - 1}</span>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })()
      ) : isMedium ? (
        effectiveAccounts.length === 1 ? (
          (() => {
            const focus = effectiveAccounts[0];
            const meta = getAiQuotaProviderMeta(focus.providerId);
            const snap = effectiveCache[focus.id];
            const metric = resolveAccountMetric(snap, displayMode);
            const accent = resolveQuotaAccentColor(meta.color, metric.status, isDark);
            const statusMeta = getQuotaStatusMeta(metric.status, isDark);

            return (
              <div className="relative flex h-full w-full flex-col justify-between px-[5cqw] py-[8cqh]">
                <div className="flex items-center justify-between gap-[3cqw]">
                  <div className="flex min-w-0 items-center gap-[2.8cqw]">
                    <ProviderBrandBadge
                      meta={meta}
                      isDark={isDark}
                      className="h-[19cqh] w-[19cqh] rounded-[5.2cqh]"
                      textClassName="text-[7cqh]"
                    />
                    <div className="min-w-0">
                      <div className={`truncate text-[9.5cqh] font-semibold leading-tight ${textPrimary}`}>
                        {focus.name}
                      </div>
                      <div className={`mt-[0.8cqh] truncate text-[6cqh] ${textMuted}`}>
                        {snap?.plan || (focus.authMode === 'browser' ? '浏览器登录态' : 'API 密钥')}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-[2cqw]">
                    <span
                      className="rounded-full px-[2.4cqw] py-[1.4cqh] text-[5.6cqh] font-medium leading-none"
                      style={{ backgroundColor: statusMeta.softBg, color: statusMeta.textColor }}
                    >
                      {getCompactStatusLabel(metric.status)}
                    </span>
                    <div className="flex items-baseline tabular-nums leading-none">
                      <span className={`text-[15cqh] font-semibold tracking-[-0.03em] ${textPrimary}`}>
                        {metric.mainValue}
                      </span>
                      {metric.isPercent && (
                        <span className={`ml-[0.5cqw] text-[8.2cqh] ${textSecondary}`}>%</span>
                      )}
                    </div>
                  </div>
                </div>

                {snap?.windows && snap.windows.length > 0 ? (
                  <div className="space-y-[4.2cqh]">
                    {snap.windows.slice(0, 2).map((win) => {
                      const shown = getDisplayPercent(win.percentage, displayMode);
                      const barPct = displayMode === 'remaining' ? shown : win.percentage;
                      const resetShort = formatCompactReset(win.resetsAt);
                      return (
                        <div key={win.id} className="space-y-[1.8cqh]">
                          <div className="flex items-center justify-between text-[5.9cqh] tabular-nums">
                            <span className={textSecondary}>{win.label}</span>
                            <span className={`font-medium ${textPrimary}`}>
                              {Math.round(shown)}%
                              {resetShort ? (
                                <span className={`ml-[1.5cqw] font-normal ${textMuted}`}>
                                  {resetShort}重置
                                </span>
                              ) : null}
                            </span>
                          </div>
                          <QuotaSegmentedBar
                            percent={barPct}
                            color={accent}
                            trackColor={trackColor}
                            segments={16}
                            heightClass="h-[3.8cqh]"
                            gapClass="gap-[0.9cqw]"
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className={`text-[6.6cqh] ${textSecondary}`}>{metric.subText}</div>
                )}
              </div>
            );
          })()
        ) : (
          <div className="relative flex h-full w-full flex-col justify-between px-[4.6cqw] py-[7.5cqh]">
            <div className="flex items-center justify-between gap-[2cqw]">
              <div className="flex min-w-0 items-center gap-[2cqw]">
                <span className={`text-[7.2cqh] font-semibold tracking-tight ${textPrimary}`}>
                  AI 额度
                </span>
                <span className={`truncate text-[5.8cqh] ${warningCount > 0 ? '' : textMuted}`}
                  style={warningCount > 0 ? { color: isDark ? '#ffb340' : '#c26700' } : undefined}
                >
                  {warningCount > 0 ? `${warningCount} 项预警` : '全部充裕'}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-[1.8cqw]">
                <span className={`text-[5.5cqh] ${textMuted} transition-opacity duration-200 ${
                  !preview && !refreshing ? 'group-hover/quota:opacity-0' : ''
                } ${refreshing ? 'opacity-0' : ''}`}>
                  5h 主轨 / 周 · {metricWord}
                </span>
                {!preview && (
                  <button
                    type="button"
                    onClick={handleRefresh}
                    title="刷新全部"
                    className={`absolute top-[6cqh] right-[4cqw] flex h-[11.5cqh] w-[11.5cqh] items-center justify-center rounded-full transition-opacity duration-200 cursor-pointer ${
                      refreshing ? 'opacity-100' : 'opacity-0 group-hover/quota:opacity-100'
                    } ${
                      isDark
                        ? 'bg-white/[0.1] text-white/85 hover:bg-white/[0.16]'
                        : 'bg-black/[0.06] text-[#1c1c1e] hover:bg-black/[0.1]'
                    }`}
                  >
                    <RefreshCw className={`h-[5.4cqh] w-[5.4cqh] ${refreshing ? 'animate-spin' : ''}`} />
                  </button>
                )}
              </div>
            </div>

            <div className="mt-[2.5cqh] flex min-h-0 flex-1 flex-col justify-center gap-[5.2cqh]">
              {effectiveAccounts.slice(0, 4).map((acc) => {
                const meta = getAiQuotaProviderMeta(acc.providerId);
                const snap = effectiveCache[acc.id];
                const metric = resolveAccountMetric(snap, displayMode);
                const accent = resolveQuotaAccentColor(meta.color, metric.status, isDark);
                const secondWin = snap?.windows[1];
                const secondShown = secondWin
                  ? Math.round(getDisplayPercent(secondWin.percentage, displayMode))
                  : null;

                return (
                  <div key={acc.id} className="flex items-center gap-[2.4cqw]">
                    <ProviderBrandBadge
                      meta={meta}
                      isDark={isDark}
                      className="h-[11.2cqh] w-[11.2cqh] rounded-[3.2cqh]"
                      textClassName="text-[4.6cqh]"
                    />
                    <span className={`w-[16cqw] shrink-0 truncate text-[6.5cqh] font-medium ${textPrimary}`}>
                      {acc.name}
                    </span>

                    {metric.isBalance ? (
                      <div className={`flex min-w-0 flex-1 items-center gap-[2cqw] text-[5.6cqh] ${textMuted}`}>
                        <span className="h-[1px] flex-1" style={{ backgroundColor: dividerColor }} />
                        <span className="truncate">{metric.subText}</span>
                      </div>
                    ) : (
                      <div className="min-w-0 flex-1">
                        <QuotaSegmentedBar
                          percent={metric.barPercent}
                          color={accent}
                          trackColor={trackColor}
                          segments={14}
                          heightClass="h-[3.3cqh]"
                          gapClass="gap-[0.65cqw]"
                        />
                      </div>
                    )}

                    <div className="flex w-[15.5cqw] shrink-0 items-baseline justify-end text-right tabular-nums leading-none">
                      <span className={`text-[6.6cqh] font-semibold ${textPrimary}`}>
                        {metric.mainValue}
                        {metric.isPercent ? '%' : ''}
                      </span>
                      {secondShown !== null && (
                        <span className={`ml-[0.5cqw] text-[5.4cqh] ${textMuted}`}>
                          /{secondShown}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : (
        <div className="flex h-full w-full flex-col justify-between p-[5.2cqh]">
          <div className="flex items-start justify-between gap-[2cqw]">
            <div className="min-w-0">
              <div className={`text-[4.6cqh] font-semibold tracking-tight leading-tight ${textPrimary}`}>
                AI 额度监控
              </div>
              <div className={`mt-[0.8cqh] truncate text-[3.2cqh] ${textMuted}`}>
                {warningCount > 0
                  ? `${warningCount} 个平台接近上限，建议优先切换`
                  : `${effectiveAccounts.length} 个平台配额健康 · 实时同步`}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-[1.8cqw]">
              <span className={`rounded-full px-[2.4cqw] py-[1cqh] text-[2.9cqh] font-medium ${subtleCardBg} ${textSecondary}`}>
                {metricWord}口径
              </span>
              {!preview && (
                <button
                  type="button"
                  onClick={handleRefresh}
                  title="刷新全部"
                  className={`flex h-[6.8cqh] w-[6.8cqh] items-center justify-center rounded-full transition-colors cursor-pointer ${
                    isDark
                      ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.15]'
                      : 'bg-black/[0.05] text-[#6e6e73] hover:bg-black/[0.1]'
                  }`}
                >
                  <RefreshCw
                    className={`h-[3.5cqh] w-[3.5cqh] ${refreshing ? 'animate-spin' : ''}`}
                  />
                </button>
              )}
            </div>
          </div>

          <div className="mt-[2.8cqh] flex min-h-0 flex-1 flex-col justify-evenly gap-[2.8cqh]">
            {effectiveAccounts.slice(0, 5).map((acc) => {
              const meta = getAiQuotaProviderMeta(acc.providerId);
              const snap = effectiveCache[acc.id];
              const metric = resolveAccountMetric(snap, displayMode);
              const accent = resolveQuotaAccentColor(meta.color, metric.status, isDark);
              const statusMeta = getQuotaStatusMeta(metric.status, isDark);
              const secondWin = snap?.windows[1];
              const secondShown = secondWin
                ? Math.round(getDisplayPercent(secondWin.percentage, displayMode))
                : null;
              const secondReset = secondWin ? formatCompactReset(secondWin.resetsAt) : '';

              if (metric.isBalance) {
                return (
                  <div
                    key={acc.id}
                    className={`flex items-center justify-between gap-[3cqw] rounded-[4cqh] px-[3.5cqw] py-[2.8cqh] ${subtleCardBg}`}
                  >
                    <div className="flex min-w-0 items-center gap-[2.6cqw]">
                      <ProviderBrandBadge
                        meta={meta}
                        isDark={isDark}
                        className="h-[8.2cqh] w-[8.2cqh] rounded-[2.4cqh]"
                        textClassName="text-[3cqh]"
                      />
                      <div className="min-w-0">
                        <div className={`truncate text-[3.8cqh] font-semibold leading-tight ${textPrimary}`}>
                          {acc.name}
                        </div>
                        <div className={`truncate text-[2.9cqh] leading-tight ${textMuted}`}>
                          {metric.subText}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right tabular-nums leading-tight">
                      <div className={`text-[5cqh] font-semibold ${textPrimary}`}>
                        {metric.mainValue}
                      </div>
                      <div className="text-[2.8cqh]" style={{ color: statusMeta.textColor }}>
                        {snap?.plan || getCompactStatusLabel(metric.status)}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div key={acc.id} className="space-y-[1.4cqh]">
                  <div className="flex items-center justify-between gap-[2cqw] text-[3.5cqh]">
                    <div className="flex min-w-0 items-center gap-[2cqw]">
                      <ProviderBrandBadge
                        meta={meta}
                        isDark={isDark}
                        className="h-[6.4cqh] w-[6.4cqh] rounded-[1.9cqh]"
                        textClassName="text-[2.4cqh]"
                      />
                      <span className={`truncate font-semibold ${textPrimary}`}>{acc.name}</span>
                      {snap?.plan && (
                        <span className={`hidden sm:inline truncate text-[2.9cqh] ${textMuted}`}>
                          {snap.plan}
                        </span>
                      )}
                    </div>
                    <span
                      className="shrink-0 font-semibold tabular-nums"
                      style={{
                        color: metric.status === 'ok' || metric.status === 'idle' ? undefined : statusMeta.textColor,
                      }}
                    >
                      <span className={metric.status === 'ok' || metric.status === 'idle' ? textPrimary : ''}>
                        {metric.mainValue}
                        {metric.isPercent ? '%' : ''}
                      </span>
                      {metric.resetShort && (
                        <span className={`ml-[1.2cqw] text-[2.9cqh] font-normal ${textMuted}`}>
                          · {metric.resetShort}重置
                        </span>
                      )}
                    </span>
                  </div>

                  <QuotaSegmentedBar
                    percent={metric.barPercent}
                    color={accent}
                    trackColor={trackColor}
                    segments={20}
                    heightClass="h-[1.9cqh]"
                    gapClass="gap-[0.55cqw]"
                  />

                  <div className={`flex items-center justify-between text-[2.8cqh] tabular-nums ${textMuted}`}>
                    <span className="truncate">
                      {secondShown !== null
                        ? `${secondWin?.label ?? '周窗口'} ${secondShown}%${secondReset ? ` · ${secondReset}重置` : ''}`
                        : metric.subText}
                    </span>
                    <span className="shrink-0">{getCompactStatusLabel(metric.status)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
