import type React from 'react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { CalendarEvent } from '../../../types';
import { isInsideMacPickerLayer } from '../../ui/MacPickers';
import {
  HOUR_ROW_PX,
  type CalendarContextMenuState,
  type CalendarViewMode,
  type ClipboardEventPayload,
  type EventDraftState,
  type ReminderDraftState,
} from './calendarModalUtils';

interface UseCalendarEffectsParams {
  open: boolean;
  minimized?: boolean;
  skipEnterAnimation?: boolean;
  hiddenForGenieRef?: React.MutableRefObject<boolean>;
  savedTimeScrollTopRef?: React.MutableRefObject<number | null>;
  viewMode: CalendarViewMode;
  eventDraft: EventDraftState | null;
  reminderDraft: ReminderDraftState | null;
  searchOpen: boolean;
  searchQuery: string;
  contextMenu: CalendarContextMenuState | null;
  inboxOpen: boolean;
  renamingCalId: string | null;
  selectedDate: Date;
  selectedEventId: string | null;
  calendarEvents: CalendarEvent[];
  copiedEvent: ClipboardEventPayload | null;
  plusBtnRef: React.RefObject<HTMLButtonElement | null>;
  inboxWrapRef: React.RefObject<HTMLDivElement | null>;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  searchBoxRef: React.RefObject<HTMLDivElement | null>;
  popoverRef: React.RefObject<HTMLDivElement | null>;
  draftTitleRef: React.RefObject<HTMLInputElement | null>;
  reminderPopoverRef: React.RefObject<HTMLDivElement | null>;
  reminderTitleRef: React.RefObject<HTMLInputElement | null>;
  contextMenuRef: React.RefObject<HTMLDivElement | null>;
  timeGridScrollRef: React.RefObject<HTMLDivElement | null>;
  noticeTimerRef: React.RefObject<number | null>;
  registerModal: () => void;
  unregisterModal: () => void;
  setNowTick: React.Dispatch<React.SetStateAction<Date>>;
  setAnchorDate: React.Dispatch<React.SetStateAction<Date>>;
  setSelectedDate: React.Dispatch<React.SetStateAction<Date>>;
  setMiniYear: React.Dispatch<React.SetStateAction<number>>;
  setMiniMonth: React.Dispatch<React.SetStateAction<number>>;
  setSelectedEventId: React.Dispatch<React.SetStateAction<string | null>>;
  setViewMode: React.Dispatch<React.SetStateAction<CalendarViewMode>>;
  setFullscreen: React.Dispatch<React.SetStateAction<boolean>>;
  setSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setInboxOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setEventDraft: React.Dispatch<React.SetStateAction<EventDraftState | null>>;
  setReminderDraft: React.Dispatch<React.SetStateAction<ReminderDraftState | null>>;
  setContextMenu: React.Dispatch<React.SetStateAction<CalendarContextMenuState | null>>;
  setSearchOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  setRenamingCalId: React.Dispatch<React.SetStateAction<string | null>>;
  shiftMain: (delta: number) => void;
  handleJumpToday: () => void;
  copyEventToClipboard: (ev: CalendarEvent) => void;
  cutEventToClipboard: (ev: CalendarEvent) => void;
  pasteEventAt: (targetDate: Date, preferTimed: boolean, startMinutes: number) => void;
  openCreateDraft: (
    targetDate: Date,
    allDay: boolean,
    startMinutes: number,
    anchorElOrRect:
      | HTMLElement
      | { left: number; top: number; right: number; bottom: number }
      | null
  ) => void;
  openEditDraft: (ev: CalendarEvent, anchorEl: HTMLElement | null) => void;
  closeAndCommitDraft: () => void;
  closeAndCommitReminderDraft: () => void;
  discardDraft: () => void;
  discardReminderDraft: () => void;
  removeCalendarEvent: (id: string) => void;
  requestClose: () => void;
}

