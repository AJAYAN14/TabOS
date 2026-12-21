import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import type { SearchCategory, SearchData, SearchEngine } from '../../types';
import { getSearchEngineOrigin, warmUpOrigin } from '../../platform/browser';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { getUnscaledElementOriginRect } from '../../utils/originRect';
import {
  getMacWidgetSurfaceStyle,
  isDarkMacSurface,
  MAC_BLUE,
  MAC_BLUE_DARK,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';

export interface SearchOriginRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface SearchWidgetProps {
  data: SearchData;
  originKey?: string;
  hidden?: boolean;
  onUpdate: (patch: Partial<SearchData>) => void;
  onOpenModal?: (originRect?: SearchOriginRect) => void;
}

export const SEARCH_ENGINES: SearchEngine[] = ['google', 'bing', 'baidu'];
export const ALL_SEARCH_CATEGORIES: SearchCategory[] = ['web', 'ai', 'images', 'videos', 'news'];
export const DEFAULT_SEARCH_CATEGORIES: SearchCategory[] = ['web', 'ai', 'images', 'videos'];
export const SEARCH_CATEGORIES: SearchCategory[] = DEFAULT_SEARCH_CATEGORIES;

export function resolveSearchCategories(raw?: SearchCategory[]): SearchCategory[] {
  if (!Array.isArray(raw)) return DEFAULT_SEARCH_CATEGORIES;
  const validSet = new Set<SearchCategory>(ALL_SEARCH_CATEGORIES);
  const seen = new Set<SearchCategory>();
  const result: SearchCategory[] = [];
  for (const cat of raw) {
    if (validSet.has(cat) && !seen.has(cat)) {
      seen.add(cat);
      result.push(cat);
    }
  }
  return result.length >= 2 ? result : DEFAULT_SEARCH_CATEGORIES;
}

export function resolveActiveSearchCategory(
  current: SearchCategory,
  categories: SearchCategory[]
): SearchCategory {
  return categories.includes(current) ? current : categories[0];
}

export const SEARCH_ENGINE_LABELS: Record<SearchEngine, string> = {
  google: 'Google',
  bing: 'Bing',
  baidu: '百度',
};

export function resolveSearchEngine(engine: string | undefined): SearchEngine {
  return SEARCH_ENGINES.includes(engine as SearchEngine) ? (engine as SearchEngine) : 'bing';
}

export const EngineSvg: React.FC<{ engine: SearchEngine; className?: string }> = ({
  engine,
  className = 'h-[3.2vmin] w-[3.2vmin]',
}) => (
  <img
    src={`./static/svg/${engine}.svg`}
    alt={engine}
    draggable={false}
    className={`object-contain ${className}`}
  />
);

export const SearchWidgetCompactPreview: React.FC<{
  data: SearchData;
  isDark: boolean;
}> = ({ data, isDark }) => {
  const t = useT();
  const activeEngine = resolveSearchEngine(data.searchEngine);
  const categories = resolveSearchCategories(data.searchCategories);
  const activeCategory = resolveActiveSearchCategory(data.searchCategory, categories);
  const activeCatIdx = Math.max(0, categories.indexOf(activeCategory));
  const catLabels: Record<SearchCategory, string> = {
    web: t.web,
    ai: t.aiSearch,
    images: t.images,
    news: t.news,
    videos: t.videos,
  };

  return (
    <div
      className="flex h-full w-full flex-col justify-center gap-[1.5vmin] px-[2.2vmin] py-[1.5vmin] select-none"
      style={{ fontFamily: MAC_SYSTEM_FONT }}
    >
      <div
        className={`relative shrink-0 rounded-full p-[0.35vmin] ${
          isDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
        }`}
      >
        <div
          className="relative grid items-center"
          style={{ gridTemplateColumns: `repeat(${categories.length}, minmax(0, 1fr))` }}
        >
          <div
            className={`pointer-events-none absolute inset-y-0 left-0 rounded-full shadow-xs ${
              isDark ? 'bg-white/20' : 'bg-white'
            }`}
            style={{
              width: `${100 / categories.length}%`,
              transform: `translateX(${activeCatIdx * 100}%)`,
            }}
          />
          {categories.map((cat) => {
            const active = activeCategory === cat;
            return (
              <span
                key={cat}
                className={`relative z-10 rounded-full py-[0.7vmin] text-center text-[1.35vmin] leading-none ${
                  active
                    ? isDark
                      ? 'text-white font-semibold'
                      : 'text-[#1d1d1f] font-semibold'
                    : isDark
                    ? 'text-white/60 font-medium'
                    : 'text-[#6e6e73] font-medium'
                }`}
              >
                {catLabels[cat]}
              </span>
            );
          })}
        </div>
      </div>

      <div
        className={`relative flex h-[5.6vmin] min-h-[36px] shrink-0 w-full items-center rounded-[1.5vmin] px-[1.1vmin] ${
          isDark
            ? 'bg-white/[0.1] ring-1 ring-white/[0.08]'
            : 'bg-black/[0.05] ring-1 ring-black/[0.05]'
        }`}
      >
        <div className="flex shrink-0 items-center">
          <div className="flex h-[3.8vmin] shrink-0 items-center gap-[0.4vmin] rounded-[1.1vmin] px-[0.65vmin]">
            <EngineSvg engine={activeEngine} className="h-[2.2vmin] w-[2.2vmin]" />
            <ChevronDown
              className={`h-[1.3vmin] w-[1.3vmin] ${isDark ? 'text-white/70' : 'text-[#6e6e73]'}`}
            />
          </div>
          <span
            aria-hidden="true"
            className={`ml-[0.55vmin] h-[2.1vmin] w-px shrink-0 ${
              isDark ? 'bg-white/14' : 'bg-black/[0.1]'
            }`}
          />
        </div>
        <span
          className={`ml-[1.1vmin] flex-1 truncate text-[1.55vmin] font-normal ${
            isDark ? 'text-white/55' : 'text-[#8e8e93]'
          }`}
        >
          {t.searchPlaceholder}
        </span>
        <div
          className={`flex h-[3.6vmin] w-[3.6vmin] shrink-0 items-center justify-center rounded-[1vmin] ${
            isDark ? 'text-white/75' : 'text-[#6e6e73]'
          }`}
        >
          <Search className="h-[1.9vmin] w-[1.9vmin]" />
        </div>
      </div>
    </div>
  );
};

export const SearchWidget: React.FC<SearchWidgetProps> = ({
  data,
  originKey,
  hidden = false,
  onUpdate,
  onOpenModal,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const [enginesOpen, setEnginesOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = isDarkMacSurface(surface);
  const accentBlue = isDark ? MAC_BLUE_DARK : MAC_BLUE;
  const activeEngine = resolveSearchEngine(data.searchEngine);
  const categories = resolveSearchCategories(data.searchCategories);
  const activeCategory = resolveActiveSearchCategory(data.searchCategory, categories);
  const activeCatIdx = Math.max(0, categories.indexOf(activeCategory));

  useEffect(() => {
    if (!enginesOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (cardRef.current && !cardRef.current.contains(e.target as Node)) {
        setEnginesOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown, true);
    return () => window.removeEventListener('mousedown', onPointerDown, true);
  }, [enginesOpen]);

  const catLabels: Record<SearchCategory, string> = {
    web: t.web,
    ai: t.aiSearch,
    images: t.images,
    news: t.news,
    videos: t.videos,
  };

  return (
    <div
      ref={cardRef}
      data-search-origin-key={originKey}
      onMouseEnter={() => warmUpOrigin(getSearchEngineOrigin(activeEngine))}
      aria-hidden={hidden || undefined}
      className={`relative flex h-full w-full flex-col justify-center gap-[1.5vmin] ${MAC_WIDGET_RADIUS_CLASS} px-[2.2vmin] py-[1.5vmin] select-none ${
        hidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        ...getMacWidgetSurfaceStyle(surface),
        fontFamily: MAC_SYSTEM_FONT,
      }}
    >
      {/* macOS Segmented Control */}
      <div
        className={`relative shrink-0 rounded-full p-[0.35vmin] ${
          isDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
        }`}
      >
        <div
          className="relative grid items-center"
          style={{ gridTemplateColumns: `repeat(${categories.length}, minmax(0, 1fr))` }}
        >
          <div
            className={`pointer-events-none absolute inset-y-0 left-0 rounded-full shadow-xs transition-transform duration-200 ease-out ${
              isDark ? 'bg-white/20' : 'bg-white'
            }`}
            style={{
              width: `${100 / categories.length}%`,
              transform: `translateX(${activeCatIdx * 100}%)`,
            }}
          />
          {categories.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdate({ searchCategory: cat });
                }}
                className={`relative z-10 rounded-full py-[0.7vmin] text-center text-[1.35vmin] leading-none transition-colors duration-200 cursor-pointer focus:outline-none ${
                  active
                    ? isDark
                      ? 'text-white font-semibold'
                      : 'text-[#1d1d1f] font-semibold'
                    : isDark
                    ? 'text-white/60 hover:text-white/90 font-medium'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] font-medium'
                }`}
              >
                {catLabels[cat]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Spotlight 风格搜索栏 */}
      <div
        onClick={() => {
          setEnginesOpen(false);
          const rect = getUnscaledElementOriginRect(cardRef.current);
          onOpenModal?.(rect ?? undefined);
        }}
        className={`group relative flex h-[5.6vmin] min-h-[36px] shrink-0 w-full items-center rounded-[1.5vmin] px-[1.1vmin] cursor-text transition duration-150 active:scale-[0.985] ${
          isDark
            ? 'bg-white/[0.1] hover:bg-white/[0.14] ring-1 ring-white/[0.08]'
            : 'bg-black/[0.05] hover:bg-black/[0.08] ring-1 ring-black/[0.05]'
        }`}
      >
        <div className="relative flex items-center shrink-0">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setEnginesOpen((v) => !v);
            }}
            aria-label={t.searchEngine}
            aria-expanded={enginesOpen}
            className={`flex h-[3.8vmin] items-center gap-[0.4vmin] rounded-[1.1vmin] px-[0.65vmin] transition duration-150 cursor-pointer ${
              enginesOpen
                ? isDark
                  ? 'bg-white/12'
                  : 'bg-black/[0.07]'
                : isDark
                ? 'hover:bg-white/10'
                : 'hover:bg-black/[0.06]'
            }`}
          >
            <EngineSvg engine={activeEngine} className="h-[2.2vmin] w-[2.2vmin]" />
            <ChevronDown
              className={`h-[1.3vmin] w-[1.3vmin] transition-transform ${
                enginesOpen ? 'rotate-180' : ''
              } ${isDark ? 'text-white/70' : 'text-[#6e6e73]'}`}
            />
          </button>
          <span
            aria-hidden="true"
            className={`ml-[0.55vmin] h-[2.1vmin] w-px shrink-0 ${
              isDark ? 'bg-white/14' : 'bg-black/[0.1]'
            }`}
          />

          {enginesOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              className={`animate-fade absolute left-0 bottom-full mb-[0.7vmin] z-40 min-w-[136px] rounded-[12px] p-1 backdrop-blur-2xl ${
                isDark
                  ? 'border border-white/15 bg-[#242426]/92 text-white shadow-[0_14px_34px_rgba(0,0,0,0.45)]'
                  : 'border border-black/8 bg-white/92 text-[#1d1d1f] shadow-[0_12px_30px_rgba(15,23,42,0.16)]'
              }`}
            >
              {SEARCH_ENGINES.map((eng) => {
                const selected = activeEngine === eng;
                return (
                  <button
                    key={eng}
                    type="button"
                    onClick={() => {
                      onUpdate({ searchEngine: eng });
                      setEnginesOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      isDark
                        ? 'hover:bg-[#0a84ff] hover:text-white'
                        : 'hover:bg-[#007aff] hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <EngineSvg engine={eng} className="h-4 w-4" />
                      <span>{SEARCH_ENGINE_LABELS[eng]}</span>
                    </span>
                    {selected && (
                      <Check
                        className="h-3.5 w-3.5 stroke-[2.4]"
                        style={selected ? undefined : { color: accentBlue }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <span
          className={`ml-[1.1vmin] flex-1 truncate text-[1.55vmin] font-normal ${
            isDark ? 'text-white/55' : 'text-[#8e8e93]'
          }`}
        >
          {t.searchPlaceholder}
        </span>

        <div
          className={`flex h-[3.6vmin] w-[3.6vmin] shrink-0 items-center justify-center rounded-[1vmin] transition duration-150 ${
            isDark ? 'text-white/75 group-hover:text-white' : 'text-[#6e6e73] group-hover:text-[#1d1d1f]'
          }`}
        >
          <Search className="h-[1.9vmin] w-[1.9vmin]" />
        </div>
      </div>
    </div>
  );
};
