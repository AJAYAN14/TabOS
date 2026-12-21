import React, { useEffect, useMemo, useState } from 'react';
import type { CalendarColorId, CalendarWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import {
  addDaysToDate,
  buildMonthGrid,
  getAppleMonthLabel,
  getAppleShortWeekday,
  getCalendarColorHex,
  getLunarDateInfo,
  getOccurrencesForDate,
  getWeekdayHeaders,
  parseTimeMinutes,
  toDateKey,
  type CalendarCell,
} from '../../engine/calendar';
import {
  getWidgetSurfaceStyle,
  MAC_RED,
  MAC_RED_DARK,
  MAC_ROUNDED_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';

interface CalendarWidgetProps {
  data: CalendarWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onOpenModal?: () => void;
}

interface MacWidgetAgendaEntry {
  key: string;
  title: string;
  rightText: string;
  kind: 'festival' | 'event' | 'reminder';
  colorHex: string;
  allDay: boolean;
  startMinutes: number;
  endMinutes: number;
}

interface UpcomingDayGroup {
  date: Date;
  dateKey: string;
  lunarLabel: string;
  entries: MacWidgetAgendaEntry[];
}

const ZH_FULL_WEEKDAYS = [
  '星期日',
  '星期一',
  '星期二',
  '星期三',
  '星期四',
  '星期五',
  '星期六',
] as const;

const TIMELINE_TOMORROW_HOURS = [9, 10, 11, 12, 13, 14, 15, 16] as const;

function getMsUntilNextMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
  return Math.max(1000, next.getTime() - now.getTime());
}

function hexWithAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatFullDateWeekday(date: Date, lang: 'zh-CN' | 'en'): string {
  if (lang === 'zh-CN') {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${ZH_FULL_WEEKDAYS[date.getDay()]}`;
  }
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function formatHourTickLabel(hour: number, lang: 'zh-CN' | 'en'): string {
  const h = ((hour % 24) + 24) % 24;
  return lang === 'zh-CN' ? `${h}时` : `${h}:00`;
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

const MacCompactDateHeader: React.FC<{
  date: Date;
  lunarDayTwoChars: [string, string];
  weekdayTwoChars: [string, string];
  enWeekday: string;
  lang: 'zh-CN' | 'en';
  isDark: boolean;
  accentRed: string;
  large?: boolean;
}> = ({
  date,
  lunarDayTwoChars,
  weekdayTwoChars,
  enWeekday,
  lang,
  isDark,
  accentRed,
  large = false,
}) => {
  const numClass = large ? 'text-[10.2cqh]' : 'text-[21cqh]';
  const dividerClass = large ? 'h-[7.6cqh]' : 'h-[15.5cqh]';
  const stackTextClass = large ? 'text-[3.45cqh]' : 'text-[7.1cqh]';
  const gapClass = large ? 'gap-[1.8cqh]' : 'gap-[3.6cqh]';
  const ruleBg = isDark ? 'bg-white/20' : 'bg-black/[0.14]';

  return (
    <div className={`flex items-center ${gapClass} leading-none select-none`}>
      <span
        className={`${numClass} font-medium leading-none tracking-[-0.03em] tabular-nums ${
          isDark ? 'text-white' : 'text-[#1d1d1f]'
        }`}
      >
        {date.getDate()}
      </span>
      {lang === 'zh-CN' && (
        <>
          <span aria-hidden="true" className={`${dividerClass} w-px shrink-0 ${ruleBg}`} />
          <span
            className={`flex flex-col items-center justify-center ${stackTextClass} font-medium leading-[1.12] ${
              isDark ? 'text-white/55' : 'text-[#8e8e93]'
            }`}
          >
            <span>{lunarDayTwoChars[0]}</span>
            <span>{lunarDayTwoChars[1]}</span>
          </span>
        </>
      )}
      <span aria-hidden="true" className={`${dividerClass} w-px shrink-0 ${ruleBg}`} />
      {lang === 'zh-CN' ? (
        <span
          className={`flex flex-col items-center justify-center ${stackTextClass} font-semibold leading-[1.12]`}
          style={{ color: accentRed }}
        >
          <span>{weekdayTwoChars[0]}</span>
          <span>{weekdayTwoChars[1]}</span>
        </span>
      ) : (
        <span
          className={`${stackTextClass} font-bold tracking-tight`}
          style={{ color: accentRed }}
        >
          {enWeekday}
        </span>
      )}
    </div>
  );
};

const StarCircleBadge: React.FC<{ sizeClass: string; iconClass: string; isDark: boolean }> = ({
  sizeClass,
  iconClass,
  isDark,
}) => (
  <span
    aria-hidden="true"
    style={{ backgroundColor: isDark ? '#bf5af2' : '#af52de' }}
    className={`inline-flex shrink-0 items-center justify-center rounded-full ${sizeClass}`}
  >
    <svg viewBox="0 0 16 16" fill="currentColor" className={`text-white ${iconClass}`}>
      <path d="M8 2.1l1.76 3.57 3.94.57-2.85 2.78.67 3.92L8 11.09l-3.52 1.85.67-3.92L2.3 6.24l3.94-.57L8 2.1z" />
    </svg>
  </span>
);

const MacAgendaPill: React.FC<{
  entry: MacWidgetAgendaEntry;
  isDark: boolean;
  scale: 'small' | 'large';
  showRightText?: boolean;
}> = ({ entry, isDark, scale, showRightText = false }) => {
  const isLarge = scale === 'large';
  const radiusPad = isLarge
    ? 'rounded-[2.2cqh] px-[2.4cqh] py-[1.25cqh] gap-[1.8cqh]'
    : 'rounded-[4.4cqh] px-[4.2cqh] py-[2.3cqh] gap-[3.2cqh]';
  const textSize = isLarge ? 'text-[3.35cqh]' : 'text-[7.4cqh]';
  const subSize = isLarge ? 'text-[3.1cqh]' : 'text-[6.6cqh]';
  const badgeBox = isLarge ? 'h-[4.6cqh] w-[4.6cqh]' : 'h-[9.6cqh] w-[9.6cqh]';
  const badgeIcon = isLarge ? 'h-[3cqh] w-[3cqh]' : 'h-[6.2cqh] w-[6.2cqh]';

  if (entry.kind === 'festival') {
    return (
      <div
        style={{
          backgroundColor: isDark ? 'rgba(191, 90, 242, 0.22)' : '#f4e9fd',
        }}
        className={`flex items-center justify-between min-w-0 ${radiusPad}`}
      >
        <div className="flex min-w-0 items-center gap-[inherit]">
          <StarCircleBadge sizeClass={badgeBox} iconClass={badgeIcon} isDark={isDark} />
          <span
            style={{ color: isDark ? '#efd4ff' : '#6e23a8' }}
            className={`truncate font-bold leading-tight ${textSize}`}
          >
            {entry.title}
          </span>
        </div>
        {showRightText && entry.rightText && (
          <span
            style={{ color: isDark ? 'rgba(239, 212, 255, 0.78)' : '#8d4ac2' }}
            className={`shrink-0 font-semibold leading-tight ${subSize}`}
          >
            {entry.rightText}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      style={{
        backgroundColor: hexWithAlpha(entry.colorHex, isDark ? 0.22 : 0.13),
        borderLeft: `2.5px solid ${entry.colorHex}`,
      }}
      className={`flex items-center justify-between min-w-0 ${radiusPad}`}
    >
      <span
        className={`truncate font-semibold leading-tight ${textSize} ${
          isDark ? 'text-white/94' : 'text-[#1d1d1f]'
        }`}
      >
        {entry.title}
      </span>
      {showRightText && entry.rightText && (
        <span
          className={`shrink-0 tabular-nums font-medium leading-tight ${subSize} ${
            isDark ? 'text-white/60' : 'text-[#6e6e73]'
          }`}
        >
          {entry.rightText}
        </span>
      )}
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
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const calendars = useAppStore((s) => s.calendars);
  const calendarEvents = useAppStore((s) => s.calendarEvents);
  const calendarPrefs = useAppStore((s) => s.calendarPrefs);
  const todos = useAppStore((s) => s.todos);
  const surface = useWidgetSurface();
  const [today, setToday] = useState(() => new Date());

  const isTimelineView = widthCells >= 2 && heightCells >= 2 && data.viewType === 'timeline';

  useEffect(() => {
    if (preview) return;
    let timerId: number | undefined;
    let minuteIntervalId: number | undefined;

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
    if (isTimelineView) {
      minuteIntervalId = window.setInterval(() => {
        setToday(new Date());
      }, 30_000);
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      if (minuteIntervalId !== undefined) window.clearInterval(minuteIntervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [preview, isTimelineView]);

  const isDark = surface.isDark;
  const weekStartsOn: 0 | 1 = data.weekStartsOn ?? 1;
  const is2x2 = widthCells >= 2 && heightCells >= 2;
  const is2x1 = widthCells >= 2 && heightCells === 1;
  const is1x1 = !is2x2 && !is2x1;

  const is1x1Month = is1x1 && data.viewType === 'month';
  const is1x1Schedule = is1x1 && data.viewType === 'schedule';
  const is2x1Schedule = is2x1 && data.viewType === 'schedule';
  const is2x2Timeline = is2x2 && data.viewType === 'timeline';
  const is2x2List = is2x2 && data.viewType === 'list';
  const needsAgendaData = is1x1Schedule || is2x1Schedule || is2x2Timeline || is2x2List;

  const year = today.getFullYear();
  const monthIndex = today.getMonth();
  const dayNum = today.getDate();

  const todayLunar = useMemo(() => getLunarDateInfo(today), [today]);
  const shortWeekday = getAppleShortWeekday(today, lang);
  const monthLabel = getAppleMonthLabel(today, lang);
  const accentRed = isDark ? MAC_RED_DARK : MAC_RED;

  const cardSurfaceClass = isDark ? 'text-white' : 'text-[#1c1c1e]';
  const cardSurfaceStyle: React.CSSProperties = {
    ...getWidgetSurfaceStyle(surface),
    fontFamily: MAC_ROUNDED_FONT,
  };

  const needsMonthWeeks =
    (is2x2 && !is2x2Timeline && !is2x2List) ||
    (is2x1 && !is2x1Schedule) ||
    is1x1Month;

  const weeks = useMemo(() => {
    if (!needsMonthWeeks) return [];
    return getTrimmedMonthWeeks(year, monthIndex, today, weekStartsOn);
  }, [needsMonthWeeks, year, monthIndex, today, weekStartsOn]);

  const weekHeaders = useMemo(
    () => getWeekdayHeaders(lang, weekStartsOn, true),
    [lang, weekStartsOn]
  );

  const buildEntriesForDate = useMemo(() => {
    return (targetDate: Date): MacWidgetAgendaEntry[] => {
      const dateKey = toDateKey(targetDate);
      const entries: MacWidgetAgendaEntry[] = [];

      if (calendarPrefs.showHolidays && lang === 'zh-CN') {
        const lunar = getLunarDateInfo(targetDate);
        const fest = lunar.lunarFestival ?? lunar.solarFestival ?? lunar.solarTerm;
        if (fest) {
          entries.push({
            key: `fest-${dateKey}-${fest}`,
            title: fest,
            rightText: t.calendarAllDay,
            kind: 'festival',
            colorHex: isDark ? '#bf5af2' : '#af52de',
            allDay: true,
            startMinutes: 0,
            endMinutes: 1440,
          });
        }
      }

      const occs = getOccurrencesForDate(dateKey, calendarEvents, calendars);
      for (const occ of occs) {
        entries.push({
          key: occ.occurrenceKey,
          title: occ.event.title,
          rightText: occ.allDay
            ? t.calendarAllDay
            : occ.event.startTime ?? '',
          kind: 'event',
          colorHex: getCalendarColorHex(occ.color as CalendarColorId, isDark),
          allDay: occ.allDay,
          startMinutes: occ.startMinutes,
          endMinutes: occ.endMinutes,
        });
      }

      if (calendarPrefs.showReminders) {
        const remHex = isDark ? '#0a84ff' : '#007aff';
        for (const td of todos) {
          if (td.dueDate !== dateKey) continue;
          const m = parseTimeMinutes(td.dueTime);
          entries.push({
            key: `rem-${td.id}`,
            title: td.title,
            rightText: td.dueTime ?? t.calendarAllDay,
            kind: 'reminder',
            colorHex: remHex,
            allDay: m === null,
            startMinutes: m ?? 0,
            endMinutes: m !== null ? Math.min(1440, m + 45) : 1440,
          });
        }
      }

      return entries;
    };
  }, [
    calendarEvents,
    calendarPrefs.showHolidays,
    calendarPrefs.showReminders,
    calendars,
    isDark,
    lang,
    t.calendarAllDay,
    todos,
  ]);

  const todayEntries = useMemo(() => {
    if (!needsAgendaData) return [];
    return buildEntriesForDate(today);
  }, [buildEntriesForDate, needsAgendaData, today]);

  const upcomingGroups = useMemo<UpcomingDayGroup[]>(() => {
    if (!is2x1Schedule && !is2x2List) return [];
    const maxGroups = is2x2List ? 3 : 1;
    const groups: UpcomingDayGroup[] = [];
    for (let offset = 1; offset <= 40 && groups.length < maxGroups; offset += 1) {
      const d = addDaysToDate(today, offset);
      const list = buildEntriesForDate(d);
      if (list.length > 0) {
        const lInfo = getLunarDateInfo(d);
        groups.push({
          date: d,
          dateKey: toDateKey(d),
          lunarLabel: `${lInfo.monthLabel}${lInfo.dayLabel}`,
          entries: list,
        });
      }
    }
    return groups;
  }, [buildEntriesForDate, is2x1Schedule, is2x2List, today]);

  const tomorrowEntries = useMemo(() => {
    if (!is2x2Timeline) return [];
    return buildEntriesForDate(addDaysToDate(today, 1));
  }, [buildEntriesForDate, is2x2Timeline, today]);

  const todayEventText =
    todayLunar.lunarFestival ?? todayLunar.solarFestival ?? todayLunar.solarTerm ?? null;
  const verticalLunarLabel = `${todayLunar.monthLabel}${todayLunar.dayLabel}`;
  const enShortMonth = today.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();

  const compactLunarTwoChars: [string, string] = useMemo(() => {
    const src =
      todayLunar.lunarDay === 1
        ? Array.from(todayLunar.monthLabel)
        : Array.from(todayLunar.dayLabel);
    return [src[0] ?? '', src[1] ?? ''];
  }, [todayLunar.dayLabel, todayLunar.lunarDay, todayLunar.monthLabel]);

  const compactWeekdayTwoChars: [string, string] = useMemo(() => {
    const zh = getAppleShortWeekday(today, 'zh-CN');
    const chars = Array.from(zh);
    return [chars[0] ?? '周', chars[1] ?? '一'];
  }, [today]);

  if (is2x2Timeline) {
    const curHour = today.getHours();
    const curMin = today.getMinutes();
    const todayHours = [-2, -1, 0, 1, 2].map((d) => (curHour + d + 24) % 24);
    const windowStartMin = (curHour - 2) * 60;
    const windowSpanMin = 4 * 60;
    const nowLinePct = Math.max(0, Math.min(100, ((2 + curMin / 60) / 4) * 100));

    const todayTimedInWindow = todayEntries.filter(
      (e) =>
        !e.allDay &&
        e.endMinutes > Math.max(0, windowStartMin) &&
        e.startMinutes < Math.min(1440, windowStartMin + windowSpanMin)
    );
    const tomorrowAllDay = tomorrowEntries.filter((e) => e.allDay).slice(0, 1);
    const tomorrowTimed = tomorrowEntries.filter(
      (e) => !e.allDay && e.endMinutes > 9 * 60 && e.startMinutes < 16 * 60
    );
    const tickLineClass = isDark ? 'bg-white/[0.11]' : 'bg-black/[0.085]';
    const hourTextClass = isDark ? 'text-white/52' : 'text-[#6e6e73]';

    return (
      <div
        onClick={onOpenModal}
        className={`h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${cardSurfaceClass}`}
        style={{ ...cardSurfaceStyle, containerType: 'size' }}
      >
        <div className="grid h-full w-full grid-cols-2 gap-[4.5cqh] px-[5.2cqh] py-[4.8cqh]">
          {/* 左栏：今日焦点与实时 5 小时刻度轴 */}
          <div className="flex min-w-0 flex-col">
            <MacCompactDateHeader
              date={today}
              lunarDayTwoChars={compactLunarTwoChars}
              weekdayTwoChars={compactWeekdayTwoChars}
              enWeekday={shortWeekday}
              lang={lang}
              isDark={isDark}
              accentRed={accentRed}
              large
            />

            <div className="relative mt-[3.6cqh] mb-[1.2cqh] flex flex-1 min-h-0 flex-col justify-between">
              {todayHours.map((hr, idx) => (
                <div key={`td-hr-${idx}`} className="flex items-center gap-[1.8cqh] leading-none">
                  <span
                    className={`w-[7.2cqh] shrink-0 text-right text-[3.1cqh] font-semibold tabular-nums ${hourTextClass}`}
                  >
                    {formatHourTickLabel(hr, lang)}
                  </span>
                  <span aria-hidden="true" className={`h-px flex-1 ${tickLineClass}`} />
                </div>
              ))}

              {/* 今日窗口内时段日程块 */}
              <div className="pointer-events-none absolute inset-y-0 left-[9cqh] right-0">
                {todayTimedInWindow.map((ev) => {
                  const topPct = Math.max(
                    0,
                    ((ev.startMinutes - windowStartMin) / windowSpanMin) * 100
                  );
                  const bottomPct = Math.min(
                    100,
                    ((ev.endMinutes - windowStartMin) / windowSpanMin) * 100
                  );
                  const hPct = Math.max(12, bottomPct - topPct);
                  return (
                    <div
                      key={ev.key}
                      style={{
                        top: `${topPct}%`,
                        height: `${hPct}%`,
                        backgroundColor: hexWithAlpha(ev.colorHex, isDark ? 0.28 : 0.16),
                        borderLeft: `2.5px solid ${ev.colorHex}`,
                      }}
                      className="absolute inset-x-0 overflow-hidden rounded-[1.4cqh] px-[1.6cqh] py-[0.4cqh]"
                    >
                      <span className="block truncate text-[2.9cqh] font-semibold leading-tight">
                        {ev.title}
                      </span>
                    </div>
                  );
                })}

                {/* 实时当前时刻红线与左侧圆点 */}
                <div
                  aria-hidden="true"
                  style={{ top: `${nowLinePct}%` }}
                  className="absolute inset-x-0 -translate-y-1/2 flex items-center"
                >
                  <span
                    className="-ml-[0.8cqh] h-[1.7cqh] w-[1.7cqh] shrink-0 rounded-full"
                    style={{ backgroundColor: accentRed }}
                  />
                  <span className="h-[1.5px] flex-1" style={{ backgroundColor: accentRed }} />
                </div>
              </div>
            </div>
          </div>

          {/* 右栏：明天 9时~16时 刻度轴 */}
          <div className="flex min-w-0 flex-col">
            <div className="flex h-[10.2cqh] items-start pt-[0.6cqh]">
              <span
                className={`pl-[8.6cqh] text-[3.5cqh] font-semibold leading-none ${
                  isDark ? 'text-white/60' : 'text-[#6e6e73]'
                }`}
              >
                {t.todoTomorrowQuick}
              </span>
            </div>

            {tomorrowAllDay.length > 0 && (
              <div className="mb-[1.6cqh] pl-[8.6cqh]">
                <MacAgendaPill entry={tomorrowAllDay[0]} isDark={isDark} scale="large" />
              </div>
            )}

            <div className="relative mt-[0.4cqh] mb-[1.2cqh] flex flex-1 min-h-0 flex-col justify-between">
              {TIMELINE_TOMORROW_HOURS.map((hr) => (
                <div key={`tm-hr-${hr}`} className="flex items-center gap-[1.8cqh] leading-none">
                  <span
                    className={`w-[6.8cqh] shrink-0 text-right text-[3.1cqh] font-semibold tabular-nums ${hourTextClass}`}
                  >
                    {formatHourTickLabel(hr, lang)}
                  </span>
                  <span aria-hidden="true" className={`h-px flex-1 ${tickLineClass}`} />
                </div>
              ))}

              <div className="pointer-events-none absolute inset-y-0 left-[8.6cqh] right-0">
                {tomorrowTimed.map((ev) => {
                  const span = 7 * 60;
                  const topPct = Math.max(0, ((ev.startMinutes - 9 * 60) / span) * 100);
                  const bottomPct = Math.min(100, ((ev.endMinutes - 9 * 60) / span) * 100);
                  const hPct = Math.max(10, bottomPct - topPct);
                  return (
                    <div
                      key={ev.key}
                      style={{
                        top: `${topPct}%`,
                        height: `${hPct}%`,
                        backgroundColor: hexWithAlpha(ev.colorHex, isDark ? 0.28 : 0.16),
                        borderLeft: `2.5px solid ${ev.colorHex}`,
                      }}
                      className="absolute inset-x-0 overflow-hidden rounded-[1.4cqh] px-[1.6cqh] py-[0.4cqh]"
                    >
                      <span className="block truncate text-[2.9cqh] font-semibold leading-tight">
                        {ev.title}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (is2x2List) {
    const ruleColor = isDark ? 'bg-white/20' : 'bg-black/[0.14]';
    return (
      <div
        onClick={onOpenModal}
        className={`h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${cardSurfaceClass}`}
        style={{ ...cardSurfaceStyle, containerType: 'size' }}
      >
        <div className="flex h-full w-full flex-col gap-[3.8cqh] px-[5.8cqh] py-[5.2cqh] overflow-hidden">
          {/* 今日分组 */}
          <div className="space-y-[2cqh] shrink-0">
            <div className="flex items-center gap-[1.8cqh] leading-none min-w-0">
              <span
                className="truncate text-[3.55cqh] font-bold"
                style={{ color: accentRed }}
              >
                {formatFullDateWeekday(today, lang)}
              </span>
              {lang === 'zh-CN' && calendarPrefs.showHolidays && (
                <>
                  <span aria-hidden="true" className={`h-[3.2cqh] w-px shrink-0 ${ruleColor}`} />
                  <span
                    className={`truncate text-[3.45cqh] font-semibold ${
                      isDark ? 'text-white/52' : 'text-[#6e6e73]'
                    }`}
                  >
                    {verticalLunarLabel}
                  </span>
                </>
              )}
            </div>

            {todayEntries.length > 0 ? (
              <div className="space-y-[1.4cqh]">
                {todayEntries.slice(0, 2).map((entry) => (
                  <MacAgendaPill
                    key={entry.key}
                    entry={entry}
                    isDark={isDark}
                    scale="large"
                    showRightText
                  />
                ))}
              </div>
            ) : (
              <div
                className={`text-[3.6cqh] font-medium leading-snug ${
                  isDark ? 'text-white/46' : 'text-[#8e8e93]'
                }`}
              >
                {t.calendarNoEventsToday}
              </div>
            )}
          </div>

          {/* 未来近期日程 / 节气分组 */}
          {upcomingGroups.map((group) => (
            <div key={group.dateKey} className="space-y-[1.8cqh] shrink-0 min-w-0">
              <div className="flex items-center gap-[1.8cqh] leading-none min-w-0">
                <span
                  className={`truncate text-[3.5cqh] font-semibold ${
                    isDark ? 'text-white/65' : 'text-[#6e6e73]'
                  }`}
                >
                  {formatFullDateWeekday(group.date, lang)}
                </span>
                {lang === 'zh-CN' && calendarPrefs.showHolidays && (
                  <>
                    <span aria-hidden="true" className={`h-[3.2cqh] w-px shrink-0 ${ruleColor}`} />
                    <span
                      className={`truncate text-[3.45cqh] font-medium ${
                        isDark ? 'text-white/45' : 'text-[#8e8e93]'
                      }`}
                    >
                      {group.lunarLabel}
                    </span>
                  </>
                )}
              </div>

              <div className="space-y-[1.4cqh]">
                {group.entries.slice(0, 2).map((entry) => (
                  <MacAgendaPill
                    key={entry.key}
                    entry={entry}
                    isDark={isDark}
                    scale="large"
                    showRightText
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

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

  if (is2x1Schedule) {
    const nextGroup = upcomingGroups[0] ?? null;
    const ruleColor = isDark ? 'bg-white/20' : 'bg-black/[0.14]';
    return (
      <div
        onClick={onOpenModal}
        className={`h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${cardSurfaceClass}`}
        style={{ ...cardSurfaceStyle, containerType: 'size' }}
      >
        <div className="flex h-full w-full items-stretch justify-between gap-[7cqh] px-[10cqh] py-[9.5cqh]">
          {/* 左栏：今日紧凑头 + 今日日程或空态 */}
          <div className="flex w-[43%] shrink-0 min-w-0 flex-col">
            <MacCompactDateHeader
              date={today}
              lunarDayTwoChars={compactLunarTwoChars}
              weekdayTwoChars={compactWeekdayTwoChars}
              enWeekday={shortWeekday}
              lang={lang}
              isDark={isDark}
              accentRed={accentRed}
            />

            {todayEntries.length > 0 ? (
              <div className="mt-[6.5cqh] space-y-[2.6cqh] min-w-0">
                {todayEntries.slice(0, 2).map((entry) => (
                  <MacAgendaPill key={entry.key} entry={entry} isDark={isDark} scale="small" />
                ))}
              </div>
            ) : (
              <div
                className={`mt-[26cqh] truncate text-[8.3cqh] font-medium leading-none ${
                  isDark ? 'text-white/46' : 'text-[#8e8e93]'
                }`}
              >
                {t.calendarNoEventsToday}
              </div>
            )}
          </div>

          {/* 右栏：近期下一日程或节气胶囊 */}
          <div className="flex flex-1 min-w-0 flex-col pt-[0.6cqh]">
            {nextGroup && (
              <>
                <div className="flex items-center gap-[3cqh] leading-none min-w-0">
                  <span
                    className={`truncate text-[7.5cqh] font-semibold ${
                      isDark ? 'text-white/62' : 'text-[#6e6e73]'
                    }`}
                  >
                    {formatFullDateWeekday(nextGroup.date, lang)}
                  </span>
                  {lang === 'zh-CN' && calendarPrefs.showHolidays && (
                    <>
                      <span
                        aria-hidden="true"
                        className={`h-[6.8cqh] w-px shrink-0 ${ruleColor}`}
                      />
                      <span
                        className={`truncate text-[7.3cqh] font-medium ${
                          isDark ? 'text-white/45' : 'text-[#8e8e93]'
                        }`}
                      >
                        {nextGroup.lunarLabel}
                      </span>
                    </>
                  )}
                </div>

                <div className="mt-[4.8cqh] space-y-[2.8cqh] min-w-0">
                  {nextGroup.entries.slice(0, 2).map((entry) => (
                    <MacAgendaPill key={entry.key} entry={entry} isDark={isDark} scale="small" />
                  ))}
                </div>
              </>
            )}
          </div>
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

  if (is1x1Month) {
    const isSixWeeks = weeks.length >= 6;
    return (
      <div
        onClick={onOpenModal}
        className={`h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${cardSurfaceClass}`}
        style={{ ...cardSurfaceStyle, containerType: 'size' }}
      >
        <div className="flex h-full w-full flex-col justify-between px-[9.5cqh] py-[9cqh]">
          <div className="flex items-center gap-[3.2cqh] leading-none shrink-0 whitespace-nowrap min-w-0">
            <span className="text-[9.2cqh] font-bold" style={{ color: accentRed }}>
              {lang === 'zh-CN' ? monthLabel : enShortMonth}
            </span>
            {lang === 'zh-CN' && (
              <>
                <span
                  className={`h-[7.8cqh] w-px shrink-0 ${
                    isDark ? 'bg-white/22' : 'bg-black/15'
                  }`}
                />
                <span
                  className={`truncate text-[8.8cqh] font-medium ${
                    isDark ? 'text-white/58' : 'text-[#8e8e93]'
                  }`}
                >
                  {verticalLunarLabel}
                </span>
              </>
            )}
          </div>

          <div className="grid grid-cols-7 shrink-0 pt-[2cqh] pb-[1cqh]">
            {weekHeaders.map((label, idx) => (
              <div
                key={`${label}-${idx}`}
                className={`text-center text-[8.2cqh] font-semibold leading-none ${
                  isDark ? 'text-white/52' : 'text-[#8e8e93]'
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
              <div key={rIdx} className="grid grid-cols-7 items-center">
                {row.map((cell) => {
                  const isLunarFirstDay =
                    lang === 'zh-CN' &&
                    cell.isCurrentMonth &&
                    !cell.isToday &&
                    cell.lunar.lunarDay === 1;
                  return (
                    <div
                      key={cell.dateKey}
                      className="relative flex items-center justify-center"
                    >
                      <span
                        className={`flex items-center justify-center rounded-full tabular-nums leading-none ${
                          isSixWeeks
                            ? 'h-[10.8cqh] w-[10.8cqh] text-[7.8cqh]'
                            : 'h-[12.2cqh] w-[12.2cqh] text-[8.6cqh]'
                        } ${
                          cell.isToday
                            ? 'text-white font-bold'
                            : !cell.isCurrentMonth
                            ? 'opacity-0 pointer-events-none'
                            : cell.isWeekend
                            ? isDark
                              ? 'text-white/52 font-medium'
                              : 'text-[#6e6e73] font-medium'
                            : isDark
                            ? 'text-white/92 font-semibold'
                            : 'text-[#1c1c1e] font-semibold'
                        }`}
                        style={cell.isToday ? { backgroundColor: accentRed } : undefined}
                      >
                        {cell.isCurrentMonth ? cell.day : ''}
                      </span>
                      {isLunarFirstDay && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-[0.3cqh] h-[1.5px] w-[6.8cqh] rounded-full"
                          style={{ backgroundColor: accentRed }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (is1x1Schedule) {
    return (
      <div
        onClick={onOpenModal}
        className={`h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${cardSurfaceClass}`}
        style={{ ...cardSurfaceStyle, containerType: 'size' }}
      >
        <div className="flex h-full w-full flex-col px-[10cqh] py-[9.5cqh]">
          <MacCompactDateHeader
            date={today}
            lunarDayTwoChars={compactLunarTwoChars}
            weekdayTwoChars={compactWeekdayTwoChars}
            enWeekday={shortWeekday}
            lang={lang}
            isDark={isDark}
            accentRed={accentRed}
          />

          {todayEntries.length > 0 ? (
            <div className="mt-[8cqh] space-y-[2.8cqh] min-w-0">
              {todayEntries.slice(0, 2).map((entry) => (
                <MacAgendaPill key={entry.key} entry={entry} isDark={isDark} scale="small" />
              ))}
            </div>
          ) : (
            <div
              className={`mt-[24cqh] truncate text-[8.4cqh] font-medium leading-none ${
                isDark ? 'text-white/46' : 'text-[#8e8e93]'
              }`}
            >
              {t.calendarNoEventsToday}
            </div>
          )}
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
