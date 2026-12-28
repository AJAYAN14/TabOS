import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { LocaleMessages } from '../../../i18n';
import type { CalendarHeadingDisplay } from './calendarHeading';
import type { CalendarViewMode } from './calendarModalUtils';

interface CalendarHeaderBarProps {
  headingDisplay: CalendarHeadingDisplay;
  viewMode: CalendarViewMode;
  dayViewLunarSubtitle: string;
  lang: 'zh-CN' | 'en';
  showHolidays: boolean;
  yearLegendText: string;
  systemDark: boolean;
  accentRed: string;
  flatControlPillClass: string;
  prevAriaLabel: string;
  nextAriaLabel: string;
  t: LocaleMessages;
  onShiftMain: (delta: number) => void;
  onJumpToday: () => void;
}

export const CalendarHeaderBar: React.FC<CalendarHeaderBarProps> = ({
  headingDisplay,
  viewMode,
  dayViewLunarSubtitle,
  lang,
  showHolidays,
  yearLegendText,
  systemDark,
  accentRed,
  flatControlPillClass,
  prevAriaLabel,
  nextAriaLabel,
  t,
  onShiftMain,
  onJumpToday,
}) => (
  <div className="flex items-center justify-between gap-3 px-3.5 pt-1.5 pb-2 shrink-0 select-none">
    <div className="flex flex-wrap items-baseline gap-2 min-w-0 leading-none">
      <h2 className="text-[26px] sm:text-[28px] font-bold tracking-[-0.015em] tabular-nums">
        {headingDisplay.boldText}
      </h2>
      {headingDisplay.lightText && (
        <span
          className={`text-[26px] sm:text-[28px] font-light tracking-[-0.015em] tabular-nums ${
            systemDark ? 'text-white/58' : 'text-[#6e6e73]'
          }`}
        >
          {headingDisplay.lightText}
        </span>
      )}
      {viewMode === 'day' && (
        <span
          className={`ml-1 text-[13px] font-medium ${
            systemDark ? 'text-white/55' : 'text-[#6e6e73]'
          }`}
        >
          {dayViewLunarSubtitle}
        </span>
      )}
    </div>

    <div className="flex items-center gap-3 shrink-0">
      {viewMode === 'year' && lang === 'zh-CN' && showHolidays && (
        <div
          className={`hidden sm:flex items-center gap-3 text-[11.5px] ${
            systemDark ? 'text-white/60' : 'text-[#3c3c43]'
          }`}
        >
          <span>{yearLegendText}</span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-[1.5px] w-2.5 rounded-full"
              style={{ backgroundColor: accentRed }}
            />
            <span>农历初一</span>
          </span>
        </div>
      )}

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => onShiftMain(-1)}
          aria-label={prevAriaLabel}
          className={`flex h-[24px] w-[24px] items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${flatControlPillClass}`}
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onJumpToday}
          className={`h-[24px] rounded-full px-3 text-[11.5px] font-semibold transition active:scale-[0.97] cursor-pointer ${flatControlPillClass}`}
        >
          {t.calendarToday}
        </button>
        <button
          type="button"
          onClick={() => onShiftMain(1)}
          aria-label={nextAriaLabel}
          className={`flex h-[24px] w-[24px] items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${flatControlPillClass}`}
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  </div>
);
