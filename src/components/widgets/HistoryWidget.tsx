import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { HistoryWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT, type SupportedLang } from '../../i18n';
import { getIntlLocale, isZhLang } from '../../i18n/types';
import {
  formatDisplayDomain,
  hasOptionalPermissions,
  isExtensionEnv,
  openLink,
  queryBrowserHistory,
  requestOptionalPermissions,
  type BrowserHistoryEntry,
} from '../../platform/browser';
import { readWidgetSnapshot, writeWidgetSnapshot } from '../../platform/storage';
import { ExtensionPermissionCard, SiteTinyFavicon } from './BrowserWidgetShared';
import {
  getWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';

interface HistoryWidgetProps {
  data: HistoryWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<HistoryWidgetData>) => void;
}

const NOW = Date.now();
const PREVIEW_HISTORY: BrowserHistoryEntry[] = [
  { id: '1', title: 'GitHub', url: 'https://github.com', lastVisitTime: NOW - 2 * 60_000, visitCount: 276 },
  { id: '2', title: 'ChatGPT', url: 'https://chatgpt.com', lastVisitTime: NOW - 14 * 60_000, visitCount: 318 },
  { id: '3', title: '哔哩哔哩', url: 'https://www.bilibili.com', lastVisitTime: NOW - 45 * 60_000, visitCount: 185 },
  { id: '4', title: '知乎', url: 'https://www.zhihu.com', lastVisitTime: NOW - 2 * 3600_000, visitCount: 94 },
  { id: '5', title: 'Apple 开发者文档', url: 'https://developer.apple.com', lastVisitTime: NOW - 5 * 3600_000, visitCount: 62 },
  { id: '6', title: 'Google 翻译', url: 'https://translate.google.com', lastVisitTime: NOW - 26 * 3600_000, visitCount: 48 },
];

interface HistorySnapshot {
  hasPerm: boolean;
  hasFavicon: boolean;
  items: BrowserHistoryEntry[];
}

function getHistorySnapshotKey(range: string, sortBy: string): string {
  return `history_${range}_${sortBy}`;
}

function isHistorySnapshot(value: unknown): value is HistorySnapshot {
  if (!value || typeof value !== 'object') return false;
  const parsed = value as Partial<HistorySnapshot>;
  return typeof parsed.hasPerm === 'boolean' && Array.isArray(parsed.items);
}

function readHistorySnapshot(range: string, sortBy: string): HistorySnapshot | null {
  const snap = readWidgetSnapshot<HistorySnapshot>(
    getHistorySnapshotKey(range, sortBy),
    isHistorySnapshot
  );
  if (!snap) return null;
  return {
    hasPerm: snap.hasPerm,
    hasFavicon: Boolean(snap.hasFavicon),
    items: snap.items,
  };
}

function writeHistorySnapshot(range: string, sortBy: string, snapshot: HistorySnapshot): void {
  writeWidgetSnapshot<HistorySnapshot>(getHistorySnapshotKey(range, sortBy), snapshot);
}

function formatRelativeVisitTime(
  timestamp: number,
  lang: SupportedLang,
  justNowLabel: string,
  yesterdayLabel: string
): string {
  if (!timestamp) return '';
  const diffMs = Math.max(0, Date.now() - timestamp);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return justNowLabel;
  const rtf = new Intl.RelativeTimeFormat(getIntlLocale(lang), {
    numeric: 'auto',
    style: isZhLang(lang) ? 'long' : 'short',
  });
  if (mins < 60) return rtf.format(-mins, 'minute');
  const hours = Math.floor(mins / 60);
  if (hours < 24) return rtf.format(-hours, 'hour');
  const days = Math.floor(hours / 24);
  if (days === 1) return yesterdayLabel;
  if (days < 30) return rtf.format(-days, 'day');
  const date = new Date(timestamp);
  return date.toLocaleDateString(getIntlLocale(lang), { month: 'numeric', day: 'numeric' });
}