export function useCalendarEffects({
  open,
  minimized = false,
  skipEnterAnimation = false,
  hiddenForGenieRef,
  savedTimeScrollTopRef,
  viewMode,
  eventDraft,
  reminderDraft,
  searchOpen,
  searchQuery,
  contextMenu,
  inboxOpen,
  renamingCalId,
  selectedDate,
  selectedEventId,
  calendarEvents,
  copiedEvent,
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
  setEventDraft,
  setReminderDraft,
  setContextMenu,
  setSearchOpen,
  setSearchQuery,
  setRenamingCalId,
  shiftMain,
  handleJumpToday,
  copyEventToClipboard,
  cutEventToClipboard,
  pasteEventAt,
  openCreateDraft,
  openEditDraft,
  closeAndCommitDraft,
  closeAndCommitReminderDraft,
  discardDraft,
  discardReminderDraft,
  removeCalendarEvent,
  requestClose,
}: UseCalendarEffectsParams) {
  const minimizedRef = useRef(minimized);
  minimizedRef.current = minimized;
  const skipEnterAnimationRef = useRef(skipEnterAnimation);
  skipEnterAnimationRef.current = skipEnterAnimation;
  const wasMinimizedRef = useRef(false);
  const prevOpenForResetRef = useRef(false);
  const prevOpenForScrollRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasMinimizedRef.current = Boolean(minimizedRef.current);
      prevOpenForResetRef.current = false;
      return;
    }
    if (prevOpenForResetRef.current) return;
    prevOpenForResetRef.current = true;
    const isRestoring =
      wasMinimizedRef.current || Boolean(skipEnterAnimationRef.current);
    if (isRestoring) return;

    const now = new Date();
    setNowTick(now);
    setAnchorDate(now);
    setSelectedDate(now);
    setMiniYear(now.getFullYear());
    setMiniMonth(now.getMonth());
    setSelectedEventId(null);
    setViewMode('month');
    setFullscreen(false);
    setSidebarOpen(true);
    setInboxOpen(false);
    setEventDraft(null);
    setReminderDraft(null);
    setContextMenu(null);
    setSearchOpen(false);
    setSearchQuery('');
    setRenamingCalId(null);
  }, [
    open,
    setAnchorDate,
    setContextMenu,
    setEventDraft,
    setFullscreen,
    setInboxOpen,
    setMiniMonth,
    setMiniYear,
    setNowTick,
    setReminderDraft,
    setRenamingCalId,
    setSearchOpen,
    setSearchQuery,
    setSelectedDate,
    setSelectedEventId,
    setSidebarOpen,
    setViewMode,
  ]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => {
      setNowTick(new Date());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [open, setNowTick]);

  useEffect(() => {
    if (!open) return;
    registerModal();
    return () => {
      unregisterModal();
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, [noticeTimerRef, open, registerModal, unregisterModal]);

  useLayoutEffect(() => {
    if (!open) {
      prevOpenForScrollRef.current = false;
      return;
    }
    const justOpened = !prevOpenForScrollRef.current;
    prevOpenForScrollRef.current = true;
    if (viewMode === 'day' || viewMode === 'week') {
      const el = timeGridScrollRef.current;
      if (el) {
        const isRestoring =
          justOpened &&
          (wasMinimizedRef.current || Boolean(skipEnterAnimationRef.current));
        if (isRestoring && savedTimeScrollTopRef && savedTimeScrollTopRef.current !== null) {
          el.scrollTop = savedTimeScrollTopRef.current;
          savedTimeScrollTopRef.current = null;
        } else {
          el.scrollTop = Math.max(0, 8 * HOUR_ROW_PX - 24);
        }
      }
    }
  }, [open, savedTimeScrollTopRef, timeGridScrollRef, viewMode]);

  useEffect(() => {
    if (eventDraft) {
      requestAnimationFrame(() => {
        draftTitleRef.current?.focus();
        if (eventDraft.mode === 'create') {
          draftTitleRef.current?.select();
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventDraft?.mode, eventDraft?.eventId]);

  useEffect(() => {
    if (reminderDraft) {
      requestAnimationFrame(() => {
        reminderTitleRef.current?.focus();
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminderDraft !== null]);

  useEffect(() => {
    if (searchOpen) {
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }
  }, [searchInputRef, searchOpen]);

  const shiftMainRef = useRef(shiftMain);
  shiftMainRef.current = shiftMain;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape') {
        if (hiddenForGenieRef?.current) return;
        e.stopPropagation();
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (eventDraft) {
          discardDraft();
          return;
        }
        if (reminderDraft) {
          discardReminderDraft();
          return;
        }
        if (inboxOpen) {
          setInboxOpen(false);
          return;
        }
        if (renamingCalId) {
          setRenamingCalId(null);
          return;
        }
        if (searchOpen) {
          setSearchQuery('');
          setSearchOpen(false);
          return;
        }
        requestClose();
        return;
      }

      if (mod && !e.altKey && !e.shiftKey) {
        if (e.key === '1') {
          e.preventDefault();
          setViewMode('day');
          return;
        }
        if (e.key === '2') {
          e.preventDefault();
          setViewMode('week');
          return;
        }
        if (e.key === '3') {
          e.preventDefault();
          setViewMode('month');
          return;
        }
        if (e.key === '4') {
          e.preventDefault();
          setViewMode('year');
          return;
        }
        if (e.key.toLowerCase() === 't') {
          e.preventDefault();
          handleJumpToday();
          return;
        }
        if (e.key.toLowerCase() === 'n') {
          e.preventDefault();
          openCreateDraft(
            selectedDate,
            viewMode === 'month' || viewMode === 'year',
            9 * 60,
            plusBtnRef.current
          );
          return;
        }
        if (e.key.toLowerCase() === 'f') {
          e.preventDefault();
          setSearchOpen(true);
          return;
        }
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (mod && !e.altKey && !e.shiftKey && !eventDraft && !reminderDraft) {
        const lower = e.key.toLowerCase();
        if (lower === 'c' && selectedEventId) {
          const found = calendarEvents.find((ev) => ev.id === selectedEventId);
          if (found) {
            e.preventDefault();
            copyEventToClipboard(found);
            return;
          }
        }
        if (lower === 'x' && selectedEventId) {
          const found = calendarEvents.find((ev) => ev.id === selectedEventId);
          if (found) {
            e.preventDefault();
            cutEventToClipboard(found);
            return;
          }
        }
        if (lower === 'v' && copiedEvent) {
          e.preventDefault();
          pasteEventAt(selectedDate, false, 9 * 60);
          return;
        }
      }

      if (e.key === 'ArrowLeft') {
        shiftMainRef.current(-1);
      } else if (e.key === 'ArrowRight') {
        shiftMainRef.current(1);
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedEventId &&
        !eventDraft &&
        !reminderDraft
      ) {
        e.preventDefault();
        removeCalendarEvent(selectedEventId);
        setSelectedEventId(null);
      } else if (e.key === 'Enter' && selectedEventId && !eventDraft && !reminderDraft) {
        const found = calendarEvents.find((ev) => ev.id === selectedEventId);
        if (found) {
          e.preventDefault();
          openEditDraft(found, plusBtnRef.current);
        }
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    calendarEvents,
    contextMenu,
    copiedEvent,
    copyEventToClipboard,
    cutEventToClipboard,
    discardDraft,
    discardReminderDraft,
    eventDraft,
    handleJumpToday,
    hiddenForGenieRef,
    inboxOpen,
    open,
    openCreateDraft,
    openEditDraft,
    pasteEventAt,
    plusBtnRef,
    reminderDraft,
    removeCalendarEvent,
    renamingCalId,
    requestClose,
    searchOpen,
    selectedDate,
    selectedEventId,
    setContextMenu,
    setInboxOpen,
    setRenamingCalId,
    setSearchOpen,
    setSearchQuery,
    setSelectedEventId,
    setViewMode,
    viewMode,
  ]);

  useEffect(() => {
    if (!contextMenu && !eventDraft && !reminderDraft && !searchOpen && !inboxOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (isInsideMacPickerLayer(e.target)) return;
      const target = e.target as Node | null;
      if (contextMenu && contextMenuRef.current && target && !contextMenuRef.current.contains(target)) {
        setContextMenu(null);
      }
      if (eventDraft && popoverRef.current && target && !popoverRef.current.contains(target)) {
        closeAndCommitDraft();
      }
      if (
        reminderDraft &&
        reminderPopoverRef.current &&
        target &&
        !reminderPopoverRef.current.contains(target)
      ) {
        closeAndCommitReminderDraft();
      }
      if (inboxOpen && inboxWrapRef.current && target && !inboxWrapRef.current.contains(target)) {
        setInboxOpen(false);
      }
      if (
        searchOpen &&
        !searchQuery.trim() &&
        searchBoxRef.current &&
        target &&
        !searchBoxRef.current.contains(target)
      ) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown, true);
    return () => window.removeEventListener('mousedown', onPointerDown, true);
  }, [
    closeAndCommitDraft,
    closeAndCommitReminderDraft,
    contextMenu,
    contextMenuRef,
    eventDraft,
    inboxOpen,
    inboxWrapRef,
    popoverRef,
    reminderDraft,
    reminderPopoverRef,
    searchBoxRef,
    searchOpen,
    searchQuery,
    setContextMenu,
    setInboxOpen,
    setSearchOpen,
  ]);
}
