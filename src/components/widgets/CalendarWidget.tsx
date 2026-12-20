import React, { useEffect, useMemo, useState } from 'react';
import type { CalendarWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  buildMonthGrid,
  getAppleMonthLabel,
  getAppleShortWeekday,
  getLunarDateInfo,
  getWeekdayHeaders,
  type CalendarCell,
} from '../../engine/calendar';
import {
  getMacWidgetSurfaceStyle,
  MAC_RED,
  MAC_RED_DARK,
  MAC_ROUNDED_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';

interface CalendarWidgetProps {
  data: CalendarWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onOpenModal?: () => void;
}

function getMsUntilNextMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
  return Math.max(1000, next.getTime() - now.getTime());
}

/** 根据该月实际跨度返回 5 行或 6 行网格，避免 2x1 与 2x2 末尾出现整行下月冗余 */
function getTrimmedMonthWeeks(
  year: number,
  monthIndex: number,
  today: Date,
  weekStartsOn: 0 | 1
): CalendarCell[][] {
  const cells = buildMonthGrid(year, monthIndex, today, weekStartsOn);
  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    const row = cells.slice(i, i + 7);
    if (i >= 28 && row.every((c) => !c.isCurrentMonth)) {
      continue;
    }
    weeks.push(row);
  }
  return weeks;
}

const VerticalLunarText: React.FC<{
  text: string;
  isDark: boolean;
  compact?: boolean;
}> = ({ text, isDark, compact = false }) => {
  const chars = Array.from(text);
  const isFiveChars = chars.length >= 5;
  const sizeClass = compact
    ? isFiveChars
      ? 'text-[7.6cqh] leading-[1.02]'
      : 'text-[8.8cqh] leading-[1.06]'
    : isFiveChars
    ? 'text-[8.2cqh] leading-[1.04]'
    : 'text-[9.5cqh] leading-[1.08]';

  return (
    <div
      className={`flex flex-col items-center justify-center font-semibold ${sizeClass} ${
        isDark ? 'text-white/92' : 'text-[#1c1c1e]'
      }`}
    >
      {chars.map((ch, idx) => (
        <span key={`${ch}-${idx}`}>{ch}</span>
      ))}
    </div>
  );
};

