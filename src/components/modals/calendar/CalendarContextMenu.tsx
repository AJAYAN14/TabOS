import React from 'react';
import {
  CalendarPlus,
  Check,
  ClipboardPaste,
  Copy,
  ListTodo,
  Pencil,
  Scissors,
  Trash2,
} from 'lucide-react';
import type {
  CalendarColorId,
  CalendarEvent,
  CalendarGroup,
  CalendarPrefs,
} from '../../../types';
import { CALENDAR_COLORS } from '../../../engine/calendar';
import type { LocaleMessages } from '../../../i18n';
import { MAC_SYSTEM_FONT } from '../../widgets/widgetTheme';
import type {
  CalendarContextMenuState,
  ClipboardEventPayload,
} from './calendarModalUtils';

interface CalendarContextMenuProps {
  contextMenuRef: React.RefObject<HTMLDivElement | null>;
  contextMenu: CalendarContextMenuState;
  systemDark: boolean;
  lang: 'zh-CN' | 'en';
  weekStartsOn: 0 | 1;
  calendars: CalendarGroup[];
  calendarPrefs: CalendarPrefs;
  copiedEvent: ClipboardEventPayload | null;
  t: LocaleMessages;
  onCloseMenu: () => void;
  onCreateEvent: (
    date: Date,
    allDay: boolean,
    startMinutes: number,
    anchorRect: { left: number; top: number; right: number; bottom: number }
  ) => void;
  onCreateReminder: (
    date: Date,
    hasTime: boolean,
    startMinutes: number,
    anchorRect: { left: number; top: number; right: number; bottom: number }
  ) => void;
  onPasteEvent: (date: Date, hasTime: boolean, startMinutes: number) => void;
  onEditEvent: (
    event: CalendarEvent,
    anchorRect: { left: number; top: number; right: number; bottom: number }
  ) => void;
  onCopyEvent: (event: CalendarEvent) => void;
  onCutEvent: (event: CalendarEvent) => void;
  onDeleteEvent: (eventId: string) => void;
  onStartRenameCalendar: (calendarId: string, name: string) => void;
  onUpdateCalendarColor: (calendarId: string, color: CalendarColorId) => void;
  onRemoveCalendar: (calendarId: string) => void;
  onChangeWeekStartsOn: (weekStartsOn: 0 | 1) => void;
  onToggleRemindersLayer: () => void;
  onToggleHolidaysLayer: () => void;
}

