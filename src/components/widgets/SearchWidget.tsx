import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Globe,
  Image as ImageIcon,
  Newspaper,
  Search,
  Sparkles,
  SquarePlay,
} from 'lucide-react';
import type {
  SearchCategory,
  SearchData,
  SearchEngine,
  SearchWidgetStyle,
} from '../../types';
import { getSearchEngineOrigin, warmUpOrigin } from '../../platform/browser';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { useMacMenuMotion } from '../../hooks/useMacMenuMotion';
import { getUnscaledElementOriginRect } from '../../utils/originRect';
import {
  getWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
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
export const SEARCH_WIDGET_STYLES: SearchWidgetStyle[] = ['banner', 'poster', 'tabs'];
export const DEFAULT_SEARCH_WIDGET_STYLE: SearchWidgetStyle = 'poster';

export interface SearchCategoryTheme {
  accent: string;
  accentDark: string;
  gradFrom: string;
  gradTo: string;
  deepFrom: string;
  deepTo: string;
}

export const SEARCH_CATEGORY_THEMES: Record<SearchCategory, SearchCategoryTheme> = {
  web: {
    accent: '#007aff',
    accentDark: '#3898ff',
    gradFrom: '#0062e6',
    gradTo: '#33a3ff',
    deepFrom: '#0a46a6',
    deepTo: '#1668db',
  },
  ai: {
    accent: '#7c3aed',
    accentDark: '#a78bfa',
    gradFrom: '#6d28d9',
    gradTo: '#b347ea',
    deepFrom: '#43168e',
    deepTo: '#6c24bd',
  },
  images: {
    accent: '#ea580c',
    accentDark: '#fb923c',
    gradFrom: '#e65100',
    gradTo: '#fb923c',
    deepFrom: '#9a3412',
    deepTo: '#c2410c',
  },
  videos: {
    accent: '#e11d48',
    accentDark: '#fb7185',
    gradFrom: '#be123c',
    gradTo: '#fb7185',
    deepFrom: '#881337',
    deepTo: '#be123c',
  },
  news: {
    accent: '#0d9488',
    accentDark: '#2dd4bf',
    gradFrom: '#0f766e',
    gradTo: '#2dd4bf',
    deepFrom: '#115e59',
    deepTo: '#0d9488',
  },
};

export function resolveSearchWidgetStyle(raw: string | undefined): SearchWidgetStyle {
  return SEARCH_WIDGET_STYLES.includes(raw as SearchWidgetStyle)
    ? (raw as SearchWidgetStyle)
    : DEFAULT_SEARCH_WIDGET_STYLE;
}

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

export const SEARCH_ENGINE_META: Record<
  SearchEngine,
  { icon: string; brandColor: string; domain: string }
> = {
  google: {
    icon: './static/images/bookmarks/google.svg',
    brandColor: '#2563eb',
    domain: 'google.com',
  },
  bing: {
    icon: './static/svg/bing.svg',
    brandColor: '#0078d4',
    domain: 'cn.bing.com',
  },
  baidu: {
    icon: './static/images/bookmarks/baidu.svg',
    brandColor: '#306cff',
    domain: 'baidu.com',
  },
};

export function getDefaultSearchEngineByLang(lang?: string): SearchEngine {
  return lang === 'zh-CN' ? 'baidu' : 'google';
}

export function resolveSearchEngine(
  engine: string | undefined,
  lang?: string
): SearchEngine {
  return SEARCH_ENGINES.includes(engine as SearchEngine)
    ? (engine as SearchEngine)
    : getDefaultSearchEngineByLang(lang);
}

export const EngineSvg: React.FC<{ engine: SearchEngine; className?: string }> = ({
  engine,
  className = 'h-[28px] w-[28px]',
}) => (
  <img
    src={SEARCH_ENGINE_META[engine].icon}
    alt={engine}
    draggable={false}
    className={`rounded-full object-contain ${className}`}
  />
);

export interface SearchEngineMenuProps {
  open: boolean;
  activeEngine: SearchEngine;
  isDark: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  placement?: 'top' | 'bottom';
  className?: string;
  onSelect: (engine: SearchEngine) => void;
  onClose: () => void;
}

const ENGINE_MENU_WIDTH = 216;
const ENGINE_MENU_HEIGHT = 176;
const ENGINE_MENU_GAP = 10;
const ENGINE_MENU_VIEWPORT_PAD = 12;

export const SearchEngineMenu: React.FC<SearchEngineMenuProps> = ({
  open,
  activeEngine,
  isDark,
  anchorRef,
  placement = 'bottom',
  className = '',
  onSelect,
  onClose,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const [triggerState, setTriggerState] = useState<{
    x: number;
    y: number;
    resolvedPlacement: 'top' | 'bottom';
  } | null>(null);
  const [highlightedIdx, setHighlightedIdx] = useState(() =>
    Math.max(0, SEARCH_ENGINES.indexOf(activeEngine))
  );

  useEffect(() => {
    if (!open) {
      setTriggerState(null);
      return;
    }
    const anchorEl = anchorRef.current;
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const vh = window.innerHeight;
    let resolvedPlacement: 'top' | 'bottom' = placement;
    const spaceBelow = vh - rect.bottom - ENGINE_MENU_GAP - ENGINE_MENU_VIEWPORT_PAD;
    const spaceAbove = rect.top - ENGINE_MENU_GAP - ENGINE_MENU_VIEWPORT_PAD;
    if (placement === 'bottom' && spaceBelow < ENGINE_MENU_HEIGHT && spaceAbove > spaceBelow) {
      resolvedPlacement = 'top';
    } else if (placement === 'top' && spaceAbove < ENGINE_MENU_HEIGHT && spaceBelow > spaceAbove) {
      resolvedPlacement = 'bottom';
    }

    const y =
      resolvedPlacement === 'bottom'
        ? rect.bottom + ENGINE_MENU_GAP
        : Math.max(ENGINE_MENU_VIEWPORT_PAD, rect.top - ENGINE_MENU_GAP - ENGINE_MENU_HEIGHT);
    setTriggerState({ x: rect.left, y, resolvedPlacement });
  }, [open, anchorRef, placement]);

  const { menuRef, coords, transformOrigin, isClosing, requestClose } = useMacMenuMotion({
    open: Boolean(open && triggerState),
    position: triggerState ? { x: triggerState.x, y: triggerState.y } : null,
    onClose,
    viewportPadding: ENGINE_MENU_VIEWPORT_PAD,
    fallbackWidth: ENGINE_MENU_WIDTH,
    fallbackHeight: ENGINE_MENU_HEIGHT,
  });

  useEffect(() => {
    if (!open) return;
    const idx = SEARCH_ENGINES.indexOf(activeEngine);
    setHighlightedIdx(idx >= 0 ? idx : 0);
  }, [open, activeEngine]);

  useEffect(() => {
    if (!open) return;
    const current = SEARCH_ENGINES[highlightedIdx];
    if (current) {
      warmUpOrigin(getSearchEngineOrigin(current, lang));
    }
  }, [open, highlightedIdx, lang]);

  useEffect(() => {
    if (!open || !triggerState) return;

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        (menuRef.current && target && menuRef.current.contains(target)) ||
        (anchorRef.current && target && anchorRef.current.contains(target))
      ) {
        return;
      }
      requestClose();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      const targetTag = (document.activeElement as HTMLElement | null)?.tagName;
      const isTextInput =
        targetTag === 'INPUT' ||
        targetTag === 'TEXTAREA' ||
        (document.activeElement as HTMLElement | null)?.isContentEditable;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        requestClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx((prev) => (prev + 1) % SEARCH_ENGINES.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx((prev) => (prev - 1 + SEARCH_ENGINES.length) % SEARCH_ENGINES.length);
        return;
      }
      if (e.key === 'Enter' && !isTextInput) {
        e.preventDefault();
        e.stopPropagation();
        const picked = SEARCH_ENGINES[highlightedIdx];
        if (picked) {
          onSelect(picked);
          requestClose();
        }
        return;
      }
      if (!isTextInput && (e.key === '1' || e.key === '2' || e.key === '3')) {
        const idx = Number(e.key) - 1;
        const picked = SEARCH_ENGINES[idx];
        if (picked) {
          e.preventDefault();
          e.stopPropagation();
          onSelect(picked);
          requestClose();
        }
      }
    };

    const onWindowChange = () => requestClose();

    window.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onWindowChange);
    return () => {
      window.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onWindowChange);
    };
  }, [open, triggerState, highlightedIdx, lang, anchorRef, menuRef, onSelect, requestClose]);

  if (!open || !triggerState) return null;

  const resolvedOrigin =
    triggerState.resolvedPlacement === 'top' ? '22px 100%' : transformOrigin;

  return createPortal(
    <div
      ref={menuRef}
      role="listbox"
      data-search-engine-menu="true"
      aria-label={t.searchEngineSwitchTitle}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        width: `${ENGINE_MENU_WIDTH}px`,
        transformOrigin: resolvedOrigin,
        fontFamily: MAC_SYSTEM_FONT,
        boxShadow: isDark
          ? '0 22px 48px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.10), inset 0 0 0 1px rgba(255, 255, 255, 0.08)'
          : '0 18px 42px rgba(15, 23, 42, 0.14), inset 0 0 0 1px rgba(0, 0, 0, 0.055)',
      }}
      className={`fixed z-[10980] rounded-[20px] p-2.5 select-none will-change-transform ${
        isClosing ? 'pointer-events-none' : ''
      } ${isDark ? 'bg-[#242428] text-white' : 'bg-white text-[#1c1c1e]'} ${className}`}
    >
      <div className="space-y-1">
        {SEARCH_ENGINES.map((eng, idx) => {
          const meta = SEARCH_ENGINE_META[eng];
          const selected = activeEngine === eng;
          const highlighted = highlightedIdx === idx;
          return (
            <button
              key={eng}
              type="button"
              role="option"
              aria-selected={selected}
              onMouseEnter={() => {
                setHighlightedIdx(idx);
                warmUpOrigin(getSearchEngineOrigin(eng, lang));
              }}
              onClick={() => {
                onSelect(eng);
                requestClose();
              }}
              style={
                selected
                  ? {
                      backgroundColor: isDark
                        ? `${meta.brandColor}26`
                        : `${meta.brandColor}12`,
                    }
                  : undefined
              }
              className={`flex w-full items-center justify-between gap-3 rounded-[12px] px-3 py-2.5 text-left transition-colors duration-120 cursor-pointer focus:outline-none ${
                selected
                  ? ''
                  : highlighted
                  ? isDark
                    ? 'bg-white/[0.08]'
                    : 'bg-black/[0.04]'
                  : isDark
                  ? 'hover:bg-white/[0.07]'
                  : 'hover:bg-black/[0.035]'
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full ${
                    isDark ? 'bg-white p-[2px]' : 'bg-white ring-1 ring-black/[0.05]'
                  }`}
                >
                  <EngineSvg engine={eng} className="h-full w-full" />
                </span>
                <div className="min-w-0 space-y-0.5 leading-none">
                  <div
                    className={`truncate text-[13.5px] font-medium ${
                      isDark ? 'text-white' : 'text-[#1c1c1e]'
                    }`}
                  >
                    {SEARCH_ENGINE_LABELS[eng]}
                  </div>
                  <div
                    className={`truncate text-[11px] font-normal ${
                      isDark ? 'text-white/46' : 'text-[#8e8e93]'
                    }`}
                  >
                    {eng === 'bing' ? (lang === 'zh-CN' ? 'cn.bing.com' : 'www.bing.com') : meta.domain}
                  </div>
                </div>
              </div>

              {selected && (
                <Check
                  className="h-4 w-4 shrink-0 stroke-[2.4]"
                  style={{ color: isDark ? '#5eb0ff' : meta.brandColor }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>,
    document.body
  );
};

export const CategoryIcon: React.FC<{
  category: SearchCategory;
  className?: string;
  strokeWidth?: number;
}> = ({ category, className = 'h-full w-full', strokeWidth = 2 }) => {
  switch (category) {
    case 'web':
      return <Globe className={className} strokeWidth={strokeWidth} />;
    case 'ai':
      return <Sparkles className={className} strokeWidth={strokeWidth} />;
    case 'images':
      return <ImageIcon className={className} strokeWidth={strokeWidth} />;
    case 'videos':
      return <SquarePlay className={className} strokeWidth={strokeWidth} />;
    case 'news':
      return <Newspaper className={className} strokeWidth={strokeWidth} />;
  }
};

function getOuterSurfaceStyle(
  style: SearchWidgetStyle,
  theme: SearchCategoryTheme,
  isDark: boolean
): React.CSSProperties {
  if (style === 'poster') {
    const from = isDark ? theme.deepFrom : theme.gradFrom;
    const to = isDark ? theme.deepTo : theme.gradTo;
    return {
      background: `radial-gradient(circle at 88% 12%, rgba(255,255,255,0.24), transparent 52%), linear-gradient(135deg, ${from} 0%, ${to} 100%)`,
      boxShadow: isDark
        ? `0 18px 38px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.24)`
        : `0 16px 34px ${theme.accent}42, inset 0 1px 0 rgba(255, 255, 255, 0.34)`,
      fontFamily: MAC_SYSTEM_FONT,
    };
  }

  if (style === 'tabs') {
    const from = isDark ? theme.deepFrom : theme.gradFrom;
    const to = isDark ? theme.deepTo : theme.gradTo;
    return {
      background: `linear-gradient(135deg, ${from} 0%, ${to} 100%)`,
      boxShadow: isDark
        ? '0 16px 36px rgba(0, 0, 0, 0.44), inset 0 1px 0 rgba(255, 255, 255, 0.14)'
        : '0 14px 32px rgba(15, 23, 42, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.24)',
      fontFamily: MAC_SYSTEM_FONT,
    };
  }

  return {
    ...getWidgetSurfaceStyle({ isDark }),
    fontFamily: MAC_SYSTEM_FONT,
  };
}

interface SearchWidgetViewProps {
  data: SearchData;
  isDark: boolean;
  interactive: boolean;
  enginesOpen?: boolean;
  engineTriggerRef?: React.RefObject<HTMLButtonElement | null>;
  onToggleEngines?: () => void;
  onCloseEngines?: () => void;
  onSelectEngine?: (engine: SearchEngine) => void;
  onSelectCategory?: (category: SearchCategory) => void;
  onOpenSearch?: () => void;
}

const SearchWidgetView: React.FC<SearchWidgetViewProps> = ({
  data,
  isDark,
  interactive,
  enginesOpen = false,
  engineTriggerRef,
  onToggleEngines,
  onCloseEngines,
  onSelectEngine,
  onSelectCategory,
  onOpenSearch,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const widgetStyle = resolveSearchWidgetStyle(data.style);
  const activeEngine = resolveSearchEngine(data.searchEngine, lang);
  const categories = resolveSearchCategories(data.searchCategories);
  const activeCategory = resolveActiveSearchCategory(data.searchCategory, categories);
  const theme = SEARCH_CATEGORY_THEMES[activeCategory];
  const accent = isDark ? theme.accentDark : theme.accent;
  const isFive = categories.length === 5;
  const bodyBg = isDark ? '#1c1c1e' : '#ffffff';
  const mutedTextColor = isDark ? 'rgba(255,255,255,0.56)' : '#8e8e93';
  const headerGrad = `linear-gradient(125deg, ${
    isDark ? theme.deepFrom : theme.gradFrom
  } 0%, ${isDark ? theme.deepTo : theme.gradTo} 100%)`;

  const catLabels: Record<SearchCategory, string> = {
    web: t.web,
    ai: t.aiSearch,
    images: t.images,
    news: t.news,
    videos: t.videos,
  };

  const catSubtitles: Record<SearchCategory, string> = {
    web: t.searchSubtitleWeb,
    ai: t.searchSubtitleAi,
    images: t.searchSubtitleImages,
    news: t.searchSubtitleNews,
    videos: t.searchSubtitleVideos,
  };

  const catPlaceholders: Record<SearchCategory, string> = {
    web: t.searchPlaceholderWeb,
    ai: t.searchPlaceholderAi,
    images: t.searchPlaceholderImages,
    news: t.searchPlaceholderNews,
    videos: t.searchPlaceholderVideos,
  };

  const renderEngineMenu = (dropDown: boolean) => {
    if (!interactive || !engineTriggerRef) return null;
    return (
      <SearchEngineMenu
        open={enginesOpen}
        activeEngine={activeEngine}
        isDark={isDark}
        anchorRef={engineTriggerRef}
        placement={dropDown ? 'bottom' : 'top'}
        onSelect={(eng) => onSelectEngine?.(eng)}
        onClose={() => {
          onCloseEngines?.();
          engineTriggerRef.current?.focus();
        }}
      />
    );
  };

  if (widgetStyle === 'poster') {
    return (
      <div className="relative flex h-full w-full flex-col justify-between rounded-[inherit] p-[10cqh]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
        >
          <div className="absolute -right-[10cqh] -top-[10cqh] h-[72cqh] w-[72cqh] rotate-[10deg] text-white/15 transition-colors duration-200">
            <CategoryIcon category={activeCategory} strokeWidth={1.6} />
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between gap-[5cqh]">
          <div className="relative flex min-w-0 items-center gap-[5cqh]">
            {interactive ? (
              <button
                ref={engineTriggerRef}
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleEngines?.();
                }}
                aria-label={t.searchEngine}
                aria-haspopup="listbox"
                aria-expanded={enginesOpen}
                className="flex h-[22.5cqh] w-[22.5cqh] shrink-0 items-center justify-center rounded-full bg-white p-[1.8cqh] shadow-md transition-transform duration-150 active:scale-[0.94] cursor-pointer"
              >
                <EngineSvg engine={activeEngine} className="h-full w-full" />
              </button>
            ) : (
              <div className="flex h-[22.5cqh] w-[22.5cqh] shrink-0 items-center justify-center rounded-full bg-white p-[1.8cqh] shadow-md">
                <EngineSvg engine={activeEngine} className="h-full w-full" />
              </div>
            )}
            {renderEngineMenu(true)}
            <div className="min-w-0 leading-tight text-white">
              <div className="truncate text-[9.2cqh] font-semibold">
                {catLabels[activeCategory]}
              </div>
              <div className="truncate text-[7.2cqh] text-white/80">
                {SEARCH_ENGINE_LABELS[activeEngine]} · {catSubtitles[activeCategory]}
              </div>
            </div>
          </div>

          <div
            className={`flex shrink-0 items-center ${
              isFive ? 'gap-[1.5cqh]' : 'gap-[2.5cqh]'
            } rounded-full bg-white/18 p-[2.2cqh]`}
            style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)' }}
          >
            {categories.map((cat) => {
              const active = activeCategory === cat;
              const catTheme = SEARCH_CATEGORY_THEMES[cat];
              const sizeClass = isFive
                ? 'h-[16.2cqh] w-[16.2cqh]'
                : 'h-[17.5cqh] w-[17.5cqh]';
              const iconClass = isFive ? 'h-[8.8cqh] w-[8.8cqh]' : 'h-[9.5cqh] w-[9.5cqh]';
              const btnStyle: React.CSSProperties = active
                ? {
                    backgroundColor: '#ffffff',
                    color: catTheme.accent,
                    boxShadow: '0 3px 8px rgba(0,0,0,0.18)',
                  }
                : { color: 'rgba(255,255,255,0.92)' };

              return interactive ? (
                <button
                  key={cat}
                  type="button"
                  title={catLabels[cat]}
                  aria-label={catLabels[cat]}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectCategory?.(cat);
                  }}
                  style={btnStyle}
                  className={`flex ${sizeClass} items-center justify-center rounded-full transition duration-150 active:scale-[0.94] cursor-pointer focus:outline-none ${
                    active ? '' : 'hover:bg-white/14'
                  }`}
                >
                  <CategoryIcon category={cat} className={iconClass} strokeWidth={2.1} />
                </button>
              ) : (
                <span
                  key={cat}
                  style={btnStyle}
                  className={`flex ${sizeClass} items-center justify-center rounded-full`}
                >
                  <CategoryIcon category={cat} className={iconClass} strokeWidth={2.1} />
                </span>
              );
            })}
          </div>
        </div>

        <div
          onClick={interactive ? onOpenSearch : undefined}
          style={{
            backgroundColor: isDark ? 'rgba(18,18,22,0.88)' : 'rgba(255,255,255,0.96)',
            boxShadow: '0 10px 24px rgba(0,0,0,0.18)',
          }}
          className={`relative z-10 flex h-[32cqh] w-full shrink-0 items-center gap-[5cqh] rounded-[10cqh] pl-[7.5cqh] pr-[3.2cqh] ${
            interactive
              ? 'cursor-text transition-transform duration-150 active:scale-[0.985]'
              : ''
          }`}
        >
          <Search
            className="h-[10.8cqh] w-[10.8cqh] shrink-0"
            style={{ color: accent }}
            strokeWidth={2.2}
          />
          <span
            className="flex-1 truncate text-[8.4cqh] font-medium"
            style={{ color: isDark ? 'rgba(255,255,255,0.68)' : '#636366' }}
          >
            {catPlaceholders[activeCategory]}
          </span>
          <span
            style={{
              background: `linear-gradient(135deg, ${theme.gradFrom}, ${theme.gradTo})`,
              boxShadow: `0 4px 12px ${theme.accent}4a`,
            }}
            className="flex h-[24cqh] w-[24cqh] shrink-0 items-center justify-center rounded-[7.5cqh] text-white"
          >
            <ArrowRight className="h-[11cqh] w-[11cqh]" strokeWidth={2.4} />
          </span>
        </div>
      </div>
    );
  }

  if (widgetStyle === 'tabs') {
    return (
      <div className="relative flex h-full w-full flex-col rounded-[inherit]">
        <div className="flex h-[32cqh] shrink-0 items-end gap-[2.2cqh] px-[7.5cqh] pt-[7.5cqh]">
          {categories.map((cat, idx) => {
            const active = activeCategory === cat;
            const catTheme = SEARCH_CATEGORY_THEMES[cat];
            const catAccent = isDark ? catTheme.accentDark : catTheme.accent;

            if (active) {
              return (
                <div
                  key={cat}
                  style={{ backgroundColor: bodyBg, color: catAccent }}
                  className="relative z-10 flex h-[24.5cqh] min-w-0 flex-[1.55] items-center justify-center rounded-t-[9.5cqh]"
                >
                  {idx > 0 && (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 12 12"
                      className="pointer-events-none absolute -left-[7.6cqh] bottom-0 h-[7.8cqh] w-[7.8cqh]"
                    >
                      <path d="M12 0v12H0a12 12 0 0 0 12-12Z" fill={bodyBg} />
                    </svg>
                  )}
                  {idx < categories.length - 1 && (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 12 12"
                      className="pointer-events-none absolute -right-[7.6cqh] bottom-0 h-[7.8cqh] w-[7.8cqh]"
                    >
                      <path d="M0 0v12h12A12 12 0 0 1 0 0Z" fill={bodyBg} />
                    </svg>
                  )}
                  {interactive ? (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectCategory?.(cat);
                      }}
                      className="flex h-full w-full min-w-0 items-center justify-center gap-[3.6cqh] px-[5cqh] text-[8.3cqh] font-semibold leading-none cursor-pointer focus:outline-none"
                    >
                      <CategoryIcon
                        category={cat}
                        className="h-[9.6cqh] w-[9.6cqh] shrink-0"
                        strokeWidth={2.15}
                      />
                      <span className="truncate">{catLabels[cat]}</span>
                    </button>
                  ) : (
                    <span className="flex h-full w-full min-w-0 items-center justify-center gap-[3.6cqh] px-[5cqh] text-[8.3cqh] font-semibold leading-none">
                      <CategoryIcon
                        category={cat}
                        className="h-[9.6cqh] w-[9.6cqh] shrink-0"
                        strokeWidth={2.15}
                      />
                      <span className="truncate">{catLabels[cat]}</span>
                    </span>
                  )}
                </div>
              );
            }

            return interactive ? (
              <button
                key={cat}
                type="button"
                title={catLabels[cat]}
                aria-label={catLabels[cat]}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectCategory?.(cat);
                }}
                className="flex h-[21.5cqh] min-w-0 flex-1 items-center justify-center rounded-t-[6.5cqh] text-white/80 transition-colors duration-150 hover:bg-white/12 hover:text-white cursor-pointer focus:outline-none"
              >
                <CategoryIcon
                  category={cat}
                  className="h-[9.6cqh] w-[9.6cqh] shrink-0"
                  strokeWidth={2.05}
                />
              </button>
            ) : (
              <span
                key={cat}
                className="flex h-[21.5cqh] min-w-0 flex-1 items-center justify-center text-white/80"
              >
                <CategoryIcon
                  category={cat}
                  className="h-[9.6cqh] w-[9.6cqh] shrink-0"
                  strokeWidth={2.05}
                />
              </span>
            );
          })}
        </div>

        <div
          style={{ backgroundColor: bodyBg }}
          className="flex flex-1 items-center rounded-b-[inherit] px-[9.5cqh]"
        >
          <div
            onClick={interactive ? onOpenSearch : undefined}
            style={{
              backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#f2f2f7',
              boxShadow: isDark
                ? 'inset 0 0 0 1px rgba(255,255,255,0.07)'
                : 'inset 0 0 0 1px rgba(15,23,42,0.05)',
            }}
            className={`relative flex h-[34.5cqh] w-full items-center rounded-[10.5cqh] pl-[5.5cqh] pr-[3.6cqh] ${
              interactive
                ? 'cursor-text transition-transform duration-150 active:scale-[0.985]'
                : ''
            }`}
          >
            <div className="relative flex shrink-0 items-center">
              {interactive ? (
                <button
                  ref={engineTriggerRef}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleEngines?.();
                  }}
                  aria-label={t.searchEngine}
                  aria-haspopup="listbox"
                  aria-expanded={enginesOpen}
                  className={`flex h-[23cqh] items-center gap-[2.4cqh] rounded-[6.5cqh] px-[3.2cqh] transition-colors duration-150 cursor-pointer ${
                    enginesOpen
                      ? isDark
                        ? 'bg-white/14'
                        : 'bg-black/[0.07]'
                      : isDark
                      ? 'hover:bg-white/10'
                      : 'hover:bg-black/[0.05]'
                  }`}
                >
                  <EngineSvg engine={activeEngine} className="h-[14cqh] w-[14cqh]" />
                  <ChevronDown
                    className={`h-[7.8cqh] w-[7.8cqh] transition-transform duration-150 ${
                      enginesOpen ? 'rotate-180' : ''
                    }`}
                    style={{ color: mutedTextColor }}
                  />
                </button>
              ) : (
                <div className="flex h-[23cqh] items-center gap-[2.4cqh] px-[3.2cqh]">
                  <EngineSvg engine={activeEngine} className="h-[14cqh] w-[14cqh]" />
                  <ChevronDown
                    className="h-[7.8cqh] w-[7.8cqh]"
                    style={{ color: mutedTextColor }}
                  />
                </div>
              )}
              {renderEngineMenu(false)}
              <span
                aria-hidden="true"
                className="mx-[4.6cqh] h-[13cqh] w-px shrink-0"
                style={{
                  backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.09)',
                }}
              />
            </div>

            <span
              className="flex-1 truncate text-[8.4cqh] font-normal"
              style={{ color: mutedTextColor }}
            >
              {catPlaceholders[activeCategory]}
            </span>

            <span
              style={{ backgroundColor: theme.accent }}
              className="flex h-[24cqh] w-[24cqh] shrink-0 items-center justify-center rounded-[7.5cqh] text-white"
            >
              <Search className="h-[10.8cqh] w-[10.8cqh]" strokeWidth={2.2} />
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full flex-col rounded-[inherit]">
      <div
        style={{ background: headerGrad }}
        className="flex items-center justify-between gap-[5cqh] rounded-t-[inherit] px-[9.5cqh] pt-[8.5cqh] pb-[7.5cqh] text-white"
      >
        <div className="relative flex min-w-0 items-center gap-[5cqh]">
          {interactive ? (
            <button
              ref={engineTriggerRef}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onToggleEngines?.();
              }}
              aria-label={t.searchEngine}
              aria-haspopup="listbox"
              aria-expanded={enginesOpen}
              className="flex h-[22.5cqh] w-[22.5cqh] shrink-0 items-center justify-center rounded-full bg-white p-[1.8cqh] shadow-sm transition-transform duration-150 active:scale-[0.94] cursor-pointer"
            >
              <EngineSvg engine={activeEngine} className="h-full w-full" />
            </button>
          ) : (
            <div className="flex h-[22.5cqh] w-[22.5cqh] shrink-0 items-center justify-center rounded-full bg-white p-[1.8cqh] shadow-sm">
              <EngineSvg engine={activeEngine} className="h-full w-full" />
            </div>
          )}
          {renderEngineMenu(true)}
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[8.4cqh] font-semibold">
              {catLabels[activeCategory]}
            </div>
            <div className="truncate text-[7.2cqh] text-white/82">
              {SEARCH_ENGINE_LABELS[activeEngine]}
            </div>
          </div>
        </div>

        <div
          className={`flex shrink-0 items-center ${
            isFive ? 'gap-[1.5cqh]' : 'gap-[2.5cqh]'
          } rounded-full bg-black/15 p-[2.2cqh]`}
        >
          {categories.map((cat) => {
            const active = activeCategory === cat;
            const catTheme = SEARCH_CATEGORY_THEMES[cat];
            const sizeClass = isFive
              ? 'h-[16.2cqh] w-[16.2cqh]'
              : 'h-[17.5cqh] w-[17.5cqh]';
            const iconClass = isFive ? 'h-[8.8cqh] w-[8.8cqh]' : 'h-[9.5cqh] w-[9.5cqh]';
            const btnStyle: React.CSSProperties = active
              ? {
                  backgroundColor: '#ffffff',
                  color: catTheme.accent,
                  boxShadow: '0 2px 6px rgba(0,0,0,0.16)',
                }
              : { color: 'rgba(255,255,255,0.88)' };

            return interactive ? (
              <button
                key={cat}
                type="button"
                title={catLabels[cat]}
                aria-label={catLabels[cat]}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectCategory?.(cat);
                }}
                style={btnStyle}
                className={`flex ${sizeClass} items-center justify-center rounded-full transition duration-150 active:scale-[0.94] cursor-pointer focus:outline-none ${
                  active ? '' : 'hover:bg-white/14'
                }`}
              >
                <CategoryIcon category={cat} className={iconClass} strokeWidth={2.1} />
              </button>
            ) : (
              <span
                key={cat}
                style={btnStyle}
                className={`flex ${sizeClass} items-center justify-center rounded-full`}
              >
                <CategoryIcon category={cat} className={iconClass} strokeWidth={2.1} />
              </span>
            );
          })}
        </div>
      </div>

      <div className="flex flex-1 items-center rounded-b-[inherit] px-[9.5cqh] py-[7cqh]">
        <div
          onClick={interactive ? onOpenSearch : undefined}
          style={{
            backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#f2f2f7',
            boxShadow: isDark
              ? 'inset 0 0 0 1px rgba(255,255,255,0.08)'
              : 'inset 0 0 0 1px rgba(15,23,42,0.05)',
          }}
          className={`flex h-[32cqh] w-full items-center gap-[5cqh] rounded-[10cqh] pl-[7.5cqh] pr-[3.2cqh] ${
            interactive
              ? 'cursor-text transition-transform duration-150 active:scale-[0.985]'
              : ''
          }`}
        >
          <Search
            className="h-[10.8cqh] w-[10.8cqh] shrink-0"
            style={{ color: accent }}
            strokeWidth={2.2}
          />
          <span
            className="flex-1 truncate text-[8.4cqh] font-normal"
            style={{ color: mutedTextColor }}
          >
            {catPlaceholders[activeCategory]}
          </span>
          <span
            style={{ backgroundColor: theme.accent }}
            className="flex h-[23cqh] shrink-0 items-center gap-[2.2cqh] rounded-[7.5cqh] px-[7cqh] text-[7.5cqh] font-semibold leading-none text-white"
          >
            <span>{t.searchActionLabel}</span>
            <ArrowRight className="h-[8.6cqh] w-[8.6cqh]" strokeWidth={2.4} />
          </span>
        </div>
      </div>
    </div>
  );
};

