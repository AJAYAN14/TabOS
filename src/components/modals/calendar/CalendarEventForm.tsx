import React, { useRef, useState } from 'react';
import { Paperclip, Trash2, X } from 'lucide-react';
import type { CalendarAttachment, CalendarGroup, CalendarRepeat } from '../../../types';
import {
  parseCalendarDateKey,
  resolveCalendarColorHex,
} from '../../../engine/calendar';
import type { LocaleMessages } from '../../../i18n';
import { MacDatePicker, MacSelect, MacTimePicker } from '../../ui/MacPickers';
import type { EventDraftState } from './calendarModalUtils';

interface CalendarEventFormProps {
  draftTitleRef?: React.RefObject<HTMLInputElement | null>;
  eventDraft: EventDraftState;
  systemDark: boolean;
  weekStartsOn: 0 | 1;
  calendars: CalendarGroup[];
  lang: 'zh-CN' | 'en';
  forceExpanded?: boolean;
  hideFooterButtons?: boolean;
  t: LocaleMessages;
  onChangeDraft: React.Dispatch<React.SetStateAction<EventDraftState | null>>;
  onSubmit: () => void;
  onDiscard?: () => void;
  onDeleteEvent?: (eventId: string) => void;
}

function formatSummaryDateParts(
  draft: EventDraftState,
  lang: 'zh-CN' | 'en'
): { dateText: string; timeText: string } {
  const startObj = parseCalendarDateKey(draft.startDate);
  const zhWeekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const startLabel = startObj
    ? lang === 'zh-CN'
      ? `${startObj.getFullYear()}年${startObj.getMonth() + 1}月${startObj.getDate()}日 ${zhWeekdays[startObj.getDay()]}`
      : startObj.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          weekday: 'short',
        })
    : draft.startDate;
  if (draft.allDay) {
    if (draft.endDate && draft.endDate !== draft.startDate) {
      return { dateText: `${startLabel} – ${draft.endDate}`, timeText: '' };
    }
    return { dateText: startLabel, timeText: '' };
  }
  return { dateText: startLabel, timeText: `${draft.startTime} – ${draft.endTime}` };
}

const MAX_INLINE_ATTACHMENT_BYTES = 512 * 1024;

