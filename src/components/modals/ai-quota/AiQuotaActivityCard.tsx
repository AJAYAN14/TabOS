import React, { useMemo, useState } from 'react';
import {
  buildHeatmapGrid,
  buildHourlySeries,
  formatDisplayDateLabel,
  hasAnyHistoryDelta,
  type AiQuotaHeatmapCell,
  type AiQuotaHistoryStore,
} from '../../../engine/aiQuotaHistory';

interface AiQuotaActivityCardProps {
  history: AiQuotaHistoryStore;
  isDark: boolean;
  cardClassName: string;
}

const WEEKDAY_LABELS = ['一', '', '三', '', '五', '', '日'];

function getHeatColor(level: 0 | 1 | 2 | 3 | 4, isDark: boolean): string {
  if (isDark) {
    switch (level) {
      case 0:
        return 'rgba(255, 255, 255, 0.065)';
      case 1:
        return 'rgba(10, 132, 255, 0.28)';
      case 2:
        return 'rgba(10, 132, 255, 0.50)';
      case 3:
        return 'rgba(10, 132, 255, 0.75)';
      case 4:
        return '#0a84ff';
    }
  }
  switch (level) {
    case 0:
      return 'rgba(120, 120, 128, 0.11)';
    case 1:
      return 'rgba(0, 122, 255, 0.22)';
    case 2:
      return 'rgba(0, 122, 255, 0.44)';
    case 3:
      return 'rgba(0, 122, 255, 0.72)';
    case 4:
      return '#007aff';
  }
}