export const SearchWidgetCompactPreview: React.FC<{
  data: SearchData;
  isDark: boolean;
}> = ({ data, isDark }) => {
  const widgetStyle = resolveSearchWidgetStyle(data.style);
  const categories = resolveSearchCategories(data.searchCategories);
  const activeCategory = resolveActiveSearchCategory(data.searchCategory, categories);
  const theme = SEARCH_CATEGORY_THEMES[activeCategory];

  return (
    <div
      className="h-full w-full rounded-[inherit] select-none"
      style={{
        containerType: 'size',
        fontFamily: MAC_SYSTEM_FONT,
        ...(widgetStyle === 'banner' ? {} : getOuterSurfaceStyle(widgetStyle, theme, isDark)),
        ...(widgetStyle === 'banner' ? {} : { boxShadow: 'none' }),
      }}
    >
      <SearchWidgetView data={data} isDark={isDark} interactive={false} />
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
  const surface = useWidgetSurface();
  const lang = useAppStore((s) => s.settings.lang);
  const [enginesOpen, setEnginesOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const engineTriggerRef = useRef<HTMLButtonElement | null>(null);

  const isDark = surface.isDark;
  const widgetStyle = resolveSearchWidgetStyle(data.style);
  const activeEngine = resolveSearchEngine(data.searchEngine, lang);
  const categories = resolveSearchCategories(data.searchCategories);
  const activeCategory = resolveActiveSearchCategory(data.searchCategory, categories);
  const theme = SEARCH_CATEGORY_THEMES[activeCategory];

  useEffect(() => {
    if (!hidden) return;
    const el = cardRef.current;
    const active = document.activeElement;
    if (el && active instanceof HTMLElement && el.contains(active)) {
      active.blur();
    }
  }, [hidden]);

  return (
    <div
      ref={cardRef}
      data-search-origin-key={originKey}
      onMouseEnter={() => warmUpOrigin(getSearchEngineOrigin(activeEngine, lang))}
      inert={hidden || undefined}
      className={`relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS} select-none ${
        hidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        containerType: 'size',
        ...getOuterSurfaceStyle(widgetStyle, theme, isDark),
      }}
    >
      <SearchWidgetView
        data={data}
        isDark={isDark}
        interactive
        enginesOpen={enginesOpen}
        engineTriggerRef={engineTriggerRef}
        onToggleEngines={() => setEnginesOpen((v) => !v)}
        onCloseEngines={() => setEnginesOpen(false)}
        onSelectEngine={(eng) => {
          onUpdate({ searchEngine: eng });
        }}
        onSelectCategory={(cat) => onUpdate({ searchCategory: cat })}
        onOpenSearch={() => {
          setEnginesOpen(false);
          const rect = getUnscaledElementOriginRect(cardRef.current);
          onOpenModal?.(rect ?? undefined);
        }}
      />
    </div>
  );
};
