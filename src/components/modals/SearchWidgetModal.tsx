import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Bookmark, Check, ChevronDown, Globe, History, Search } from 'lucide-react';
import type { SearchCategory, SearchData } from '../../types';
import {
  activateBrowserTab,
  collectExistingBookmarks,
  fetchSearchSuggestions,
  flattenBookmarkTree,
  formatDisplayDomain,
  getBrowserBookmarkTree,
  getSafeFaviconUrl,
  getSearchEngineOrigin,
  hasOptionalPermissions,
  normalizeUrlForCompare,
  openLink,
  performSearch,
  queryBrowserHistory,
  queryBrowserTabs,
  warmUpOrigin,
  type BrowserHistoryEntry,
  type BrowserTabEntry,
  type FlattenedBookmarkEntry,
} from '../../platform/browser';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { prefersReducedMotion, sampleSpringProgress } from '../../utils/spring';
import {
  EngineSvg,
  SEARCH_CATEGORIES,
  SEARCH_ENGINE_LABELS,
  SEARCH_ENGINES,
  resolveSearchEngine,
  type SearchOriginRect,
} from '../widgets/SearchWidget';
import {
  MAC_BLUE,
  MAC_BLUE_DARK,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from '../widgets/widgetTheme';

const MAX_LOCAL_RESULTS = 5;

type LocalResultSource = 'desktop' | 'tab' | 'bookmark' | 'history';

interface LocalSearchResult {
  key: string;
  source: LocalResultSource;
  title: string;
  url: string;
  domain: string;
  icon?: string;
  tabId?: number;
  windowId?: number;
}

function scoreMatch(title: string, url: string, tokens: string[]): number {
  if (tokens.length === 0) return 0;
  const lowerTitle = title.toLowerCase();
  const lowerUrl = url.toLowerCase();
  let score = 0;
  for (const token of tokens) {
    const inTitle = lowerTitle.indexOf(token);
    const inUrl = lowerUrl.indexOf(token);
    if (inTitle === -1 && inUrl === -1) return 0;
    if (inTitle === 0) score += 30;
    else if (inTitle > 0) score += 20;
    else score += 10;
  }
  return score;
}

const LocalResultIcon: React.FC<{
  item: LocalSearchResult;
  useExtensionFavicon: boolean;
  isDark: boolean;
}> = ({ item, useExtensionFavicon, isDark }) => {
  const [failed, setFailed] = useState(false);
  const src =
    item.icon ||
    getSafeFaviconUrl(item.url, {
      useExtensionFavicon,
      size: 32,
    });

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <span className="flex h-[3.6vmin] w-[3.6vmin] min-h-[26px] min-w-[26px] shrink-0 items-center justify-center overflow-hidden rounded-[0.9vmin] bg-white p-[2px] shadow-xs">
        <img
          src={src}
          alt=""
          className="h-full w-full object-contain rounded-[0.6vmin]"
          onError={() => setFailed(true)}
        />
      </span>
    );
  }

  return (
    <span
      className={`flex h-[3.6vmin] w-[3.6vmin] min-h-[26px] min-w-[26px] shrink-0 items-center justify-center rounded-[0.9vmin] ${
        isDark ? 'bg-white/14 text-white' : 'bg-black/8 text-[#1d1d1f]'
      }`}
    >
      {item.source === 'history' ? (
        <History className="h-[1.8vmin] w-[1.8vmin]" />
      ) : item.source === 'bookmark' ? (
        <Bookmark className="h-[1.8vmin] w-[1.8vmin]" />
      ) : (
        <Globe className="h-[1.8vmin] w-[1.8vmin]" />
      )}
    </span>
  );
};

interface SearchWidgetModalProps {
  open: boolean;
  data: SearchData | null;
  originRect?: SearchOriginRect | null;
  onUpdate: (patch: Partial<SearchData>) => void;
  onClose: () => void;
}

