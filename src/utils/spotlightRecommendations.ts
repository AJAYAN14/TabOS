import { PRESET_SITES } from '../data/presets';
import { formatDisplayDomain, normalizeUrlForCompare } from '../platform/browser';
import type {
  AppLibraryGroup,
  AppLibraryItem,
  BookmarkData,
  DockItem,
  Screen,
  UsageStatEntry,
  UsageStatsMap,
} from '../types';
import type { LocaleMessages, SupportedLang } from '../i18n';
import type { DesktopSearchResult } from './desktopSearch';

export const SPOTLIGHT_MAX_SUGGESTIONS = 8;
export const SPOTLIGHT_MAX_RECENT_SEARCHES = 4;

const HALF_LIFE_MS = 7 * 24 * 60 * 60 * 1000;
const DECAY_LAMBDA = Math.LN2 / HALF_LIFE_MS;

export function buildUrlUsageKey(url: string): string {
  const norm = normalizeUrlForCompare(url);
  return norm ? `url:${norm}` : `url:${url.trim().toLowerCase()}`;
}

export function buildFolderUsageKey(folderId: string): string {
  return `folder:${folderId}`;
}

export function buildNextUsageStats(
  current: UsageStatsMap | undefined,
  key: string,
  now = Date.now(),
  maxEntries = 300
): UsageStatsMap {
  const trimmedKey = key.trim();
  if (!trimmedKey) return current ?? {};
  const hour = new Date(now).getHours();
  const prev = current?.[trimmedKey];
  const nextBuckets: Record<string, number> = prev?.hourBuckets
    ? { ...prev.hourBuckets }
    : {};
  const hourKey = String(hour);
  nextBuckets[hourKey] = (nextBuckets[hourKey] ?? 0) + 1;

  const nextEntry: UsageStatEntry = {
    count: (prev?.count ?? 0) + 1,
    lastUsedAt: now,
    hourBuckets: nextBuckets,
  };

  const nextMap: UsageStatsMap = {
    ...(current ?? {}),
    [trimmedKey]: nextEntry,
  };

  const keys = Object.keys(nextMap);
  if (keys.length <= maxEntries) {
    return nextMap;
  }

  keys.sort((a, b) => {
    const scoreA = computeFrecencyScore(nextMap[a], now);
    const scoreB = computeFrecencyScore(nextMap[b], now);
    if (scoreA !== scoreB) return scoreB - scoreA;
    return (nextMap[b]?.lastUsedAt ?? 0) - (nextMap[a]?.lastUsedAt ?? 0);
  });

  const pruned: UsageStatsMap = {};
  for (let i = 0; i < maxEntries; i += 1) {
    const k = keys[i];
    pruned[k] = nextMap[k];
  }
  return pruned;
}

export function computeFrecencyScore(
  entry: UsageStatEntry | undefined,
  now = Date.now()
): number {
  if (!entry || entry.count <= 0 || !Number.isFinite(entry.lastUsedAt)) {
    return 0;
  }
  const ageMs = Math.max(0, now - entry.lastUsedAt);
  const recencyWeight = Math.exp(-DECAY_LAMBDA * ageMs);
  const freqScore = Math.log1p(entry.count) + Math.min(entry.count, 10) * 0.12;

  let timeOfDayMultiplier = 1;
  const buckets = entry.hourBuckets;
  if (buckets) {
    const currentHour = new Date(now).getHours();
    let totalHits = 0;
    let windowHits = 0;
    for (const [rawHour, rawHits] of Object.entries(buckets)) {
      const hits = Number(rawHits);
      if (!Number.isFinite(hits) || hits <= 0) continue;
      totalHits += hits;
      const h = Number(rawHour);
      if (!Number.isFinite(h)) continue;
      const rawDiff = Math.abs(h - currentHour);
      const circDiff = Math.min(rawDiff, 24 - rawDiff);
      if (circDiff === 0) {
        windowHits += hits;
      } else if (circDiff === 1) {
        windowHits += hits * 0.6;
      }
    }
    if (totalHits > 0) {
      const share = Math.min(1, windowHits / totalHits);
      timeOfDayMultiplier = 1 + share * 0.45;
    }
  }

  return freqScore * (0.35 + 0.65 * recencyWeight) * timeOfDayMultiplier;
}

export interface SuggestionCandidate {
  key: string;
  order: number;
  score: number;
  result: DesktopSearchResult;
}

