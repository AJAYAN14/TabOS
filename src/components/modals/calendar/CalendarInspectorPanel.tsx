import React from 'react';
import { ChevronLeft, ChevronRight, Repeat, Search, Sparkles, X } from 'lucide-react';
import type {
  CalendarEvent,
  CalendarGroup,
  CalendarRepeat,
  TodoList,
  TodoPriority,
} from '../../../types';
import {
  formatMinutesToHHMM,
  getDaysOffsetFromToday,
  parseCalendarDateKey,
  parseTimeMinutes,
  resolveCalendarColorHex,
  type CalendarCell,
} from '../../../engine/calendar';
import type { LocaleMessages } from '../../../i18n';
import { MacDatePicker, MacSelect, MacTimePicker } from '../../ui/MacPickers';
import type {
  CalendarViewMode,
  EventDraftState,
  ReminderDraftState,
} from './calendarModalUtils';
import type { CalendarSearchResultItem } from './CalendarToolbar';
import type { SelectedHolidayInfo } from './CalendarAllDaySpanBar';
import { CalendarEventForm } from './CalendarEventForm';

interface CalendarInspectorPanelProps {
  miniCells: readonly CalendarCell[];
  weekHeadersFull: readonly string[];
  weekHeadersCompact: readonly string[];
  selectedKey: string;
  selectedEvent: CalendarEvent | null;
  selectedHoliday?: SelectedHolidayInfo | null;
  eventDraft: EventDraftState | null;
  reminderDraft: ReminderDraftState | null;
  calendars: CalendarGroup[];
  todoLists: TodoList[];
  weekStartsOn: 0 | 1;
  systemDark: boolean;
  lang: 'zh-CN' | 'en';
  accentRed: string;
  flatControlPillClass?: string;
  prevAriaLabel?: string;
  nextAriaLabel?: string;
  searchBoxRef?: React.RefObject<HTMLDivElement | null>;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  searchOpen?: boolean;
  searchQuery?: string;
  searchResults?: readonly CalendarSearchResultItem[];
  draftTitleRef?: React.RefObject<HTMLInputElement | null>;
  reminderTitleRef?: React.RefObject<HTMLInputElement | null>;
  t: LocaleMessages;
  onShiftMain?: (delta: number) => void;
  onJumpToday?: () => void;
  onSelectDate: (date: Date) => void;
  onSelectDateAndSync?: (date: Date, targetView?: CalendarViewMode) => void;
  onSelectEventId?: (eventId: string) => void;
  onOpenSearch?: () => void;
  onCloseSearch?: () => void;
  onClearAndCloseSearch?: () => void;
  onChangeSearchQuery?: (query: string) => void;
  onChangeEventDraft: React.Dispatch<React.SetStateAction<EventDraftState | null>>;
  onChangeReminderDraft: React.Dispatch<React.SetStateAction<ReminderDraftState | null>>;
  onSwitchDraftToReminder: () => void;
  onSwitchDraftToEvent: () => void;
  onSubmitEventDraft: () => void;
  onSubmitReminderDraft: () => void;
  onDiscardDraft: () => void;
  onUpdateEvent: (id: string, patch: Partial<CalendarEvent>) => void;
  onDeleteEvent: (id: string) => void;
  onUnsubscribeCalendar?: (calendarId: string) => void;
  onHideHolidaysLayer?: () => void;
  onAskAiForEvent?: (event: CalendarEvent) => void;
}

function getRepeatLabel(repeat: CalendarRepeat | undefined, t: LocaleMessages): string {
  switch (repeat) {
    case 'daily':
      return t.todoRepeatDaily;
    case 'weekdays':
      return t.todoRepeatWeekdays;
    case 'weekly':
      return t.todoRepeatWeekly;
    case 'monthly':
      return t.todoRepeatMonthly;
    case 'yearly':
      return t.todoRepeatYearly;
    default:
      return '';
  }
}