export const AiQuotaActivityCard: React.FC<AiQuotaActivityCardProps> = ({
  history,
  isDark,
  cardClassName,
}) => {
  const heatmap = useMemo(() => buildHeatmapGrid(history, 12), [history]);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(heatmap.todayKey);
  const [hoveredCell, setHoveredCell] = useState<AiQuotaHeatmapCell | null>(null);

  const effectiveDateKey = useMemo(() => {
    if (selectedDateKey && selectedDateKey <= heatmap.todayKey) {
      return selectedDateKey;
    }
    return heatmap.todayKey;
  }, [selectedDateKey, heatmap.todayKey]);

  const series = useMemo(
    () => buildHourlySeries(history, effectiveDateKey),
    [history, effectiveDateKey]
  );

  const hasData = useMemo(() => hasAnyHistoryDelta(history), [history]);
  const dateLabel = formatDisplayDateLabel(effectiveDateKey, heatmap.todayKey);
  const isTodaySelected = effectiveDateKey === heatmap.todayKey;

  const textPrimary = isDark ? 'text-white/92' : 'text-[#1c1c1e]';
  const textSecondary = isDark ? 'text-white/58' : 'text-[#6e6e73]';
  const textMuted = isDark ? 'text-white/40' : 'text-[#8e8e93]';
  const strokeColor = isDark ? '#0a84ff' : '#007aff';
  const gridLineColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
  const dividerClass = isDark ? 'border-white/[0.08]' : 'border-black/[0.06]';

  // 生成 24 小时平滑 SVG 折线与面积路径
  const chart = useMemo(() => {
    const W = 360;
    const H = 86;
    const padX = 6;
    const padTop = 10;
    const padBottom = 10;
    const plotW = W - padX * 2;
    const plotH = H - padTop - padBottom;
    const maxVal = Math.max(series.maxDelta, 10);

    const coords = series.points.map((pt, i) => ({
      x: padX + (i / 23) * plotW,
      y: padTop + plotH - (pt.delta / maxVal) * plotH,
      delta: pt.delta,
      hour: pt.hour,
    }));

    let linePath = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 1; i < coords.length; i++) {
      const prev = coords[i - 1];
      const cur = coords[i];
      const midX = (prev.x + cur.x) / 2;
      linePath += ` C ${midX.toFixed(1)} ${prev.y.toFixed(1)}, ${midX.toFixed(1)} ${cur.y.toFixed(1)}, ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
    }
    const baseY = padTop + plotH;
    const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`;

    const peakCoord =
      series.peakHour !== null ? coords[series.peakHour] : null;

    return { W, H, baseY, padTop, linePath, areaPath, peakCoord };
  }, [series]);

  return (
    <section className={`p-4 ${cardClassName}`}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch">
        {/* 左侧：近 12 周日历热力图 */}
        <div className="flex min-w-0 flex-col justify-between gap-2.5 lg:pr-4 lg:border-r lg:shrink-0" style={{ borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)' }}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className={`text-[13px] font-semibold tracking-tight ${textPrimary}`}>
                消耗日历
              </div>
              <div className={`mt-0.5 text-[11px] tabular-nums ${textMuted}`}>
                {hoveredCell
                  ? `${hoveredCell.month}月${hoveredCell.day}日 · +${hoveredCell.value}%`
                  : `近 12 周 · 活跃 ${heatmap.activeDays} 天 · 累计 +${heatmap.totalDelta}%`}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1 text-[10.5px]" aria-label="热力图例">
              <span className={textMuted}>少</span>
              {([0, 1, 2, 3, 4] as const).map((lvl) => (
                <span
                  key={lvl}
                  className="h-2.5 w-2.5 rounded-[3px]"
                  style={{ backgroundColor: getHeatColor(lvl, isDark) }}
                />
              ))}
              <span className={textMuted}>多</span>
            </div>
          </div>

          <div className="flex items-start gap-1.5 overflow-x-auto pb-0.5">
            <div className="grid grid-rows-7 gap-[3px] pt-[1px] text-[10px] leading-[12px] select-none shrink-0">
              {WEEKDAY_LABELS.map((lbl, idx) => (
                <span key={idx} className={`h-[12px] w-3 text-center ${textMuted}`}>
                  {lbl}
                </span>
              ))}
            </div>
            <div className="flex gap-[3px]">
              {heatmap.columns.map((col, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-[3px]">
                  {col.map((cell) => {
                    const isSelected = cell.dateKey === effectiveDateKey;
                    if (cell.isFuture) {
                      return (
                        <span
                          key={cell.dateKey}
                          className="h-[12px] w-[12px] rounded-[3px] opacity-25"
                          style={{ backgroundColor: getHeatColor(0, isDark) }}
                        />
                      );
                    }
                    return (
                      <button
                        key={cell.dateKey}
                        type="button"
                        onClick={() => setSelectedDateKey(cell.dateKey)}
                        onMouseEnter={() => setHoveredCell(cell)}
                        onMouseLeave={() => setHoveredCell(null)}
                        title={`${cell.dateKey} · 消耗 +${cell.value}%`}
                        aria-label={`${cell.month}月${cell.day}日消耗${cell.value}%`}
                        className={`h-[12px] w-[12px] rounded-[3px] cursor-pointer transition-transform duration-150 hover:scale-110 ${
                          isSelected
                            ? isDark
                              ? 'ring-1.5 ring-white'
                              : 'ring-1.5 ring-[#1c1c1e]'
                            : cell.isToday
                            ? 'ring-1 ring-[#007aff]/60'
                            : ''
                        }`}
                        style={{ backgroundColor: getHeatColor(cell.level, isDark) }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 右侧：联动单日 24h 消耗曲线 */}
        <div className={`flex min-w-0 flex-1 flex-col justify-between gap-2 pt-3 border-t lg:pt-0 lg:border-t-0 ${dividerClass}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2 min-w-0">
              <span className={`text-[13px] font-semibold tracking-tight ${textPrimary}`}>
                {dateLabel}消耗曲线
              </span>
              <span className={`text-[11.5px] font-semibold tabular-nums`} style={{ color: strokeColor }}>
                +{series.totalDelta}%
              </span>
              {series.peakHour !== null && (
                <span className={`hidden sm:inline truncate text-[11px] tabular-nums ${textMuted}`}>
                  峰值 {String(series.peakHour).padStart(2, '0')}:00
                </span>
              )}
            </div>
            {!isTodaySelected && (
              <button
                type="button"
                onClick={() => setSelectedDateKey(heatmap.todayKey)}
                className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium cursor-pointer transition-colors ${
                  isDark
                    ? 'bg-white/[0.08] text-white/80 hover:bg-white/[0.14]'
                    : 'bg-black/[0.05] text-[#1c1c1e] hover:bg-black/[0.09]'
                }`}
              >
                回到今日
              </button>
            )}
          </div>

          <div className="relative w-full">
            <svg
              viewBox={`0 0 ${chart.W} ${chart.H}`}
              className="h-[82px] w-full overflow-visible"
              role="img"
              aria-label={`${dateLabel} 24 小时消耗曲线`}
            >
              <defs>
                <linearGradient id="tabos-quota-curve-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={strokeColor} stopOpacity={isDark ? 0.30 : 0.20} />
                  <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
                </linearGradient>
              </defs>
              <line
                x1="6"
                y1={chart.padTop}
                x2={chart.W - 6}
                y2={chart.padTop}
                stroke={gridLineColor}
                strokeDasharray="3 4"
                strokeWidth="1"
              />
              <line
                x1="6"
                y1={chart.baseY}
                x2={chart.W - 6}
                y2={chart.baseY}
                stroke={gridLineColor}
                strokeWidth="1"
              />
              <path d={chart.areaPath} fill="url(#tabos-quota-curve-fill)" />
              <path
                d={chart.linePath}
                fill="none"
                stroke={strokeColor}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {chart.peakCoord && (
                <circle
                  cx={chart.peakCoord.x}
                  cy={chart.peakCoord.y}
                  r="3.5"
                  fill={strokeColor}
                  stroke={isDark ? '#1c1c1f' : '#ffffff'}
                  strokeWidth="1.5"
                />
              )}
            </svg>
            <div className={`mt-0.5 flex items-center justify-between text-[10.5px] tabular-nums ${textMuted}`}>
              <span>00:00</span>
              <span>06:00</span>
              <span>12:00</span>
              <span>18:00</span>
              <span>23:00</span>
            </div>
          </div>

          {!hasData && (
            <div className={`text-[11px] leading-snug ${textSecondary}`}>
              暂无历史增量采样：每次自动或手动刷新额度后会自动累积按天热度与 24h 曲线（窗口重置回落不计负值）。
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
