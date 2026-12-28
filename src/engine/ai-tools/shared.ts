import type { CountdownMode, CountdownRepeat } from '../../types';
import { PRESET_SITES, getRandomBookmarkColor } from '../../data/presets';
import { normalizeUrl } from '../../platform/browser';
import { getLocalDateKey } from '../todo';
import { resolveEffectiveCountdownDate } from '../smartRotate';
import type { AiProposedAction, CountdownWidgetRef } from './types';

const WEBP_BOOKMARK_ICONS = new Set([
  'gemini',
  'chatgpt',
  'zhipuai',
  'github',
  'x',
  'gmail',
  'douyin',
  'supabase',
  'vqq',
  'iqiyi',
]);

export function resolvePresetBookmarkIconSrc(icon?: string): string | undefined {
  if (!icon) return icon;
  const match = icon.match(/^(\.?\/static\/images\/bookmarks\/)([a-z0-9-]+)\.svg$/i);
  if (match && WEBP_BOOKMARK_ICONS.has(match[2].toLowerCase())) {
    return `${match[1]}${match[2]}.webp`;
  }
  return icon;
}

export interface PresetBookmarkMatch {
  matched: boolean;
  icon?: string;
  iconBg?: string;
  background: string;
  matchedTitle?: string;
}

/**
 * 按规范化域名（忽略 www.）与路径前缀匹配内置书签图标元数据。
 */
export function matchPresetBookmarkMeta(rawUrl: string): PresetBookmarkMatch {
  try {
    const parsed = new URL(normalizeUrl(rawUrl));
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '').toLowerCase();

    let bestSite: (typeof PRESET_SITES)[number] | null = null;
    let bestScore = -1;

    for (const site of PRESET_SITES) {
      let siteParsed: URL;
      try {
        siteParsed = new URL(site.url);
      } catch {
        continue;
      }
      const siteHost = siteParsed.hostname.toLowerCase().replace(/^www\./, '');
      if (siteHost !== host) continue;

      const sitePath = siteParsed.pathname.replace(/\/+$/, '').toLowerCase();
      let score = 0;
      if (!sitePath) {
        score = path ? 1 : 2;
      } else if (path === sitePath) {
        score = 100 + sitePath.length;
      } else if (path.startsWith(`${sitePath}/`)) {
        score = 50 + sitePath.length;
      }

      if (score > bestScore) {
        bestScore = score;
        bestSite = site;
      }
    }

    if (bestSite) {
      return {
        matched: true,
        icon: bestSite.icon,
        iconBg: bestSite.iconBg,
        background: bestSite.background,
        matchedTitle: bestSite.title,
      };
    }
  } catch {
    // 忽略非法 URL
  }

  return {
    matched: false,
    background: getRandomBookmarkColor(),
  };
}

export function isDeleteProposedAction(action: AiProposedAction): boolean {
  return (
    action.kind === 'delete_todo' ||
    action.kind === 'delete_todo_list' ||
    action.kind === 'delete_todo_history' ||
    action.kind === 'clear_todo_history' ||
    action.kind === 'delete_habit' ||
    action.kind === 'delete_note' ||
    action.kind === 'delete_calendar_event' ||
    action.kind === 'delete_countdown' ||
    action.kind === 'delete_bookmark' ||
    action.kind === 'remove_weather_city' ||
    action.kind === 'trash_email' ||
    action.kind === 'batch_trash_emails'
  );
}

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function makeActionId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function formatDateOffset(base: Date, offsetDays: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
  return getLocalDateKey(d);
}

export function getWeekdayZh(date: Date): string {
  const labels = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return labels[date.getDay()];
}

