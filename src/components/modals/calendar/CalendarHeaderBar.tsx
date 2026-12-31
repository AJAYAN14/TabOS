import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { isZhLang, type SupportedLang } from '../../../i18n/types';
import type { LocaleMessages } from '../../../i18n';
import type { CalendarHeadingDisplay } from './calendarHeading';
import type { CalendarViewMode } from './calendarModalUtils';

interface CalendarHeaderBarProps {
  headingDisplay: CalendarHeadingDisplay;
  viewMode: CalendarViewMode;
  dayViewWeekdayText?: string;
  dayViewLunarSubtitle: string;
  hideNavControls?: boolean;
  lang: SupportedLang;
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
  dayViewWeekdayText = '',
  dayViewLunarSubtitle,
  hideNavControls = false,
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
  <div className="flex flex-col gap-1.5 px-3.5 pt-1.5 pb-2 shrink-0 select-none">
    <div className="flex items-center justify-between gap-3">
      <div className="flex flex-wrap items-baseline gap-2 min-w-0 leading-none">
        <h2 className="text-[26px] sm:text-[28px] font-bold tracking-[-0.015em] tabular-nums">
          {headingDisplay.boldText}
        </h2>
        {headingDisplay.lightText && (
          <span
            className={`text-[26px] sm:text-[28px] font-light tracking-[-0.015em] tabular-nums ${
              systemDark ? 'text-white/58' : 'text-[#6c6c70]'
            }`}
          >
            {headingDisplay.lightText}
          </span>
        )}
      </div>

      {!hideNavControls && (
        <div className="flex items-center gap-3 shrink-0">
          {viewMode === 'year' && lang === 'zh-CN' && showHolidays && (
            <div
              className={`hidden sm:flex items-center gap-3 text-[11.5px] ${
                systemDark ? 'text-white/75' : 'text-[#3a3a3c]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block h-[2px] w-3 rounded-full"
                  style={{ backgroundColor: accentRed }}
                />
                <span>{yearLegendText.replace(/\s+/g, '')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block h-[1.5px] w-3 rounded-full"
                  style={{ backgroundColor: accentRed }}
                />
                <span>农历初一</span>
              </span>
            </div>
          )}

          <div
            className={`inline-flex h-[26px] items-center rounded-full p-[2px] shrink-0 ${flatControlPillClass}`}
          >
            <button
              type="button"
              onClick={() => onShiftMain(-1)}
              aria-label={prevAriaLabel}
              className={`flex h-[22px] w-[22px] items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                systemDark ? 'hover:bg-white/[0.12]' : 'hover:bg-black/[0.06]'
              }`}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onJumpToday}
              className={`h-[22px] rounded-full px-2.5 text-[11.5px] font-medium transition active:scale-[0.97] cursor-pointer ${
                systemDark ? 'hover:bg-white/[0.12]' : 'hover:bg-black/[0.06]'
              }`}
            >
              {t.calendarToday}
            </button>
            <button
              type="button"
              onClick={() => onShiftMain(1)}
              aria-label={nextAriaLabel}
              className={`flex h-[22px] w-[22px] items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                systemDark ? 'hover:bg-white/[0.12]' : 'hover:bg-black/[0.06]'
              }`}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>

    {viewMode === 'day' && (
      <div className="flex items-center justify-between gap-3 leading-none pt-1">
        <span
          className={`text-[13.5px] font-medium ${
            systemDark ? 'text-white/88' : 'text-[#1c1c1e]'
          }`}
        >
          {dayViewWeekdayText}
        </span>
        {dayViewLunarSubtitle && (
          <span
            className={`text-[13px] font-medium ${
              systemDark ? 'text-white/75' : 'text-[#1c1c1e]'
            }`}
          >
            {dayViewLunarSubtitle}
          </span>
        )}
      </div>
    )}
  </div>
);