export function getSpotlightSuggestions(input: {
  screens: Screen[];
  dock: DockItem[];
  libraryItems: AppLibraryItem[];
  libraryGroups: AppLibraryGroup[];
  usageStats?: UsageStatsMap;
  lang: SupportedLang;
  t: LocaleMessages;
  limit?: number;
  now?: number;
}): DesktopSearchResult[] {
  const {
    screens,
    dock,
    libraryItems,
    usageStats,
    t,
    limit = SPOTLIGHT_MAX_SUGGESTIONS,
    now = Date.now(),
  } = input;

  const candidatesByKey = new Map<string, SuggestionCandidate>();
  let order = 0;

  const register = (key: string, result: DesktopSearchResult) => {
    if (candidatesByKey.has(key)) return;
    candidatesByKey.set(key, {
      key,
      order: order++,
      score: computeFrecencyScore(usageStats?.[key], now),
      result,
    });
  };

  for (const dockItem of dock) {
    const data = dockItem.data;
    if (data.type === 'bookmark') {
      register(buildUrlUsageKey(data.url), {
        id: `sug-dock-${dockItem.id}`,
        kind: 'bookmark',
        title: data.title,
        subtitle: `Dock · ${formatDisplayDomain(data.url)}`,
        itemId: dockItem.id,
        url: data.url,
        bookmark: data,
        icon: data.icon,
        iconBg: data.iconBg,
        background: data.background,
      });
    }
  }

  for (const screen of screens) {
    for (const item of screen.layout) {
      const data = item.data;
      if (data.type === 'bookmark') {
        register(buildUrlUsageKey(data.url), {
          id: `sug-screen-${screen.id}-${item.id}`,
          kind: 'bookmark',
          title: data.title,
          subtitle: `${screen.name} · ${formatDisplayDomain(data.url)}`,
          screenId: screen.id,
          screenName: screen.name,
          itemId: item.id,
          url: data.url,
          bookmark: data,
          icon: data.icon,
          iconBg: data.iconBg,
          background: data.background,
        });
      }
    }
  }

  for (const dockItem of dock) {
    if (dockItem.data.type !== 'folder') continue;
    for (const child of dockItem.data.items) {
      const bm = child.data;
      register(buildUrlUsageKey(bm.url), {
        id: `sug-dock-child-${dockItem.id}-${child.id}`,
        kind: 'bookmark',
        title: bm.title,
        subtitle: `Dock / ${dockItem.data.title} · ${formatDisplayDomain(bm.url)}`,
        itemId: dockItem.id,
        url: bm.url,
        bookmark: bm,
        icon: bm.icon,
        iconBg: bm.iconBg,
        background: bm.background,
        isFolderChild: true,
      });
    }
  }

  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type !== 'folder') continue;
      for (const child of item.data.items) {
        const bm = child.data;
        register(buildUrlUsageKey(bm.url), {
          id: `sug-screen-child-${screen.id}-${item.id}-${child.id}`,
          kind: 'bookmark',
          title: bm.title,
          subtitle: `${screen.name} / ${item.data.title} · ${formatDisplayDomain(bm.url)}`,
          screenId: screen.id,
          screenName: screen.name,
          itemId: item.id,
          url: bm.url,
          bookmark: bm,
          icon: bm.icon,
          iconBg: bm.iconBg,
          background: bm.background,
          isFolderChild: true,
        });
      }
    }
  }

  for (const libItem of libraryItems) {
    register(buildUrlUsageKey(libItem.data.url), {
      id: `sug-lib-${libItem.id}`,
      kind: 'library',
      title: libItem.data.title,
      subtitle: `${t.appLibraryTitle} · ${formatDisplayDomain(libItem.data.url)}`,
      url: libItem.data.url,
      bookmark: libItem.data,
      icon: libItem.data.icon,
      iconBg: libItem.data.iconBg,
      background: libItem.data.background,
      isCustomLibrary: true,
    });
  }

  for (const site of PRESET_SITES) {
    const key = buildUrlUsageKey(site.url);
    if (candidatesByKey.has(key) || !usageStats?.[key]) continue;
    const bookmark: BookmarkData = {
      type: 'bookmark',
      title: site.title,
      url: site.url,
      background: site.background,
      iconBg: site.iconBg || '#ffffff',
      icon: site.icon,
      previewType: 'icon',
    };
    register(key, {
      id: `sug-preset-${site.category}-${site.url}`,
      kind: 'library',
      title: site.title,
      subtitle: `${t.appLibraryTitle} · ${formatDisplayDomain(site.url)}`,
      url: site.url,
      bookmark,
      icon: site.icon,
      iconBg: site.iconBg || '#ffffff',
      background: site.background,
    });
  }

  const all = Array.from(candidatesByKey.values());
  all.sort((a, b) => {
    const aHas = a.score > 0 ? 1 : 0;
    const bHas = b.score > 0 ? 1 : 0;
    if (aHas !== bHas) return bHas - aHas;
    if (aHas && bHas && Math.abs(b.score - a.score) > 1e-6) {
      return b.score - a.score;
    }
    return a.order - b.order;
  });

  return all.slice(0, limit).map((c) => c.result);
}

