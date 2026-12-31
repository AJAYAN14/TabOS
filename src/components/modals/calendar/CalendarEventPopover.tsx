import React from 'react';
import { createPortal } from 'react-dom';
import type { CalendarGroup } from '../../../types';
import type { LocaleMessages, SupportedLang } from '../../../i18n';
import { MAC_RED, MAC_RED_DARK, MAC_SYSTEM_FONT } from '../../widgets/widgetTheme';
import type { EventDraftState } from './calendarModalUtils';
import { CalendarEventForm } from './CalendarEventForm';
import { GlassSurface } from '../../ui/GlassSurface';

interface CalendarEventPopoverProps {
  popoverRef: React.RefObject<HTMLDivElement | null>;
  draftTitleRef: React.RefObject<HTMLInputElement | null>;
  eventDraft: EventDraftState;
  popoverPos: { left: number; top: number };
  systemDark: boolean;
  weekStartsOn: 0 | 1;
  calendars: CalendarGroup[];
  lang: SupportedLang;
  t: LocaleMessages;
  onChangeDraft: React.Dispatch<React.SetStateAction<EventDraftState | null>>;
  onSwitchToReminder?: () => void;
  onSubmit: () => void;
  onDiscard: () => void;
  onDeleteEvent: (eventId: string) => void;
}

export const CalendarEventPopover: React.FC<CalendarEventPopoverProps> = ({
  popoverRef,
  draftTitleRef,
  eventDraft,
  popoverPos,
  systemDark,
  weekStartsOn,
  calendars,
  lang,
  t,
  onChangeDraft,
  onSwitchToReminder,
  onSubmit,
  onDiscard,
  onDeleteEvent,
}) => {
  const accentRed = systemDark ? MAC_RED_DARK : MAC_RED;
  const panelWidth = 308;
  const anchor = eventDraft.anchorRect;
  const arrowSide = anchor
    ? popoverPos.left >= anchor.right
      ? 'left'
      : popoverPos.left + panelWidth <= anchor.left
      ? 'right'
      : null
    : null;
  const arrowTop = anchor
    ? Math.max(
        20,
        Math.min(
          180,
          anchor.top + (anchor.bottom - anchor.top) / 2 - popoverPos.top - 6
        )
      )
    : 28;

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={eventDraft.mode === 'create' ? t.calendarNewEvent : t.calendarEditEvent}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        left: `${popoverPos.left}px`,
        top: `${popoverPos.top}px`,
        width: `${panelWidth}px`,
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
        overlay={
          arrowSide ? (
            <span
              aria-hidden="true"
              style={{ top: `${Math.round(arrowTop)}px` }}
              className={`pointer-events-none absolute z-20 h-3 w-3 rotate-45 ${
                arrowSide === 'left'
                  ? '-left-[6.5px] border-l border-b'
                  : '-right-[6.5px] border-r border-t'
              } ${
                systemDark
                  ? 'bg-[#26262a] border-white/[0.14]'
                  : 'bg-white border-black/[0.1]'
              }`}
            />
          ) : undefined
        }
      >
      {eventDraft.mode === 'create' && onSwitchToReminder && (
        <div
          className={`relative mb-2.5 grid grid-cols-2 rounded-full p-[2px] ${
            systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.055]'
          }`}
        >
          <span
            aria-hidden="true"
            style={{
              width: 'calc((100% - 4px) / 2)',
              transform: 'translateX(0%)',
              backgroundColor: accentRed,
            }}
            className="pointer-events-none absolute left-[2px] top-[2px] bottom-[2px] rounded-full transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          />
          <button
            type="button"
            className="relative z-10 rounded-full py-[3px] text-[11.5px] font-semibold text-white cursor-default"
          >
            {t.calendarTabEvent}
          </button>
          <button
            type="button"
            onClick={onSwitchToReminder}
            className={`relative z-10 rounded-full py-[3px] text-[11.5px] font-semibold transition-colors cursor-pointer ${
              systemDark
                ? 'text-white/60 hover:text-white'
                : 'text-[#6c6c70] hover:text-[#1c1c1e]'
            }`}
          >
            {t.calendarTabReminder}
          </button>
        </div>
      )}

      <CalendarEventForm
        draftTitleRef={draftTitleRef}
        eventDraft={eventDraft}
        systemDark={systemDark}
        weekStartsOn={weekStartsOn}
        calendars={calendars}
        lang={lang}
        t={t}
        onChangeDraft={onChangeDraft}
        onSubmit={onSubmit}
        onDiscard={onDiscard}
        onDeleteEvent={onDeleteEvent}
      />
      </GlassSurface>
    </div>,
    document.body
  );
};
