import React, { useRef, useState } from 'react';
import type { CalendarWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useSquircle } from '../../hooks/useSquircle';
import { MacTrafficLights } from '../ui/Modal';
import { useGenieWindowBinding } from '../../hooks/motion/useGenieWindowBinding';
import { MAC_RED, MAC_RED_DARK, MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import {
  computeAnchoredPosition,
  getWindowSquircleRadius,
  type CalendarContextMenuState,
  type CalendarViewMode,
} from './calendar/calendarModalUtils';
import {
  getCalendarHeadingDisplay,
  getDayViewLunarSubtitle,
  getMiniMonthHeading,
  getShiftAriaLabels,
  getYearLegendText,
} from './calendar/calendarHeading';
import { CalendarInboxPopover } from './calendar/CalendarInboxPopover';
import { CalendarToolbar } from './calendar/CalendarToolbar';
import { CalendarHeaderBar } from './calendar/CalendarHeaderBar';
import { CalendarTimeAxisView } from './calendar/CalendarTimeAxisView';
import { CalendarMonthView } from './calendar/CalendarMonthView';
import { CalendarEventPopover } from './calendar/CalendarEventPopover';
import { CalendarReminderPopover } from './calendar/CalendarReminderPopover';
import { CalendarContextMenu } from './calendar/CalendarContextMenu';
import { CalendarSidebar } from './calendar/CalendarSidebar';
import { CalendarYearView } from './calendar/CalendarYearView';
import { useCalendarDerivedData } from './calendar/useCalendarDerivedData';
import { useCalendarDrafts } from './calendar/useCalendarDrafts';
import { useCalendarActions } from './calendar/useCalendarActions';
import { useCalendarEffects } from './calendar/useCalendarEffects';

interface CalendarModalProps {
  open: boolean;
  minimized?: boolean;
  onMinimizeWindow?: (
    dialogEl: HTMLDivElement | null,
    onBeforeMinimize?: () => void
  ) => void;
  dialogElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  backdropElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  hiddenForGenie?: boolean;
  skipEnterAnimation?: boolean;
  data: CalendarWidgetData | null;
  onUpdate: (patch: Partial<CalendarWidgetData>) => void;
  onClose: () => void;
}

export const CalendarModal: React.FC<CalendarModalProps> = ({
  open,
  minimized = false,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  data,
  onUpdate,
  onClose,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const calendars = useAppStore((s) => s.calendars);
  const calendarEvents = useAppStore((s) => s.calendarEvents);
  const calendarPrefs = useAppStore((s) => s.calendarPrefs);
  const addCalendar = useAppStore((s) => s.addCalendar);
  const updateCalendar = useAppStore((s) => s.updateCalendar);
  const removeCalendar = useAppStore((s) => s.removeCalendar);
  const addCalendarEvent = useAppStore((s) => s.addCalendarEvent);
  const updateCalendarEvent = useAppStore((s) => s.updateCalendarEvent);
  const removeCalendarEvent = useAppStore((s) => s.removeCalendarEvent);
  const importCalendarEvents = useAppStore((s) => s.importCalendarEvents);
  const updateCalendarPrefs = useAppStore((s) => s.updateCalendarPrefs);

  const todos = useAppStore((s) => s.todos);
  const todosHistory = useAppStore((s) => s.todosHistory);
  const todoLists = useAppStore((s) => s.todoLists);
  const addTodo = useAppStore((s) => s.addTodo);
  const completeTodo = useAppStore((s) => s.completeTodo);
  const uncompleteTodo = useAppStore((s) => s.uncompleteTodo);

  const systemDark = useSystemDark();

  const [nowTick, setNowTick] = useState(() => new Date());
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [miniYear, setMiniYear] = useState(() => new Date().getFullYear());
  const [miniMonth, setMiniMonth] = useState(() => new Date().getMonth());
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  const [renamingCalId, setRenamingCalId] = useState<string | null>(null);
  const [renamingCalValue, setRenamingCalValue] = useState('');

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [contextMenu, setContextMenu] = useState<CalendarContextMenuState | null>(null);
  const [icsNotice, setIcsNotice] = useState('');

  const plusBtnRef = useRef<HTMLButtonElement | null>(null);
  const inboxWrapRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const draftTitleRef = useRef<HTMLInputElement | null>(null);
  const reminderPopoverRef = useRef<HTMLDivElement | null>(null);
  const reminderTitleRef = useRef<HTMLInputElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const timeGridScrollRef = useRef<HTMLDivElement | null>(null);
  const savedTimeScrollTopRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wheelCooldownRef = useRef(0);
  const noticeTimerRef = useRef<number | null>(null);

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    skipEnterAnimation,
    offsetDamp: 0.24,
    initialScale: 0.91,
    response: 0.27,
    dampingRatio: 1.0,
    exitDurationMs: 185,
    animateBackdropOpacity: false,
  });

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getWindowSquircleRadius,
    enabled: open && !fullscreen,
  });

  const derived = useCalendarDerivedData({
    data,
    viewMode,
    anchorDate,
    selectedDate,
    nowTick,
    miniYear,
    miniMonth,
    searchQuery,
    calendars,
    calendarEvents,
    calendarPrefs,
    todos,
    todosHistory,
    lang,
    systemDark,
    t,
  });

  const drafts = useCalendarDrafts({
    calendars,
    calendarPrefs,
    todoLists,
    defaultWritableCalendarId: derived.defaultWritableCalendarId,
    addCalendarEvent,
    updateCalendarEvent,
    removeCalendarEvent,
    addTodo,
    updateCalendarPrefs,
    setSelectedDate,
    setSelectedEventId,
  });

  const actions = useCalendarActions({
    viewMode,
    miniYear,
    miniMonth,
    nowTick,
    calendars,
    calendarEvents,
    defaultWritableCalendarId: derived.defaultWritableCalendarId,
    renamingCalId,
    renamingCalValue,
    t,
    noticeTimerRef,
    wheelCooldownRef,
    setNowTick,
    setAnchorDate,
    setSelectedDate,
    setMiniYear,
    setMiniMonth,
    setViewMode,
    setSelectedEventId,
    setRenamingCalId,
    setRenamingCalValue,
    setContextMenu,
    setIcsNotice,
    addCalendar,
    updateCalendar,
    importCalendarEvents,
  });

  const {
    hiddenForGenieRef,
    handleMinimizeClick,
    genieBackdropClassName,
    genieDialogClassName,
  } = useGenieWindowBinding({
    open,
    minimized,
    hiddenForGenie,
    skipEnterAnimation,
    dialogRef,
    backdropRef,
    dialogElementRef,
    backdropElementRef,
    onMinimizeWindow,
    onBeforeMinimize: () => {
      if (timeGridScrollRef.current) {
        savedTimeScrollTopRef.current = timeGridScrollRef.current.scrollTop;
      }
      drafts.closeAndCommitDraft();
      drafts.closeAndCommitReminderDraft();
      setInboxOpen(false);
      setContextMenu(null);
      setSearchOpen(false);
      setRenamingCalId(null);
    },
    onClose,
  });

  useCalendarEffects({
    open,
    minimized,
    skipEnterAnimation,
    hiddenForGenieRef,
    savedTimeScrollTopRef,
    viewMode,
    eventDraft: drafts.eventDraft,
    reminderDraft: drafts.reminderDraft,
    searchOpen,
    searchQuery,
    contextMenu,
    inboxOpen,
    renamingCalId,
    selectedDate,
    selectedEventId,
    calendarEvents,
    copiedEvent: drafts.copiedEvent,
    plusBtnRef,
    inboxWrapRef,
    searchInputRef,
    searchBoxRef,
    popoverRef,
    draftTitleRef,
    reminderPopoverRef,
    reminderTitleRef,
    contextMenuRef,
    timeGridScrollRef,
    noticeTimerRef,
    registerModal,
    unregisterModal,
    setNowTick,
    setAnchorDate,
    setSelectedDate,
    setMiniYear,
    setMiniMonth,
    setSelectedEventId,
    setViewMode,
    setFullscreen,
    setSidebarOpen,
    setInboxOpen,
    setEventDraft: drafts.setEventDraft,
    setReminderDraft: drafts.setReminderDraft,
    setContextMenu,
    setSearchOpen,
    setSearchQuery,
    setRenamingCalId,
    shiftMain: actions.shiftMain,
    handleJumpToday: actions.handleJumpToday,
    copyEventToClipboard: drafts.copyEventToClipboard,
    cutEventToClipboard: drafts.cutEventToClipboard,
    pasteEventAt: drafts.pasteEventAt,
    openCreateDraft: drafts.openCreateDraft,
    openEditDraft: drafts.openEditDraft,
    closeAndCommitDraft: drafts.closeAndCommitDraft,
    closeAndCommitReminderDraft: drafts.closeAndCommitReminderDraft,
    discardDraft: drafts.discardDraft,
    discardReminderDraft: drafts.discardReminderDraft,
    removeCalendarEvent,
    requestClose,
  });

  if (!open || !data) return null;

  const accentRed = systemDark ? MAC_RED_DARK : MAC_RED;

  const headingDisplay = getCalendarHeadingDisplay({
    viewMode,
    viewYear: derived.viewYear,
    viewMonth: derived.viewMonth,
    anchorDate,
    weekCells: derived.weekCells,
    lang,
    yearSuffix: t.calendarYearSuffix,
  });

  const dayViewLunarSubtitle = getDayViewLunarSubtitle(
    anchorDate,
    calendarPrefs.showHolidays,
    lang
  );

  const yearLegendText = getYearLegendText(derived.viewYear);
  const miniMonthHeading = getMiniMonthHeading(miniYear, miniMonth, lang);
  const { prevAriaLabel, nextAriaLabel } = getShiftAriaLabels(viewMode, t);

  const shellClass = systemDark
    ? 'bg-[#1e1e20] text-[#f5f5f7] ring-1 ring-inset ring-white/[0.12]'
    : 'bg-white text-[#1d1d1f] ring-1 ring-inset ring-black/[0.08]';

  const floatingSidebarClass = systemDark
    ? 'bg-[#2a2a2d]/96 ring-1 ring-inset ring-white/[0.1] shadow-[0_6px_18px_rgba(0,0,0,0.34)]'
    : 'bg-[#ebebed] ring-1 ring-inset ring-black/[0.06] shadow-[0_2px_10px_rgba(0,0,0,0.055)]';

  const flatControlPillClass = systemDark
    ? 'bg-white/[0.09] hover:bg-white/[0.15] text-white/90'
    : 'bg-[#f0f0f2] hover:bg-[#e5e5ea] text-[#1d1d1f]';

  const flatGroupTrackClass = systemDark
    ? 'bg-white/[0.08] text-white/90'
    : 'bg-[#f0f0f2] text-[#1d1d1f]';

  const gridLineClass = systemDark ? 'border-white/[0.08]' : 'border-[#e6e6ea]';
  const sidebarMotionClass =
    'transition-all duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';

  const nowMinutesOfDay = nowTick.getHours() * 60 + nowTick.getMinutes();

  const popoverPos = drafts.eventDraft
    ? computeAnchoredPosition(
        drafts.eventDraft.anchorRect,
        304,
        drafts.eventDraft.allDay ? 336 : 382
      )
    : null;

  const reminderPopoverPos = drafts.reminderDraft
    ? computeAnchoredPosition(
        drafts.reminderDraft.anchorRect,
        296,
        drafts.reminderDraft.hasTime ? 316 : 278
      )
    : null;

  return (
    <div
      ref={backdropRef}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c20]/34 backdrop-blur-[10px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''} ${genieBackdropClassName}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          drafts.closeAndCommitDraft();
          requestClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className={`flex flex-col will-change-transform ${genieDialogClassName} ${
          fullscreen
            ? 'h-screen w-screen max-w-none max-h-none'
            : 'w-[min(124vmin,95vw)] h-[min(82vmin,89vh)] min-w-[min(740px,95vw)] min-h-[min(520px,89vh)] max-w-[95vw] max-h-[89vh] drop-shadow-[0_24px_64px_rgba(0,0,0,0.34)]'
        }`}
      >
        <div
          ref={surfaceRef}
          data-theme={systemDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`mac-modal-glass relative flex min-h-0 flex-1 flex-col sm:flex-row overflow-hidden ${shellClass} ${
            fullscreen ? 'rounded-none' : 'rounded-[2.4vmin]'
          }`}
        >
          <div className="absolute left-[22px] top-[24px] z-30 flex items-center">
            <MacTrafficLights
              variant={systemDark ? 'dark' : 'light'}
              onClose={() => {
                drafts.closeAndCommitDraft();
                requestClose();
              }}
              onMinimize={handleMinimizeClick}
              onToggleFullscreen={() => setFullscreen((v) => !v)}
              fullscreen={fullscreen}
            />
          </div>

          <CalendarInboxPopover
            inboxWrapRef={inboxWrapRef}
            sidebarOpen={sidebarOpen}
            inboxOpen={inboxOpen}
            systemDark={systemDark}
            flatControlPillClass={flatControlPillClass}
            viewMode={viewMode}
            inboxUpcomingItems={derived.inboxUpcomingItems}
            t={t}
            onToggleSidebar={() => setSidebarOpen((v) => !v)}
            onToggleInbox={() => setInboxOpen((v) => !v)}
            onSelectDateAndSync={actions.selectDateAndSync}
            onSelectEventId={(eventId) => setSelectedEventId(eventId)}
            onCloseInbox={() => setInboxOpen(false)}
          />

          <CalendarSidebar
            sidebarOpen={sidebarOpen}
            sidebarMotionClass={sidebarMotionClass}
            floatingSidebarClass={floatingSidebarClass}
            systemDark={systemDark}
            lang={lang}
            accentRed={accentRed}
            viewMode={viewMode}
            calendars={calendars}
            calendarEventsCount={calendarEvents.length}
            calendarPrefs={calendarPrefs}
            renamingCalId={renamingCalId}
            renamingCalValue={renamingCalValue}
            icsNotice={icsNotice}
            fileInputRef={fileInputRef}
            miniMonthHeading={miniMonthHeading}
            weekHeadersFull={derived.weekHeadersFull}
            weekHeadersCompact={derived.weekHeadersCompact}
            miniCells={derived.miniCells}
            selectedKey={derived.selectedKey}
            t={t}
            dateHasActivity={derived.dateHasActivity}
            onSetContextMenu={setContextMenu}
            onToggleCalendarVisible={(id, visible) => updateCalendar(id, { visible })}
            onStartRenameCalendar={(id, name) => {
              setRenamingCalId(id);
              setRenamingCalValue(name);
            }}
            onChangeRenameValue={setRenamingCalValue}
            onCommitCalendarRename={actions.commitCalendarRename}
            onCancelRenameCalendar={() => setRenamingCalId(null)}
            onCreateNewCalendar={actions.handleCreateNewCalendar}
            onToggleRemindersLayer={() =>
              updateCalendarPrefs({ showReminders: !calendarPrefs.showReminders })
            }
            onToggleHolidaysLayer={() =>
              updateCalendarPrefs({ showHolidays: !calendarPrefs.showHolidays })
            }
            onImportICSFile={actions.handleImportICSFile}
            onExportICS={actions.handleExportICS}
            onShiftMini={actions.shiftMini}
            onSelectMiniDate={(date) =>
              actions.selectDateAndSync(date, viewMode === 'year' ? 'month' : undefined)
            }
          />

          <main className="flex flex-1 min-w-0 min-h-0 flex-col">
            <CalendarToolbar
              plusBtnRef={plusBtnRef}
              searchBoxRef={searchBoxRef}
              searchInputRef={searchInputRef}
              sidebarOpen={sidebarOpen}
              viewMode={viewMode}
              selectedDate={selectedDate}
              searchOpen={searchOpen}
              searchQuery={searchQuery}
              searchResults={derived.searchResults}
              systemDark={systemDark}
              flatControlPillClass={flatControlPillClass}
              flatGroupTrackClass={flatGroupTrackClass}
              t={t}
              onCreateDraft={drafts.openCreateDraft}
              onChangeViewMode={setViewMode}
              onOpenSearch={() => setSearchOpen(true)}
              onCloseSearch={() => setSearchOpen(false)}
              onClearAndCloseSearch={() => {
                setSearchQuery('');
                setSearchOpen(false);
              }}
              onChangeSearchQuery={setSearchQuery}
              onSelectDateAndSync={actions.selectDateAndSync}
              onSelectEventId={(eventId) => setSelectedEventId(eventId)}
            />

            <CalendarHeaderBar
              headingDisplay={headingDisplay}
              viewMode={viewMode}
              dayViewLunarSubtitle={dayViewLunarSubtitle}
              lang={lang}
              showHolidays={calendarPrefs.showHolidays}
              yearLegendText={yearLegendText}
              systemDark={systemDark}
              accentRed={accentRed}
              flatControlPillClass={flatControlPillClass}
              prevAriaLabel={prevAriaLabel}
              nextAriaLabel={nextAriaLabel}
              t={t}
              onShiftMain={actions.shiftMain}
              onJumpToday={actions.handleJumpToday}
            />

            {viewMode === 'day' || viewMode === 'week' ? (
              <CalendarTimeAxisView
                activeTimeColumns={derived.activeTimeColumns}
                timeViewAllDayLayout={derived.timeViewAllDayLayout}
                timeGridScrollRef={timeGridScrollRef}
                viewMode={viewMode}
                selectedKey={derived.selectedKey}
                selectedEventId={selectedEventId}
                remindersByDate={derived.remindersByDate}
                gridLineClass={gridLineClass}
                systemDark={systemDark}
                lang={lang}
                accentRed={accentRed}
                nowMinutesOfDay={nowMinutesOfDay}
                t={t}
                getCellOccurrences={derived.getCellOccurrences}
                onHeaderContextMenu={actions.openHeaderContextMenu}
                onSelectDateAndSync={actions.selectDateAndSync}
                onSelectDate={setSelectedDate}
                onSelectEventId={setSelectedEventId}
                onCreateDraft={drafts.openCreateDraft}
                onEditDraft={drafts.openEditDraft}
                onDateCellContextMenu={actions.openDateCellContextMenu}
                onEventContextMenu={actions.openEventContextMenu}
                onCompleteTodo={completeTodo}
                onUncompleteTodo={uncompleteTodo}
              />
            ) : viewMode === 'month' ? (
              <CalendarMonthView
                weekHeadersFull={derived.weekHeadersFull}
                weekStartsOn={derived.weekStartsOn}
                monthWeeks={derived.monthWeeks}
                monthWeekAllDayLayouts={derived.monthWeekAllDayLayouts}
                selectedKey={derived.selectedKey}
                selectedEventId={selectedEventId}
                remindersByDate={derived.remindersByDate}
                gridLineClass={gridLineClass}
                systemDark={systemDark}
                lang={lang}
                accentRed={accentRed}
                t={t}
                getCellOccurrences={derived.getCellOccurrences}
                onWheel={actions.handleMonthWheel}
                onHeaderContextMenu={actions.openHeaderContextMenu}
                onSelectDateAndSync={actions.selectDateAndSync}
                onSelectDate={setSelectedDate}
                onSelectEventId={setSelectedEventId}
                onCreateDraft={drafts.openCreateDraft}
                onEditDraft={drafts.openEditDraft}
                onDateCellContextMenu={actions.openDateCellContextMenu}
                onEventContextMenu={actions.openEventContextMenu}
                onCompleteTodo={completeTodo}
                onUncompleteTodo={uncompleteTodo}
              />
            ) : (
              <CalendarYearView
                yearMonths={derived.yearMonths}
                weekHeadersCompact={derived.weekHeadersCompact}
                selectedKey={derived.selectedKey}
                lang={lang}
                showHolidays={calendarPrefs.showHolidays}
                systemDark={systemDark}
                accentRed={accentRed}
                dateHasActivity={derived.dateHasActivity}
                onSelectMonth={(monthIndex) => {
                  const target = new Date(derived.viewYear, monthIndex, 1);
                  setAnchorDate(target);
                  setMiniYear(derived.viewYear);
                  setMiniMonth(monthIndex);
                  setViewMode('month');
                }}
                onSelectDate={(date) => actions.selectDateAndSync(date)}
                onOpenDay={(date) => actions.selectDateAndSync(date, 'day')}
              />
            )}
          </main>
        </div>
      </div>

      {drafts.eventDraft && popoverPos && (
        <CalendarEventPopover
          popoverRef={popoverRef}
          draftTitleRef={draftTitleRef}
          eventDraft={drafts.eventDraft}
          popoverPos={popoverPos}
          systemDark={systemDark}
          weekStartsOn={derived.weekStartsOn}
          calendars={calendars}
          t={t}
          onChangeDraft={drafts.setEventDraft}
          onSubmit={drafts.closeAndCommitDraft}
          onDiscard={drafts.discardDraft}
          onDeleteEvent={(eventId) => {
            removeCalendarEvent(eventId);
            setSelectedEventId(null);
            drafts.setEventDraft(null);
          }}
        />
      )}

      {drafts.reminderDraft && reminderPopoverPos && (
        <CalendarReminderPopover
          reminderPopoverRef={reminderPopoverRef}
          reminderTitleRef={reminderTitleRef}
          reminderDraft={drafts.reminderDraft}
          reminderPopoverPos={reminderPopoverPos}
          systemDark={systemDark}
          weekStartsOn={derived.weekStartsOn}
          todoLists={todoLists}
          t={t}
          onChangeDraft={drafts.setReminderDraft}
          onSubmit={drafts.closeAndCommitReminderDraft}
          onDiscard={drafts.discardReminderDraft}
        />
      )}

      {contextMenu && (
        <CalendarContextMenu
          contextMenuRef={contextMenuRef}
          contextMenu={contextMenu}
          systemDark={systemDark}
          lang={lang}
          weekStartsOn={derived.weekStartsOn}
          calendars={calendars}
          calendarPrefs={calendarPrefs}
          copiedEvent={drafts.copiedEvent}
          t={t}
          onCloseMenu={() => setContextMenu(null)}
          onCreateEvent={drafts.openCreateDraft}
          onCreateReminder={drafts.openCreateReminderDraft}
          onPasteEvent={drafts.pasteEventAt}
          onEditEvent={(event, anchorRect) => {
            drafts.closeAndCommitDraft();
            setSelectedEventId(event.id);
            drafts.setEventDraft({
              mode: 'edit',
              eventId: event.id,
              title: event.title,
              calendarId: event.calendarId,
              allDay: event.allDay,
              startDate: event.startDate,
              endDate: event.endDate,
              startTime: event.startTime ?? '09:00',
              endTime: event.endTime ?? '10:00',
              repeat: event.repeat ?? 'none',
              notes: event.notes ?? '',
              anchorRect,
            });
          }}
          onCopyEvent={drafts.copyEventToClipboard}
          onCutEvent={drafts.cutEventToClipboard}
          onDeleteEvent={(eventId) => {
            removeCalendarEvent(eventId);
            setSelectedEventId((curr) => (curr === eventId ? null : curr));
          }}
          onStartRenameCalendar={(calendarId, name) => {
            setRenamingCalId(calendarId);
            setRenamingCalValue(name);
          }}
          onUpdateCalendarColor={(calendarId, color) => {
            updateCalendar(calendarId, { color });
          }}
          onRemoveCalendar={removeCalendar}
          onChangeWeekStartsOn={(nextStart) => onUpdate({ weekStartsOn: nextStart })}
          onToggleRemindersLayer={() =>
            updateCalendarPrefs({ showReminders: !calendarPrefs.showReminders })
          }
          onToggleHolidaysLayer={() =>
            updateCalendarPrefs({ showHolidays: !calendarPrefs.showHolidays })
          }
        />
      )}
    </div>
  );
};
