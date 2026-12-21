import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import type { PresetSiteCategoryId } from '../../../data/presets';
import {
  formatDisplayDomain,
  getSafeFaviconUrl,
  type BookmarkEntryInput,
} from '../../../platform/browser';
import type { WidgetData } from '../../../types';
import { getOffsetDateString } from '../../widgets/CountdownWidget';
import { createDefaultShortcutItems } from '../../widgets/ShortcutsWidget';
import { PRESET_RSS_FEEDS } from '../../../platform/rss';

export type WidgetKey =
  | 'calendar'
  | 'clock'
  | 'search'
  | 'notepad'
  | 'image'
  | 'todo'
  | 'habits'
  | 'countdown'
  | 'weather'
  | 'shortcuts'
  | 'audio'
  | 'calculator'
  | 'rss'
  | 'tabs'
  | 'history'
  | 'bookmarks-folder'
  | 'screen-time'
  | 'downloads'
  | 'translate'
  | 'stack';

export type SidebarPage =
  | 'new'
  | 'widgets'
  | 'search'
  | 'tabs'
  | 'history'
  | 'bookmarks'
  | PresetSiteCategoryId;

export interface WidgetSlideVariant {
  w: number;
  h: number;
  data: WidgetData;
}

export interface SelectableBookmarkItem extends BookmarkEntryInput {
  key: string;
}

const NOTEPAD_PREVIEW_TEXT = '记录今日待办、临时灵感与常用片段，支持随时检索与编辑。';

