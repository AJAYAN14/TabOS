import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Bookmark, Globe, History, Search } from 'lucide-react';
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
import {
  EngineSvg,
  SEARCH_CARD_BG,
  SEARCH_CATEGORIES,
  SEARCH_ENGINES,
  SEARCH_FONT_COLOR,
  SEARCH_INPUT_BG,
  resolveSearchEngine,
  type SearchOriginRect,
} from '../widgets/SearchWidget';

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
}> = ({ item, useExtensionFavicon }) => {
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
      <span className="flex h-[3.8vmin] w-[3.8vmin] min-h-[26px] min-w-[26px] shrink-0 items-center justify-center overflow-hidden rounded-[0.9vmin] bg-white/95 p-[2px]">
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
    <span className="flex h-[3.8vmin] w-[3.8vmin] min-h-[26px] min-w-[26px] shrink-0 items-center justify-center rounded-[0.9vmin] bg-white/20 text-white">
      {item.source === 'history' ? (
        <History className="h-[1.9vmin] w-[1.9vmin]" />
      ) : item.source === 'bookmark' ? (
        <Bookmark className="h-[1.9vmin] w-[1.9vmin]" />
      ) : (
        <Globe className="h-[1.9vmin] w-[1.9vmin]" />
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

    const anim = el.animate(
      [
        { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
        { transform: `translate3d(${shiftX}px, ${shiftY}px, 0) scale(0.86)`, opacity: 0 },
      ],
      {
        duration: 180,
        easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
        fill: 'forwards',
      }
    );
    closeAnimRef.current = anim;
    anim.onfinish = finishClose;
    closeTimerRef.current = window.setTimeout(finishClose, 220);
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
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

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

    const anim = el.animate(
      [
        { transform: `translate3d(${shiftX}px, ${shiftY}px, 0) scale(0.86)`, opacity: 0 },
        { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
      ],
      {
        duration: 220,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      }
    );

    return () => {
      anim.cancel();
    };
  }, [open, originRect]);

  if (!open || !data) return null;

  const bg = SEARCH_CARD_BG;
  const inputBg = SEARCH_INPUT_BG;
  const fontColor = SEARCH_FONT_COLOR;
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

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center px-4">
      <div
        className={`absolute inset-0 bg-black/30 backdrop-blur-[6px] transition-opacity duration-[180ms] ${
          isClosing ? 'opacity-0 pointer-events-none' : 'animate-fade opacity-100'
        }`}
        onMouseDown={requestClose}
      />
      <div
        ref={modalCardRef}
        className={`relative z-10 h-fit w-[95vmin] max-w-[780px] will-change-transform ${
          isClosing ? 'pointer-events-none' : ''
        }`}
      >
        <div
          className="relative rounded-[3vmin] p-[2.8vmin] shadow-[0_28px_68px_rgba(0,0,0,0.34)]"
          style={{ backgroundColor: bg }}
        >
          <div className="mb-[2.2vmin] relative rounded-full bg-black/15 p-[0.45vmin]">
            <div className="relative grid grid-cols-4 items-center">
              <div
                className="pointer-events-none absolute inset-y-0 left-0 w-1/4 rounded-full bg-white/22 transition-transform duration-200 ease-out"
                style={{ transform: `translateX(${activeCatIdx * 100}%)` }}
              />
              {SEARCH_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onUpdate({ searchCategory: cat })}
                  style={{ color: fontColor }}
                  className={`relative z-10 rounded-full py-[1vmin] text-center text-[1.9vmin] leading-none transition-opacity duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-current/60 ${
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
            className="relative flex h-[8.4vmin] min-h-[60px] w-full items-center rounded-[2.2vmin] px-[2vmin]"
            style={{ backgroundColor: inputBg }}
          >
            {enginesOpen ? (
              <div className="flex w-full items-center justify-around px-4">
                {SEARCH_ENGINES.map((eng) => (
                  <button
                    key={eng}
                    type="button"
                    onClick={() => {
                      onUpdate({ searchEngine: eng });
                      setEnginesOpen(false);
                      inputRef.current?.focus();
                    }}
                    className={`flex h-[5.8vmin] w-[5.8vmin] items-center justify-center rounded-full transition duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-current/60 ${
                      activeEngine === eng ? 'bg-white/25' : 'hover:bg-white/15'
                    }`}
                  >
                    <EngineSvg engine={eng} className="h-[3.4vmin] w-[3.4vmin]" />
                  </button>
                ))}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setEnginesOpen(true)}
                  aria-label={t.searchEngine}
                  className="flex h-[5.6vmin] w-[5.6vmin] shrink-0 items-center justify-center rounded-full bg-white/12 hover:bg-white/22 transition duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-current/60"
                >
                  <EngineSvg engine={activeEngine} className="h-[3.3vmin] w-[3.3vmin]" />
                </button>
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
                  style={{ color: fontColor }}
                  className="ml-3.5 flex-1 bg-transparent text-[2.3vmin] font-medium outline-none placeholder:text-current placeholder:opacity-65"
                />
                <button
                  type="button"
                  onClick={() => handleSubmit(query)}
                  aria-label={t.searchPlaceholder}
                  style={{ color: fontColor }}
                  className="ml-2 flex h-[5.4vmin] w-[5.4vmin] shrink-0 items-center justify-center rounded-[1.5vmin] bg-white/15 hover:bg-white/25 transition duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-current/60"
                >
                  <Search className="h-[2.5vmin] w-[2.5vmin]" />
                </button>
              </>
            )}
          </div>
        </div>

        {hasDropdown && !isClosing && (
          <div
            className="absolute left-0 right-0 top-full mt-[1.6vmin] max-h-[38vh] overflow-y-auto rounded-[3vmin] p-[2vmin] shadow-[0_20px_48px_rgba(0,0,0,0.28)]"
            style={{ backgroundColor: bg, color: fontColor }}
          >
            {localResults.length > 0 && (
              <div className={suggestions.length > 0 ? 'mb-[1.2vmin]' : ''}>
                <div className="px-[1.8vmin] pb-[0.6vmin] text-[1.4vmin] font-semibold tracking-wide text-white/65">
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
                      className={`flex h-[6.4vmin] min-h-[44px] w-full items-center gap-[1.4vmin] rounded-[1.6vmin] px-[1.8vmin] text-left transition cursor-pointer ${
                        isActive ? 'bg-white/18' : 'hover:bg-white/10'
                      }`}
                    >
                      <LocalResultIcon item={item} useExtensionFavicon={hasFaviconPerm} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[1.75vmin] font-medium text-white">
                          {item.title}
                        </div>
                        <div className="truncate text-[1.35vmin] text-white/65">
                          {item.domain}
                        </div>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[1.3vmin] font-medium ${
                          item.source === 'tab'
                            ? 'bg-emerald-300/25 text-white'
                            : 'bg-white/15 text-white/85'
                        }`}
                      >
                        {sourceLabels[item.source]}
                        <ArrowUpRight className="h-[1.35vmin] w-[1.35vmin] opacity-80" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {localResults.length > 0 && suggestions.length > 0 && (
              <div className="mx-[1.4vmin] my-[1vmin] border-t border-white/15" />
            )}

            {suggestions.length > 0 && (
              <div>
                {localResults.length > 0 && (
                  <div className="px-[1.8vmin] pb-[0.6vmin] text-[1.4vmin] font-semibold tracking-wide text-white/65">
                    {t.webSuggestions}
                  </div>
                )}
                {suggestions.map((item, idx) => {
                  const combinedIdx = localResults.length + idx;
                  return (
                    <button
                      key={`${item}-${idx}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSubmit(item);
                      }}
                      onMouseEnter={() => setActiveIdx(combinedIdx)}
                      className={`flex h-[6.2vmin] min-h-[40px] w-full items-center gap-[1.2vmin] rounded-[1.6vmin] px-[2vmin] text-left text-[1.8vmin] transition cursor-pointer ${
                        combinedIdx === activeIdx ? 'bg-white/18' : 'hover:bg-white/10'
                      }`}
                    >
                      <Search className="h-[1.8vmin] w-[1.8vmin] shrink-0 text-white/65" />
                      <span className="truncate text-white">{item}</span>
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
