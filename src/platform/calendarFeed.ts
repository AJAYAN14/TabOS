import type { CalendarEvent, CalendarNotification } from '../types';
import {
  normalizeSubscriptionUrl,
  parseICSContent,
  parseICSInvitations,
} from '../engine/calendar';
import { isExtensionEnv, requestHostOriginPermission } from './browser';

export type CalendarFeedErrorCode =
  | 'invalid_url'
  | 'permission_denied'
  | 'not_ics'
  | 'fetch_failed';

export type CalendarFeedFetchResult =
  | {
      ok: true;
      url: string;
      suggestedName: string;
      events: Omit<CalendarEvent, 'id' | 'createdAt'>[];
      invitations: Omit<CalendarNotification, 'id' | 'createdAt' | 'status'>[];
    }
  | {
      ok: false;
      errorCode: CalendarFeedErrorCode;
      url?: string;
    };

function unescapeCalName(raw: string): string {
  return raw
    .replace(/\\n/gi, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

export function extractCalendarNameFromICS(raw: string): string {
  const unfolded: string[] = [];
  const lines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  for (const line of lines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else {
      unfolded.push(line);
    }
  }
  for (const line of unfolded) {
    const upper = line.toUpperCase();
    if (upper.startsWith('BEGIN:VEVENT')) break;
    if (upper.startsWith('X-WR-CALNAME')) {
      const colonIdx = line.indexOf(':');
      if (colonIdx !== -1) {
        const val = unescapeCalName(line.slice(colonIdx + 1));
        if (val) return val;
      }
    }
  }
  return '';
}

export function isValidICSContent(raw: string): boolean {
  return /(?:^|\r?\n)BEGIN:VCALENDAR\s*(?:\r?\n|$)/i.test(raw);
}

export function getHostnameFallbackName(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'Calendar';
  }
}

export async function fetchAndParseCalendarFeed(
  rawUrl: string,
  targetCalendarId: string,
  options?: {
    requestPermissionIfNeeded?: boolean;
    timeoutMs?: number;
  }
): Promise<CalendarFeedFetchResult> {
  const normalizedUrl = normalizeSubscriptionUrl(rawUrl);
  if (!normalizedUrl) {
    return { ok: false, errorCode: 'invalid_url' };
  }

  if (options?.requestPermissionIfNeeded && isExtensionEnv()) {
    const granted = await requestHostOriginPermission(normalizedUrl);
    if (!granted) {
      return { ok: false, errorCode: 'permission_denied', url: normalizedUrl };
    }
  }

  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? 12_000;
  const timer =
    typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : null;

  try {
    const resp = await fetch(normalizedUrl, { signal: controller.signal });
    if (!resp.ok) {
      return { ok: false, errorCode: 'fetch_failed', url: normalizedUrl };
    }
    const text = await resp.text();
    if (!isValidICSContent(text)) {
      return { ok: false, errorCode: 'not_ics', url: normalizedUrl };
    }
    const events = parseICSContent(text, targetCalendarId);
    const invitations = parseICSInvitations(text);
    const suggestedName =
      extractCalendarNameFromICS(text) || getHostnameFallbackName(normalizedUrl);
    return {
      ok: true,
      url: normalizedUrl,
      suggestedName,
      events,
      invitations,
    };
  } catch {
    return { ok: false, errorCode: 'fetch_failed', url: normalizedUrl };
  } finally {
    if (timer !== null && typeof window !== 'undefined') {
      window.clearTimeout(timer);
    }
  }
}