export const CalendarContextMenu: React.FC<CalendarContextMenuProps> = ({
  contextMenuRef,
  contextMenu,
  systemDark,
  lang,
  weekStartsOn,
  calendars,
  calendarPrefs,
  copiedEvent,
  t,
  onCloseMenu,
  onCreateEvent,
  onCreateReminder,
  onPasteEvent,
  onEditEvent,
  onCopyEvent,
  onCutEvent,
  onDeleteEvent,
  onStartRenameCalendar,
  onUpdateCalendarColor,
  onRemoveCalendar,
  onChangeWeekStartsOn,
  onToggleRemindersLayer,
  onToggleHolidaysLayer,
}) => (
  <div
    ref={contextMenuRef}
    role="menu"
    onMouseDown={(e) => e.stopPropagation()}
    onContextMenu={(e) => e.preventDefault()}
    style={{
      left: `${Math.max(12, Math.min(contextMenu.x, window.innerWidth - 208))}px`,
      top: `${Math.max(12, Math.min(contextMenu.y, window.innerHeight - 220))}px`,
      fontFamily: MAC_SYSTEM_FONT,
    }}
    className={`fixed z-[10140] min-w-[184px] rounded-[14px] border p-1.5 backdrop-blur-2xl select-none ${
      systemDark
        ? 'bg-[#2a2a2e]/96 border-white/[0.15] text-white/92 shadow-[0_18px_36px_rgba(0,0,0,0.52)]'
        : 'bg-[#f5f5f7]/95 border-black/[0.09] text-[#1d1d1f] shadow-[0_14px_32px_rgba(15,23,42,0.18)]'
    }`}
  >
    {contextMenu.kind === 'date-cell' ? (
      <div className="space-y-0.5">
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            const { date, allDay, startMinutes, anchorRect } = contextMenu;
            onCloseMenu();
            onCreateEvent(date, allDay, startMinutes, anchorRect);
          }}
          className={`flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] font-medium cursor-pointer transition-colors ${
            systemDark
              ? 'hover:bg-[#0a84ff] hover:text-white'
              : 'hover:bg-[#007aff] hover:text-white'
          }`}
        >
          <CalendarPlus className="h-[15px] w-[15px] shrink-0 opacity-85" />
          <span>{t.calendarNewEvent}</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            const { date, allDay, startMinutes, anchorRect } = contextMenu;
            onCloseMenu();
            onCreateReminder(date, !allDay, startMinutes, anchorRect);
          }}
          className={`flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] font-medium cursor-pointer transition-colors ${
            systemDark
              ? 'hover:bg-[#0a84ff] hover:text-white'
              : 'hover:bg-[#007aff] hover:text-white'
          }`}
        >
          <ListTodo className="h-[15px] w-[15px] shrink-0 opacity-85" />
          <span>{t.calendarNewReminder}</span>
        </button>

        <button
          type="button"
          role="menuitem"
          disabled={!copiedEvent}
          onClick={() => {
            if (!copiedEvent) return;
            const { date, allDay, startMinutes } = contextMenu;
            onCloseMenu();
            onPasteEvent(date, !allDay, startMinutes);
          }}
          className={`flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors ${
            !copiedEvent
              ? systemDark
                ? 'text-white/30 cursor-default'
                : 'text-[#1d1d1f]/30 cursor-default'
              : systemDark
              ? 'hover:bg-[#0a84ff] hover:text-white cursor-pointer'
              : 'hover:bg-[#007aff] hover:text-white cursor-pointer'
          }`}
        >
          <ClipboardPaste className="h-[15px] w-[15px] shrink-0 opacity-85" />
          <span>{t.calendarPasteEvent}</span>
        </button>
      </div>
    ) : contextMenu.kind === 'event-item' ? (
      <div className="space-y-0.5">
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            const { event, anchorRect } = contextMenu;
            onCloseMenu();
            onEditEvent(event, anchorRect);
          }}
          className={`flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] font-medium cursor-pointer transition-colors ${
            systemDark
              ? 'hover:bg-[#0a84ff] hover:text-white'
              : 'hover:bg-[#007aff] hover:text-white'
          }`}
        >
          <Pencil className="h-[14px] w-[14px] shrink-0 opacity-85" />
          <span>{t.calendarEditEvent}</span>
        </button>

        <div
          className={`my-1 h-px ${systemDark ? 'bg-white/[0.1]' : 'bg-black/[0.08]'}`}
        />

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onCopyEvent(contextMenu.event);
            onCloseMenu();
          }}
          className={`flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] font-medium cursor-pointer transition-colors ${
            systemDark
              ? 'hover:bg-[#0a84ff] hover:text-white'
              : 'hover:bg-[#007aff] hover:text-white'
          }`}
        >
          <Copy className="h-[14px] w-[14px] shrink-0 opacity-85" />
          <span>{t.calendarCopyEvent}</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onCutEvent(contextMenu.event);
            onCloseMenu();
          }}
          className={`flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] font-medium cursor-pointer transition-colors ${
            systemDark
              ? 'hover:bg-[#0a84ff] hover:text-white'
              : 'hover:bg-[#007aff] hover:text-white'
          }`}
        >
          <Scissors className="h-[14px] w-[14px] shrink-0 opacity-85" />
          <span>{t.calendarCutEvent}</span>
        </button>

        <div
          className={`my-1 h-px ${systemDark ? 'bg-white/[0.1]' : 'bg-black/[0.08]'}`}
        />

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onDeleteEvent(contextMenu.event.id);
            onCloseMenu();
          }}
          className={`flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] font-medium cursor-pointer transition-colors ${
            systemDark
              ? 'text-[#ff453a] hover:bg-[#ff453a] hover:text-white'
              : 'text-[#ff3b30] hover:bg-[#ff3b30] hover:text-white'
          }`}
        >
          <Trash2 className="h-[14px] w-[14px] shrink-0" />
          <span>{t.calendarDeleteEvent}</span>
        </button>
      </div>
    ) : contextMenu.kind === 'calendar-group' ? (
      (() => {
        const targetCal = calendars.find((c) => c.id === contextMenu.calendarId);
        if (!targetCal) return null;
        return (
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                onStartRenameCalendar(targetCal.id, targetCal.name);
                onCloseMenu();
              }}
              className={`flex w-full items-center rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium cursor-pointer ${
                systemDark
                  ? 'hover:bg-[#0a84ff] hover:text-white'
                  : 'hover:bg-[#007aff] hover:text-white'
              }`}
            >
              {t.calendarRenameCalendar}
            </button>

            <div className="px-2.5 py-1">
              <div
                className={`mb-1.5 text-[11px] ${
                  systemDark ? 'text-white/48' : 'text-[#8e8e93]'
                }`}
              >
                {t.calendarColorLabel}
              </div>
              <div className="flex items-center gap-1.5">
                {CALENDAR_COLORS.map((col) => {
                  const hex = systemDark ? col.darkHex : col.lightHex;
                  const active = targetCal.color === col.id;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => {
                        onUpdateCalendarColor(targetCal.id, col.id as CalendarColorId);
                        onCloseMenu();
                      }}
                      style={{ backgroundColor: hex }}
                      className={`flex h-4 w-4 items-center justify-center rounded-full transition-transform cursor-pointer ${
                        active ? 'scale-110 ring-2 ring-offset-1 ring-white/80' : ''
                      }`}
                    >
                      {active && <Check className="h-2.5 w-2.5 text-white stroke-[3]" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              className={`my-1 h-px ${systemDark ? 'bg-white/[0.1]' : 'bg-black/[0.08]'}`}
            />

            <button
              type="button"
              disabled={calendars.length <= 1}
              onClick={() => {
                onRemoveCalendar(targetCal.id);
                onCloseMenu();
              }}
              className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium ${
                calendars.length <= 1
                  ? 'opacity-35 cursor-default'
                  : systemDark
                  ? 'text-[#ff453a] hover:bg-[#ff453a] hover:text-white cursor-pointer'
                  : 'text-[#ff3b30] hover:bg-[#ff3b30] hover:text-white cursor-pointer'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t.calendarDeleteCalendar}</span>
            </button>
          </div>
        );
      })()
    ) : (
      <div className="space-y-0.5">
        <button
          type="button"
          onClick={() => {
            onChangeWeekStartsOn(0);
            onCloseMenu();
          }}
          className={`flex w-full items-center justify-between rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium cursor-pointer ${
            systemDark
              ? 'hover:bg-[#0a84ff] hover:text-white'
              : 'hover:bg-[#007aff] hover:text-white'
          }`}
        >
          <span>{t.calendarStartWeekSun}</span>
          {weekStartsOn === 0 && <Check className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => {
            onChangeWeekStartsOn(1);
            onCloseMenu();
          }}
          className={`flex w-full items-center justify-between rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium cursor-pointer ${
            systemDark
              ? 'hover:bg-[#0a84ff] hover:text-white'
              : 'hover:bg-[#007aff] hover:text-white'
          }`}
        >
          <span>{t.calendarStartWeekMon}</span>
          {weekStartsOn === 1 && <Check className="h-3.5 w-3.5" />}
        </button>
        <div
          className={`my-1 h-px ${systemDark ? 'bg-white/[0.1]' : 'bg-black/[0.08]'}`}
        />
        <button
          type="button"
          onClick={() => {
            onToggleRemindersLayer();
            onCloseMenu();
          }}
          className={`flex w-full items-center justify-between rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium cursor-pointer ${
            systemDark
              ? 'hover:bg-[#0a84ff] hover:text-white'
              : 'hover:bg-[#007aff] hover:text-white'
          }`}
        >
          <span>{t.calendarLayerReminders}</span>
          {calendarPrefs.showReminders && <Check className="h-3.5 w-3.5" />}
        </button>
        {lang === 'zh-CN' && (
          <button
            type="button"
            onClick={() => {
              onToggleHolidaysLayer();
              onCloseMenu();
            }}
            className={`flex w-full items-center justify-between rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium cursor-pointer ${
              systemDark
                ? 'hover:bg-[#0a84ff] hover:text-white'
                : 'hover:bg-[#007aff] hover:text-white'
            }`}
          >
            <span>{t.calendarLayerHolidays}</span>
            {calendarPrefs.showHolidays && <Check className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
    )}
  </div>
);
