import type { SupportedLang } from '../../../i18n/types';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CalendarEvent, CalendarGroup, CnHolidayYearCache } from '../../../types';
import {
  resolveCalendarColorHex,
  type CalendarCell,
  type CalendarEventOccurrence,
} from '../../../engine/calendar';
import {
  collectRegionalHolidaySpans,
  type ResolvedHolidayRegion,
} from '../../../engine/holidays';
import { PurpleStarIcon, type ProjectedReminder } from './calendarModalUtils';

export interface CalendarYearMonthItem {
  monthIndex: number;
  label: string;
  isRealCurrentMonth: boolean;
  weeks: CalendarCell[][];
}

interface AnchorRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface YearDayPopoverState {
  cell: CalendarCell;
  anchorRect: AnchorRect;
}

interface YearPopoverEntry {
  key: string;
  title: string;
  timeText: string;
  colorHex: string;
  kind: 'holiday' | 'event' | 'reminder';
  event?: CalendarEvent;
  completed?: boolean;
}

interface CalendarYearViewProps {
  yearMonths: readonly CalendarYearMonthItem[];
  weekHeadersCompact: readonly string[];
  calendars: readonly CalendarGroup[];
  remindersByDate: Map<string, ProjectedReminder[]>;
  lang: SupportedLang;
  showHolidays: boolean;
  holidayRegion?: ResolvedHolidayRegion;
  cachedCnHolidays?: Record<string, CnHolidayYearCache>;
  systemDark: boolean;
  accentRed: string;
  allDayLabel: string;
  getCellOccurrences: (dateKey: string) => CalendarEventOccurrence[];
  onSelectMonth: (monthIndex: number) => void;
  onSelectDate: (date: Date) => void;
  onOpenDay: (date: Date) => void;
  onEditEvent: (event: CalendarEvent, anchorRect: AnchorRect) => void;
}

const TAIL_W = 7;

function buildLeftArrowBubblePath(w: number, h: number, r: number, cy: number): string {
  const x0 = TAIL_W;
  const x1 = TAIL_W + w;
  const safeR = Math.max(4, Math.min(r, h / 2, w / 2));

  // 当圆角接近半高（胶囊形）时，将箭头紧贴中轴线平滑过渡，避免戳出圆弧
  const halfSpan = Math.min(7.5, Math.max(5, h / 2 - 4));
  const clampedCy = Math.max(safeR + halfSpan, Math.min(h - safeR - halfSpan, cy));
  const isCapsule = safeR >= h / 2 - 1;

  if (isCapsule) {
    const midY = h / 2;
    const joinOffsetX = 3.2;
    const joinYTop = midY - 7.5;
    const joinYBot = midY + 7.5;
    return [
      `M ${x0 + safeR} 0`,
      `L ${x1 - safeR} 0`,
      `A ${safeR} ${safeR} 0 0 1 ${x1} ${safeR}`,
      `L ${x1} ${h - safeR}`,
      `A ${safeR} ${safeR} 0 0 1 ${x1 - safeR} ${h}`,
      `L ${x0 + safeR} ${h}`,
      `A ${safeR} ${safeR} 0 0 1 ${x0 + joinOffsetX} ${joinYBot}`,
      `Q ${x0 - 1.2} ${midY + 3.2} 1.2 ${midY + 1.1}`,
      `Q 0 ${midY} 1.2 ${midY - 1.1}`,
      `Q ${x0 - 1.2} ${midY - 3.2} ${x0 + joinOffsetX} ${joinYTop}`,
      `A ${safeR} ${safeR} 0 0 1 ${x0 + safeR} 0`,
      'Z',
    ].join(' ');
  }

  const topJoin = clampedCy - halfSpan;
  const botJoin = clampedCy + halfSpan;
  return [
    `M ${x0 + safeR} 0`,
    `L ${x1 - safeR} 0`,
    `A ${safeR} ${safeR} 0 0 1 ${x1} ${safeR}`,
    `L ${x1} ${h - safeR}`,
    `A ${safeR} ${safeR} 0 0 1 ${x1 - safeR} ${h}`,
    `L ${x0 + safeR} ${h}`,
    `A ${safeR} ${safeR} 0 0 1 ${x0} ${h - safeR}`,
    `L ${x0} ${botJoin}`,
    `Q ${x0} ${botJoin - 2.6} 1.4 ${clampedCy + 1.4}`,
    `Q 0 ${clampedCy} 1.4 ${clampedCy - 1.4}`,
    `Q ${x0} ${topJoin + 2.6} ${x0} ${topJoin}`,
    `L ${x0} ${safeR}`,
    `A ${safeR} ${safeR} 0 0 1 ${x0 + safeR} 0`,
    'Z',
  ].join(' ');
}