function formatFullDateWithWeekday(dateKey: string, lang: 'zh-CN' | 'en'): string {
  const d = parseCalendarDateKey(dateKey);
  if (!d) return dateKey;
  if (lang === 'zh-CN') {
    const names = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${names[d.getDay()]}`;
  }
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    weekday: 'short',
  });
}

function getRelativeDateSubtitle(dateKey: string, t: LocaleMessages): string {
  const parsed = parseCalendarDateKey(dateKey);
  if (!parsed) return dateKey;
  const diff = getDaysOffsetFromToday(parsed, new Date());
  if (diff === 0) return t.calendarToday;
  if (diff === -1) return t.calendarYesterday;
  if (diff === 1) return t.calendarTomorrow;
  return dateKey;
}

export const CalendarInspectorPanel: React.FC<CalendarInspectorPanelProps> = ({
  miniCells,
  weekHeadersFull,
  weekHeadersCompact,
  selectedKey,
  selectedEvent,
  selectedHoliday = null,
  eventDraft,
  reminderDraft,
  calendars,
  todoLists,
  weekStartsOn,
  systemDark,
  lang,
  accentRed,
  flatControlPillClass = '',
  prevAriaLabel = '',
  nextAriaLabel = '',
  searchBoxRef,
  searchInputRef,
  searchOpen = false,
  searchQuery = '',
  searchResults = [],
  draftTitleRef,
  reminderTitleRef,
  t,
  onShiftMain,
  onJumpToday,
  onSelectDate,
  onSelectDateAndSync,
  onSelectEventId,
  onOpenSearch,
  onCloseSearch,
  onClearAndCloseSearch,
  onChangeSearchQuery,
  onChangeEventDraft,
  onChangeReminderDraft,
  onSwitchDraftToReminder,
  onSwitchDraftToEvent,
  onSubmitEventDraft,
  onSubmitReminderDraft,
  onDiscardDraft,
  onUpdateEvent,
  onDeleteEvent,
  onUnsubscribeCalendar,
  onHideHolidaysLayer,
  onAskAiForEvent,
}) => {
  const [localDraft, setLocalDraft] = React.useState<EventDraftState | null>(null);
  const localEventIdRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!selectedEvent) {
      localEventIdRef.current = null;
      setLocalDraft(null);
      return;
    }
    if (localEventIdRef.current === selectedEvent.id) {
      setLocalDraft((prev) =>
        prev
          ? {
              ...prev,
              title: selectedEvent.title,
              calendarId: selectedEvent.calendarId,
              allDay: selectedEvent.allDay,
              startDate: selectedEvent.startDate,
              endDate: selectedEvent.endDate,
              startTime: selectedEvent.startTime ?? '09:00',
              endTime: selectedEvent.endTime ?? '10:00',
              repeat: selectedEvent.repeat ?? 'none',
              location: selectedEvent.location ?? '',
              url: selectedEvent.url ?? '',
              attachments: selectedEvent.attachments ?? [],
              travelTimeMinutes: selectedEvent.travelTimeMinutes,
              alertMinutes: selectedEvent.alertMinutes ?? null,
              notes: selectedEvent.notes ?? '',
            }
          : null
      );
      return;
    }
    localEventIdRef.current = selectedEvent.id;
    setLocalDraft({
      mode: 'edit',
      eventId: selectedEvent.id,
      title: selectedEvent.title,
      calendarId: selectedEvent.calendarId,
      allDay: selectedEvent.allDay,
      startDate: selectedEvent.startDate,
      endDate: selectedEvent.endDate,
      startTime: selectedEvent.startTime ?? '09:00',
      endTime: selectedEvent.endTime ?? '10:00',
      repeat: selectedEvent.repeat ?? 'none',
      location: selectedEvent.location ?? '',
      url: selectedEvent.url ?? '',
      attachments: selectedEvent.attachments ?? [],
      travelTimeMinutes: selectedEvent.travelTimeMinutes,
      alertMinutes: selectedEvent.alertMinutes ?? null,
      timeExpanded: false,
      notesExpanded: Boolean(
        selectedEvent.url ||
          (selectedEvent.attachments && selectedEvent.attachments.length > 0)
      ),
      notes: selectedEvent.notes ?? '',
      anchorRect: null,
    });
  }, [selectedEvent]);

  const applySelectedEventPatch = React.useCallback(
    (next: EventDraftState | null) => {
      if (!next || !next.eventId) return;
      const startMin = parseTimeMinutes(next.startTime) ?? 9 * 60;
      const endMin = parseTimeMinutes(next.endTime) ?? startMin + 60;
      const safeEndDate =
        next.endDate >= next.startDate ? next.endDate : next.startDate;
      const safeEndTime =
        !next.allDay && safeEndDate === next.startDate && endMin <= startMin
          ? formatMinutesToHHMM(Math.min(23 * 60 + 59, startMin + 60))
          : next.endTime;

      onUpdateEvent(next.eventId, {
        title: next.title,
        calendarId: next.calendarId,
        allDay: next.allDay,
        startDate: next.startDate,
        endDate: safeEndDate,
        startTime: next.allDay ? undefined : next.startTime,
        endTime: next.allDay ? undefined : safeEndTime,
        repeat: next.repeat,
        location: next.location?.trim() || undefined,
        url: next.url?.trim() || undefined,
        attachments:
          next.attachments && next.attachments.length > 0
            ? next.attachments
            : undefined,
        travelTimeMinutes:
          !next.allDay && next.travelTimeMinutes
            ? next.travelTimeMinutes
            : undefined,
        alertMinutes: next.alertMinutes ?? null,
        notes: next.notes,
        updatedAt: Date.now(),
      });
    },
    [onUpdateEvent]
  );

  const handleLocalDraftChange: React.Dispatch<
    React.SetStateAction<EventDraftState | null>
  > = (updater) => {
    setLocalDraft((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (next && next.eventId && prev) {
        const metaChanged =
          next.title !== prev.title ||
          next.calendarId !== prev.calendarId ||
          next.allDay !== prev.allDay ||
          next.startDate !== prev.startDate ||
          next.endDate !== prev.endDate ||
          next.startTime !== prev.startTime ||
          next.endTime !== prev.endTime ||
          next.repeat !== prev.repeat ||
          next.location !== prev.location ||
          next.url !== prev.url ||
          next.attachments !== prev.attachments ||
          next.travelTimeMinutes !== prev.travelTimeMinutes ||
          next.alertMinutes !== prev.alertMinutes ||
          next.notes !== prev.notes;
        if (metaChanged) {
          applySelectedEventPatch(next);
        }
      }
      return next;
    });
  };

  const selectedEventCalendar = selectedEvent
    ? calendars.find((c) => c.id === selectedEvent.calendarId) ?? null
    : null;
  const isReadonlyHoliday = Boolean(
    !eventDraft && !reminderDraft && !selectedEvent && selectedHoliday
  );
  const isReadonlySubscription = Boolean(
    !eventDraft && !reminderDraft && selectedEvent && selectedEventCalendar?.isSubscription
  );

  const cardClass = systemDark
    ? 'bg-white/[0.06] border-white/[0.08]'
    : 'bg-black/[0.035] border-black/[0.06]';
  const dividerClass = systemDark ? 'border-white/[0.08]' : 'border-black/[0.06]';
  const mutedText = systemDark ? 'text-white/55' : 'text-[#6e6e73]';

  const hasActiveDraft = Boolean(eventDraft || reminderDraft);
  const showSegmentedTabs = Boolean(
    reminderDraft || eventDraft?.mode === 'create'
  );

  return (
    <aside
      className={`hidden md:flex w-[268px] shrink-0 flex-col border-l overflow-y-auto px-3 pt-[14px] pb-3 select-none ${
        systemDark
          ? 'border-white/[0.08] bg-[#2a2a2d]/50'
          : 'border-[#e6e6ea] bg-[#f7f7f9]/85'
      }`}
    >
      <div ref={searchBoxRef} className="relative flex items-center justify-end pb-2.5 shrink-0">
        <div
          className={`relative flex h-7 items-center overflow-hidden rounded-full transition-[width,padding] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${flatControlPillClass} ${
            searchOpen ? 'w-full pl-2.5 pr-1.5' : 'w-7 px-0'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (!searchOpen) {
                onOpenSearch?.();
              } else {
                searchInputRef?.current?.focus();
              }
            }}
            aria-label={t.calendarSearchPlaceholder}
            title={t.calendarSearchPlaceholder}
            className={`flex h-7 shrink-0 items-center justify-center transition-[width,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none cursor-pointer ${
              searchOpen ? 'w-4 opacity-60' : 'w-7 opacity-100'
            }`}
          >
            <Search className="h-3.5 w-3.5 stroke-[2]" />
          </button>

          <div
            className={`flex flex-1 min-w-0 items-center gap-1 transition-[opacity,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              searchOpen
                ? 'pl-1.5 opacity-100 translate-x-0 pointer-events-auto'
                : 'pl-0 opacity-0 translate-x-2 pointer-events-none'
            }`}
          >
            <input
              ref={searchInputRef}
              type="text"
              tabIndex={searchOpen ? 0 : -1}
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery?.(e.target.value)}
              placeholder={t.calendarSearchPlaceholder}
              className="w-full min-w-0 bg-transparent text-[12px] outline-none placeholder:opacity-50"
            />
            <button
              type="button"
              tabIndex={searchOpen ? 0 : -1}
              onClick={() => {
                searchInputRef?.current?.blur();
                onClearAndCloseSearch?.();
              }}
              className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div
          aria-hidden={!(searchOpen && searchQuery.trim())}
          className={`absolute right-0 top-9 z-40 w-[244px] max-h-[280px] overflow-y-auto rounded-[14px] p-1.5 border backdrop-blur-2xl transition-[opacity,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none origin-top-right ${
            searchOpen && searchQuery.trim()
              ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
              : 'opacity-0 -translate-y-1.5 scale-[0.97] pointer-events-none'
          } ${
            systemDark
              ? 'bg-[#28282c]/96 border-white/[0.14] shadow-[0_18px_40px_rgba(0,0,0,0.5)]'
              : 'bg-white/98 border-black/[0.08] shadow-[0_16px_36px_rgba(15,23,42,0.16)]'
          }`}
        >
          {searchResults.length === 0 ? (
            <div
              className={`px-3 py-4 text-center text-[12px] ${
                systemDark ? 'text-white/45' : 'text-[#8e8e93]'
              }`}
            >
              {t.calendarSearchEmpty}
            </div>
          ) : (
            searchResults.map((res) => (
              <button
                key={res.key}
                type="button"
                onClick={() => {
                  const parsed = parseCalendarDateKey(res.dateKey);
                  if (parsed) {
                    onSelectDateAndSync?.(parsed);
                  }
                  if (res.event) {
                    onSelectEventId?.(res.event.id);
                  }
                  onCloseSearch?.();
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-[9px] px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.05]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: res.colorHex }}
                  />
                  <span className="truncate text-[12px] font-medium">
                    {res.title}
                  </span>
                </div>
                <span
                  className={`shrink-0 text-[10.5px] tabular-nums ${
                    systemDark ? 'text-white/48' : 'text-[#8e8e93]'
                  }`}
                >
                  {res.dateKey.slice(5)}
                </span>
              </button>
            ))
          )}
        </div>
      </div>

      <div className="flex items-start justify-between gap-2 shrink-0 pb-4">
        <div className="min-w-0 flex-1">
          <div className="grid grid-cols-7 mb-1">
            {(lang === 'zh-CN' ? weekHeadersFull : weekHeadersCompact).map((label, idx) => (
              <div
                key={`${label}-${idx}`}
                className={`whitespace-nowrap text-center text-[9.5px] font-semibold ${
                  systemDark ? 'text-white/45' : 'text-[#6e6e73]'
                }`}
              >
                {label}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-[2px]">
            {miniCells.map((cell) => {
              const isSelected = cell.dateKey === selectedKey;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => onSelectDate(cell.date)}
                  className={`mx-auto flex h-[20px] w-[20px] items-center justify-center rounded-full text-[10.5px] tabular-nums transition cursor-pointer ${
                    cell.isToday
                      ? 'text-white font-bold'
                      : isSelected
                      ? systemDark
                        ? 'bg-white text-[#1d1d1f] font-semibold'
                        : 'bg-[#1d1d1f] text-white font-semibold'
                      : !cell.isCurrentMonth
                      ? systemDark
                        ? 'text-white/25 hover:bg-white/[0.08]'
                        : 'text-[#b5b5ba] hover:bg-black/[0.05]'
                      : systemDark
                      ? 'text-white/88 hover:bg-white/[0.08]'
                      : 'text-[#1d1d1f] hover:bg-black/[0.06]'
                  }`}
                  style={cell.isToday ? { backgroundColor: accentRed } : undefined}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>

        {onShiftMain && onJumpToday && (
          <div
            className={`inline-flex h-[24px] items-center rounded-full p-[2px] shrink-0 mt-0.5 ${flatControlPillClass}`}
          >
            <button
              type="button"
              onClick={() => onShiftMain(-1)}
              aria-label={prevAriaLabel}
              className={`flex h-[20px] w-[20px] items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                systemDark ? 'hover:bg-white/[0.12]' : 'hover:bg-black/[0.06]'
              }`}
            >
              <ChevronLeft className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={onJumpToday}
              className={`h-[20px] rounded-full px-2 text-[11px] font-medium transition active:scale-[0.97] cursor-pointer ${
                systemDark ? 'hover:bg-white/[0.12]' : 'hover:bg-black/[0.06]'
              }`}
            >
              {t.calendarToday}
            </button>
            <button
              type="button"
              onClick={() => onShiftMain(1)}
              aria-label={nextAriaLabel}
              className={`flex h-[20px] w-[20px] items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                systemDark ? 'hover:bg-white/[0.12]' : 'hover:bg-black/[0.06]'
              }`}
            >
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {hasActiveDraft ? (
        <div className="flex flex-1 min-h-0 flex-col">
          {showSegmentedTabs && (
            <div
              className={`relative mb-2.5 grid grid-cols-2 rounded-full p-[2px] shrink-0 ${
                systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.055]'
              }`}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 'calc((100% - 4px) / 2)',
                  transform: reminderDraft ? 'translateX(100%)' : 'translateX(0%)',
                  backgroundColor: accentRed,
                }}
                className="pointer-events-none absolute left-[2px] top-[2px] bottom-[2px] rounded-full transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              />
              <button
                type="button"
                onClick={reminderDraft ? onSwitchDraftToEvent : undefined}
                className={`relative z-10 rounded-full py-[3px] text-[11.5px] font-semibold transition-colors ${
                  !reminderDraft
                    ? 'text-white cursor-default'
                    : systemDark
                    ? 'text-white/60 hover:text-white cursor-pointer'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] cursor-pointer'
                }`}
              >
                {t.calendarTabEvent}
              </button>
              <button
                type="button"
                onClick={!reminderDraft ? onSwitchDraftToReminder : undefined}
                className={`relative z-10 rounded-full py-[3px] text-[11.5px] font-semibold transition-colors ${
                  reminderDraft
                    ? 'text-white cursor-default'
                    : systemDark
                    ? 'text-white/60 hover:text-white cursor-pointer'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] cursor-pointer'
                }`}
              >
                {t.calendarTabReminder}
              </button>
            </div>
          )}

          {reminderDraft ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSubmitReminderDraft();
              }}
              className="space-y-2.5"
            >
              <div className={`rounded-[11px] border px-2.5 py-2 ${cardClass}`}>
                <input
                  ref={reminderTitleRef}
                  type="text"
                  value={reminderDraft.title}
                  onChange={(e) =>
                    onChangeReminderDraft((prev) =>
                      prev ? { ...prev, title: e.target.value } : null
                    )
                  }
                  placeholder={t.calendarReminderTitlePlaceholder}
                  className={`w-full bg-transparent text-[14.5px] font-semibold outline-none placeholder:font-normal ${
                    systemDark ? 'placeholder:text-white/35' : 'placeholder:text-[#8e8e93]'
                  }`}
                />
                <textarea
                  rows={2}
                  value={reminderDraft.notes}
                  onChange={(e) =>
                    onChangeReminderDraft((prev) =>
                      prev ? { ...prev, notes: e.target.value } : null
                    )
                  }
                  placeholder={t.todoNotesPlaceholder}
                  className={`mt-1 w-full resize-none border-t pt-1 bg-transparent text-[12px] outline-none ${dividerClass} ${
                    systemDark ? 'placeholder:text-white/35' : 'placeholder:text-[#8e8e93]'
                  }`}
                />
              </div>

              <div className={`space-y-2 rounded-[11px] border px-2.5 py-2 text-[12px] ${cardClass}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium">{t.calendarReminderDateLabel}</div>
                    {reminderDraft.hasDate !== false && (
                      <div className="text-[10.5px]" style={{ color: accentRed }}>
                        {getRelativeDateSubtitle(reminderDraft.dueDate, t)}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {reminderDraft.hasDate !== false && (
                      <MacDatePicker
                        value={reminderDraft.dueDate}
                        dark={systemDark}
                        size="xs"
                        weekStartsOn={weekStartsOn}
                        ariaLabel={t.calendarReminderDateLabel}
                        onChange={(dueDate) => {
                          if (!dueDate) return;
                          onChangeReminderDraft((prev) =>
                            prev ? { ...prev, dueDate } : null
                          );
                        }}
                      />
                    )}
                    <input
                      type="checkbox"
                      checked={reminderDraft.hasDate !== false}
                      onChange={(e) =>
                        onChangeReminderDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                hasDate: e.target.checked,
                                hasTime: e.target.checked ? prev.hasTime : false,
                              }
                            : null
                        )
                      }
                      className="h-3.5 w-3.5 accent-[#ff3b30] cursor-pointer"
                    />
                  </div>
                </div>

                <div className={`flex items-center justify-between gap-2 border-t pt-2 ${dividerClass}`}>
                  <span className={mutedText}>{t.calendarReminderTimeLabel}</span>
                  <div className="flex items-center gap-2">
                    {reminderDraft.hasDate !== false && reminderDraft.hasTime && (
                      <MacTimePicker
                        value={reminderDraft.dueTime}
                        dark={systemDark}
                        size="xs"
                        ariaLabel={t.calendarReminderTimeLabel}
                        onChange={(dueTime) =>
                          onChangeReminderDraft((prev) =>
                            prev ? { ...prev, dueTime } : null
                          )
                        }
                      />
                    )}
                    <input
                      type="checkbox"
                      checked={reminderDraft.hasDate !== false && reminderDraft.hasTime}
                      disabled={reminderDraft.hasDate === false}
                      onChange={(e) =>
                        onChangeReminderDraft((prev) =>
                          prev ? { ...prev, hasTime: e.target.checked } : null
                        )
                      }
                      className="h-3.5 w-3.5 accent-[#ff3b30] cursor-pointer disabled:opacity-40"
                    />
                  </div>
                </div>

                <div className={`flex items-center justify-between gap-2 border-t pt-2 ${dividerClass}`}>
                  <span className={mutedText}>{t.calendarRepeatLabel}</span>
                  <MacSelect<CalendarRepeat>
                    value={reminderDraft.repeat ?? 'none'}
                    onChange={(repeat) =>
                      onChangeReminderDraft((prev) =>
                        prev ? { ...prev, repeat } : null
                      )
                    }
                    options={[
                      { value: 'none', label: t.todoRepeatNone },
                      { value: 'daily', label: t.todoRepeatDaily },
                      { value: 'weekdays', label: t.todoRepeatWeekdays },
                      { value: 'weekly', label: t.todoRepeatWeekly },
                      { value: 'monthly', label: t.todoRepeatMonthly },
                      { value: 'yearly', label: t.todoRepeatYearly },
                    ]}
                    ariaLabel={t.calendarRepeatLabel}
                    dark={systemDark}
                    size="xs"
                  />
                </div>
              </div>

              <div className={`space-y-2 rounded-[11px] border px-2.5 py-2 text-[12px] ${cardClass}`}>
                {todoLists.length > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className={mutedText}>{t.calendarReminderListLabel}</span>
                    <MacSelect
                      value={reminderDraft.listId || todoLists[0].id}
                      onChange={(listId) =>
                        onChangeReminderDraft((prev) =>
                          prev ? { ...prev, listId } : null
                        )
                      }
                      options={todoLists.map((list) => ({
                        value: list.id,
                        label: list.name,
                        icon: (
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: list.color }}
                          />
                        ),
                      }))}
                      ariaLabel={t.calendarReminderListLabel}
                      dark={systemDark}
                      size="xs"
                      className="max-w-[132px] font-medium"
                    />
                  </div>
                )}

                <div
                  className={`flex items-center justify-between gap-2 ${
                    todoLists.length > 0 ? `border-t pt-2 ${dividerClass}` : ''
                  }`}
                >
                  <span className={mutedText}>{t.todoPriority}</span>
                  <MacSelect<TodoPriority>
                    value={reminderDraft.priority ?? 'none'}
                    onChange={(priority) =>
                      onChangeReminderDraft((prev) =>
                        prev ? { ...prev, priority } : null
                      )
                    }
                    options={[
                      { value: 'none', label: t.todoPriorityNone },
                      { value: 'low', label: t.todoPriorityLow },
                      { value: 'medium', label: t.todoPriorityMedium },
                      { value: 'high', label: t.todoPriorityHigh },
                    ]}
                    ariaLabel={t.todoPriority}
                    dark={systemDark}
                    size="xs"
                  />
                </div>
              </div>
            </form>
          ) : eventDraft ? (
            <CalendarEventForm
              draftTitleRef={draftTitleRef}
              eventDraft={eventDraft}
              systemDark={systemDark}
              weekStartsOn={weekStartsOn}
              calendars={calendars}
              lang={lang}
              hideFooterButtons
              t={t}
              onChangeDraft={onChangeEventDraft}
              onSubmit={onSubmitEventDraft}
              onDiscard={onDiscardDraft}
              onDeleteEvent={onDeleteEvent}
            />
          ) : null}
        </div>
      ) : isReadonlyHoliday && selectedHoliday ? (
        <div className="flex flex-1 min-h-0 flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className={`rounded-[11px] border px-2.5 py-2 ${cardClass}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[14.5px] font-semibold">
                  {selectedHoliday.title}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    systemDark
                      ? 'bg-white/[0.08] text-white/85'
                      : 'bg-black/[0.05] text-[#1d1d1f]'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor:
                        selectedHoliday.holidayKind === 'work'
                          ? systemDark
                            ? '#8e8e93'
                            : '#636366'
                          : systemDark
                          ? '#bf5af2'
                          : '#af52de',
                    }}
                  />
                  <span className="max-w-[96px] truncate">
                    {t.calendarLayerHolidays}
                  </span>
                </span>
              </div>
            </div>

            <div className={`rounded-[11px] border px-2.5 py-2 text-[12px] ${cardClass}`}>
              <div className="font-medium tabular-nums">
                {formatFullDateWithWeekday(selectedHoliday.startDate, lang)}
              </div>
              <div className={`mt-1 flex items-center justify-between ${mutedText}`}>
                <span className="text-[11px]">
                  {selectedHoliday.holidayKind === 'work'
                    ? t.calendarHolidayWorkdayLegend
                    : t.todoRepeatYearly}
                </span>
                <Repeat className="h-3.5 w-3.5 opacity-60" />
              </div>
            </div>
          </div>

          {onHideHolidaysLayer && (
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={onHideHolidaysLayer}
                className={`rounded-full px-3 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                  systemDark
                    ? 'bg-white/[0.1] text-white/90 hover:bg-white/[0.16]'
                    : 'bg-white text-[#1d1d1f] ring-1 ring-inset ring-black/[0.1] shadow-[0_1px_2px_rgba(0,0,0,0.05)] hover:bg-black/[0.03]'
                }`}
              >
                {t.calendarHideHolidays}
              </button>
            </div>
          )}
        </div>
      ) : isReadonlySubscription && selectedEvent && selectedEventCalendar ? (
        <div className="flex flex-1 min-h-0 flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className={`rounded-[11px] border px-2.5 py-2 ${cardClass}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[14.5px] font-semibold">
                  {selectedEvent.title}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    systemDark
                      ? 'bg-white/[0.08] text-white/85'
                      : 'bg-black/[0.05] text-[#1d1d1f]'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor: resolveCalendarColorHex(
                        selectedEventCalendar,
                        systemDark
                      ),
                    }}
                  />
                  <span className="max-w-[96px] truncate">
                    {selectedEventCalendar.name}
                  </span>
                </span>
              </div>
            </div>

            <div className={`rounded-[11px] border px-2.5 py-2 text-[12px] ${cardClass}`}>
              <div className="font-medium tabular-nums">
                {formatFullDateWithWeekday(selectedEvent.startDate, lang)}
              </div>
              {getRepeatLabel(selectedEvent.repeat, t) && (
                <div className={`mt-1 flex items-center justify-between ${mutedText}`}>
                  <span className="text-[11px]">
                    {getRepeatLabel(selectedEvent.repeat, t)}
                  </span>
                  <Repeat className="h-3.5 w-3.5 opacity-60" />
                </div>
              )}
            </div>
          </div>

          {onUnsubscribeCalendar && (
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => onUnsubscribeCalendar(selectedEventCalendar.id)}
                className={`rounded-full px-3 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                  systemDark
                    ? 'bg-white/[0.1] text-white/90 hover:bg-white/[0.16]'
                    : 'bg-white text-[#1d1d1f] ring-1 ring-inset ring-black/[0.1] shadow-[0_1px_2px_rgba(0,0,0,0.05)] hover:bg-black/[0.03]'
                }`}
              >
                {t.calendarSubscriptionUnsubscribe}
              </button>
            </div>
          )}
        </div>
      ) : localDraft ? (
        <div className="flex flex-1 min-h-0 flex-col">
          <CalendarEventForm
            eventDraft={localDraft}
            systemDark={systemDark}
            weekStartsOn={weekStartsOn}
            calendars={calendars}
            lang={lang}
            hideFooterButtons
            t={t}
            onChangeDraft={handleLocalDraftChange}
            onSubmit={() => applySelectedEventPatch(localDraft)}
            onDeleteEvent={onDeleteEvent}
          />
          {selectedEvent && onAskAiForEvent && (
            <button
              type="button"
              onClick={() => onAskAiForEvent(selectedEvent)}
              className={`mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-medium transition cursor-pointer ${
                systemDark
                  ? 'bg-[#0a84ff]/18 text-[#66b2ff] hover:bg-[#0a84ff]/28'
                  : 'bg-[#007aff]/10 text-[#007aff] hover:bg-[#007aff]/18'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{t.calendarAiAskEvent}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-1 min-h-[160px] items-center justify-center">
          <span
            className={`text-[14px] ${
              systemDark ? 'text-white/32' : 'text-[#9a9aa0]'
            }`}
          >
            {t.calendarNoEventSelected}
          </span>
        </div>
      )}
    </aside>
  );
};