export function computeCountdownDaysLeft(targetDateStr: string | undefined, now: Date): number | null {
  if (!targetDateStr || !DATE_RE.test(targetDateStr)) return null;
  const parts = targetDateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  target.setHours(0, 0, 0, 0);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export interface ExpandedCountdownEntry {
  entryKey: string;
  refId: string;
  title: string;
  mode: CountdownMode;
  inStack: boolean;
  targetDate: string | null;
  repeat: CountdownRepeat;
  daysLeft: number | null;
  durationSec: number | null;
  accentColor: string;
}

export function expandCountdownEntries(
  countdowns: readonly CountdownWidgetRef[],
  now: Date
): ExpandedCountdownEntry[] {
  const entries: ExpandedCountdownEntry[] = [];
  for (const c of countdowns) {
    const inStack = typeof c.stackIndex === 'number';
    if (c.data.mode !== 'date') {
      const fallbackTitle = c.data.mode === 'stopwatch' ? '秒表计时' : '专注倒计时';
      entries.push({
        entryKey: c.refId,
        refId: c.refId,
        title: (c.data.title || '').trim() || fallbackTitle,
        mode: c.data.mode,
        inStack,
        targetDate: null,
        repeat: 'none',
        daysLeft: null,
        durationSec: Math.max(60, c.data.durationSec ?? 1500),
        accentColor: c.data.accentColor,
      });
      continue;
    }

    if (Array.isArray(c.data.dates) && c.data.dates.length > 0) {
      c.data.dates.forEach((item, idx) => {
        const repeat: CountdownRepeat = item.repeat === 'yearly' ? 'yearly' : 'none';
        const effective = resolveEffectiveCountdownDate(item.targetDate, repeat, now);
        entries.push({
          entryKey: `${c.refId}:${item.id || idx}`,
          refId: c.refId,
          title: (item.title || c.data.title || '').trim() || '目标倒计时',
          mode: 'date',
          inStack,
          targetDate: effective ?? item.targetDate ?? null,
          repeat,
          daysLeft: computeCountdownDaysLeft(effective, now),
          durationSec: null,
          accentColor: item.accentColor || c.data.accentColor,
        });
      });
      continue;
    }

    const repeat: CountdownRepeat = c.data.repeat === 'yearly' ? 'yearly' : 'none';
    const effective = resolveEffectiveCountdownDate(c.data.targetDate, repeat, now);
    entries.push({
      entryKey: c.refId,
      refId: c.refId,
      title: (c.data.title || '').trim() || '目标倒计时',
      mode: 'date',
      inStack,
      targetDate: effective ?? c.data.targetDate ?? null,
      repeat,
      daysLeft: computeCountdownDaysLeft(effective, now),
      durationSec: null,
      accentColor: c.data.accentColor,
    });
  }
  return entries;
}

export function resolveCountdownRef(
  countdowns: readonly CountdownWidgetRef[],
  rawRefId: string,
  rawTitle: string
): CountdownWidgetRef | undefined {
  if (rawRefId) {
    const byId = countdowns.find((c) => c.refId === rawRefId || c.itemId === rawRefId);
    if (byId) return byId;
  }
  const lower = rawTitle.trim().toLowerCase();
  if (lower) {
    const exact = countdowns.find(
      (c) =>
        (c.data.title || '').trim().toLowerCase() === lower ||
        (c.data.dates ?? []).some((d) => (d.title || '').trim().toLowerCase() === lower)
    );
    if (exact) return exact;
    const partial = countdowns.find(
      (c) =>
        (c.data.title || '').toLowerCase().includes(lower) ||
        (c.data.dates ?? []).some((d) => (d.title || '').toLowerCase().includes(lower))
    );
    if (partial) return partial;
  }
  return undefined;
}

export function normalizeHexColor(raw: unknown, fallback = '#007aff'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

export function normalizeDateString(raw: unknown, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (DATE_RE.test(trimmed)) return trimmed;
  return fallback;
}

export function normalizeTimeString(raw: unknown, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (TIME_RE.test(trimmed)) return trimmed;
  const shortMatch = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (shortMatch) {
    const h = Number(shortMatch[1]);
    const m = Number(shortMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  return fallback;
}

const EMOJI_SEQUENCE_RE =
  /(?:[\u{1F1E6}-\u{1F1FF}]{2})|(?:[\u00A9\u00AE\u2122]\uFE0F)|(?:(?![\u00A9\u00AE\u2122])\p{Extended_Pictographic}(?:[\uFE0E\uFE0F]|\p{Emoji_Modifier})*(?:[\u{E0020}-\u{E007F}]+)?(?:\u200D\p{Extended_Pictographic}(?:[\uFE0E\uFE0F]|\p{Emoji_Modifier})*)*)|(?:\uFE0F?\u20E3)/gu;

/**
 * 剥离文本中的 emoji 序列，同时保留数字、#、*、未带变体选择符的 ©/®/™ 以及多行换行结构。
 */
export function stripEmojiFromText(text: string): string {
  return text
    .replace(EMOJI_SEQUENCE_RE, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .trim();
}

export function addOneHour(timeStr: string): string {
  if (!TIME_RE.test(timeStr)) return '10:00';
  const [hStr, mStr] = timeStr.split(':');
  const nextH = Math.min(23, Number(hStr) + 1);
  return `${String(nextH).padStart(2, '0')}:${mStr}`;
}

export function safeParseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // 忽略解析异常
  }
  return {};
}
