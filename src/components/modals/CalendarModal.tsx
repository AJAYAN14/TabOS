import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Monitor,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { CalendarAppearance, CalendarWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import {
  buildMonthGrid,
  getAppleShortWeekday,
  getDaysOffsetFromToday,
  getLunarDateInfo,
  getWeekdayHeaders,
  toDateKey,
} from '../../engine/calendar';
import { Modal } from '../ui/Modal';

interface CalendarModalProps {
  open: boolean;
  data: CalendarWidgetData | null;
  onUpdate: (patch: Partial<CalendarWidgetData>) => void;
  onClose: () => void;
}

export const CalendarModal: React.FC<CalendarModalProps> = ({
  open,
  data,
  onUpdate,
  onClose,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const [today, setToday] = useState(() => new Date());
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [selectedDate, setSelectedDate] = useState(() => new Date());

  useEffect(() => {
    if (!open) return;
    const now = new Date();
    setToday(now);
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDate(now);
  }, [open]);

  const weekStartsOn: 0 | 1 = data?.weekStartsOn ?? 1;
  const appearance: CalendarAppearance = data?.appearance ?? 'auto';

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth, today, weekStartsOn),
    [viewYear, viewMonth, today, weekStartsOn]
  );

  const weekHeaders = useMemo(
    () => getWeekdayHeaders(lang, weekStartsOn, false),
    [lang, weekStartsOn]
  );

  const selectedLunar = useMemo(() => getLunarDateInfo(selectedDate), [selectedDate]);
  const selectedKey = toDateKey(selectedDate);
  const dayOffset = getDaysOffsetFromToday(selectedDate, today);

  if (!open || !data) return null;

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const handleJumpToday = () => {
    const now = new Date();
    setToday(now);
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDate(now);
  };

  const monthHeading =
    lang === 'zh-CN'
      ? `${viewYear}${t.calendarYearSuffix} ${viewMonth + 1}${t.calendarMonthSuffix}`
      : new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'long',
        });

  const offsetText =
    dayOffset === 0
      ? t.calendarToday
      : dayOffset > 0
      ? `${dayOffset} ${t.calendarDaysAhead}`
      : `${Math.abs(dayOffset)} ${t.calendarDaysAgo}`;

  const selectedFullDate =
    lang === 'zh-CN'
      ? `${selectedDate.getFullYear()}年${selectedDate.getMonth() + 1}月${selectedDate.getDate()}日`
      : selectedDate.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });

  const selectedEvents = [
    selectedLunar.lunarFestival,
    selectedLunar.solarFestival,
    selectedLunar.solarTerm,
  ].filter((v): v is string => Boolean(v));

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-[780px]"
      bodyClassName="p-0 flex flex-col"
      headerCenter={
        <div className="flex items-center gap-1.5 text-[14px] font-semibold text-[#1c1c1e]">
          <CalendarDays className="h-3.5 w-3.5 text-[#ff3b30]" />
          <span>{t.calendarTitle}</span>
        </div>
      }
    >
      <div className="flex flex-1 min-h-0 flex-col bg-[#f9faff] text-[#1c1c1e] sm:flex-row">
        {/* 左侧完整月历网格 */}
        <div className="flex-1 bg-white p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewYear((y) => y - 1)}
                aria-label={t.calendarPrevYear}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 transition cursor-pointer"
              >
                <ChevronsLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label={t.calendarPrevMonth}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <h2 className="min-w-[120px] text-center text-[17px] font-semibold tracking-tight text-[#1c1c1e]">
                {monthHeading}
              </h2>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label={t.calendarNextMonth}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewYear((y) => y + 1)}
                aria-label={t.calendarNextYear}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 transition cursor-pointer"
              >
                <ChevronsRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleJumpToday}
                className="rounded-xl bg-[#ff3b30]/10 px-3 py-1.5 text-xs font-semibold text-[#ff3b30] hover:bg-[#ff3b30]/18 transition cursor-pointer"
              >
                {t.calendarBackToToday}
              </button>
            </div>
          </div>

          <div className="mb-1.5 grid grid-cols-7 gap-1">
            {weekHeaders.map((label, idx) => {
              const isWeekendHeader =
                weekStartsOn === 1 ? idx >= 5 : idx === 0 || idx === 6;
              return (
                <div
                  key={`${label}-${idx}`}
                  className={`py-1 text-center text-[11px] font-semibold ${
                    isWeekendHeader ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {label}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell) => {
              const isSelected = cell.dateKey === selectedKey;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => {
                    setSelectedDate(cell.date);
                    if (!cell.isCurrentMonth) {
                      setViewYear(cell.year);
                      setViewMonth(cell.month);
                    }
                  }}
                  className={`flex h-13 flex-col items-center justify-center rounded-2xl transition cursor-pointer ${
                    cell.isToday
                      ? 'bg-[#ff3b30] text-white shadow-sm'
                      : isSelected
                      ? 'bg-[#ff3b30]/12 text-[#ff3b30] ring-1 ring-[#ff3b30]/45'
                      : cell.isCurrentMonth
                      ? 'hover:bg-slate-100 text-[#1c1c1e]'
                      : 'text-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`text-[14px] leading-tight tabular-nums ${
                      cell.isToday || isSelected ? 'font-semibold' : 'font-medium'
                    }`}
                  >
                    {cell.day}
                  </span>
                  <span
                    className={`mt-0.5 max-w-[90%] truncate text-[10px] leading-none ${
                      cell.isToday
                        ? 'text-white/90'
                        : !cell.isCurrentMonth
                        ? 'text-slate-300'
                        : cell.lunar.isHighlight
                        ? 'text-[#ff3b30] font-medium'
                        : 'text-slate-400'
                    }`}
                  >
                    {cell.lunar.badgeText}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 右侧日期详情与小组件外观设置 */}
        <aside className="flex w-full shrink-0 flex-col justify-between border-t border-slate-200/70 bg-[#f6f7fb] p-5 sm:w-[250px] sm:border-t-0 sm:border-l">
          <div>
            <div className="rounded-2xl bg-white p-4 shadow-xs border border-slate-200/60">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-[#ff3b30]">
                  {getAppleShortWeekday(selectedDate, lang)}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                  {offsetText}
                </span>
              </div>

              <div
                className="mt-2 text-5xl font-light leading-none tracking-tight text-[#1c1c1e] tabular-nums"
                style={{ fontFamily: '"Barlow", -apple-system, BlinkMacSystemFont, sans-serif' }}
              >
                {selectedDate.getDate()}
              </div>
              <div className="mt-2 text-xs font-medium text-slate-500">{selectedFullDate}</div>

              <div className="mt-3 border-t border-slate-100 pt-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span className="text-slate-400">{t.calendarLunarPrefix}</span>
                  <span className="font-medium text-[#1c1c1e]">
                    {selectedLunar.monthLabel}
                    {selectedLunar.dayLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span className="text-slate-400">{t.calendarGanZhi}</span>
                  <span className="font-medium text-[#1c1c1e]">
                    {lang === 'zh-CN'
                      ? `${selectedLunar.ganZhiYear}年 · ${selectedLunar.zodiac}年`
                      : `${selectedLunar.ganZhiYear} · ${selectedLunar.zodiac}`}
                  </span>
                </div>
              </div>

              {selectedEvents.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {selectedEvents.map((ev) => (
                    <span
                      key={ev}
                      className="inline-flex items-center gap-1 rounded-full bg-[#ff3b30]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#ff3b30]"
                    >
                      <Sparkles className="h-3 w-3" />
                      {ev}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="mt-5 space-y-3 border-t border-slate-200/70 pt-4">
            <div>
              <div className="mb-1.5 text-[11px] font-semibold text-slate-500">
                {t.calendarAppearance}
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-white p-1 border border-slate-200/70">
                <button
                  type="button"
                  onClick={() => onUpdate({ appearance: 'auto' })}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                    appearance === 'auto'
                      ? 'bg-[#1c1c1e] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                  <span>{t.widgetAppearanceAuto}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdate({ appearance: 'light' })}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                    appearance === 'light'
                      ? 'bg-[#1c1c1e] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" />
                  <span>{t.calendarThemeLight}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdate({ appearance: 'dark' })}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                    appearance === 'dark'
                      ? 'bg-[#1c1c1e] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" />
                  <span>{t.calendarThemeDark}</span>
                </button>
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[11px] font-semibold text-slate-500">
                {t.calendarWeekStart}
              </div>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-white p-1 border border-slate-200/70">
                <button
                  type="button"
                  onClick={() => onUpdate({ weekStartsOn: 1 })}
                  className={`rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                    weekStartsOn === 1
                      ? 'bg-[#ff3b30] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {t.calendarWeekMon}
                </button>
                <button
                  type="button"
                  onClick={() => onUpdate({ weekStartsOn: 0 })}
                  className={`rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                    weekStartsOn === 0
                      ? 'bg-[#ff3b30] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {t.calendarWeekSun}
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </Modal>
  );
};
