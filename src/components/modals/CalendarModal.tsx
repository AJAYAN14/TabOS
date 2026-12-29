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
  addDaysToDate,
  normalizeSubscriptionUrl,
  parseCalendarDateKey,
  parseICSContent,
  parseQuickEventInput,
  toDateKey,
} from '../../engine/calendar';
import {
  computeAnchoredPosition,
  getWindowSquircleRadius,
  type CalendarContextMenuState,
  type CalendarViewMode,
} from './calendar/calendarModalUtils';
import {
  getCalendarHeadingDisplay,
  getDayViewLunarSubtitle,
  getDayViewWeekdayText,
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
import { CalendarQuickAddPopover } from './calendar/CalendarQuickAddPopover';
import { CalendarInspectorPanel } from './calendar/CalendarInspectorPanel';
import type { SelectedHolidayInfo } from './calendar/CalendarAllDaySpanBar';
import { CalendarInfoPopover } from './calendar/CalendarInfoPopover';
import { CalendarSubscribePopover } from './calendar/CalendarSubscribePopover';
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
  const updateTodo = useAppStore((s) => s.updateTodo);
  const completeTodo = useAppStore((s) => s.completeTodo);
  const uncompleteTodo = useAppStore((s) => s.uncompleteTodo);
  const removeTodo = useAppStore((s) => s.removeTodo);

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
  const [selectedHoliday, setSelectedHoliday] = useState<SelectedHolidayInfo | null>(null);

  const [renamingCalId, setRenamingCalId] = useState<string | null>(null);
  const [renamingCalValue, setRenamingCalValue] = useState('');

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [contextMenu, setContextMenu] = useState<CalendarContextMenuState | null>(null);
  const [icsNotice, setIcsNotice] = useState('');
  const [quickAddAnchor, setQuickAddAnchor] = useState<{
    left: number;
    top: number;
    right: number;
    bottom: number;
  } | null>(null);
  const [calendarInfoId, setCalendarInfoId] = useState<string | null>(null);
  const [subscribeOpen, setSubscribeOpen] = useState(false);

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
    updateTodo,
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
    onAddNotifications: (items) => {
      const now = Date.now();
      const existing = calendarPrefs.notifications ?? [];
      const next = [
        ...items.map((item, idx) => ({
          ...item,
          id: `cal-notif-${now}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
          status: 'pending' as const,
          createdAt: now,
        })),
        ...existing,
      ];
      updateCalendarPrefs({ notifications: next });
    },
  });

  const {
    isDormantMinimized,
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

  if ((!open && !minimized) || !data) return null;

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

  const dayViewWeekdayText = getDayViewWeekdayText(anchorDate, lang);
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
    ? 'bg-white/[0.08] hover:bg-white/[0.14] text-white/92 ring-1 ring-inset ring-white/[0.12] shadow-[0_1px_3px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-md'
    : 'bg-white/90 hover:bg-black/[0.04] text-[#1d1d1f] ring-1 ring-inset ring-black/[0.07] shadow-[0_1px_4px_rgba(0,0,0,0.06),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-md';

  const flatGroupTrackClass = systemDark
    ? 'bg-white/[0.07] text-white/92 ring-1 ring-inset ring-white/[0.12] shadow-[0_1px_4px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-md'
    : 'bg-white/90 text-[#1d1d1f] ring-1 ring-inset ring-black/[0.07] shadow-[0_1px_4px_rgba(0,0,0,0.06),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-md';

  const gridLineClass = systemDark ? 'border-white/[0.08]' : 'border-[#e6e6ea]';
  const sidebarMotionClass =
    'transition-[width,max-height,padding,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';

  const nowMinutesOfDay = nowTick.getHours() * 60 + nowTick.getMinutes();

  const handleSubscribeCalendar = async (
    rawUrl: string,
    customName: string
  ): Promise<string | null> => {
    const normalizedUrl = normalizeSubscriptionUrl(rawUrl);
    if (!normalizedUrl) {
      return t.calendarSubscriptionInvalidUrl;
    }
    try {
      const resp = await fetch(normalizedUrl);
      if (!resp.ok) {
        return t.calendarSubscriptionCorsError;
      }
      const text = await resp.text();
      const calName =
        customName.trim() ||
        (() => {
          try {
            return new URL(normalizedUrl).hostname;
          } catch {
            return t.calendarNewSubscription;
          }
        })();
      const newCalId = addCalendar(calName);
      if (!newCalId) return t.calendarImportEmpty;
      updateCalendar(newCalId, {
        isSubscription: true,
        subscriptionUrl: normalizedUrl,
        lastSyncedAt: Date.now(),
      });
      const parsed = parseICSContent(text, newCalId);
      if (parsed.length > 0) {
        importCalendarEvents(parsed);
        actions.showNotice(`${parsed.length}${t.calendarImportedCountSuffix}`);
      } else {
        actions.showNotice(t.calendarSubscriptionAdded);
      }
      return null;
    } catch {
      return t.calendarSubscriptionCorsError;
    }
  };

  const handleRefreshSubscriptions = async () => {
    const subs = calendars.filter((c) => c.isSubscription && c.subscriptionUrl);
    if (subs.length === 0) return;
    let totalImported = 0;
    let failed = false;
    for (const sub of subs) {
      try {
        const resp = await fetch(sub.subscriptionUrl!);
        if (!resp.ok) {
          failed = true;
          continue;
        }
        const text = await resp.text();
        const existing = calendarEvents.filter((ev) => ev.calendarId === sub.id);
        for (const ev of existing) {
          removeCalendarEvent(ev.id);
        }
        const parsed = parseICSContent(text, sub.id);
        if (parsed.length > 0) {
          totalImported += importCalendarEvents(parsed);
        }
        updateCalendar(sub.id, { lastSyncedAt: Date.now() });
      } catch {
        failed = true;
      }
    }
    actions.showNotice(
      failed
        ? t.calendarSubscriptionCorsError
        : `${t.calendarSubscriptionRefreshed} (${totalImported})`
    );
  };

  const handleQuickEventSubmit = (rawText: string) => {
    const parsed = parseQuickEventInput(
      rawText,
      selectedDate,
      calendarPrefs.defaultDurationMinutes ?? 60
    );
    if (!parsed) return;
    const newId = addCalendarEvent({
      calendarId: derived.defaultWritableCalendarId,
      title: parsed.title,
      startDate: parsed.startDate,
      endDate: parsed.endDate,
      allDay: parsed.allDay,
      startTime: parsed.startTime,
      endTime: parsed.endTime,
      repeat: 'none',
      notes: '',
    });
    const d = parseCalendarDateKey(parsed.startDate);
    if (d) {
      actions.selectDateAndSync(d);
    }
    if (newId) setSelectedEventId(newId);
  };

  const handleDuplicateEvent = (ev: (typeof calendarEvents)[number]) => {
    const newId = addCalendarEvent({
      calendarId: ev.calendarId,
      title: ev.title,
      startDate: ev.startDate,
      endDate: ev.endDate,
      allDay: ev.allDay,
      startTime: ev.startTime,
      endTime: ev.endTime,
      repeat: ev.repeat ?? 'none',
      location: ev.location,
      url: ev.url,
      attachments: ev.attachments ? [...ev.attachments] : undefined,
      travelTimeMinutes: ev.travelTimeMinutes,
      alertMinutes: ev.alertMinutes,
      notes: ev.notes ?? '',
    });
    if (newId) setSelectedEventId(newId);
  };

  const handleCreateNewGroup = () => {
    const existing = calendarPrefs.calendarGroups ?? [];
    const name = `${t.calendarNewGroup} ${existing.length + 1}`;
    updateCalendarPrefs({ calendarGroups: [...existing, name] });
  };

  const selectedEventObj = selectedEventId
    ? calendarEvents.find((ev) => ev.id === selectedEventId) ?? null
    : null;
  const calendarInfoObj = calendarInfoId
    ? calendars.find((c) => c.id === calendarInfoId) ?? null
    : null;

  const handleSwitchEventDraftToReminder = () => {
    const curr = drafts.eventDraft;
    if (!curr) return;
    const d = parseCalendarDateKey(curr.startDate) ?? selectedDate;
    drafts.setEventDraft(null);
    drafts.setReminderDraft({
      title: curr.title,
      notes: curr.notes,
      listId: todoLists[0]?.id ?? '',
      hasDate: true,
      dueDate: toDateKey(d),
      hasTime: !curr.allDay,
      dueTime: curr.startTime,
      repeat: curr.repeat,
      priority: 'none',
      anchorRect: curr.anchorRect,
    });
  };

  const handleSwitchReminderDraftToEvent = () => {
    const curr = drafts.reminderDraft;
    if (!curr) return;
    drafts.setReminderDraft(null);
    drafts.setEventDraft({
      mode: 'create',
      title: curr.title,
      calendarId: derived.defaultWritableCalendarId,
      allDay: !curr.hasTime,
      startDate: curr.dueDate,
      endDate: curr.dueDate,
      startTime: curr.dueTime,
      endTime: curr.dueTime,
      repeat: curr.repeat ?? 'none',
      location: '',
      url: '',
      alertMinutes: null,
      timeExpanded: false,
      notes: curr.notes,
      anchorRect: curr.anchorRect,
    });
  };

  const popoverPos =
    viewMode !== 'day' && drafts.eventDraft
      ? computeAnchoredPosition(
          drafts.eventDraft.anchorRect,
          308,
          drafts.eventDraft.timeExpanded ? 430 : 286
        )
      : null;

  const reminderPopoverPos =
    viewMode !== 'day' && drafts.reminderDraft
      ? computeAnchoredPosition(
          drafts.reminderDraft.anchorRect,
          304,
          drafts.reminderDraft.hasTime ? 360 : 332
        )
      : null;

  return (
    <div
      ref={backdropRef}
      aria-hidden={isDormantMinimized || undefined}
      inert={isDormantMinimized ? true : undefined}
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
            unreadCount={derived.inboxPendingItems.length}
            t={t}
            onToggleSidebar={() => {
              if (inboxOpen) {
                setInboxOpen(false);
                setSidebarOpen(true);
              } else {
                setSidebarOpen((v) => !v);
              }
            }}
            onToggleInbox={() => {
              if (!sidebarOpen) {
                setSidebarOpen(true);
                setInboxOpen(true);
              } else {
                setInboxOpen((v) => !v);
              }
            }}
          />

          <CalendarSidebar
            sidebarOpen={sidebarOpen}
            inboxMode={inboxOpen}
            inboxPendingItems={derived.inboxPendingItems}
            inboxRepliedItems={derived.inboxRepliedItems}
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
            highlightedCalendarId={selectedEventObj?.calendarId ?? null}
            highlightHolidaysRow={Boolean(!selectedEventObj && selectedHoliday)}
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
            onOpenSubscribeModal={() => setSubscribeOpen(true)}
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
            onSelectInboxEvent={(date, eventId) => {
              actions.selectDateAndSync(date, viewMode === 'year' ? 'month' : undefined);
              if (eventId) setSelectedEventId(eventId);
            }}
            onRespondNotification={(id, status) => {
              const now = Date.now();
              const next = (calendarPrefs.notifications ?? []).map((n) =>
                n.id === id ? { ...n, status, respondedAt: now } : n
              );
              updateCalendarPrefs({ notifications: next });
            }}
            onClearRepliedNotifications={() => {
              const next = (calendarPrefs.notifications ?? []).filter(
                (n) => n.status === 'pending'
              );
              updateCalendarPrefs({ notifications: next });
            }}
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
              hideSearchButton={viewMode === 'day'}
              flatControlPillClass={flatControlPillClass}
              flatGroupTrackClass={flatGroupTrackClass}
              t={t}
              onCreateDraft={drafts.openCreateDraft}
              onOpenQuickAdd={(rect) => setQuickAddAnchor(rect)}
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
              dayViewWeekdayText={dayViewWeekdayText}
              dayViewLunarSubtitle={dayViewLunarSubtitle}
              hideNavControls={viewMode === 'day'}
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
                selectedHolidayKey={selectedHoliday?.key ?? null}
                eventDraft={drafts.eventDraft}
                remindersByDate={derived.remindersByDate}
                gridLineClass={gridLineClass}
                systemDark={systemDark}
                lang={lang}
                accentRed={accentRed}
                nowMinutesOfDay={nowMinutesOfDay}
                showAllDayEvents={calendarPrefs.showAllDayEvents !== false}
                showTravelTime={calendarPrefs.showTravelTime !== false}
                t={t}
                getCellOccurrences={derived.getCellOccurrences}
                onHeaderContextMenu={actions.openHeaderContextMenu}
                onSelectDateAndSync={actions.selectDateAndSync}
                onSelectDate={setSelectedDate}
                onSelectEventId={(nextId) => {
                  if (nextId === null && viewMode === 'day') {
                    drafts.closeAndCommitDraft();
                    setSelectedHoliday(null);
                  } else if (nextId !== null) {
                    setSelectedHoliday(null);
                  }
                  setSelectedEventId(nextId);
                }}
                onSelectHoliday={(hol) => {
                  if (viewMode === 'day') {
                    drafts.closeAndCommitDraft();
                  }
                  setSelectedEventId(null);
                  setSelectedHoliday(hol);
                }}
                onCreateDraft={drafts.openCreateDraft}
                onEditDraft={drafts.openEditDraft}
                onDateCellContextMenu={actions.openDateCellContextMenu}
                onEventContextMenu={actions.openEventContextMenu}
                onReminderContextMenu={actions.openReminderContextMenu}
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
                onReminderContextMenu={actions.openReminderContextMenu}
                onEditReminder={(rem, anchorEl) => {
                  drafts.closeAndCommitDraft();
                  drafts.closeAndCommitReminderDraft();
                  const r = anchorEl?.getBoundingClientRect();
                  drafts.setReminderDraft({
                    mode: 'edit',
                    todoId: rem.item.id,
                    title: rem.item.title,
                    notes: rem.item.text ?? '',
                    listId: rem.item.listId ?? todoLists[0]?.id ?? '',
                    hasDate: Boolean(rem.item.dueDate),
                    dueDate: rem.item.dueDate ?? toDateKey(selectedDate),
                    hasTime: Boolean(rem.item.dueTime),
                    dueTime: rem.item.dueTime ?? '09:00',
                    repeat: rem.item.repeat ?? 'none',
                    priority: rem.item.priority ?? 'none',
                    anchorRect: r
                      ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
                      : null,
                  });
                }}
                onMoveEventToDate={(eventId, targetDateKey) => {
                  const ev = calendarEvents.find((item) => item.id === eventId);
                  if (!ev || ev.startDate === targetDateKey) return;
                  const s = parseCalendarDateKey(ev.startDate);
                  const e = parseCalendarDateKey(ev.endDate);
                  const targetDate = parseCalendarDateKey(targetDateKey);
                  if (!s || !e || !targetDate) return;
                  const spanDays = Math.max(
                    0,
                    Math.round((e.getTime() - s.getTime()) / 86_400_000)
                  );
                  const nextEndKey = toDateKey(addDaysToDate(targetDate, spanDays));
                  updateCalendarEvent(eventId, {
                    startDate: targetDateKey,
                    endDate: nextEndKey,
                  });
                  setSelectedDate(targetDate);
                  setSelectedEventId(eventId);
                }}
                onCompleteTodo={completeTodo}
                onUncompleteTodo={uncompleteTodo}
              />
            ) : (
              <CalendarYearView
                yearMonths={derived.yearMonths}
                weekHeadersCompact={derived.weekHeadersCompact}
                calendars={calendars}
                remindersByDate={derived.remindersByDate}
                lang={lang}
                showHolidays={calendarPrefs.showHolidays}
                systemDark={systemDark}
                accentRed={accentRed}
                allDayLabel={t.calendarAllDay}
                getCellOccurrences={derived.getCellOccurrences}
                onSelectMonth={(monthIndex) => {
                  const target = new Date(derived.viewYear, monthIndex, 1);
                  setAnchorDate(target);
                  setMiniYear(derived.viewYear);
                  setMiniMonth(monthIndex);
                  setViewMode('month');
                }}
                onSelectDate={(date) => actions.selectDateAndSync(date)}
                onOpenDay={(date) => actions.selectDateAndSync(date, 'day')}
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
                    location: event.location ?? '',
                    url: event.url ?? '',
                    attachments: event.attachments ?? [],
                    travelTimeMinutes: event.travelTimeMinutes,
                    alertMinutes: event.alertMinutes ?? null,
                    timeExpanded: false,
                    notesExpanded: Boolean(
                      event.url || (event.attachments && event.attachments.length > 0)
                    ),
                    notes: event.notes ?? '',
                    anchorRect,
                  });
                }}
              />
            )}
          </main>

          {viewMode === 'day' && (
            <CalendarInspectorPanel
              miniCells={derived.inspectorMiniCells}
              weekHeadersFull={derived.weekHeadersFull}
              weekHeadersCompact={derived.weekHeadersCompact}
              selectedKey={derived.selectedKey}
              selectedEvent={selectedEventObj}
              selectedHoliday={selectedHoliday}
              eventDraft={drafts.eventDraft}
              reminderDraft={drafts.reminderDraft}
              calendars={calendars}
              todoLists={todoLists}
              weekStartsOn={derived.weekStartsOn}
              systemDark={systemDark}
              lang={lang}
              accentRed={accentRed}
              flatControlPillClass={flatControlPillClass}
              prevAriaLabel={prevAriaLabel}
              nextAriaLabel={nextAriaLabel}
              searchBoxRef={searchBoxRef}
              searchInputRef={searchInputRef}
              searchOpen={searchOpen}
              searchQuery={searchQuery}
              searchResults={derived.searchResults}
              draftTitleRef={draftTitleRef}
              reminderTitleRef={reminderTitleRef}
              t={t}
              onShiftMain={actions.shiftMain}
              onJumpToday={actions.handleJumpToday}
              onSelectDate={(date) => {
                setAnchorDate(date);
                setSelectedDate(date);
                setMiniYear(date.getFullYear());
                setMiniMonth(date.getMonth());
              }}
              onSelectDateAndSync={(date) => {
                setAnchorDate(date);
                setSelectedDate(date);
                setMiniYear(date.getFullYear());
                setMiniMonth(date.getMonth());
              }}
              onSelectEventId={setSelectedEventId}
              onOpenSearch={() => setSearchOpen(true)}
              onCloseSearch={() => setSearchOpen(false)}
              onClearAndCloseSearch={() => {
                setSearchQuery('');
                setSearchOpen(false);
              }}
              onChangeSearchQuery={setSearchQuery}
              onChangeEventDraft={drafts.setEventDraft}
              onChangeReminderDraft={drafts.setReminderDraft}
              onSwitchDraftToReminder={handleSwitchEventDraftToReminder}
              onSwitchDraftToEvent={handleSwitchReminderDraftToEvent}
              onSubmitEventDraft={drafts.closeAndCommitDraft}
              onSubmitReminderDraft={drafts.closeAndCommitReminderDraft}
              onDiscardDraft={drafts.discardDraft}
              onUpdateEvent={(id, patch) => updateCalendarEvent(id, patch)}
              onDeleteEvent={(id) => {
                removeCalendarEvent(id);
                setSelectedEventId((curr) => (curr === id ? null : curr));
              }}
              onUnsubscribeCalendar={(calId) => {
                removeCalendar(calId);
                setSelectedEventId(null);
              }}
              onHideHolidaysLayer={() => {
                updateCalendarPrefs({ showHolidays: false });
                setSelectedHoliday(null);
              }}
            />
          )}
        </div>
      </div>

      <CalendarQuickAddPopover
        open={Boolean(quickAddAnchor)}
        anchorRect={quickAddAnchor}
        systemDark={systemDark}
        t={t}
        onClose={() => setQuickAddAnchor(null)}
        onPickNewEvent={() =>
          drafts.openCreateDraft(
            selectedDate,
            viewMode === 'month' || viewMode === 'year',
            9 * 60,
            quickAddAnchor
          )
        }
        onPickNewReminder={() =>
          drafts.openCreateReminderDraft(selectedDate, false, 9 * 60, quickAddAnchor)
        }
        onSubmitQuickEvent={handleQuickEventSubmit}
      />

      <CalendarInfoPopover
        calendar={calendarInfoObj}
        canDelete={calendars.length > 1}
        systemDark={systemDark}
        t={t}
        onClose={() => setCalendarInfoId(null)}
        onUpdate={(id, patch) => updateCalendar(id, patch)}
        onDelete={(id) => removeCalendar(id)}
      />

      <CalendarSubscribePopover
        open={subscribeOpen}
        systemDark={systemDark}
        t={t}
        onClose={() => setSubscribeOpen(false)}
        onSubscribe={handleSubscribeCalendar}
      />

      {drafts.eventDraft && popoverPos && (
        <CalendarEventPopover
          popoverRef={popoverRef}
          draftTitleRef={draftTitleRef}
          eventDraft={drafts.eventDraft}
          popoverPos={popoverPos}
          systemDark={systemDark}
          weekStartsOn={derived.weekStartsOn}
          calendars={calendars}
          lang={lang}
          t={t}
          onChangeDraft={drafts.setEventDraft}
          onSwitchToReminder={handleSwitchEventDraftToReminder}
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
          onSwitchToEvent={handleSwitchReminderDraftToEvent}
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
              location: event.location ?? '',
              url: event.url ?? '',
              attachments: event.attachments ?? [],
              travelTimeMinutes: event.travelTimeMinutes,
              alertMinutes: event.alertMinutes ?? null,
              timeExpanded: false,
              notesExpanded: Boolean(event.url || (event.attachments && event.attachments.length > 0)),
              notes: event.notes ?? '',
              anchorRect,
            });
          }}
          onCopyEvent={drafts.copyEventToClipboard}
          onCutEvent={drafts.cutEventToClipboard}
          onDuplicateEvent={handleDuplicateEvent}
          onMoveEventToCalendar={(eventId, calendarId) => {
            updateCalendarEvent(eventId, { calendarId });
          }}
          onDeleteEvent={(eventId) => {
            removeCalendarEvent(eventId);
            setSelectedEventId((curr) => (curr === eventId ? null : curr));
          }}
          onToggleCompleteReminder={(todoId, nextCompleted) => {
            if (nextCompleted) completeTodo(todoId);
            else uncompleteTodo(todoId);
          }}
          onDeleteReminder={(todoId) => removeTodo(todoId)}
          onOpenCalendarInfo={(calId) => setCalendarInfoId(calId)}
          onCreateNewCalendar={actions.handleCreateNewCalendar}
          onCreateNewGroup={handleCreateNewGroup}
          onRefreshSubscriptions={handleRefreshSubscriptions}
          onStartRenameCalendar={(calendarId, name) => {
            setRenamingCalId(calendarId);
            setRenamingCalValue(name);
          }}
          onUpdateCalendarColor={(calendarId, color) => {
            updateCalendar(calendarId, { color, customColorHex: undefined });
          }}
          onRemoveCalendar={removeCalendar}
          onChangeWeekStartsOn={(nextStart) => onUpdate({ weekStartsOn: nextStart })}
          onToggleRemindersLayer={() =>
            updateCalendarPrefs({ showReminders: !calendarPrefs.showReminders })
          }
          onToggleHolidaysLayer={() =>
            updateCalendarPrefs({ showHolidays: !calendarPrefs.showHolidays })
          }
          onToggleAllDayEvents={() =>
            updateCalendarPrefs({
              showAllDayEvents: calendarPrefs.showAllDayEvents === false,
            })
          }
          onToggleCompletedReminders={() =>
            updateCalendarPrefs({
              showCompletedReminders: calendarPrefs.showCompletedReminders === false,
            })
          }
          onToggleTravelTime={() =>
            updateCalendarPrefs({
              showTravelTime: calendarPrefs.showTravelTime === false,
            })
          }
        />
      )}
    </div>
  );
};