/**
 * 安全的递归下降算术求值器（仅支持基础运算符，无 eval/Function）。
 */
export function evaluateSpotlightMath(
  rawQuery: string
): { expression: string; result: string } | null {
  const normalized = rawQuery
    .trim()
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/,\s*(?=\d{3})/g, '')
    .replace(/=\s*$/, '')
    .trim();

  if (!normalized || normalized.length > 80) return null;
  if (!/^[0-9+\-*/^().%\s]+$/.test(normalized)) return null;
  if (!/[+\-*/^%]/.test(normalized)) return null;

  let pos = 0;

  const skipSpaces = () => {
    while (pos < normalized.length && normalized[pos] === ' ') pos += 1;
  };

  const parseNumber = (): number | null => {
    skipSpaces();
    const start = pos;
    let hasDot = false;
    while (pos < normalized.length) {
      const ch = normalized[pos];
      if (ch >= '0' && ch <= '9') {
        pos += 1;
      } else if (ch === '.' && !hasDot) {
        hasDot = true;
        pos += 1;
      } else {
        break;
      }
    }
    if (pos === start) return null;
    const num = Number(normalized.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  };

  const parsePrimary = (): number | null => {
    skipSpaces();
    if (pos >= normalized.length) return null;
    if (normalized[pos] === '(') {
      pos += 1;
      const value = parseExpression();
      skipSpaces();
      if (value === null || normalized[pos] !== ')') return null;
      pos += 1;
      return value;
    }
    return parseNumber();
  };

  const parsePostfix = (): number | null => {
    let value = parsePrimary();
    if (value === null) return null;
    skipSpaces();
    while (pos < normalized.length && normalized[pos] === '%') {
      value /= 100;
      pos += 1;
      skipSpaces();
    }
    return value;
  };

  const parseUnary = (): number | null => {
    skipSpaces();
    if (normalized[pos] === '+') {
      pos += 1;
      return parseUnary();
    }
    if (normalized[pos] === '-') {
      pos += 1;
      const val = parseUnary();
      return val === null ? null : -val;
    }
    return parsePostfix();
  };

  const parsePower = (): number | null => {
    const base = parseUnary();
    if (base === null) return null;
    skipSpaces();
    if (normalized[pos] === '^') {
      pos += 1;
      const exp = parsePower();
      if (exp === null) return null;
      const res = Math.pow(base, exp);
      return Number.isFinite(res) ? res : null;
    }
    return base;
  };

  const parseTerm = (): number | null => {
    let left = parsePower();
    if (left === null) return null;
    while (true) {
      skipSpaces();
      const op = normalized[pos];
      if (op !== '*' && op !== '/') break;
      pos += 1;
      const right = parsePower();
      if (right === null) return null;
      if (op === '*') {
        left *= right;
      } else {
        if (right === 0) return null;
        left /= right;
      }
      if (!Number.isFinite(left)) return null;
    }
    return left;
  };

  const parseExpression = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (true) {
      skipSpaces();
      const op = normalized[pos];
      if (op !== '+' && op !== '-') break;
      pos += 1;
      const right = parseTerm();
      if (right === null) return null;
      if (op === '+') {
        left += right;
      } else {
        left -= right;
      }
      if (!Number.isFinite(left)) return null;
    }
    return left;
  };

  const value = parseExpression();
  skipSpaces();
  if (value === null || pos !== normalized.length || !Number.isFinite(value)) {
    return null;
  }

  const rounded = Math.abs(value - Math.round(value)) < 1e-10
    ? Math.round(value)
    : Number(value.toPrecision(12));
  const formatted = Math.abs(rounded) >= 1e12 || (Math.abs(rounded) > 0 && Math.abs(rounded) < 1e-6)
    ? rounded.toExponential(6).replace(/\.?0+e/, 'e')
    : String(rounded);

  return {
    expression: normalized,
    result: formatted,
  };
}