export const HistoryWidget: React.FC<HistoryWidgetProps> = ({
  data,
  widthCells = 2,
  heightCells = 2,
  preview = false,
  onUpdate,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const openCase = useAppStore((s) => s.settings.openCase);
  const surface = useWidgetSurface();
  const isExt = isExtensionEnv();
  const sortBy = data.sortBy ?? 'recent';
  const range = data.range ?? 'week';
  const initialSnap = useMemo(
    () => (preview || !isExt ? null : readHistorySnapshot(range, sortBy)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [hasPerm, setHasPerm] = useState<boolean | null>(
    preview ? true : (initialSnap?.hasPerm ?? null)
  );
  const [hasFavicon, setHasFavicon] = useState<boolean>(initialSnap?.hasFavicon ?? false);
  const [items, setItems] = useState<BrowserHistoryEntry[]>(
    preview ? PREVIEW_HISTORY : (initialSnap?.items ?? [])
  );

  const isDark = surface.isDark;
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const loadHistory = useCallback(async () => {
    if (preview || !isExt) return;
    const cached = readHistorySnapshot(range, sortBy);
    if (cached) {
      setHasPerm(cached.hasPerm);
      setHasFavicon(cached.hasFavicon);
      setItems(cached.items);
    }
    const [canHist, canFav] = await Promise.all([
      hasOptionalPermissions(['history']),
      hasOptionalPermissions(['favicon']),
    ]);
    setHasPerm(canHist);
    setHasFavicon(canFav);
    if (canHist) {
      const rows = await queryBrowserHistory({ range, sortBy, maxResults: 50 });
      setItems(rows);
      writeHistorySnapshot(range, sortBy, { hasPerm: true, hasFavicon: canFav, items: rows });
    } else {
      writeHistorySnapshot(range, sortBy, { hasPerm: false, hasFavicon: canFav, items: [] });
    }
  }, [isExt, preview, range, sortBy]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const visibleItems = useMemo(() => {
    if (preview) {
      return sortBy === 'frequent'
        ? [...PREVIEW_HISTORY].sort((a, b) => b.visitCount - a.visitCount)
        : PREVIEW_HISTORY;
    }
    return items;
  }, [items, preview, sortBy]);

  const isScrollable = visibleItems.length > (is2x2 ? 6 : 3);

  const handleGrant = async () => {
    await requestOptionalPermissions(['history', 'favicon']);
    await loadHistory();
  };

  const handleSelectSort = (next: 'recent' | 'frequent') => {
    if (sortBy === next) return;
    onUpdate?.({ sortBy: next });
  };

  const surfaceStyle: React.CSSProperties = {
    ...getWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
    containerType: 'size',
  };

  const headingText = sortBy === 'frequent' ? t.sortFrequent : t.sortRecent;
  const dividerClass = isDark ? 'border-white/[0.09]' : 'border-black/[0.065]';
  const rowHoverClass = isDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.04]';
  const mutedTextClass = isDark ? 'text-white/45' : 'text-[#1c1c1e]/45';
  const activeTabClass = isDark ? 'text-white font-semibold' : 'text-[#1c1c1e] font-semibold';
  const inactiveTabClass = isDark
    ? 'text-white/40 hover:text-white/75'
    : 'text-[#1c1c1e]/40 hover:text-[#1c1c1e]/75';
  const sepClass = isDark ? 'text-white/20' : 'text-black/15';

  return (
    <div
      style={surfaceStyle}
      className={`h-full w-full select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1c1c1e]'
      }`}
    >
      <div
        className={`flex h-full w-full flex-col justify-between ${
          is2x2 ? 'px-[5.5cqw] py-[4.6cqh]' : 'px-[5.5cqw] py-[9.2cqh]'
        }`}
      >
        <div
          className={`flex shrink-0 items-baseline justify-between gap-2 ${
            is2x2 ? 'pb-[2cqh]' : 'pb-[2.5cqh]'
          }`}
        >
          <span
            className={`truncate font-bold tracking-[-0.02em] ${
              is2x2 ? 'text-[4.8cqh]' : 'text-[9cqh]'
            }`}
          >
            {headingText}
          </span>

          <div
            className={`inline-flex shrink-0 items-center ${
              is2x2 ? 'gap-[1.6cqw] text-[3.4cqh]' : 'gap-[1.4cqw] text-[7cqh]'
            }`}
          >
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                handleSelectSort('recent');
              }}
              className={`cursor-pointer transition-colors duration-150 ${
                sortBy === 'recent' ? activeTabClass : inactiveTabClass
              }`}
            >
              {t.historyTabRecent}
            </button>
            <span className={sepClass} aria-hidden="true">
              /
            </span>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                handleSelectSort('frequent');
              }}
              className={`cursor-pointer transition-colors duration-150 ${
                sortBy === 'frequent' ? activeTabClass : inactiveTabClass
              }`}
            >
              {t.historyTabFrequent}
            </button>
          </div>
        </div>

        {!preview && !isExt ? (
          <ExtensionPermissionCard
            title={t.extensionRequiredTitle}
            desc={t.extensionOnlyCardDesc}
            isDark={isDark}
            compact={!is2x2}
          />
        ) : hasPerm === false ? (
          <ExtensionPermissionCard
            title={t.historyAuthTitle}
            desc={t.historyAuthDesc}
            actionLabel={t.grantHistoryPermission}
            isDark={isDark}
            compact={!is2x2}
            onAction={() => void handleGrant()}
          />
        ) : hasPerm === null ? (
          <div className="flex-1" />
        ) : visibleItems.length === 0 ? (
          <div
            className={`flex flex-1 items-center justify-center ${
              is2x2 ? 'text-[3.6cqh]' : 'text-[7.5cqh]'
            } ${mutedTextClass}`}
          >
            {t.emptyHistory}
          </div>
        ) : (
          <div
            onWheel={(e) => {
              if (e.currentTarget.scrollHeight > e.currentTarget.clientHeight) {
                e.stopPropagation();
              }
            }}
            style={
              isScrollable
                ? {
                    maskImage: 'linear-gradient(to bottom, #000 0%, #000 88%, transparent 100%)',
                    WebkitMaskImage:
                      'linear-gradient(to bottom, #000 0%, #000 88%, transparent 100%)',
                  }
                : undefined
            }
            className={`-mx-[2.2cqw] flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
              isScrollable ? (is2x2 ? 'pb-[3cqh]' : 'pb-[6cqh]') : ''
            }`}
          >
            {visibleItems.map((entry, idx) => (
              <button
                key={entry.id}
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!preview) openLink(entry.url, openCase);
                }}
                className={`flex shrink-0 items-center text-left cursor-pointer transition-[transform,background-color] duration-150 active:scale-[0.985] ${rowHoverClass} ${
                  idx > 0 ? `border-t ${dividerClass}` : ''
                } ${
                  is2x2
                    ? 'h-[16.66%] gap-[3.5cqw] px-[2.2cqw] rounded-[3cqh]'
                    : 'h-[33.33%] gap-[3.2cqw] px-[2.2cqw] rounded-[5.5cqh]'
                }`}
              >
                <SiteTinyFavicon
                  url={entry.url}
                  title={entry.title}
                  useExtensionFavicon={hasFavicon}
                  size={64}
                  className={
                    is2x2
                      ? 'h-[7.2cqh] w-[7.2cqh] rounded-[1.9cqh] shadow-[0_1px_3px_rgba(0,0,0,0.09)]'
                      : 'h-[13.2cqh] w-[13.2cqh] rounded-[3.4cqh] shadow-[0_1px_3px_rgba(0,0,0,0.09)]'
                  }
                  textClassName={is2x2 ? 'text-[3.4cqh]' : 'text-[6.8cqh]'}
                />
                <span
                  className={`min-w-0 flex-1 truncate font-medium ${
                    is2x2 ? 'text-[3.95cqh]' : 'text-[7.9cqh]'
                  }`}
                >
                  {entry.title}
                </span>
                <span
                  className={`shrink-0 tabular-nums ${mutedTextClass} ${
                    is2x2 ? 'text-[3.35cqh]' : 'text-[6.9cqh]'
                  }`}
                >
                  {sortBy === 'frequent'
                    ? `${entry.visitCount}`
                    : is2x2
                      ? formatRelativeVisitTime(entry.lastVisitTime, lang, t.widgetJustNow, t.widgetYesterday) || formatDisplayDomain(entry.url)
                      : formatDisplayDomain(entry.url)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