export const SearchWidgetModal: React.FC<SearchWidgetModalProps> = ({
  open,
  data,
  originRect,
  onUpdate,
  onClose,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const screens = useAppStore((s) => s.screens);
  const dock = useAppStore((s) => s.dock);
  const openCase = useAppStore((s) => s.settings.openCase);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [query, setQuery] = useState('');
  const [originalQuery, setOriginalQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [historyHits, setHistoryHits] = useState<BrowserHistoryEntry[]>([]);
  const [openTabs, setOpenTabs] = useState<BrowserTabEntry[]>([]);
  const [browserBookmarks, setBrowserBookmarks] = useState<FlattenedBookmarkEntry[]>([]);
  const [hasFaviconPerm, setHasFaviconPerm] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [enginesOpen, setEnginesOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const closeAnimRef = useRef<Animation | null>(null);
  const isClosingRef = useRef(false);
  const requestSeqRef = useRef(0);
  const hasHistoryPermRef = useRef(false);
  const queryRef = useRef('');

  const desktopBookmarks = useMemo(
    () => collectExistingBookmarks(screens, dock),
    [screens, dock]
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    registerModal();
    requestSeqRef.current += 1;
    hasHistoryPermRef.current = false;
    queryRef.current = '';
    setQuery('');
    setOriginalQuery('');
    setSuggestions([]);
    setHistoryHits([]);
    setHasFaviconPerm(false);
    setActiveIdx(-1);
    setEnginesOpen(false);
    setIsClosing(false);
    isClosingRef.current = false;
    const rafId = requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));

    (async () => {
      const [tabs, canBookmarks, canHistory, canFavicon] = await Promise.all([
        queryBrowserTabs('all'),
        hasOptionalPermissions(['bookmarks']),
        hasOptionalPermissions(['history']),
        hasOptionalPermissions(['favicon']),
      ]);
      if (cancelled) return;
      hasHistoryPermRef.current = canHistory;
      setOpenTabs(tabs);
      setHasFaviconPerm(canFavicon);
      if (canBookmarks) {
        const tree = await getBrowserBookmarkTree();
        if (!cancelled) {
          setBrowserBookmarks(flattenBookmarkTree(tree));
        }
      } else {
        setBrowserBookmarks([]);
      }
      const pendingQuery = queryRef.current.trim();
      if (canHistory && pendingQuery) {
        const seq = requestSeqRef.current;
        const rows = await queryBrowserHistory({
          query: pendingQuery,
          range: 'all',
          sortBy: 'recent',
          maxResults: 30,
        });
        if (!cancelled && seq === requestSeqRef.current) {
          setHistoryHits(rows);
        }
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      if (closeAnimRef.current) {
        closeAnimRef.current.cancel();
        closeAnimRef.current = null;
      }
      hasHistoryPermRef.current = false;
      unregisterModal();
    };
  }, [open, registerModal, unregisterModal]);

  const scheduleSuggestions = useCallback((val: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const seq = ++requestSeqRef.current;
    if (!val.trim()) {
      setSuggestions([]);
      setHistoryHits([]);
      setActiveIdx(-1);
      return;
    }
    debounceRef.current = setTimeout(() => {
      void fetchSearchSuggestions(val).then((suggestList) => {
        if (seq !== requestSeqRef.current) return;
        setSuggestions(suggestList);
        setActiveIdx(-1);
      });

      if (hasHistoryPermRef.current) {
        void queryBrowserHistory({
          query: val,
          range: 'all',
          sortBy: 'recent',
          maxResults: 30,
        }).then((historyList) => {
          if (seq !== requestSeqRef.current) return;
          setHistoryHits(historyList);
        });
      }
    }, 100);
  }, []);

  const effectiveSearchQuery = activeIdx >= 0 ? originalQuery : query;

  const localResults = useMemo<LocalSearchResult[]>(() => {
    const trimmed = effectiveSearchQuery.trim().toLowerCase();
    if (!trimmed) return [];
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];

    const candidates: Array<LocalSearchResult & { rank: number; score: number }> = [];
    const seenUrls = new Set<string>();

    const tryPush = (entry: LocalSearchResult, rank: number, score: number) => {
      if (score <= 0) return;
      const normalizedKey = normalizeUrlForCompare(entry.url);
      if (!normalizedKey || seenUrls.has(normalizedKey)) return;
      seenUrls.add(normalizedKey);
      candidates.push({ ...entry, rank, score });
    };

    for (const bm of desktopBookmarks) {
      const score = scoreMatch(bm.title, bm.url, tokens);
      tryPush(
        {
          key: `desktop-${bm.id}`,
          source: 'desktop',
          title: bm.title,
          url: bm.url,
          domain: formatDisplayDomain(bm.url),
          icon: bm.icon,
        },
        4,
        score
      );
    }

    for (const tab of openTabs) {
      const score = scoreMatch(tab.title, tab.url, tokens);
      tryPush(
        {
          key: `tab-${tab.id ?? tab.url}`,
          source: 'tab',
          title: tab.title,
          url: tab.url,
          domain: formatDisplayDomain(tab.url),
          icon: tab.favIconUrl,
          tabId: tab.id,
          windowId: tab.windowId,
        },
        3,
        score
      );
    }

    for (const bm of browserBookmarks) {
      const score = scoreMatch(bm.title, bm.url, tokens);
      tryPush(
        {
          key: `bm-${bm.id}`,
          source: 'bookmark',
          title: bm.title,
          url: bm.url,
          domain: formatDisplayDomain(bm.url),
        },
        2,
        score
      );
    }

    const sortedHistory = [...historyHits].sort((a, b) => {
      const recencyDiff = b.lastVisitTime - a.lastVisitTime;
      const freqScore = (b.visitCount - a.visitCount) * 3600_000;
      return recencyDiff + freqScore;
    });

    for (const hist of sortedHistory) {
      const score = scoreMatch(hist.title, hist.url, tokens);
      tryPush(
        {
          key: `hist-${hist.id}`,
          source: 'history',
          title: hist.title,
          url: hist.url,
          domain: formatDisplayDomain(hist.url),
        },
        1,
        score
      );
    }

    candidates.sort((a, b) => {
      if (b.rank !== a.rank) return b.rank - a.rank;
      return b.score - a.score;
    });

    return candidates.slice(0, MAX_LOCAL_RESULTS).map(({ rank: _r, score: _s, ...item }) => item);
  }, [effectiveSearchQuery, desktopBookmarks, openTabs, browserBookmarks, historyHits]);

  const clearSearchInput = useCallback(() => {
    requestSeqRef.current += 1;
    queryRef.current = '';
    setQuery('');
    setOriginalQuery('');
    setSuggestions([]);
    setHistoryHits([]);
    setActiveIdx(-1);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  const requestClose = useCallback(() => {
    if (isClosingRef.current) return;
    const el = modalCardRef.current;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!el || reduceMotion || typeof el.animate !== 'function') {
      onClose();
      return;
    }

    isClosingRef.current = true;
    setIsClosing(true);

    let shiftX = 0;
    let shiftY = 8;
    if (originRect) {
      const currentRect = el.getBoundingClientRect();
      if (currentRect.width > 0 && currentRect.height > 0) {
        const dx =
          originRect.left + originRect.width / 2 - (currentRect.left + currentRect.width / 2);
        const dy =
          originRect.top + originRect.height / 2 - (currentRect.top + currentRect.height / 2);
        shiftX = Math.round(dx * 0.22);
        shiftY = Math.round(dy * 0.22);
      }
    }

    let finished = false;
    const finishClose = () => {
      if (finished) return;
      finished = true;
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      closeAnimRef.current = null;
      onClose();
    };

    const anim = prefersReducedMotion()
      ? el.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 140,
          easing: 'ease-out',
          fill: 'forwards',
        })
      : (() => {
          const { values, durationMs } = sampleSpringProgress({
            dampingRatio: 1.0,
            response: 0.2,
            maxDurationMs: 360,
          });
          const keyframes: Keyframe[] = values.map((p) => ({
            transform: `translate3d(${(shiftX * p).toFixed(2)}px, ${(shiftY * p).toFixed(2)}px, 0) scale(${(1 - 0.14 * p).toFixed(4)})`,
            opacity: Math.max(0, 1 - p),
          }));
          keyframes[keyframes.length - 1] = {
            transform: `translate3d(${shiftX}px, ${shiftY}px, 0) scale(0.86)`,
            opacity: 0,
          };
          return el.animate(keyframes, {
            duration: durationMs,
            easing: 'linear',
            fill: 'forwards',
          });
        })();
    closeAnimRef.current = anim;
    anim.onfinish = finishClose;
    closeTimerRef.current = window.setTimeout(finishClose, 420);
  }, [originRect, onClose]);

  useEffect(() => {
    if (!open) return;
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (enginesOpen) {
        setEnginesOpen(false);
        requestAnimationFrame(() => inputRef.current?.focus());
        return;
      }
      if (query.trim() || localResults.length > 0 || suggestions.length > 0) {
        clearSearchInput();
        return;
      }
      requestClose();
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    open,
    enginesOpen,
    query,
    localResults.length,
    suggestions.length,
    clearSearchInput,
    requestClose,
  ]);

  const activeEngine = resolveSearchEngine(data?.searchEngine);

  useEffect(() => {
    if (!open) return;
    warmUpOrigin(getSearchEngineOrigin(activeEngine));
  }, [open, activeEngine]);

  useLayoutEffect(() => {
    const el = modalCardRef.current;
    if (!open || !el || typeof el.animate !== 'function') return;
    if (prefersReducedMotion()) return;

    let shiftX = 0;
    let shiftY = -10;
    if (originRect) {
      const targetRect = el.getBoundingClientRect();
      if (targetRect.width > 0 && targetRect.height > 0) {
        const dx =
          originRect.left + originRect.width / 2 - (targetRect.left + targetRect.width / 2);
        const dy =
          originRect.top + originRect.height / 2 - (targetRect.top + targetRect.height / 2);
        shiftX = Math.round(dx * 0.22);
        shiftY = Math.round(dy * 0.22);
      }
    }

    const { values, durationMs } = sampleSpringProgress({
      dampingRatio: 1.0,
      response: 0.26,
      maxDurationMs: 420,
    });
    const keyframes: Keyframe[] = values.map((p) => ({
      transform: `translate3d(${(shiftX * (1 - p)).toFixed(2)}px, ${(shiftY * (1 - p)).toFixed(2)}px, 0) scale(${(0.86 + 0.14 * p).toFixed(4)})`,
      opacity: Math.max(0, Math.min(1, p * 1.45)),
    }));
    keyframes[keyframes.length - 1] = {
      transform: 'translate3d(0, 0, 0) scale(1)',
      opacity: 1,
    };
    const anim = el.animate(keyframes, {
      duration: durationMs,
      easing: 'linear',
    });

    return () => {
      anim.cancel();
    };
  }, [open, originRect]);

  if (!open || !data) return null;

  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark';
  const accentBlue = isDark ? MAC_BLUE_DARK : MAC_BLUE;
  const activeCatIdx = Math.max(0, SEARCH_CATEGORIES.indexOf(data.searchCategory));
  const totalResults = localResults.length + suggestions.length;
  const hasDropdown = totalResults > 0;

  const catLabels: Record<SearchCategory, string> = {
    web: t.web,
    images: t.images,
    news: t.news,
    videos: t.videos,
  };

  const sourceLabels: Record<LocalResultSource, string> = {
    desktop: t.sourceDesktop,
    tab: t.sourceTab,
    bookmark: t.sourceBookmark,
    history: t.sourceHistory,
  };

  const handleSubmit = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    performSearch(trimmed, activeEngine, data.searchCategory);
  };

  const handleOpenLocalResult = async (item: LocalSearchResult) => {
    if (item.source === 'tab' && item.tabId !== undefined) {
      const switched = await activateBrowserTab(item.tabId, item.windowId);
      if (switched) {
        requestClose();
        return;
      }
    }
    openLink(item.url, openCase);
    requestClose();
  };

  const moveSelection = (delta: number) => {
    if (totalResults === 0) return;
    let next = activeIdx + delta;
    if (next < -1) next = totalResults - 1;
    if (next >= totalResults) next = -1;
    setActiveIdx(next);

    if (next >= localResults.length) {
      const suggestionText = suggestions[next - localResults.length];
      setQuery(suggestionText);
      requestAnimationFrame(() => {
        const el = inputRef.current;
        if (el) el.setSelectionRange(suggestionText.length, suggestionText.length);
      });
    } else {
      setQuery(originalQuery);
      requestAnimationFrame(() => {
        const el = inputRef.current;
        if (el) el.setSelectionRange(originalQuery.length, originalQuery.length);
      });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) {
      if (totalResults > 0) {
        e.preventDefault();
        moveSelection(1);
      }
    } else if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) {
      if (totalResults > 0) {
        e.preventDefault();
        moveSelection(-1);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIdx >= 0 && activeIdx < localResults.length) {
        void handleOpenLocalResult(localResults[activeIdx]);
      } else if (activeIdx >= localResults.length && activeIdx < totalResults) {
        handleSubmit(suggestions[activeIdx - localResults.length]);
      } else {
        handleSubmit(query);
      }
    }
  };

  const spotlightSurfaceStyle: React.CSSProperties = {
    backgroundColor: isDark ? 'rgba(30, 30, 34, 0.86)' : 'rgba(248, 249, 252, 0.88)',
    backdropFilter: 'blur(28px) saturate(180%)',
    WebkitBackdropFilter: 'blur(28px) saturate(180%)',
    boxShadow: isDark
      ? '0 28px 68px rgba(0, 0, 0, 0.5), inset 0 0 0 1px rgba(255, 255, 255, 0.14)'
      : '0 26px 64px rgba(15, 23, 42, 0.22), inset 0 0 0 1px rgba(255, 255, 255, 0.72)',
    fontFamily: MAC_SYSTEM_FONT,
  };

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center px-4">
      <div
        className={`absolute inset-0 bg-black/28 backdrop-blur-[6px] transition-opacity duration-[180ms] ${
          isClosing ? 'opacity-0 pointer-events-none' : 'animate-fade opacity-100'
        }`}
        onMouseDown={requestClose}
      />
      <div
        ref={modalCardRef}
        className={`relative z-10 h-fit w-[95vmin] max-w-[740px] will-change-transform ${
          isClosing ? 'pointer-events-none' : ''
        }`}
      >
        <div
          className={`relative ${MAC_WIDGET_RADIUS_CLASS} p-[2.4vmin] ${
            isDark ? 'text-white' : 'text-[#1d1d1f]'
          }`}
          style={spotlightSurfaceStyle}
        >
          <div
            className={`mb-[1.8vmin] relative rounded-full p-[0.4vmin] ${
              isDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
            }`}
          >
            <div className="relative grid grid-cols-4 items-center">
              <div
                className={`pointer-events-none absolute inset-y-0 left-0 w-1/4 rounded-full shadow-xs transition-transform duration-200 ease-out ${
                  isDark ? 'bg-white/20' : 'bg-white'
                }`}
                style={{ transform: `translateX(${activeCatIdx * 100}%)` }}
              />
              {SEARCH_CATEGORIES.map((cat) => {
                const active = data.searchCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onUpdate({ searchCategory: cat })}
                    className={`relative z-10 rounded-full py-[0.85vmin] text-center text-[1.65vmin] leading-none transition-colors duration-200 cursor-pointer focus:outline-none ${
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

          <div
            className={`relative flex h-[7.6vmin] min-h-[54px] w-full items-center rounded-[1.8vmin] px-[1.5vmin] ${
              isDark
                ? 'bg-white/[0.1] ring-1 ring-white/[0.1]'
                : 'bg-black/[0.05] ring-1 ring-black/[0.06]'
            }`}
          >
            <div className="relative flex items-center shrink-0">
              <button
                type="button"
                onClick={() => setEnginesOpen((v) => !v)}
                aria-label={t.searchEngine}
                aria-expanded={enginesOpen}
                className={`flex h-[4.8vmin] items-center gap-[0.6vmin] rounded-[1.3vmin] px-[1.1vmin] transition duration-150 cursor-pointer ${
                  isDark ? 'bg-white/12 hover:bg-white/20' : 'bg-white shadow-xs hover:bg-white/90'
                }`}
              >
                <EngineSvg engine={activeEngine} className="h-[2.8vmin] w-[2.8vmin]" />
                <ChevronDown
                  className={`h-[1.6vmin] w-[1.6vmin] transition-transform ${
                    enginesOpen ? 'rotate-180' : ''
                  } ${isDark ? 'text-white/75' : 'text-[#6e6e73]'}`}
                />
              </button>

              {enginesOpen && (
                <div
                  className={`animate-fade absolute left-0 top-full mt-2 z-30 min-w-[152px] rounded-[14px] p-1.5 backdrop-blur-2xl ${
                    isDark
                      ? 'border border-white/15 bg-[#242426]/95 text-white shadow-[0_16px_40px_rgba(0,0,0,0.48)]'
                      : 'border border-black/8 bg-white/95 text-[#1d1d1f] shadow-[0_14px_36px_rgba(15,23,42,0.18)]'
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
                          inputRef.current?.focus();
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-[9px] px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                          isDark
                            ? 'hover:bg-[#0a84ff] hover:text-white'
                            : 'hover:bg-[#007aff] hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <EngineSvg engine={eng} className="h-4 w-4" />
                          <span>{SEARCH_ENGINE_LABELS[eng]}</span>
                        </span>
                        {selected && <Check className="h-3.5 w-3.5 stroke-[2.4]" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                const val = e.target.value;
                queryRef.current = val;
                setQuery(val);
                setOriginalQuery(val);
                setActiveIdx(-1);
                scheduleSuggestions(val);
              }}
              onKeyDown={handleKeyDown}
              placeholder={t.searchPlaceholder}
              className={`ml-3 flex-1 bg-transparent text-[2.2vmin] font-medium outline-none ${
                isDark
                  ? 'text-white placeholder:text-white/45'
                  : 'text-[#1d1d1f] placeholder:text-[#8e8e93]'
              }`}
            />

            <button
              type="button"
              onClick={() => handleSubmit(query)}
              aria-label={t.searchPlaceholder}
              style={{ backgroundColor: accentBlue }}
              className="ml-2 flex h-[4.8vmin] w-[4.8vmin] shrink-0 items-center justify-center rounded-[1.3vmin] text-white transition hover:opacity-90 cursor-pointer"
            >
              <Search className="h-[2.2vmin] w-[2.2vmin]" />
            </button>
          </div>
        </div>

        {hasDropdown && !isClosing && (
          <div
            className={`absolute left-0 right-0 top-full mt-[1.4vmin] max-h-[38vh] overflow-y-auto ${MAC_WIDGET_RADIUS_CLASS} p-[1.6vmin] ${
              isDark ? 'text-white' : 'text-[#1d1d1f]'
            }`}
            style={spotlightSurfaceStyle}
          >
            {localResults.length > 0 && (
              <div className={suggestions.length > 0 ? 'mb-[1.2vmin]' : ''}>
                <div
                  className={`px-[1.6vmin] pb-[0.5vmin] text-[1.25vmin] font-semibold tracking-wide ${
                    isDark ? 'text-white/50' : 'text-[#8e8e93]'
                  }`}
                >
                  {t.localDirectResults}
                </div>
                {localResults.map((item, idx) => {
                  const isActive = idx === activeIdx;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        void handleOpenLocalResult(item);
                      }}
                      onMouseEnter={() => setActiveIdx(idx)}
                      className={`flex h-[6vmin] min-h-[44px] w-full items-center gap-[1.3vmin] rounded-[1.4vmin] px-[1.6vmin] text-left transition cursor-pointer ${
                        isActive
                          ? 'text-white'
                          : isDark
                          ? 'hover:bg-white/10'
                          : 'hover:bg-black/[0.05]'
                      }`}
                      style={isActive ? { backgroundColor: accentBlue } : undefined}
                    >
                      <LocalResultIcon
                        item={item}
                        useExtensionFavicon={hasFaviconPerm}
                        isDark={isDark}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[1.65vmin] font-medium">{item.title}</div>
                        <div
                          className={`truncate text-[1.28vmin] ${
                            isActive ? 'text-white/80' : isDark ? 'text-white/55' : 'text-[#8e8e93]'
                          }`}
                        >
                          {item.domain}
                        </div>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[1.2vmin] font-medium ${
                          isActive
                            ? 'bg-white/22 text-white'
                            : item.source === 'tab'
                            ? isDark
                              ? 'bg-emerald-500/25 text-emerald-200'
                              : 'bg-emerald-500/12 text-emerald-700'
                            : isDark
                            ? 'bg-white/12 text-white/80'
                            : 'bg-black/[0.06] text-[#555b70]'
                        }`}
                      >
                        {sourceLabels[item.source]}
                        <ArrowUpRight className="h-[1.25vmin] w-[1.25vmin] opacity-80" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {localResults.length > 0 && suggestions.length > 0 && (
              <div
                className={`mx-[1.2vmin] my-[0.9vmin] border-t ${
                  isDark ? 'border-white/12' : 'border-black/8'
                }`}
              />
            )}

            {suggestions.length > 0 && (
              <div>
                {localResults.length > 0 && (
                  <div
                    className={`px-[1.6vmin] pb-[0.5vmin] text-[1.25vmin] font-semibold tracking-wide ${
                      isDark ? 'text-white/50' : 'text-[#8e8e93]'
                    }`}
                  >
                    {t.webSuggestions}
                  </div>
                )}
                {suggestions.map((item, idx) => {
                  const combinedIdx = localResults.length + idx;
                  const isActive = combinedIdx === activeIdx;
                  return (
                    <button
                      key={`${item}-${idx}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSubmit(item);
                      }}
                      onMouseEnter={() => setActiveIdx(combinedIdx)}
                      className={`flex h-[5.6vmin] min-h-[40px] w-full items-center gap-[1.2vmin] rounded-[1.4vmin] px-[1.6vmin] text-left text-[1.65vmin] transition cursor-pointer ${
                        isActive
                          ? 'text-white'
                          : isDark
                          ? 'hover:bg-white/10'
                          : 'hover:bg-black/[0.05]'
                      }`}
                      style={isActive ? { backgroundColor: accentBlue } : undefined}
                    >
                      <Search
                        className={`h-[1.65vmin] w-[1.65vmin] shrink-0 ${
                          isActive ? 'text-white/90' : isDark ? 'text-white/55' : 'text-[#8e8e93]'
                        }`}
                      />
                      <span className="truncate">{item}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
