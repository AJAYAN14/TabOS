import type { CountdownDateItem, CountdownMode, CountdownRepeat, CountdownWidgetData } from '../../types';
import { PRESET_SITES, getRandomBookmarkColor } from '../../data/presets';
import { normalizeUrl } from '../../platform/browser';
import { getLocalDateKey } from '../todo';
import { resolveEffectiveCountdownDate } from '../smartRotate';
import type { AiProposedAction, CalculatorWidgetRef, CountdownWidgetRef } from './types';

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
    action.kind === 'batch_delete_todos' ||
    action.kind === 'delete_todo_list' ||
    action.kind === 'delete_todo_history' ||
    action.kind === 'clear_todo_history' ||
    action.kind === 'delete_habit' ||
    action.kind === 'delete_note' ||
    action.kind === 'permanently_delete_note' ||
    action.kind === 'empty_notes_trash' ||
    action.kind === 'delete_note_folder' ||
    action.kind === 'batch_delete_notes' ||
    action.kind === 'delete_calendar_event' ||
    action.kind === 'batch_delete_calendar_events' ||
    action.kind === 'delete_calendar' ||
    action.kind === 'remove_calendar_event_attachment' ||
    (action.kind === 'manage_calendar_groups' && action.payload.operation === 'delete') ||
    action.kind === 'delete_countdown' ||
    action.kind === 'delete_bookmark' ||
    action.kind === 'remove_weather_city' ||
    action.kind === 'remove_world_clock_city' ||
    action.kind === 'batch_remove_world_clock_cities' ||
    action.kind === 'delete_calculator_history' ||
    action.kind === 'batch_delete_calculator_history' ||
    action.kind === 'clear_calculator_history' ||
    action.kind === 'trash_email' ||
    action.kind === 'batch_trash_emails'
  );
}

/**
 * 判定是否为可撤销、无破坏性且无外部网络副作用的日历操作，供可选直执开关放行。
 */
export function isSafeAutoApproveCalendarAction(action: AiProposedAction): boolean {
  switch (action.kind) {
    case 'add_calendar_event':
    case 'update_calendar_event':
    case 'batch_update_calendar_events':
    case 'reschedule_calendar_events':
    case 'plan_time_blocks':
    case 'add_calendar':
    case 'update_calendar':
    case 'update_calendar_prefs':
    case 'update_calendar_widget':
    case 'focus_calendar':
      return true;
    case 'manage_calendar_groups':
      return action.payload.operation !== 'delete';
    default:
      return false;
  }
}

/**
 * 判定是否为可撤销、无破坏性且无外部网络副作用的提醒事项操作，供可选直执开关放行。
 */
export function isSafeAutoApproveTodoAction(action: AiProposedAction): boolean {
  switch (action.kind) {
    case 'add_todo':
    case 'update_todo':
    case 'batch_update_todos':
    case 'batch_complete_todos':
    case 'reschedule_todos':
    case 'complete_todo':
    case 'uncomplete_todo':
    case 'duplicate_todo':
    case 'reorder_todos':
    case 'add_todo_list':
    case 'update_todo_list':
    case 'focus_todo':
    case 'update_todo_widget':
      return true;
    default:
      return false;
  }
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
  dateItemId?: string;
  title: string;
  mode: CountdownMode;
  inStack: boolean;
  desktopDisplay?: 'pinned' | 'carousel' | 'none';
  pinnedRefId?: string;
  targetDate: string | null;
  repeat: CountdownRepeat;
  daysLeft: number | null;
  durationSec: number | null;
  accentColor: string;
}

