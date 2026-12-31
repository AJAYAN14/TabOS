import React from 'react';
import {
  AppWindow,
  Bookmark,
  Check,
  ChevronRight,
  ExternalLink,
  Folder,
  FolderPlus,
  Globe,
  History,
  Plus,
  Search,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  activateBrowserTab,
  formatDisplayDomain,
  normalizeUrlForCompare,
  openLink,
  type BookmarkEntryInput,
  type BookmarkTreeNode,
  type BrowserHistoryEntry,
  type BrowserTabEntry,
  type FlattenedBookmarkEntry,
  type HistorySortBy,
  type HistoryTimeRange,
} from '../../../platform/browser';
import { GlassSurface } from '../../ui/GlassSurface';
import { useT } from '../../../i18n';
import {
  BrowserRowIcon,
  formatHistoryTime,
  type SelectableBookmarkItem,
} from './constants';
import { AdaptiveSkeletonRows } from './AdaptiveSkeletonRows';
import type { BrowserSourceTab } from './appLibraryShared';

export interface BrowserImportRowProps {
  rowKey: string;
  title: string;
  url: string;
  subtitle: string;
  iconSrc?: string;
  isDark: boolean;
  openCase: 'current' | 'newTab';
  hasFaviconPerm: boolean;
  customLibraryUrlSet: Set<string>;
  selectedMap: Record<string, SelectableBookmarkItem>;
  hasAnySelected: boolean;
  pushingKey: string | null;
  allowMultiSelect?: boolean;
  extraAction?: React.ReactNode;
  onToggleSelectItem: (item: SelectableBookmarkItem) => void;
  onSaveSingleToLibrary: (entry: BookmarkEntryInput, pushId: string) => void;
}

