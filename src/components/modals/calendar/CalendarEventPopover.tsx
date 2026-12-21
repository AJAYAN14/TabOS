import React from 'react';
import { Trash2 } from 'lucide-react';
import type { CalendarGroup, CalendarRepeat } from '../../../types';
import { getCalendarColorHex } from '../../../engine/calendar';
import type { LocaleMessages } from '../../../i18n';
import { MacDatePicker, MacSelect, MacTimePicker } from '../../ui/MacPickers';
import { MAC_SYSTEM_FONT } from '../../widgets/widgetTheme';
import type { EventDraftState } from './calendarModalUtils';

interface CalendarEventPopoverProps {
  popoverRef: React.RefObject<HTMLDivElement | null>;
  draftTitleRef: React.RefObject<HTMLInputElement | null>;
  eventDraft: EventDraftState;
  popoverPos: { left: number; top: number };
  systemDark: boolean;
  weekStartsOn: 0 | 1;
  calendars: CalendarGroup[];
  t: LocaleMessages;
  onChangeDraft: React.Dispatch<React.SetStateAction<EventDraftState | null>>;
  onSubmit: () => void;
  onDiscard: () => void;
  onDeleteEvent: (eventId: string) => void;
}

export const CalendarEventPopover: React.FC<CalendarEventPopoverProps> = ({
  popoverRef,
  draftTitleRef,
  eventDraft,
  popoverPos,
  systemDark,
  weekStartsOn,
  calendars,
  t,
  onChangeDraft,
  onSubmit,
  onDiscard,
  onDeleteEvent,
}) => (
  <div
    ref={popoverRef}
    role="dialog"
    aria-label={eventDraft.mode === 'create' ? t.calendarNewEvent : t.calendarEditEvent}
    onMouseDown={(e) => e.stopPropagation()}
    style={{
      left: `${popoverPos.left}px`,
      top: `${popoverPos.top}px`,
      width: '304px',
      fontFamily: MAC_SYSTEM_FONT,
    }}
    className={`fixed z-[10120] rounded-[16px] border p-3.5 backdrop-blur-2xl select-none ${
      systemDark
        ? 'bg-[#26262a]/96 border-white/[0.14] text-white shadow-[0_22px_50px_rgba(0,0,0,0.58)]'
        : 'bg-white/98 border-black/[0.1] text-[#1d1d1f] shadow-[0_18px_44px_rgba(15,23,42,0.22)]'
    }`}
  >
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="space-y-3"
    >
      <div className="flex items-center gap-2">
        <input
          ref={draftTitleRef}
          type="text"
          value={eventDraft.title}
          onChange={(e) =>
            onChangeDraft((prev) => (prev ? { ...prev, title: e.target.value } : null))
          }
          placeholder={t.calendarEventTitlePlaceholder}
          className={`flex-1 min-w-0 bg-transparent text-[15px] font-semibold outline-none placeholder:font-normal ${
            systemDark ? 'placeholder:text-white/35' : 'placeholder:text-[#8e8e93]'
          }`}
        />
        <MacSelect
          value={eventDraft.calendarId}
          onChange={(calendarId) =>
            onChangeDraft((prev) => (prev ? { ...prev, calendarId } : null))
          }
          options={calendars.map((c) => ({
            value: c.id,
            label: c.name,
            icon: (
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: getCalendarColorHex(c.color, systemDark) }}
              />
            ),
          }))}
          ariaLabel={t.calendarBelongsTo}
          dark={systemDark}
          size="xs"
          className="max-w-[120px] font-medium"
        />
      </div>

      <div
        className={`space-y-2 border-t border-b py-2.5 text-[12px] ${
          systemDark ? 'border-white/[0.09]' : 'border-black/[0.07]'
        }`}
      >
        <label className="flex items-center justify-between cursor-pointer">
          <span className={systemDark ? 'text-white/65' : 'text-[#6e6e73]'}>
            {t.calendarAllDay}
          </span>
          <input
            type="checkbox"
            checked={eventDraft.allDay}
            onChange={(e) =>
              onChangeDraft((prev) => (prev ? { ...prev, allDay: e.target.checked } : null))
            }
            className="h-3.5 w-3.5 accent-[#007aff] cursor-pointer"
          />
        </label>

        <div className="flex items-center justify-between gap-2">
          <span className={systemDark ? 'text-white/65' : 'text-[#6e6e73]'}>
            {t.calendarStarts}
          </span>
          <div className="flex items-center gap-1.5">
            <MacDatePicker
              value={eventDraft.startDate}
              dark={systemDark}
              size="xs"
              weekStartsOn={weekStartsOn}
              ariaLabel={t.calendarStarts}
              onChange={(nextStart) => {
                if (!nextStart) return;
                onChangeDraft((prev) =>
                  prev
                    ? {
                        ...prev,
                        startDate: nextStart,
                        endDate: prev.endDate < nextStart ? nextStart : prev.endDate,
                      }
                    : null
                );
              }}
            />
            {!eventDraft.allDay && (
              <MacTimePicker
                value={eventDraft.startTime}
                dark={systemDark}
                size="xs"
                ariaLabel={t.calendarStarts}
                onChange={(startTime) =>
                  onChangeDraft((prev) => (prev ? { ...prev, startTime } : null))
                }
              />
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className={systemDark ? 'text-white/65' : 'text-[#6e6e73]'}>
            {t.calendarEnds}
          </span>
          <div className="flex items-center gap-1.5">
            <MacDatePicker
              min={eventDraft.startDate}
              value={eventDraft.endDate}
              dark={systemDark}
              size="xs"
              weekStartsOn={weekStartsOn}
              ariaLabel={t.calendarEnds}
              onChange={(nextEnd) => {
                if (!nextEnd) return;
                onChangeDraft((prev) => (prev ? { ...prev, endDate: nextEnd } : null));
              }}
            />
            {!eventDraft.allDay && (
              <MacTimePicker
                value={eventDraft.endTime}
                dark={systemDark}
                size="xs"
                ariaLabel={t.calendarEnds}
                onChange={(endTime) =>
                  onChangeDraft((prev) => (prev ? { ...prev, endTime } : null))
                }
              />
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className={systemDark ? 'text-white/65' : 'text-[#6e6e73]'}>
            {t.calendarRepeatLabel}
          </span>
          <MacSelect<CalendarRepeat>
            value={eventDraft.repeat}
            onChange={(repeat) =>
              onChangeDraft((prev) => (prev ? { ...prev, repeat } : null))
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

      <textarea
        rows={2}
        value={eventDraft.notes}
        onChange={(e) =>
          onChangeDraft((prev) => (prev ? { ...prev, notes: e.target.value } : null))
        }
        placeholder={t.calendarEventNotesPlaceholder}
        className={`w-full resize-none rounded-[8px] px-2 py-1.5 text-[12px] outline-none ${
          systemDark
            ? 'bg-white/[0.06] text-white placeholder:text-white/35'
            : 'bg-black/[0.04] text-[#1d1d1f] placeholder:text-[#8e8e93]'
        }`}
      />

      <div className="flex items-center justify-between pt-0.5">
        {eventDraft.mode === 'edit' && eventDraft.eventId ? (
          <button
            type="button"
            onClick={() => {
              if (eventDraft.eventId) {
                onDeleteEvent(eventDraft.eventId);
              }
            }}
            className={`inline-flex items-center gap-1 rounded-[7px] px-2 py-1 text-[12px] font-medium transition-colors cursor-pointer ${
              systemDark
                ? 'text-[#ff453a] hover:bg-[#ff453a]/15'
                : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{t.calendarDeleteEvent}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onDiscard}
            className={`rounded-[7px] px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer ${
              systemDark
                ? 'text-white/60 hover:bg-white/[0.08] hover:text-white'
                : 'text-[#6e6e73] hover:bg-black/[0.05] hover:text-[#1d1d1f]'
            }`}
          >
            {t.cancel}
          </button>
        )}

        <button
          type="submit"
          disabled={eventDraft.mode === 'create' && !eventDraft.title.trim()}
          className={`rounded-full px-3.5 py-1 text-[12px] font-medium text-white transition cursor-pointer disabled:opacity-40 disabled:cursor-default ${
            systemDark
              ? 'bg-[#0a84ff] hover:bg-[#1e90ff]'
              : 'bg-[#007aff] hover:bg-[#0066d6]'
          }`}
        >
          {t.done}
        </button>
      </div>
    </form>
  </div>
);
