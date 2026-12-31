import React, { useState } from 'react';
import { Check } from 'lucide-react';
import type { CalendarEvent } from '../../../types';
import {
  getCalendarColorHex,
  layoutWeekAllDaySpans,
  type CalendarCell,
  type CalendarEventOccurrence,
} from '../../../engine/calendar';
import type { LocaleMessages, SupportedLang } from '../../../i18n';
import {
  MONTH_ALLDAY_LANE_H,
  MONTH_ALLDAY_MAX_LANES,
  formatEnDayLabel,
  type CalendarViewMode,
  type ProjectedReminder,
} from './calendarModalUtils';
import { CalendarAllDaySpanBar } from './CalendarAllDaySpanBar';

type WeekAllDaySpanLayout = ReturnType<typeof layoutWeekAllDaySpans>;

interface CalendarMonthViewProps {
  weekHeadersFull: readonly string[];
  weekStartsOn: 0 | 1;
  monthWeeks: readonly (readonly CalendarCell[])[];
  monthWeekAllDayLayouts: readonly WeekAllDaySpanLayout[];
  selectedKey: string;
  selectedEventId: string | null;
  remindersByDate: Map<string, ProjectedReminder[]>;
  gridLineClass: string;
  systemDark: boolean;
  lang: SupportedLang;
  accentRed: string;
  t: LocaleMessages;
  getCellOccurrences: (dateKey: string) => CalendarEventOccurrence[];
  onWheel: (e: React.WheelEvent<HTMLDivElement>) => void;
  onHeaderContextMenu: (e: React.MouseEvent) => void;
  onSelectDateAndSync: (date: Date, targetView?: CalendarViewMode) => void;
  onSelectDate: (date: Date) => void;
  onSelectEventId: (eventId: string | null) => void;
  onCreateDraft: (
    targetDate: Date,
    allDay: boolean,
    startMinutes: number,
    anchorElOrRect:
      | HTMLElement
      | { left: number; top: number; right: number; bottom: number }
      | null
  ) => void;
  onEditDraft: (ev: CalendarEvent, anchorEl: HTMLElement | null) => void;
  onDateCellContextMenu: (
    e: React.MouseEvent,
    date: Date,
    allDay: boolean,
    startMinutes: number,
    anchorRect: { left: number; top: number; right: number; bottom: number }
  ) => void;
  onEventContextMenu: (e: React.MouseEvent, ev: CalendarEvent) => void;
  onReminderContextMenu: (e: React.MouseEvent, rem: ProjectedReminder) => void;
  onEditReminder: (rem: ProjectedReminder, anchorEl: HTMLElement | null) => void;
  onMoveEventToDate: (eventId: string, targetDateKey: string) => void;
  onCompleteTodo: (id: string) => void;
  onUncompleteTodo: (id: string) => void;
}