export const CalendarYearView: React.FC<CalendarYearViewProps> = ({
  yearMonths,
  weekHeadersCompact,
  calendars,
  remindersByDate,
  lang,
  showHolidays,
  holidayRegion,
  cachedCnHolidays,
  systemDark,
  accentRed,
  allDayLabel,
  getCellOccurrences,
  onSelectMonth,
  onSelectDate,
  onOpenDay,
  onEditEvent,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [popover, setPopover] = useState<YearDayPopoverState | null>(null);
  const [measured, setMeasured] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    if (!popover) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (target.closest('[data-year-day-btn="true"]')) return;
      setPopover(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPopover(null);
      }
    };

    const handleClose = () => setPopover(null);

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleClose);
    const scroller = scrollRef.current;
    scroller?.addEventListener('scroll', handleClose, { passive: true });

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleClose);
      scroller?.removeEventListener('scroll', handleClose);
    };
  }, [popover]);

  const popoverEntries = useMemo<YearPopoverEntry[]>(() => {
    if (!popover) return [];
    const items: YearPopoverEntry[] = [];
    const seenHolidayTitles = new Set<string>();

    const effectiveRegion: ResolvedHolidayRegion =
      holidayRegion ?? (lang === 'zh-CN' ? 'cn' : 'us');
    if (showHolidays) {
      const spans = collectRegionalHolidaySpans(
        [popover.cell],
        effectiveRegion,
        lang,
        cachedCnHolidays
      );
      for (const sp of spans) {
        if (seenHolidayTitles.has(sp.title)) continue;
        seenHolidayTitles.add(sp.title);
        const isWorkday = sp.holidayKind === 'work';
        items.push({
          key: `hol-${sp.id}`,
          title: sp.title,
          timeText: allDayLabel,
          colorHex: isWorkday
            ? systemDark
              ? '#8e8e93'
              : '#636366'
            : systemDark
            ? '#bf5af2'
            : '#af52de',
          kind: 'holiday',
        });
      }
    }

    const occs = getCellOccurrences(popover.cell.dateKey);
    for (const occ of occs) {
      const cal = calendars.find((c) => c.id === occ.event.calendarId);
      items.push({
        key: `ev-${occ.occurrenceKey}`,
        title: occ.event.title,
        timeText: occ.allDay ? allDayLabel : occ.event.startTime ?? '',
        colorHex: resolveCalendarColorHex(cal, systemDark),
        kind: 'event',
        event: occ.event,
      });
    }

    const rems = remindersByDate.get(popover.cell.dateKey) ?? [];
    for (const r of rems) {
      items.push({
        key: `rem-${r.item.id}-${r.completed ? 'done' : 'todo'}`,
        title: r.item.title,
        timeText: r.item.dueTime ?? allDayLabel,
        colorHex: systemDark ? '#0a84ff' : '#007aff',
        kind: 'reminder',
        completed: r.completed,
      });
    }

    return items;
  }, [
    allDayLabel,
    cachedCnHolidays,
    calendars,
    getCellOccurrences,
    holidayRegion,
    lang,
    popover,
    remindersByDate,
    showHolidays,
    systemDark,
  ]);

  useLayoutEffect(() => {
    if (!popover || !contentRef.current) {
      setMeasured(null);
      return;
    }
    const rect = contentRef.current.getBoundingClientRect();
    setMeasured({
      w: Math.max(40, Math.round(rect.width)),
      h: Math.max(26, Math.round(rect.height)),
    });
  }, [popover, popoverEntries]);

  const isEmpty = popoverEntries.length === 0;

  const popoverLayout = useMemo(() => {
    if (!popover) return null;
    const bodyW = measured?.w ?? (isEmpty ? 68 : 176);
    const bodyH = measured?.h ?? (isEmpty ? 30 : 14 + Math.min(popoverEntries.length, 6) * 21);
    const totalW = bodyW + TAIL_W;
    const gap = 3;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;

    const anchorCenterY =
      popover.anchorRect.top + (popover.anchorRect.bottom - popover.anchorRect.top) / 2;
    const placeRight = popover.anchorRect.right + gap + totalW <= vw - 12;
    const left = placeRight
      ? popover.anchorRect.right + gap
      : Math.max(12, popover.anchorRect.left - gap - totalW);

    const rawTop = anchorCenterY - bodyH / 2;
    const top = Math.max(12, Math.min(vh - bodyH - 12, rawTop));
    const arrowCy = anchorCenterY - top;
    const radius = isEmpty ? bodyH / 2 : 14;

    return {
      bodyW,
      bodyH,
      totalW,
      left,
      top,
      placeRight,
      pathD: buildLeftArrowBubblePath(bodyW, bodyH, radius, arrowCy),
    };
  }, [isEmpty, measured, popover, popoverEntries.length]);

  const fillColor = systemDark ? '#2c2c30' : '#ffffff';
  const strokeColor = systemDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.08)';
  const shadowFilter = systemDark
    ? 'drop-shadow(0 8px 20px rgba(0,0,0,0.48)) drop-shadow(0 1px 3px rgba(0,0,0,0.3))'
    : 'drop-shadow(0 6px 18px rgba(0,0,0,0.13)) drop-shadow(0 1px 3px rgba(0,0,0,0.06))';

  return (
    <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-4 pt-1 pb-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-5 gap-y-4">
        {yearMonths.map((month) => (
          <div key={month.monthIndex} className="min-w-0 select-none">
            <button
              type="button"
              onClick={() => {
                setPopover(null);
                onSelectMonth(month.monthIndex);
              }}
              className="mb-1.5 text-[14px] font-semibold leading-none transition hover:opacity-75 cursor-pointer"
              style={{ color: accentRed }}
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
                    const effectiveRegion: ResolvedHolidayRegion =
                      holidayRegion ?? (lang === 'zh-CN' ? 'cn' : 'us');
                    const isLunarFirstDay =
                      effectiveRegion === 'cn' &&
                      lang === 'zh-CN' &&
                      showHolidays &&
                      cell.isCurrentMonth &&
                      !cell.isToday &&
                      cell.lunar.lunarDay === 1;

                    return (
                      <button
                        key={`${month.monthIndex}-${cell.dateKey}`}
                        type="button"
                        data-year-day-btn="true"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const nextRect: AnchorRect = {
                            left: rect.left,
                            top: rect.top,
                            right: rect.right,
                            bottom: rect.bottom,
                          };
                          onSelectDate(cell.date);
                          setPopover((curr) =>
                            curr &&
                            curr.cell.dateKey === cell.dateKey &&
                            Math.abs(curr.anchorRect.left - nextRect.left) < 4 &&
                            Math.abs(curr.anchorRect.top - nextRect.top) < 4
                              ? null
                              : { cell, anchorRect: nextRect }
                          );
                        }}
                        onDoubleClick={() => {
                          setPopover(null);
                          onOpenDay(cell.date);
                        }}
                        className="relative mx-auto flex h-[20px] w-[20px] items-center justify-center rounded-full text-[10.5px] tabular-nums transition cursor-pointer"
                        style={cell.isToday ? { backgroundColor: accentRed } : undefined}
                      >
                        <span
                          className={`flex h-full w-full items-center justify-center rounded-full ${
                            cell.isToday
                              ? 'text-white font-semibold'
                              : !cell.isCurrentMonth
                              ? systemDark
                                ? 'text-white/28 hover:bg-white/[0.06]'
                                : 'text-[#aeaeb2] hover:bg-black/[0.04]'
                              : cell.isWeekend
                              ? systemDark
                                ? 'text-white/52 hover:bg-white/[0.08]'
                                : 'text-[#6c6c70] hover:bg-black/[0.05]'
                              : systemDark
                              ? 'text-white/90 font-medium hover:bg-white/[0.08]'
                              : 'text-[#1c1c1e] font-medium hover:bg-black/[0.05]'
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
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {popover &&
        popoverLayout &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              position: 'fixed',
              left: popoverLayout.left,
              top: popoverLayout.top,
              width: popoverLayout.totalW,
              height: popoverLayout.bodyH,
              zIndex: 10040,
              filter: shadowFilter,
            }}
            className="select-none"
          >
            <svg
              aria-hidden="true"
              width={popoverLayout.totalW}
              height={popoverLayout.bodyH}
              viewBox={`0 0 ${popoverLayout.totalW} ${popoverLayout.bodyH}`}
              style={{
                position: 'absolute',
                inset: 0,
                overflow: 'visible',
                transform: popoverLayout.placeRight ? undefined : 'scaleX(-1)',
                pointerEvents: 'none',
              }}
            >
              <path
                d={popoverLayout.pathD}
                fill={fillColor}
                stroke={strokeColor}
                strokeWidth="1"
                strokeLinejoin="round"
              />
            </svg>

            <div
              ref={contentRef}
              style={{
                position: 'relative',
                zIndex: 1,
                marginLeft: popoverLayout.placeRight ? TAIL_W : 0,
                marginRight: popoverLayout.placeRight ? 0 : TAIL_W,
              }}
              className={
                isEmpty
                  ? 'inline-flex items-center justify-center whitespace-nowrap px-3.5 py-[6px]'
                  : 'max-h-[156px] min-w-[148px] max-w-[228px] overflow-y-auto px-2.5 py-[7px]'
              }
            >
              {isEmpty ? (
                <span
                  className={`text-[12px] font-medium leading-[17px] ${
                    systemDark ? 'text-white/82' : 'text-[#3a3a3c]'
                  }`}
                >
                  {lang === 'zh-CN' ? '无日程' : 'No Events'}
                </span>
              ) : (
                <div className="flex flex-col gap-[3px]">
                  {popoverEntries.map((item) => {
                    const clickable = item.kind === 'event' && Boolean(item.event);
                    const rowClass = `flex w-full items-center justify-between gap-3 rounded-[7px] px-1 py-[2px] text-left text-[11.5px] leading-[16px] ${
                      clickable
                        ? systemDark
                          ? 'hover:bg-white/[0.1] cursor-pointer transition'
                          : 'hover:bg-black/[0.05] cursor-pointer transition'
                        : ''
                    }`;

                    const inner = (
                      <>
                        <span className="flex min-w-0 items-center gap-1.5">
                          {item.kind === 'holiday' ? (
                            <PurpleStarIcon isDark={systemDark} />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="h-[7px] w-[7px] shrink-0 rounded-full"
                              style={{ backgroundColor: item.colorHex }}
                            />
                          )}
                          <span
                            className={`truncate font-medium ${
                              item.completed
                                ? 'line-through opacity-50'
                                : systemDark
                                ? 'text-white/92'
                                : 'text-[#1c1c1e]'
                            }`}
                          >
                            {item.title}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 text-[10.5px] tabular-nums ${
                            systemDark ? 'text-white/50' : 'text-[#8e8e93]'
                          }`}
                        >
                          {item.timeText}
                        </span>
                      </>
                    );

                    if (clickable && item.event) {
                      return (
                        <button
                          key={item.key}
                          type="button"
                          className={rowClass}
                          onClick={() => {
                            const ev = item.event!;
                            const rect = popover.anchorRect;
                            setPopover(null);
                            onEditEvent(ev, rect);
                          }}
                        >
                          {inner}
                        </button>
                      );
                    }

                    return (
                      <div key={item.key} className={rowClass}>
                        {inner}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
