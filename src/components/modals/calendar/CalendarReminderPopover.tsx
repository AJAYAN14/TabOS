import React from 'react';
import type { TodoList } from '../../../types';
import type { LocaleMessages } from '../../../i18n';
import { MacDatePicker, MacSelect, MacTimePicker } from '../../ui/MacPickers';
import { MAC_SYSTEM_FONT } from '../../widgets/widgetTheme';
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
  onSubmit: () => void;
  onDiscard: () => void;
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
  onSubmit,
  onDiscard,
}) => (
  <div
    ref={reminderPopoverRef}
    role="dialog"
    aria-label={t.calendarNewReminder}
    onMouseDown={(e) => e.stopPropagation()}
    style={{
      left: `${reminderPopoverPos.left}px`,
      top: `${reminderPopoverPos.top}px`,
      width: '296px',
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
          ref={reminderTitleRef}
          type="text"
          value={reminderDraft.title}
          onChange={(e) =>
            onChangeDraft((prev) => (prev ? { ...prev, title: e.target.value } : null))
          }
          placeholder={t.calendarReminderTitlePlaceholder}
          className={`flex-1 min-w-0 bg-transparent text-[15px] font-semibold outline-none placeholder:font-normal ${
            systemDark ? 'placeholder:text-white/35' : 'placeholder:text-[#8e8e93]'
          }`}
        />
        {todoLists.length > 0 && (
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
            className="max-w-[116px] font-medium"
          />
        )}
      </div>

      <div
        className={`space-y-2 border-t border-b py-2.5 text-[12px] ${
          systemDark ? 'border-white/[0.09]' : 'border-black/[0.07]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className={systemDark ? 'text-white/65' : 'text-[#6e6e73]'}>
            {t.calendarReminderDateLabel}
          </span>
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
        </div>

        <label className="flex items-center justify-between cursor-pointer">
          <span className={systemDark ? 'text-white/65' : 'text-[#6e6e73]'}>
            {t.calendarReminderTimeLabel}
          </span>
          <input
            type="checkbox"
            checked={reminderDraft.hasTime}
            onChange={(e) =>
              onChangeDraft((prev) => (prev ? { ...prev, hasTime: e.target.checked } : null))
            }
            className="h-3.5 w-3.5 accent-[#007aff] cursor-pointer"
          />
        </label>

        {reminderDraft.hasTime && (
          <div className="flex items-center justify-end">
            <MacTimePicker
              value={reminderDraft.dueTime}
              dark={systemDark}
              size="xs"
              ariaLabel={t.calendarReminderTimeLabel}
              onChange={(dueTime) =>
                onChangeDraft((prev) => (prev ? { ...prev, dueTime } : null))
              }
            />
          </div>
        )}
      </div>

      <textarea
        rows={2}
        value={reminderDraft.notes}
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

        <button
          type="submit"
          disabled={!reminderDraft.title.trim()}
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
