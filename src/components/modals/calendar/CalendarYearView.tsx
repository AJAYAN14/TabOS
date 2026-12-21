import React from 'react';
import type { CalendarCell } from '../../../engine/calendar';

export interface CalendarYearMonthItem {
  monthIndex: number;
  label: string;
  isRealCurrentMonth: boolean;
  weeks: CalendarCell[][];
}

interface CalendarYearViewProps {
  yearMonths: readonly CalendarYearMonthItem[];
  weekHeadersCompact: readonly string[];
  selectedKey: string;
  lang: 'zh-CN' | 'en';
  showHolidays: boolean;
  systemDark: boolean;
  accentRed: string;
  dateHasActivity: (dateKey: string) => boolean;
  onSelectMonth: (monthIndex: number) => void;
  onSelectDate: (date: Date) => void;
  onOpenDay: (date: Date) => void;
}

export const CalendarYearView: React.FC<CalendarYearViewProps> = ({
  yearMonths,
  weekHeadersCompact,
  selectedKey,
  lang,
  showHolidays,
  systemDark,
  accentRed,
  dateHasActivity,
  onSelectMonth,
  onSelectDate,
  onOpenDay,
}) => (
  <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-1 pb-4">
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-5 gap-y-4">
      {yearMonths.map((month) => (
        <div key={month.monthIndex} className="min-w-0 select-none">
          <button
            type="button"
            onClick={() => onSelectMonth(month.monthIndex)}
            className={`mb-1.5 text-[14px] font-semibold leading-none transition hover:opacity-75 cursor-pointer ${
              month.isRealCurrentMonth
                ? ''
                : systemDark
                ? 'text-white/90'
                : 'text-[#1d1d1f]'
            }`}
            style={month.isRealCurrentMonth ? { color: accentRed } : undefined}
          >
            {month.label}
          </button>

          <div className="grid grid-cols-7 mb-1">
            {weekHeadersCompact.map((label, idx) => (
              <div
                key={`${month.monthIndex}-${label}-${idx}`}
                className={`text-center text-[9.5px] font-semibold ${
                  systemDark ? 'text-white/42' : 'text-[#8e8e93]'
                }`}
              >
                {label}
              </div>
            ))}
          </div>

          <div className="grid grid-rows-6 gap-y-[2px]">
            {month.weeks.map((row, rIdx) => (
              <div key={rIdx} className="grid grid-cols-7 items-center">
                {row.map((cell) => {
                  const isSelected = cell.dateKey === selectedKey;
                  const isLunarFirstDay =
                    lang === 'zh-CN' &&
                    showHolidays &&
                    cell.isCurrentMonth &&
                    !cell.isToday &&
                    cell.lunar.lunarDay === 1;
                  const hasEventsDot =
                    cell.isCurrentMonth &&
                    !cell.isToday &&
                    !isLunarFirstDay &&
                    dateHasActivity(cell.dateKey);

                  return (
                    <button
                      key={`${month.monthIndex}-${cell.dateKey}`}
                      type="button"
                      onClick={() => onSelectDate(cell.date)}
                      onDoubleClick={() => onOpenDay(cell.date)}
                      className="relative mx-auto flex h-[20px] w-[20px] items-center justify-center rounded-full text-[10.5px] tabular-nums transition cursor-pointer"
                      style={cell.isToday ? { backgroundColor: accentRed } : undefined}
                    >
                      <span
                        className={`flex h-full w-full items-center justify-center rounded-full ${
                          cell.isToday
                            ? 'text-white font-semibold'
                            : isSelected
                            ? systemDark
                              ? 'bg-[#0a84ff]/28 text-[#5eb0ff] font-semibold'
                              : 'bg-[#0a84ff]/16 text-[#007aff] font-semibold'
                            : !cell.isCurrentMonth
                            ? systemDark
                              ? 'text-white/28 hover:bg-white/[0.06]'
                              : 'text-[#aeaeb2] hover:bg-black/[0.04]'
                            : cell.isWeekend
                            ? systemDark
                              ? 'text-white/52 hover:bg-white/[0.08]'
                              : 'text-[#6e6e73] hover:bg-black/[0.05]'
                            : systemDark
                            ? 'text-white/90 font-medium hover:bg-white/[0.08]'
                            : 'text-[#1d1d1f] font-medium hover:bg-black/[0.05]'
                        }`}
                      >
                        {cell.day}
                      </span>
                      {isLunarFirstDay && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-[1px] h-[1.5px] w-[9px] rounded-full"
                          style={{ backgroundColor: accentRed }}
                        />
                      )}
                      {hasEventsDot && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-[1px] h-[3px] w-[3px] rounded-full bg-[#0a84ff]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  </div>
);
