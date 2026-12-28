import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AppWindow,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Folder,
  FolderInput,
  FolderPlus,
  Globe,
  History,
  Pencil,
  Pin,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import {
  getRandomBookmarkColor,
  PRESET_SITE_CATEGORIES,
  PRESET_SITES,
} from '../../data/presets';
import {
  activateBrowserTab,
  flattenBookmarkTree,
  formatDisplayDomain,
  getBrowserBookmarkTree,
  hasOptionalPermissions,
  isExtensionEnv,
  isValidUrl,
  normalizeUrl,
  normalizeUrlForCompare,
  openLink,
  parseBookmarksHtml,
  queryBrowserHistory,
  queryBrowserTabs,
  requestOptionalPermissions,
  toBookmarkData,
  type BookmarkEntryInput,
  type BookmarkTreeNode,
  type BrowserHistoryEntry,
  type BrowserTabEntry,
  type HistorySortBy,
  type HistoryTimeRange,
} from '../../platform/browser';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useGridMetrics } from '../../hooks/useGridMetrics';
import { useMacMenuMotion } from '../../hooks/useMacMenuMotion';
import { GlassSurface } from '../ui/GlassSurface';
import { useT } from '../../i18n';
import type {
  BookmarkData,
  BookmarkPreviewType,
  FolderData,
} from '../../types';
import {
  consumeRecentOriginRect,
  getElementOriginRect,
  type OriginRect,
} from '../../utils/originRect';
import {
  prefersReducedMotion,
  smoothstep,
  SPRING_DT,
  stepSpring,
  type SpringState,
} from '../../utils/spring';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import {
  BrowserRowIcon,
  formatHistoryTime,
  type SelectableBookmarkItem,
} from './add-widget/constants';
import {
  AppLibraryCategoryPod,
  AppLibraryPodMiniGrid,
  AppLibrarySiteTile,
  ManualBookmarkPane,
  type LibraryCategoryOption,
  type LibraryDisplayEntry,
} from './add-widget/ManualAndPresetPane';

type BrowserSourceTab = 'tabs' | 'history' | 'bookmarks';
type SubModalKind = 'new' | 'browser' | 'rename-group' | null;

type ContextMenuTarget =
  | { kind: 'entry'; entry: LibraryDisplayEntry }
  | { kind: 'pod'; podId: string; title: string; isCustomGroup: boolean };

interface AddWidgetModalProps {
  open: boolean;
  onClose: () => void;
  onExitStart?: () => void;
}

const OVERLAY_ENTER_RESPONSE = 0.36;
const OVERLAY_ENTER_DAMPING = 0.86;
const OVERLAY_EXIT_RESPONSE = 0.24;
const OVERLAY_EXIT_DAMPING = 0.98;

const POD_EXPAND_RESPONSE = 0.31;
const POD_EXPAND_DAMPING = 0.96;
const POD_COLLAPSE_RESPONSE = 0.22;
const POD_COLLAPSE_DAMPING = 1.0;
const CATEGORY_PANEL_RADIUS_PX = 30;
const POD_RADIUS_RATIO = 0.225;

interface CategoryMorphGeometry {
  hasOrigin: boolean;
  targetCenterX: number;
  targetCenterY: number;
  tw: number;
  th: number;
  dx: number;
  dy: number;
  s0: number;
  localW0: number;
  localH0: number;
  insetX0: number;
  insetY0: number;
  r0: number;
  targetRadius: number;
}

function computeCategoryMorphGeometry(
  origin: OriginRect | null | undefined,
  target: OriginRect | null | undefined,
  targetRadius: number
): CategoryMorphGeometry {
  const safeTargetRadius = Math.max(12, targetRadius);
  const tw = Math.max(1, target?.width ?? 640);
  const th = Math.max(1, target?.height ?? 320);
  const targetCenterX = (target?.left ?? 0) + tw / 2;
  const targetCenterY = (target?.top ?? 0) + th / 2;

  if (
    !origin ||
    !target ||
    origin.width <= 0 ||
    origin.height <= 0 ||
    target.width <= 0 ||
    target.height <= 0
  ) {
    return {
      hasOrigin: false,
      targetCenterX,
      targetCenterY,
      tw,
      th,
      dx: 0,
      dy: 16,
      s0: 0.9,
      localW0: tw,
      localH0: th,
      insetX0: 0,
      insetY0: 0,
      r0: safeTargetRadius,
      targetRadius: safeTargetRadius,
    };
  }

  const ow = origin.width;
  const oh = origin.height;
  const dx = origin.left + ow / 2 - targetCenterX;
  const dy = origin.top + oh / 2 - targetCenterY;

  // 等比覆盖源正方形，允许面板比卡片矮时 s0 > 1，避免起止帧尺寸被截断产生突变
  const s0 = Math.max(0.08, Math.max(ow / tw, oh / th));
  const localW0 = ow / s0;
  const localH0 = oh / s0;
  const insetX0 = Math.max(0, (tw - localW0) / 2);
  const insetY0 = Math.max(0, (th - localH0) / 2);
  const r0 = (Math.min(ow, oh) * POD_RADIUS_RATIO) / s0;

  return {
    hasOrigin: true,
    targetCenterX,
    targetCenterY,
    tw,
    th,
    dx,
    dy,
    s0,
    localW0,
    localH0,
    insetX0,
    insetY0,
    r0,
    targetRadius: safeTargetRadius,
  };
}

const AdaptiveSkeletonRows: React.FC<{ isDark: boolean }> = ({ isDark }) => (
  <div className="space-y-2 py-2">
    {[0, 1, 2, 3, 4].map((idx) => (
      <div
        key={idx}
        className={`flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 animate-pulse ${
          isDark
            ? 'border-white/[0.08] bg-white/[0.05]'
            : 'border-black/[0.06] bg-white/75'
        }`}
      >
        <div
          className={`h-8 w-8 rounded-lg shrink-0 ${
            isDark ? 'bg-white/[0.12]' : 'bg-black/[0.08]'
          }`}
        />
        <div className="flex-1 space-y-1.5">
          <div
            className={`h-3.5 w-2/5 rounded ${
              isDark ? 'bg-white/[0.14]' : 'bg-black/[0.09]'
            }`}
          />
          <div
            className={`h-2.5 w-1/4 rounded ${
              isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'
            }`}
          />
        </div>
        <div
          className={`h-7 w-16 rounded-lg shrink-0 ${
            isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'
          }`}
        />
      </div>
    ))}
  </div>
);

interface LibraryContextMenuProps {
  state: {
    position: { x: number; y: number };
    target: ContextMenuTarget;
  } | null;
  isDark: boolean;
  categoryOptions: LibraryCategoryOption[];
  onClose: () => void;
  onOpenEntry: (entry: LibraryDisplayEntry, mode: 'default' | 'newTab') => void;
  onAddEntryToDesktop: (entry: LibraryDisplayEntry) => void;
  onPinEntryToDock: (entry: LibraryDisplayEntry) => void;
  onEditCustomEntry: (entry: LibraryDisplayEntry) => void;
  onMoveCustomEntryCategory: (customId: string, categoryId: string) => void;
  onDeleteCustomEntry: (entry: LibraryDisplayEntry) => void;
  onExpandPod: (podId: string) => void;
  onAddPodFolderToDesktop: (podId: string) => void;
  onPinPodFolderToDock: (podId: string) => void;
  onRenameCustomGroup: (groupId: string, currentTitle: string) => void;
  onDeleteCustomGroup: (groupId: string) => void;
}

const LibraryContextMenu: React.FC<LibraryContextMenuProps> = ({
  state,
  isDark,
  categoryOptions,
  onClose,
  onOpenEntry,
  onAddEntryToDesktop,
  onPinEntryToDock,
  onEditCustomEntry,
  onMoveCustomEntryCategory,
  onDeleteCustomEntry,
  onExpandPod,
  onAddPodFolderToDesktop,
  onPinPodFolderToDock,
  onRenameCustomGroup,
  onDeleteCustomGroup,
}) => {
  const t = useT();
  const [categoryListOpen, setCategoryListOpen] = useState(false);

  const targetKey =
    state?.target.kind === 'entry'
      ? state.target.entry.entryId
      : state?.target.kind === 'pod'
      ? `pod:${state.target.podId}`
      : '';

  const { menuRef, coords, transformOrigin, isClosing, requestClose } =
    useMacMenuMotion({
      open: Boolean(state),
      position: state?.position ?? null,
      onClose,
      viewportPadding: 10,
      fallbackWidth: 224,
      fallbackHeight: 260,
      recalcKey: `${targetKey}:${categoryListOpen ? 1 : 0}`,
    });

  useEffect(() => {
    setCategoryListOpen(false);
  }, [targetKey]);

  useEffect(() => {
    if (!state) return;
    const handlePointerDown = (e: MouseEvent) => {
      const node = e.target as Node | null;
      if (menuRef.current && node && menuRef.current.contains(node)) return;
      requestClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        requestClose();
      }
    };
    const handleWindowChange = () => requestClose();

    window.addEventListener('mousedown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleWindowChange);
    window.addEventListener('blur', handleWindowChange);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleWindowChange);
      window.removeEventListener('blur', handleWindowChange);
    };
  }, [state, menuRef, requestClose]);

  if (!state) return null;

  const runAndClose = (fn: () => void) => {
    requestClose();
    fn();
  };

  const iconTone = isDark
    ? 'text-white/75 group-hover/mitem:text-white'
    : 'text-[#5b6472] group-hover/mitem:text-white';

  const rowClass = `group/mitem flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-[7px] text-left text-[13px] font-normal transition-colors cursor-pointer ${
    isDark
      ? 'text-white/90 hover:bg-[#0a84ff] hover:text-white'
      : 'text-[#1d1d1f] hover:bg-[#007aff] hover:text-white'
  }`;

  const dangerRowClass = `group/mitem flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-[7px] text-left text-[13px] font-normal transition-colors cursor-pointer ${
    isDark
      ? 'text-[#ff453a] hover:bg-[#ff453a] hover:text-white'
      : 'text-[#ff3b30] hover:bg-[#ff3b30] hover:text-white'
  }`;

  const dividerClass = `my-1 border-t ${
    isDark ? 'border-white/[0.10]' : 'border-black/[0.07]'
  }`;

  return (
    <GlassSurface
      ref={menuRef}
      role="menu"
      theme={isDark ? 'dark' : 'light'}
      radius={14}
      blurPx={24}
      saturate={190}
      surfaceBackground={
        isDark ? 'rgba(34, 35, 42, 0.86)' : 'rgba(248, 249, 252, 0.88)'
      }
      shadow={
        isDark
          ? '0 18px 42px rgba(0, 0, 0, 0.55)'
          : '0 14px 36px rgba(15, 23, 42, 0.20)'
      }
      borderColor={
        isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(0, 0, 0, 0.08)'
      }
      clipContent
      contentClassName="p-1.5"
      style={{
        position: 'fixed',
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        transformOrigin,
        fontFamily: MAC_SYSTEM_FONT,
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`fixed z-[10120] w-[224px] select-none ${
        isClosing ? 'pointer-events-none' : ''
      }`}
    >
        {state.target.kind === 'entry' ? (
          <>
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                runAndClose(() =>
                  onOpenEntry(
                    (state.target as { kind: 'entry'; entry: LibraryDisplayEntry }).entry,
                    'default'
                  )
                )
              }
              className={rowClass}
            >
              <Globe className={`h-4 w-4 shrink-0 ${iconTone}`} />
              <span className="truncate">{t.appLibraryMenuOpen}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() =>
                runAndClose(() =>
                  onOpenEntry(
                    (state.target as { kind: 'entry'; entry: LibraryDisplayEntry }).entry,
                    'newTab'
                  )
                )
              }
              className={rowClass}
            >
              <ExternalLink className={`h-4 w-4 shrink-0 ${iconTone}`} />
              <span className="truncate">{t.appLibraryMenuOpenNewTab}</span>
            </button>

            <div className={dividerClass} />

            <button
              type="button"
              role="menuitem"
              onClick={() =>
                runAndClose(() =>
                  onAddEntryToDesktop(
                    (state.target as { kind: 'entry'; entry: LibraryDisplayEntry }).entry
                  )
                )
              }
              className={rowClass}
            >
              <Plus className={`h-4 w-4 shrink-0 ${iconTone}`} />
              <span className="truncate">{t.appLibraryMenuAddToDesktop}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() =>
                runAndClose(() =>
                  onPinEntryToDock(
                    (state.target as { kind: 'entry'; entry: LibraryDisplayEntry }).entry
                  )
                )
              }
              className={rowClass}
            >
              <Pin className={`h-4 w-4 shrink-0 ${iconTone}`} />
              <span className="truncate">{t.appLibraryMenuPinToDock}</span>
            </button>

            {state.target.entry.source === 'custom' &&
              state.target.entry.customId && (
                <>
                  <div className={dividerClass} />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() =>
                      runAndClose(() =>
                        onEditCustomEntry(
                          (
                            state.target as {
                              kind: 'entry';
                              entry: LibraryDisplayEntry;
                            }
                          ).entry
                        )
                      )
                    }
                    className={rowClass}
                  >
                    <Pencil className={`h-4 w-4 shrink-0 ${iconTone}`} />
                    <span className="truncate">{t.appLibraryMenuEdit}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setCategoryListOpen((v) => !v)}
                    className={rowClass}
                  >
                    <FolderInput className={`h-4 w-4 shrink-0 ${iconTone}`} />
                    <span className="flex-1 truncate">
                      {t.appLibraryMenuMoveCategory}
                    </span>
                    {categoryListOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    )}
                  </button>

                  {categoryListOpen && (
                    <div
                      className={`my-1 max-h-[168px] overflow-y-auto rounded-[9px] p-1 ${
                        isDark ? 'bg-black/25' : 'bg-black/[0.04]'
                      }`}
                    >
                      {categoryOptions.map((opt) => {
                        const entry = (
                          state.target as {
                            kind: 'entry';
                            entry: LibraryDisplayEntry;
                          }
                        ).entry;
                        const active = entry.category === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              runAndClose(() =>
                                onMoveCustomEntryCategory(
                                  entry.customId!,
                                  opt.id
                                )
                              )
                            }
                            className={`flex w-full items-center justify-between gap-2 rounded-[6px] px-2 py-1 text-left text-[12px] transition cursor-pointer ${
                              isDark
                                ? 'text-white/85 hover:bg-[#0a84ff] hover:text-white'
                                : 'text-[#1d1d1f] hover:bg-[#007aff] hover:text-white'
                            }`}
                          >
                            <span className="truncate">{opt.label}</span>
                            {active && (
                              <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.5]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className={dividerClass} />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() =>
                      runAndClose(() =>
                        onDeleteCustomEntry(
                          (
                            state.target as {
                              kind: 'entry';
                              entry: LibraryDisplayEntry;
                            }
                          ).entry
                        )
                      )
                    }
                    className={dangerRowClass}
                  >
                    <Trash2 className="h-4 w-4 shrink-0" />
                    <span className="truncate">{t.appLibraryMenuDelete}</span>
                  </button>
                </>
              )}
          </>
        ) : (
          <>
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                runAndClose(() =>
                  onExpandPod(
                    (
                      state.target as {
                        kind: 'pod';
                        podId: string;
                        title: string;
                        isCustomGroup: boolean;
                      }
                    ).podId
                  )
                )
              }
              className={rowClass}
            >
              <Folder className={`h-4 w-4 shrink-0 ${iconTone}`} />
              <span className="truncate">
                {
                  (
                    state.target as {
                      kind: 'pod';
                      podId: string;
                      title: string;
                      isCustomGroup: boolean;
                    }
                  ).title
                }
              </span>
            </button>

            <div className={dividerClass} />

            <button
              type="button"
              role="menuitem"
              onClick={() =>
                runAndClose(() =>
                  onAddPodFolderToDesktop(
                    (
                      state.target as {
                        kind: 'pod';
                        podId: string;
                        title: string;
                        isCustomGroup: boolean;
                      }
                    ).podId
                  )
                )
              }
              className={rowClass}
            >
              <FolderPlus className={`h-4 w-4 shrink-0 ${iconTone}`} />
              <span className="truncate">{t.appLibraryAddCategoryFolder}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() =>
                runAndClose(() =>
                  onPinPodFolderToDock(
                    (
                      state.target as {
                        kind: 'pod';
                        podId: string;
                        title: string;
                        isCustomGroup: boolean;
                      }
                    ).podId
                  )
                )
              }
              className={rowClass}
            >
              <Pin className={`h-4 w-4 shrink-0 ${iconTone}`} />
              <span className="truncate">{t.appLibraryMenuPinToDock}</span>
            </button>

            {state.target.isCustomGroup && (
              <>
                <div className={dividerClass} />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() =>
                    runAndClose(() => {
                      const podTarget = state.target as {
                        kind: 'pod';
                        podId: string;
                        title: string;
                        isCustomGroup: boolean;
                      };
                      onRenameCustomGroup(podTarget.podId, podTarget.title);
                    })
                  }
                  className={rowClass}
                >
                  <Pencil className={`h-4 w-4 shrink-0 ${iconTone}`} />
                  <span className="truncate">
                    {t.appLibraryMenuRenameGroup}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() =>
                    runAndClose(() =>
                      onDeleteCustomGroup(
                        (
                          state.target as {
                            kind: 'pod';
                            podId: string;
                            title: string;
                            isCustomGroup: boolean;
                          }
                        ).podId
                      )
                    )
                  }
                  className={dangerRowClass}
                >
                  <Trash2 className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    {t.appLibraryMenuDeleteGroup}
                  </span>
                </button>
              </>
            )}
          </>
        )}
    </GlassSurface>
  );
};

