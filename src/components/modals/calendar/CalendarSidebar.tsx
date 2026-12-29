import React from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  MoreHorizontal,
  Plus,
  Upload,
} from 'lucide-react';
import type {
  CalendarGroup,
  CalendarNotification,
  CalendarNotificationStatus,
  CalendarPrefs,
} from '../../../types';
import {
  parseCalendarDateKey,
  resolveCalendarColorHex,
  type CalendarCell,
} from '../../../engine/calendar';
import type { LocaleMessages } from '../../../i18n';
import {
  SubscriptionWavesIcon,
  type CalendarContextMenuState,
  type CalendarViewMode,
} from './calendarModalUtils';

interface CalendarSidebarProps {
  sidebarOpen: boolean;
  inboxMode?: boolean;
  inboxPendingItems?: readonly CalendarNotification[];
  inboxRepliedItems?: readonly CalendarNotification[];
  sidebarMotionClass: string;
  floatingSidebarClass: string;
  systemDark: boolean;
  lang: 'zh-CN' | 'en';
  accentRed: string;
  viewMode: CalendarViewMode;
  calendars: CalendarGroup[];
  calendarEventsCount: number;
  calendarPrefs: CalendarPrefs;
  renamingCalId: string | null;
  renamingCalValue: string;
  icsNotice: string;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  miniMonthHeading: string;
  weekHeadersFull: readonly string[];
  weekHeadersCompact: readonly string[];
  miniCells: readonly CalendarCell[];
  selectedKey: string;
  highlightedCalendarId?: string | null;
  highlightHolidaysRow?: boolean;
  t: LocaleMessages;
  dateHasActivity: (dateKey: string) => boolean;
  onSetContextMenu: (menu: CalendarContextMenuState | null) => void;
  onToggleCalendarVisible: (id: string, visible: boolean) => void;
  onStartRenameCalendar: (id: string, name: string) => void;
  onChangeRenameValue: (value: string) => void;
  onCommitCalendarRename: () => void;
  onCancelRenameCalendar: () => void;
  onCreateNewCalendar: () => void;
  onOpenSubscribeModal?: () => void;
  onToggleRemindersLayer: () => void;
  onToggleHolidaysLayer: () => void;
  onImportICSFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onExportICS: () => void;
  onShiftMini: (delta: number) => void;
  onSelectMiniDate: (date: Date) => void;
  onSelectInboxEvent?: (date: Date, eventId?: string) => void;
  onRespondNotification?: (id: string, status: CalendarNotificationStatus) => void;
  onClearRepliedNotifications?: () => void;
}

