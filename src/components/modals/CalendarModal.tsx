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
import { MacSegmentedControl, Modal } from '../ui/Modal';
import { useSystemDark } from '../../hooks/useSystemDark';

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
  const systemDark = useSystemDark();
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
        <div
          className={`flex items-center gap-1.5 text-[13.5px] font-semibold ${
            systemDark ? 'text-white/92' : 'text-[#1c1c1e]'
          }`}
        >
          <CalendarDays className="h-3.5 w-3.5 text-[#ff3b30]" />
          <span>{t.calendarTitle}</span>
        </div>
      }
    >
      <div className="flex flex-1 min-h-0 flex-col sm:flex-row">
        {/* 左侧完整月历网格 */}
        <div className={`flex-1 p-5 sm:p-6 ${systemDark ? 'bg-[#1c1c1e]/70' : 'bg-white/85'}`}>
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewYear((y) => y - 1)}
                aria-label={t.calendarPrevYear}
                className={`flex h-8 w-8 items-center justify-center rounded-xl transition active:scale-95 cursor-pointer ${
                  systemDark ? 'text-white/55 hover:bg-white/10' : 'text-slate-500 hover:bg-black/[0.05]'
                }`}
              >
                <ChevronsLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label={t.calendarPrevMonth}
                className={`flex h-8 w-8 items-center justify-center rounded-xl transition active:scale-95 cursor-pointer ${
                  systemDark ? 'text-white/75 hover:bg-white/10' : 'text-slate-600 hover:bg-black/[0.05]'
                }`}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <h2
                className={`min-w-[120px] text-center text-[17px] font-semibold tracking-tight ${
                  systemDark ? 'text-white' : 'text-[#1c1c1e]'
                }`}
              >
                {monthHeading}
              </h2>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label={t.calendarNextMonth}
                className={`flex h-8 w-8 items-center justify-center rounded-xl transition active:scale-95 cursor-pointer ${
                  systemDark ? 'text-white/75 hover:bg-white/10' : 'text-slate-600 hover:bg-black/[0.05]'
                }`}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewYear((y) => y + 1)}
                aria-label={t.calendarNextYear}
                className={`flex h-8 w-8 items-center justify-center rounded-xl transition active:scale-95 cursor-pointer ${
                  systemDark ? 'text-white/55 hover:bg-white/10' : 'text-slate-500 hover:bg-black/[0.05]'
                }`}
              >
                <ChevronsRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleJumpToday}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition active:scale-[0.97] cursor-pointer ${
                  systemDark
                    ? 'bg-[#ff453a]/16 text-[#ff453a] hover:bg-[#ff453a]/24'
                    : 'bg-[#ff3b30]/10 text-[#ff3b30] hover:bg-[#ff3b30]/18'
                }`}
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
                    isWeekendHeader
                      ? systemDark
                        ? 'text-white/35'
                        : 'text-slate-400'
                      : systemDark
                      ? 'text-white/55'
                      : 'text-slate-500'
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
                  className={`flex h-13 flex-col items-center justify-center rounded-2xl transition active:scale-95 cursor-pointer ${
                    cell.isToday
                      ? 'bg-[#ff3b30] text-white shadow-sm'
                      : isSelected
                      ? systemDark
                        ? 'bg-[#ff453a]/18 text-[#ff453a] ring-1 ring-[#ff453a]/50'
                        : 'bg-[#ff3b30]/12 text-[#ff3b30] ring-1 ring-[#ff3b30]/45'
                      : cell.isCurrentMonth
                      ? systemDark
                        ? 'hover:bg-white/[0.08] text-white/92'
                        : 'hover:bg-black/[0.05] text-[#1c1c1e]'
                      : systemDark
                      ? 'text-white/25 hover:bg-white/[0.04]'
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
                        ? systemDark
                          ? 'text-white/22'
                          : 'text-slate-300'
                        : cell.lunar.isHighlight
                        ? systemDark
                          ? 'text-[#ff453a] font-medium'
                          : 'text-[#ff3b30] font-medium'
                        : systemDark
                        ? 'text-white/42'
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
        <aside
          className={`flex w-full shrink-0 flex-col justify-between border-t p-5 sm:w-[252px] sm:border-t-0 sm:border-l ${
            systemDark
              ? 'border-white/[0.08] bg-white/[0.03]'
              : 'border-black/[0.07] bg-black/[0.02]'
          }`}
        >
          <div>
            <div
              className={`rounded-2xl p-4 border ${
                systemDark
                  ? 'bg-white/[0.06] border-white/[0.08]'
                  : 'bg-white border-black/[0.06] shadow-2xs'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className={systemDark ? 'text-[#ff453a]' : 'text-[#ff3b30]'}>
                  {getAppleShortWeekday(selectedDate, lang)}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    systemDark ? 'bg-white/10 text-white/65' : 'bg-black/[0.05] text-[#6e6e73]'
                  }`}
                >
                  {offsetText}
                </span>
              </div>

              <div
                className={`mt-2 text-5xl font-light leading-none tracking-tight tabular-nums ${
                  systemDark ? 'text-white' : 'text-[#1c1c1e]'
                }`}
                style={{ fontFamily: '"Barlow", -apple-system, BlinkMacSystemFont, sans-serif' }}
              >
                {selectedDate.getDate()}
              </div>
              <div className={`mt-2 text-xs font-medium ${systemDark ? 'text-white/60' : 'text-[#6e6e73]'}`}>
                {selectedFullDate}
              </div>

              <div
                className={`mt-3 border-t pt-3 space-y-1.5 text-xs ${
                  systemDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={systemDark ? 'text-white/45' : 'text-[#8e8e93]'}>
                    {t.calendarLunarPrefix}
                  </span>
                  <span className={`font-medium ${systemDark ? 'text-white/90' : 'text-[#1c1c1e]'}`}>
                    {selectedLunar.monthLabel}
                    {selectedLunar.dayLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className={systemDark ? 'text-white/45' : 'text-[#8e8e93]'}>
                    {t.calendarGanZhi}
                  </span>
                  <span className={`font-medium ${systemDark ? 'text-white/90' : 'text-[#1c1c1e]'}`}>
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
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        systemDark
                          ? 'bg-[#ff453a]/16 text-[#ff453a]'
                          : 'bg-[#ff3b30]/10 text-[#ff3b30]'
                      }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      {ev}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div
            className={`mt-5 space-y-3 border-t pt-4 ${
              systemDark ? 'border-white/[0.08]' : 'border-black/[0.07]'
            }`}
          >
            <div>
              <div
                className={`mb-1.5 text-[11.5px] font-medium ${
                  systemDark ? 'text-white/58' : 'text-[#6e6e73]'
                }`}
              >
                {t.calendarAppearance}
              </div>
              <MacSegmentedControl<CalendarAppearance>
                dark={systemDark}
                value={appearance}
                onChange={(next) => onUpdate({ appearance: next })}
                options={[
                  { id: 'auto', label: t.widgetAppearanceAuto, icon: <Monitor className="h-3 w-3" /> },
                  { id: 'light', label: t.calendarThemeLight, icon: <Sun className="h-3 w-3" /> },
                  { id: 'dark', label: t.calendarThemeDark, icon: <Moon className="h-3 w-3" /> },
                  { id: 'glass', label: t.todoAppearanceGlass, icon: <Sparkles className="h-3 w-3" /> },
                ]}
              />
            </div>

            <div>
              <div
                className={`mb-1.5 text-[11.5px] font-medium ${
                  systemDark ? 'text-white/58' : 'text-[#6e6e73]'
                }`}
              >
                {t.calendarWeekStart}
              </div>
              <MacSegmentedControl<'1' | '0'>
                dark={systemDark}
                value={String(weekStartsOn) as '1' | '0'}
                onChange={(v) => onUpdate({ weekStartsOn: v === '1' ? 1 : 0 })}
                options={[
                  { id: '1', label: t.calendarWeekMon },
                  { id: '0', label: t.calendarWeekSun },
                ]}
              />
            </div>
          </div>
        </aside>
      </div>
    </Modal>
  );
};