export const WIDGET_VARIANTS: Record<WidgetKey, WidgetSlideVariant[]> = {
  calendar: [
    { w: 1, h: 1, data: { type: 'calendar', appearance: 'auto', weekStartsOn: 1 } },
    { w: 2, h: 1, data: { type: 'calendar', appearance: 'auto', weekStartsOn: 1 } },
    { w: 2, h: 2, data: { type: 'calendar', appearance: 'auto', weekStartsOn: 1 } },
    { w: 2, h: 2, data: { type: 'calendar', appearance: 'dark', weekStartsOn: 1 } },
  ],
  clock: [
    { w: 1, h: 1, data: { type: 'clock', viewType: 'digital-ticks', appearance: 'light' } },
    { w: 1, h: 1, data: { type: 'clock', viewType: 'analog', appearance: 'auto' } },
    { w: 1, h: 1, data: { type: 'clock', viewType: 'analog-1', appearance: 'auto' } },
    { w: 1, h: 1, data: { type: 'clock', viewType: 'analog-2', appearance: 'auto' } },
    { w: 2, h: 1, data: { type: 'clock', viewType: 'analog', appearance: 'auto' } },
    { w: 2, h: 1, data: { type: 'clock', viewType: 'digital-1', appearance: 'auto' } },
    { w: 2, h: 1, data: { type: 'clock', viewType: 'flip', appearance: 'auto' } },
    { w: 2, h: 2, data: { type: 'clock', viewType: 'digital-ticks', appearance: 'light' } },
    { w: 2, h: 2, data: { type: 'clock', viewType: 'analog', appearance: 'auto' } },
    { w: 2, h: 2, data: { type: 'clock', viewType: 'digital-1', appearance: 'auto' } },
  ],
  search: [
    {
      w: 2,
      h: 1,
      data: {
        type: 'search',
        searchEngine: 'google',
        searchCategory: 'web',
        appearance: 'auto',
      },
    },
  ],
  notepad: [
    { w: 1, h: 1, data: { type: 'notepad', viewType: 'open', appearance: 'auto', previewData: NOTEPAD_PREVIEW_TEXT } },
    { w: 2, h: 1, data: { type: 'notepad', viewType: 'open', appearance: 'auto', previewData: NOTEPAD_PREVIEW_TEXT } },
    { w: 2, h: 2, data: { type: 'notepad', viewType: 'open', appearance: 'auto', previewData: NOTEPAD_PREVIEW_TEXT } },
    { w: 2, h: 1, data: { type: 'notepad', viewType: 'closed', appearance: 'auto', previewData: NOTEPAD_PREVIEW_TEXT } },
  ],
  image: [
    { w: 1, h: 1, data: { type: 'image', sourceType: 'preset', presetId: '1.svg', change: 'static' } },
    { w: 2, h: 1, data: { type: 'image', sourceType: 'preset', presetId: '2.svg', change: 'static' } },
    { w: 2, h: 2, data: { type: 'image', sourceType: 'preset', presetId: '3.svg', change: 'static' } },
  ],
  todo: [
    { w: 1, h: 1, data: { type: 'todo', appearance: 'auto', filterMode: 'smart', smartView: 'all' } },
    { w: 2, h: 1, data: { type: 'todo', appearance: 'auto', filterMode: 'smart', smartView: 'today' } },
    { w: 2, h: 1, data: { type: 'todo', appearance: 'glass', filterMode: 'smart', smartView: 'all' } },
    { w: 2, h: 2, data: { type: 'todo', appearance: 'auto', filterMode: 'smart', smartView: 'all' } },
    { w: 2, h: 2, data: { type: 'todo', appearance: 'dark', filterMode: 'smart', smartView: 'all' } },
  ],
  habits: [
    { w: 1, h: 1, data: { type: 'habits', appearance: 'auto', name: 'list' } },
    { w: 2, h: 1, data: { type: 'habits', appearance: 'auto', name: 'list' } },
    { w: 2, h: 2, data: { type: 'habits', appearance: 'auto', name: 'list' } },
  ],
  countdown: [
    {
      w: 1,
      h: 1,
      data: {
        type: 'countdown',
        mode: 'date',
        title: '目标倒计时',
        accentColor: '#007aff',
        appearance: 'auto',
        targetDate: getOffsetDateString(30),
      },
    },
    {
      w: 2,
      h: 1,
      data: {
        type: 'countdown',
        mode: 'date',
        title: '目标倒计时',
        accentColor: '#007aff',
        appearance: 'auto',
        targetDate: getOffsetDateString(30),
      },
    },
    {
      w: 2,
      h: 2,
      data: {
        type: 'countdown',
        mode: 'date',
        title: '目标倒计时',
        accentColor: '#007aff',
        appearance: 'tinted',
        targetDate: getOffsetDateString(30),
      },
    },
    {
      w: 1,
      h: 1,
      data: {
        type: 'countdown',
        mode: 'timer',
        title: '专注番茄钟',
        accentColor: '#34c759',
        appearance: 'auto',
        durationSec: 1500,
        remainingSec: 1500,
        endTime: null,
        status: 'idle',
      },
    },
    {
      w: 2,
      h: 1,
      data: {
        type: 'countdown',
        mode: 'timer',
        title: '专注番茄钟',
        accentColor: '#ff9500',
        appearance: 'auto',
        durationSec: 1500,
        remainingSec: 1500,
        endTime: null,
        status: 'idle',
      },
    },
    {
      w: 2,
      h: 2,
      data: {
        type: 'countdown',
        mode: 'timer',
        title: '专注番茄钟',
        accentColor: '#007aff',
        appearance: 'auto',
        durationSec: 1500,
        remainingSec: 1500,
        endTime: null,
        status: 'idle',
      },
    },
    {
      w: 1,
      h: 1,
      data: {
        type: 'countdown',
        mode: 'stopwatch',
        title: '秒表计时',
        accentColor: '#ff9500',
        appearance: 'auto',
        status: 'idle',
        stopwatchElapsedMs: 0,
        stopwatchStartMs: null,
        stopwatchLaps: [],
      },
    },
    {
      w: 2,
      h: 1,
      data: {
        type: 'countdown',
        mode: 'stopwatch',
        title: '秒表计时',
        accentColor: '#ff9500',
        appearance: 'auto',
        status: 'idle',
        stopwatchElapsedMs: 0,
        stopwatchStartMs: null,
        stopwatchLaps: [],
      },
    },
  ],
  weather: [
    {
      w: 1,
      h: 1,
      data: {
        type: 'weather',
        locationMode: 'auto',
      },
    },
    {
      w: 1,
      h: 1,
      data: {
        type: 'weather',
        detailSlot: 'metrics',
        locationMode: 'auto',
      },
    },
    {
      w: 1,
      h: 1,
      data: {
        type: 'weather',
        viewMode: 'sunset',
        locationMode: 'auto',
      },
    },
    {
      w: 1,
      h: 1,
      data: {
        type: 'weather',
        viewMode: 'precip',
        locationMode: 'auto',
      },
    },
    {
      w: 2,
      h: 1,
      data: {
        type: 'weather',
        locationMode: 'auto',
      },
    },
    {
      w: 2,
      h: 1,
      data: {
        type: 'weather',
        viewMode: 'precip',
        locationMode: 'auto',
      },
    },
    {
      w: 2,
      h: 2,
      data: {
        type: 'weather',
        locationMode: 'auto',
      },
    },
  ],
  shortcuts: [
    {
      w: 1,
      h: 1,
      data: {
        type: 'shortcuts',
        appearance: 'auto',
        items: createDefaultShortcutItems(),
      },
    },
    {
      w: 2,
      h: 1,
      data: {
        type: 'shortcuts',
        appearance: 'auto',
        items: createDefaultShortcutItems(),
      },
    },
    {
      w: 2,
      h: 2,
      data: {
        type: 'shortcuts',
        appearance: 'auto',
        items: createDefaultShortcutItems(),
      },
    },
  ],
  audio: [
    { w: 1, h: 1, data: { type: 'audio', soundId: 'rain', volume: 0.55, appearance: 'auto' } },
    { w: 2, h: 1, data: { type: 'audio', soundId: 'rain', volume: 0.55, appearance: 'auto' } },
    { w: 2, h: 2, data: { type: 'audio', soundId: 'forest', volume: 0.55, appearance: 'auto' } },
  ],
  calculator: [
    { w: 1, h: 1, data: { type: 'calculator', mode: 'calc', appearance: 'auto' } },
    { w: 2, h: 1, data: { type: 'calculator', mode: 'calc', appearance: 'auto' } },
    { w: 2, h: 2, data: { type: 'calculator', mode: 'calc', appearance: 'auto' } },
    {
      w: 2,
      h: 2,
      data: {
        type: 'calculator',
        mode: 'currency',
        baseCurrency: 'USD',
        targetCurrency: 'CNY',
        appearance: 'auto',
      },
    },
  ],
  rss: [
    {
      w: 2,
      h: 1,
      data: {
        type: 'rss',
        title: PRESET_RSS_FEEDS[0].titleZh,
        feedUrl: PRESET_RSS_FEEDS[0].url,
        appearance: 'auto',
      },
    },
    {
      w: 2,
      h: 2,
      data: {
        type: 'rss',
        title: PRESET_RSS_FEEDS[0].titleZh,
        feedUrl: PRESET_RSS_FEEDS[0].url,
        appearance: 'auto',
      },
    },
  ],
  tabs: [
    { w: 2, h: 1, data: { type: 'tabs', scope: 'all', appearance: 'auto' } },
    { w: 2, h: 2, data: { type: 'tabs', scope: 'all', appearance: 'auto' } },
  ],
  history: [
    { w: 2, h: 1, data: { type: 'history', sortBy: 'recent', range: 'week', appearance: 'auto' } },
    { w: 2, h: 2, data: { type: 'history', sortBy: 'frequent', range: 'week', appearance: 'auto' } },
  ],
  'bookmarks-folder': [
    { w: 2, h: 1, data: { type: 'bookmarks-folder', appearance: 'auto' } },
    { w: 2, h: 2, data: { type: 'bookmarks-folder', appearance: 'auto' } },
  ],
  'screen-time': [
    { w: 1, h: 1, data: { type: 'screen-time', appearance: 'auto' } },
    { w: 2, h: 1, data: { type: 'screen-time', appearance: 'auto' } },
    { w: 2, h: 2, data: { type: 'screen-time', appearance: 'auto' } },
  ],
  downloads: [
    { w: 2, h: 1, data: { type: 'downloads', appearance: 'auto' } },
    { w: 2, h: 2, data: { type: 'downloads', appearance: 'auto' } },
  ],
  translate: [
    { w: 1, h: 1, data: { type: 'translate', sourceLang: 'auto', targetLang: 'en', appearance: 'auto' } },
    { w: 2, h: 1, data: { type: 'translate', sourceLang: 'auto', targetLang: 'en', appearance: 'auto' } },
    { w: 2, h: 2, data: { type: 'translate', sourceLang: 'auto', targetLang: 'en', appearance: 'auto' } },
  ],
  stack: [
    {
      w: 1,
      h: 1,
      data: {
        type: 'stack',
        activeIndex: 0,
        items: [
          { type: 'weather', locationMode: 'auto' },
          { type: 'calendar', appearance: 'auto', weekStartsOn: 1 },
          { type: 'screen-time', appearance: 'auto' },
        ],
      },
    },
    {
      w: 2,
      h: 1,
      data: {
        type: 'stack',
        activeIndex: 0,
        items: [
          { type: 'weather', locationMode: 'auto' },
          { type: 'todo', appearance: 'auto', filterMode: 'smart', smartView: 'today' },
          { type: 'shortcuts', appearance: 'auto', items: createDefaultShortcutItems() },
        ],
      },
    },
    {
      w: 2,
      h: 2,
      data: {
        type: 'stack',
        activeIndex: 0,
        items: [
          { type: 'calendar', appearance: 'auto', weekStartsOn: 1 },
          { type: 'weather', locationMode: 'auto' },
          { type: 'calculator', mode: 'calc', appearance: 'auto' },
        ],
      },
    },
  ],
};