export function createCountdownDateItemId(): string {
  return `cd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getCountdownDateItemsFromWidget(
  data: CountdownWidgetData
): CountdownDateItem[] {
  if (Array.isArray(data.dates) && data.dates.length > 0) {
    return data.dates.map((item, idx) => ({
      id: item.id || `cd_legacy_${idx}`,
      title: item.title,
      targetDate: item.targetDate || getLocalDateKey(),
      accentColor: item.accentColor || data.accentColor || '#007aff',
      repeat: item.repeat === 'yearly' ? 'yearly' : 'none',
    }));
  }
  return [
    {
      id: 'cd_primary',
      title: (data.title || '').trim() || '目标倒计时',
      targetDate: data.targetDate || getLocalDateKey(),
      accentColor: data.accentColor || '#007aff',
      repeat: data.repeat === 'yearly' ? 'yearly' : 'none',
    },
  ];
}

export function syncCountdownDateItemsPatch(
  dates: CountdownDateItem[]
): Partial<CountdownWidgetData> {
  const primary = dates[0];
  if (!primary) return { dates };
  return {
    dates,
    title: primary.title,
    targetDate: primary.targetDate,
    accentColor: primary.accentColor || '#007aff',
    repeat: primary.repeat === 'yearly' ? 'yearly' : 'none',
  };
}

export function expandCountdownEntries(
  countdowns: readonly CountdownWidgetRef[],
  now: Date,
  globalItems?: readonly CountdownDateItem[]
): ExpandedCountdownEntry[] {
  const entries: ExpandedCountdownEntry[] = [];
  const useGlobalDateItems = Array.isArray(globalItems);

  if (useGlobalDateItems) {
    const carouselWidgets = countdowns.filter(
      (c) => c.data.mode === 'date' && !c.data.pinnedDateId
    );
    for (const item of globalItems) {
      const repeat: CountdownRepeat = item.repeat === 'yearly' ? 'yearly' : 'none';
      const effective = resolveEffectiveCountdownDate(item.targetDate, repeat, now);
      const pinnedWidget = countdowns.find(
        (c) => c.data.mode === 'date' && c.data.pinnedDateId === item.id
      );
      const inCarouselWidget = carouselWidgets.some(
        (c) => !(Array.isArray(c.data.excludedDateIds) && c.data.excludedDateIds.includes(item.id))
      );
      const desktopDisplay: 'pinned' | 'carousel' | 'none' = pinnedWidget
        ? 'pinned'
        : inCarouselWidget
        ? 'carousel'
        : 'none';
      entries.push({
        entryKey: `global:${item.id}`,
        refId: pinnedWidget ? pinnedWidget.refId : `global:${item.id}`,
        dateItemId: item.id,
        title: (item.title || '').trim() || '目标倒计时',
        mode: 'date',
        inStack: Boolean(pinnedWidget && typeof pinnedWidget.stackIndex === 'number'),
        desktopDisplay,
        ...(pinnedWidget ? { pinnedRefId: pinnedWidget.refId } : {}),
        targetDate: effective ?? item.targetDate ?? null,
        repeat,
        daysLeft: computeCountdownDaysLeft(effective, now),
        durationSec: null,
        accentColor: item.accentColor || '#007aff',
      });
    }
  }

  for (const c of countdowns) {
    const inStack = typeof c.stackIndex === 'number';
    if (c.data.mode !== 'date') {
      const fallbackTitle = '专注倒计时';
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

    if (useGlobalDateItems) {
      continue;
    }

    if (Array.isArray(c.data.dates) && c.data.dates.length > 0) {
      c.data.dates.forEach((item, idx) => {
        const repeat: CountdownRepeat = item.repeat === 'yearly' ? 'yearly' : 'none';
        const effective = resolveEffectiveCountdownDate(item.targetDate, repeat, now);
        const dateItemId = item.id || `cd_legacy_${idx}`;
        entries.push({
          entryKey: `${c.refId}:${dateItemId}`,
          refId: c.refId,
          dateItemId,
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
      dateItemId: 'cd_primary',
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

export interface ResolvedCountdownTarget {
  widget: CountdownWidgetRef;
  dateItemId?: string;
  dateItem?: CountdownDateItem;
}

function buildGlobalCountdownTarget(
  item: CountdownDateItem,
  countdowns: readonly CountdownWidgetRef[]
): ResolvedCountdownTarget {
  const pinnedWidget = countdowns.find(
    (c) => c.data.mode === 'date' && c.data.pinnedDateId === item.id
  );
  const widget: CountdownWidgetRef = pinnedWidget ?? {
    refId: `global:${item.id}`,
    screenId: '',
    itemId: '',
    data: {
      type: 'countdown',
      mode: 'date',
      title: item.title,
      targetDate: item.targetDate,
      accentColor: item.accentColor || '#007aff',
      repeat: item.repeat === 'yearly' ? 'yearly' : 'none',
      pinnedDateId: item.id,
    },
  };
  return { widget, dateItemId: item.id, dateItem: item };
}

export function resolveCountdownDateTarget(
  countdowns: readonly CountdownWidgetRef[],
  rawRefId: string,
  rawTitle: string,
  rawDateItemId = '',
  globalItems?: readonly CountdownDateItem[]
): ResolvedCountdownTarget | undefined {
  const useGlobalDateItems = Array.isArray(globalItems);
  const lower = rawTitle.trim().toLowerCase();
  const normalizedRefId = rawRefId.startsWith('global:')
    ? rawRefId.slice('global:'.length).trim()
    : '';

  if (useGlobalDateItems) {
    if (rawDateItemId) {
      const hit = globalItems.find((d) => d.id === rawDateItemId);
      if (hit) return buildGlobalCountdownTarget(hit, countdowns);
    }
    if (normalizedRefId) {
      const hit = globalItems.find((d) => d.id === normalizedRefId);
      if (hit) return buildGlobalCountdownTarget(hit, countdowns);
    }
    if (rawRefId && !normalizedRefId) {
      const pinnedHit = countdowns.find(
        (c) =>
          (c.refId === rawRefId || c.itemId === rawRefId) &&
          c.data.mode === 'date' &&
          Boolean(c.data.pinnedDateId)
      );
      if (pinnedHit?.data.pinnedDateId) {
        const hit = globalItems.find((d) => d.id === pinnedHit.data.pinnedDateId);
        if (hit) return buildGlobalCountdownTarget(hit, countdowns);
      }
      const timerHit = countdowns.find(
        (c) => (c.refId === rawRefId || c.itemId === rawRefId) && c.data.mode !== 'date'
      );
      if (timerHit) return { widget: timerHit };
    }
    if (lower) {
      const exactGlobal = globalItems.find((d) => (d.title || '').trim().toLowerCase() === lower);
      if (exactGlobal) return buildGlobalCountdownTarget(exactGlobal, countdowns);
      const exactTimer = countdowns.find(
        (c) => c.data.mode !== 'date' && (c.data.title || '').trim().toLowerCase() === lower
      );
      if (exactTimer) return { widget: exactTimer };
      const partialGlobal = globalItems.find((d) => (d.title || '').toLowerCase().includes(lower));
      if (partialGlobal) return buildGlobalCountdownTarget(partialGlobal, countdowns);
      const partialTimer = countdowns.find(
        (c) => c.data.mode !== 'date' && (c.data.title || '').toLowerCase().includes(lower)
      );
      if (partialTimer) return { widget: partialTimer };
    }
    return undefined;
  }

  const widgetPool = rawRefId
    ? countdowns.filter((c) => c.refId === rawRefId || c.itemId === rawRefId)
    : countdowns;
  const searchPool = widgetPool.length > 0 ? widgetPool : countdowns;

  if (rawDateItemId) {
    for (const c of searchPool) {
      if (c.data.mode !== 'date') continue;
      const items = getCountdownDateItemsFromWidget(c.data);
      const hit = items.find((d) => d.id === rawDateItemId);
      if (hit) {
        return { widget: c, dateItemId: hit.id, dateItem: hit };
      }
    }
  }

  if (lower) {
    for (const c of searchPool) {
      if (c.data.mode === 'date') {
        const items = getCountdownDateItemsFromWidget(c.data);
        const exact = items.find((d) => (d.title || '').trim().toLowerCase() === lower);
        if (exact) return { widget: c, dateItemId: exact.id, dateItem: exact };
      } else if ((c.data.title || '').trim().toLowerCase() === lower) {
        return { widget: c };
      }
    }
    for (const c of searchPool) {
      if (c.data.mode === 'date') {
        const items = getCountdownDateItemsFromWidget(c.data);
        const partial = items.find((d) => (d.title || '').toLowerCase().includes(lower));
        if (partial) return { widget: c, dateItemId: partial.id, dateItem: partial };
      } else if ((c.data.title || '').toLowerCase().includes(lower)) {
        return { widget: c };
      }
    }
  }

  const fallback = resolveCountdownRef(countdowns, rawRefId, rawTitle);
  if (!fallback) return undefined;
  if (fallback.data.mode === 'date') {
    const items = getCountdownDateItemsFromWidget(fallback.data);
    return { widget: fallback, dateItemId: items[0]?.id, dateItem: items[0] };
  }
  return { widget: fallback };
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

export function resolveCalculatorWidgetTarget(
  widgets: readonly CalculatorWidgetRef[] | undefined,
  rawRefId: string
): CalculatorWidgetRef | undefined {
  const list = widgets ?? [];
  if (list.length === 0) return undefined;
  const trimmed = rawRefId.trim();
  if (trimmed) {
    const exact = list.find((w) => w.refId === trimmed || w.itemId === trimmed);
    if (exact) return exact;
  }
  return list[0];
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