export const AddWidgetModal: React.FC<AddWidgetModalProps> = ({
  open,
  onClose,
  onExitStart,
}) => {
  const t = useT();
  const isDark = useSystemDark();
  const { cellSize } = useGridMetrics();
  const desktopIconSize = Math.round(cellSize * 0.4);
  const lang = useAppStore((s) => s.settings.lang);
  const iconStyle = useAppStore((s) => s.settings.iconStyle ?? 'default');
  const openCase = useAppStore((s) => s.settings.openCase);
  const libraryItems = useAppStore((s) => s.libraryItems);
  const libraryGroups = useAppStore((s) => s.libraryGroups);
  const addItemToActiveScreen = useAppStore((s) => s.addItemToActiveScreen);
  const addBookmarkToDock = useAppStore((s) => s.addBookmarkToDock);
  const addLibraryItems = useAppStore((s) => s.addLibraryItems);
  const addLibraryGroupWithItems = useAppStore(
    (s) => s.addLibraryGroupWithItems
  );
  const updateLibraryItem = useAppStore((s) => s.updateLibraryItem);
  const removeLibraryItem = useAppStore((s) => s.removeLibraryItem);
  const restoreLibraryItems = useAppStore((s) => s.restoreLibraryItems);
  const renameLibraryGroup = useAppStore((s) => s.renameLibraryGroup);
  const removeLibraryGroup = useAppStore((s) => s.removeLibraryGroup);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const showToast = useToastStore((s) => s.showToast);

  const isExt = isExtensionEnv();

  const [librarySearch, setLibrarySearch] = useState('');
  const [subModal, setSubModal] = useState<SubModalKind>(null);
  const [browserTab, setBrowserTab] = useState<BrowserSourceTab>(() =>
    isExt ? 'tabs' : 'bookmarks'
  );
  const [browserSearch, setBrowserSearch] = useState('');

  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [isCategoryClosing, setIsCategoryClosing] = useState(false);

  const [contextMenuState, setContextMenuState] = useState<{
    position: { x: number; y: number };
    target: ContextMenuTarget;
  } | null>(null);

  const [pushingKey, setPushingKey] = useState<string | null>(null);
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [bmTitle, setBmTitle] = useState('');
  const [bmUrl, setBmUrl] = useState('');
  const [bmUrlError, setBmUrlError] = useState('');
  const [bmBg, setBmBg] = useState(() => getRandomBookmarkColor());
  const [bmIcon, setBmIcon] = useState<string | undefined>(undefined);
  const [bmIconBg, setBmIconBg] = useState<string | undefined>(undefined);
  const [bmPreviewType, setBmPreviewType] =
    useState<BookmarkPreviewType>('icon');
  const [bmPreviewImageId, setBmPreviewImageId] = useState<string | undefined>(
    undefined
  );
  const [bmCategory, setBmCategory] = useState<string>('favorites');
  const [alsoAddToDesktop, setAlsoAddToDesktop] = useState(false);

  const [renamingGroupState, setRenamingGroupState] = useState<{
    groupId: string;
    title: string;
  } | null>(null);

  const [hasFaviconPerm, setHasFaviconPerm] = useState(false);
  const [selectedMap, setSelectedMap] = useState<
    Record<string, SelectableBookmarkItem>
  >({});

  const [tabScope, setTabScope] = useState<'current' | 'all'>('all');
  const [tabsList, setTabsList] = useState<BrowserTabEntry[]>([]);
  const [tabsLoading, setTabsLoading] = useState(false);

  const [historyPerm, setHistoryPerm] = useState<boolean | null>(null);
  const [historyRange, setHistoryRange] = useState<HistoryTimeRange>('week');
  const [historySort, setHistorySort] = useState<HistorySortBy>('recent');
  const [historyList, setHistoryList] = useState<BrowserHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const historyDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const historySeqRef = useRef(0);

  const [bookmarksPerm, setBookmarksPerm] = useState<boolean | null>(null);
  const [bookmarkTree, setBookmarkTree] = useState<BookmarkTreeNode[]>([]);
  const [bookmarkPath, setBookmarkPath] = useState<BookmarkTreeNode[]>([]);
  const [bookmarksLoading, setBookmarksLoading] = useState(false);
  const [bookmarksHtmlError, setBookmarksHtmlError] = useState('');
  const htmlFileInputRef = useRef<HTMLInputElement | null>(null);

  const backdropBlurRef = useRef<HTMLDivElement | null>(null);
  const stageContentRef = useRef<HTMLDivElement | null>(null);
  const overlaySpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const overlayModeRef = useRef<'enter' | 'exit'>('enter');
  const overlayRafRef = useRef<number | null>(null);
  const overlayLastTimeRef = useRef(0);
  const overlayOriginOffsetRef = useRef<{ dx: number; dy: number }>({
    dx: 0,
    dy: 42,
  });
  const podStaggerElementsRef = useRef<(HTMLDivElement | null)[]>([]);
  const podStaggerByIdRef = useRef<Record<string, HTMLDivElement | null>>({});
  const [isOverlayClosing, setIsOverlayClosing] = useState(false);
  const isOverlayClosingRef = useRef(false);

  const onCloseRef = useRef(onClose);
  const onExitStartRef = useRef(onExitStart);
  onCloseRef.current = onClose;
  onExitStartRef.current = onExitStart;

  const podElementsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const categoryOriginRef = useRef<OriginRect | null>(null);
  const categoryBaseRectRef = useRef<OriginRect | null>(null);
  const categoryPanelRef = useRef<HTMLDivElement | null>(null);
  const categoryGlassShellRef = useRef<HTMLDivElement | null>(null);
  const categoryClipRef = useRef<HTMLDivElement | null>(null);
  const categoryContentRef = useRef<HTMLDivElement | null>(null);
  const categoryMiniPreviewRef = useRef<HTMLDivElement | null>(null);
  const categoryBackdropRef = useRef<HTMLDivElement | null>(null);
  const categoryBackdropBlurRef = useRef<HTMLDivElement | null>(null);
  const categoryHeaderRef = useRef<HTMLElement | null>(null);
  const categorySpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const categoryModeRef = useRef<'enter' | 'exit'>('enter');
  const categoryIsClosingRef = useRef(false);
  const categoryIsSettledRef = useRef(false);
  const prevActiveCategoryIdRef = useRef<string | null>(null);
  const categoryRafRef = useRef<number | null>(null);
  const categoryLastTimeRef = useRef(0);
  const categoryGeomRef = useRef<CategoryMorphGeometry | null>(null);
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;

  const newCardRef = useRef<HTMLDivElement | null>(null);
  const browserCardRef = useRef<HTMLDivElement | null>(null);

  const registerPodEl = useCallback(
    (catId: string, el: HTMLDivElement | null) => {
      podElementsRef.current[catId] = el;
    },
    []
  );

  const applyCategoryBackdropBlur = useCallback((cp: number) => {
    const el = categoryBackdropBlurRef.current;
    if (!el) return;
    const blurP = smoothstep(0, 0.85, Math.max(0, Math.min(1, cp)));
    const blurPx = 14 * blurP;
    const filter = blurPx < 0.2 ? 'none' : `blur(${blurPx.toFixed(1)}px)`;
    el.style.backdropFilter = filter;
    (
      el.style as CSSStyleDeclaration & { WebkitBackdropFilter?: string }
    ).WebkitBackdropFilter = filter;
    el.style.backgroundColor = isDarkRef.current
      ? `rgba(0, 0, 0, ${(0.28 * blurP).toFixed(3)})`
      : `rgba(255, 255, 255, ${(0.16 * blurP).toFixed(3)})`;
  }, []);

  const syncSiblingPodsDim = useCallback((cp: number, activeId: string | null) => {
    const wraps = podStaggerByIdRef.current;
    const dimOpacity = 1 - 0.55 * cp;
    const dimScale = 1 - 0.04 * cp;
    Object.keys(wraps).forEach((id) => {
      const el = wraps[id];
      if (!el) return;
      if (!activeId || id === activeId || cp <= 0.001) {
        el.style.opacity = '';
        el.style.transform = '';
      } else {
        el.style.opacity = dimOpacity.toFixed(4);
        el.style.transform = `scale(${dimScale.toFixed(4)})`;
      }
    });
  }, []);

  const clearOverlayStaggerStyles = useCallback(() => {
    if (categoryHeaderRef.current) {
      categoryHeaderRef.current.style.transform = '';
      categoryHeaderRef.current.style.opacity = '';
    }
    podStaggerElementsRef.current.forEach((el) => {
      if (!el) return;
      el.style.transform = '';
      el.style.opacity = '';
    });
  }, []);

  const applyOverlayFrame = useCallback((rawP: number) => {
    const p = Math.max(0, Math.min(1.08, rawP));
    const clampedOpacity = Math.max(0, Math.min(1, p));
    const isExit = overlayModeRef.current === 'exit';
    const { dx, dy } = overlayOriginOffsetRef.current;

    if (backdropBlurRef.current) {
      // 打开阶段保持毛玻璃底板首帧不透明就绪，避免前段透明延迟；退场阶段跟随平滑淡出
      backdropBlurRef.current.style.opacity = isExit
        ? `${clampedOpacity.toFixed(4)}`
        : '1';
    }
    if (stageContentRef.current) {
      const scale = 0.91 + 0.09 * p;
      const tx = dx * (1 - p);
      const ty = dy * (1 - p);
      stageContentRef.current.style.opacity = `${smoothstep(
        0,
        0.58,
        clampedOpacity
      ).toFixed(4)}`;
      stageContentRef.current.style.transform = `translate3d(${tx.toFixed(
        2
      )}px, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    }

    // 顶栏轻盈先入场落位
    if (categoryHeaderRef.current && !prevActiveCategoryIdRef.current) {
      const headerP = isExit ? clampedOpacity : smoothstep(0.0, 0.56, clampedOpacity);
      const headerY = (isExit ? -8 : -14) * (1 - headerP);
      categoryHeaderRef.current.style.opacity = headerP.toFixed(4);
      categoryHeaderRef.current.style.transform = `translate3d(0, ${headerY.toFixed(
        2
      )}px, 0)`;
    }

    // 分类卡片波浪式错峰上浮 + 轻微放大淡入
    const staggerEls = podStaggerElementsRef.current;
    for (let i = 0; i < staggerEls.length; i++) {
      const el = staggerEls[i];
      if (!el) continue;
      if (isExit) {
        const localScale = 0.93 + 0.07 * clampedOpacity;
        el.style.opacity = clampedOpacity.toFixed(4);
        el.style.transform = `translate3d(0, ${(14 * (1 - clampedOpacity)).toFixed(
          2
        )}px, 0) scale(${localScale.toFixed(4)})`;
      } else {
        const delay = Math.min(0.32, i * 0.026);
        const span = 0.62;
        const linear = Math.max(0, Math.min(1, (rawP - delay) / span));
        const eased = smoothstep(0, 1, linear);
        const overshoot = rawP > delay ? Math.max(0, rawP - 1) * 0.6 : 0;
        const y = 24 * (1 - eased) - overshoot * 8;
        const s = 0.88 + 0.12 * eased + overshoot * 0.02;
        el.style.opacity = smoothstep(0, 0.68, linear).toFixed(4);
        el.style.transform = `translate3d(0, ${y.toFixed(
          2
        )}px, 0) scale(${s.toFixed(4)})`;
      }
    }
  }, []);

  const stopOverlayRaf = useCallback(() => {
    if (overlayRafRef.current !== null) {
      cancelAnimationFrame(overlayRafRef.current);
      overlayRafRef.current = null;
    }
  }, []);

  const runOverlayLoop = useCallback(() => {
    stopOverlayRaf();
    overlayLastTimeRef.current = performance.now();

    const tick = (now: number) => {
      const dtTotal = Math.min(
        0.064,
        Math.max(0.001, (now - overlayLastTimeRef.current) / 1000)
      );
      overlayLastTimeRef.current = now;
      const isEnter = overlayModeRef.current === 'enter';
      const target = isEnter ? 1 : 0;
      const response = isEnter ? OVERLAY_ENTER_RESPONSE : OVERLAY_EXIT_RESPONSE;
      const damping = isEnter ? OVERLAY_ENTER_DAMPING : OVERLAY_EXIT_DAMPING;

      let rem = dtTotal;
      let state = overlaySpringRef.current;
      while (rem > 1e-5) {
        const step = Math.min(SPRING_DT, rem);
        state = stepSpring(state, target, step, response, damping);
        rem -= step;
      }
      overlaySpringRef.current = state;
      applyOverlayFrame(state.value);

      const done =
        Math.abs(state.value - target) < (isEnter ? 0.002 : 0.008) &&
        Math.abs(state.velocity) < 0.03;

      if (done) {
        overlaySpringRef.current = { value: target, velocity: 0 };
        applyOverlayFrame(target);
        overlayRafRef.current = null;
        if (isEnter) {
          if (stageContentRef.current) {
            stageContentRef.current.style.transform = '';
            stageContentRef.current.style.opacity = '1';
          }
          clearOverlayStaggerStyles();
        } else {
          onCloseRef.current();
        }
        return;
      }

      overlayRafRef.current = requestAnimationFrame(tick);
    };

    overlayRafRef.current = requestAnimationFrame(tick);
  }, [applyOverlayFrame, clearOverlayStaggerStyles, stopOverlayRaf]);

  const requestClose = useCallback(() => {
    if (isOverlayClosingRef.current) return;
    isOverlayClosingRef.current = true;
    setIsOverlayClosing(true);
    setContextMenuState(null);
    onExitStartRef.current?.();

    if (prefersReducedMotion()) {
      stopOverlayRaf();
      onCloseRef.current();
      return;
    }

    overlayModeRef.current = 'exit';
    runOverlayLoop();
  }, [runOverlayLoop, stopOverlayRaf]);

  const stopCategoryRaf = useCallback(() => {
    if (categoryRafRef.current !== null) {
      cancelAnimationFrame(categoryRafRef.current);
      categoryRafRef.current = null;
    }
  }, []);

  const syncCategoryGlassShellToRect = useCallback(
    (
      left: number,
      top: number,
      width: number,
      height: number,
      radius: number,
      cp: number
    ) => {
      const shellEl = categoryGlassShellRef.current;
      if (!shellEl) return;
      const dark = isDarkRef.current;
      shellEl.style.transform = `translate3d(${left.toFixed(2)}px, ${top.toFixed(2)}px, 0)`;
      shellEl.style.width = `${Math.max(1, width).toFixed(2)}px`;
      shellEl.style.height = `${Math.max(1, height).toFixed(2)}px`;
      shellEl.style.borderRadius = `${Math.max(0, radius).toFixed(2)}px`;

      const blurProgress = smoothstep(0.06, 0.72, cp);
      const blurPx = 24 * blurProgress;
      const saturatePct = 100 + 80 * blurProgress;
      const blurFilter =
        blurPx < 0.2
          ? 'none'
          : `blur(${blurPx.toFixed(1)}px) saturate(${saturatePct.toFixed(0)}%)`;
      shellEl.style.backdropFilter = blurFilter;
      (
        shellEl.style as CSSStyleDeclaration & { WebkitBackdropFilter?: string }
      ).WebkitBackdropFilter = blurFilter;

      const shadowY = (dark ? 14 : 12) + (dark ? 14 : 12) * cp;
      const shadowBlur = (dark ? 32 : 28) + 40 * cp;
      const shadowAlpha = (dark ? 0.24 : 0.1) + (dark ? 0.32 : 0.12) * cp;
      const borderAlpha = dark ? 0.16 : 0.85;
      shellEl.style.boxShadow = `0 ${shadowY.toFixed(1)}px ${shadowBlur.toFixed(1)}px rgba(${
        dark ? '0, 0, 0' : '15, 23, 42'
      }, ${shadowAlpha.toFixed(3)}), inset 0 0 0 1px rgba(255, 255, 255, ${borderAlpha.toFixed(
        3
      )})`;
    },
    []
  );

  const prepareCategoryMiniPreview = useCallback(
    (geom: CategoryMorphGeometry) => {
      const miniEl = categoryMiniPreviewRef.current;
      if (!miniEl) return;
      if (!geom.hasOrigin) {
        miniEl.style.opacity = '0';
        miniEl.style.visibility = 'hidden';
        return;
      }
      // 固定为原卡片 1:1 屏幕像素尺寸，内层 p-[13.5%] 与原卡片双层结构严格对齐
      const screenOriginW = geom.localW0 * geom.s0;
      const screenOriginH = geom.localH0 * geom.s0;
      miniEl.style.width = `${screenOriginW.toFixed(2)}px`;
      miniEl.style.height = `${screenOriginH.toFixed(2)}px`;
    },
    []
  );

  const applyCategoryFrame = useCallback(
    (rawP: number, mode: 'enter' | 'exit') => {
      const geom = categoryGeomRef.current;
      const anchorEl = categoryPanelRef.current;
      const shellEl = categoryGlassShellRef.current;
      const clipEl = categoryClipRef.current;
      const contentEl = categoryContentRef.current;
      const miniEl = categoryMiniPreviewRef.current;
      if (!geom || !anchorEl || !clipEl) return;

      const cp = Math.max(0, Math.min(1, rawP));
      const tx = geom.dx * (1 - rawP);
      const ty = geom.dy * (1 - rawP);

      // 外层不再做剧烈 scale，仅平移；形状变化由 1:1 屏幕像素的底壳与 clip-path 完成，避免内部图标被压小突变
      anchorEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(
        2
      )}px, 0)`;

      const screenOriginW = geom.localW0 * geom.s0;
      const screenOriginH = geom.localH0 * geom.s0;
      const screenW = Math.max(1, screenOriginW + (geom.tw - screenOriginW) * rawP);
      const screenH = Math.max(1, screenOriginH + (geom.th - screenOriginH) * rawP);
      const screenLeft = geom.targetCenterX + tx - screenW / 2;
      const screenTop = geom.targetCenterY + ty - screenH / 2;
      const originRadiusPx = Math.min(screenOriginW, screenOriginH) * POD_RADIUS_RATIO;
      const screenRadius = Math.max(
        0,
        originRadiusPx + (geom.targetRadius - originRadiusPx) * cp
      );

      const ix = Math.max(0, (geom.tw - screenW) / 2);
      const iy = Math.max(0, (geom.th - screenH) / 2);
      clipEl.style.clipPath = `inset(${iy.toFixed(2)}px ${ix.toFixed(
        2
      )}px round ${screenRadius.toFixed(2)}px)`;

      syncCategoryGlassShellToRect(
        screenLeft,
        screenTop,
        screenW,
        screenH,
        screenRadius,
        cp
      );

      if (!geom.hasOrigin) {
        const fade = smoothstep(0, 0.9, cp);
        if (shellEl) shellEl.style.opacity = fade.toFixed(4);
        clipEl.style.opacity = fade.toFixed(4);
        if (contentEl) {
          contentEl.style.opacity = '1';
          contentEl.style.transform = '';
        }
        if (miniEl) {
          miniEl.style.opacity = '0';
          miniEl.style.visibility = 'hidden';
        }
      } else {
        if (shellEl) shellEl.style.opacity = '';
        clipEl.style.opacity = '';
        if (contentEl) {
          const contentOpacity =
            mode === 'enter'
              ? smoothstep(0.18, 0.78, cp)
              : smoothstep(0.42, 0.94, cp);
          const contentScale = 0.94 + 0.06 * cp;
          contentEl.style.opacity = contentOpacity.toFixed(4);
          contentEl.style.transform = `scale(${contentScale.toFixed(4)})`;
        }
        if (miniEl) {
          const miniOpacity =
            mode === 'enter'
              ? 1 - smoothstep(0.02, 0.36, cp)
              : 1 - smoothstep(0.02, 0.56, cp);
          if (miniOpacity <= 0.002) {
            miniEl.style.opacity = '0';
            miniEl.style.visibility = 'hidden';
          } else {
            const miniLeft = geom.targetCenterX + tx - screenOriginW / 2;
            const miniTop = geom.targetCenterY + ty - screenOriginH / 2;
            miniEl.style.visibility = 'visible';
            miniEl.style.opacity = miniOpacity.toFixed(4);
            miniEl.style.transform = `translate3d(${miniLeft.toFixed(
              2
            )}px, ${miniTop.toFixed(2)}px, 0)`;
          }
        }
      }

      if (categoryHeaderRef.current) {
        categoryHeaderRef.current.style.opacity = (1 - 0.65 * cp).toFixed(4);
      }
      applyCategoryBackdropBlur(cp);
      syncSiblingPodsDim(cp, prevActiveCategoryIdRef.current);
    },
    [applyCategoryBackdropBlur, syncCategoryGlassShellToRect, syncSiblingPodsDim]
  );

  const syncSettledCategoryGlass = useCallback(() => {
    const anchorEl = categoryPanelRef.current;
    if (!anchorEl) return;
    const rect = getElementOriginRect(anchorEl);
    if (!rect) return;
    categoryBaseRectRef.current = rect;
    syncCategoryGlassShellToRect(
      rect.left,
      rect.top,
      rect.width,
      rect.height,
      CATEGORY_PANEL_RADIUS_PX,
      1
    );
    if (categoryClipRef.current) {
      categoryClipRef.current.style.clipPath = `inset(0px 0px round ${CATEGORY_PANEL_RADIUS_PX}px)`;
    }
  }, [syncCategoryGlassShellToRect]);

  const applySettledCategoryStyles = useCallback(() => {
    if (categoryPanelRef.current) {
      categoryPanelRef.current.style.transform = '';
    }
    if (categoryGlassShellRef.current) {
      categoryGlassShellRef.current.style.opacity = '';
    }
    if (categoryClipRef.current) {
      categoryClipRef.current.style.opacity = '';
    }
    syncSettledCategoryGlass();
    if (categoryContentRef.current) {
      categoryContentRef.current.style.opacity = '';
      categoryContentRef.current.style.transform = '';
    }
    if (categoryMiniPreviewRef.current) {
      categoryMiniPreviewRef.current.style.opacity = '0';
      categoryMiniPreviewRef.current.style.visibility = 'hidden';
    }
    if (categoryHeaderRef.current) {
      categoryHeaderRef.current.style.opacity = '0.35';
    }
    applyCategoryBackdropBlur(1);
    syncSiblingPodsDim(1, prevActiveCategoryIdRef.current);
  }, [applyCategoryBackdropBlur, syncSettledCategoryGlass, syncSiblingPodsDim]);

  const syncCategoryGeometry = useCallback(
    (catId: string, fallbackOrigin?: OriginRect | null) => {
      const panelEl = categoryPanelRef.current;
      if (!panelEl) return;
      const savedTransform = panelEl.style.transform;
      panelEl.style.transform = '';
      const targetRect = getElementOriginRect(panelEl);
      panelEl.style.transform = savedTransform;
      if (targetRect) {
        categoryBaseRectRef.current = targetRect;
      }

      const livePodEl = podElementsRef.current[catId] ?? null;
      const origin =
        getElementOriginRect(livePodEl) ??
        fallbackOrigin ??
        categoryOriginRef.current;

      const geom = computeCategoryMorphGeometry(
        origin,
        categoryBaseRectRef.current,
        CATEGORY_PANEL_RADIUS_PX
      );
      categoryGeomRef.current = geom;
      prepareCategoryMiniPreview(geom);
    },
    [prepareCategoryMiniPreview]
  );

  const runCategoryLoop = useCallback(() => {
    stopCategoryRaf();
    categoryLastTimeRef.current = performance.now();

    const tick = (now: number) => {
      const dtTotal = Math.min(
        0.05,
        Math.max(0.001, (now - categoryLastTimeRef.current) / 1000)
      );
      categoryLastTimeRef.current = now;
      const mode = categoryModeRef.current;
      const isEnter = mode === 'enter';
      const target = isEnter ? 1 : 0;
      const response = isEnter ? POD_EXPAND_RESPONSE : POD_COLLAPSE_RESPONSE;
      const damping = isEnter ? POD_EXPAND_DAMPING : POD_COLLAPSE_DAMPING;

      const subSteps = Math.max(1, Math.ceil(dtTotal / (1 / 120)));
      const subDt = dtTotal / subSteps;
      let state = categorySpringRef.current;
      for (let i = 0; i < subSteps; i++) {
        state = stepSpring(state, target, subDt, response, damping);
      }
      categorySpringRef.current = state;

      const done = isEnter
        ? Math.abs(1 - state.value) < 0.0015 && Math.abs(state.velocity) < 0.016
        : state.value <= 0.0028 && state.velocity <= 0.04;

      if (done) {
        categorySpringRef.current = { value: target, velocity: 0 };
        categoryRafRef.current = null;
        if (isEnter) {
          categoryIsSettledRef.current = true;
          applySettledCategoryStyles();
        } else {
          applyCategoryFrame(0, 'exit');
          if (categoryHeaderRef.current) {
            categoryHeaderRef.current.style.opacity = '';
          }
          applyCategoryBackdropBlur(0);
          syncSiblingPodsDim(0, null);
          categoryIsClosingRef.current = false;
          categoryIsSettledRef.current = false;
          prevActiveCategoryIdRef.current = null;
          categoryGeomRef.current = null;
          categoryBaseRectRef.current = null;
          setActiveCategoryId(null);
          setIsCategoryClosing(false);
        }
        return;
      }

      applyCategoryFrame(state.value, mode);
      categoryRafRef.current = requestAnimationFrame(tick);
    };

    categoryRafRef.current = requestAnimationFrame(tick);
  }, [
    applyCategoryBackdropBlur,
    applyCategoryFrame,
    applySettledCategoryStyles,
    stopCategoryRaf,
    syncSiblingPodsDim,
  ]);

  const handleExpandCategory = useCallback(
    (categoryId: string, originRect: OriginRect | null) => {
      setContextMenuState(null);
      const nextOrigin =
        originRect ??
        getElementOriginRect(podElementsRef.current[categoryId] ?? null);
      categoryOriginRef.current = nextOrigin;

      // 关闭途中再次点击同一分类时，直接从当前弹簧进度无缝反转回展开
      if (
        prevActiveCategoryIdRef.current === categoryId &&
        categoryIsClosingRef.current
      ) {
        categoryIsClosingRef.current = false;
        categoryIsSettledRef.current = false;
        categoryModeRef.current = 'enter';
        setIsCategoryClosing(false);
        syncCategoryGeometry(categoryId, nextOrigin);
        runCategoryLoop();
        return;
      }

      categoryIsClosingRef.current = false;
      categoryIsSettledRef.current = false;
      setIsCategoryClosing(false);
      setActiveCategoryId(categoryId);
    },
    [runCategoryLoop, syncCategoryGeometry]
  );

  const closeExpandedCategory = useCallback(() => {
    if (!activeCategoryId || categoryIsClosingRef.current) return;
    setContextMenuState(null);
    if (prefersReducedMotion()) {
      stopCategoryRaf();
      if (categoryHeaderRef.current) {
        categoryHeaderRef.current.style.opacity = '';
      }
      syncSiblingPodsDim(0, null);
      categoryIsClosingRef.current = false;
      categoryIsSettledRef.current = false;
      prevActiveCategoryIdRef.current = null;
      categoryGeomRef.current = null;
      categoryBaseRectRef.current = null;
      setActiveCategoryId(null);
      setIsCategoryClosing(false);
      return;
    }
    const wasSettled = categoryIsSettledRef.current;
    if (wasSettled) {
      categorySpringRef.current = { value: 1, velocity: 0 };
    }
    syncCategoryGeometry(activeCategoryId, categoryOriginRef.current);
    categoryIsClosingRef.current = true;
    categoryIsSettledRef.current = false;
    categoryModeRef.current = 'exit';
    setIsCategoryClosing(true);
    applyCategoryFrame(categorySpringRef.current.value, 'exit');
    runCategoryLoop();
  }, [
    activeCategoryId,
    applyCategoryFrame,
    runCategoryLoop,
    stopCategoryRaf,
    syncCategoryGeometry,
    syncSiblingPodsDim,
  ]);

  useLayoutEffect(() => {
    if (!activeCategoryId) {
      prevActiveCategoryIdRef.current = null;
      categoryIsClosingRef.current = false;
      categoryIsSettledRef.current = false;
      if (categoryHeaderRef.current) {
        categoryHeaderRef.current.style.opacity = '';
      }
      syncSiblingPodsDim(0, null);
      return;
    }
    if (prevActiveCategoryIdRef.current === activeCategoryId) return;
    prevActiveCategoryIdRef.current = activeCategoryId;
    categoryIsClosingRef.current = false;
    categoryIsSettledRef.current = false;

    syncCategoryGeometry(activeCategoryId, categoryOriginRef.current);
    if (prefersReducedMotion()) {
      categorySpringRef.current = { value: 1, velocity: 0 };
      categoryIsSettledRef.current = true;
      applySettledCategoryStyles();
      return;
    }
    categoryModeRef.current = 'enter';
    categorySpringRef.current = { value: 0, velocity: 1.45 };
    applyCategoryFrame(0, 'enter');
    runCategoryLoop();
  }, [
    activeCategoryId,
    applyCategoryFrame,
    applySettledCategoryStyles,
    runCategoryLoop,
    syncCategoryGeometry,
    syncSiblingPodsDim,
  ]);

  useEffect(() => {
    if (!open || !activeCategoryId) return;
    const handleResize = () => {
      if (categoryIsSettledRef.current && !categoryIsClosingRef.current) {
        syncSettledCategoryGlass();
      }
    };
    let ro: ResizeObserver | null = null;
    const anchorEl = categoryPanelRef.current;
    if (anchorEl && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(handleResize);
      ro.observe(anchorEl);
    }
    window.addEventListener('resize', handleResize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', handleResize);
    };
  }, [open, activeCategoryId, syncSettledCategoryGlass]);

  useLayoutEffect(() => {
    if (!open) return;
    isOverlayClosingRef.current = false;
    setIsOverlayClosing(false);

    // 捕获触发资源库的按钮方位（如 Dock 按钮），计算克制的空间轻滑偏移；无源时默认从底部轻推上浮
    const recentOrigin = consumeRecentOriginRect(800);
    if (recentOrigin && typeof window !== 'undefined') {
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      const ox = recentOrigin.left + recentOrigin.width / 2 - vw / 2;
      const oy = recentOrigin.top + recentOrigin.height / 2 - vh / 2;
      overlayOriginOffsetRef.current = {
        dx: Math.max(-96, Math.min(96, ox * 0.22)),
        dy: Math.max(-64, Math.min(72, oy * 0.22)),
      };
    } else {
      overlayOriginOffsetRef.current = { dx: 0, dy: 42 };
    }

    if (prefersReducedMotion()) {
      overlaySpringRef.current = { value: 1, velocity: 0 };
      if (stageContentRef.current) {
        stageContentRef.current.style.transform = '';
        stageContentRef.current.style.opacity = '1';
      }
      if (backdropBlurRef.current) {
        backdropBlurRef.current.style.opacity = '1';
      }
      clearOverlayStaggerStyles();
      return;
    }

    overlayModeRef.current = 'enter';
    overlaySpringRef.current = { value: 0, velocity: 0.9 };
    applyOverlayFrame(0);
    runOverlayLoop();

    return () => {
      stopOverlayRaf();
      stopCategoryRaf();
    };
  }, [
    open,
    applyOverlayFrame,
    clearOverlayStaggerStyles,
    runOverlayLoop,
    stopOverlayRaf,
    stopCategoryRaf,
  ]);

  useEffect(() => {
    if (!open) return;
    setLibrarySearch('');
    setSubModal(null);
    setContextMenuState(null);
    setEditingCustomId(null);
    setRenamingGroupState(null);
    setBrowserTab(isExt ? 'tabs' : 'bookmarks');
    setBrowserSearch('');
    setActiveCategoryId(null);
    setIsCategoryClosing(false);
    setBmTitle('');
    setBmUrl('');
    setBmUrlError('');
    setBmBg(getRandomBookmarkColor());
    setBmIcon(undefined);
    setBmIconBg(undefined);
    setBmPreviewType('icon');
    setBmPreviewImageId(undefined);
    setBmCategory('favorites');
    setAlsoAddToDesktop(false);
    setSelectedMap({});
    setHasFaviconPerm(false);
    setTabsList([]);
    setHistoryPerm(null);
    setHistoryList([]);
    setBookmarksPerm(null);
    if (isExt) {
      setBookmarkTree([]);
    }
    setBookmarkPath([]);
    setBookmarksHtmlError('');
    registerModal();

    return () => {
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
      if (historyDebounceRef.current) clearTimeout(historyDebounceRef.current);
      unregisterModal();
    };
  }, [open, isExt, registerModal, unregisterModal]);

  useEffect(() => {
    if (!open || !isExt) return;
    let cancelled = false;
    (async () => {
      const [tabs, canFav, canBm] = await Promise.all([
        queryBrowserTabs('all'),
        hasOptionalPermissions(['favicon']),
        hasOptionalPermissions(['bookmarks']),
      ]);
      if (cancelled) return;
      setTabsList(tabs);
      setHasFaviconPerm(canFav);
      setBookmarksPerm(canBm);
      if (canBm) {
        const tree = await getBrowserBookmarkTree();
        if (!cancelled) {
          setBookmarkTree(tree);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, isExt]);

  useEffect(() => {
    if (!open || subModal !== 'browser' || browserTab !== 'tabs' || !isExt)
      return;
    let cancelled = false;
    setTabsLoading(true);
    Promise.all([
      queryBrowserTabs(tabScope),
      hasOptionalPermissions(['favicon']),
    ]).then(([tabs, canFavicon]) => {
      if (cancelled) return;
      setTabsList(tabs);
      setHasFaviconPerm(canFavicon);
      setTabsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [open, subModal, browserTab, tabScope, isExt]);

  useEffect(() => {
    if (!open || subModal !== 'browser' || browserTab !== 'history' || !isExt)
      return;
    let cancelled = false;
    (async () => {
      const [canHist, canFav] = await Promise.all([
        hasOptionalPermissions(['history']),
        hasOptionalPermissions(['favicon']),
      ]);
      if (cancelled) return;
      setHistoryPerm(canHist);
      setHasFaviconPerm(canFav);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, subModal, browserTab, isExt]);

  useEffect(() => {
    if (
      !open ||
      subModal !== 'browser' ||
      browserTab !== 'history' ||
      !isExt ||
      historyPerm !== true
    ) {
      return;
    }
    let cancelled = false;
    if (historyDebounceRef.current) clearTimeout(historyDebounceRef.current);
    const seq = ++historySeqRef.current;
    setHistoryLoading(true);
    historyDebounceRef.current = setTimeout(async () => {
      const rows = await queryBrowserHistory({
        query: browserSearch,
        range: historyRange,
        sortBy: historySort,
        maxResults: 150,
      });
      if (cancelled || seq !== historySeqRef.current) return;
      setHistoryList(rows);
      setHistoryLoading(false);
    }, 150);
    return () => {
      cancelled = true;
      historySeqRef.current += 1;
      if (historyDebounceRef.current) clearTimeout(historyDebounceRef.current);
    };
  }, [
    open,
    subModal,
    browserTab,
    isExt,
    historyPerm,
    browserSearch,
    historyRange,
    historySort,
  ]);

  useEffect(() => {
    if (
      !open ||
      subModal !== 'browser' ||
      browserTab !== 'bookmarks' ||
      !isExt
    ) {
      return;
    }
    let cancelled = false;
    (async () => {
      const [canBm, canFav] = await Promise.all([
        hasOptionalPermissions(['bookmarks']),
        hasOptionalPermissions(['favicon']),
      ]);
      if (cancelled) return;
      setBookmarksPerm(canBm);
      setHasFaviconPerm(canFav);
      if (canBm && bookmarkTree.length === 0) {
        setBookmarksLoading(true);
        const tree = await getBrowserBookmarkTree();
        if (!cancelled) {
          setBookmarkTree(tree);
          setBookmarksLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, subModal, browserTab, isExt, bookmarkTree.length]);

  useEffect(() => {
    if (open && subModal === 'new') {
      const id = setTimeout(() => nameInputRef.current?.focus(), 60);
      return () => clearTimeout(id);
    }
    if (open && subModal === 'rename-group') {
      const id = setTimeout(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      }, 60);
      return () => clearTimeout(id);
    }
  }, [open, subModal]);

  const selectedItems = useMemo(
    () => Object.values(selectedMap),
    [selectedMap]
  );

  // 已导入到自定义资源库池的网址集合（仅供浏览器导入列表显示是否已收录，不影响往桌面自由多开）
  const customLibraryUrlSet = useMemo(() => {
    const set = new Set<string>();
    for (const item of libraryItems) {
      const norm = normalizeUrlForCompare(item.data.url);
      if (norm) set.add(norm);
    }
    return set;
  }, [libraryItems]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (contextMenuState) return;

      if (
        (e.key === '/' ||
          ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f')) &&
        !subModal
      ) {
        const activeTag = (document.activeElement as HTMLElement | null)
          ?.tagName;
        if (activeTag !== 'INPUT' && activeTag !== 'TEXTAREA') {
          e.preventDefault();
          searchInputRef.current?.focus();
          return;
        }
      }

      if (e.key !== 'Escape') return;

      if (subModal === 'browser') {
        if (selectedItems.length > 0) {
          e.preventDefault();
          setSelectedMap({});
          return;
        }
        if (browserSearch.trim()) {
          e.preventDefault();
          setBrowserSearch('');
          return;
        }
        if (browserTab === 'bookmarks' && bookmarkPath.length > 0) {
          e.preventDefault();
          setBookmarkPath((prev) => prev.slice(0, -1));
          return;
        }
        e.preventDefault();
        setSubModal(null);
        return;
      }

      if (subModal === 'new' || subModal === 'rename-group') {
        e.preventDefault();
        setSubModal(null);
        setEditingCustomId(null);
        setRenamingGroupState(null);
        return;
      }

      if (activeCategoryId && !isCategoryClosing) {
        e.preventDefault();
        closeExpandedCategory();
        return;
      }

      if (librarySearch.trim()) {
        e.preventDefault();
        setLibrarySearch('');
        return;
      }

      e.preventDefault();
      requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    open,
    contextMenuState,
    subModal,
    selectedItems.length,
    browserSearch,
    browserTab,
    bookmarkPath.length,
    activeCategoryId,
    isCategoryClosing,
    librarySearch,
    closeExpandedCategory,
    requestClose,
  ]);

  // 构建所有分类选项（「我的收藏」+ 自定义分组 + 11 个预设分类）
  const categoryOptions = useMemo<LibraryCategoryOption[]>(() => {
    const opts: LibraryCategoryOption[] = [
      { id: 'favorites', label: t.appLibraryFavoritesCategory },
    ];
    for (const grp of libraryGroups) {
      opts.push({ id: grp.id, label: grp.title });
    }
    for (const cat of PRESET_SITE_CATEGORIES) {
      opts.push({
        id: cat.id,
        label: lang === 'zh-CN' ? cat.labelZh : cat.labelEn,
      });
    }
    return opts;
  }, [libraryGroups, lang, t.appLibraryFavoritesCategory]);

  // 组装首屏所有可展示的 2×2 分类方块列表（置顶「我的收藏」与自定义分组，后接 11 个预设分类）
  const allLibraryPods = useMemo(() => {
    const customByCat = new Map<string, LibraryDisplayEntry[]>();
    for (const item of libraryItems) {
      const list = customByCat.get(item.category) ?? [];
      list.push({
        entryId: `custom-${item.id}`,
        source: 'custom',
        customId: item.id,
        category: item.category,
        data: item.data,
      });
      customByCat.set(item.category, list);
    }

    const pods: Array<{
      id: string;
      title: string;
      isCustomGroup: boolean;
      entries: LibraryDisplayEntry[];
    }> = [];

    const favEntries = customByCat.get('favorites') ?? [];
    if (favEntries.length > 0) {
      pods.push({
        id: 'favorites',
        title: t.appLibraryFavoritesCategory,
        isCustomGroup: false,
        entries: favEntries,
      });
    }

    for (const grp of libraryGroups) {
      const grpEntries = customByCat.get(grp.id) ?? [];
      if (grpEntries.length > 0) {
        pods.push({
          id: grp.id,
          title: grp.title,
          isCustomGroup: true,
          entries: grpEntries,
        });
      }
    }

    for (const cat of PRESET_SITE_CATEGORIES) {
      const customInPreset = customByCat.get(cat.id) ?? [];
      const presetEntries: LibraryDisplayEntry[] = PRESET_SITES.filter(
        (s) => s.category === cat.id
      ).map((site) => ({
        entryId: `preset-${cat.id}-${site.url}`,
        source: 'preset',
        category: cat.id,
        data: {
          type: 'bookmark',
          title: site.title,
          url: site.url,
          background: site.background,
          iconBg: site.iconBg || '#ffffff',
          icon: site.icon,
          previewType: 'icon',
        },
      }));
      pods.push({
        id: cat.id,
        title: lang === 'zh-CN' ? cat.labelZh : cat.labelEn,
        isCustomGroup: false,
        entries: [...customInPreset, ...presetEntries],
      });
    }

    return pods;
  }, [libraryItems, libraryGroups, lang, t.appLibraryFavoritesCategory]);

  // 当正在展开的自定义分类因删除最后一项而变空时，平滑关闭展开面板
  const activePod = useMemo(
    () => allLibraryPods.find((p) => p.id === activeCategoryId) ?? null,
    [allLibraryPods, activeCategoryId]
  );

  useEffect(() => {
    if (activeCategoryId && !activePod) {
      stopCategoryRaf();
      setActiveCategoryId(null);
      setIsCategoryClosing(false);
    }
  }, [activeCategoryId, activePod, stopCategoryRaf]);

  const trimmedLibraryQuery = librarySearch.trim();

  // 全局搜索：优先保留自建/导入项（支持右键删除/编辑），并对跨分类的相同预设网址去重
  const matchedLibraryEntries = useMemo(() => {
    const q = trimmedLibraryQuery.toLowerCase();
    if (!q) return [];
    const out: LibraryDisplayEntry[] = [];
    const seenPresetNorm = new Set<string>();

    for (const pod of allLibraryPods) {
      const podTitleMatch = pod.title.toLowerCase().includes(q);
      for (const entry of pod.entries) {
        const hit =
          podTitleMatch ||
          entry.data.title.toLowerCase().includes(q) ||
          entry.data.url.toLowerCase().includes(q);
        if (!hit) continue;
        if (entry.source === 'custom') {
          out.push(entry);
          const norm = normalizeUrlForCompare(entry.data.url);
          if (norm) seenPresetNorm.add(norm);
        } else {
          const norm =
            normalizeUrlForCompare(entry.data.url) || entry.data.url;
          if (seenPresetNorm.has(norm)) continue;
          seenPresetNorm.add(norm);
          out.push(entry);
        }
      }
    }
    return out;
  }, [trimmedLibraryQuery, allLibraryPods]);

  const matchedBrowserEntries = useMemo(() => {
    const q = trimmedLibraryQuery.toLowerCase();
    if (!q) return [];
    const libraryNorms = new Set(
      matchedLibraryEntries.map((e) => normalizeUrlForCompare(e.data.url))
    );
    const seen = new Set<string>();
    const results: Array<{
      key: string;
      title: string;
      url: string;
      subtitle: string;
      iconSrc?: string;
    }> = [];

    for (const tab of tabsList) {
      if (
        !tab.title.toLowerCase().includes(q) &&
        !tab.url.toLowerCase().includes(q)
      ) {
        continue;
      }
      const norm = normalizeUrlForCompare(tab.url);
      if (!norm || seen.has(norm) || libraryNorms.has(norm)) continue;
      seen.add(norm);
      results.push({
        key: `q-tab-${tab.id ?? norm}`,
        title: tab.title,
        url: tab.url,
        subtitle: `${t.sourceTab} · ${formatDisplayDomain(tab.url)}`,
        iconSrc: tab.favIconUrl,
      });
      if (results.length >= 16) return results;
    }

    if (bookmarkTree.length > 0) {
      const flat = flattenBookmarkTree(bookmarkTree);
      for (const bm of flat) {
        if (
          !bm.title.toLowerCase().includes(q) &&
          !bm.url.toLowerCase().includes(q)
        ) {
          continue;
        }
        const norm = normalizeUrlForCompare(bm.url);
        if (!norm || seen.has(norm) || libraryNorms.has(norm)) continue;
        seen.add(norm);
        const pathLabel = bm.folderPath.join(' / ');
        results.push({
          key: `q-bm-${bm.id}`,
          title: bm.title,
          url: bm.url,
          subtitle: pathLabel
            ? `${t.sourceBookmark} · ${pathLabel}`
            : `${t.sourceBookmark} · ${formatDisplayDomain(bm.url)}`,
        });
        if (results.length >= 20) break;
      }
    }

    return results;
  }, [
    trimmedLibraryQuery,
    matchedLibraryEntries,
    tabsList,
    bookmarkTree,
    t.sourceTab,
    t.sourceBookmark,
  ]);

  const quickUrlCandidate = useMemo(() => {
    if (!trimmedLibraryQuery || /\s/.test(trimmedLibraryQuery)) return null;
    if (
      !trimmedLibraryQuery.includes('.') &&
      !trimmedLibraryQuery.includes('://')
    ) {
      return null;
    }
    if (!isValidUrl(trimmedLibraryQuery)) return null;
    const normalized = normalizeUrl(trimmedLibraryQuery);
    let derivedTitle = trimmedLibraryQuery;
    try {
      derivedTitle = new URL(normalized).hostname.replace(/^www\./, '');
    } catch {
      derivedTitle = trimmedLibraryQuery;
    }
    return {
      url: normalized,
      title: derivedTitle,
    };
  }, [trimmedLibraryQuery]);

  const filteredTabs = useMemo(() => {
    const q = browserSearch.trim().toLowerCase();
    if (!q) return tabsList;
    return tabsList.filter(
      (tab) =>
        tab.title.toLowerCase().includes(q) || tab.url.toLowerCase().includes(q)
    );
  }, [tabsList, browserSearch]);

  const currentBookmarkNodes = useMemo(() => {
    if (bookmarkPath.length === 0) return bookmarkTree;
    return bookmarkPath[bookmarkPath.length - 1].children ?? [];
  }, [bookmarkTree, bookmarkPath]);

  const currentFolderBookmarks = useMemo(
    () =>
      currentBookmarkNodes.filter(
        (node): node is BookmarkTreeNode & { url: string } =>
          typeof node.url === 'string'
      ),
    [currentBookmarkNodes]
  );

  const currentFolderSubfolders = useMemo(
    () => currentBookmarkNodes.filter((node) => Array.isArray(node.children)),
    [currentBookmarkNodes]
  );

  const flattenedBookmarksSearch = useMemo(() => {
    const q = browserSearch.trim().toLowerCase();
    if (!q || browserTab !== 'bookmarks') return [];
    const all = flattenBookmarkTree(bookmarkTree);
    return all.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        item.folderPath.some((segment) => segment.toLowerCase().includes(q))
    );
  }, [browserTab, bookmarkTree, browserSearch]);

  const toggleSelectItem = useCallback((item: SelectableBookmarkItem) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[item.key]) {
        delete next[item.key];
      } else {
        next[item.key] = item;
      }
      return next;
    });
  }, []);

  if (!open) return null;

  const triggerPush = (key: string) => {
    if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    setPushingKey(key);
    pushTimerRef.current = setTimeout(
      () => setPushingKey((k) => (k === key ? null : k)),
      300
    );
  };

  // 左键直接启动网页
  const handleLaunchEntry = (
    entry: LibraryDisplayEntry,
    mode: 'default' | 'newTab' = 'default'
  ) => {
    triggerPush(entry.entryId);
    openLink(entry.data.url, mode === 'newTab' ? 'newTab' : openCase);
  };

  // 右键菜单：自由添加到主屏幕（支持多个桌面图标副本，无限制提示）
  const handleAddEntryToDesktop = (entry: LibraryDisplayEntry) => {
    triggerPush(entry.entryId);
    addItemToActiveScreen({ ...entry.data }, 1, 1);
    showToast({
      message: t.appLibraryAddedToast.replace('{name}', entry.data.title),
      variant: 'success',
    });
  };

  const handlePinEntryToDock = (entry: LibraryDisplayEntry) => {
    const ok = addBookmarkToDock({ ...entry.data });
    if (ok) {
      showToast({
        message: t.appLibraryPinnedToDockToast.replace(
          '{name}',
          entry.data.title
        ),
        variant: 'success',
      });
    } else {
      showToast({
        message: t.appLibraryDockFullToast,
        variant: 'error',
      });
    }
  };

  const buildPodFolderPayload = (
    podId: string
  ): BookmarkData | FolderData | null => {
    const pod = allLibraryPods.find((p) => p.id === podId);
    if (!pod || pod.entries.length === 0) return null;
    if (pod.entries.length === 1) {
      return { ...pod.entries[0].data };
    }
    return {
      type: 'folder',
      title: pod.title,
      items: pod.entries.map((entry, idx) => ({
        id: `pod_${podId}_${Date.now()}_${idx}`,
        data: { ...entry.data },
      })),
    };
  };

  const handleAddPodFolderToDesktop = (podId: string) => {
    const payload = buildPodFolderPayload(podId);
    if (!payload) return;
    triggerPush(`cat-folder-${podId}`);
    addItemToActiveScreen(payload, 1, 1);
    showToast({
      message: t.appLibraryAddedToast.replace('{name}', payload.title),
      variant: 'success',
    });
  };

  const handlePinPodFolderToDock = (podId: string) => {
    const payload = buildPodFolderPayload(podId);
    if (!payload) return;
    const ok = addBookmarkToDock(payload);
    if (ok) {
      showToast({
        message: t.appLibraryPinnedToDockToast.replace('{name}', payload.title),
        variant: 'success',
      });
    } else {
      showToast({
        message: t.appLibraryDockFullToast,
        variant: 'error',
      });
    }
  };

  const handleDeleteCustomEntry = (entry: LibraryDisplayEntry) => {
    if (entry.source !== 'custom' || !entry.customId) return;
    const parentGroup =
      libraryGroups.find((g) => g.id === entry.category) ?? undefined;
    const removed = removeLibraryItem(entry.customId);
    if (!removed) return;
    showToast({
      message: t.appLibraryRemovedToast.replace('{name}', removed.data.title),
      undoLabel: t.undo,
      onUndo: () => {
        restoreLibraryItems([removed], parentGroup);
      },
    });
  };

  const handleDeleteCustomGroup = (groupId: string) => {
    const removed = removeLibraryGroup(groupId);
    if (!removed) return;
    showToast({
      message: t.appLibraryGroupRemovedToast.replace(
        '{name}',
        removed.group.title
      ),
      undoLabel: t.undo,
      onUndo: () => {
        restoreLibraryItems(removed.items, removed.group);
      },
    });
  };

  const openCustomNewModal = (prefill?: {
    title?: string;
    url?: string;
    category?: string;
  }) => {
    setContextMenuState(null);
    setEditingCustomId(null);
    setBmTitle(prefill?.title ?? '');
    setBmUrl(prefill?.url ?? '');
    setBmUrlError('');
    setBmBg(getRandomBookmarkColor());
    setBmIcon(undefined);
    setBmIconBg(undefined);
    setBmPreviewType('icon');
    setBmPreviewImageId(undefined);
    setBmCategory(prefill?.category ?? activeCategoryId ?? 'favorites');
    setAlsoAddToDesktop(false);
    setSubModal('new');
  };

  const openEditCustomEntryModal = (entry: LibraryDisplayEntry) => {
    if (entry.source !== 'custom' || !entry.customId) return;
    setEditingCustomId(entry.customId);
    setBmTitle(entry.data.title);
    setBmUrl(entry.data.url);
    setBmUrlError('');
    setBmBg(entry.data.background || getRandomBookmarkColor());
    setBmIcon(entry.data.icon);
    setBmIconBg(entry.data.iconBg);
    setBmPreviewType(entry.data.previewType || 'icon');
    setBmPreviewImageId(entry.data.previewImageId);
    setBmCategory(entry.category || 'favorites');
    setAlsoAddToDesktop(false);
    setSubModal('new');
  };

  const handleSaveManualBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bmUrl.trim()) {
      setBmUrlError(
        lang === 'zh-CN' ? '* 请填写网址' : '* Please, add the URL'
      );
      return;
    }
    if (!isValidUrl(bmUrl)) {
      setBmUrlError(
        lang === 'zh-CN' ? '* 请输入有效的网址' : '* Enter valid url'
      );
      return;
    }
    const normalized = normalizeUrl(bmUrl);
    let fallbackTitle = bmTitle.trim();
    if (!fallbackTitle) {
      try {
        fallbackTitle = new URL(normalized).hostname.replace(/^www\./, '');
      } catch {
        fallbackTitle = bmUrl.trim();
      }
    }
    const data: BookmarkData = {
      type: 'bookmark',
      title: fallbackTitle,
      url: normalized,
      background: bmBg,
      iconBg: bmIconBg || '#ffffff',
      ...(bmIcon ? { icon: bmIcon } : {}),
      previewType: bmPreviewType,
      previewImageId: bmPreviewImageId,
    };

    if (editingCustomId) {
      updateLibraryItem(editingCustomId, {
        data,
        category: bmCategory,
      });
      setEditingCustomId(null);
      setSubModal(null);
      return;
    }

    addLibraryItems([{ data, category: bmCategory }]);
    if (alsoAddToDesktop) {
      addItemToActiveScreen({ ...data }, 1, 1);
    }
    setSubModal(null);
    showToast({
      message: alsoAddToDesktop
        ? t.appLibraryAddedToast.replace('{name}', data.title)
        : t.appLibrarySavedToLibraryToast.replace('{name}', data.title),
      variant: 'success',
    });
  };

  const handleSubmitRenameGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingGroupState) return;
    const clean = renamingGroupState.title.trim();
    if (!clean) return;
    renameLibraryGroup(renamingGroupState.groupId, clean);
    setRenamingGroupState(null);
    setSubModal(null);
  };

  const handleQuickSaveUrlToLibrary = () => {
    if (!quickUrlCandidate) return;
    const data: BookmarkData = {
      type: 'bookmark',
      title: quickUrlCandidate.title,
      url: quickUrlCandidate.url,
      background: getRandomBookmarkColor(),
      iconBg: '#ffffff',
      previewType: 'icon',
    };
    addLibraryItems([{ data, category: 'favorites' }]);
    showToast({
      message: t.appLibrarySavedToLibraryToast.replace('{name}', data.title),
      variant: 'success',
    });
  };

  // 浏览器导入面板：默认全部收入资源库（不直接塞乱桌面）
  const handleSaveSingleBrowserToLibrary = (
    entry: BookmarkEntryInput,
    pushId: string
  ) => {
    triggerPush(pushId);
    const payload = toBookmarkData(entry);
    addLibraryItems([{ data: payload, category: 'favorites' }]);
    showToast({
      message: t.appLibrarySavedToLibraryToast.replace('{name}', payload.title),
      variant: 'success',
    });
  };

  const handleSaveEntriesAsLibraryGroup = (
    groupTitle: string,
    entries: BookmarkEntryInput[],
    pushId: string
  ) => {
    const seen = new Set<string>();
    const bookmarks: BookmarkData[] = [];
    for (const item of entries) {
      const norm = normalizeUrlForCompare(item.url);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      bookmarks.push(toBookmarkData(item));
    }
    if (bookmarks.length === 0) return;
    triggerPush(pushId);
    if (bookmarks.length === 1) {
      addLibraryItems([{ data: bookmarks[0], category: 'favorites' }]);
      showToast({
        message: t.appLibrarySavedToLibraryToast.replace(
          '{name}',
          bookmarks[0].title
        ),
        variant: 'success',
      });
      return;
    }
    const cleanTitle = groupTitle.trim() || t.defaultBookmarksFolderTitle;
    addLibraryGroupWithItems(cleanTitle, bookmarks);
    showToast({
      message: t.appLibraryGroupSavedToast.replace('{name}', cleanTitle),
      variant: 'success',
    });
  };

  const handleBatchSaveToCollection = () => {
    if (selectedItems.length === 0) return;
    const seen = new Set<string>();
    const entries: Array<{ data: BookmarkData; category: string }> = [];
    for (const item of selectedItems) {
      const norm = normalizeUrlForCompare(item.url);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      entries.push({ data: toBookmarkData(item), category: 'favorites' });
    }
    setSelectedMap({});
    if (entries.length > 0) {
      addLibraryItems(entries);
      showToast({
        message: t.appLibraryBatchSavedToast.replace(
          '{count}',
          String(entries.length)
        ),
        variant: 'success',
      });
    }
  };

  const handleBatchMergeLibraryGroup = () => {
    if (selectedItems.length === 0) return;
    const folderTitle =
      browserTab === 'bookmarks' && bookmarkPath.length > 0
        ? bookmarkPath[bookmarkPath.length - 1].title
        : t.defaultSelectedFolderTitle;
    handleSaveEntriesAsLibraryGroup(folderTitle, selectedItems, 'batch-group');
    setSelectedMap({});
  };

  const handleRequestHistoryPerm = async () => {
    const granted = await requestOptionalPermissions(['history', 'favicon']);
    const hasHist = granted || (await hasOptionalPermissions(['history']));
    const hasFav = await hasOptionalPermissions(['favicon']);
    setHistoryPerm(hasHist);
    setHasFaviconPerm(hasFav);
  };

  const handleRequestBookmarksPerm = async () => {
    const granted = await requestOptionalPermissions(['bookmarks', 'favicon']);
    const hasBm = granted || (await hasOptionalPermissions(['bookmarks']));
    const hasFav = await hasOptionalPermissions(['favicon']);
    setBookmarksPerm(hasBm);
    setHasFaviconPerm(hasFav);
    if (hasBm) {
      setBookmarksLoading(true);
      const tree = await getBrowserBookmarkTree();
      setBookmarkTree(tree);
      setBookmarkPath([]);
      setBookmarksLoading(false);
    }
  };

  const handleBookmarksHtmlUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBookmarksHtmlError('');
    try {
      const html = await file.text();
      const parsed = parseBookmarksHtml(html);
      const flat = flattenBookmarkTree(parsed);
      if (parsed.length === 0 || flat.length === 0) {
        setBookmarksHtmlError(t.bookmarksHtmlError);
        return;
      }
      setBookmarkTree(parsed);
      setBookmarkPath([]);
      setSelectedMap({});
    } catch {
      setBookmarksHtmlError(t.bookmarksHtmlError);
    }
  };

  const browserSearchPlaceholder =
    browserTab === 'tabs'
      ? t.searchTabsPlaceholder
      : browserTab === 'history'
      ? t.searchHistoryPlaceholder
      : t.searchBookmarksPlaceholder;

  const currentFolderTitle =
    bookmarkPath.length > 0
      ? bookmarkPath[bookmarkPath.length - 1].title
      : t.defaultBookmarksFolderTitle;

  const renderBookmarkListRow = (params: {
    rowKey: string;
    title: string;
    url: string;
    subtitle: string;
    iconSrc?: string;
    allowMultiSelect?: boolean;
    extraAction?: React.ReactNode;
  }) => {
    const {
      rowKey,
      title,
      url,
      subtitle,
      iconSrc,
      allowMultiSelect = true,
      extraAction,
    } = params;
    const norm = normalizeUrlForCompare(url);
    const isInCustomLibrary = norm ? customLibraryUrlSet.has(norm) : false;
    const isChecked = allowMultiSelect && !!selectedMap[rowKey];
    const inMultiSelectMode = allowMultiSelect && selectedItems.length > 0;

    return (
      <div
        key={rowKey}
        onClick={() => {
          if (inMultiSelectMode) {
            toggleSelectItem({ key: rowKey, title, url });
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
              toggleSelectItem({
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
              isDark ? 'text-white/92' : 'text-[#1d1d1f]'
            }`}
          >
            {title || formatDisplayDomain(url)}
          </div>
          <div
            className={`truncate text-[11px] ${
              isDark ? 'text-white/45' : 'text-[#6e6e73]'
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
                  : 'bg-black/[0.055] text-[#86868b]'
              }`}
            >
              <Check className="h-3 w-3 text-[#34c759]" />
              <span>{t.appLibraryTitle}</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() =>
                handleSaveSingleBrowserToLibrary({ title, url }, rowKey)
              }
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                isDark
                  ? 'bg-[#0a84ff]/20 text-[#64b5ff] hover:bg-[#0a84ff] hover:text-white'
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

  const pillActionClass = isDark
    ? 'bg-white/[0.11] hover:bg-white/[0.17] active:scale-[0.96] text-white/92 border border-white/[0.12] shadow-[0_6px_18px_rgba(0,0,0,0.2)]'
    : 'bg-white/62 hover:bg-white/82 active:scale-[0.96] text-[#1d1d1f] border border-white/75 shadow-[0_6px_18px_rgba(15,23,42,0.08)]';

  const floatingModalBg = isDark
    ? 'rgba(28, 29, 36, 0.84)'
    : 'rgba(246, 247, 251, 0.86)';
  const floatingModalShadow = isDark
    ? '0 28px 72px rgba(0, 0, 0, 0.56)'
    : '0 24px 68px rgba(15, 23, 42, 0.22)';
  const floatingModalBorder = isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(255, 255, 255, 0.72)';

  const categoryPanelBg = isDark
    ? 'linear-gradient(155deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.08) 100%)'
    : 'linear-gradient(155deg, rgba(255, 255, 255, 0.68) 0%, rgba(255, 255, 255, 0.50) 100%)';
  const categoryPanelShadow = isDark
    ? '0 28px 72px rgba(0, 0, 0, 0.56)'
    : '0 24px 68px rgba(15, 23, 42, 0.22)';
  const categoryPanelBorder = isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(255, 255, 255, 0.85)';

  const isCategoryDimmingPods =
    activeCategoryId !== null && !isCategoryClosing;

  return (
    <div
      style={{ fontFamily: MAC_SYSTEM_FONT }}
      onContextMenu={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
      className={`fixed inset-0 z-[10000] select-none ${
        isOverlayClosing ? 'pointer-events-none' : ''
      }`}
    >
      {/* 固定模糊半径的全屏毛玻璃底板（首帧就绪避免透明延迟，移除 will-change-[opacity] 防止提前创建 Backdrop Root） */}
      <div
        ref={backdropBlurRef}
        aria-hidden="true"
        data-theme={isDark ? 'dark' : 'light'}
        style={{
          opacity: 1,
          backdropFilter: 'blur(24px) saturate(165%)',
          WebkitBackdropFilter: 'blur(24px) saturate(165%)',
          backgroundColor: isDark
            ? 'rgba(14, 15, 20, 0.66)'
            : 'rgba(232, 236, 244, 0.58)',
        }}
        className="mac-modal-glass pointer-events-none fixed inset-0"
      />

      {/* 主舞台层 */}
      <div
        ref={stageContentRef}
        style={{ opacity: 0 }}
        onMouseDown={(e) => {
          if (
            e.button === 0 &&
            e.target === e.currentTarget &&
            !subModal &&
            !activeCategoryId &&
            !contextMenuState
          ) {
            requestClose();
          }
        }}
        className="relative z-10 flex h-full w-full flex-col will-change-[transform,opacity]"
      >
        {/* 顶部渐进毛玻璃遮罩：卡片向上滑入顶栏区域时逐渐虚化溶入，避免清晰硬穿抢占搜索框焦点 */}
        <div
          aria-hidden="true"
          style={{
            backdropFilter: 'blur(18px) saturate(150%)',
            WebkitBackdropFilter: 'blur(18px) saturate(150%)',
            maskImage:
              'linear-gradient(to bottom, black 44%, rgba(0,0,0,0.65) 72%, transparent 100%)',
            WebkitMaskImage:
              'linear-gradient(to bottom, black 44%, rgba(0,0,0,0.65) 72%, transparent 100%)',
            background: isDark
              ? 'linear-gradient(to bottom, rgba(14, 15, 20, 0.36) 0%, rgba(14, 15, 20, 0) 100%)'
              : 'linear-gradient(to bottom, rgba(232, 236, 244, 0.38) 0%, rgba(232, 236, 244, 0) 100%)',
          }}
          className="pointer-events-none absolute top-0 inset-x-0 z-10 h-[108px]"
        />

        {/* iPadOS 纯净悬浮顶栏：居中搜索胶囊 + 右侧「新建」「浏览器导入」与关闭按钮，滚动内容可直接从下方透出 */}
        <header
          ref={categoryHeaderRef}
          className="pointer-events-none absolute top-0 inset-x-0 z-20 mx-auto grid w-full max-w-[1260px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 pt-5 pb-3 sm:px-8 sm:pt-7 lg:grid-cols-[1fr_minmax(0,440px)_1fr]"
        >
          <div className="hidden lg:block" aria-hidden="true" />

          <div
            className={`relative w-full min-w-[180px] max-w-[440px] justify-self-stretch lg:justify-self-center ${
              isCategoryDimmingPods ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
          >
            <Search
              className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 z-10 ${
                isDark ? 'text-white/52' : 'text-[#3a3a3c]/62'
              }`}
            />
            <input
              ref={searchInputRef}
              type="text"
              value={librarySearch}
              onChange={(e) => {
                setLibrarySearch(e.target.value);
                if (e.target.value.trim() && activeCategoryId) {
                  stopCategoryRaf();
                  setActiveCategoryId(null);
                  setIsCategoryClosing(false);
                }
              }}
              placeholder={t.appLibrarySearchPlaceholder}
              style={{
                backdropFilter: 'blur(16px) saturate(165%)',
                WebkitBackdropFilter: 'blur(16px) saturate(165%)',
              }}
              className={`h-[40px] w-full rounded-full pl-10 pr-9 text-[13.5px] font-normal outline-none transition-all ${
                isDark
                  ? 'bg-white/[0.14] hover:bg-white/[0.18] focus:bg-white/[0.22] text-white placeholder:text-white/48 border border-white/[0.14] shadow-[0_6px_20px_rgba(0,0,0,0.22)]'
                  : 'bg-white/62 hover:bg-white/78 focus:bg-white/90 text-[#1d1d1f] placeholder:text-[#3a3a3c]/55 border border-white/80 shadow-[0_6px_20px_rgba(15,23,42,0.08)]'
              }`}
            />
            {librarySearch && (
              <button
                type="button"
                onClick={() => {
                  setLibrarySearch('');
                  searchInputRef.current?.focus();
                }}
                aria-label={t.clearFilter}
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full transition cursor-pointer ${
                  isDark
                    ? 'bg-white/16 text-white/80 hover:bg-white/26'
                    : 'bg-black/10 text-[#3a3a3c] hover:bg-black/18'
                }`}
              >
                <X className="h-3 w-3 stroke-[2.4]" />
              </button>
            )}
          </div>

          <div
            className={`flex shrink-0 items-center justify-end gap-2 lg:justify-self-end ${
              isCategoryDimmingPods ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
          >
            <button
              type="button"
              onClick={() => openCustomNewModal()}
              style={{
                backdropFilter: 'blur(16px) saturate(165%)',
                WebkitBackdropFilter: 'blur(16px) saturate(165%)',
              }}
              className={`inline-flex h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[12.5px] font-medium transition cursor-pointer ${pillActionClass}`}
            >
              <Plus className="h-3.5 w-3.5 shrink-0 stroke-[2.3]" />
              <span>{t.appLibraryNewBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setContextMenuState(null);
                setSelectedMap({});
                setBrowserSearch('');
                setSubModal('browser');
              }}
              style={{
                backdropFilter: 'blur(16px) saturate(165%)',
                WebkitBackdropFilter: 'blur(16px) saturate(165%)',
              }}
              className={`inline-flex h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[12.5px] font-medium transition cursor-pointer ${pillActionClass}`}
            >
              <Download className="h-3.5 w-3.5 shrink-0 stroke-[2.1]" />
              <span className="hidden sm:inline">
                {t.appLibraryBrowserImportBtn}
              </span>
            </button>

            <button
              type="button"
              onClick={() => requestClose()}
              aria-label={t.close}
              style={{
                backdropFilter: 'blur(16px) saturate(165%)',
                WebkitBackdropFilter: 'blur(16px) saturate(165%)',
              }}
              className={`flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full transition cursor-pointer ${pillActionClass}`}
            >
              <X className="h-4 w-4 stroke-[2.2]" />
            </button>
          </div>
        </header>

        {/* 主体视口：全高滚动容器，卡片向上滚动时穿过悬浮顶栏 */}
        <div
          onMouseDown={(e) => {
            if (
              e.button === 0 &&
              e.target === e.currentTarget &&
              !subModal &&
              !activeCategoryId &&
              !contextMenuState
            ) {
              requestClose();
            }
          }}
          className="relative h-full w-full overflow-y-auto overflow-x-hidden px-5 pt-[84px] pb-14 sm:px-10 sm:pt-[92px]"
        >
          {trimmedLibraryQuery ? (
            /* 全局搜索视图（左键直开网页，右键添加到主屏幕/编辑/删除） */
            <div
              onMouseDown={(e) => {
                if (
                  e.button === 0 &&
                  e.target === e.currentTarget &&
                  !contextMenuState
                ) {
                  requestClose();
                }
              }}
              className="mx-auto w-full max-w-[980px] space-y-7 pt-2"
            >
              {quickUrlCandidate && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 ${
                    isDark
                      ? 'border-white/[0.14] bg-white/[0.09]'
                      : 'border-white/80 bg-white/72 shadow-[0_10px_28px_rgba(15,23,42,0.08)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isDark
                          ? 'bg-[#0a84ff]/22 text-[#64b5ff]'
                          : 'bg-[#007aff]/12 text-[#007aff]'
                      }`}
                    >
                      <Globe className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div
                        className={`text-[13.5px] font-semibold ${
                          isDark ? 'text-white' : 'text-[#1d1d1f]'
                        }`}
                      >
                        {t.appLibraryQuickCreateTitle}
                      </div>
                      <div
                        className={`truncate text-[12px] ${
                          isDark ? 'text-white/55' : 'text-[#6e6e73]'
                        }`}
                      >
                        {quickUrlCandidate.url}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openLink(quickUrlCandidate.url, openCase)}
                      className={`inline-flex h-[34px] items-center gap-1.5 rounded-xl px-3.5 text-[12.5px] font-medium transition cursor-pointer ${
                        isDark
                          ? 'bg-white/[0.1] hover:bg-white/[0.16] text-white/90'
                          : 'bg-black/[0.06] hover:bg-black/[0.1] text-[#1d1d1f]'
                      }`}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{t.appLibraryQuickCreateOpenNow}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        openCustomNewModal({
                          title: quickUrlCandidate.title,
                          url: quickUrlCandidate.url,
                        })
                      }
                      className={`inline-flex h-[34px] items-center gap-1.5 rounded-xl px-3.5 text-[12.5px] font-medium transition cursor-pointer ${
                        isDark
                          ? 'bg-white/[0.1] hover:bg-white/[0.16] text-white/90'
                          : 'bg-black/[0.06] hover:bg-black/[0.1] text-[#1d1d1f]'
                      }`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      <span>{t.appLibraryQuickCreateCustomize}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleQuickSaveUrlToLibrary}
                      className={`inline-flex h-[34px] items-center gap-1.5 rounded-xl px-4 text-[12.5px] font-medium text-white transition cursor-pointer ${
                        isDark
                          ? 'bg-[#0a84ff] hover:bg-[#1e90ff]'
                          : 'bg-[#007aff] hover:bg-[#0066d6]'
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5 stroke-[2.3]" />
                      <span>{t.appLibraryQuickCreateAddNow}</span>
                    </button>
                  </div>
                </div>
              )}

              {matchedLibraryEntries.length > 0 && (
                <section className="space-y-3.5">
                  <h3
                    className={`px-1 text-[12.5px] font-semibold tracking-wide ${
                      isDark ? 'text-white/55' : 'text-[#3a3a3c]/75'
                    }`}
                  >
                    {t.appLibraryPresetMatches}（{matchedLibraryEntries.length}）
                  </h3>
                  <div className="grid grid-cols-4 gap-x-5 gap-y-6 sm:grid-cols-6 md:grid-cols-7 lg:grid-cols-8">
                    {matchedLibraryEntries.map((entry) => (
                      <AppLibrarySiteTile
                        key={`search-${entry.entryId}`}
                        entry={entry}
                        iconStyle={iconStyle}
                        isDark={isDark}
                        iconSize={desktopIconSize}
                        pushing={pushingKey === entry.entryId}
                        onLaunch={(it) => handleLaunchEntry(it)}
                        onContextMenuEntry={(it, pos) =>
                          setContextMenuState({
                            position: pos,
                            target: { kind: 'entry', entry: it },
                          })
                        }
                      />
                    ))}
                  </div>
                </section>
              )}

              {matchedBrowserEntries.length > 0 && (
                <section className="space-y-2.5">
                  <h3
                    className={`px-1 text-[12.5px] font-semibold tracking-wide ${
                      isDark ? 'text-white/55' : 'text-[#3a3a3c]/75'
                    }`}
                  >
                    {t.appLibraryBrowserMatches}
                  </h3>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {matchedBrowserEntries.map((item) =>
                      renderBookmarkListRow({
                        rowKey: item.key,
                        title: item.title,
                        url: item.url,
                        subtitle: item.subtitle,
                        iconSrc: item.iconSrc,
                        allowMultiSelect: false,
                      })
                    )}
                  </div>
                </section>
              )}

              {!quickUrlCandidate &&
                matchedLibraryEntries.length === 0 &&
                matchedBrowserEntries.length === 0 && (
                  <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
                    <p
                      className={`text-[14px] ${
                        isDark ? 'text-white/50' : 'text-[#6e6e73]'
                      }`}
                    >
                      {t.appLibraryNoResults}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        openCustomNewModal({ title: trimmedLibraryQuery })
                      }
                      className={`inline-flex h-[36px] items-center gap-1.5 rounded-full px-4 text-[12.5px] font-medium transition cursor-pointer ${pillActionClass}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t.customBookmark}</span>
                    </button>
                  </div>
                )}
            </div>
          ) : (
            /* 首屏：置顶「我的收藏」+ 自定义分组 + 11 个预设分类 2×2 方块矩阵 */
            <div
              onMouseDown={(e) => {
                if (
                  e.button === 0 &&
                  e.target === e.currentTarget &&
                  !activeCategoryId &&
                  !contextMenuState
                ) {
                  requestClose();
                }
              }}
              className="mx-auto grid w-full max-w-[1260px] grid-cols-2 justify-items-center gap-x-5 gap-y-7 pt-2 sm:grid-cols-3 sm:gap-x-7 sm:gap-y-8 lg:grid-cols-4 lg:gap-x-8 lg:gap-y-9"
            >
              {allLibraryPods.map((pod, podIndex) => (
                <div
                  key={pod.id}
                  ref={(el) => {
                    podStaggerElementsRef.current[podIndex] = el;
                    podStaggerByIdRef.current[pod.id] = el;
                  }}
                  className="flex w-full justify-center will-change-[transform,opacity]"
                >
                  <AppLibraryCategoryPod
                    categoryId={pod.id}
                    title={pod.title}
                    entries={pod.entries}
                    iconStyle={iconStyle}
                    isDark={isDark}
                    iconSize={desktopIconSize}
                    pushingKey={pushingKey}
                    hiddenAsMorphOrigin={activeCategoryId === pod.id}
                    dimmed={isCategoryDimmingPods && activeCategoryId !== pod.id}
                    onLaunchEntry={(it) => handleLaunchEntry(it)}
                    onContextMenuEntry={(it, pos) =>
                      setContextMenuState({
                        position: pos,
                        target: { kind: 'entry', entry: it },
                      })
                    }
                    onContextMenuPod={(podId, pos) =>
                      setContextMenuState({
                        position: pos,
                        target: {
                          kind: 'pod',
                          podId,
                          title: pod.title,
                          isCustomGroup: pod.isCustomGroup,
                        },
                      })
                    }
                    onExpandCategory={handleExpandCategory}
                    registerPodEl={registerPodEl}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 原位物理弹簧展开的分类面板：毛玻璃底壳独立于 1:1 屏幕坐标系，内容层通过 inset 裁切做正方形↔长方形无拉伸形变 */}
      {activePod && (
        <div
          ref={categoryBackdropRef}
          onMouseDown={(e) => {
            if (
              e.button === 0 &&
              e.target === e.currentTarget &&
              !contextMenuState
            ) {
              closeExpandedCategory();
            }
          }}
          className={`fixed inset-0 z-[10030] flex items-center justify-center p-4 sm:p-8 ${
            isCategoryClosing ? 'pointer-events-none' : ''
          }`}
        >
          {/* 外层叠加背景毛玻璃：随同一根弹簧进度在 none 与 blur(14px) 之间平滑过渡 */}
          <div
            ref={categoryBackdropBlurRef}
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-0"
          />

          <div
            ref={categoryGlassShellRef}
            aria-hidden="true"
            data-theme={isDark ? 'dark' : 'light'}
            style={{
              left: 0,
              top: 0,
              background: categoryPanelBg,
              backdropFilter: 'blur(24px) saturate(180%)',
              WebkitBackdropFilter: 'blur(24px) saturate(180%)',
              borderRadius: CATEGORY_PANEL_RADIUS_PX,
              boxShadow: `${categoryPanelShadow}, inset 0 0 0 1px ${categoryPanelBorder}`,
            }}
            className="mac-modal-glass pointer-events-none fixed z-0 will-change-[transform,width,height,border-radius]"
          />

          {/* 独立 1:1 屏幕坐标系的 2×2 预览图标层：与原卡片保持完全一致的 border + 内层 p-[13.5%] */}
          <div
            ref={categoryMiniPreviewRef}
            aria-hidden="true"
            style={{
              left: 0,
              top: 0,
              opacity: 0,
              visibility: 'hidden',
              border: '1px solid transparent',
            }}
            className="pointer-events-none fixed z-20 will-change-[transform,opacity]"
          >
            <div className="h-full w-full p-[13.5%]">
              <AppLibraryPodMiniGrid
                entries={activePod.entries}
                iconStyle={iconStyle}
                isDark={isDark}
              />
            </div>
          </div>

          <div
            ref={categoryPanelRef}
            className="relative z-10 w-[min(1020px,94vw)] max-h-[80vh] will-change-transform"
          >
            <div
              ref={categoryClipRef}
              style={{
                clipPath: `inset(0px 0px round ${CATEGORY_PANEL_RADIUS_PX}px)`,
              }}
              className="relative w-full max-h-[80vh] overflow-hidden"
            >
              <div
                ref={categoryContentRef}
                className="flex max-h-[80vh] w-full flex-col origin-center will-change-[transform,opacity]"
              >
                <div className="flex shrink-0 items-center justify-between gap-3 px-8 pt-6 pb-4">
                  <div className="flex min-w-0 items-center gap-2">
                    <h2
                      className={`truncate text-[22px] font-semibold tracking-[-0.02em] ${
                        isDark ? 'text-white' : 'text-[#1d1d1f]'
                      }`}
                    >
                      {activePod.title}
                    </h2>
                    <span
                      className={`text-[12.5px] font-medium ${
                        isDark ? 'text-white/45' : 'text-[#86868b]'
                      }`}
                    >
                      {activePod.entries.length}
                    </span>
                    {activePod.isCustomGroup && (
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingGroupState({
                            groupId: activePod.id,
                            title: activePod.title,
                          });
                          setSubModal('rename-group');
                        }}
                        aria-label={t.appLibraryMenuRenameGroup}
                        className={`ml-0.5 flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${
                          isDark
                            ? 'text-white/55 hover:bg-white/[0.1] hover:text-white'
                            : 'text-[#6e6e73] hover:bg-black/[0.06] hover:text-[#1d1d1f]'
                        }`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        openCustomNewModal({ category: activePod.id })
                      }
                      className={`inline-flex h-[32px] items-center gap-1 rounded-full px-3 text-[12px] font-medium transition cursor-pointer ${
                        isDark
                          ? 'bg-white/[0.1] hover:bg-white/[0.16] text-white/90'
                          : 'bg-black/[0.06] hover:bg-black/[0.1] text-[#1d1d1f]'
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t.appLibraryNewBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAddPodFolderToDesktop(activePod.id)}
                      className={`inline-flex h-[32px] items-center gap-1.5 rounded-full px-3.5 text-[12px] font-medium text-white transition cursor-pointer ${
                        isDark
                          ? 'bg-[#0a84ff] hover:bg-[#1e90ff]'
                          : 'bg-[#007aff] hover:bg-[#0066d6]'
                      } ${
                        pushingKey === `cat-folder-${activePod.id}`
                          ? 'push-animation'
                          : ''
                      }`}
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">
                        {t.appLibraryAddCategoryFolder}
                      </span>
                    </button>

                    {activePod.isCustomGroup && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomGroup(activePod.id)}
                        aria-label={t.appLibraryMenuDeleteGroup}
                        className={`flex h-[32px] w-[32px] items-center justify-center rounded-full transition cursor-pointer ${
                          isDark
                            ? 'bg-[#ff453a]/16 text-[#ff453a] hover:bg-[#ff453a] hover:text-white'
                            : 'bg-[#ff3b30]/10 text-[#ff3b30] hover:bg-[#ff3b30] hover:text-white'
                        }`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={closeExpandedCategory}
                      aria-label={t.close}
                      className={`flex h-[32px] w-[32px] items-center justify-center rounded-full transition cursor-pointer ${
                        isDark
                          ? 'bg-white/[0.1] hover:bg-white/[0.18] text-white/80'
                          : 'bg-black/[0.06] hover:bg-black/[0.12] text-[#3a3a3c]'
                      }`}
                    >
                      <X className="h-4 w-4 stroke-[2.2]" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-8 pt-3 pb-8">
                  <div className="grid grid-cols-4 gap-x-6 gap-y-7 sm:grid-cols-6 md:grid-cols-7 sm:gap-x-8 sm:gap-y-8">
                    {activePod.entries.map((entry) => (
                      <AppLibrarySiteTile
                        key={`expanded-${entry.entryId}`}
                        entry={entry}
                        iconStyle={iconStyle}
                        isDark={isDark}
                        iconSize={desktopIconSize}
                        pushing={pushingKey === entry.entryId}
                        onLaunch={(it) => handleLaunchEntry(it)}
                        onContextMenuEntry={(it, pos) =>
                          setContextMenuState({
                            position: pos,
                            target: { kind: 'entry', entry: it },
                          })
                        }
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 二级毛玻璃面板：新建 / 编辑资源库书签 */}
      {subModal === 'new' && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setEditingCustomId(null);
              setSubModal(null);
            }
          }}
          className="fixed inset-0 z-[10040] flex items-center justify-center p-4"
        >
          <div
            aria-hidden="true"
            className="animate-fade pointer-events-none fixed inset-0 bg-black/25"
          />
          <GlassSurface
            ref={newCardRef}
            theme={isDark ? 'dark' : 'light'}
            radius={26}
            blurPx={26}
            saturate={180}
            surfaceBackground={floatingModalBg}
            shadow={floatingModalShadow}
            borderColor={floatingModalBorder}
            contentClassName="p-6"
            className="w-full max-w-[440px]"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2
                className={`text-[17px] font-semibold tracking-[-0.01em] ${
                  isDark ? 'text-white' : 'text-[#1d1d1f]'
                }`}
              >
                {editingCustomId ? t.editBookmark : t.customBookmark}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingCustomId(null);
                  setSubModal(null);
                }}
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

            <ManualBookmarkPane
              mode={editingCustomId ? 'edit' : 'create'}
              lang={lang}
              isDark={isDark}
              nameInputRef={nameInputRef}
              bmTitle={bmTitle}
              bmUrl={bmUrl}
              bmBg={bmBg}
              bmIcon={bmIcon}
              bmIconBg={bmIconBg}
              bmPreviewType={bmPreviewType}
              bmPreviewImageId={bmPreviewImageId}
              bmCategory={bmCategory}
              categoryOptions={categoryOptions}
              alsoAddToDesktop={alsoAddToDesktop}
              bmUrlError={bmUrlError}
              onChangeTitle={setBmTitle}
              onChangeUrl={(val) => {
                setBmUrl(val);
                setBmUrlError('');
              }}
              onChangeCategory={setBmCategory}
              onChangeAlsoAddToDesktop={setAlsoAddToDesktop}
              onChangePreview={(patch) => {
                setBmPreviewType(patch.previewType);
                if (patch.previewImageId !== undefined) {
                  setBmPreviewImageId(patch.previewImageId);
                }
                if (patch.icon !== undefined) {
                  setBmIcon(patch.icon);
                }
              }}
              onSubmit={handleSaveManualBookmark}
              onCancel={() => {
                setEditingCustomId(null);
                setSubModal(null);
              }}
            />
          </GlassSurface>
        </div>
      )}

      {/* 二级毛玻璃面板：重命名自定义分组 */}
      {subModal === 'rename-group' && renamingGroupState && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setRenamingGroupState(null);
              setSubModal(null);
            }
          }}
          className="fixed inset-0 z-[10040] flex items-center justify-center p-4"
        >
          <div
            aria-hidden="true"
            className="animate-fade pointer-events-none fixed inset-0 bg-black/25"
          />
          <GlassSurface
            ref={newCardRef}
            theme={isDark ? 'dark' : 'light'}
            radius={26}
            blurPx={26}
            saturate={180}
            surfaceBackground={floatingModalBg}
            shadow={floatingModalShadow}
            borderColor={floatingModalBorder}
            contentClassName="p-6"
            className="w-full max-w-[380px]"
          >
            <h2
              className={`mb-4 text-[16px] font-semibold ${
                isDark ? 'text-white' : 'text-[#1d1d1f]'
              }`}
            >
              {t.appLibraryMenuRenameGroup}
            </h2>
            <form onSubmit={handleSubmitRenameGroup} className="space-y-4">
              <input
                ref={renameInputRef}
                type="text"
                value={renamingGroupState.title}
                onChange={(e) =>
                  setRenamingGroupState((prev) =>
                    prev ? { ...prev, title: e.target.value } : null
                  )
                }
                placeholder={t.folderTitle}
                className={`h-[42px] w-full rounded-[12px] border px-3.5 text-[14px] outline-none transition ${
                  isDark
                    ? 'border-white/[0.12] bg-white/[0.08] text-white focus:border-[#0a84ff]'
                    : 'border-black/[0.09] bg-white/90 text-[#1d1d1f] focus:border-[#007aff]'
                }`}
              />
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setRenamingGroupState(null);
                    setSubModal(null);
                  }}
                  className={`h-[36px] rounded-[10px] px-4 text-[13px] font-medium transition cursor-pointer ${
                    isDark
                      ? 'bg-white/[0.1] hover:bg-white/[0.16] text-white/85'
                      : 'bg-black/[0.06] hover:bg-black/[0.1] text-[#3a3a3c]'
                  }`}
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className={`h-[36px] rounded-[10px] px-5 text-[13px] font-medium text-white transition cursor-pointer ${
                    isDark
                      ? 'bg-[#0a84ff] hover:bg-[#1e90ff]'
                      : 'bg-[#007aff] hover:bg-[#0066d6]'
                  }`}
                >
                  {t.save}
                </button>
              </div>
            </form>
          </GlassSurface>
        </div>
      )}

      {/* 二级毛玻璃面板：浏览器导入（默认收入应用资源库） */}
      {subModal === 'browser' && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedMap({});
              setSubModal(null);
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
                      onClick={() => {
                        setBrowserTab(item.id);
                        setSelectedMap({});
                        setBrowserSearch('');
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12.5px] font-medium transition cursor-pointer ${
                        active
                          ? isDark
                            ? 'bg-white/[0.18] text-white shadow-xs'
                            : 'bg-white text-[#1d1d1f] shadow-xs'
                          : isDark
                          ? 'text-white/62 hover:text-white/90'
                          : 'text-[#6e6e73] hover:text-[#1d1d1f]'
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
                onClick={() => {
                  setSelectedMap({});
                  setSubModal(null);
                }}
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
                  onChange={(e) => setBrowserSearch(e.target.value)}
                  placeholder={browserSearchPlaceholder}
                  className={`h-[38px] w-full rounded-xl border pl-9 pr-8 text-[13px] outline-none transition ${
                    isDark
                      ? 'border-white/[0.1] bg-white/[0.07] text-white placeholder:text-white/38 focus:border-[#0a84ff]'
                      : 'border-black/[0.08] bg-white/85 text-[#1d1d1f] placeholder:text-black/38 focus:border-[#007aff]'
                  }`}
                />
                {browserSearch && (
                  <button
                    type="button"
                    onClick={() => setBrowserSearch('')}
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
                          isDark ? 'text-white' : 'text-[#1d1d1f]'
                        }`}
                      >
                        {t.extensionRequiredTitle}
                      </h4>
                      <p
                        className={`mt-1.5 text-xs leading-relaxed ${
                          isDark ? 'text-white/55' : 'text-[#6e6e73]'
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
                            onClick={() => setTabScope(scope)}
                            className={`rounded-[10px] px-3 py-1 text-xs font-medium transition cursor-pointer ${
                              tabScope === scope
                                ? isDark
                                  ? 'bg-white/[0.18] text-white shadow-2xs'
                                  : 'bg-white text-[#007aff] shadow-2xs'
                                : isDark
                                ? 'text-white/60 hover:text-white'
                                : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                            }`}
                          >
                            {scope === 'current'
                              ? t.currentWindow
                              : t.allWindows}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        disabled={filteredTabs.length === 0}
                        onClick={() =>
                          handleSaveEntriesAsLibraryGroup(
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
                            ? 'bg-[#007aff] hover:bg-[#0066d6] text-white cursor-pointer'
                            : isDark
                            ? 'bg-white/[0.08] text-white/30 cursor-not-allowed'
                            : 'bg-black/[0.06] text-black/30 cursor-not-allowed'
                        } ${
                          pushingKey === 'tabs-batch' ? 'push-animation' : ''
                        }`}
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
                              isDark ? 'text-white/45' : 'text-[#86868b]'
                            }`}
                          >
                            {t.emptyTabs}
                          </p>
                          {browserSearch.trim() && (
                            <button
                              type="button"
                              onClick={() => setBrowserSearch('')}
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
                        filteredTabs.map((tab, idx) =>
                          renderBookmarkListRow({
                            rowKey: `tab-${tab.id ?? idx}-${tab.url}`,
                            title: tab.title,
                            url: tab.url,
                            subtitle: formatDisplayDomain(tab.url),
                            iconSrc: tab.favIconUrl,
                            extraAction:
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
                              ) : null,
                          })
                        )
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
                          isDark ? 'text-white' : 'text-[#1d1d1f]'
                        }`}
                      >
                        {t.extensionRequiredTitle}
                      </h4>
                      <p
                        className={`mt-1.5 text-xs leading-relaxed ${
                          isDark ? 'text-white/55' : 'text-[#6e6e73]'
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
                          isDark ? 'text-white' : 'text-[#1d1d1f]'
                        }`}
                      >
                        {t.historyAuthTitle}
                      </h4>
                      <p
                        className={`mt-1.5 text-xs leading-relaxed ${
                          isDark ? 'text-white/55' : 'text-[#6e6e73]'
                        }`}
                      >
                        {t.historyAuthDesc}
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleRequestHistoryPerm()}
                        className="mt-4 inline-flex items-center justify-center rounded-xl bg-[#007aff] hover:bg-[#0066d6] px-5 py-2 text-xs font-medium text-white transition cursor-pointer"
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
                            onClick={() => setHistoryRange(item.id)}
                            className={`rounded-[10px] px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                              historyRange === item.id
                                ? isDark
                                  ? 'bg-white/[0.18] text-white shadow-2xs'
                                  : 'bg-white text-[#007aff] shadow-2xs'
                                : isDark
                                ? 'text-white/60 hover:text-white'
                                : 'text-[#6e6e73] hover:text-[#1d1d1f]'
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
                            onClick={() => setHistorySort(item.id)}
                            className={`rounded-[10px] px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                              historySort === item.id
                                ? isDark
                                  ? 'bg-white/[0.18] text-white shadow-2xs'
                                  : 'bg-white text-[#007aff] shadow-2xs'
                                : isDark
                                ? 'text-white/60 hover:text-white'
                                : 'text-[#6e6e73] hover:text-[#1d1d1f]'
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
                              isDark ? 'text-white/45' : 'text-[#86868b]'
                            }`}
                          >
                            {t.emptyHistory}
                          </p>
                          {(browserSearch.trim() || historyRange !== 'all') && (
                            <button
                              type="button"
                              onClick={() => {
                                setBrowserSearch('');
                                setHistoryRange('all');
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
                          const timeLabel = formatHistoryTime(
                            entry.lastVisitTime
                          );
                          const subtitleParts = [
                            formatDisplayDomain(entry.url),
                          ];
                          if (timeLabel) subtitleParts.push(timeLabel);
                          if (entry.visitCount > 0) {
                            subtitleParts.push(
                              `${entry.visitCount} ${t.visitCountSuffix}`
                            );
                          }
                          return renderBookmarkListRow({
                            rowKey: `hist-${entry.id}-${entry.url}`,
                            title: entry.title,
                            url: entry.url,
                            subtitle: subtitleParts.join(' · '),
                          });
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
                  onChange={handleBookmarksHtmlUpload}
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
                          isDark ? 'text-white' : 'text-[#1d1d1f]'
                        }`}
                      >
                        {t.bookmarksAuthTitle}
                      </h4>
                      <p
                        className={`mt-1.5 text-xs leading-relaxed ${
                          isDark ? 'text-white/55' : 'text-[#6e6e73]'
                        }`}
                      >
                        {t.bookmarksAuthDesc}
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleRequestBookmarksPerm()}
                        className="mt-4 inline-flex items-center justify-center rounded-xl bg-[#007aff] hover:bg-[#0066d6] px-5 py-2 text-xs font-medium text-white transition cursor-pointer"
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
                          isDark ? 'text-white' : 'text-[#1d1d1f]'
                        }`}
                      >
                        {t.browserBookmarks}
                      </h4>
                      <p
                        className={`mt-1.5 text-xs leading-relaxed ${
                          isDark ? 'text-white/55' : 'text-[#6e6e73]'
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
                        className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#007aff] hover:bg-[#0066d6] px-5 py-2 text-xs font-medium text-white transition cursor-pointer"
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
                          onClick={() => {
                            setBookmarkPath([]);
                            setBrowserSearch('');
                          }}
                          className={`shrink-0 rounded-lg px-2 py-1 font-medium transition cursor-pointer ${
                            bookmarkPath.length === 0
                              ? isDark
                                ? 'bg-[#0a84ff]/22 text-[#64b5ff]'
                                : 'bg-[#007aff]/12 text-[#007aff]'
                              : isDark
                              ? 'text-white/65 hover:bg-white/[0.08]'
                              : 'text-[#6e6e73] hover:bg-black/[0.05]'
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
                              onClick={() => {
                                setBookmarkPath((prev) =>
                                  prev.slice(0, idx + 1)
                                );
                                setBrowserSearch('');
                              }}
                              className={`max-w-[140px] truncate rounded-lg px-2 py-1 font-medium transition cursor-pointer ${
                                idx === bookmarkPath.length - 1
                                  ? isDark
                                    ? 'bg-[#0a84ff]/22 text-[#64b5ff]'
                                    : 'bg-[#007aff]/12 text-[#007aff]'
                                  : isDark
                                  ? 'text-white/65 hover:bg-white/[0.08]'
                                  : 'text-[#6e6e73] hover:bg-black/[0.05]'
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
                              handleSaveEntriesAsLibraryGroup(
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
                                ? 'bg-[#007aff] hover:bg-[#0066d6] text-white cursor-pointer'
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
                                isDark ? 'text-white/45' : 'text-[#86868b]'
                              }`}
                            >
                              {t.emptyBookmarks}
                            </p>
                            <button
                              type="button"
                              onClick={() => setBrowserSearch('')}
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
                            const domain = formatDisplayDomain(item.url);
                            const pathLabel = item.folderPath.join(' / ');
                            return renderBookmarkListRow({
                              rowKey: `bm-search-${item.id}-${item.url}`,
                              title: item.title,
                              url: item.url,
                              subtitle: pathLabel
                                ? `${domain} · ${pathLabel}`
                                : domain,
                            });
                          })
                        )
                      ) : currentFolderSubfolders.length === 0 &&
                        currentFolderBookmarks.length === 0 ? (
                        <div
                          className={`flex h-full items-center justify-center text-sm ${
                            isDark ? 'text-white/45' : 'text-[#86868b]'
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
                                onClick={() =>
                                  setBookmarkPath((prev) => [...prev, folder])
                                }
                                className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition cursor-pointer ${
                                  isDark
                                    ? 'border-white/[0.08] bg-white/[0.05] hover:border-white/[0.15] hover:bg-white/[0.085]'
                                    : 'border-black/[0.06] bg-white/80 hover:border-black/[0.12] hover:bg-white'
                                }`}
                              >
                                <span
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                    isDark
                                      ? 'bg-[#0a84ff]/20 text-[#64b5ff]'
                                      : 'bg-[#007aff]/12 text-[#007aff]'
                                  }`}
                                >
                                  <Folder className="h-4 w-4" />
                                </span>
                                <span
                                  className={`min-w-0 flex-1 truncate text-[13px] font-medium ${
                                    isDark ? 'text-white/92' : 'text-[#1d1d1f]'
                                  }`}
                                >
                                  {folder.title ||
                                    t.defaultBookmarksFolderTitle}
                                </span>
                                <span
                                  className={`shrink-0 text-[11px] ${
                                    isDark ? 'text-white/45' : 'text-[#86868b]'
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

                          {currentFolderBookmarks.map((bm) =>
                            renderBookmarkListRow({
                              rowKey: `bm-${bm.id}-${bm.url}`,
                              title: bm.title,
                              url: bm.url,
                              subtitle: formatDisplayDomain(bm.url),
                            })
                          )}
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {selectedItems.length > 0 && (
              <div
                data-theme={isDark ? 'dark' : 'light'}
                className={`mac-modal-glass absolute inset-x-6 bottom-3.5 z-20 flex items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 backdrop-blur-xl shadow-[0_14px_34px_rgba(0,0,0,0.28)] ${
                  isDark
                    ? 'border-white/[0.15] bg-[#24252e]/92'
                    : 'border-black/[0.08] bg-white/95'
                }`}
              >
                <span
                  className={`text-xs font-semibold ${
                    isDark ? 'text-white' : 'text-[#1d1d1f]'
                  }`}
                >
                  {t.selectedPrefix} {selectedItems.length} {t.selectedUnit}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedMap({})}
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
                    onClick={handleBatchSaveToCollection}
                    className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                      isDark
                        ? 'bg-[#0a84ff]/20 hover:bg-[#0a84ff]/30 text-[#64b5ff]'
                        : 'bg-[#007aff]/12 hover:bg-[#007aff]/18 text-[#007aff]'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t.appLibraryImportSelectedIndividually}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBatchMergeLibraryGroup}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#007aff] hover:bg-[#0066d6] px-3 py-1.5 text-xs font-medium text-white transition cursor-pointer"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    <span>{t.appLibraryImportMergeGroup}</span>
                  </button>
                </div>
              </div>
            )}
          </GlassSurface>
        </div>
      )}

      {/* 应用资源库苹果风右键上下文菜单 */}
      <LibraryContextMenu
        state={contextMenuState}
        isDark={isDark}
        categoryOptions={categoryOptions}
        onClose={() => setContextMenuState(null)}
        onOpenEntry={(entry, mode) => handleLaunchEntry(entry, mode)}
        onAddEntryToDesktop={handleAddEntryToDesktop}
        onPinEntryToDock={handlePinEntryToDock}
        onEditCustomEntry={openEditCustomEntryModal}
        onMoveCustomEntryCategory={(customId, categoryId) =>
          updateLibraryItem(customId, { category: categoryId })
        }
        onDeleteCustomEntry={handleDeleteCustomEntry}
        onExpandPod={(podId) => handleExpandCategory(podId, null)}
        onAddPodFolderToDesktop={handleAddPodFolderToDesktop}
        onPinPodFolderToDock={handlePinPodFolderToDock}
        onRenameCustomGroup={(groupId, currentTitle) => {
          setRenamingGroupState({ groupId, title: currentTitle });
          setSubModal('rename-group');
        }}
        onDeleteCustomGroup={handleDeleteCustomGroup}
      />
    </div>
  );
};