function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const CalendarEventForm: React.FC<CalendarEventFormProps> = ({
  draftTitleRef,
  eventDraft,
  systemDark,
  weekStartsOn,
  calendars,
  lang,
  forceExpanded = false,
  hideFooterButtons = false,
  t,
  onChangeDraft,
  onSubmit,
  onDiscard,
  onDeleteEvent,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [attachmentNotice, setAttachmentNotice] = useState('');
  const writableCalendars = calendars.filter((c) => !c.isSubscription);
  const selectableCalendars = writableCalendars.length > 0 ? writableCalendars : calendars;
  const expanded = forceExpanded || Boolean(eventDraft.timeExpanded);
  const attachments = eventDraft.attachments ?? [];
  const notesExpanded =
    expanded ||
    Boolean(eventDraft.notesExpanded) ||
    Boolean(eventDraft.url) ||
    attachments.length > 0;

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    let hasOversized = false;
    files.forEach((file) => {
      const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      if (file.size <= MAX_INLINE_ATTACHMENT_BYTES) {
        const reader = new FileReader();
        reader.onload = () => {
          const att: CalendarAttachment = {
            id,
            name: file.name,
            size: file.size,
            type: file.type || 'application/octet-stream',
            dataUrl: typeof reader.result === 'string' ? reader.result : undefined,
          };
          onChangeDraft((prev) =>
            prev
              ? {
                  ...prev,
                  notesExpanded: true,
                  attachments: [...(prev.attachments ?? []), att],
                }
              : null
          );
        };
        reader.readAsDataURL(file);
      } else {
        hasOversized = true;
        const att: CalendarAttachment = {
          id,
          name: file.name,
          size: file.size,
          type: file.type || 'application/octet-stream',
        };
        onChangeDraft((prev) =>
          prev
            ? {
                ...prev,
                notesExpanded: true,
                attachments: [...(prev.attachments ?? []), att],
              }
            : null
        );
      }
    });

    if (hasOversized) {
      setAttachmentNotice(t.calendarAttachmentTooLarge);
      window.setTimeout(() => setAttachmentNotice(''), 3200);
    }
  };

  const cardClass = systemDark
    ? 'bg-white/[0.06] border-white/[0.08]'
    : 'bg-black/[0.035] border-black/[0.06]';
  const dividerClass = systemDark ? 'border-white/[0.08]' : 'border-black/[0.06]';
  const mutedText = systemDark ? 'text-white/55' : 'text-[#6e6e73]';

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="space-y-2.5"
    >
      <div className={`rounded-[11px] border px-2.5 py-2 ${cardClass}`}>
        <div className="flex items-center gap-2">
          <input
            ref={draftTitleRef}
            type="text"
            value={eventDraft.title}
            onChange={(e) =>
              onChangeDraft((prev) => (prev ? { ...prev, title: e.target.value } : null))
            }
            placeholder={t.calendarEventTitlePlaceholder}
            className={`flex-1 min-w-0 bg-transparent text-[14.5px] font-semibold outline-none placeholder:font-normal ${
              systemDark ? 'placeholder:text-white/35' : 'placeholder:text-[#8e8e93]'
            }`}
          />
          <MacSelect
            value={eventDraft.calendarId}
            onChange={(calendarId) =>
              onChangeDraft((prev) => (prev ? { ...prev, calendarId } : null))
            }
            options={selectableCalendars.map((c) => ({
              value: c.id,
              label: c.name,
              icon: (
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: resolveCalendarColorHex(c, systemDark) }}
                />
              ),
            }))}
            ariaLabel={t.calendarBelongsTo}
            dark={systemDark}
            size="xs"
            className="max-w-[110px] font-medium"
          />
        </div>
        <div className={`mt-1.5 border-t pt-1.5 ${dividerClass}`}>
          <input
            type="text"
            value={eventDraft.location ?? ''}
            onChange={(e) =>
              onChangeDraft((prev) => (prev ? { ...prev, location: e.target.value } : null))
            }
            placeholder={t.calendarLocationPlaceholder}
            className={`w-full bg-transparent text-[12px] outline-none ${
              systemDark ? 'placeholder:text-white/35' : 'placeholder:text-[#8e8e93]'
            }`}
          />
        </div>
      </div>

      {!expanded ? (
        (() => {
          const { dateText, timeText } = formatSummaryDateParts(eventDraft, lang);
          return (
            <button
              type="button"
              onClick={() =>
                onChangeDraft((prev) => (prev ? { ...prev, timeExpanded: true } : null))
              }
              className={`w-full rounded-[11px] border px-2.5 py-2 text-left transition cursor-pointer ${cardClass} ${
                systemDark ? 'hover:bg-white/[0.09]' : 'hover:bg-black/[0.055]'
              }`}
            >
              <div className="flex items-baseline justify-between gap-2 text-[12px] font-medium tabular-nums">
                <span className="truncate">{dateText}</span>
                {timeText && <span className="shrink-0">{timeText}</span>}
              </div>
              <div className={`mt-0.5 text-[11px] ${mutedText}`}>
                {t.calendarTimeSummaryExpand}
              </div>
            </button>
          );
        })()
      ) : (
        <div className={`space-y-2 rounded-[11px] border px-2.5 py-2 text-[12px] ${cardClass}`}>
          <label className="flex items-center justify-between cursor-pointer">
            <span className={mutedText}>{t.calendarAllDay}</span>
            <input
              type="checkbox"
              checked={eventDraft.allDay}
              onChange={(e) =>
                onChangeDraft((prev) => (prev ? { ...prev, allDay: e.target.checked } : null))
              }
              className="h-3.5 w-3.5 accent-[#ff3b30] cursor-pointer"
            />
          </label>

          <div className={`flex items-center justify-between gap-2 border-t pt-2 ${dividerClass}`}>
            <span className={mutedText}>{t.calendarStarts}</span>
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
            <span className={mutedText}>{t.calendarEnds}</span>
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

          <div className={`flex items-center justify-between gap-2 border-t pt-2 ${dividerClass}`}>
            <span className={mutedText}>{t.calendarRepeatLabel}</span>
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

          {!eventDraft.allDay && (
            <div className="flex items-center justify-between gap-2">
              <span className={mutedText}>{t.calendarTravelTimeLabel}</span>
              <MacSelect<string>
                value={String(eventDraft.travelTimeMinutes ?? 0)}
                onChange={(val) =>
                  onChangeDraft((prev) =>
                    prev ? { ...prev, travelTimeMinutes: Number(val) || undefined } : null
                  )
                }
                options={[
                  { value: '0', label: t.calendarAlertNone },
                  { value: '5', label: lang === 'zh-CN' ? '5 分钟' : '5 min' },
                  { value: '15', label: lang === 'zh-CN' ? '15 分钟' : '15 min' },
                  { value: '30', label: lang === 'zh-CN' ? '30 分钟' : '30 min' },
                  { value: '60', label: lang === 'zh-CN' ? '1 小时' : '1 hour' },
                  { value: '90', label: lang === 'zh-CN' ? '1.5 小时' : '1.5 hours' },
                  { value: '120', label: lang === 'zh-CN' ? '2 小时' : '2 hours' },
                ]}
                ariaLabel={t.calendarTravelTimeLabel}
                dark={systemDark}
                size="xs"
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className={mutedText}>{t.calendarAlertLabel}</span>
            <MacSelect<string>
              value={
                eventDraft.alertMinutes === undefined || eventDraft.alertMinutes === null
                  ? 'none'
                  : String(eventDraft.alertMinutes)
              }
              onChange={(val) =>
                onChangeDraft((prev) =>
                  prev
                    ? {
                        ...prev,
                        alertMinutes: val === 'none' ? null : Number(val),
                      }
                    : null
                )
              }
              options={[
                { value: 'none', label: t.calendarAlertNone },
                { value: '0', label: t.calendarAlertAtTime },
                { value: '5', label: t.calendarAlert5Min },
                { value: '10', label: t.calendarAlert10Min },
                { value: '15', label: t.calendarAlert15Min },
                { value: '30', label: t.calendarAlert30Min },
                { value: '60', label: t.calendarAlert1Hour },
                { value: '120', label: t.calendarAlert2Hour },
                { value: '1440', label: t.calendarAlert1Day },
              ]}
              ariaLabel={t.calendarAlertLabel}
              dark={systemDark}
              size="xs"
            />
          </div>
        </div>
      )}

      <div className={`rounded-[11px] border px-2.5 py-2 ${cardClass}`}>
        <textarea
          rows={notesExpanded ? 2 : 1}
          value={eventDraft.notes}
          onFocus={() => {
            if (!eventDraft.notesExpanded) {
              onChangeDraft((prev) => (prev ? { ...prev, notesExpanded: true } : null));
            }
          }}
          onChange={(e) =>
            onChangeDraft((prev) => (prev ? { ...prev, notes: e.target.value } : null))
          }
          placeholder={
            notesExpanded ? t.calendarEventNotesPlaceholder : t.calendarNotesUrlPlaceholder
          }
          className={`w-full resize-none bg-transparent text-[12px] outline-none ${
            systemDark ? 'placeholder:text-white/35' : 'placeholder:text-[#8e8e93]'
          }`}
        />

        {notesExpanded && (
          <>
            <div className={`mt-1.5 border-t pt-1.5 ${dividerClass}`}>
              <input
                type="url"
                value={eventDraft.url ?? ''}
                onChange={(e) =>
                  onChangeDraft((prev) => (prev ? { ...prev, url: e.target.value } : null))
                }
                placeholder={t.calendarUrlPlaceholder}
                className={`w-full bg-transparent text-[12px] outline-none ${
                  systemDark ? 'placeholder:text-white/35' : 'placeholder:text-[#8e8e93]'
                }`}
              />
            </div>

            <div className={`mt-1.5 border-t pt-1.5 ${dividerClass}`}>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={handleFilesSelected}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`flex w-full items-center gap-1.5 rounded-[6px] py-0.5 text-left text-[12px] transition cursor-pointer ${
                  systemDark
                    ? 'text-white/75 hover:text-white'
                    : 'text-[#3c3c43] hover:text-[#1d1d1f]'
                }`}
              >
                <Paperclip className="h-3.5 w-3.5 shrink-0 opacity-70" />
                <span>{t.calendarAddAttachment}</span>
              </button>

              {attachmentNotice && (
                <div className="mt-1 text-[10.5px] text-[#ff9500]">{attachmentNotice}</div>
              )}

              {attachments.length > 0 && (
                <div className="mt-1.5 space-y-1">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className={`flex items-center justify-between gap-1.5 rounded-[7px] px-2 py-1 text-[11px] ${
                        systemDark ? 'bg-white/[0.06]' : 'bg-black/[0.04]'
                      }`}
                    >
                      {att.dataUrl ? (
                        <a
                          href={att.dataUrl}
                          download={att.name}
                          className="min-w-0 flex-1 truncate font-medium hover:underline"
                        >
                          {att.name}
                        </a>
                      ) : (
                        <span className="min-w-0 flex-1 truncate font-medium">{att.name}</span>
                      )}
                      <span className={`shrink-0 text-[10px] tabular-nums ${mutedText}`}>
                        {formatAttachmentSize(att.size)}
                      </span>
                      <button
                        type="button"
                        aria-label={t.calendarRemoveAttachment}
                        onClick={() =>
                          onChangeDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  attachments: (prev.attachments ?? []).filter(
                                    (item) => item.id !== att.id
                                  ),
                                }
                              : null
                          )
                        }
                        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full opacity-60 hover:opacity-100 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {!hideFooterButtons && (
        <div className="flex items-center justify-between pt-0.5">
          {eventDraft.mode === 'edit' && eventDraft.eventId && onDeleteEvent ? (
            <button
              type="button"
              onClick={() => {
                if (eventDraft.eventId) onDeleteEvent(eventDraft.eventId);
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
          ) : onDiscard ? (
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
          ) : (
            <span />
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
      )}
    </form>
  );
};
