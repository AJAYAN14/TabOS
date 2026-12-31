import React from 'react';
import { Check } from 'lucide-react';
import type { CalendarEvent } from '../../../types';
import {
  getAppleShortWeekday,
  getCalendarColorHex,
  layoutTimedOccurrences,
  layoutWeekAllDaySpans,
  parseTimeMinutes,
  type CalendarCell,
  type CalendarEventOccurrence,
} from '../../../engine/calendar';
import type { LocaleMessages, SupportedLang } from '../../../i18n';
import {
  HOURS_24,
  HOUR_ROW_PX,
  hexWithAlpha,
  type CalendarViewMode,
  type EventDraftState,
  type ProjectedReminder,
} from './calendarModalUtils';
import {
  CalendarAllDaySpanBar,
  type SelectedHolidayInfo,
} from './CalendarAllDaySpanBar';

type WeekAllDaySpanLayout = ReturnType<typeof layoutWeekAllDaySpans>;

interface CalendarTimeAxisViewProps {
  activeTimeColumns: readonly CalendarCell[];
  timeViewAllDayLayout: WeekAllDaySpanLayout;
  timeGridScrollRef: React.RefObject<HTMLDivElement | null>;
  viewMode: CalendarViewMode;
  selectedKey: string;
  selectedEventId: string | null;
  selectedHolidayKey?: string | null;
  eventDraft?: EventDraftState | null;
  remindersByDate: Map<string, ProjectedReminder[]>;
  gridLineClass: string;
  systemDark: boolean;
  lang: SupportedLang;
  accentRed: string;
  nowMinutesOfDay: number;
  t: LocaleMessages;
  showAllDayEvents?: boolean;
  showTravelTime?: boolean;
  getCellOccurrences: (dateKey: string) => CalendarEventOccurrence[];
  onHeaderContextMenu: (e: React.MouseEvent) => void;
  onSelectDateAndSync: (date: Date, targetView?: CalendarViewMode) => void;
  onSelectDate: (date: Date) => void;
  onSelectEventId: (eventId: string | null) => void;
  onSelectHoliday?: (holiday: SelectedHolidayInfo) => void;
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
  onReminderContextMenu?: (e: React.MouseEvent, rem: ProjectedReminder) => void;
  onCompleteTodo: (id: string) => void;
  onUncompleteTodo: (id: string) => void;
}

