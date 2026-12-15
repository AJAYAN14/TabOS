import React, { useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { SearchCategory, SearchData, SearchEngine } from '../../types';
import { getSearchEngineOrigin, warmUpOrigin } from '../../platform/browser';
import { useT } from '../../i18n';

export interface SearchOriginRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface SearchWidgetProps {
  data: SearchData;
  hidden?: boolean;
  onUpdate: (patch: Partial<SearchData>) => void;
  onOpenModal?: (originRect?: SearchOriginRect) => void;
}

export const SEARCH_ENGINES: SearchEngine[] = ['google', 'bing', 'baidu'];
export const SEARCH_CATEGORIES: SearchCategory[] = ['web', 'images', 'news', 'videos'];
export const SEARCH_CARD_BG = '#4C89E5';
export const SEARCH_INPUT_BG = '#579FE4';
export const SEARCH_FONT_COLOR = '#FFFFFF';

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

export const SearchWidget: React.FC<SearchWidgetProps> = ({
  data,
  hidden = false,
  onUpdate,
  onOpenModal,
}) => {
  const t = useT();
  const [enginesOpen, setEnginesOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const bg = SEARCH_CARD_BG;
  const inputBg = SEARCH_INPUT_BG;
  const fontColor = SEARCH_FONT_COLOR;
  const activeEngine = resolveSearchEngine(data.searchEngine);
  const activeCatIdx = Math.max(0, SEARCH_CATEGORIES.indexOf(data.searchCategory));

  const catLabels: Record<SearchCategory, string> = {
    web: t.web,
    images: t.images,
    news: t.news,
    videos: t.videos,
  };

  return (
    <div
      ref={cardRef}
      onMouseEnter={() => warmUpOrigin(getSearchEngineOrigin(activeEngine))}
      aria-hidden={hidden || undefined}
      className={`relative flex h-full w-full flex-col justify-center gap-[1.8vmin] rounded-[3vmin] px-[2.4vmin] py-[1.6vmin] select-none shadow-[0_14px_34px_rgba(0,0,0,0.22)] transition-opacity duration-150 ${
        hidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{ backgroundColor: bg }}
    >
      <div className="relative shrink-0 rounded-full bg-black/15 p-[0.4vmin]">
        <div className="relative grid grid-cols-4 items-center">
          <div
            className="pointer-events-none absolute inset-y-0 left-0 w-1/4 rounded-full bg-white/22 transition-transform duration-200 ease-out"
            style={{ transform: `translateX(${activeCatIdx * 100}%)` }}
          />
          {SEARCH_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onUpdate({ searchCategory: cat });
              }}
              style={{ color: fontColor }}
              className={`relative z-10 rounded-full py-[0.8vmin] text-center text-[1.6vmin] leading-none transition-opacity duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-current/60 ${
                data.searchCategory === cat
                  ? 'opacity-100 font-semibold'
                  : 'opacity-70 hover:opacity-100 font-medium'
              }`}
            >
              {catLabels[cat]}
            </button>
          ))}
        </div>
      </div>

      <div
        onClick={() => {
          if (!enginesOpen) {
            const rect = cardRef.current?.getBoundingClientRect();
            onOpenModal?.(
              rect
                ? {
                    left: rect.left,
                    top: rect.top,
                    width: rect.width,
                    height: rect.height,
                  }
                : undefined
            );
          }
        }}
        className="group relative flex h-[6.4vmin] min-h-[38px] shrink-0 w-full items-center rounded-[1.8vmin] px-[1.3vmin] cursor-text overflow-hidden transition duration-200 hover:brightness-108"
        style={{ backgroundColor: inputBg }}
      >
        {enginesOpen ? (
          <div
            className="flex w-full items-center justify-around px-1"
            onClick={(e) => e.stopPropagation()}
          >
            {SEARCH_ENGINES.map((eng) => (
              <button
                key={eng}
                type="button"
                onClick={() => {
                  onUpdate({ searchEngine: eng });
                  setEnginesOpen(false);
                }}
                className={`flex h-[4.4vmin] w-[4.4vmin] items-center justify-center rounded-full transition duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-current/60 ${
                  activeEngine === eng ? 'bg-white/25' : 'hover:bg-white/15'
                }`}
              >
                <EngineSvg engine={eng} className="h-[2.6vmin] w-[2.6vmin]" />
              </button>
            ))}
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setEnginesOpen(true);
              }}
              aria-label={t.searchEngine}
              className="flex h-[4.4vmin] w-[4.4vmin] shrink-0 items-center justify-center rounded-full bg-white/12 hover:bg-white/22 transition duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-current/60"
            >
              <EngineSvg engine={activeEngine} className="h-[2.6vmin] w-[2.6vmin]" />
            </button>
            <span
              className="ml-[1.3vmin] flex-1 truncate text-[1.75vmin] font-medium opacity-85"
              style={{ color: fontColor }}
            >
              {t.searchPlaceholder}
            </span>
            <div
              className="flex h-[4.2vmin] w-[4.2vmin] shrink-0 items-center justify-center rounded-[1.2vmin] bg-white/12 group-hover:bg-white/22 transition duration-200"
              style={{ color: fontColor }}
            >
              <Search className="h-[2.1vmin] w-[2.1vmin] opacity-90" />
            </div>
          </>
        )}
      </div>
    </div>
  );
};