export const CalendarWidget: React.FC<CalendarWidgetProps> = ({
  data,
  widthCells = 1,
  heightCells = 1,
  preview = false,
  onOpenModal,
}) => {
  const lang = useAppStore((s) => s.settings.lang);
  const systemDark = useSystemDark();
  const [today, setToday] = useState(() => new Date());

  useEffect(() => {
    if (preview) return;
    let timerId: number | undefined;

    const scheduleMidnightRefresh = () => {
      const now = new Date();
      timerId = window.setTimeout(() => {
        setToday(new Date());
        scheduleMidnightRefresh();
      }, getMsUntilNextMidnight(now));
    };

    const onVisibilityChange = () => {
      if (!document.hidden) {
        setToday(new Date());
      }
    };

    scheduleMidnightRefresh();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [preview]);

  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const weekStartsOn: 0 | 1 = data.weekStartsOn ?? 1;
  const is2x2 = widthCells >= 2 && heightCells >= 2;
  const is2x1 = widthCells >= 2 && heightCells === 1;

  const year = today.getFullYear();
  const monthIndex = today.getMonth();
  const dayNum = today.getDate();

  const todayLunar = useMemo(() => getLunarDateInfo(today), [today]);
  const shortWeekday = getAppleShortWeekday(today, lang);
  const monthLabel = getAppleMonthLabel(today, lang);
  const accentRed = isDark ? MAC_RED_DARK : MAC_RED;

  const cardSurfaceClass = isDark ? 'text-white' : 'text-[#1c1c1e]';
  const cardSurfaceStyle: React.CSSProperties = {
    ...getMacWidgetSurfaceStyle(surface),
    fontFamily: MAC_ROUNDED_FONT,
  };

  const weeks = useMemo(() => {
    if (!is2x1 && !is2x2) return [];
    return getTrimmedMonthWeeks(year, monthIndex, today, weekStartsOn);
  }, [is2x1, is2x2, year, monthIndex, today, weekStartsOn]);

  const weekHeaders = useMemo(
    () => getWeekdayHeaders(lang, weekStartsOn, true),
    [lang, weekStartsOn]
  );

  const todayEventText =
    todayLunar.lunarFestival ?? todayLunar.solarFestival ?? todayLunar.solarTerm ?? null;
  const verticalLunarLabel = `${todayLunar.monthLabel}${todayLunar.dayLabel}`;
  const enShortMonth = today.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();

  if (is2x2) {
    return (
      <div
        onClick={onOpenModal}
        className={`flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} px-[2.2vmin] py-[1.9vmin] cursor-pointer select-none overflow-hidden ${cardSurfaceClass}`}
        style={cardSurfaceStyle}
      >
        <div className="flex items-baseline justify-between gap-2 shrink-0">
          <div className="flex items-baseline gap-[0.9vmin] min-w-0">
            <span
              className="text-[2.25vmin] font-bold tracking-tight leading-none"
              style={{ color: accentRed }}
            >
              {monthLabel}
            </span>
            <span
              className={`truncate text-[1.25vmin] font-semibold ${
                isDark ? 'text-white/45' : 'text-[#8e8e93]'
              }`}
            >
              {lang === 'zh-CN' ? `${year} · ${todayLunar.monthLabel}` : year}
            </span>
          </div>
          {todayEventText && (
            <span
              className="shrink-0 rounded-full px-[0.9vmin] py-[0.2vmin] text-[1.05vmin] font-semibold"
              style={{
                backgroundColor: isDark ? 'rgba(255,69,58,0.18)' : 'rgba(255,59,48,0.1)',
                color: accentRed,
              }}
            >
              {todayEventText}
            </span>
          )}
        </div>

        <div className="grid grid-cols-7 gap-x-[0.3vmin] pt-[0.6vmin] pb-[0.3vmin] shrink-0">
          {weekHeaders.map((label, idx) => {
            const isWeekendHeader =
              weekStartsOn === 1 ? idx >= 5 : idx === 0 || idx === 6;
            return (
              <div
                key={`${label}-${idx}`}
                className={`text-center text-[1.1vmin] font-semibold ${
                  isWeekendHeader
                    ? isDark
                      ? 'text-white/35'
                      : 'text-[#aeaeb2]'
                    : isDark
                    ? 'text-white/60'
                    : 'text-[#6e6e73]'
                }`}
              >
                {label}
              </div>
            );
          })}
        </div>

        <div
          className="grid flex-1 min-h-0 gap-y-[0.2vmin]"
          style={{ gridTemplateRows: `repeat(${weeks.length}, minmax(0, 1fr))` }}
        >
          {weeks.map((row, rIdx) => (
            <div key={rIdx} className="grid grid-cols-7 gap-x-[0.3vmin] items-center">
              {row.map((cell) => {
                const textColorClass = cell.isToday
                  ? 'text-white font-bold'
                  : !cell.isCurrentMonth
                  ? isDark
                    ? 'text-white/20'
                    : 'text-[#c7c7cc]'
                  : cell.isWeekend
                  ? isDark
                    ? 'text-white/55'
                    : 'text-[#8e8e93]'
                  : isDark
                  ? 'text-white/92 font-medium'
                  : 'text-[#1c1c1e] font-medium';

                return (
                  <div
                    key={cell.dateKey}
                    className="flex flex-col items-center justify-center leading-none"
                  >
                    <span
                      className={`flex h-[2.7vmin] w-[2.7vmin] items-center justify-center rounded-full text-[1.4vmin] tabular-nums ${textColorClass}`}
                      style={cell.isToday ? { backgroundColor: accentRed } : undefined}
                    >
                      {cell.day}
                    </span>
                    {lang === 'zh-CN' && (
                      <span
                        className={`mt-[0.15vmin] max-w-full truncate text-[0.88vmin] leading-none ${
                          !cell.isCurrentMonth ? 'opacity-30' : ''
                        }`}
                        style={{
                          color: cell.lunar.isHighlight
                            ? accentRed
                            : isDark
                            ? 'rgba(255,255,255,0.4)'
                            : '#8e8e93',
                        }}
                      >
                        {cell.lunar.badgeText}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (is2x1) {
    return (
      <div
        onClick={onOpenModal}
        className={`flex h-full w-full items-stretch justify-between gap-[1.4vmin] ${MAC_WIDGET_RADIUS_CLASS} px-[2vmin] py-[1.4vmin] cursor-pointer select-none overflow-hidden ${cardSurfaceClass}`}
        style={{ ...cardSurfaceStyle, containerType: 'size' }}
      >
        <div className="flex w-[42%] shrink-0 flex-col items-center justify-center gap-[3.5cqh]">
          <div className="flex items-baseline justify-center gap-[3cqh] leading-none whitespace-nowrap">
            <span className="text-[13cqh] font-bold" style={{ color: accentRed }}>
              {shortWeekday}
            </span>
            <span
              className={`text-[13cqh] font-bold ${
                isDark ? 'text-white/55' : 'text-[#8e8e93]'
              }`}
            >
              {lang === 'zh-CN' ? monthLabel : enShortMonth}
            </span>
          </div>

          <div className="flex items-center justify-center gap-[3.2cqh]">
            <span className="text-[44cqh] font-bold leading-[0.86] tracking-tight tabular-nums">
              {dayNum}
            </span>
            {lang === 'zh-CN' && (
              <VerticalLunarText text={verticalLunarLabel} isDark={isDark} compact />
            )}
          </div>

          {todayEventText && (
            <span
              className="mt-[0.8cqh] max-w-full truncate rounded-full px-[5cqh] py-[1.2cqh] text-[7.5cqh] font-semibold leading-none"
              style={{
                backgroundColor: isDark ? 'rgba(255,69,58,0.18)' : 'rgba(255,59,48,0.1)',
                color: accentRed,
              }}
            >
              {todayEventText}
            </span>
          )}
        </div>

        <div className="flex flex-1 min-w-0 flex-col justify-between py-[0.1vmin]">
          <div className="grid grid-cols-7 gap-x-[0.2vmin] shrink-0">
            {weekHeaders.map((label, idx) => (
              <div
                key={`${label}-${idx}`}
                className={`text-center text-[0.98vmin] font-semibold ${
                  isDark ? 'text-white/45' : 'text-[#8e8e93]'
                }`}
              >
                {label}
              </div>
            ))}
          </div>

          <div
            className="grid flex-1 min-h-0"
            style={{ gridTemplateRows: `repeat(${weeks.length}, minmax(0, 1fr))` }}
          >
            {weeks.map((row, rIdx) => (
              <div key={rIdx} className="grid grid-cols-7 gap-x-[0.2vmin] items-center">
                {row.map((cell) => (
                  <div key={cell.dateKey} className="flex items-center justify-center">
                    <span
                      className={`flex h-[2vmin] w-[2vmin] items-center justify-center rounded-full text-[1.08vmin] tabular-nums leading-none ${
                        cell.isToday
                          ? 'text-white font-bold'
                          : !cell.isCurrentMonth
                          ? 'opacity-0 pointer-events-none'
                          : cell.isWeekend
                          ? isDark
                            ? 'text-white/50'
                            : 'text-[#8e8e93]'
                          : isDark
                          ? 'text-white/92 font-medium'
                          : 'text-[#1c1c1e] font-medium'
                      }`}
                      style={cell.isToday ? { backgroundColor: accentRed } : undefined}
                    >
                      {cell.isCurrentMonth ? cell.day : ''}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onOpenModal}
      className={`h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${cardSurfaceClass}`}
      style={{ ...cardSurfaceStyle, containerType: 'size' }}
    >
      <div className="flex h-full w-full flex-col items-center justify-center gap-[4cqh] px-[6cqh] pb-[2cqh]">
        <div className="flex items-baseline justify-center gap-[3.2cqh] leading-none whitespace-nowrap">
          <span className="text-[14cqh] font-bold tracking-tight" style={{ color: accentRed }}>
            {shortWeekday}
          </span>
          <span
            className={`text-[14cqh] font-bold tracking-tight ${
              isDark ? 'text-white/55' : 'text-[#8e8e93]'
            }`}
          >
            {lang === 'zh-CN' ? monthLabel : enShortMonth}
          </span>
        </div>

        <div className="flex items-center justify-center gap-[3.5cqh]">
          <span className="text-[48cqh] font-bold leading-[0.86] tracking-tight tabular-nums">
            {dayNum}
          </span>
          {lang === 'zh-CN' && <VerticalLunarText text={verticalLunarLabel} isDark={isDark} />}
        </div>
      </div>
    </div>
  );
};
