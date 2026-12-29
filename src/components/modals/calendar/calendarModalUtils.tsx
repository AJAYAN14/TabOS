import React from 'react';
import type {
  CalendarAttachment,
  CalendarEvent,
  CalendarRepeat,
  TodoItem,
  TodoPriority,
} from '../../../types';
import {
  parseCalendarDateKey,
  type CalendarCell,
} from '../../../engine/calendar';
import { getViewportVminPx } from '../../../hooks/useSquircle';

export type CalendarViewMode = 'day' | 'week' | 'month' | 'year';

export const HOUR_ROW_PX = 48;
export const HOURS_24 = Array.from({ length: 24 }, (_, i) => i);
export const MONTH_ALLDAY_MAX_LANES = 2;
export const MONTH_ALLDAY_LANE_H = 19;

export const ZH_MONTH_NAMES = [
  '一月',
  '二月',
  '三月',
  '四月',
  '五月',
  '六月',
  '七月',
  '八月',
  '九月',
  '十月',
  '十一月',
  '十二月',
] as const;

export const getWindowSquircleRadius = () => getViewportVminPx(2.4);

export interface EventDraftState {
  mode: 'create' | 'edit';
  eventId?: string;
  title: string;
  calendarId: string;
  allDay: boolean;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  repeat: CalendarRepeat;
  location?: string;
  url?: string;
  attachments?: CalendarAttachment[];
  travelTimeMinutes?: number;
  alertMinutes?: number | null;
  timeExpanded?: boolean;
  notesExpanded?: boolean;
  notes: string;
  anchorRect: { left: number; top: number; right: number; bottom: number } | null;
}

export interface ReminderDraftState {
  mode?: 'create' | 'edit';
  todoId?: string;
  title: string;
  notes: string;
  listId: string;
  hasDate?: boolean;
  dueDate: string;
  hasTime: boolean;
  dueTime: string;
  repeat?: CalendarRepeat;
  priority?: TodoPriority;
  anchorRect: { left: number; top: number; right: number; bottom: number } | null;
}

export interface ClipboardEventPayload {
  title: string;
  calendarId: string;
  allDay: boolean;
  spanDays: number;
  startTime?: string;
  endTime?: string;
  durationMinutes: number;
  repeat?: CalendarRepeat;
  notes?: string;
}

export type CalendarContextMenuState =
  | {
      kind: 'calendar-group';
      calendarId: string;
      x: number;
      y: number;
    }
  | {
      kind: 'sidebar-blank';
      x: number;
      y: number;
    }
  | {
      kind: 'week-header';
      x: number;
      y: number;
    }
  | {
      kind: 'date-cell';
      date: Date;
      allDay: boolean;
      startMinutes: number;
      anchorRect: { left: number; top: number; right: number; bottom: number };
      x: number;
      y: number;
    }
  | {
      kind: 'event-item';
      event: CalendarEvent;
      anchorRect: { left: number; top: number; right: number; bottom: number };
      x: number;
      y: number;
    }
  | {
      kind: 'reminder-item';
      reminder: ProjectedReminder;
      anchorRect: { left: number; top: number; right: number; bottom: number };
      x: number;
      y: number;
    };

export interface ProjectedReminder {
  item: TodoItem;
  completed: boolean;
  dateKey: string;
  minutes: number | null;
}

export function diffCalendarDateKeys(startKey: string, endKey: string): number {
  const s = parseCalendarDateKey(startKey);
  const e = parseCalendarDateKey(endKey);
  if (!s || !e) return 0;
  const sUtc = Date.UTC(s.getFullYear(), s.getMonth(), s.getDate());
  const eUtc = Date.UTC(e.getFullYear(), e.getMonth(), e.getDate());
  return Math.max(0, Math.round((eUtc - sUtc) / 86_400_000));
}

export function formatEnDayLabel(cell: CalendarCell): string {
  if (cell.day === 1) {
    const shortMonth = new Date(2026, cell.month, 1).toLocaleDateString('en-US', {
      month: 'short',
    });
    return `1 ${shortMonth}.`;
  }
  return String(cell.day);
}

export function computeAnchoredPosition(
  anchor: { left: number; top: number; right: number; bottom: number } | null,
  panelW: number,
  panelH: number
): { left: number; top: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pad = 12;
  const gap = 10;

  if (!anchor) {
    return {
      left: Math.max(pad, Math.round((vw - panelW) / 2)),
      top: Math.max(pad, Math.round((vh - panelH) / 2)),
    };
  }

  let left: number;
  let top = anchor.top + (anchor.bottom - anchor.top) / 2 - panelH / 2;

  if (vw - anchor.right - pad >= panelW + gap) {
    left = anchor.right + gap;
  } else if (anchor.left - pad >= panelW + gap) {
    left = anchor.left - panelW - gap;
  } else {
    left = anchor.left + (anchor.right - anchor.left) / 2 - panelW / 2;
    if (vh - anchor.bottom - pad >= panelH + gap) {
      top = anchor.bottom + gap;
    } else if (anchor.top - pad >= panelH + gap) {
      top = anchor.top - panelH - gap;
    }
  }

  return {
    left: Math.round(Math.max(pad, Math.min(left, vw - panelW - pad))),
    top: Math.round(Math.max(pad, Math.min(top, vh - panelH - pad))),
  };
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const PurpleStarIcon: React.FC<{ isDark: boolean }> = ({ isDark }) => (
  <span
    aria-hidden="true"
    style={{ backgroundColor: isDark ? '#bf5af2' : '#af52de' }}
    className="inline-flex h-[13px] w-[13px] shrink-0 items-center justify-center rounded-full"
  >
    <svg viewBox="0 0 16 16" fill="currentColor" className="h-[8.5px] w-[8.5px] text-white">
      <path d="M8 2.1l1.76 3.57 3.94.57-2.85 2.78.67 3.92L8 11.09l-3.52 1.85.67-3.92L2.3 6.24l3.94-.57L8 2.1z" />
    </svg>
  </span>
);

export const SubscriptionWavesIcon: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 14 14"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.35"
    strokeLinecap="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M4.2 9.4a3.4 3.4 0 0 0 0-4.8" />
    <path d="M6.8 11a5.8 5.8 0 0 0 0-8" />
    <path d="M9.4 12.5a8.2 8.2 0 0 0 0-11" />
  </svg>
);
