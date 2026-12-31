import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Bookmark, ChevronDown, Globe, History, Search, X } from 'lucide-react';
import type { SearchCategory, SearchData } from '../../types';
import {
  activateBrowserTab,
  buildSearchUrl,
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
  queryBrowserHistory,
  queryBrowserTabs,
  warmUpOrigin,
  type BrowserHistoryEntry,
  type BrowserTabEntry,
  type FlattenedBookmarkEntry,
} from '../../platform/browser';
import { flushPendingPersistAsync } from '../../store/slices/persistence';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useMacSearchMotion, type SearchSurfaceTone } from '../../hooks/useMacWindowMotion';
import { getMacWidgetRadiusPx, getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import {
  getSearchOriginElement,
  getUnscaledElementOriginRect,
} from '../../utils/originRect';
import {
  prefersReducedMotion,
  sampleSpringProgress,
  smoothstep,
} from '../../utils/spring';
import {
  CategoryIcon,
  EngineSvg,
  SEARCH_CATEGORY_THEMES,
  SEARCH_ENGINE_LABELS,
  SearchEngineMenu,
  SearchWidgetCompactPreview,
  resolveActiveSearchCategory,
  resolveSearchCategories,
  resolveSearchEngine,
  resolveSearchWidgetStyle,
  type SearchOriginRect,
} from '../widgets/SearchWidget';
import {
  MAC_SYSTEM_FONT,
  useWidgetSurface,
} from '../widgets/widgetTheme';

const MAX_LOCAL_RESULTS = 5;

const getSearchModalRadiusPx = (): number =>
  Math.max(20, Math.min(26, getViewportVminPx(2.6)));

function getSearchDropdownSurfaceStyle(
  tone: SearchSurfaceTone
): React.CSSProperties {
  if (tone === 'dark') {
    return {
      backgroundColor: '#1c1c1e',
      boxShadow:
        '0 28px 68px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.08), inset 0 0 0 1px rgba(255, 255, 255, 0.08)',
    };
  }
  return {
    backgroundColor: '#ffffff',
    boxShadow:
      '0 26px 64px rgba(15, 23, 42, 0.18), inset 0 0 0 1px rgba(0, 0, 0, 0.06)',
  };
}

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
      <span className="flex h-[3.4vmin] w-[3.4vmin] min-h-[26px] min-w-[26px] shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-white p-[2px] shadow-xs">
        <img
          src={src}
          alt=""
          className="h-full w-full rounded-[6px] object-contain"
          onError={() => setFailed(true)}
        />
      </span>
    );
  }

  return (
    <span
      className={`flex h-[3.4vmin] w-[3.4vmin] min-h-[26px] min-w-[26px] shrink-0 items-center justify-center rounded-[8px] ${
        isDark ? 'bg-white/14 text-white' : 'bg-black/8 text-[#1c1c1e]'
      }`}
    >
      {item.source === 'history' ? (
        <History className="h-[1.7vmin] w-[1.7vmin] min-h-[14px] min-w-[14px]" />
      ) : item.source === 'bookmark' ? (
        <Bookmark className="h-[1.7vmin] w-[1.7vmin] min-h-[14px] min-w-[14px]" />
      ) : (
        <Globe className="h-[1.7vmin] w-[1.7vmin] min-h-[14px] min-w-[14px]" />
      )}
    </span>
  );
};

interface SearchWidgetModalProps {
  open: boolean;
  data: SearchData | null;
  originKey?: string | null;
  originRect?: SearchOriginRect | null;
  onUpdate: (patch: Partial<SearchData>) => void;
  onClose: () => void;
}