export function formatHistoryTime(timestamp: number): string {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  const now = new Date();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (isToday) return `${hh}:${mm}`;
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${month}/${day} ${hh}:${mm}`;
}

const FALLBACK_LETTER_BG = [
  '#6366f1',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
];

export function getLetterColor(label: string): string {
  let hash = 0;
  for (let i = 0; i < label.length; i += 1) {
    hash = (hash * 31 + label.charCodeAt(i)) | 0;
  }
  return FALLBACK_LETTER_BG[Math.abs(hash) % FALLBACK_LETTER_BG.length];
}

export const BrowserRowIcon: React.FC<{
  title: string;
  url: string;
  iconSrc?: string;
  useExtensionFavicon: boolean;
  checked: boolean;
  hasAnySelected: boolean;
  onToggleSelect: () => void;
}> = ({
  title,
  url,
  iconSrc,
  useExtensionFavicon,
  checked,
  hasAnySelected,
  onToggleSelect,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedSrc =
    iconSrc ||
    getSafeFaviconUrl(url, {
      useExtensionFavicon,
      size: 64,
    });

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSrc]);

  const initial = (title || formatDisplayDomain(url) || '?').trim().slice(0, 1).toUpperCase();

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggleSelect();
      }}
      aria-pressed={checked}
      className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg overflow-hidden bg-slate-100 border border-slate-200/70 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6946ff]"
    >
      {resolvedSrc && !imgFailed ? (
        <img
          src={resolvedSrc}
          alt=""
          loading="lazy"
          className="h-5 w-5 object-contain"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span
          className="flex h-full w-full items-center justify-center text-xs font-semibold text-white"
          style={{ backgroundColor: getLetterColor(title || url) }}
        >
          {initial}
        </span>
      )}

      <span
        className={`absolute inset-0 flex items-center justify-center transition-opacity duration-150 ${
          checked
            ? 'bg-[#6946ff] opacity-100'
            : hasAnySelected
            ? 'bg-white/85 opacity-85 hover:opacity-100'
            : 'bg-white/90 opacity-0 group-hover:opacity-100'
        }`}
      >
        {checked ? (
          <Check className="h-4 w-4 text-white stroke-[2.5]" />
        ) : (
          <span className="h-4 w-4 rounded border-[1.5px] border-slate-400 bg-white" />
        )}
      </span>
    </button>
  );
};

export const ListSkeletonRows: React.FC = () => (
  <div className="space-y-2.5 py-2">
    {[0, 1, 2, 3, 4].map((idx) => (
      <div
        key={idx}
        className="flex items-center gap-3 rounded-xl border border-slate-200/60 bg-white px-3.5 py-2.5 animate-pulse"
      >
        <div className="h-8 w-8 rounded-lg bg-slate-200/80 shrink-0" />
        <div className="flex-1 space-y-1.5">
          <div className="h-3.5 w-2/5 rounded bg-slate-200/80" />
          <div className="h-2.5 w-1/4 rounded bg-slate-100" />
        </div>
        <div className="h-7 w-16 rounded-lg bg-slate-100 shrink-0" />
      </div>
    ))}
  </div>
);
