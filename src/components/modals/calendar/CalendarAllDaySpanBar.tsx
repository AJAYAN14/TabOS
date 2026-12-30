import React from 'react';
import type { CalendarColorId, CalendarEvent } from '../../../types';
import {
  getCalendarColorHex,
  type WeekAllDaySpanSegment,
} from '../../../engine/calendar';
import { PurpleStarIcon, hexWithAlpha } from './calendarModalUtils';

const ALL_DAY_TEXT_COLORS: Record<CalendarColorId, { light: string; dark: string }> = {
  blue: { light: '#004db3', dark: '#70b4ff' },
  red: { light: '#a8150c', dark: '#ff8a80' },
  orange: { light: '#9e4f00', dark: '#ffbe5c' },
  green: { light: '#146c2e', dark: '#75e594' },
  purple: { light: '#641c94', dark: '#e0a3ff' },
  yellow: { light: '#7a5400', dark: '#ffe46b' },
  brown: { light: '#5b462e', dark: '#d4bfa0' },
};

export interface SelectedHolidayInfo {
  key: string;
  title: string;
  startDate: string;
  endDate: string;
  holidayKind?: 'off' | 'work' | 'festival';
}

interface CalendarAllDaySpanBarProps {
  seg: WeekAllDaySpanSegment;
  compact?: boolean;
  systemDark: boolean;
  selectedEventId: string | null;
  selectedHolidayKey?: string | null;
  onSelectEvent: (eventId: string) => void;
  onSelectHoliday?: (holiday: SelectedHolidayInfo) => void;
  onEditEvent: (ev: CalendarEvent, anchorEl: HTMLElement | null) => void;
  onEventContextMenu: (e: React.MouseEvent, ev: CalendarEvent) => void;
  onDragStartEvent?: (ev: CalendarEvent) => void;
  onDragEndEvent?: () => void;
}

export const CalendarAllDaySpanBar: React.FC<CalendarAllDaySpanBarProps> = ({
  seg,
  compact = false,
  systemDark,
  selectedEventId,
  selectedHolidayKey = null,
  onSelectEvent,
  onSelectHoliday,
  onEditEvent,
  onEventContextMenu,
  onDragStartEvent,
  onDragEndEvent,
}) => {
  const isHoliday = seg.source.kind === 'holiday';
  const ev = seg.source.event;
  const isSel = Boolean(ev && selectedEventId === ev.id);

  const leftRoundClass = seg.continuedFromPrev
    ? 'ml-0 rounded-l-none pl-2'
    : 'ml-1 rounded-l-full pl-1';
  const rightRoundClass = seg.continuesAfter
    ? 'mr-0 rounded-r-none pr-1.5'
    : 'mr-1 rounded-r-full pr-2';
  const heightClass = compact ? 'h-[17.5px] text-[11px]' : 'h-[19px] text-[11.5px]';

  if (isHoliday) {
    const isHolSel = selectedHolidayKey === seg.source.id;
    const isWorkday = seg.source.holidayKind === 'work';
    const holidayHex = isWorkday
      ? systemDark
        ? '#8e8e93'
        : '#636366'
      : systemDark
      ? '#bf5af2'
      : '#af52de';
    return (
      <div
        onClick={(e) => {
          if (!onSelectHoliday) return;
          e.stopPropagation();
          onSelectHoliday({
            key: seg.source.id,
            title: seg.source.title,
            startDate: seg.source.startDate,
            endDate: seg.source.endDate,
            holidayKind: seg.source.holidayKind,
          });
        }}
        style={{
          gridColumn: `${seg.startCol + 1} / ${seg.endCol + 2}`,
          gridRow: seg.lane + 1,
          backgroundColor: isHolSel
            ? holidayHex
            : isWorkday
            ? systemDark
              ? 'rgba(142, 142, 147, 0.24)'
              : 'rgba(118, 118, 128, 0.14)'
            : systemDark
            ? 'rgba(191, 90, 242, 0.24)'
            : '#f0cbfe',
          color: isHolSel
            ? '#ffffff'
            : isWorkday
            ? systemDark
              ? '#e5e5ea'
              : '#3a3a3c'
            : systemDark
            ? '#efd4ff'
            : '#58198e',
        }}
        className={`pointer-events-auto flex items-center gap-1 truncate font-semibold leading-none select-none transition-colors ${
          onSelectHoliday ? 'cursor-pointer' : ''
        } ${heightClass} ${leftRoundClass} ${rightRoundClass}`}
      >
        {!seg.continuedFromPrev && (
          isHolSel ? (
            <span
              aria-hidden="true"
              className="h-[7px] w-[7px] shrink-0 rounded-full bg-white"
            />
          ) : isWorkday ? (
            <span
              aria-hidden="true"
              className="h-[6px] w-[6px] shrink-0 rounded-full"
              style={{ backgroundColor: holidayHex }}
            />
          ) : (
            <PurpleStarIcon isDark={systemDark} />
          )
        )}
        <span className="truncate">{seg.source.title}</span>
      </div>
    );
  }

  const colorId = seg.source.color ?? 'blue';
  const hex = getCalendarColorHex(colorId, systemDark);
  const textColor = isSel
    ? '#ffffff'
    : systemDark
    ? ALL_DAY_TEXT_COLORS[colorId].dark
    : ALL_DAY_TEXT_COLORS[colorId].light;
  return (
    <div
      draggable={Boolean(ev && onDragStartEvent)}
      onDragStart={(e) => {
        if (!ev || !onDragStartEvent) return;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', ev.id);
        onDragStartEvent(ev);
      }}
      onDragEnd={() => {
        onDragEndEvent?.();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (ev) onSelectEvent(ev.id);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (ev) onEditEvent(ev, e.currentTarget);
      }}
      onContextMenu={(e) => {
        if (ev) onEventContextMenu(e, ev);
      }}
      style={{
        gridColumn: `${seg.startCol + 1} / ${seg.endCol + 2}`,
        gridRow: seg.lane + 1,
        backgroundColor: isSel ? hex : hexWithAlpha(hex, systemDark ? 0.28 : 0.16),
        color: textColor,
      }}
      className={`pointer-events-auto flex items-center gap-1.5 truncate font-semibold leading-none cursor-pointer transition-colors ${heightClass} ${leftRoundClass} ${rightRoundClass}`}
    >
      {!seg.continuedFromPrev && (
        <span
          aria-hidden="true"
          className="h-[7px] w-[7px] shrink-0 rounded-full"
          style={{ backgroundColor: isSel ? '#ffffff' : hex }}
        />
      )}
      <span className="truncate">{seg.source.title}</span>
    </div>
  );
};