export const CalendarSidebar: React.FC<CalendarSidebarProps> = ({
  sidebarOpen,
  inboxMode = false,
  inboxPendingItems = [],
  inboxRepliedItems = [],
  sidebarMotionClass,
  floatingSidebarClass,
  systemDark,
  lang,
  accentRed,
  viewMode,
  calendars,
  calendarEventsCount,
  calendarPrefs,
  renamingCalId,
  renamingCalValue,
  icsNotice,
  fileInputRef,
  miniMonthHeading,
  weekHeadersFull,
  weekHeadersCompact,
  miniCells,
  selectedKey,
  highlightedCalendarId = null,
  highlightHolidaysRow = false,
  t,
  dateHasActivity,
  onSetContextMenu,
  onToggleCalendarVisible,
  onStartRenameCalendar,
  onChangeRenameValue,
  onCommitCalendarRename,
  onCancelRenameCalendar,
  onCreateNewCalendar,
  onOpenSubscribeModal,
  onToggleRemindersLayer,
  onToggleHolidaysLayer,
  onImportICSFile,
  onExportICS,
  onShiftMini,
  onSelectMiniDate,
  onSelectInboxEvent,
  onRespondNotification,
  onClearRepliedNotifications,
}) => {
  const [inboxTab, setInboxTab] = React.useState<'new' | 'replied'>('new');

  const groupedCalendars = React.useMemo(() => {
    const groups = new Map<string, CalendarGroup[]>();
    for (const cal of calendars) {
      const key = cal.groupName?.trim() || t.calendarCalendarsSection;
      const list = groups.get(key) ?? [];
      list.push(cal);
      groups.set(key, list);
    }
    for (const customGroup of calendarPrefs.calendarGroups ?? []) {
      if (!groups.has(customGroup)) {
        groups.set(customGroup, []);
      }
    }
    return Array.from(groups.entries());
  }, [calendars, calendarPrefs.calendarGroups, t.calendarCalendarsSection]);

  return (
  <aside
    aria-hidden={!sidebarOpen}
    inert={!sidebarOpen}
    className={`shrink-0 overflow-hidden ${sidebarMotionClass} ${
      sidebarOpen
        ? 'w-full max-h-[44%] p-2 pb-1 opacity-100 sm:max-h-none sm:w-[234px] sm:p-2.5 sm:pr-1'
        : 'w-full max-h-0 p-0 opacity-0 pointer-events-none sm:max-h-none sm:w-0'
    }`}
  >
    <div
      className={`flex h-full w-full sm:w-[220px] flex-col justify-between rounded-[16px] pt-[42px] overflow-hidden transition-[transform,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${floatingSidebarClass} ${
        sidebarOpen
          ? 'translate-y-0 sm:translate-x-0 opacity-100'
          : '-translate-y-2 sm:translate-y-0 sm:-translate-x-5 opacity-0'
      }`}
    >
      <div
        onContextMenu={(e) => {
          if (inboxMode) return;
          e.preventDefault();
          onSetContextMenu({
            kind: 'sidebar-blank',
            x: e.clientX,
            y: e.clientY,
          });
        }}
        className="flex-1 min-h-0 overflow-y-auto px-2.5 py-1.5 space-y-3.5 select-none"
      >
        {inboxMode ? (
          <section className="space-y-2.5">
            <div
              className={`relative grid grid-cols-2 rounded-full p-[2px] ${
                systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.055]'
              }`}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 'calc((100% - 4px) / 2)',
                  transform: `translateX(${inboxTab === 'replied' ? '100%' : '0%'})`,
                  backgroundColor: accentRed,
                }}
                className="pointer-events-none absolute left-[2px] top-[2px] bottom-[2px] rounded-full transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              />
              <button
                type="button"
                onClick={() => setInboxTab('new')}
                className={`relative z-10 rounded-full py-[3px] text-[11.5px] font-semibold transition-colors cursor-pointer ${
                  inboxTab === 'new'
                    ? 'text-white'
                    : systemDark
                    ? 'text-white/60 hover:text-white'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                {t.calendarInboxNewTab}
              </button>
              <button
                type="button"
                onClick={() => setInboxTab('replied')}
                className={`relative z-10 rounded-full py-[3px] text-[11.5px] font-semibold transition-colors cursor-pointer ${
                  inboxTab === 'replied'
                    ? 'text-white'
                    : systemDark
                    ? 'text-white/60 hover:text-white'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                {t.calendarInboxRepliedTab}
              </button>
            </div>

            {inboxTab === 'replied' ? (
              inboxRepliedItems.length === 0 ? null : (
                <div className="space-y-1.5">
                  {onClearRepliedNotifications && (
                    <div className="flex justify-end px-1">
                      <button
                        type="button"
                        onClick={onClearRepliedNotifications}
                        className={`text-[10.5px] font-medium transition-colors cursor-pointer ${
                          systemDark
                            ? 'text-white/45 hover:text-white/80'
                            : 'text-[#8e8e93] hover:text-[#1d1d1f]'
                        }`}
                      >
                        {t.calendarInboxClear}
                      </button>
                    </div>
                  )}
                  {inboxRepliedItems.map((item) => {
                    const statusLabel =
                      item.status === 'accepted'
                        ? t.calendarInboxAccepted
                        : item.status === 'tentative'
                        ? t.calendarInboxTentativeDone
                        : item.status === 'declined'
                        ? t.calendarInboxDeclined
                        : t.calendarInboxAcknowledged;
                    return (
                      <div
                        key={item.id}
                        className={`rounded-[10px] px-2.5 py-2 transition-colors ${
                          systemDark
                            ? 'bg-white/[0.04] hover:bg-white/[0.07]'
                            : 'bg-black/[0.03] hover:bg-black/[0.05]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const d = parseCalendarDateKey(item.dateKey);
                            if (d && onSelectInboxEvent) {
                              onSelectInboxEvent(d, item.eventId);
                            }
                          }}
                          className="flex w-full items-start justify-between gap-2 text-left cursor-pointer"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: item.colorHex ?? (systemDark ? '#0a84ff' : '#007aff') }}
                            />
                            <span className="truncate text-[12px] font-medium">{item.title}</span>
                          </div>
                          <span
                            className={`shrink-0 text-[10.5px] tabular-nums ${
                              systemDark ? 'text-white/45' : 'text-[#8e8e93]'
                            }`}
                          >
                            {item.dateKey.slice(5)}
                          </span>
                        </button>
                        <div className="mt-1 flex items-center justify-between gap-2 pl-3.5">
                          <span
                            className={`text-[10.5px] ${
                              item.status === 'declined'
                                ? 'text-[#ff3b30]'
                                : systemDark
                                ? 'text-white/50'
                                : 'text-[#6e6e73]'
                            }`}
                          >
                            {statusLabel}
                          </span>
                          {item.kind === 'invitation' && onRespondNotification && (
                            <div className="flex items-center gap-1">
                              {(
                                [
                                  { status: 'accepted', label: t.calendarInboxAccept },
                                  { status: 'tentative', label: t.calendarInboxTentative },
                                  { status: 'declined', label: t.calendarInboxDecline },
                                ] as const
                              )
                                .filter((opt) => opt.status !== item.status)
                                .map((opt) => (
                                  <button
                                    key={opt.status}
                                    type="button"
                                    onClick={() => onRespondNotification(item.id, opt.status)}
                                    className={`rounded-full px-1.5 py-[1px] text-[10px] transition-colors cursor-pointer ${
                                      systemDark
                                        ? 'text-white/55 hover:bg-white/[0.12] hover:text-white'
                                        : 'text-[#6e6e73] hover:bg-black/[0.08] hover:text-[#1d1d1f]'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : inboxPendingItems.length === 0 ? null : (
              <div className="space-y-1.5">
                {inboxPendingItems.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-[10px] px-2.5 py-2 transition-colors ${
                      systemDark
                        ? 'bg-white/[0.05] hover:bg-white/[0.08]'
                        : 'bg-black/[0.035] hover:bg-black/[0.055]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const d = parseCalendarDateKey(item.dateKey);
                        if (d && onSelectInboxEvent) {
                          onSelectInboxEvent(d, item.eventId);
                        }
                      }}
                      className="flex w-full items-start justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: item.colorHex ?? (systemDark ? '#0a84ff' : '#007aff') }}
                        />
                        <span className="truncate text-[12px] font-medium">{item.title}</span>
                      </div>
                      <span
                        className={`shrink-0 text-[10.5px] tabular-nums ${
                          systemDark ? 'text-white/45' : 'text-[#8e8e93]'
                        }`}
                      >
                        {item.dateKey.slice(5)}
                      </span>
                    </button>
                    {(item.organizer || item.timeText || item.message) && (
                      <div
                        className={`mt-0.5 truncate pl-3.5 text-[10.5px] ${
                          systemDark ? 'text-white/48' : 'text-[#6e6e73]'
                        }`}
                      >
                        {[item.organizer, item.timeText, item.message].filter(Boolean).join(' · ')}
                      </div>
                    )}
                    {onRespondNotification && (
                      <div className="mt-2 flex items-center gap-1 pl-3.5">
                        {item.kind === 'invitation' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => onRespondNotification(item.id, 'accepted')}
                              className={`flex-1 rounded-full py-[2.5px] text-[10.5px] font-medium transition-colors cursor-pointer ${
                                systemDark
                                  ? 'bg-white/[0.12] text-white hover:bg-white/[0.2]'
                                  : 'bg-white text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08)] hover:bg-black/[0.04]'
                              }`}
                            >
                              {t.calendarInboxAccept}
                            </button>
                            <button
                              type="button"
                              onClick={() => onRespondNotification(item.id, 'tentative')}
                              className={`flex-1 rounded-full py-[2.5px] text-[10.5px] font-medium transition-colors cursor-pointer ${
                                systemDark
                                  ? 'bg-white/[0.08] text-white/80 hover:bg-white/[0.16]'
                                  : 'bg-black/[0.05] text-[#3c3c43] hover:bg-black/[0.09]'
                              }`}
                            >
                              {t.calendarInboxTentative}
                            </button>
                            <button
                              type="button"
                              onClick={() => onRespondNotification(item.id, 'declined')}
                              className={`flex-1 rounded-full py-[2.5px] text-[10.5px] font-medium transition-colors cursor-pointer ${
                                systemDark
                                  ? 'bg-white/[0.08] text-white/80 hover:bg-[#ff453a]/25 hover:text-[#ff6961]'
                                  : 'bg-black/[0.05] text-[#3c3c43] hover:bg-[#ff3b30]/12 hover:text-[#ff3b30]'
                              }`}
                            >
                              {t.calendarInboxDecline}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onRespondNotification(item.id, 'acknowledged')}
                            className={`rounded-full px-3 py-[2.5px] text-[10.5px] font-medium transition-colors cursor-pointer ${
                              systemDark
                                ? 'bg-white/[0.12] text-white hover:bg-white/[0.2]'
                                : 'bg-white text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08)] hover:bg-black/[0.04]'
                            }`}
                          >
                            {t.calendarInboxOk}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            {groupedCalendars.map(([groupName, groupCals]) => (
              <section key={groupName}>
                <div
                  className={`mb-1 px-2 text-[11px] font-semibold ${
                    systemDark ? 'text-white/45' : 'text-[#8e8e93]'
                  }`}
                >
                  {groupName}
                </div>
                <div className="space-y-0.5">
                  {groupCals.map((cal) => {
                    const colorHex = resolveCalendarColorHex(cal, systemDark);
                    const isRenaming = renamingCalId === cal.id;
                    const isCalHighlighted = highlightedCalendarId === cal.id;
                    return (
                      <div
                        key={cal.id}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onSetContextMenu({
                            kind: 'calendar-group',
                            calendarId: cal.id,
                            x: e.clientX,
                            y: e.clientY,
                          });
                        }}
                        className={`group flex items-center justify-between gap-2 rounded-[8px] px-2 py-[5px] transition-colors ${
                          isCalHighlighted
                            ? systemDark
                              ? 'bg-white/[0.1]'
                              : 'bg-black/[0.06]'
                            : systemDark
                            ? 'hover:bg-white/[0.06]'
                            : 'hover:bg-black/[0.045]'
                        }`}
                      >
                        <div className="flex flex-1 min-w-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onToggleCalendarVisible(cal.id, !cal.visible)}
                            style={
                              cal.visible
                                ? { backgroundColor: colorHex, borderColor: colorHex }
                                : { borderColor: colorHex }
                            }
                            className="flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[4px] border-[1.5px] transition-colors cursor-pointer"
                          >
                            {cal.visible && (
                              <Check className="h-2.5 w-2.5 text-white stroke-[3]" />
                            )}
                          </button>

                          {isRenaming ? (
                            <input
                              type="text"
                              autoFocus
                              value={renamingCalValue}
                              onChange={(e) => onChangeRenameValue(e.target.value)}
                              onBlur={onCommitCalendarRename}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  onCommitCalendarRename();
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onCancelRenameCalendar();
                                }
                              }}
                              className={`w-full min-w-0 rounded px-1 py-0 text-[12.5px] outline-none ring-1 ${
                                systemDark
                                  ? 'bg-black/40 text-white ring-[#0a84ff]'
                                  : 'bg-white text-[#1d1d1f] ring-[#007aff]'
                              }`}
                            />
                          ) : (
                            <span
                              onDoubleClick={() => onStartRenameCalendar(cal.id, cal.name)}
                              onClick={() => onToggleCalendarVisible(cal.id, !cal.visible)}
                              style={isCalHighlighted ? { color: accentRed } : undefined}
                              className={`flex-1 truncate text-[12.5px] cursor-pointer ${
                                isCalHighlighted
                                  ? 'font-medium'
                                  : systemDark
                                  ? 'text-white/90'
                                  : 'text-[#1d1d1f]'
                              }`}
                            >
                              {cal.name}
                            </span>
                          )}
                        </div>

                        {!isRenaming && (
                          <div className="flex items-center gap-0.5 shrink-0">
                            {cal.isSubscription && (
                              <SubscriptionWavesIcon
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  systemDark ? 'text-white/40' : 'text-[#8e8e93]'
                                }`}
                              />
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                const r = e.currentTarget.getBoundingClientRect();
                                onSetContextMenu({
                                  kind: 'calendar-group',
                                  calendarId: cal.id,
                                  x: r.left,
                                  y: r.bottom + 4,
                                });
                              }}
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer ${
                                systemDark
                                  ? 'text-white/55 hover:bg-white/10 hover:text-white'
                                  : 'text-[#6e6e73] hover:bg-black/[0.06] hover:text-[#1d1d1f]'
                              }`}
                            >
                              <MoreHorizontal className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            <div className="space-y-0.5">
              <button
                type="button"
                onClick={onCreateNewCalendar}
                className={`flex w-full items-center gap-1.5 rounded-[8px] px-2 py-1 text-left text-[11.5px] transition-colors cursor-pointer ${
                  systemDark
                    ? 'text-white/44 hover:bg-white/[0.05] hover:text-white/85'
                    : 'text-[#8e8e93] hover:bg-black/[0.04] hover:text-[#1d1d1f]'
                }`}
              >
                <Plus className="h-3 w-3 shrink-0" />
                <span>{t.calendarNewCalendar}</span>
              </button>
              {onOpenSubscribeModal && (
                <button
                  type="button"
                  onClick={onOpenSubscribeModal}
                  className={`flex w-full items-center gap-1.5 rounded-[8px] px-2 py-1 text-left text-[11.5px] transition-colors cursor-pointer ${
                    systemDark
                      ? 'text-white/44 hover:bg-white/[0.05] hover:text-white/85'
                      : 'text-[#8e8e93] hover:bg-black/[0.04] hover:text-[#1d1d1f]'
                  }`}
                >
                  <SubscriptionWavesIcon className="h-3 w-3 shrink-0" />
                  <span>{t.calendarNewSubscription}</span>
                </button>
              )}
            </div>

        <section>
          <div
            className={`mb-1 px-2 text-[11px] font-semibold ${
              systemDark ? 'text-white/45' : 'text-[#8e8e93]'
            }`}
          >
            {t.calendarOtherSection}
          </div>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={onToggleRemindersLayer}
              className={`flex w-full items-center gap-2 rounded-[8px] px-2 py-[5px] text-left transition-colors cursor-pointer ${
                systemDark ? 'hover:bg-white/[0.06]' : 'hover:bg-black/[0.045]'
              }`}
            >
              <span
                style={
                  calendarPrefs.showReminders
                    ? {
                        backgroundColor: systemDark ? '#0a84ff' : '#007aff',
                        borderColor: systemDark ? '#0a84ff' : '#007aff',
                      }
                    : { borderColor: systemDark ? '#0a84ff' : '#007aff' }
                }
                className="flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[4px] border-[1.5px]"
              >
                {calendarPrefs.showReminders && (
                  <Check className="h-2.5 w-2.5 text-white stroke-[3]" />
                )}
              </span>
              <span className="truncate text-[12.5px]">{t.calendarLayerReminders}</span>
            </button>

            {lang === 'zh-CN' && (
              <button
                type="button"
                onClick={onToggleHolidaysLayer}
                className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2 py-[5px] text-left transition-colors cursor-pointer ${
                  highlightHolidaysRow
                    ? systemDark
                      ? 'bg-white/[0.1]'
                      : 'bg-black/[0.06]'
                    : systemDark
                    ? 'hover:bg-white/[0.06]'
                    : 'hover:bg-black/[0.045]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    style={
                      calendarPrefs.showHolidays
                        ? {
                            backgroundColor: systemDark ? '#bf5af2' : '#af52de',
                            borderColor: systemDark ? '#bf5af2' : '#af52de',
                          }
                        : { borderColor: systemDark ? '#bf5af2' : '#af52de' }
                    }
                    className="flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[4px] border-[1.5px]"
                  >
                    {calendarPrefs.showHolidays && (
                      <Check className="h-2.5 w-2.5 text-white stroke-[3]" />
                    )}
                  </span>
                  <span
                    style={highlightHolidaysRow ? { color: accentRed } : undefined}
                    className={`truncate text-[12.5px] ${
                      highlightHolidaysRow ? 'font-medium' : ''
                    }`}
                  >
                    {t.calendarLayerHolidays}
                  </span>
                </div>
                <SubscriptionWavesIcon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    systemDark ? 'text-white/40' : 'text-[#8e8e93]'
                  }`}
                />
              </button>
            )}
          </div>
        </section>

        <section className="pt-0.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".ics,text/calendar"
            onChange={onImportICSFile}
            className="hidden"
          />
          <div className="flex items-center gap-1 px-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`inline-flex flex-1 items-center justify-center gap-1 rounded-[7px] py-1 text-[10.5px] font-medium transition-colors cursor-pointer ${
                systemDark
                  ? 'text-white/52 hover:bg-white/[0.08] hover:text-white'
                  : 'text-[#6e6e73] hover:bg-black/[0.055] hover:text-[#1d1d1f]'
              }`}
            >
              <Upload className="h-3 w-3 shrink-0" />
              <span>{t.calendarImportICS}</span>
            </button>
            <button
              type="button"
              onClick={onExportICS}
              disabled={calendarEventsCount === 0}
              className={`inline-flex flex-1 items-center justify-center gap-1 rounded-[7px] py-1 text-[10.5px] font-medium transition-colors ${
                calendarEventsCount === 0 ? 'opacity-35 cursor-default' : 'cursor-pointer'
              } ${
                systemDark
                  ? 'text-white/52 hover:bg-white/[0.08] hover:text-white'
                  : 'text-[#6e6e73] hover:bg-black/[0.055] hover:text-[#1d1d1f]'
              }`}
            >
              <Download className="h-3 w-3 shrink-0" />
              <span>{t.calendarExportICS}</span>
            </button>
          </div>
          {icsNotice && (
            <div
              className={`mt-1 px-2 text-[11px] ${
                systemDark ? 'text-[#64b5ff]' : 'text-[#007aff]'
              }`}
            >
              {icsNotice}
            </div>
          )}
        </section>
          </>
        )}
      </div>

      <div className="hidden sm:block shrink-0 mx-2.5 pt-2.5 pb-2.5 select-none">
        <div className="mb-1.5 flex items-center justify-between px-0.5">
          <button
            type="button"
            onClick={() => onShiftMini(-1)}
            aria-label={t.calendarPrevMonth}
            className={`flex h-5 w-5 items-center justify-center rounded-full transition cursor-pointer ${
              systemDark
                ? 'text-white/55 hover:bg-white/10 hover:text-white'
                : 'text-[#6e6e73] hover:bg-black/[0.06] hover:text-[#1d1d1f]'
            }`}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span
            className={`text-[11.5px] font-semibold tabular-nums ${
              systemDark ? 'text-white/78' : 'text-[#3c3c43]'
            }`}
          >
            {miniMonthHeading}
          </span>
          <button
            type="button"
            onClick={() => onShiftMini(1)}
            aria-label={t.calendarNextMonth}
            className={`flex h-5 w-5 items-center justify-center rounded-full transition cursor-pointer ${
              systemDark
                ? 'text-white/55 hover:bg-white/10 hover:text-white'
                : 'text-[#6e6e73] hover:bg-black/[0.06] hover:text-[#1d1d1f]'
            }`}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-7 mb-1">
          {(lang === 'zh-CN' ? weekHeadersFull : weekHeadersCompact).map((label, idx) => (
            <div
              key={`${label}-${idx}`}
              className={`whitespace-nowrap text-center text-[9.5px] font-semibold tracking-tighter ${
                systemDark ? 'text-white/50' : 'text-[#5c5c60]'
              }`}
            >
              {label}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-y-[1px]">
          {miniCells.map((cell) => {
            const isSelected = cell.dateKey === selectedKey;
            const hasDot = !cell.isToday && dateHasActivity(cell.dateKey);
            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() => onSelectMiniDate(cell.date)}
                className={`relative mx-auto flex h-[21px] w-[21px] items-center justify-center rounded-full text-[10.5px] tabular-nums transition cursor-pointer ${
                  cell.isToday
                    ? 'text-white font-bold'
                    : isSelected
                    ? viewMode === 'day'
                      ? systemDark
                        ? 'text-white font-bold hover:bg-white/[0.08]'
                        : 'text-[#1d1d1f] font-bold hover:bg-black/[0.05]'
                      : systemDark
                      ? 'bg-white/[0.16] text-white font-semibold'
                      : 'bg-black/[0.1] text-[#1d1d1f] font-semibold'
                    : !cell.isCurrentMonth
                    ? systemDark
                      ? 'text-white/28 hover:bg-white/[0.08]'
                      : 'text-[#b5b5ba] hover:bg-black/[0.04]'
                    : systemDark
                    ? 'text-white/88 font-medium hover:bg-white/[0.08]'
                    : 'text-[#1d1d1f] font-medium hover:bg-black/[0.05]'
                }`}
                style={cell.isToday ? { backgroundColor: accentRed } : undefined}
              >
                <span>{cell.day}</span>
                {hasDot && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-[1px] h-[2.5px] w-[2.5px] rounded-full bg-[#0a84ff]"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  </aside>
  );
};
