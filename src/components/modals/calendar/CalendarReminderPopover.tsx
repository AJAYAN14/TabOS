import React from 'react';
import { createPortal } from 'react-dom';
import type { CalendarRepeat, TodoList, TodoPriority } from '../../../types';
import { getDaysOffsetFromToday, parseCalendarDateKey } from '../../../engine/calendar';
import type { LocaleMessages } from '../../../i18n';
import { MacDatePicker, MacSelect, MacTimePicker } from '../../ui/MacPickers';
import { MAC_RED, MAC_RED_DARK, MAC_SYSTEM_FONT } from '../../widgets/widgetTheme';
import { GlassSurface } from '../../ui/GlassSurface';
import type { ReminderDraftState } from './calendarModalUtils';

interface CalendarReminderPopoverProps {
  reminderPopoverRef: React.RefObject<HTMLDivElement | null>;
  reminderTitleRef: React.RefObject<HTMLInputElement | null>;
  reminderDraft: ReminderDraftState;
  reminderPopoverPos: { left: number; top: number };
  systemDark: boolean;
  weekStartsOn: 0 | 1;
  todoLists: TodoList[];
  t: LocaleMessages;
  onChangeDraft: React.Dispatch<React.SetStateAction<ReminderDraftState | null>>;
  onSwitchToEvent?: () => void;
  onSubmit: () => void;
  onDiscard: () => void;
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

export const CalendarReminderPopover: React.FC<CalendarReminderPopoverProps> = ({
  reminderPopoverRef,
  reminderTitleRef,
  reminderDraft,
  reminderPopoverPos,
  systemDark,
  weekStartsOn,
  todoLists,
  t,
  onChangeDraft,
  onSwitchToEvent,
  onSubmit,
  onDiscard,
}) => {
  const accentRed = systemDark ? MAC_RED_DARK : MAC_RED;
  const hasDate = reminderDraft.hasDate !== false;
  const cardClass = systemDark
    ? 'bg-white/[0.06] border-white/[0.08]'
    : 'bg-black/[0.035] border-black/[0.06]';
  const dividerClass = systemDark ? 'border-white/[0.08]' : 'border-black/[0.06]';
  const mutedText = systemDark ? 'text-white/55' : 'text-[#6c6c70]';

  return createPortal(
    <div
      ref={reminderPopoverRef}
      role="dialog"
      aria-label={t.calendarNewReminder}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        left: `${reminderPopoverPos.left}px`,
        top: `${reminderPopoverPos.top}px`,
        width: '304px',
        fontFamily: MAC_SYSTEM_FONT,
      }}
      className="fixed z-[10120] select-none"
    >
      <GlassSurface
        theme={systemDark ? 'dark' : 'light'}
        radius={16}
        squircle
        blurPx={24}
        saturate={185}
        surfaceBackground={
          systemDark ? 'rgba(38, 38, 42, 0.94)' : 'rgba(255, 255, 255, 0.96)'
        }
        borderColor={
          systemDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.10)'
        }
        shadow={
          systemDark
            ? '0 22px 50px rgba(0, 0, 0, 0.58)'
            : '0 18px 44px rgba(15, 23, 42, 0.22)'
        }
        contentClassName={`p-3 ${systemDark ? 'text-white' : 'text-[#1c1c1e]'}`}
      >
      {onSwitchToEvent && (
        <div
          className={`relative mb-2.5 grid grid-cols-2 rounded-full p-[2px] ${
            systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.055]'
          }`}
        >
          <span
            aria-hidden="true"
            style={{
              width: 'calc((100% - 4px) / 2)',
              transform: 'translateX(100%)',
              backgroundColor: accentRed,
            }}
            className="pointer-events-none absolute left-[2px] top-[2px] bottom-[2px] rounded-full transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          />
          <button
            type="button"
            onClick={onSwitchToEvent}
            className={`relative z-10 rounded-full py-[3px] text-[11.5px] font-semibold transition-colors cursor-pointer ${
              systemDark
                ? 'text-white/60 hover:text-white'
                : 'text-[#6c6c70] hover:text-[#1c1c1e]'
            }`}
          >
            {t.calendarTabEvent}
          </button>
          <button
            type="button"
            className="relative z-10 rounded-full py-[3px] text-[11.5px] font-semibold text-white cursor-default"
          >
            {t.calendarTabReminder}
          </button>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="space-y-2.5"
      >
        <div className={`rounded-[11px] border px-2.5 py-2 ${cardClass}`}>
          <input
            ref={reminderTitleRef}
            type="text"
            value={reminderDraft.title}
            onChange={(e) =>
              onChangeDraft((prev) => (prev ? { ...prev, title: e.target.value } : null))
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
              onChangeDraft((prev) => (prev ? { ...prev, notes: e.target.value } : null))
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
              {hasDate && (
                <div className="text-[10.5px]" style={{ color: accentRed }}>
                  {getRelativeDateSubtitle(reminderDraft.dueDate, t)}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              {hasDate && (
                <MacDatePicker
                  value={reminderDraft.dueDate}
                  dark={systemDark}
                  size="xs"
                  weekStartsOn={weekStartsOn}
                  ariaLabel={t.calendarReminderDateLabel}
                  onChange={(dueDate) => {
                    if (!dueDate) return;
                    onChangeDraft((prev) => (prev ? { ...prev, dueDate } : null));
                  }}
                />
              )}
              <input
                type="checkbox"
                checked={hasDate}
                onChange={(e) =>
                  onChangeDraft((prev) =>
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
              {hasDate && reminderDraft.hasTime && (
                <MacTimePicker
                  value={reminderDraft.dueTime}
                  dark={systemDark}
                  size="xs"
                  ariaLabel={t.calendarReminderTimeLabel}
                  onChange={(dueTime) =>
                    onChangeDraft((prev) => (prev ? { ...prev, dueTime } : null))
                  }
                />
              )}
              <input
                type="checkbox"
                checked={hasDate && reminderDraft.hasTime}
                disabled={!hasDate}
                onChange={(e) =>
                  onChangeDraft((prev) =>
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

        <div className={`space-y-2 rounded-[11px] border px-2.5 py-2 text-[12px] ${cardClass}`}>
          {todoLists.length > 0 && (
            <div className="flex items-center justify-between gap-2">
              <span className={mutedText}>{t.calendarReminderListLabel}</span>
              <MacSelect
                value={reminderDraft.listId || todoLists[0].id}
                onChange={(listId) =>
                  onChangeDraft((prev) => (prev ? { ...prev, listId } : null))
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

          <div className={`flex items-center justify-between gap-2 ${todoLists.length > 0 ? `border-t pt-2 ${dividerClass}` : ''}`}>
            <span className={mutedText}>{t.todoPriority}</span>
            <MacSelect<TodoPriority>
              value={reminderDraft.priority ?? 'none'}
              onChange={(priority) =>
                onChangeDraft((prev) => (prev ? { ...prev, priority } : null))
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

        <div className="flex items-center justify-between pt-0.5">
          <button
            type="button"
            onClick={onDiscard}
            className={`rounded-[7px] px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer ${
              systemDark
                ? 'text-white/60 hover:bg-white/[0.08] hover:text-white'
                : 'text-[#6c6c70] hover:bg-black/[0.05] hover:text-[#1c1c1e]'
            }`}
          >
            {t.cancel}
          </button>

          <button
            type="submit"
            disabled={!reminderDraft.title.trim()}
            className={`rounded-full px-3.5 py-1 text-[12px] font-medium text-white transition cursor-pointer disabled:opacity-40 disabled:cursor-default ${
              systemDark
                ? 'bg-[#0a84ff] hover:bg-[#409cff]'
                : 'bg-[#007aff] hover:bg-[#007aff]'
            }`}
          >
            {t.done}
          </button>
        </div>
      </form>
      </GlassSurface>
    </div>,
    document.body
  );
};