export const BrowserImportRow: React.FC<BrowserImportRowProps> = ({
  rowKey,
  title,
  url,
  subtitle,
  iconSrc,
  isDark,
  openCase,
  hasFaviconPerm,
  customLibraryUrlSet,
  selectedMap,
  hasAnySelected,
  pushingKey,
  allowMultiSelect = true,
  extraAction,
  onToggleSelectItem,
  onSaveSingleToLibrary,
}) => {
  const t = useT();
  const norm = normalizeUrlForCompare(url);
  const isInCustomLibrary = norm ? customLibraryUrlSet.has(norm) : false;
  const isChecked = allowMultiSelect && !!selectedMap[rowKey];
  const inMultiSelectMode = allowMultiSelect && hasAnySelected;

  return (
    <div
      onClick={() => {
        if (inMultiSelectMode) {
          onToggleSelectItem({ key: rowKey, title, url });
        } else {
          openLink(url, openCase);
        }
      }}
      className={`group flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 transition cursor-pointer ${
        isChecked
          ? isDark
            ? 'border-[#0a84ff]/65 bg-[#0a84ff]/16'
            : 'border-[#007aff]/50 bg-[#007aff]/10'
          : isDark
          ? 'border-white/[0.08] bg-white/[0.05] hover:border-white/[0.15] hover:bg-white/[0.085]'
          : 'border-black/[0.06] bg-white/80 hover:border-black/[0.12] hover:bg-white'
      } ${pushingKey === rowKey ? 'push-animation' : ''}`}
    >
      {allowMultiSelect ? (
        <BrowserRowIcon
          title={title}
          url={url}
          iconSrc={iconSrc}
          useExtensionFavicon={hasFaviconPerm}
          checked={isChecked}
          hasAnySelected={inMultiSelectMode}
          onToggleSelect={() =>
            onToggleSelectItem({
              key: rowKey,
              title,
              url,
            })
          }
        />
      ) : (
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg overflow-hidden border ${
            isDark
              ? 'border-white/[0.1] bg-white/[0.08] text-white/80'
              : 'border-black/[0.06] bg-white text-[#3a3a3c]'
          }`}
        >
          <Globe className="h-4 w-4 opacity-75" />
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div
          className={`truncate text-[13px] font-medium ${
            isDark ? 'text-white/92' : 'text-[#1c1c1e]'
          }`}
        >
          {title || formatDisplayDomain(url)}
        </div>
        <div
          className={`truncate text-[11px] ${
            isDark ? 'text-white/45' : 'text-[#6c6c70]'
          }`}
        >
          {subtitle}
        </div>
      </div>

      <div
        className="flex shrink-0 items-center gap-1.5"
        onClick={(e) => e.stopPropagation()}
      >
        {extraAction}
        {isInCustomLibrary ? (
          <span
            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-medium select-none ${
              isDark
                ? 'bg-white/[0.08] text-white/48'
                : 'bg-black/[0.055] text-[#8e8e93]'
            }`}
          >
            <Check className="h-3 w-3 text-[#34c759]" />
            <span>{t.appLibraryTitle}</span>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onSaveSingleToLibrary({ title, url }, rowKey)}
            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${
              isDark
                ? 'bg-[#0a84ff]/20 text-[#1ea5fc] hover:bg-[#0a84ff] hover:text-white'
                : 'bg-[#007aff]/12 text-[#007aff] hover:bg-[#007aff] hover:text-white'
            }`}
          >
            {t.appLibraryImportSingleBtn}
          </button>
        )}
      </div>
    </div>
  );
};

export interface BrowserImportModalProps {
  isDark: boolean;
  isExt: boolean;
  openCase: 'current' | 'newTab';
  pushingKey: string | null;
  hasFaviconPerm: boolean;
  floatingModalBg: string;
  floatingModalShadow: string;
  floatingModalBorder: string;
  browserCardRef: React.RefObject<HTMLDivElement | null>;
  htmlFileInputRef: React.RefObject<HTMLInputElement | null>;
  browserTab: BrowserSourceTab;
  browserSearch: string;
  browserSearchPlaceholder: string;
  customLibraryUrlSet: Set<string>;
  selectedMap: Record<string, SelectableBookmarkItem>;
  selectedItems: SelectableBookmarkItem[];
  tabScope: 'current' | 'all';
  tabsLoading: boolean;
  filteredTabs: BrowserTabEntry[];
  historyPerm: boolean | null;
  historyRange: HistoryTimeRange;
  historySort: HistorySortBy;
  historyLoading: boolean;
  historyList: BrowserHistoryEntry[];
  bookmarksPerm: boolean | null;
  bookmarkTree: BookmarkTreeNode[];
  bookmarkPath: BookmarkTreeNode[];
  bookmarksLoading: boolean;
  bookmarksHtmlError: string;
  currentFolderTitle: string;
  currentFolderSubfolders: BookmarkTreeNode[];
  currentFolderBookmarks: Array<BookmarkTreeNode & { url: string }>;
  flattenedBookmarksSearch: FlattenedBookmarkEntry[];
  onChangeBrowserTab: (tab: BrowserSourceTab) => void;
  onChangeBrowserSearch: (value: string) => void;
  onChangeTabScope: (scope: 'current' | 'all') => void;
  onChangeHistoryRange: (range: HistoryTimeRange) => void;
  onChangeHistorySort: (sort: HistorySortBy) => void;
  onResetBookmarkPath: () => void;
  onSliceBookmarkPath: (indexInclusive: number) => void;
  onPushBookmarkFolder: (folder: BookmarkTreeNode) => void;
  onToggleSelectItem: (item: SelectableBookmarkItem) => void;
  onClearSelection: () => void;
  onSaveSingleToLibrary: (entry: BookmarkEntryInput, pushId: string) => void;
  onSaveEntriesAsGroup: (
    groupTitle: string,
    entries: BookmarkEntryInput[],
    pushId: string
  ) => void;
  onBatchSaveToCollection: () => void;
  onBatchMergeLibraryGroup: () => void;
  onRequestHistoryPerm: () => void;
  onRequestBookmarksPerm: () => void;
  onBookmarksHtmlUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onClose: () => void;
}

export const BrowserImportModal: React.FC<BrowserImportModalProps> = ({
  isDark,
  isExt,
  openCase,
  pushingKey,
  hasFaviconPerm,
  floatingModalBg,
  floatingModalShadow,
  floatingModalBorder,
  browserCardRef,
  htmlFileInputRef,
  browserTab,
  browserSearch,
  browserSearchPlaceholder,
  customLibraryUrlSet,
  selectedMap,
  selectedItems,
  tabScope,
  tabsLoading,
  filteredTabs,
  historyPerm,
  historyRange,
  historySort,
  historyLoading,
  historyList,
  bookmarksPerm,
  bookmarkTree,
  bookmarkPath,
  bookmarksLoading,
  bookmarksHtmlError,
  currentFolderTitle,
  currentFolderSubfolders,
  currentFolderBookmarks,
  flattenedBookmarksSearch,
  onChangeBrowserTab,
  onChangeBrowserSearch,
  onChangeTabScope,
  onChangeHistoryRange,
  onChangeHistorySort,
  onResetBookmarkPath,
  onSliceBookmarkPath,
  onPushBookmarkFolder,
  onToggleSelectItem,
  onClearSelection,
  onSaveSingleToLibrary,
  onSaveEntriesAsGroup,
  onBatchSaveToCollection,
  onBatchMergeLibraryGroup,
  onRequestHistoryPerm,
  onRequestBookmarksPerm,
  onBookmarksHtmlUpload,
  onClose,
}) => {
  const t = useT();
  const hasAnySelected = selectedItems.length > 0;

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[10040] flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        className="animate-fade pointer-events-none fixed inset-0 bg-black/28"
      />
      <GlassSurface
        ref={browserCardRef}
        theme={isDark ? 'dark' : 'light'}
        radius={26}
        squircle
        blurPx={26}
        saturate={180}
        surfaceBackground={floatingModalBg}
        shadow={floatingModalShadow}
        borderColor={floatingModalBorder}
        clipContent
        contentClassName="flex h-full w-full flex-col"
        className="h-[min(640px,84vh)] w-[min(760px,94vw)]"
      >
        <div
          className={`flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-6 pt-4 pb-3.5 ${
            isDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
          }`}
        >
          <div
            className={`inline-flex rounded-xl p-1 ${
              isDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
            }`}
          >
            {(
              [
                {
                  id: 'tabs' as const,
                  label: t.openTabs,
                  icon: <AppWindow className="h-3.5 w-3.5" />,
                },
                {
                  id: 'history' as const,
                  label: t.browserHistory,
                  icon: <History className="h-3.5 w-3.5" />,
                },
                {
                  id: 'bookmarks' as const,
                  label: t.browserBookmarks,
                  icon: <Bookmark className="h-3.5 w-3.5" />,
                },
              ] as const
            ).map((item) => {
              const active = browserTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeBrowserTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12.5px] font-medium transition cursor-pointer ${
                    active
                      ? isDark
                        ? 'bg-white/[0.18] text-white shadow-xs'
                        : 'bg-white text-[#1c1c1e] shadow-xs'
                      : isDark
                      ? 'text-white/62 hover:text-white/90'
                      : 'text-[#6c6c70] hover:text-[#1c1c1e]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${
              isDark
                ? 'bg-white/[0.1] hover:bg-white/[0.18] text-white/80'
                : 'bg-black/[0.06] hover:bg-black/[0.12] text-[#3a3a3c]'
            }`}
          >
            <X className="h-3.5 w-3.5 stroke-[2.3]" />
          </button>
        </div>

        <div className="shrink-0 px-6 pt-3.5 pb-2.5">
          <div className="relative">
            <Search
              className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 ${
                isDark ? 'text-white/42' : 'text-black/40'
              }`}
            />
            <input
              type="text"
              value={browserSearch}
              onChange={(e) => onChangeBrowserSearch(e.target.value)}
              placeholder={browserSearchPlaceholder}
              className={`h-[38px] w-full rounded-xl border pl-9 pr-8 text-[13px] outline-none transition ${
                isDark
                  ? 'border-white/[0.1] bg-white/[0.07] text-white placeholder:text-white/38 focus:border-[#0a84ff]'
                  : 'border-black/[0.08] bg-white/85 text-[#1c1c1e] placeholder:text-black/38 focus:border-[#007aff]'
              }`}
            />
            {browserSearch && (
              <button
                type="button"
                onClick={() => onChangeBrowserSearch('')}
                aria-label={t.clearFilter}
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 flex h-4 w-4 items-center justify-center rounded-full cursor-pointer ${
                  isDark
                    ? 'text-white/55 hover:bg-white/15'
                    : 'text-black/45 hover:bg-black/10'
                }`}
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {browserTab === 'tabs' && (
          <div className="flex flex-1 flex-col overflow-hidden px-6 pb-4">
            {!isExt ? (
              <div className="flex flex-1 items-center justify-center">
                <div
                  className={`max-w-sm rounded-2xl border p-6 text-center ${
                    isDark
                      ? 'border-white/[0.1] bg-white/[0.05]'
                      : 'border-black/[0.06] bg-white/80'
                  }`}
                >
                  <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#007aff]/14 text-[#0a84ff]">
                    <AppWindow className="h-5 w-5" />
                  </div>
                  <h4
                    className={`text-sm font-semibold ${
                      isDark ? 'text-white' : 'text-[#1c1c1e]'
                    }`}
                  >
                    {t.extensionRequiredTitle}
                  </h4>
                  <p
                    className={`mt-1.5 text-xs leading-relaxed ${
                      isDark ? 'text-white/55' : 'text-[#6c6c70]'
                    }`}
                  >
                    {t.tabsWebTip}
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
                  <div
                    className={`inline-flex rounded-xl p-0.5 ${
                      isDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
                    }`}
                  >
                    {(['current', 'all'] as const).map((scope) => (
                      <button
                        key={scope}
                        type="button"
                        onClick={() => onChangeTabScope(scope)}
                        className={`rounded-[10px] px-3 py-1 text-xs font-medium transition cursor-pointer ${
                          tabScope === scope
                            ? isDark
                              ? 'bg-white/[0.18] text-white shadow-2xs'
                              : 'bg-white text-[#007aff] shadow-2xs'
                            : isDark
                            ? 'text-white/60 hover:text-white'
                            : 'text-[#6c6c70] hover:text-[#1c1c1e]'
                        }`}
                      >
                        {scope === 'current' ? t.currentWindow : t.allWindows}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={filteredTabs.length === 0}
                    onClick={() =>
                      onSaveEntriesAsGroup(
                        t.defaultTabsFolderTitle,
                        filteredTabs.map((tab) => ({
                          title: tab.title,
                          url: tab.url,
                        })),
                        'tabs-batch'
                      )
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                      filteredTabs.length > 0
                        ? 'bg-[#007aff] hover:bg-[#007aff] text-white cursor-pointer'
                        : isDark
                        ? 'bg-white/[0.08] text-white/30 cursor-not-allowed'
                        : 'bg-black/[0.06] text-black/30 cursor-not-allowed'
                    } ${pushingKey === 'tabs-batch' ? 'push-animation' : ''}`}
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    <span>{t.appLibraryImportTabsAsGroup}</span>
                  </button>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto pr-1 pb-14">
                  {tabsLoading ? (
                    <AdaptiveSkeletonRows isDark={isDark} />
                  ) : filteredTabs.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center gap-2.5 text-center">
                      <p
                        className={`text-sm ${
                          isDark ? 'text-white/45' : 'text-[#8e8e93]'
                        }`}
                      >
                        {t.emptyTabs}
                      </p>
                      {browserSearch.trim() && (
                        <button
                          type="button"
                          onClick={() => onChangeBrowserSearch('')}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                            isDark
                              ? 'bg-white/[0.1] hover:bg-white/[0.16] text-white/80'
                              : 'bg-black/[0.06] hover:bg-black/[0.1] text-[#3a3a3c]'
                          }`}
                        >
                          {t.clearFilter}
                        </button>
                      )}
                    </div>
                  ) : (
                    filteredTabs.map((tab, idx) => {
                      const rowKey = `tab-${tab.id ?? idx}-${tab.url}`;
                      return (
                        <BrowserImportRow
                          key={rowKey}
                          rowKey={rowKey}
                          title={tab.title}
                          url={tab.url}
                          subtitle={formatDisplayDomain(tab.url)}
                          iconSrc={tab.favIconUrl}
                          isDark={isDark}
                          openCase={openCase}
                          hasFaviconPerm={hasFaviconPerm}
                          customLibraryUrlSet={customLibraryUrlSet}
                          selectedMap={selectedMap}
                          hasAnySelected={hasAnySelected}
                          pushingKey={pushingKey}
                          onToggleSelectItem={onToggleSelectItem}
                          onSaveSingleToLibrary={onSaveSingleToLibrary}
                          extraAction={
                            tab.id !== undefined ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void activateBrowserTab(
                                    tab.id!,
                                    tab.windowId
                                  )
                                }
                                className={`inline-flex items-center gap-1 rounded-xl px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                                  isDark
                                    ? 'bg-white/[0.08] hover:bg-white/[0.15] text-white/75'
                                    : 'bg-black/[0.05] hover:bg-black/[0.1] text-[#3a3a3c]'
                                }`}
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>{t.switchToTab}</span>
                              </button>
                            ) : null
                          }
                        />
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {browserTab === 'history' && (
          <div className="flex flex-1 flex-col overflow-hidden px-6 pb-4">
            {!isExt ? (
              <div className="flex flex-1 items-center justify-center">
                <div
                  className={`max-w-sm rounded-2xl border p-6 text-center ${
                    isDark
                      ? 'border-white/[0.1] bg-white/[0.05]'
                      : 'border-black/[0.06] bg-white/80'
                  }`}
                >
                  <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#007aff]/14 text-[#0a84ff]">
                    <History className="h-5 w-5" />
                  </div>
                  <h4
                    className={`text-sm font-semibold ${
                      isDark ? 'text-white' : 'text-[#1c1c1e]'
                    }`}
                  >
                    {t.extensionRequiredTitle}
                  </h4>
                  <p
                    className={`mt-1.5 text-xs leading-relaxed ${
                      isDark ? 'text-white/55' : 'text-[#6c6c70]'
                    }`}
                  >
                    {t.historyWebTip}
                  </p>
                </div>
              </div>
            ) : historyPerm === null ? (
              <div className="flex-1 overflow-y-auto pr-1">
                <AdaptiveSkeletonRows isDark={isDark} />
              </div>
            ) : historyPerm === false ? (
              <div className="flex flex-1 items-center justify-center">
                <div
                  className={`max-w-sm rounded-2xl border p-6 text-center ${
                    isDark
                      ? 'border-white/[0.1] bg-white/[0.05]'
                      : 'border-black/[0.06] bg-white/80'
                  }`}
                >
                  <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#007aff]/14 text-[#0a84ff]">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <h4
                    className={`text-sm font-semibold ${
                      isDark ? 'text-white' : 'text-[#1c1c1e]'
                    }`}
                  >
                    {t.historyAuthTitle}
                  </h4>
                  <p
                    className={`mt-1.5 text-xs leading-relaxed ${
                      isDark ? 'text-white/55' : 'text-[#6c6c70]'
                    }`}
                  >
                    {t.historyAuthDesc}
                  </p>
                  <button
                    type="button"
                    onClick={onRequestHistoryPerm}
                    className="mt-4 inline-flex items-center justify-center rounded-xl bg-[#007aff] hover:bg-[#007aff] px-5 py-2 text-xs font-medium text-white transition cursor-pointer"
                  >
                    {t.grantHistoryPermission}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2">
                  <div
                    className={`inline-flex rounded-xl p-0.5 ${
                      isDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
                    }`}
                  >
                    {(
                      [
                        { id: 'today', label: t.historyToday },
                        { id: 'yesterday', label: t.historyYesterday },
                        { id: 'week', label: t.historyLast7Days },
                        { id: 'all', label: t.historyAll },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onChangeHistoryRange(item.id)}
                        className={`rounded-[10px] px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                          historyRange === item.id
                            ? isDark
                              ? 'bg-white/[0.18] text-white shadow-2xs'
                              : 'bg-white text-[#007aff] shadow-2xs'
                            : isDark
                            ? 'text-white/60 hover:text-white'
                            : 'text-[#6c6c70] hover:text-[#1c1c1e]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <div
                    className={`inline-flex rounded-xl p-0.5 ${
                      isDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
                    }`}
                  >
                    {(
                      [
                        { id: 'recent', label: t.sortRecent },
                        { id: 'frequent', label: t.sortFrequent },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onChangeHistorySort(item.id)}
                        className={`rounded-[10px] px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                          historySort === item.id
                            ? isDark
                              ? 'bg-white/[0.18] text-white shadow-2xs'
                              : 'bg-white text-[#007aff] shadow-2xs'
                            : isDark
                            ? 'text-white/60 hover:text-white'
                            : 'text-[#6c6c70] hover:text-[#1c1c1e]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto pr-1 pb-14">
                  {historyLoading ? (
                    <AdaptiveSkeletonRows isDark={isDark} />
                  ) : historyList.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center gap-2.5 text-center">
                      <p
                        className={`text-sm ${
                          isDark ? 'text-white/45' : 'text-[#8e8e93]'
                        }`}
                      >
                        {t.emptyHistory}
                      </p>
                      {(browserSearch.trim() || historyRange !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            onChangeBrowserSearch('');
                            onChangeHistoryRange('all');
                          }}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                            isDark
                              ? 'bg-white/[0.1] hover:bg-white/[0.16] text-white/80'
                              : 'bg-black/[0.06] hover:bg-black/[0.1] text-[#3a3a3c]'
                          }`}
                        >
                          {t.clearFilter}
                        </button>
                      )}
                    </div>
                  ) : (
                    historyList.map((entry) => {
                      const rowKey = `hist-${entry.id}-${entry.url}`;
                      const timeLabel = formatHistoryTime(entry.lastVisitTime);
                      const subtitleParts = [formatDisplayDomain(entry.url)];
                      if (timeLabel) subtitleParts.push(timeLabel);
                      if (entry.visitCount > 0) {
                        subtitleParts.push(
                          `${entry.visitCount} ${t.visitCountSuffix}`
                        );
                      }
                      return (
                        <BrowserImportRow
                          key={rowKey}
                          rowKey={rowKey}
                          title={entry.title}
                          url={entry.url}
                          subtitle={subtitleParts.join(' · ')}
                          isDark={isDark}
                          openCase={openCase}
                          hasFaviconPerm={hasFaviconPerm}
                          customLibraryUrlSet={customLibraryUrlSet}
                          selectedMap={selectedMap}
                          hasAnySelected={hasAnySelected}
                          pushingKey={pushingKey}
                          onToggleSelectItem={onToggleSelectItem}
                          onSaveSingleToLibrary={onSaveSingleToLibrary}
                        />
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {browserTab === 'bookmarks' && (
          <div className="flex flex-1 flex-col overflow-hidden px-6 pb-4">
            <input
              ref={htmlFileInputRef}
              type="file"
              accept=".html,.htm,text/html"
              onChange={onBookmarksHtmlUpload}
              className="hidden"
            />

            {isExt && bookmarksPerm === null ? (
              <div className="flex-1 overflow-y-auto pr-1">
                <AdaptiveSkeletonRows isDark={isDark} />
              </div>
            ) : isExt && bookmarksPerm === false ? (
              <div className="flex flex-1 items-center justify-center">
                <div
                  className={`max-w-sm rounded-2xl border p-6 text-center ${
                    isDark
                      ? 'border-white/[0.1] bg-white/[0.05]'
                      : 'border-black/[0.06] bg-white/80'
                  }`}
                >
                  <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#007aff]/14 text-[#0a84ff]">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <h4
                    className={`text-sm font-semibold ${
                      isDark ? 'text-white' : 'text-[#1c1c1e]'
                    }`}
                  >
                    {t.bookmarksAuthTitle}
                  </h4>
                  <p
                    className={`mt-1.5 text-xs leading-relaxed ${
                      isDark ? 'text-white/55' : 'text-[#6c6c70]'
                    }`}
                  >
                    {t.bookmarksAuthDesc}
                  </p>
                  <button
                    type="button"
                    onClick={onRequestBookmarksPerm}
                    className="mt-4 inline-flex items-center justify-center rounded-xl bg-[#007aff] hover:bg-[#007aff] px-5 py-2 text-xs font-medium text-white transition cursor-pointer"
                  >
                    {t.grantBookmarksPermission}
                  </button>
                </div>
              </div>
            ) : !isExt && bookmarkTree.length === 0 ? (
              <div className="flex flex-1 items-center justify-center">
                <div
                  className={`max-w-sm rounded-2xl border p-6 text-center ${
                    isDark
                      ? 'border-white/[0.1] bg-white/[0.05]'
                      : 'border-black/[0.06] bg-white/80'
                  }`}
                >
                  <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#007aff]/14 text-[#0a84ff]">
                    <Upload className="h-5 w-5" />
                  </div>
                  <h4
                    className={`text-sm font-semibold ${
                      isDark ? 'text-white' : 'text-[#1c1c1e]'
                    }`}
                  >
                    {t.browserBookmarks}
                  </h4>
                  <p
                    className={`mt-1.5 text-xs leading-relaxed ${
                      isDark ? 'text-white/55' : 'text-[#6c6c70]'
                    }`}
                  >
                    {t.bookmarksWebTip}
                  </p>
                  {bookmarksHtmlError && (
                    <p className="mt-2 text-xs text-[#ff453a]">
                      {bookmarksHtmlError}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => htmlFileInputRef.current?.click()}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#007aff] hover:bg-[#007aff] px-5 py-2 text-xs font-medium text-white transition cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{t.importBookmarksHtml}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto text-xs">
                    <button
                      type="button"
                      onClick={onResetBookmarkPath}
                      className={`shrink-0 rounded-lg px-2 py-1 font-medium transition cursor-pointer ${
                        bookmarkPath.length === 0
                          ? isDark
                            ? 'bg-[#0a84ff]/22 text-[#1ea5fc]'
                            : 'bg-[#007aff]/12 text-[#007aff]'
                          : isDark
                          ? 'text-white/65 hover:bg-white/[0.08]'
                          : 'text-[#6c6c70] hover:bg-black/[0.05]'
                      }`}
                    >
                      {t.rootBookmarks}
                    </button>
                    {bookmarkPath.map((folder, idx) => (
                      <React.Fragment key={folder.id}>
                        <ChevronRight
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isDark ? 'text-white/30' : 'text-black/30'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => onSliceBookmarkPath(idx)}
                          className={`max-w-[140px] truncate rounded-lg px-2 py-1 font-medium transition cursor-pointer ${
                            idx === bookmarkPath.length - 1
                              ? isDark
                                ? 'bg-[#0a84ff]/22 text-[#1ea5fc]'
                                : 'bg-[#007aff]/12 text-[#007aff]'
                              : isDark
                              ? 'text-white/65 hover:bg-white/[0.08]'
                              : 'text-[#6c6c70] hover:bg-black/[0.05]'
                          }`}
                        >
                          {folder.title}
                        </button>
                      </React.Fragment>
                    ))}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {!isExt && (
                      <button
                        type="button"
                        onClick={() => htmlFileInputRef.current?.click()}
                        className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                          isDark
                            ? 'bg-white/[0.1] hover:bg-white/[0.16] text-white/80'
                            : 'bg-black/[0.06] hover:bg-black/[0.1] text-[#3a3a3c]'
                        }`}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>{t.reimportBookmarksHtml}</span>
                      </button>
                    )}
                    {!browserSearch.trim() && (
                      <button
                        type="button"
                        disabled={currentFolderBookmarks.length === 0}
                        onClick={() =>
                          onSaveEntriesAsGroup(
                            currentFolderTitle,
                            currentFolderBookmarks.map((bm) => ({
                              title: bm.title,
                              url: bm.url,
                            })),
                            'bm-folder-batch'
                          )
                        }
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                          currentFolderBookmarks.length > 0
                            ? 'bg-[#007aff] hover:bg-[#007aff] text-white cursor-pointer'
                            : isDark
                            ? 'bg-white/[0.08] text-white/30 cursor-not-allowed'
                            : 'bg-black/[0.06] text-black/30 cursor-not-allowed'
                        } ${
                          pushingKey === 'bm-folder-batch'
                            ? 'push-animation'
                            : ''
                        }`}
                      >
                        <FolderPlus className="h-3.5 w-3.5" />
                        <span>{t.appLibraryImportFolderAsGroup}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto pr-1 pb-14">
                  {bookmarksLoading ? (
                    <AdaptiveSkeletonRows isDark={isDark} />
                  ) : browserSearch.trim() ? (
                    flattenedBookmarksSearch.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center gap-2.5 text-center">
                        <p
                          className={`text-sm ${
                            isDark ? 'text-white/45' : 'text-[#8e8e93]'
                          }`}
                        >
                          {t.emptyBookmarks}
                        </p>
                        <button
                          type="button"
                          onClick={() => onChangeBrowserSearch('')}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                            isDark
                              ? 'bg-white/[0.1] hover:bg-white/[0.16] text-white/80'
                              : 'bg-black/[0.06] hover:bg-black/[0.1] text-[#3a3a3c]'
                          }`}
                        >
                          {t.clearFilter}
                        </button>
                      </div>
                    ) : (
                      flattenedBookmarksSearch.map((item) => {
                        const rowKey = `bm-search-${item.id}-${item.url}`;
                        const domain = formatDisplayDomain(item.url);
                        const pathLabel = item.folderPath.join(' / ');
                        return (
                          <BrowserImportRow
                            key={rowKey}
                            rowKey={rowKey}
                            title={item.title}
                            url={item.url}
                            subtitle={
                              pathLabel ? `${domain} · ${pathLabel}` : domain
                            }
                            isDark={isDark}
                            openCase={openCase}
                            hasFaviconPerm={hasFaviconPerm}
                            customLibraryUrlSet={customLibraryUrlSet}
                            selectedMap={selectedMap}
                            hasAnySelected={hasAnySelected}
                            pushingKey={pushingKey}
                            onToggleSelectItem={onToggleSelectItem}
                            onSaveSingleToLibrary={onSaveSingleToLibrary}
                          />
                        );
                      })
                    )
                  ) : currentFolderSubfolders.length === 0 &&
                    currentFolderBookmarks.length === 0 ? (
                    <div
                      className={`flex h-full items-center justify-center text-sm ${
                        isDark ? 'text-white/45' : 'text-[#8e8e93]'
                      }`}
                    >
                      {t.emptyBookmarks}
                    </div>
                  ) : (
                    <>
                      {currentFolderSubfolders.map((folder) => {
                        const childCount = folder.children?.length ?? 0;
                        return (
                          <button
                            key={folder.id}
                            type="button"
                            onClick={() => onPushBookmarkFolder(folder)}
                            className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition cursor-pointer ${
                              isDark
                                ? 'border-white/[0.08] bg-white/[0.05] hover:border-white/[0.15] hover:bg-white/[0.085]'
                                : 'border-black/[0.06] bg-white/80 hover:border-black/[0.12] hover:bg-white'
                            }`}
                          >
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                isDark
                                  ? 'bg-[#0a84ff]/20 text-[#1ea5fc]'
                                  : 'bg-[#007aff]/12 text-[#007aff]'
                              }`}
                            >
                              <Folder className="h-4 w-4" />
                            </span>
                            <span
                              className={`min-w-0 flex-1 truncate text-[13px] font-medium ${
                                isDark ? 'text-white/92' : 'text-[#1c1c1e]'
                              }`}
                            >
                              {folder.title || t.defaultBookmarksFolderTitle}
                            </span>
                            <span
                              className={`shrink-0 text-[11px] ${
                                isDark ? 'text-white/45' : 'text-[#8e8e93]'
                              }`}
                            >
                              {childCount} {t.folderItemUnit}
                            </span>
                            <ChevronRight
                              className={`h-4 w-4 shrink-0 ${
                                isDark ? 'text-white/35' : 'text-black/35'
                              }`}
                            />
                          </button>
                        );
                      })}

                      {currentFolderBookmarks.map((bm) => {
                        const rowKey = `bm-${bm.id}-${bm.url}`;
                        return (
                          <BrowserImportRow
                            key={rowKey}
                            rowKey={rowKey}
                            title={bm.title}
                            url={bm.url}
                            subtitle={formatDisplayDomain(bm.url)}
                            isDark={isDark}
                            openCase={openCase}
                            hasFaviconPerm={hasFaviconPerm}
                            customLibraryUrlSet={customLibraryUrlSet}
                            selectedMap={selectedMap}
                            hasAnySelected={hasAnySelected}
                            pushingKey={pushingKey}
                            onToggleSelectItem={onToggleSelectItem}
                            onSaveSingleToLibrary={onSaveSingleToLibrary}
                          />
                        );
                      })}
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {hasAnySelected && (
          <div
            data-theme={isDark ? 'dark' : 'light'}
            className={`mac-modal-glass absolute inset-x-6 bottom-3.5 z-20 flex items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 backdrop-blur-xl shadow-[0_14px_34px_rgba(0,0,0,0.28)] ${
              isDark
                ? 'border-white/[0.15] bg-[#242426]/92'
                : 'border-black/[0.08] bg-white/95'
            }`}
          >
            <span
              className={`text-xs font-semibold ${
                isDark ? 'text-white' : 'text-[#1c1c1e]'
              }`}
            >
              {t.selectedPrefix} {selectedItems.length} {t.selectedUnit}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClearSelection}
                className={`rounded-xl px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  isDark
                    ? 'bg-white/[0.1] hover:bg-white/[0.16] text-white/80'
                    : 'bg-black/[0.06] hover:bg-black/[0.1] text-[#3a3a3c]'
                }`}
              >
                {t.clearSelection}
              </button>
              <button
                type="button"
                onClick={onBatchSaveToCollection}
                className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  isDark
                    ? 'bg-[#0a84ff]/20 hover:bg-[#0a84ff]/30 text-[#1ea5fc]'
                    : 'bg-[#007aff]/12 hover:bg-[#007aff]/18 text-[#007aff]'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.appLibraryImportSelectedIndividually}</span>
              </button>
              <button
                type="button"
                onClick={onBatchMergeLibraryGroup}
                className="inline-flex items-center gap-1 rounded-xl bg-[#007aff] hover:bg-[#007aff] px-3 py-1.5 text-xs font-medium text-white transition cursor-pointer"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>{t.appLibraryImportMergeGroup}</span>
              </button>
            </div>
          </div>
        )}
      </GlassSurface>
    </div>
  );
};
