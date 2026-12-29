import React from 'react';
import type { CalendarEvent, CalendarGroup } from '../../../types';
import {
  formatMinutesToHHMM,
  parseTimeMinutes,
  type CalendarCell,
} from '../../../engine/calendar';
import type { LocaleMessages } from '../../../i18n';
import type { EventDraftState, ProjectedReminder } from './calendarModalUtils';
import { CalendarEventForm } from './CalendarEventForm';

interface CalendarInspectorPanelProps {
  miniCells: readonly CalendarCell[];
  weekHeadersFull: readonly string[];
  weekHeadersCompact: readonly string[];
  selectedKey: string;
  selectedEvent: CalendarEvent | null;
  selectedDateReminders: readonly ProjectedReminder[];
  calendars: CalendarGroup[];
  weekStartsOn: 0 | 1;
  systemDark: boolean;
  lang: 'zh-CN' | 'en';
  accentRed: string;
  t: LocaleMessages;
  onSelectDate: (date: Date) => void;
  onUpdateEvent: (id: string, patch: Partial<CalendarEvent>) => void;
  onDeleteEvent: (id: string) => void;
}

export const CalendarInspectorPanel: React.FC<CalendarInspectorPanelProps> = ({
  miniCells,
  weekHeadersFull,
  weekHeadersCompact,
  selectedKey,
  selectedEvent,
  selectedDateReminders,
  calendars,
  weekStartsOn,
  systemDark,
  lang,
  accentRed,
  t,
  onSelectDate,
  onUpdateEvent,
  onDeleteEvent,
}) => {
  const [localDraft, setLocalDraft] = React.useState<EventDraftState | null>(null);

  React.useEffect(() => {
    if (!selectedEvent) {
      setLocalDraft(null);
      return;
    }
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
      timeExpanded: true,
      notesExpanded: true,
      notes: selectedEvent.notes ?? '',
      anchorRect: null,
    });
  }, [selectedEvent]);

  const commitLocalDraft = () => {
    if (!localDraft || !localDraft.eventId) return;
    const title = localDraft.title.trim();
    if (!title) return;
    const startMin = parseTimeMinutes(localDraft.startTime) ?? 9 * 60;
    const endMin = parseTimeMinutes(localDraft.endTime) ?? startMin + 60;
    const safeEndDate =
      localDraft.endDate >= localDraft.startDate ? localDraft.endDate : localDraft.startDate;
    const safeEndTime =
      !localDraft.allDay && safeEndDate === localDraft.startDate && endMin <= startMin
        ? formatMinutesToHHMM(Math.min(23 * 60 + 59, startMin + 60))
        : localDraft.endTime;

    onUpdateEvent(localDraft.eventId, {
      title,
      calendarId: localDraft.calendarId,
      allDay: localDraft.allDay,
      startDate: localDraft.startDate,
      endDate: safeEndDate,
      startTime: localDraft.allDay ? undefined : localDraft.startTime,
      endTime: localDraft.allDay ? undefined : safeEndTime,
      repeat: localDraft.repeat,
      location: localDraft.location?.trim() || undefined,
      url: localDraft.url?.trim() || undefined,
      attachments:
        localDraft.attachments && localDraft.attachments.length > 0
          ? localDraft.attachments
          : undefined,
      travelTimeMinutes:
        !localDraft.allDay && localDraft.travelTimeMinutes
          ? localDraft.travelTimeMinutes
          : undefined,
      alertMinutes: localDraft.alertMinutes ?? null,
      notes: localDraft.notes,
      updatedAt: Date.now(),
    });
  };

  return (
    <aside
      className={`hidden md:flex w-[264px] shrink-0 flex-col border-l overflow-y-auto px-3 py-2.5 gap-3 select-none ${
        systemDark
          ? 'border-white/[0.08] bg-white/[0.02]'
          : 'border-[#e6e6ea] bg-[#fafafa]'
      }`}
    >
      <div>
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
                className={`mx-auto flex h-[22px] w-[22px] items-center justify-center rounded-full text-[11px] tabular-nums transition cursor-pointer ${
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

      <div
        className={`border-t pt-3 ${
          systemDark ? 'border-white/[0.08]' : 'border-black/[0.07]'
        }`}
      >
        {localDraft ? (
          <CalendarEventForm
            eventDraft={localDraft}
            systemDark={systemDark}
            weekStartsOn={weekStartsOn}
            calendars={calendars}
            lang={lang}
            forceExpanded
            t={t}
            onChangeDraft={setLocalDraft}
            onSubmit={commitLocalDraft}
            onDeleteEvent={onDeleteEvent}
          />
        ) : (
          <div className="space-y-2.5">
            <div
              className={`text-[12px] text-center py-4 ${
                systemDark ? 'text-white/40' : 'text-[#8e8e93]'
              }`}
            >
              {selectedDateReminders.length > 0
                ? `${selectedDateReminders[0].item.title}`
                : t.calendarNoEventsToday}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
