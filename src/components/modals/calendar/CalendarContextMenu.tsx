import type { SupportedLang } from '../../../i18n/types';
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarPlus,
  Check,
  ChevronRight,
  ClipboardPaste,
  Copy,
  CopyPlus,
  FolderPlus,
  Info,
  ListTodo,
  RefreshCw,
  Scissors,
  Trash2,
} from 'lucide-react';
import type {
  CalendarColorId,
  CalendarEvent,
  CalendarGroup,
  CalendarPrefs,
  HolidayRegion,
} from '../../../types';
import {
  CALENDAR_COLORS,
  parseCalendarDateKey,
  resolveCalendarColorHex,
} from '../../../engine/calendar';
import type { LocaleMessages } from '../../../i18n';
import { MAC_SYSTEM_FONT } from '../../widgets/widgetTheme';
import { GlassSurface } from '../../ui/GlassSurface';
import type {
  CalendarContextMenuState,
  ClipboardEventPayload,
} from './calendarModalUtils';

interface CalendarContextMenuProps {
  contextMenuRef: React.RefObject<HTMLDivElement | null>;
  contextMenu: CalendarContextMenuState;
  systemDark: boolean;
  lang: SupportedLang;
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
  onDuplicateEvent?: (event: CalendarEvent) => void;
  onMoveEventToCalendar?: (eventId: string, calendarId: string) => void;
  onDeleteEvent: (eventId: string) => void;
  onToggleCompleteReminder?: (todoId: string, nextCompleted: boolean) => void;
  onDeleteReminder?: (todoId: string) => void;
  onOpenCalendarInfo?: (calendarId: string) => void;
  onCreateNewCalendar?: () => void;
  onCreateNewGroup?: () => void;
  onRefreshSubscriptions?: () => void;
  onStartRenameCalendar: (calendarId: string, name: string) => void;
  onUpdateCalendarColor: (calendarId: string, color: CalendarColorId) => void;
  onRemoveCalendar: (calendarId: string) => void;
  onChangeWeekStartsOn: (weekStartsOn: 0 | 1) => void;
  onToggleRemindersLayer: () => void;
  onToggleHolidaysLayer: () => void;
  onChangeHolidayRegion?: (region: HolidayRegion) => void;
  onSyncCnHolidays?: () => void;
  onToggleAllDayEvents?: () => void;
  onToggleCompletedReminders?: () => void;
  onToggleTravelTime?: () => void;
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
  onDuplicateEvent,
  onMoveEventToCalendar,
  onDeleteEvent,
  onToggleCompleteReminder,
  onDeleteReminder,
  onOpenCalendarInfo,
  onCreateNewCalendar,
  onCreateNewGroup,
  onRefreshSubscriptions,
  onStartRenameCalendar,
  onUpdateCalendarColor,
  onRemoveCalendar,
  onChangeWeekStartsOn,
  onToggleRemindersLayer,
  onToggleHolidaysLayer,
  onChangeHolidayRegion,
  onSyncCnHolidays,
  onToggleAllDayEvents,
  onToggleCompletedReminders,
  onToggleTravelTime,
}) => {
  const [moveSubmenuOpen, setMoveSubmenuOpen] = useState(false);

  const itemClass = `flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium cursor-pointer transition-colors ${
    systemDark
      ? 'hover:bg-white/[0.1]'
      : 'hover:bg-black/[0.05]'
  }`;
  const itemActiveBgClass = systemDark ? 'bg-white/[0.1]' : 'bg-black/[0.05]';
  const dividerClass = `my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`;

  const menuLeft = Math.max(12, Math.min(contextMenu.x, window.innerWidth - 216));
  const menuTop = Math.max(12, Math.min(contextMenu.y, window.innerHeight - 280));
  const openSubmenuLeft = menuLeft + 340 > window.innerWidth;

  return createPortal(
    <div
      ref={contextMenuRef}
      role="menu"
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        left: `${menuLeft}px`,
        top: `${menuTop}px`,
        fontFamily: MAC_SYSTEM_FONT,
      }}
      className="fixed z-[10140] min-w-[192px] select-none"
    >
      <GlassSurface
        theme={systemDark ? 'dark' : 'light'}
        radius={14}
        squircle
        blurPx={24}
        saturate={185}
        surfaceBackground={
          systemDark ? 'rgba(44, 44, 46, 0.94)' : 'rgba(242, 242, 247, 0.94)'
        }
        borderColor={
          systemDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.09)'
        }
        shadow={
          systemDark
            ? '0 18px 36px rgba(0, 0, 0, 0.52)'
            : '0 14px 32px rgba(15, 23, 42, 0.18)'
        }
        contentClassName={`p-1.5 ${systemDark ? 'text-white/92' : 'text-[#1c1c1e]'}`}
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
            className={itemClass}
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
            className={itemClass}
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
            className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors ${
              !copiedEvent
                ? systemDark
                  ? 'text-white/30 cursor-default'
                  : 'text-[#1c1c1e]/30 cursor-default'
                : systemDark
                ? 'hover:bg-white/[0.1] cursor-pointer'
                : 'hover:bg-black/[0.05] cursor-pointer'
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
            className={itemClass}
          >
            <Info className="h-[14px] w-[14px] shrink-0 opacity-85" />
            <span>{t.calendarGetInfo}</span>
          </button>

          {onMoveEventToCalendar && calendars.some((c) => !c.isSubscription) && (
            <div
              className="relative"
              onMouseEnter={() => setMoveSubmenuOpen(true)}
              onMouseLeave={() => setMoveSubmenuOpen(false)}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => setMoveSubmenuOpen((v) => !v)}
                className={`${itemClass} justify-between ${moveSubmenuOpen ? itemActiveBgClass : ''}`}
              >
                <span className="flex items-center gap-2.5">
                  <CalendarPlus className="h-[14px] w-[14px] shrink-0 opacity-85" />
                  <span>{t.calendarMoveToCalendar}</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 opacity-55" />
              </button>
              {moveSubmenuOpen && (
                <div
                  className={`absolute top-0 z-[10150] min-w-[152px] ${
                    openSubmenuLeft ? 'right-full pr-1' : 'left-full pl-1'
                  }`}
                >
                  <div
                    className={`rounded-[12px] border p-1 backdrop-blur-2xl ${
                      systemDark
                        ? 'bg-[#2c2c2e]/96 border-white/[0.15] text-white shadow-[0_14px_30px_rgba(0,0,0,0.52)]'
                        : 'bg-[#f2f2f7]/98 border-black/[0.09] text-[#1c1c1e] shadow-[0_12px_26px_rgba(15,23,42,0.18)]'
                    }`}
                  >
                  {calendars
                    .filter((c) => !c.isSubscription)
                    .map((cal) => {
                      const active = cal.id === contextMenu.event.calendarId;
                      return (
                        <button
                          key={cal.id}
                          type="button"
                          onClick={() => {
                            onMoveEventToCalendar(contextMenu.event.id, cal.id);
                            onCloseMenu();
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2 py-1 text-left text-[12px] font-medium cursor-pointer ${
                            systemDark
                              ? 'hover:bg-white/[0.1]'
                              : 'hover:bg-black/[0.05]'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: resolveCalendarColorHex(cal, systemDark) }}
                            />
                            <span className="truncate">{cal.name}</span>
                          </span>
                          {active && <Check className="h-3 w-3 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className={dividerClass} />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDeleteEvent(contextMenu.event.id);
              onCloseMenu();
            }}
            className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium cursor-pointer transition-colors ${
              systemDark
                ? 'text-[#ff453a] hover:bg-[#ff453a]/16'
                : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
            }`}
          >
            <Trash2 className="h-[14px] w-[14px] shrink-0" />
            <span>{t.calendarDeleteEvent}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCutEvent(contextMenu.event);
              onCloseMenu();
            }}
            className={itemClass}
          >
            <Scissors className="h-[14px] w-[14px] shrink-0 opacity-85" />
            <span>{t.calendarCutEvent}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCopyEvent(contextMenu.event);
              onCloseMenu();
            }}
            className={itemClass}
          >
            <Copy className="h-[14px] w-[14px] shrink-0 opacity-85" />
            <span>{t.calendarCopyEvent}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={!copiedEvent}
            onClick={() => {
              if (!copiedEvent) return;
              const targetDate = parseCalendarDateKey(contextMenu.event.startDate);
              if (!targetDate) return;
              onCloseMenu();
              onPasteEvent(targetDate, !contextMenu.event.allDay, 9 * 60);
            }}
            className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors ${
              !copiedEvent
                ? systemDark
                  ? 'text-white/30 cursor-default'
                  : 'text-[#1c1c1e]/30 cursor-default'
                : systemDark
                ? 'hover:bg-white/[0.1] cursor-pointer'
                : 'hover:bg-black/[0.05] cursor-pointer'
            }`}
          >
            <ClipboardPaste className="h-[14px] w-[14px] shrink-0 opacity-85" />
            <span>{t.calendarPasteEvent}</span>
          </button>

          {onDuplicateEvent && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onDuplicateEvent(contextMenu.event);
                onCloseMenu();
              }}
              className={itemClass}
            >
              <CopyPlus className="h-[14px] w-[14px] shrink-0 opacity-85" />
              <span>{t.calendarDuplicateEvent}</span>
            </button>
          )}
        </div>
      ) : contextMenu.kind === 'reminder-item' ? (
        <div className="space-y-0.5">
          {onToggleCompleteReminder && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onToggleCompleteReminder(
                  contextMenu.reminder.item.id,
                  !contextMenu.reminder.completed
                );
                onCloseMenu();
              }}
              className={itemClass}
            >
              <Check className="h-[14px] w-[14px] shrink-0 opacity-85" />
              <span>
                {contextMenu.reminder.completed
                  ? t.calendarMarkIncomplete
                  : t.calendarMarkComplete}
              </span>
            </button>
          )}
          {onDeleteReminder && (
            <>
              <div className={dividerClass} />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onDeleteReminder(contextMenu.reminder.item.id);
                  onCloseMenu();
                }}
                className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium cursor-pointer transition-colors ${
                  systemDark
                    ? 'text-[#ff453a] hover:bg-[#ff453a]/16'
                    : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
                }`}
              >
                <Trash2 className="h-[14px] w-[14px] shrink-0" />
                <span>{t.calendarDeleteEvent}</span>
              </button>
            </>
          )}
        </div>
      ) : contextMenu.kind === 'sidebar-blank' ? (
        <div className="space-y-0.5">
          {onCreateNewCalendar && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCreateNewCalendar();
                onCloseMenu();
              }}
              className={itemClass}
            >
              <CalendarPlus className="h-[14px] w-[14px] shrink-0 opacity-85" />
              <span>{t.calendarNewCalendar}</span>
            </button>
          )}
          {onCreateNewGroup && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCreateNewGroup();
                onCloseMenu();
              }}
              className={itemClass}
            >
              <FolderPlus className="h-[14px] w-[14px] shrink-0 opacity-85" />
              <span>{t.calendarNewGroup}</span>
            </button>
          )}
          {onRefreshSubscriptions && (
            <>
              <div className={dividerClass} />
              <button
                type="button"
                role="menuitem"
                disabled={!calendars.some((c) => c.isSubscription)}
                onClick={() => {
                  onRefreshSubscriptions();
                  onCloseMenu();
                }}
                className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors ${
                  !calendars.some((c) => c.isSubscription)
                    ? systemDark
                      ? 'text-white/30 cursor-default'
                      : 'text-[#1c1c1e]/30 cursor-default'
                    : systemDark
                    ? 'hover:bg-white/[0.1] cursor-pointer'
                    : 'hover:bg-black/[0.05] cursor-pointer'
                }`}
              >
                <RefreshCw className="h-[14px] w-[14px] shrink-0 opacity-85" />
                <span>{t.calendarSubscriptionRefreshAll}</span>
              </button>
            </>
          )}
        </div>
      ) : contextMenu.kind === 'calendar-group' ? (
        (() => {
          const targetCal = calendars.find((c) => c.id === contextMenu.calendarId);
          if (!targetCal) return null;
          return (
            <div className="space-y-0.5">
              {onOpenCalendarInfo && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenCalendarInfo(targetCal.id);
                    onCloseMenu();
                  }}
                  className={itemClass}
                >
                  <Info className="h-3.5 w-3.5 shrink-0 opacity-85" />
                  <span>{t.calendarGetInfo}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onStartRenameCalendar(targetCal.id, targetCal.name);
                  onCloseMenu();
                }}
                className={itemClass}
              >
                <span>{t.calendarRenameCalendar}</span>
              </button>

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
                    ? 'text-[#ff453a] hover:bg-[#ff453a]/16 cursor-pointer'
                    : 'text-[#ff3b30] hover:bg-[#ff3b30]/10 cursor-pointer'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>
                  {targetCal.isSubscription
                    ? t.calendarSubscriptionUnsubscribe
                    : t.calendarDeleteCalendar}
                </span>
              </button>

              <div className={dividerClass} />

              <div className="px-2.5 py-1">
                <div className="flex items-center gap-1.5">
                  {CALENDAR_COLORS.map((col) => {
                    const hex = systemDark ? col.darkHex : col.lightHex;
                    const active = !targetCal.customColorHex && targetCal.color === col.id;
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
            className={`${itemClass} justify-between`}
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
            className={`${itemClass} justify-between`}
          >
            <span>{t.calendarStartWeekMon}</span>
            {weekStartsOn === 1 && <Check className="h-3.5 w-3.5" />}
          </button>
          <div className={dividerClass} />
          {onToggleAllDayEvents && (
            <button
              type="button"
              onClick={() => {
                onToggleAllDayEvents();
                onCloseMenu();
              }}
              className={`${itemClass} justify-between`}
            >
              <span>{t.calendarShowAllDayEvents}</span>
              {calendarPrefs.showAllDayEvents !== false && <Check className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onToggleRemindersLayer();
              onCloseMenu();
            }}
            className={`${itemClass} justify-between`}
          >
            <span>{t.calendarLayerReminders}</span>
            {calendarPrefs.showReminders && <Check className="h-3.5 w-3.5" />}
          </button>
          {onToggleCompletedReminders && (
            <button
              type="button"
              onClick={() => {
                onToggleCompletedReminders();
                onCloseMenu();
              }}
              className={`${itemClass} justify-between`}
            >
              <span>{t.calendarShowCompletedReminders}</span>
              {calendarPrefs.showCompletedReminders !== false && <Check className="h-3.5 w-3.5" />}
            </button>
          )}
          {onToggleTravelTime && (
            <button
              type="button"
              onClick={() => {
                onToggleTravelTime();
                onCloseMenu();
              }}
              className={`${itemClass} justify-between`}
            >
              <span>{t.calendarShowTravelTime}</span>
              {calendarPrefs.showTravelTime !== false && <Check className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onToggleHolidaysLayer();
              onCloseMenu();
            }}
            className={`${itemClass} justify-between`}
          >
            <span>{t.calendarLayerHolidays}</span>
            {calendarPrefs.showHolidays && <Check className="h-3.5 w-3.5" />}
          </button>
          {onChangeHolidayRegion && (
            <>
              <div className={dividerClass} />
              <div
                className={`px-2.5 pt-1 pb-0.5 text-[11px] font-semibold ${
                  systemDark ? 'text-white/45' : 'text-[#8e8e93]'
                }`}
              >
                {t.calendarHolidayRegionLabel}
              </div>
              {(
                [
                  { id: 'auto', label: t.calendarHolidayRegionAuto },
                  { id: 'cn', label: t.calendarHolidayRegionCN },
                  { id: 'us', label: t.calendarHolidayRegionUS },
                  { id: 'uk', label: t.calendarHolidayRegionUK },
                  { id: 'global', label: t.calendarHolidayRegionGlobal },
                ] as const
              ).map((opt) => {
                const active = (calendarPrefs.holidayRegion ?? 'auto') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onChangeHolidayRegion(opt.id);
                      onCloseMenu();
                    }}
                    className={`${itemClass} justify-between`}
                  >
                    <span>{opt.label}</span>
                    {active && <Check className="h-3.5 w-3.5" />}
                  </button>
                );
              })}
            </>
          )}
          {onSyncCnHolidays &&
            ((calendarPrefs.holidayRegion ?? 'auto') === 'cn' ||
              ((calendarPrefs.holidayRegion ?? 'auto') === 'auto' && lang === 'zh-CN')) && (
              <>
                <div className={dividerClass} />
                <button
                  type="button"
                  onClick={() => {
                    onSyncCnHolidays();
                    onCloseMenu();
                  }}
                  className={itemClass}
                >
                  <RefreshCw className="h-[13.5px] w-[13.5px] shrink-0 opacity-85" />
                  <span>{t.calendarHolidaySyncNow}</span>
                </button>
              </>
            )}
        </div>
      )}
      </GlassSurface>
    </div>,
    document.body
  );
};
