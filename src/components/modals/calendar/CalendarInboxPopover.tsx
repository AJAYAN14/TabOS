import React from 'react';
import { CalendarDays, Inbox } from 'lucide-react';
import type { CalendarEvent } from '../../../types';
import { parseCalendarDateKey } from '../../../engine/calendar';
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
  viewMode: CalendarViewMode;
  inboxUpcomingItems: readonly CalendarInboxUpcomingItem[];
  t: LocaleMessages;
  onToggleSidebar: () => void;
  onToggleInbox: () => void;
  onSelectDateAndSync: (date: Date, targetView?: CalendarViewMode) => void;
  onSelectEventId: (eventId: string) => void;
  onCloseInbox: () => void;
}

export const CalendarInboxPopover: React.FC<CalendarInboxPopoverProps> = ({
  inboxWrapRef,
  sidebarOpen,
  inboxOpen,
  systemDark,
  flatControlPillClass,
  viewMode,
  inboxUpcomingItems,
  t,
  onToggleSidebar,
  onToggleInbox,
  onSelectDateAndSync,
  onSelectEventId,
  onCloseInbox,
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
          systemDark ? 'hover:bg-white/[0.12]' : 'hover:bg-black/[0.07]'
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
          inboxOpen
            ? systemDark
              ? 'bg-white/[0.18]'
              : 'bg-black/[0.1]'
            : systemDark
            ? 'hover:bg-white/[0.12]'
            : 'hover:bg-black/[0.07]'
        }`}
      >
        <Inbox className="h-[14px] w-[14px] opacity-80" />
        {inboxUpcomingItems.length > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-[5px] top-[5px] h-1.5 w-1.5 rounded-full bg-[#007aff]"
          />
        )}
      </button>
    </div>

    {inboxOpen && (
      <div
        className={`absolute left-0 top-9 z-50 w-[256px] max-h-[290px] overflow-y-auto rounded-[14px] border p-2 backdrop-blur-2xl select-none ${
          systemDark
            ? 'bg-[#28282c]/96 border-white/[0.14] shadow-[0_18px_40px_rgba(0,0,0,0.52)]'
            : 'bg-white/98 border-black/[0.08] shadow-[0_16px_38px_rgba(15,23,42,0.16)]'
        }`}
      >
        <div
          className={`px-2 pb-1.5 text-[11.5px] font-semibold ${
            systemDark ? 'text-white/55' : 'text-[#6e6e73]'
          }`}
        >
          {t.calendarInboxTitle}
        </div>
        {inboxUpcomingItems.length === 0 ? (
          <div
            className={`px-2 py-5 text-center text-[12px] ${
              systemDark ? 'text-white/42' : 'text-[#8e8e93]'
            }`}
          >
            {t.calendarInboxEmpty}
          </div>
        ) : (
          <div className="space-y-0.5">
            {inboxUpcomingItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  const d = parseCalendarDateKey(item.dateKey);
                  if (d) {
                    onSelectDateAndSync(d, viewMode === 'year' ? 'month' : undefined);
                  }
                  if (item.event) {
                    onSelectEventId(item.event.id);
                  }
                  onCloseInbox();
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2 py-1.5 text-left transition-colors cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.045]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: item.colorHex }}
                  />
                  <span className="truncate text-[12px] font-medium">
                    {item.title}
                  </span>
                </div>
                <span
                  className={`shrink-0 text-[10.5px] tabular-nums ${
                    systemDark ? 'text-white/45' : 'text-[#8e8e93]'
                  }`}
                >
                  {item.dateKey.slice(5)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    )}
  </div>
);