export const CalendarMonthView: React.FC<CalendarMonthViewProps> = ({
  weekHeadersFull,
  weekStartsOn,
  monthWeeks,
  monthWeekAllDayLayouts,
  selectedEventId,
  remindersByDate,
  gridLineClass,
  systemDark,
  lang,
  accentRed,
  t,
  getCellOccurrences,
  onWheel,
  onHeaderContextMenu,
  onSelectDateAndSync,
  onSelectDate,
  onSelectEventId,
  onCreateDraft,
  onEditDraft,
  onDateCellContextMenu,
  onEventContextMenu,
  onReminderContextMenu,
  onEditReminder,
  onMoveEventToDate,
  onCompleteTodo,
  onUncompleteTodo,
}) => {
  const [draggingEventId, setDraggingEventId] = useState<string | null>(null);
  const [dragOverDateKey, setDragOverDateKey] = useState<string | null>(null);

  return (
  <div
    onWheel={onWheel}
    className="flex flex-1 min-h-0 flex-col select-none"
  >
    <div
      onContextMenu={onHeaderContextMenu}
      className="grid grid-cols-7 shrink-0 px-0 pb-1.5"
    >
      {weekHeadersFull.map((label, idx) => {
        const isWeekendHeader =
          weekStartsOn === 1 ? idx >= 5 : idx === 0 || idx === 6;
        return (
          <div
            key={`${label}-${idx}`}
            className={`pr-2.5 text-right text-[12px] font-medium ${
              isWeekendHeader
                ? systemDark
                  ? 'text-white/44'
                  : 'text-[#8e8e93]'
                : systemDark
                ? 'text-white/70'
                : 'text-[#3a3a3c]'
            }`}
          >
            {label}
          </div>
        );
      })}
    </div>

    <div
      className={`grid flex-1 min-h-0 grid-rows-6 border-t ${gridLineClass}`}
    >
      {monthWeeks.map((weekRow, weekIdx) => {
        const weekLayout = monthWeekAllDayLayouts[weekIdx];
        const visibleSpans = weekLayout.segments.filter(
          (s) => s.lane < MONTH_ALLDAY_MAX_LANES
        );
        const displayedLaneCount = Math.min(
          MONTH_ALLDAY_MAX_LANES,
          weekLayout.laneCount
        );
        const isLastWeek = weekIdx === 5;

        return (
          <div
            key={`wk-${weekRow[0].dateKey}`}
            className={`relative min-h-0 ${
              isLastWeek ? '' : `border-b ${gridLineClass}`
            }`}
          >
            <div className="grid h-full grid-cols-7">
              {weekRow.map((cell, colIdx) => {
                const isDragOver = dragOverDateKey === cell.dateKey;
                const isLastCol = colIdx === 6;
                const isLunarFirst = cell.lunar.lunarDay === 1;
                const pureLunarLabel = isLunarFirst
                  ? cell.lunar.monthLabel
                  : cell.lunar.dayLabel;

                const timedOccs = getCellOccurrences(cell.dateKey).filter(
                  (o) => !o.allDay
                );
                const cellRems = remindersByDate.get(cell.dateKey) ?? [];
                const colAllDayTotal = weekLayout.perColCount[colIdx] ?? 0;
                const hiddenAllDay = Math.max(
                  0,
                  colAllDayTotal - MONTH_ALLDAY_MAX_LANES
                );

                const remainingSlots = Math.max(
                  0,
                  3 - Math.min(colAllDayTotal, MONTH_ALLDAY_MAX_LANES)
                );
                const totalBelow = timedOccs.length + cellRems.length;
                const maxBelow =
                  hiddenAllDay > 0
                    ? Math.max(0, remainingSlots - 1)
                    : totalBelow > remainingSlots
                    ? Math.max(0, remainingSlots - 1)
                    : remainingSlots;

                const visibleTimed = timedOccs.slice(0, maxBelow);
                const remSlots = Math.max(0, maxBelow - visibleTimed.length);
                const visibleRems = cellRems.slice(0, remSlots);
                const hiddenCount =
                  hiddenAllDay +
                  (totalBelow - visibleTimed.length - visibleRems.length);

                const lunarTextColor = !cell.isCurrentMonth
                  ? systemDark
                    ? 'text-white/24'
                    : 'text-[#c7c7cc]'
                  : cell.isWeekend
                  ? systemDark
                    ? 'text-white/44'
                    : 'text-[#8e8e93]'
                  : systemDark
                  ? 'text-white/75'
                  : 'text-[#3a3a3c]';

                const solarTextColor = !cell.isCurrentMonth
                  ? systemDark
                    ? 'text-white/28 font-normal'
                    : 'text-[#b0b0b5] font-normal'
                  : cell.isWeekend
                  ? systemDark
                    ? 'text-white/50 font-normal'
                    : 'text-[#8e8e93] font-normal'
                  : systemDark
                  ? 'text-white/92 font-medium'
                  : 'text-[#1c1c1e] font-medium';

                return (
                  <div
                    key={cell.dateKey}
                    onClick={() => {
                      onSelectDate(cell.date);
                      onSelectEventId(null);
                    }}
                    onDoubleClick={(e) =>
                      onCreateDraft(cell.date, true, 9 * 60, e.currentTarget)
                    }
                    onContextMenu={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      onDateCellContextMenu(e, cell.date, true, 9 * 60, {
                        left: r.left,
                        top: r.top,
                        right: r.right,
                        bottom: r.bottom,
                      });
                    }}
                    onDragOver={(e) => {
                      if (!draggingEventId && !e.dataTransfer.types.includes('text/plain')) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverDateKey !== cell.dateKey) {
                        setDragOverDateKey(cell.dateKey);
                      }
                    }}
                    onDragLeave={(e) => {
                      if (
                        dragOverDateKey === cell.dateKey &&
                        !e.currentTarget.contains(e.relatedTarget as Node | null)
                      ) {
                        setDragOverDateKey(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const eventId = draggingEventId || e.dataTransfer.getData('text/plain');
                      setDraggingEventId(null);
                      setDragOverDateKey(null);
                      if (eventId) {
                        onMoveEventToDate(eventId, cell.dateKey);
                      }
                    }}
                    className={`flex min-h-0 flex-col px-1.5 pt-1 pb-1 overflow-hidden cursor-pointer transition-colors ${
                      isLastCol ? '' : `border-r ${gridLineClass}`
                    } ${
                      isDragOver
                        ? systemDark
                          ? 'bg-[#0a84ff]/[0.16] ring-1 ring-inset ring-[#0a84ff]/50'
                          : 'bg-[#007aff]/[0.08] ring-1 ring-inset ring-[#007aff]/40'
                        : systemDark
                        ? 'hover:bg-white/[0.025]'
                        : 'hover:bg-black/[0.014]'
                    }`}
                  >
                    <div className="flex h-[23px] w-full items-center justify-between gap-1 shrink-0">
                      {lang === 'zh-CN' ? (
                        <span
                          className={`relative inline-flex flex-col items-start text-[12px] leading-none ${lunarTextColor}`}
                        >
                          <span>{pureLunarLabel}</span>
                          {isLunarFirst && (
                            <span
                              aria-hidden="true"
                              className="mt-[2px] h-[1.5px] w-full rounded-full"
                              style={{
                                backgroundColor: accentRed,
                                opacity: cell.isCurrentMonth ? 1 : 0.55,
                              }}
                            />
                          )}
                        </span>
                      ) : (
                        <span />
                      )}

                      {cell.isToday ? (
                        lang === 'zh-CN' ? (
                          <span className="inline-flex items-center leading-none tabular-nums">
                            {cell.day === 1 && (
                              <span
                                style={{ color: accentRed }}
                                className="mr-[1px] text-[12px] font-semibold"
                              >
                                {`${cell.month + 1}月`}
                              </span>
                            )}
                            <span
                              style={{ backgroundColor: accentRed }}
                              className="inline-flex h-[21px] min-w-[21px] items-center justify-center rounded-full px-1 text-[12px] font-bold text-white"
                            >
                              {cell.day}
                            </span>
                            <span
                              style={{ color: accentRed }}
                              className="ml-[1.5px] text-[12px] font-semibold"
                            >
                              日
                            </span>
                          </span>
                        ) : (
                          <span
                            style={{ backgroundColor: accentRed }}
                            className="inline-flex h-[21px] min-w-[21px] items-center justify-center rounded-full px-1.5 text-[12px] font-bold text-white tabular-nums leading-none"
                          >
                            {formatEnDayLabel(cell)}
                          </span>
                        )
                      ) : (
                        <span
                          className={`text-[12.5px] tabular-nums leading-none ${solarTextColor}`}
                        >
                          {lang === 'zh-CN'
                            ? cell.day === 1
                              ? `${cell.month + 1}月1日`
                              : `${cell.day}日`
                            : formatEnDayLabel(cell)}
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        paddingTop:
                          displayedLaneCount > 0
                            ? `${displayedLaneCount * MONTH_ALLDAY_LANE_H + 2}px`
                            : '2px',
                      }}
                      className="flex-1 min-h-0 space-y-[2px] overflow-hidden"
                    >
                      {visibleTimed.map((occ) => {
                        const hex = getCalendarColorHex(occ.color, systemDark);
                        const isSel = selectedEventId === occ.event.id;
                        return (
                          <div
                            key={occ.occurrenceKey}
                            draggable
                            onDragStart={(e) => {
                              e.stopPropagation();
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', occ.event.id);
                              setDraggingEventId(occ.event.id);
                              onSelectDate(cell.date);
                              onSelectEventId(occ.event.id);
                            }}
                            onDragEnd={() => {
                              setDraggingEventId(null);
                              setDragOverDateKey(null);
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectDate(cell.date);
                              onSelectEventId(occ.event.id);
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              onEditDraft(occ.event, e.currentTarget);
                            }}
                            onContextMenu={(e) => {
                              onSelectDate(cell.date);
                              onEventContextMenu(e, occ.event);
                            }}
                            style={isSel ? { backgroundColor: hex } : undefined}
                            className={`flex items-center gap-1 truncate rounded-[4px] px-1 py-[1px] text-[11px] leading-[1.3] ${
                              isSel
                                ? 'text-white font-medium'
                                : systemDark
                                ? 'text-white/88 hover:bg-white/[0.06]'
                                : 'text-[#1c1c1e] hover:bg-black/[0.04]'
                            }`}
                          >
                            <span
                              className="h-[10px] w-[3px] shrink-0 rounded-full"
                              style={{ backgroundColor: isSel ? '#ffffff' : hex }}
                            />
                            <span className="min-w-0 flex-1 truncate font-medium">{occ.event.title}</span>
                            {occ.event.startTime && (
                              <span
                                className={`shrink-0 tabular-nums text-[10.5px] ${
                                  isSel
                                    ? 'text-white/85'
                                    : systemDark
                                    ? 'text-white/48'
                                    : 'text-[#8e8e93]'
                                }`}
                              >
                                {occ.event.startTime}
                              </span>
                            )}
                          </div>
                        );
                      })}

                      {visibleRems.map((rem) => (
                        <div
                          key={`m-rem-${rem.item.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectDate(cell.date);
                            onEditReminder(rem, e.currentTarget);
                          }}
                          onContextMenu={(e) => {
                            onSelectDate(cell.date);
                            onReminderContextMenu(e, rem);
                          }}
                          className={`flex items-center gap-1 truncate rounded-[4px] px-1 py-[1px] text-[10.5px] leading-[1.3] cursor-pointer transition-colors ${
                            rem.completed ? 'opacity-45 line-through' : ''
                          } ${
                            systemDark
                              ? 'text-white/75 hover:bg-white/[0.06]'
                              : 'text-[#3a3a3c] hover:bg-black/[0.04]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (rem.completed) {
                                onUncompleteTodo(rem.item.id);
                              } else {
                                onCompleteTodo(rem.item.id);
                              }
                            }}
                            className={`flex h-[11px] w-[11px] shrink-0 items-center justify-center rounded-full border cursor-pointer ${
                              rem.completed
                                ? 'bg-[#0a84ff] border-[#0a84ff] text-white'
                                : systemDark
                                ? 'border-white/45 hover:border-white/80'
                                : 'border-black/35 hover:border-black/70'
                            }`}
                          >
                            {rem.completed && (
                              <Check className="h-2 w-2 stroke-[3]" />
                            )}
                          </button>
                          <span className="truncate">{rem.item.title}</span>
                        </div>
                      ))}

                      {hiddenCount > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectDateAndSync(cell.date, 'day');
                          }}
                          className={`px-1 text-[10px] font-medium leading-none hover:underline cursor-pointer ${
                            systemDark ? 'text-white/52' : 'text-[#6c6c70]'
                          }`}
                        >
                          {`${t.calendarMoreCountPrefix}${hiddenCount}${t.calendarMoreCountSuffix}`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {visibleSpans.length > 0 && (
              <div
                style={{ gridAutoRows: '17.5px' }}
                className="pointer-events-none absolute inset-x-0 top-[28px] grid grid-cols-7 gap-y-[1.5px]"
              >
                {visibleSpans.map((seg) => (
                  <CalendarAllDaySpanBar
                    key={seg.key}
                    seg={seg}
                    compact={true}
                    systemDark={systemDark}
                    selectedEventId={selectedEventId}
                    onSelectEvent={(id) => onSelectEventId(id)}
                    onEditEvent={onEditDraft}
                    onEventContextMenu={onEventContextMenu}
                    onDragStartEvent={(ev) => {
                      setDraggingEventId(ev.id);
                      onSelectEventId(ev.id);
                    }}
                    onDragEndEvent={() => {
                      setDraggingEventId(null);
                      setDragOverDateKey(null);
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  </div>
  );
};
