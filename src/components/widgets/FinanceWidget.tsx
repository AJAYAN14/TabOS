import React, { useMemo } from 'react';
import { CalendarClock, ChevronRight, Landmark, PlusCircle } from 'lucide-react';
import type { FinanceLoanContract, FinanceWidgetData, FinanceWidgetViewMode } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import {
  computeFinanceLoanOverview,
  createSampleCdbStudentLoans,
  formatCny,
} from '../../engine/finance';
import {
  getWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';

interface FinanceWidgetProps {
  data: FinanceWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<FinanceWidgetData>) => void;
  onOpenModal?: () => void;
}

const PREVIEW_SAMPLE_LOANS: FinanceLoanContract[] = createSampleCdbStudentLoans(
  new Date(2027, 0, 1)
).map((item, idx) => ({
  ...item,
  id: `preview-loan-${idx}`,
  createdAt: 1700000000000 + idx,
}));

export const FinanceWidget: React.FC<FinanceWidgetProps> = ({
  data,
  widthCells = 2,
  heightCells = 2,
  preview = false,
  onUpdate,
  onOpenModal,
}) => {
  const surface = useWidgetSurface();
  const isDark = surface.isDark;
  const lang = useAppStore((s) => s.settings.lang);
  const storeLoans = useAppStore((s) => s.financeLoans);
  const isZh = lang === 'zh-CN' || lang === 'zh-TW';

  const viewMode: FinanceWidgetViewMode = data.viewMode === 'monthly' ? 'monthly' : 'annual';
  const effectiveLoans = useMemo(() => {
    const list = Array.isArray(storeLoans) ? storeLoans : [];
    if (preview && list.length === 0) {
      return PREVIEW_SAMPLE_LOANS;
    }
    return list;
  }, [preview, storeLoans]);

  const overview = useMemo(
    () => computeFinanceLoanOverview(effectiveLoans),
    [effectiveLoans]
  );

  const isSmall = widthCells <= 2 && heightCells <= 2;
  const isMedium = widthCells >= 4 && heightCells <= 2;
  const isLarge = widthCells >= 4 && heightCells >= 4;

  const textPrimary = isDark ? 'text-white/95' : 'text-[#1c1c1e]';
  const textSecondary = isDark ? 'text-white/60' : 'text-[#6e6e73]';
  const textMuted = isDark ? 'text-white/42' : 'text-[#8e8e93]';
  const cardSubBg = isDark ? 'bg-white/[0.06]' : 'bg-[#f5f5f7]';
  const dividerBorder = isDark ? 'border-white/[0.08]' : 'border-black/[0.06]';
  const accentText = isDark ? 'text-[#30d158]' : 'text-[#16a34a]';
  const accentBg = isDark ? 'bg-[#30d158]' : 'bg-[#16a34a]';
  const accentSoftBg = isDark ? 'bg-[#30d158]/16 text-[#30d158]' : 'bg-[#16a34a]/12 text-[#15803d]';

  const handleToggleMode = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (preview || !onUpdate) return;
    onUpdate({ viewMode: viewMode === 'annual' ? 'monthly' : 'annual' });
  };

  const primaryAmount =
    viewMode === 'monthly' ? overview.monthlyReserveAmount : overview.currentYearDue;
  const primaryLabel =
    viewMode === 'monthly'
      ? isZh
        ? '月均预留'
        : 'Monthly Reserve'
      : isZh
      ? `${overview.currentYear}年应还`
      : `${overview.currentYear} Due`;

  const secondaryLabel =
    viewMode === 'monthly'
      ? isZh
        ? `${overview.currentYear}年共 ${formatCny(overview.currentYearDue)}`
        : `${overview.currentYear}: ${formatCny(overview.currentYearDue)}`
      : isZh
      ? `月均约 ${formatCny(overview.monthlyReserveAmount)}`
      : `~${formatCny(overview.monthlyReserveAmount)}/mo`;

  const nextDueShort = overview.nextDueDate
    ? overview.nextDueDate.slice(5)
    : null;
  const nextDueCountdown =
    overview.daysUntilNextDue === null
      ? null
      : overview.daysUntilNextDue === 0
      ? isZh
        ? '今天到期'
        : 'Due today'
      : overview.daysUntilNextDue > 0
      ? isZh
        ? `${overview.daysUntilNextDue}天后`
        : `in ${overview.daysUntilNextDue}d`
      : isZh
      ? `逾期${Math.abs(overview.daysUntilNextDue)}天`
      : `${Math.abs(overview.daysUntilNextDue)}d overdue`;

  const hasLoans = effectiveLoans.length > 0;

  return (
    <div
      role="button"
      tabIndex={preview ? -1 : 0}
      onClick={() => {
        if (!preview) onOpenModal?.();
      }}
      onKeyDown={(e) => {
        if (!preview && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onOpenModal?.();
        }
      }}
      style={{ ...getWidgetSurfaceStyle(surface), fontFamily: MAC_SYSTEM_FONT }}
      className={`relative flex h-full w-full flex-col overflow-hidden select-none ${MAC_WIDGET_RADIUS_CLASS} ${textPrimary} ${
        preview ? 'pointer-events-none' : 'cursor-pointer'
      }`}
    >
      {/* 2x2 紧凑视图 */}
      {isSmall && (
        <div className="flex h-full flex-col justify-between p-3.5">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] ${accentSoftBg}`}
              >
                <Landmark className="h-3.5 w-3.5" strokeWidth={2.2} />
              </span>
              <span className={`truncate text-[12px] font-semibold ${textSecondary}`}>
                {isZh ? '助学贷款' : 'Loans'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleToggleMode}
              title={isZh ? '切换按年/按月视图' : 'Toggle Year/Month'}
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                isDark
                  ? 'bg-white/10 text-white/85 hover:bg-white/16'
                  : 'bg-black/[0.06] text-[#1c1c1e] hover:bg-black/[0.10]'
              }`}
            >
              {viewMode === 'annual' ? (isZh ? '按年' : 'Yr') : isZh ? '按月' : 'Mo'}
            </button>
          </div>

          {hasLoans ? (
            <>
              <div className="my-auto py-1">
                <div className={`text-[11px] font-medium ${textMuted}`}>{primaryLabel}</div>
                <div className="mt-0.5 truncate text-[22px] font-bold tracking-[-0.03em] tabular-nums leading-tight">
                  {formatCny(primaryAmount)}
                </div>
                <div className={`mt-0.5 truncate text-[10px] tabular-nums ${textSecondary}`}>
                  {secondaryLabel}
                </div>
              </div>

              <div className="flex items-center justify-between gap-1 text-[10px]">
                <span className={`truncate font-medium tabular-nums ${accentText}`}>
                  {nextDueShort ? `${nextDueShort}` : isZh ? '全部已还' : 'All paid'}
                </span>
                {nextDueCountdown && (
                  <span className={`shrink-0 tabular-nums ${textMuted}`}>{nextDueCountdown}</span>
                )}
              </div>
            </>
          ) : (
            <div className="my-auto flex flex-col items-start gap-1.5">
              <div className={`text-[13px] font-semibold ${textPrimary}`}>
                {isZh ? '暂无贷款记录' : 'No loans yet'}
              </div>
              <div className={`inline-flex items-center gap-1 text-[11px] font-medium ${accentText}`}>
                <PlusCircle className="h-3.5 w-3.5" />
                <span>{isZh ? '点击添加' : 'Tap to add'}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4x2 横向宽卡片 */}
      {isMedium && (
        <div className="flex h-full flex-col justify-between p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] ${accentSoftBg}`}
              >
                <Landmark className="h-3.5 w-3.5" strokeWidth={2.2} />
              </span>
              <span className="truncate text-[13px] font-semibold">
                {isZh ? '财务 · 助学贷款' : 'Finance · Student Loans'}
              </span>
              {hasLoans && (
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${cardSubBg} ${textSecondary}`}
                >
                  {overview.contractCount}
                  {isZh ? '笔' : ' loans'}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleToggleMode}
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                isDark
                  ? 'bg-white/10 text-white/85 hover:bg-white/16'
                  : 'bg-black/[0.06] text-[#1c1c1e] hover:bg-black/[0.10]'
              }`}
            >
              {viewMode === 'annual'
                ? isZh
                  ? '按年视图'
                  : 'Yearly'
                : isZh
                ? '按月预留'
                : 'Monthly'}
            </button>
          </div>

          {hasLoans ? (
            <div className="mt-2 grid flex-1 grid-cols-[1.15fr_1fr] items-center gap-3">
              <div className="flex flex-col justify-between h-full">
                <div>
                  <div className={`text-[11px] font-medium ${textMuted}`}>{primaryLabel}</div>
                  <div className="mt-0.5 truncate text-[24px] font-bold tracking-[-0.03em] tabular-nums leading-tight">
                    {formatCny(primaryAmount)}
                  </div>
                  <div className={`mt-0.5 truncate text-[11px] tabular-nums ${textSecondary}`}>
                    {secondaryLabel}
                  </div>
                </div>
                <div className="mt-2">
                  <div className="flex items-center justify-between text-[10px] tabular-nums">
                    <span className={textMuted}>{isZh ? '本金进度' : 'Principal'}</span>
                    <span className={`font-semibold ${accentText}`}>{overview.progressPercent}%</span>
                  </div>
                  <div
                    className={`mt-1 h-1.5 w-full overflow-hidden rounded-full ${
                      isDark ? 'bg-white/10' : 'bg-black/[0.07]'
                    }`}
                  >
                    <div
                      className={`h-full rounded-full ${accentBg}`}
                      style={{ width: `${Math.max(4, overview.progressPercent)}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className={`flex h-full flex-col justify-center gap-1.5 rounded-[12px] px-3 py-2 ${cardSubBg}`}>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className={textMuted}>{isZh ? '下次还款' : 'Next Due'}</span>
                  <span className={`font-semibold tabular-nums ${accentText}`}>
                    {overview.nextDueDate ? overview.nextDueDate : isZh ? '已结清' : 'Paid'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className={textMuted}>{isZh ? '当期应还' : 'Next Amt'}</span>
                  <span className="font-semibold tabular-nums">
                    {formatCny(overview.nextDueAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className={textMuted}>{isZh ? '待还本金' : 'Remaining'}</span>
                  <span className="font-semibold tabular-nums">
                    {formatCny(overview.totalRemainingPrincipal, true)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-between">
              <div>
                <div className="text-[14px] font-semibold">
                  {isZh ? '开始追踪你的助学贷款还款计划' : 'Track your student loan schedule'}
                </div>
                <div className={`mt-0.5 text-[11px] ${textSecondary}`}>
                  {isZh
                    ? '支持国开行生源地贷款宽限期、按年还息与月均预留测算'
                    : 'Supports grace period, annual interest, and monthly reserve'}
                </div>
              </div>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-semibold ${accentSoftBg}`}
              >
                <PlusCircle className="h-3.5 w-3.5" />
                {isZh ? '去添加' : 'Add'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* 4x4 大尺寸完整看板 */}
      {isLarge && (
        <div className="flex h-full flex-col p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] ${accentSoftBg}`}
              >
                <Landmark className="h-4 w-4" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold leading-tight">
                  {isZh ? '财务 · 助学贷款' : 'Finance · Student Loans'}
                </div>
                <div className={`truncate text-[10px] ${textMuted}`}>
                  {hasLoans
                    ? isZh
                      ? `${overview.contractCount} 笔合同 · 总本金 ${formatCny(overview.totalPrincipal)}`
                      : `${overview.contractCount} loans · Total ${formatCny(overview.totalPrincipal)}`
                    : isZh
                    ? '点击打开财务中心'
                    : 'Click to open Finance'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleToggleMode}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                isDark
                  ? 'bg-white/10 text-white/85 hover:bg-white/16'
                  : 'bg-black/[0.06] text-[#1c1c1e] hover:bg-black/[0.10]'
              }`}
            >
              {viewMode === 'annual' ? (isZh ? '按年' : 'Year') : isZh ? '按月' : 'Month'}
            </button>
          </div>

          {hasLoans ? (
            <>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className={`rounded-[12px] p-2.5 ${cardSubBg}`}>
                  <div className={`text-[10px] font-medium ${textMuted}`}>
                    {isZh ? `${overview.currentYear}年应还` : `${overview.currentYear} Due`}
                  </div>
                  <div className="mt-1 truncate text-[19px] font-bold tracking-[-0.02em] tabular-nums">
                    {formatCny(overview.currentYearDue)}
                  </div>
                </div>
                <div className={`rounded-[12px] p-2.5 ${cardSubBg}`}>
                  <div className={`text-[10px] font-medium ${textMuted}`}>
                    {isZh ? '折合每月需攒' : 'Monthly Reserve'}
                  </div>
                  <div className={`mt-1 truncate text-[19px] font-bold tracking-[-0.02em] tabular-nums ${accentText}`}>
                    {formatCny(overview.monthlyReserveAmount)}
                  </div>
                </div>
              </div>

              <div className="mt-3">
                <div className="flex items-center justify-between text-[11px] tabular-nums">
                  <span className={textSecondary}>
                    {isZh
                      ? `待还本金 ${formatCny(overview.totalRemainingPrincipal)}`
                      : `Remaining ${formatCny(overview.totalRemainingPrincipal)}`}
                  </span>
                  <span className={`font-semibold ${accentText}`}>{overview.progressPercent}%</span>
                </div>
                <div
                  className={`mt-1.5 h-1.5 w-full overflow-hidden rounded-full ${
                    isDark ? 'bg-white/10' : 'bg-black/[0.07]'
                  }`}
                >
                  <div
                    className={`h-full rounded-full ${accentBg}`}
                    style={{ width: `${Math.max(4, overview.progressPercent)}%` }}
                  />
                </div>
              </div>

              <div className={`mt-3 flex-1 overflow-hidden border-t pt-2.5 ${dividerBorder}`}>
                <div className="mb-1.5 flex items-center justify-between text-[11px]">
                  <span className={`font-medium ${textMuted}`}>
                    {isZh ? '近期年度还款计划' : 'Upcoming Yearly Schedule'}
                  </span>
                  {overview.nextDueDate && (
                    <span className={`inline-flex items-center gap-1 font-medium tabular-nums ${accentText}`}>
                      <CalendarClock className="h-3 w-3" />
                      {overview.nextDueDate}
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  {overview.yearlyRows
                    .filter((r) => !r.allPaid || r.year >= overview.currentYear)
                    .slice(0, 4)
                    .map((row) => {
                      const isGraceOnly =
                        row.phases.length === 1 && row.phases[0] === 'grace';
                      return (
                        <div
                          key={row.year}
                          className={`flex items-center justify-between rounded-[9px] px-2.5 py-1.5 text-[11px] ${cardSubBg}`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold tabular-nums">{row.year}</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9.5px] font-medium ${
                                row.allPaid
                                  ? accentSoftBg
                                  : isGraceOnly
                                  ? isDark
                                    ? 'bg-[#0a84ff]/18 text-[#64d2ff]'
                                    : 'bg-[#007aff]/10 text-[#007aff]'
                                  : isDark
                                  ? 'bg-[#ff9f0a]/18 text-[#ffd60a]'
                                  : 'bg-[#ff9500]/12 text-[#c26700]'
                              }`}
                            >
                              {row.allPaid
                                ? isZh
                                  ? '已还清'
                                  : 'Paid'
                                : isGraceOnly
                                ? isZh
                                  ? '宽限付息'
                                  : 'Grace'
                                : isZh
                                ? '还本付息'
                                : 'Repay'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                            <span className="font-semibold">
                              {formatCny(viewMode === 'monthly' ? row.totalDue / 12 : row.totalDue)}
                            </span>
                            <span className={`text-[10px] ${textMuted}`}>
                              {viewMode === 'monthly' ? (isZh ? '/月' : '/mo') : isZh ? '/年' : '/yr'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center text-center px-3">
              <div className={`flex h-11 w-11 items-center justify-center rounded-2xl ${accentSoftBg}`}>
                <Landmark className="h-5 w-5" />
              </div>
              <div className="mt-3 text-[14px] font-semibold">
                {isZh ? '还没有助学贷款合同' : 'No loan contracts yet'}
              </div>
              <div className={`mt-1 text-[11px] leading-relaxed ${textSecondary}`}>
                {isZh
                  ? '点击打开财务中心，录入国开行生源地贷款后即可自动展示每年/每月应还金额'
                  : 'Open Finance to add your student loan contracts and view annual or monthly schedules'}
              </div>
              <div className={`mt-3 inline-flex items-center gap-1 text-[12px] font-semibold ${accentText}`}>
                <span>{isZh ? '打开财务中心' : 'Open Finance'}</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