export const SearchWidgetModal: React.FC<SearchWidgetModalProps> = ({
  open,
  data,
  originKey = null,
  originRect = null,
  onUpdate,
  onClose,
}) => {
  const t = useT();
  const widgetSurface = useWidgetSurface();
  const screens = useAppStore((s) => s.screens);
  const dock = useAppStore((s) => s.dock);
  const openCase = useAppStore((s) => s.settings.openCase);
  const lang = useAppStore((s) => s.settings.lang);
  const searchHistory = useAppStore((s) => s.searchHistory);
  const addSearchHistory = useAppStore((s) => s.addSearchHistory);
  const removeSearchHistory = useAppStore((s) => s.removeSearchHistory);
  const clearSearchHistory = useAppStore((s) => s.clearSearchHistory);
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
  const [hasSettledForOpen, setHasSettledForOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const enginePickerRef = useRef<HTMLDivElement | null>(null);
  const engineTriggerRef = useRef<HTMLButtonElement | null>(null);
  const dropdownCardRef = useRef<HTMLDivElement | null>(null);
  const dropdownAnimRef = useRef<Animation | null>(null);
  const prevDropdownOpenRef = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeqRef = useRef(0);
  const hasHistoryPermRef = useRef(false);
  const queryRef = useRef('');

  const isDark = widgetSurface.isDark;
  const surface: SearchSurfaceTone = isDark ? 'dark' : 'light';
  const isVisible = Boolean(open && data);
  const resolvedStyle = resolveSearchWidgetStyle(data?.style);
  const resolvedCategories = resolveSearchCategories(data?.searchCategories);
  const resolvedCategory = resolveActiveSearchCategory(
    data?.searchCategory ?? resolvedCategories[0],
    resolvedCategories
  );
  const resolvedTheme = SEARCH_CATEGORY_THEMES[resolvedCategory];
  const shellGradient =
    resolvedStyle === 'poster'
      ? `radial-gradient(circle at 88% 12%, rgba(255,255,255,0.24), transparent 52%), linear-gradient(135deg, ${
          isDark ? resolvedTheme.deepFrom : resolvedTheme.gradFrom
        } 0%, ${isDark ? resolvedTheme.deepTo : resolvedTheme.gradTo} 100%)`
      : resolvedStyle === 'tabs'
      ? `linear-gradient(135deg, ${
          isDark ? resolvedTheme.deepFrom : resolvedTheme.gradFrom
        } 0%, ${isDark ? resolvedTheme.deepTo : resolvedTheme.gradTo} 100%)`
      : undefined;

  const resolveOriginRect = useCallback(
    () => getUnscaledElementOriginRect(getSearchOriginElement(originKey)) ?? originRect ?? null,
    [originKey, originRect]
  );

  const handleExitStart = useCallback(() => {
    setEnginesOpen(false);
  }, []);

  const {
    panelAnchorRef,
    glassShellRef,
    contentClipRef,
    expandedContentRef,
    compactPreviewRef,
    dropdownMotionRef,
    backdropRef,
    isSettledOpen,
    isClosing,
    requestClose,
  } = useMacSearchMotion({
    open: isVisible,
    onClose,
    originRect,
    resolveOriginRect,
    getOriginRadiusPx: getMacWidgetRadiusPx,
    getTargetRadiusPx: getSearchModalRadiusPx,
    surfaceTone: surface,
    shellStyle: resolvedStyle,
    shellGradient,
    onExitStart: handleExitStart,
  });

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
    setHasSettledForOpen(false);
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

  useEffect(() => {
    if (!open) {
      setHasSettledForOpen(false);
      return;
    }
    if (isSettledOpen) {
      setHasSettledForOpen(true);
    }
  }, [open, isSettledOpen]);

  const isHistoryMode = !effectiveSearchQuery.trim() && searchHistory.length > 0;
  const totalResults = isHistoryMode
    ? searchHistory.length
    : localResults.length + suggestions.length;
  const hasLiveDropdown = isHistoryMode
    ? hasSettledForOpen && searchHistory.length > 0
    : totalResults > 0;

  const dropdownSnapshotRef = useRef<{
    mode: 'history' | 'results';
    localResults: LocalSearchResult[];
    suggestions: string[];
    historyItems: string[];
  }>({ mode: 'results', localResults: [], suggestions: [], historyItems: [] });
  const [isDropdownExiting, setIsDropdownExiting] = useState(false);

  if (hasLiveDropdown) {
    dropdownSnapshotRef.current = {
      mode: isHistoryMode ? 'history' : 'results',
      localResults,
      suggestions,
      historyItems: searchHistory,
    };
  }

  useEffect(() => {
    if (!open) {
      dropdownAnimRef.current?.cancel();
      dropdownAnimRef.current = null;
      prevDropdownOpenRef.current = false;
      setIsDropdownExiting(false);
      dropdownSnapshotRef.current = {
        mode: 'results',
        localResults: [],
        suggestions: [],
        historyItems: [],
      };
    }
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;

    if (hasLiveDropdown) {
      if (isDropdownExiting) {
        setIsDropdownExiting(false);
      }
      if (!prevDropdownOpenRef.current) {
        const cardEl = dropdownCardRef.current;
        if (!cardEl) return;
        prevDropdownOpenRef.current = true;
        dropdownAnimRef.current?.cancel();
        dropdownAnimRef.current = null;

        if (typeof cardEl.animate !== 'function') return;

        if (prefersReducedMotion()) {
          dropdownAnimRef.current = cardEl.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 120,
            easing: 'ease-out',
          });
          return;
        }

        const spring = sampleSpringProgress({
          response: 0.22,
          dampingRatio: 1.0,
          maxDurationMs: 280,
        });
        const keyframes: Keyframe[] = spring.values.map((p) => ({
          transform: `translate3d(0, ${(-8 * (1 - p)).toFixed(2)}px, 0) scale(${(0.984 + 0.016 * p).toFixed(4)})`,
          opacity: smoothstep(0.0, 0.84, p),
        }));
        keyframes[keyframes.length - 1] = {
          transform: 'translate3d(0, 0, 0) scale(1)',
          opacity: 1,
        };
        const anim = cardEl.animate(keyframes, {
          duration: spring.durationMs,
          easing: 'linear',
        });
        dropdownAnimRef.current = anim;
        anim.onfinish = () => {
          if (dropdownAnimRef.current === anim) {
            dropdownAnimRef.current = null;
          }
        };
      }
      return;
    }

    if (prevDropdownOpenRef.current) {
      prevDropdownOpenRef.current = false;
      if (isClosing) return;
      const snap = dropdownSnapshotRef.current;
      const snapshotCount =
        snap.mode === 'history'
          ? snap.historyItems.length
          : snap.localResults.length + snap.suggestions.length;
      if (snapshotCount > 0) {
        setIsDropdownExiting(true);
      }
      return;
    }

    if (isDropdownExiting && !isClosing) {
      const cardEl = dropdownCardRef.current;
      if (!cardEl || typeof cardEl.animate !== 'function') {
        setIsDropdownExiting(false);
        return;
      }
      if (dropdownAnimRef.current) return;

      const exitDuration = prefersReducedMotion() ? 110 : 145;
      const anim = cardEl.animate(
        [
          {
            opacity: 1,
            ...(prefersReducedMotion()
              ? {}
              : { transform: 'translate3d(0, 0, 0) scale(1)' }),
          },
          {
            opacity: 0,
            ...(prefersReducedMotion()
              ? {}
              : { transform: 'translate3d(0, -6px, 0) scale(0.985)' }),
          },
        ],
        {
          duration: exitDuration,
          easing: 'cubic-bezier(0.32, 0, 0.67, 0)',
          fill: 'forwards',
        }
      );
      dropdownAnimRef.current = anim;
      anim.onfinish = () => {
        if (dropdownAnimRef.current === anim) {
          dropdownAnimRef.current = null;
        }
        setIsDropdownExiting(false);
      };
    }
  }, [open, hasLiveDropdown, isDropdownExiting, isClosing]);

  const renderedMode = hasLiveDropdown
    ? isHistoryMode
      ? 'history'
      : 'results'
    : dropdownSnapshotRef.current.mode;
  const renderedLocalResults = hasLiveDropdown
    ? localResults
    : dropdownSnapshotRef.current.localResults;
  const renderedSuggestions = hasLiveDropdown
    ? suggestions
    : dropdownSnapshotRef.current.suggestions;
  const renderedHistoryItems = hasLiveDropdown
    ? searchHistory
    : dropdownSnapshotRef.current.historyItems;
  const renderedCount =
    renderedMode === 'history'
      ? renderedHistoryItems.length
      : renderedLocalResults.length + renderedSuggestions.length;
  const showDropdown = (hasLiveDropdown || isDropdownExiting) && renderedCount > 0;

  useSquircle(dropdownCardRef, {
    radius: getSearchModalRadiusPx,
    enabled: Boolean(isVisible && showDropdown),
    syncKey: `${surface}-${renderedCount}`,
  });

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

  const activeEngine = resolveSearchEngine(data?.searchEngine, lang);

  useEffect(() => {
    if (!open) return;
    warmUpOrigin(getSearchEngineOrigin(activeEngine, lang));
  }, [open, activeEngine, lang]);

  if (!isVisible || !data) return null;

  const widgetStyle = resolvedStyle;
  const categories = resolvedCategories;
  const activeCategory = resolvedCategory;
  const activeTheme = resolvedTheme;
  const accentColor = isDark ? activeTheme.accentDark : activeTheme.accent;
  const accentSolid = activeTheme.accent;
  const modalBodyBg = isDark ? '#1c1c1e' : '#ffffff';
  const modalRadiusPx = getSearchModalRadiusPx();
  const headerGrad = `linear-gradient(125deg, ${
    isDark ? activeTheme.deepFrom : activeTheme.gradFrom
  } 0%, ${isDark ? activeTheme.deepTo : activeTheme.gradTo} 100%)`;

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

  const sourceLabels: Record<LocalResultSource, string> = {
    desktop: t.sourceDesktop,
    tab: t.sourceTab,
    bookmark: t.sourceBookmark,
    history: t.sourceHistory,
  };

  const handleSubmit = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    addSearchHistory(trimmed);
    const targetUrl = buildSearchUrl(trimmed, activeEngine, activeCategory, lang);
    let navigated = false;
    const go = () => {
      if (navigated) return;
      navigated = true;
      openLink(targetUrl, 'current');
    };
    const timer = window.setTimeout(go, 150);
    void flushPendingPersistAsync().finally(() => {
      window.clearTimeout(timer);
      go();
    });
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

    if (isHistoryMode) {
      const nextText = next >= 0 ? searchHistory[next] : originalQuery;
      setQuery(nextText);
      requestAnimationFrame(() => {
        const el = inputRef.current;
        if (el) el.setSelectionRange(nextText.length, nextText.length);
      });
      return;
    }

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
      if (isHistoryMode) {
        if (activeIdx >= 0 && activeIdx < searchHistory.length) {
          handleSubmit(searchHistory[activeIdx]);
        } else {
          handleSubmit(query);
        }
        return;
      }
      if (activeIdx >= 0 && activeIdx < localResults.length) {
        void handleOpenLocalResult(localResults[activeIdx]);
      } else if (activeIdx >= localResults.length && activeIdx < totalResults) {
        handleSubmit(suggestions[activeIdx - localResults.length]);
      } else {
        handleSubmit(query);
      }
    }
  };

  const dropdownSurfaceStyle: React.CSSProperties = {
    ...getSearchDropdownSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
  };

  return (
    <div className="fixed inset-0 z-[10000] flex items-start justify-center px-4 pt-[15vh] sm:pt-[18vh]">
      <div
        ref={backdropRef}
        className={`absolute inset-0 bg-black/26 backdrop-blur-[10px] ${
          isClosing ? 'pointer-events-none' : ''
        }`}
        onMouseDown={requestClose}
      />

      <div
        ref={glassShellRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[5] will-change-transform"
        style={{ borderRadius: '24px' }}
      >
        <div className="h-full w-full" style={{ borderRadius: 'inherit' }} />
      </div>

      <div
        className={`relative z-10 w-[92vw] max-w-[800px] ${
          isClosing ? 'pointer-events-none' : ''
        }`}
        style={{ fontFamily: MAC_SYSTEM_FONT }}
      >
        <div ref={panelAnchorRef} className="relative z-30 mx-auto w-full will-change-transform">
          <div
            ref={contentClipRef}
            style={{ borderRadius: `${modalRadiusPx}px` }}
            className={`relative w-full ${
              isSettledOpen && !isClosing ? 'overflow-visible' : 'overflow-hidden'
            } ${isDark ? 'text-white' : 'text-[#1c1c1e]'}`}
          >
            <div
              ref={compactPreviewRef}
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 z-20"
              style={{ opacity: 0, visibility: 'hidden', borderRadius: `${modalRadiusPx}px` }}
            >
              <SearchWidgetCompactPreview data={data} isDark={isDark} />
            </div>

            <div ref={expandedContentRef} className="relative z-10 rounded-[inherit]">
              {widgetStyle === 'poster' ? (
                <div className="relative flex flex-col gap-3.5 rounded-[inherit] p-[18px] sm:p-[22px]">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
                  >
                    <div className="absolute -right-8 -top-10 h-[180px] w-[180px] rotate-[10deg] text-white/14 transition-colors duration-200">
                      <CategoryIcon category={activeCategory} strokeWidth={1.5} />
                    </div>
                  </div>

                  <div className="relative z-10 flex items-center justify-between gap-3">
                    <div ref={enginePickerRef} className="relative flex min-w-0 items-center gap-3">
                      <button
                        ref={engineTriggerRef}
                        type="button"
                        onClick={() => setEnginesOpen((v) => !v)}
                        aria-label={t.searchEngine}
                        aria-haspopup="listbox"
                        aria-expanded={enginesOpen}
                        className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full bg-white p-[4px] shadow-md transition-transform duration-150 hover:scale-[1.03] active:scale-[0.94] cursor-pointer focus:outline-none"
                      >
                        <EngineSvg engine={activeEngine} className="h-full w-full" />
                      </button>
                      <div className="min-w-0 leading-tight text-white">
                        <div className="truncate text-[16px] font-semibold tracking-[-0.01em]">
                          {catLabels[activeCategory]}
                        </div>
                        <div className="truncate text-[12px] text-white/80">
                          {SEARCH_ENGINE_LABELS[activeEngine]} · {catSubtitles[activeCategory]}
                        </div>
                      </div>
                      <SearchEngineMenu
                        open={enginesOpen}
                        activeEngine={activeEngine}
                        isDark={isDark}
                        anchorRef={engineTriggerRef}
                        placement="bottom"
                        onSelect={(eng) => onUpdate({ searchEngine: eng })}
                        onClose={() => {
                          setEnginesOpen(false);
                          inputRef.current?.focus();
                        }}
                      />
                    </div>

                    <div
                      className="flex shrink-0 items-center gap-1 rounded-full bg-white/18 p-1"
                      style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)' }}
                    >
                      {categories.map((cat) => {
                        const active = activeCategory === cat;
                        const catTheme = SEARCH_CATEGORY_THEMES[cat];
                        return (
                          <button
                            key={cat}
                            type="button"
                            title={catLabels[cat]}
                            aria-label={catLabels[cat]}
                            onClick={() => {
                              onUpdate({ searchCategory: cat });
                              inputRef.current?.focus();
                            }}
                            style={
                              active
                                ? {
                                    backgroundColor: '#ffffff',
                                    color: catTheme.accent,
                                    boxShadow: '0 3px 8px rgba(0,0,0,0.18)',
                                  }
                                : undefined
                            }
                            className={`flex h-[32px] items-center justify-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium leading-none transition duration-150 cursor-pointer focus:outline-none ${
                              active ? 'font-semibold' : 'text-white/90 hover:bg-white/14'
                            }`}
                          >
                            <CategoryIcon category={cat} className="h-[14.5px] w-[14.5px] shrink-0" strokeWidth={2.1} />
                            <span className={active ? 'hidden sm:inline' : 'hidden md:inline'}>
                              {catLabels[cat]}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div
                    style={{
                      backgroundColor: isDark ? 'rgba(18,18,22,0.88)' : 'rgba(255,255,255,0.96)',
                      boxShadow: '0 10px 26px rgba(0,0,0,0.18)',
                    }}
                    className="relative z-10 flex h-[56px] sm:h-[60px] w-full items-center gap-3 rounded-[17px] pl-4 pr-2"
                  >
                    <Search
                      className="h-[19px] w-[19px] shrink-0"
                      style={{ color: accentColor }}
                      strokeWidth={2.2}
                    />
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
                      placeholder={catPlaceholders[activeCategory]}
                      className={`min-w-0 flex-1 bg-transparent text-[18px] sm:text-[19.5px] font-normal tracking-[-0.015em] outline-none ${
                        isDark
                          ? 'text-white placeholder:text-white/44'
                          : 'text-[#1c1c1e] placeholder:text-[#8e8e93]'
                      }`}
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={clearSearchInput}
                        aria-label={t.close}
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
                          isDark
                            ? 'text-white/45 hover:bg-white/12 hover:text-white'
                            : 'text-[#8e8e93] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                        }`}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSubmit(query)}
                      aria-label={t.searchActionLabel}
                      style={{
                        background: `linear-gradient(135deg, ${activeTheme.gradFrom}, ${activeTheme.gradTo})`,
                        boxShadow: `0 4px 14px ${activeTheme.accent}4a`,
                      }}
                      className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[13px] text-white transition duration-150 hover:opacity-92 active:scale-[0.95] cursor-pointer"
                    >
                      <ArrowRight className="h-[19px] w-[19px]" strokeWidth={2.4} />
                    </button>
                  </div>
                </div>
              ) : widgetStyle === 'tabs' ? (
                <div className="relative flex flex-col rounded-[inherit]">
                  <div className="flex h-[52px] items-end gap-1.5 px-4 pt-2.5 select-none">
                    {categories.map((cat, idx) => {
                      const active = activeCategory === cat;
                      const catTheme = SEARCH_CATEGORY_THEMES[cat];
                      const catAccent = isDark ? catTheme.accentDark : catTheme.accent;

                      if (active) {
                        return (
                          <div
                            key={cat}
                            style={{ backgroundColor: modalBodyBg, color: catAccent }}
                            className="relative z-10 flex h-[41px] min-w-0 flex-[1.35] sm:flex-none sm:px-5 items-center justify-center rounded-t-[15px]"
                          >
                            {idx > 0 && (
                              <svg
                                aria-hidden="true"
                                viewBox="0 0 12 12"
                                className="pointer-events-none absolute -left-[11.5px] bottom-0 h-[12px] w-[12px]"
                              >
                                <path d="M12 0v12H0a12 12 0 0 0 12-12Z" fill={modalBodyBg} />
                              </svg>
                            )}
                            {idx < categories.length - 1 && (
                              <svg
                                aria-hidden="true"
                                viewBox="0 0 12 12"
                                className="pointer-events-none absolute -right-[11.5px] bottom-0 h-[12px] w-[12px]"
                              >
                                <path d="M0 0v12h12A12 12 0 0 1 0 0Z" fill={modalBodyBg} />
                              </svg>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                onUpdate({ searchCategory: cat });
                                inputRef.current?.focus();
                              }}
                              className="flex h-full w-full items-center justify-center gap-2 px-3 sm:px-1 text-[13.5px] font-semibold leading-none cursor-pointer focus:outline-none"
                            >
                              <CategoryIcon category={cat} className="h-[15.5px] w-[15.5px] shrink-0" strokeWidth={2.2} />
                              <span className="truncate">{catLabels[cat]}</span>
                            </button>
                          </div>
                        );
                      }

                      return (
                        <button
                          key={cat}
                          type="button"
                          title={catLabels[cat]}
                          aria-label={catLabels[cat]}
                          onClick={() => {
                            onUpdate({ searchCategory: cat });
                            inputRef.current?.focus();
                          }}
                          className="flex h-[36px] min-w-0 flex-1 sm:flex-none sm:px-4 items-center justify-center gap-1.5 rounded-t-[11px] text-[13px] font-medium text-white/82 transition-colors duration-150 hover:bg-white/12 hover:text-white cursor-pointer focus:outline-none"
                        >
                          <CategoryIcon category={cat} className="h-[15px] w-[15px] shrink-0" strokeWidth={2.05} />
                          <span className="hidden sm:inline truncate">{catLabels[cat]}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div
                    style={{ backgroundColor: modalBodyBg }}
                    className="rounded-b-[inherit] px-4 py-4 sm:px-5 sm:py-[18px]"
                  >
                    <div
                      className={`relative flex h-[56px] sm:h-[60px] w-full items-center rounded-[17px] pl-2.5 pr-2 ${
                        isDark
                          ? 'bg-white/[0.08] ring-1 ring-white/[0.08]'
                          : 'bg-[#f2f2f7] ring-1 ring-black/[0.05]'
                      }`}
                    >
                      <div ref={enginePickerRef} className="relative flex shrink-0 items-center">
                        <button
                          ref={engineTriggerRef}
                          type="button"
                          onClick={() => setEnginesOpen((v) => !v)}
                          aria-label={t.searchEngine}
                          aria-haspopup="listbox"
                          aria-expanded={enginesOpen}
                          className={`flex h-[40px] items-center gap-1.5 rounded-[12px] px-2 transition duration-150 active:scale-[0.97] cursor-pointer focus:outline-none ${
                            enginesOpen
                              ? isDark
                                ? 'bg-white/14'
                                : 'bg-black/[0.07]'
                              : isDark
                              ? 'hover:bg-white/10'
                              : 'hover:bg-black/[0.05]'
                          }`}
                        >
                          <EngineSvg engine={activeEngine} className="h-[22px] w-[22px]" />
                          <ChevronDown
                            className={`h-[14px] w-[14px] transition-transform duration-200 ${
                              enginesOpen ? 'rotate-180' : ''
                            } ${isDark ? 'text-white/70' : 'text-[#6c6c70]'}`}
                          />
                        </button>
                        <span
                          aria-hidden="true"
                          className={`mx-2 h-[22px] w-px shrink-0 ${
                            isDark ? 'bg-white/14' : 'bg-black/[0.1]'
                          }`}
                        />
                        <SearchEngineMenu
                          open={enginesOpen}
                          activeEngine={activeEngine}
                          isDark={isDark}
                          anchorRef={engineTriggerRef}
                          placement="bottom"
                          onSelect={(eng) => onUpdate({ searchEngine: eng })}
                          onClose={() => {
                            setEnginesOpen(false);
                            inputRef.current?.focus();
                          }}
                        />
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
                        placeholder={catPlaceholders[activeCategory]}
                        className={`ml-1 min-w-0 flex-1 bg-transparent text-[18px] sm:text-[19.5px] font-normal tracking-[-0.015em] outline-none ${
                          isDark
                            ? 'text-white placeholder:text-white/44'
                            : 'text-[#1c1c1e] placeholder:text-[#8e8e93]'
                        }`}
                      />
                      {query && (
                        <button
                          type="button"
                          onClick={clearSearchInput}
                          aria-label={t.close}
                          className={`mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
                            isDark
                              ? 'text-white/45 hover:bg-white/12 hover:text-white'
                              : 'text-[#8e8e93] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                          }`}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSubmit(query)}
                        aria-label={t.searchActionLabel}
                        style={{ backgroundColor: accentSolid }}
                        className="ml-1 flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[13px] text-white transition duration-150 hover:opacity-92 active:scale-[0.95] cursor-pointer"
                      >
                        <Search className="h-[19px] w-[19px]" strokeWidth={2.2} />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="relative flex flex-col rounded-[inherit]">
                  <div
                    style={{ background: headerGrad }}
                    className="flex items-center justify-between gap-3 rounded-t-[inherit] px-4 py-3.5 sm:px-5 text-white"
                  >
                    <div ref={enginePickerRef} className="relative flex min-w-0 items-center gap-3">
                      <button
                        ref={engineTriggerRef}
                        type="button"
                        onClick={() => setEnginesOpen((v) => !v)}
                        aria-label={t.searchEngine}
                        aria-haspopup="listbox"
                        aria-expanded={enginesOpen}
                        className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-white p-[3px] shadow-sm transition-transform duration-150 hover:scale-[1.03] active:scale-[0.94] cursor-pointer focus:outline-none"
                      >
                        <EngineSvg engine={activeEngine} className="h-full w-full" />
                      </button>
                      <div className="min-w-0 leading-tight">
                        <div className="truncate text-[15px] font-semibold">
                          {catLabels[activeCategory]}
                        </div>
                        <div className="truncate text-[12px] text-white/82">
                          {SEARCH_ENGINE_LABELS[activeEngine]}
                        </div>
                      </div>
                      <SearchEngineMenu
                        open={enginesOpen}
                        activeEngine={activeEngine}
                        isDark={isDark}
                        anchorRef={engineTriggerRef}
                        placement="bottom"
                        onSelect={(eng) => onUpdate({ searchEngine: eng })}
                        onClose={() => {
                          setEnginesOpen(false);
                          inputRef.current?.focus();
                        }}
                      />
                    </div>

                    <div className="flex shrink-0 items-center gap-1 rounded-full bg-black/15 p-1">
                      {categories.map((cat) => {
                        const active = activeCategory === cat;
                        const catTheme = SEARCH_CATEGORY_THEMES[cat];
                        return (
                          <button
                            key={cat}
                            type="button"
                            title={catLabels[cat]}
                            aria-label={catLabels[cat]}
                            onClick={() => {
                              onUpdate({ searchCategory: cat });
                              inputRef.current?.focus();
                            }}
                            style={
                              active
                                ? {
                                    backgroundColor: '#ffffff',
                                    color: catTheme.accent,
                                    boxShadow: '0 2px 6px rgba(0,0,0,0.16)',
                                  }
                                : undefined
                            }
                            className={`flex h-[32px] items-center justify-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium leading-none transition duration-150 cursor-pointer focus:outline-none ${
                              active ? 'font-semibold' : 'text-white/90 hover:bg-white/14'
                            }`}
                          >
                            <CategoryIcon category={cat} className="h-[14.5px] w-[14.5px] shrink-0" strokeWidth={2.1} />
                            <span className={active ? 'hidden sm:inline' : 'hidden md:inline'}>
                              {catLabels[cat]}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-b-[inherit] px-4 py-4 sm:px-5">
                    <div
                      className={`flex h-[54px] sm:h-[58px] w-full items-center gap-3 rounded-[16px] pl-4 pr-2 ${
                        isDark
                          ? 'bg-white/[0.08] ring-1 ring-white/[0.08]'
                          : 'bg-[#f2f2f7] ring-1 ring-black/[0.05]'
                      }`}
                    >
                      <Search
                        className="h-[19px] w-[19px] shrink-0"
                        style={{ color: accentColor }}
                        strokeWidth={2.2}
                      />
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
                        placeholder={catPlaceholders[activeCategory]}
                        className={`min-w-0 flex-1 bg-transparent text-[18px] sm:text-[19.5px] font-normal tracking-[-0.015em] outline-none ${
                          isDark
                            ? 'text-white placeholder:text-white/44'
                            : 'text-[#1c1c1e] placeholder:text-[#8e8e93]'
                        }`}
                      />
                      {query && (
                        <button
                          type="button"
                          onClick={clearSearchInput}
                          aria-label={t.close}
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
                            isDark
                              ? 'text-white/45 hover:bg-white/12 hover:text-white'
                              : 'text-[#8e8e93] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                          }`}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSubmit(query)}
                        style={{ backgroundColor: accentSolid }}
                        className="flex h-[40px] shrink-0 items-center gap-1.5 rounded-[12px] px-4 text-[13.5px] font-semibold text-white transition duration-150 hover:opacity-92 active:scale-[0.96] cursor-pointer"
                      >
                        <span>{t.searchActionLabel}</span>
                        <ArrowRight className="h-4 w-4" strokeWidth={2.4} />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {showDropdown && (
          <div
            ref={dropdownMotionRef}
            className={`absolute left-0 right-0 top-full z-20 mt-[10px] origin-top will-change-transform ${
              !hasLiveDropdown || isClosing ? 'pointer-events-none' : ''
            }`}
          >
            <div
              ref={dropdownCardRef}
              data-theme={isDark ? 'dark' : 'light'}
              className={`max-h-[min(46vh,420px)] origin-top overflow-y-auto rounded-[24px] p-[10px] sm:p-[12px] ${
                isDark ? 'text-white' : 'text-[#1c1c1e]'
              }`}
              style={dropdownSurfaceStyle}
            >
              {renderedMode === 'history' ? (
                <div>
                  <div className="flex items-center justify-between px-3 pb-1">
                    <span
                      className={`text-[11.5px] font-semibold tracking-wide ${
                        isDark ? 'text-white/50' : 'text-[#8e8e93]'
                      }`}
                    >
                      {t.recentSearches}
                    </span>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onClick={() => {
                        clearSearchHistory();
                        setActiveIdx(-1);
                        queryRef.current = '';
                        setQuery('');
                        setOriginalQuery('');
                        inputRef.current?.focus();
                      }}
                      className={`rounded-md px-1.5 py-0.5 text-[11.5px] font-medium transition-colors cursor-pointer ${
                        isDark
                          ? 'text-white/55 hover:bg-white/10 hover:text-white/90'
                          : 'text-[#6c6c70] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                      }`}
                    >
                      {t.clearSearchHistory}
                    </button>
                  </div>
                  {renderedHistoryItems.map((item, idx) => {
                    const isActive = hasLiveDropdown && idx === activeIdx;
                    return (
                      <div
                        key={item}
                        onMouseEnter={() => setActiveIdx(idx)}
                        className={`group flex min-h-[40px] w-full items-center gap-1 rounded-[11px] pr-1.5 transition-colors duration-100 ${
                          isActive
                            ? 'text-white'
                            : isDark
                            ? 'hover:bg-white/10'
                            : 'hover:bg-black/[0.05]'
                        }`}
                        style={isActive ? { backgroundColor: accentSolid } : undefined}
                      >
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSubmit(item);
                          }}
                          className="flex min-h-[40px] min-w-0 flex-1 items-center gap-2.5 px-3 py-1.5 text-left text-[14.5px] tracking-[-0.01em] cursor-pointer focus:outline-none"
                        >
                          <History
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-white/90' : isDark ? 'text-white/55' : 'text-[#8e8e93]'
                            }`}
                          />
                          <span className="truncate">{item}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={t.removeSearchHistoryItem}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            const remainingCount = searchHistory.length - 1;
                            if (activeIdx === idx || activeIdx >= remainingCount) {
                              setActiveIdx(-1);
                              queryRef.current = '';
                              setQuery('');
                              setOriginalQuery('');
                            } else if (activeIdx > idx) {
                              setActiveIdx(activeIdx - 1);
                            }
                            removeSearchHistory(item);
                            inputRef.current?.focus();
                          }}
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-all duration-100 cursor-pointer ${
                            isActive
                              ? 'text-white/85 opacity-100 hover:bg-white/20 hover:text-white'
                              : isDark
                              ? 'text-white/50 opacity-0 max-sm:opacity-70 group-hover:opacity-100 focus:opacity-100 hover:bg-white/14 hover:text-white'
                              : 'text-[#8e8e93] opacity-0 max-sm:opacity-70 group-hover:opacity-100 focus:opacity-100 hover:bg-black/[0.08] hover:text-[#1c1c1e]'
                          }`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
              {renderedLocalResults.length > 0 && (
                <div className={renderedSuggestions.length > 0 ? 'mb-2' : ''}>
                  <div
                    className={`px-3 pb-1 text-[11.5px] font-semibold tracking-wide ${
                      isDark ? 'text-white/50' : 'text-[#8e8e93]'
                    }`}
                  >
                    {t.localDirectResults}
                  </div>
                  {renderedLocalResults.map((item, idx) => {
                    const isActive = hasLiveDropdown && idx === activeIdx;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          void handleOpenLocalResult(item);
                        }}
                        onMouseEnter={() => setActiveIdx(idx)}
                        className={`flex min-h-[46px] w-full items-center gap-3 rounded-[12px] px-3 py-1.5 text-left transition-colors duration-100 cursor-pointer ${
                          isActive
                            ? 'text-white'
                            : isDark
                            ? 'hover:bg-white/10'
                            : 'hover:bg-black/[0.05]'
                        }`}
                        style={isActive ? { backgroundColor: accentSolid } : undefined}
                      >
                        <LocalResultIcon
                          item={item}
                          useExtensionFavicon={hasFaviconPerm}
                          isDark={isDark}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[14px] font-medium tracking-[-0.01em]">
                            {item.title}
                          </div>
                          <div
                            className={`truncate text-[12px] ${
                              isActive ? 'text-white/80' : isDark ? 'text-white/55' : 'text-[#8e8e93]'
                            }`}
                          >
                            {item.domain}
                          </div>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${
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
                          <ArrowUpRight className="h-3.5 w-3.5 opacity-80" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {renderedLocalResults.length > 0 && renderedSuggestions.length > 0 && (
                <div
                  className={`mx-2.5 my-1.5 border-t ${
                    isDark ? 'border-white/12' : 'border-black/8'
                  }`}
                />
              )}

              {renderedSuggestions.length > 0 && (
                <div>
                  {renderedLocalResults.length > 0 && (
                    <div
                      className={`px-3 pb-1 text-[11.5px] font-semibold tracking-wide ${
                        isDark ? 'text-white/50' : 'text-[#8e8e93]'
                      }`}
                    >
                      {t.webSuggestions}
                    </div>
                  )}
                  {renderedSuggestions.map((item, idx) => {
                    const combinedIdx = renderedLocalResults.length + idx;
                    const isActive = hasLiveDropdown && combinedIdx === activeIdx;
                    return (
                      <button
                        key={`${item}-${idx}`}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSubmit(item);
                        }}
                        onMouseEnter={() => setActiveIdx(combinedIdx)}
                        className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-[11px] px-3 py-1.5 text-left text-[14.5px] tracking-[-0.01em] transition-colors duration-100 cursor-pointer ${
                          isActive
                            ? 'text-white'
                            : isDark
                            ? 'hover:bg-white/10'
                            : 'hover:bg-black/[0.05]'
                        }`}
                        style={isActive ? { backgroundColor: accentSolid } : undefined}
                      >
                        <Search
                          className={`h-4 w-4 shrink-0 ${
                            isActive ? 'text-white/90' : isDark ? 'text-white/55' : 'text-[#8e8e93]'
                          }`}
                        />
                        <span className="truncate">{item}</span>
                      </button>
                    );
                  })}
                </div>
              )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
