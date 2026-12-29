import React from 'react';
import { CalendarDays, Inbox } from 'lucide-react';
import type { CalendarEvent } from '../../../types';
import type { LocaleMessages } from '../../../i18n';
import type { CalendarViewMode } from './calendarModalUtils';

export interface CalendarInboxUpcomingItem {
  key: string;
  title: string;
  dateKey: string;
  subText: string;
  colorHex: string;
  event?: CalendarEvent;
}

interface CalendarInboxPopoverProps {
  inboxWrapRef: React.RefObject<HTMLDivElement | null>;
  sidebarOpen: boolean;
  inboxOpen: boolean;
  systemDark: boolean;
  flatControlPillClass: string;
  viewMode?: CalendarViewMode;
  inboxUpcomingItems: readonly CalendarInboxUpcomingItem[];
  t: LocaleMessages;
  onToggleSidebar: () => void;
  onToggleInbox: () => void;
  onSelectDateAndSync?: (date: Date, targetView?: CalendarViewMode) => void;
  onSelectEventId?: (eventId: string) => void;
  onCloseInbox?: () => void;
}

export const CalendarInboxPopover: React.FC<CalendarInboxPopoverProps> = ({
  inboxWrapRef,
  sidebarOpen,
  inboxOpen,
  systemDark,
  flatControlPillClass,
  inboxUpcomingItems,
  t,
  onToggleSidebar,
  onToggleInbox,
}) => (
  <div
    ref={inboxWrapRef}
    className={`absolute left-[88px] top-[16px] z-30 transition-transform duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
      sidebarOpen ? 'translate-x-0 sm:translate-x-[68px]' : 'translate-x-0'
    }`}
  >
    <div
      className={`inline-flex h-[28px] items-center rounded-full p-[2px] ${
        sidebarOpen
          ? systemDark
            ? 'bg-white/[0.08]'
            : 'bg-black/[0.055]'
          : flatControlPillClass
      }`}
    >
      <button
        type="button"
        onClick={onToggleSidebar}
        aria-label={t.calendarToggleSidebar}
        aria-expanded={sidebarOpen}
        title={t.calendarToggleSidebar}
        className={`flex h-6 w-7 items-center justify-center rounded-full transition cursor-pointer ${
          sidebarOpen && !inboxOpen
            ? systemDark
              ? 'bg-white/[0.16]'
              : 'bg-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
            : systemDark
            ? 'hover:bg-white/[0.12]'
            : 'hover:bg-black/[0.07]'
        }`}
      >
        <CalendarDays className="h-[14px] w-[14px] opacity-80" />
      </button>
      <button
        type="button"
        onClick={onToggleInbox}
        aria-label={t.calendarInboxTitle}
        title={t.calendarInboxTitle}
        className={`relative flex h-6 w-7 items-center justify-center rounded-full transition cursor-pointer ${
          sidebarOpen && inboxOpen
            ? systemDark
              ? 'bg-white/[0.16]'
              : 'bg-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
            : systemDark
            ? 'hover:bg-white/[0.12]'
            : 'hover:bg-black/[0.07]'
        }`}
      >
        <Inbox className="h-[14px] w-[14px] opacity-80" />
        {inboxUpcomingItems.length > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-[5px] top-[5px] h-1.5 w-1.5 rounded-full bg-[#ff3b30]"
          />
        )}
      </button>
    </div>
  </div>
);