export const CalendarTimeAxisView: React.FC<CalendarTimeAxisViewProps> = ({
  activeTimeColumns,
  timeViewAllDayLayout,
  timeGridScrollRef,
  viewMode,
  selectedEventId,
  selectedHolidayKey = null,
  eventDraft = null,
  remindersByDate,
  gridLineClass,
  systemDark,
  lang,
  accentRed,
  nowMinutesOfDay,
  t,
  showAllDayEvents = true,
  showTravelTime = true,
  getCellOccurrences,
  onSelectDateAndSync,
  onSelectDate,
  onSelectEventId,
  onSelectHoliday,
  onCreateDraft,
  onEditDraft,
  onDateCellContextMenu,
  onEventContextMenu,
  onReminderContextMenu,
  onCompleteTodo,
  onUncompleteTodo,
}) => {
  const colCount = activeTimeColumns.length;
  const visibleTimeLanes = showAllDayEvents
    ? timeViewAllDayLayout.segments.filter((s) => s.lane < 4)
    : [];
  const timeLaneCount = showAllDayEvents ? Math.min(4, timeViewAllDayLayout.laneCount) : 0;
  const createDraft = eventDraft?.mode === 'create' ? eventDraft : null;
  const [scrollbarWidth, setScrollbarWidth] = React.useState(0);

  React.useLayoutEffect(() => {
    const el = timeGridScrollRef.current;
    if (!el) return;
    let rafId: number | null = null;
    const sync = () => {
      const next = Math.max(0, el.offsetWidth - el.clientWidth);
      setScrollbarWidth((prev) => (prev === next ? prev : next));
    };
    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        sync();
      });
    };
    sync();
    const ro = new ResizeObserver(scheduleSync);
    ro.observe(el);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [timeGridScrollRef, viewMode, colCount]);

  return (
    <div className="flex flex-1 min-h-0 flex-col select-none">
      {viewMode === 'week' && (
        <div
          className={`grid shrink-0 border-t border-b ${gridLineClass}`}
          style={{
            gridTemplateColumns: `56px repeat(${colCount}, minmax(0, 1fr))`,
            paddingRight: scrollbarWidth > 0 ? `${scrollbarWidth}px` : undefined,
          }}
        >
          <div
            className={`flex items-end justify-end pr-1.5 pb-1 text-[10px] border-r ${gridLineClass} ${
              systemDark ? 'text-white/42' : 'text-[#8e8e93]'
            }`}
          >
            {lang === 'zh-CN' && colCount > 1 ? activeTimeColumns[0]?.lunar.monthLabel : ''}
          </div>
          {activeTimeColumns.map((cell, idx) => (
            <div
              key={cell.dateKey}
              onClick={() => onSelectDateAndSync(cell.date)}
              onDoubleClick={() => onSelectDateAndSync(cell.date, 'day')}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 cursor-pointer transition-colors ${
                idx < colCount - 1 ? `border-r ${gridLineClass}` : ''
              } ${systemDark ? 'hover:bg-white/[0.04]' : 'hover:bg-black/[0.02]'}`}
            >
              <div className="flex items-center justify-center gap-1">
                <span
                  className={`inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1 text-[12.5px] tabular-nums ${
                    cell.isToday
                      ? 'text-white font-semibold'
                      : systemDark
                      ? 'text-white/90 font-medium'
                      : 'text-[#1c1c1e] font-medium'
                  }`}
                  style={cell.isToday ? { backgroundColor: accentRed } : undefined}
                >
                  {cell.day}
                </span>
                <span
                  className={`text-[11.5px] font-medium ${
                    systemDark ? 'text-white/70' : 'text-[#1c1c1e]'
                  }`}
                >
                  {getAppleShortWeekday(cell.date, lang)}
                </span>
              </div>
              {lang === 'zh-CN' && colCount > 1 && (
                <span
                  className={`truncate max-w-[56px] text-[10px] leading-none ${
                    systemDark ? 'text-white/38' : 'text-[#8e8e93]'
                  }`}
                >
                  {cell.lunar.lunarDay === 1 ? cell.lunar.monthLabel : cell.lunar.dayLabel}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      <div
        className={`grid shrink-0 border-b ${gridLineClass} ${
          viewMode === 'day' ? `border-t ${gridLineClass}` : ''
        }`}
        style={{
          gridTemplateColumns: `56px minmax(0, 1fr)`,
          paddingRight: scrollbarWidth > 0 ? `${scrollbarWidth}px` : undefined,
        }}
      >
        <div
          className={`flex items-start justify-end pr-2 pt-[7px] pb-1 text-[10.5px] leading-none border-r ${gridLineClass} ${
            systemDark ? 'text-white/45' : 'text-[#8e8e93]'
          }`}
        >
          {t.calendarAllDay}
        </div>

        <div className="relative min-h-[26px]">
          <div
            className="grid h-full"
            style={{
              gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
            }}
          >
            {activeTimeColumns.map((cell, idx) => {
              const allDayRems = (remindersByDate.get(cell.dateKey) ?? []).filter(
                (r) => r.minutes === null
              );
              const hasInlineAllDayItem =
                allDayRems.length > 0 ||
                Boolean(createDraft?.allDay && createDraft.startDate === cell.dateKey);
              return (
                <div
                  key={`allday-bg-${cell.dateKey}`}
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
                  style={{
                    paddingTop: timeLaneCount > 0 ? `${timeLaneCount * 21 + 4}px` : undefined,
                  }}
                  className={`px-1 space-y-0.5 ${
                    hasInlineAllDayItem || timeLaneCount === 0
                      ? 'min-h-[26px] pb-1'
                      : 'pb-1'
                  } ${idx < colCount - 1 ? `border-r ${gridLineClass}` : ''}`}
                >
                  {createDraft?.allDay && createDraft.startDate === cell.dateKey && (
                    <div
                      className="flex h-[19px] items-center gap-1.5 truncate rounded-full bg-[#0a84ff] px-2 text-[11.5px] font-semibold text-white leading-none shadow-sm"
                    >
                      <span
                        aria-hidden="true"
                        className="h-[6px] w-[6px] shrink-0 rounded-full bg-white"
                      />
                      <span className="truncate">
                        {createDraft.title.trim() || t.calendarNewEvent}
                      </span>
                    </div>
                  )}
                  {allDayRems.map((rem) => (
                    <div
                      key={`rem-ad-${rem.item.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className={`flex items-center gap-1 truncate rounded-[4px] px-1 py-[1px] text-[10.5px] ${
                        rem.completed ? 'opacity-50 line-through' : ''
                      } ${systemDark ? 'text-white/75' : 'text-[#3a3a3c]'}`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          rem.completed
                            ? onUncompleteTodo(rem.item.id)
                            : onCompleteTodo(rem.item.id)
                        }
                        className={`flex h-3 w-3 shrink-0 items-center justify-center rounded-full border cursor-pointer ${
                          rem.completed
                            ? 'bg-[#0a84ff] border-[#0a84ff] text-white'
                            : systemDark
                            ? 'border-white/45 hover:border-white/80'
                            : 'border-black/35 hover:border-black/70'
                        }`}
                      >
                        {rem.completed && <Check className="h-2 w-2 stroke-[3]" />}
                      </button>
                      <span className="truncate">{rem.item.title}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>

          {visibleTimeLanes.length > 0 && (
            <div
              style={{
                gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
                gridAutoRows: '19px',
              }}
              className="pointer-events-none absolute inset-x-0 top-1 grid gap-y-[2px]"
            >
              {visibleTimeLanes.map((seg) => (
                <CalendarAllDaySpanBar
                  key={seg.key}
                  seg={seg}
                  compact={false}
                  systemDark={systemDark}
                  selectedEventId={selectedEventId}
                  selectedHolidayKey={selectedHolidayKey}
                  onSelectEvent={(id) => onSelectEventId(id)}
                  onSelectHoliday={onSelectHoliday}
                  onEditEvent={onEditDraft}
                  onEventContextMenu={onEventContextMenu}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <div ref={timeGridScrollRef} className="flex-1 min-h-0 overflow-y-auto">
        <div
          className="relative grid"
          style={{
            height: `${24 * HOUR_ROW_PX}px`,
            gridTemplateColumns: `56px repeat(${colCount}, minmax(0, 1fr))`,
          }}
        >
          <div className={`relative border-r ${gridLineClass}`}>
            {HOURS_24.map((hr) => (
              <div
                key={hr}
                style={{ top: `${hr * HOUR_ROW_PX}px`, height: `${HOUR_ROW_PX}px` }}
                className="absolute inset-x-0"
              >
                {hr > 0 && (
                  <span
                    className={`absolute -top-[8px] right-2 text-[10.5px] tabular-nums ${
                      systemDark ? 'text-white/42' : 'text-[#8e8e93]'
                    }`}
                  >
                    {`${String(hr).padStart(2, '0')}:00`}
                  </span>
                )}
              </div>
            ))}
          </div>

          {activeTimeColumns.map((cell, colIdx) => {
            const timedOccs = layoutTimedOccurrences(getCellOccurrences(cell.dateKey));
            const timedRems = (remindersByDate.get(cell.dateKey) ?? []).filter(
              (r): r is ProjectedReminder & { minutes: number } => r.minutes !== null
            );

            return (
              <div
                key={`col-${cell.dateKey}`}
                onClick={() => {
                  onSelectDate(cell.date);
                  onSelectEventId(null);
                }}
                onDoubleClick={(e) => {
                  const colRect = e.currentTarget.getBoundingClientRect();
                  const offsetY = Math.max(0, e.clientY - colRect.top);
                  const snappedMin =
                    Math.floor(((offsetY / HOUR_ROW_PX) * 60) / 30) * 30;
                  const anchorSlot = {
                    left: colRect.left + 8,
                    right: colRect.right - 8,
                    top: colRect.top + (snappedMin / 60) * HOUR_ROW_PX,
                    bottom: colRect.top + ((snappedMin + 60) / 60) * HOUR_ROW_PX,
                  };
                  onCreateDraft(cell.date, false, snappedMin, anchorSlot);
                }}
                onContextMenu={(e) => {
                  const colRect = e.currentTarget.getBoundingClientRect();
                  const offsetY = Math.max(0, e.clientY - colRect.top);
                  const snappedMin =
                    Math.floor(((offsetY / HOUR_ROW_PX) * 60) / 30) * 30;
                  const anchorSlot = {
                    left: colRect.left + 8,
                    right: colRect.right - 8,
                    top: colRect.top + (snappedMin / 60) * HOUR_ROW_PX,
                    bottom: colRect.top + ((snappedMin + 60) / 60) * HOUR_ROW_PX,
                  };
                  onDateCellContextMenu(e, cell.date, false, snappedMin, anchorSlot);
                }}
                className={`relative ${
                  colIdx < colCount - 1 ? `border-r ${gridLineClass}` : ''
                }`}
              >
                {HOURS_24.map((hr) => (
                  <div
                    key={hr}
                    style={{ top: `${hr * HOUR_ROW_PX}px` }}
                    className={`pointer-events-none absolute inset-x-0 border-t ${gridLineClass}`}
                  />
                ))}

                {createDraft &&
                  !createDraft.allDay &&
                  createDraft.startDate === cell.dateKey &&
                  (() => {
                    const startMin = parseTimeMinutes(createDraft.startTime) ?? 9 * 60;
                    const endMin = parseTimeMinutes(createDraft.endTime) ?? startMin + 60;
                    const safeEndMin = Math.max(startMin + 30, endMin);
                    const topPx = (startMin / 60) * HOUR_ROW_PX + 1;
                    const heightPx = Math.max(
                      24,
                      ((safeEndMin - startMin) / 60) * HOUR_ROW_PX - 2
                    );
                    return (
                      <div
                        aria-hidden="true"
                        style={{
                          top: `${topPx}px`,
                          height: `${heightPx}px`,
                          left: '2px',
                          right: '2px',
                        }}
                        className="pointer-events-none absolute z-20 overflow-hidden rounded-[5px] bg-[#0a84ff] px-1.5 py-0.5 text-white shadow-sm"
                      >
                        <div className="truncate text-[11.5px] font-semibold leading-tight">
                          {createDraft.title.trim() || t.calendarNewEvent}
                        </div>
                        {heightPx >= 32 && (
                          <div className="truncate text-[10px] tabular-nums text-white/88 leading-tight">
                            {`${createDraft.startTime} – ${createDraft.endTime}`}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                {timedOccs.map((occ) => {
                  const hex = getCalendarColorHex(occ.color, systemDark);
                  const isSel = selectedEventId === occ.event.id;
                  const topPx = (occ.startMinutes / 60) * HOUR_ROW_PX + 1;
                  const heightPx = Math.max(
                    20,
                    ((occ.endMinutes - occ.startMinutes) / 60) * HOUR_ROW_PX - 2
                  );
                  const colWidthPct = 100 / occ.totalColumns;
                  const leftPct = occ.column * colWidthPct;
                  const travelMin =
                    showTravelTime && occ.event.travelTimeMinutes
                      ? Math.max(0, occ.event.travelTimeMinutes)
                      : 0;
                  const travelHeightPx = (travelMin / 60) * HOUR_ROW_PX;

                  return (
                    <React.Fragment key={occ.occurrenceKey}>
                      {travelMin > 0 && (
                        <div
                          aria-hidden="true"
                          style={{
                            top: `${Math.max(0, topPx - travelHeightPx)}px`,
                            height: `${travelHeightPx}px`,
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${colWidthPct}% - 4px)`,
                            backgroundColor: hexWithAlpha(hex, systemDark ? 0.12 : 0.08),
                            borderLeft: `2px dashed ${hex}`,
                          }}
                          className="pointer-events-none absolute z-[9] rounded-t-[4px] px-1 text-[9.5px] truncate opacity-75"
                        >
                          {`${travelMin}m`}
                        </div>
                      )}
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectEventId(occ.event.id);
                          onSelectDate(cell.date);
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onEditDraft(occ.event, e.currentTarget);
                        }}
                        onContextMenu={(e) => {
                          onSelectDate(cell.date);
                          onEventContextMenu(e, occ.event);
                        }}
                        style={{
                          top: `${topPx}px`,
                          height: `${heightPx}px`,
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${colWidthPct}% - 4px)`,
                          backgroundColor: isSel
                            ? hex
                            : hexWithAlpha(hex, systemDark ? 0.28 : 0.16),
                          borderLeft: `3px solid ${hex}`,
                        }}
                        className={`absolute z-10 overflow-hidden rounded-[5px] px-1.5 py-0.5 cursor-pointer transition-shadow ${
                          isSel
                            ? 'text-white shadow-sm'
                            : systemDark
                            ? 'text-white/95'
                            : 'text-[#1c1c1e]'
                        }`}
                      >
                        <div className="truncate text-[11.5px] font-semibold leading-tight">
                          {occ.event.title}
                        </div>
                        {heightPx >= 34 && (
                          <div
                            className={`truncate text-[10px] tabular-nums leading-tight ${
                              isSel
                                ? 'text-white/85'
                                : systemDark
                                ? 'text-white/62'
                                : 'text-[#5c5c60]'
                            }`}
                          >
                            {`${occ.event.startTime ?? ''} – ${occ.event.endTime ?? ''}`}
                          </div>
                        )}
                      </div>
                    </React.Fragment>
                  );
                })}

                {timedRems.map((rem) => {
                  const topPx = (rem.minutes / 60) * HOUR_ROW_PX + 1;
                  return (
                    <div
                      key={`rem-tm-${rem.item.id}`}
                      onClick={(e) => e.stopPropagation()}
                      onContextMenu={(e) => onReminderContextMenu?.(e, rem)}
                      style={{ top: `${topPx}px` }}
                      className={`absolute inset-x-1.5 z-10 flex items-center gap-1.5 rounded-[5px] px-1.5 py-0.5 text-[11px] backdrop-blur-sm ${
                        rem.completed ? 'opacity-50 line-through' : ''
                      } ${
                        systemDark
                          ? 'bg-white/[0.1] text-white/88'
                          : 'bg-black/[0.06] text-[#1c1c1e]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          rem.completed
                            ? onUncompleteTodo(rem.item.id)
                            : onCompleteTodo(rem.item.id)
                        }
                        className={`flex h-3 w-3 shrink-0 items-center justify-center rounded-full border cursor-pointer ${
                          rem.completed
                            ? 'bg-[#0a84ff] border-[#0a84ff] text-white'
                            : systemDark
                            ? 'border-white/50 hover:border-white/85'
                            : 'border-black/35 hover:border-black/70'
                        }`}
                      >
                        {rem.completed && <Check className="h-2 w-2 stroke-[3]" />}
                      </button>
                      <span className="shrink-0 text-[10px] tabular-nums opacity-70">
                        {rem.item.dueTime}
                      </span>
                      <span className="truncate font-medium">{rem.item.title}</span>
                    </div>
                  );
                })}

                {cell.isToday && (
                  <div
                    aria-hidden="true"
                    style={{ top: `${(nowMinutesOfDay / 60) * HOUR_ROW_PX}px` }}
                    className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                  >
                    <span
                      className="-ml-[3.5px] h-[7px] w-[7px] shrink-0 rounded-full"
                      style={{ backgroundColor: accentRed }}
                    />
                    <span
                      className="h-[1.5px] flex-1"
                      style={{ backgroundColor: accentRed }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
