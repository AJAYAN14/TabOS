import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  PanelLeft,
  Pause,
  Pin,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CountdownDateItem,
  CountdownMode,
  CountdownRepeat,
  CountdownWidgetData,
} from '../../types';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useGenieWindowBinding } from '../../hooks/motion/useGenieWindowBinding';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_APP_WINDOW_SIZE_CLASS, MacWindowCornerControls, macFieldClass } from '../ui/Modal';
import { CollapsibleSidebar } from '../ui/CollapsibleSidebar';
import { ContextMenu, type ContextMenuEntry } from '../ui/ContextMenu';
import { MacDatePicker, MacSelect } from '../ui/MacPickers';
import { MAC_ROUNDED_FONT, MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import {
  COUNTDOWN_CAROUSEL_INTERVALS,
  COUNTDOWN_COLORS,
  HourglassGraphic,
  computeDaysDiff,
  formatMMSS,
  getEffectiveRemainingSec,
  getOffsetDateString,
  getYearEndDateString,
  resolveCountdownCarouselIntervalSec,
  resolveEffectiveCountdownDate,
} from '../widgets/CountdownWidget';

const TIMER_PRESETS: Array<{ min: number; color: string }> = [
  { min: 5, color: '#34c759' },
  { min: 15, color: '#007aff' },
  { min: 25, color: '#ff9500' },
  { min: 45, color: '#af52de' },
];

const HERO_GRADIENTS: Record<string, string> = {
  '#007aff': 'linear-gradient(180deg, #1a88ff 0%, #007aff 100%)',
  '#34c759': 'linear-gradient(180deg, #34c759 0%, #2fb851 100%)',
  '#ff9500': 'linear-gradient(180deg, #ffa01a 0%, #f08900 100%)',
  '#ff3b30': 'linear-gradient(180deg, #ff453a 0%, #ff3b30 100%)',
  '#af52de': 'linear-gradient(180deg, #bb64e6 0%, #af52de 100%)',
  '#ff2d55': 'linear-gradient(180deg, #ff375f 0%, #eb244b 100%)',
};

type CountdownDateSortMode =
  | 'default'
  | 'soonest'
  | 'latest'
  | 'newest'
  | 'oldest'
  | 'title';

function getCountdownCreatedOrder(item: CountdownDateItem, fallbackIndex: number): number {
  const match = /^cd_([0-9a-z]+)_/i.exec(item.id);
  if (match) {
    const ts = parseInt(match[1], 36);
    if (Number.isFinite(ts) && ts > 0) return ts;
  }
  return fallbackIndex;
}

const getCountdownModalRadius = () => getViewportVminPx(3);

function computeYearProgress(dateStr: string): { year: number; dayOfYear: number; pct: number } {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 1);
    const day = Math.max(1, Math.floor((now.getTime() - start.getTime()) / 86_400_000) + 1);
    return { year: now.getFullYear(), dayOfYear: day, pct: Math.min(100, Math.round((day / 365) * 100)) };
  }
  const [y, m, d] = parts;
  const target = new Date(y, m - 1, d);
  const start = new Date(y, 0, 1);
  const isLeap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const totalDays = isLeap ? 366 : 365;
  const dayOfYear = Math.max(1, Math.min(totalDays, Math.round((target.getTime() - start.getTime()) / 86_400_000) + 1));
  return {
    year: y,
    dayOfYear,
    pct: Math.max(0, Math.min(100, Math.round((dayOfYear / totalDays) * 100))),
  };
}

interface CountdownModalProps {
  open: boolean;
  data?: CountdownWidgetData | null;
  onUpdate?: (patch: Partial<CountdownWidgetData>) => void;
  onClose: () => void;
  minimized?: boolean;
  onMinimizeWindow?: (dialogEl: HTMLDivElement | null, beforeMinimize?: () => void) => void;
  dialogElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  backdropElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  hiddenForGenie?: boolean;
  skipEnterAnimation?: boolean;
}

export const CountdownModal: React.FC<CountdownModalProps> = ({
  open,
  data,
  onUpdate,
  onClose,
  minimized = false,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  hiddenForGenie = false,
  skipEnterAnimation = false,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const globalCountdownItems = useAppStore((s) => s.countdownItems);
  const addCountdownItem = useAppStore((s) => s.addCountdownItem);
  const updateCountdownItem = useAppStore((s) => s.updateCountdownItem);
  const removeCountdownItem = useAppStore((s) => s.removeCountdownItem);
  const reorderCountdownItems = useAppStore((s) => s.reorderCountdownItems);
  const screens = useAppStore((s) => s.screens);
  const updateScreenItem = useAppStore((s) => s.updateScreenItem);
  const commitGridLayout = useAppStore((s) => s.commitGridLayout);
  const addItemToActiveScreen = useAppStore((s) => s.addItemToActiveScreen);
  const showToast = useToastStore((s) => s.showToast);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const systemDark = useSystemDark();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [customMinutes, setCustomMinutes] = useState('');
  const [selectedDateId, setSelectedDateId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<CountdownDateSortMode>('default');
  const [activeTab, setActiveTab] = useState<CountdownMode>(() =>
    data?.mode === 'date' ? 'date' : 'timer'
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedMultiIds, setSelectedMultiIds] = useState<string[]>([]);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDate, setDraftDate] = useState(() => getOffsetDateString(30));
  const [draftRepeat, setDraftRepeat] = useState<CountdownRepeat>('none');
  const [draftColor, setDraftColor] = useState(COUNTDOWN_COLORS[0]);
  const [contextMenu, setContextMenu] = useState<{
    itemId: string;
    x: number;
    y: number;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const draftTitleInputRef = useRef<HTMLInputElement | null>(null);

  const hasWidget = Boolean(data && onUpdate);
  const desktopMode: CountdownMode = data?.mode === 'date' ? 'date' : 'timer';
  const effectiveMode: CountdownMode = hasWidget ? activeTab : 'date';
  const isRunning =
    open &&
    data?.status === 'running' &&
    typeof data?.endTime === 'number';

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    offsetDamp: 0.24,
    initialScale: 0.92,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 185,
    animateBackdropOpacity: false,
    skipEnterAnimation,
  });

  const {
    isDormantMinimized,
    hiddenForGenieRef,
    minimizedRef,
    skipEnterAnimationRef,
    handleMinimizeClick,
    genieBackdropClassName,
    genieDialogClassName,
  } = useGenieWindowBinding({
    open,
    minimized,
    hiddenForGenie,
    skipEnterAnimation,
    dialogRef,
    backdropRef,
    dialogElementRef,
    backdropElementRef,
    onMinimizeWindow,
    onClose,
  });

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getCountdownModalRadius,
    enabled: open && !fullscreen,
  });

  useEffect(() => {
    if (!open) {
      setSelectedDateId(null);
      setFullscreen(false);
      setSearchOpen(false);
      setSearchQuery('');
      setCreateOpen(false);
      setMultiSelectMode(false);
      setSelectedMultiIds([]);
      setContextMenu(null);
      return;
    }
    if (minimizedRef.current) return;
    if (!skipEnterAnimationRef.current) {
      setActiveTab(data?.mode === 'date' ? 'date' : 'timer');
    }
    registerModal();
    return () => {
      unregisterModal();
    };
  }, [open, minimized, registerModal, unregisterModal]);

  useEffect(() => {
    if (!open || isDormantMinimized) return;
    setNowMs(Date.now());
    if (!isRunning) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [open, isRunning, isDormantMinimized]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || hiddenForGenieRef.current) return;
      if (createOpen) {
        setCreateOpen(false);
      } else if (multiSelectMode) {
        setMultiSelectMode(false);
        setSelectedMultiIds([]);
      } else if (searchOpen || searchQuery) {
        setSearchQuery('');
        setSearchOpen(false);
      } else {
        requestClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, createOpen, multiSelectMode, searchOpen, searchQuery, requestClose, hiddenForGenieRef]);

  const dateItems = useMemo(() => {
    return globalCountdownItems ?? [];
  }, [globalCountdownItems]);

  const filteredDateItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const indexed = dateItems.map((item, originalIndex) => ({ item, originalIndex }));
    const filtered = q
      ? indexed.filter(
          ({ item }) =>
            (item.title || t.countdownDefaultDateTitle).toLowerCase().includes(q) ||
            item.targetDate.includes(q)
        )
      : indexed;

    if (sortMode === 'default') {
      return [...filtered]
        .sort((a, b) => {
          const pa = a.item.pinned ? 1 : 0;
          const pb = b.item.pinned ? 1 : 0;
          if (pa !== pb) return pb - pa;
          return a.originalIndex - b.originalIndex;
        })
        .map(({ item }) => item);
    }

    const now = new Date(nowMs);
    const sorted = [...filtered].sort((a, b) => {
      const pa = a.item.pinned ? 1 : 0;
      const pb = b.item.pinned ? 1 : 0;
      if (pa !== pb) return pb - pa;
      if (sortMode === 'newest' || sortMode === 'oldest') {
        const ta = getCountdownCreatedOrder(a.item, a.originalIndex);
        const tb = getCountdownCreatedOrder(b.item, b.originalIndex);
        return sortMode === 'newest' ? tb - ta : ta - tb;
      }
      if (sortMode === 'title') {
        return (a.item.title || t.countdownDefaultDateTitle).localeCompare(
          b.item.title || t.countdownDefaultDateTitle,
          lang
        );
      }
      const effA =
        resolveEffectiveCountdownDate(a.item.targetDate, a.item.repeat, now) || a.item.targetDate;
      const effB =
        resolveEffectiveCountdownDate(b.item.targetDate, b.item.repeat, now) || b.item.targetDate;
      const diffA = computeDaysDiff(effA, now);
      const diffB = computeDaysDiff(effB, now);
      if (sortMode === 'soonest') {
        const futureA = diffA >= 0 ? 0 : 1;
        const futureB = diffB >= 0 ? 0 : 1;
        if (futureA !== futureB) return futureA - futureB;
        return futureA === 0 ? diffA - diffB : diffB - diffA;
      }
      return diffB - diffA;
    });

    return sorted.map(({ item }) => item);
  }, [dateItems, searchQuery, sortMode, nowMs, lang, t.countdownDefaultDateTitle]);

  if (!open || isDormantMinimized) return null;

  const selectedIndex =
    dateItems.length > 0
      ? Math.max(0, dateItems.findIndex((item) => item.id === selectedDateId))
      : -1;
  const activeDateItem: CountdownDateItem | undefined =
    selectedIndex >= 0 ? dateItems[selectedIndex] : undefined;
  const accent =
    effectiveMode === 'date'
      ? activeDateItem?.accentColor || data?.accentColor || COUNTDOWN_COLORS[0]
      : data?.accentColor || COUNTDOWN_COLORS[0];

  const totalSec = Math.max(60, data?.durationSec ?? 1500);
  const remainingSec = data ? getEffectiveRemainingSec(data, nowMs) : totalSec;
  const nowDate = new Date(nowMs);
  const rawTargetStr = activeDateItem?.targetDate || getOffsetDateString(30);
  const targetStr =
    resolveEffectiveCountdownDate(rawTargetStr, activeDateItem?.repeat, nowDate) || rawTargetStr;
  const isLeapDayAnchor = rawTargetStr.endsWith('-02-29');
  const diffDays = computeDaysDiff(targetStr, nowDate);
  const yearInfo = computeYearProgress(targetStr);
  const elapsedProgress =
    totalSec > 0
      ? isRunning && typeof data?.endTime === 'number'
        ? Math.max(0, Math.min(1, 1 - (data.endTime - nowMs) / (totalSec * 1000)))
        : Math.max(0, Math.min(1, 1 - remainingSec / totalSec))
      : 1;

  const flatControlPillClass = systemDark
    ? 'bg-[#2c2c2e] hover:bg-[#3a3a3c] text-white/92 ring-1 ring-inset ring-white/[0.10] shadow-[0_2px_8px_rgba(0,0,0,0.3)]'
    : 'bg-white hover:bg-[#f5f5f5] text-[#1c1c1e] ring-1 ring-inset ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.06),0_0.5px_1.5px_rgba(0,0,0,0.04)]';

  const flatGroupTrackClass = systemDark
    ? 'bg-[#2c2c2e] text-white/92 ring-1 ring-inset ring-white/[0.10] shadow-[0_2px_8px_rgba(0,0,0,0.3)]'
    : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.06),0_0.5px_1.5px_rgba(0,0,0,0.04)]';

  const borderClass = systemDark ? 'border-white/[0.09]' : 'border-black/[0.075]';
  const sidebarBgClass = systemDark ? 'bg-[#242426]' : 'bg-[#f2f2f7]';
  const cardBgClass = systemDark ? 'bg-white/[0.055]' : 'bg-[#f2f2f7]';
  const mutedTextClass = systemDark ? 'text-white/46' : 'text-[#8e8e93]';
  const secondaryTextClass = systemDark ? 'text-white/72' : 'text-[#3a3a3c]';
  const selectedRowClass = systemDark ? 'bg-[#0a84ff]/22' : 'bg-[#007aff]/11';
  const accentBlueClass = systemDark ? 'bg-[#0a84ff]' : 'bg-[#007aff]';
  const heroBg = HERO_GRADIENTS[accent] || accent;

  const updateActiveDateItem = (patch: Partial<CountdownDateItem>) => {
    if (!activeDateItem) return;
    updateCountdownItem(activeDateItem.id, patch);
  };

  const handleOpenCreateModal = () => {
    const nextColor = COUNTDOWN_COLORS[dateItems.length % COUNTDOWN_COLORS.length];
    setDraftTitle('');
    setDraftDate(getOffsetDateString(30));
    setDraftRepeat('none');
    setDraftColor(nextColor);
    setCreateOpen(true);
    window.setTimeout(() => draftTitleInputRef.current?.focus(), 30);
  };

  const handleConfirmCreate = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      draftTitleInputRef.current?.focus();
      return;
    }
    const createdId = addCountdownItem({
      title: trimmed,
      targetDate: draftDate || getOffsetDateString(30),
      accentColor: draftColor,
      repeat: draftRepeat,
    });
    if (createdId) {
      setSelectedDateId(createdId);
    }
    setSearchQuery('');
    setSearchOpen(false);
    setCreateOpen(false);
  };

  const handleDeleteDateItem = (id: string) => {
    const remaining = dateItems.filter((item) => item.id !== id);
    removeCountdownItem(id);
    setSelectedMultiIds((prev) => prev.filter((itemId) => itemId !== id));
    if (activeDateItem?.id === id) {
      setSelectedDateId(remaining[0]?.id ?? null);
    }
  };

  const handleTogglePinDate = (id: string) => {
    const target = dateItems.find((item) => item.id === id);
    if (!target) return;
    const nextPinned = !target.pinned;
    updateCountdownItem(id, { pinned: nextPinned });
    if (nextPinned) {
      const orderedIds = [
        id,
        ...dateItems.filter((item) => item.id !== id).map((item) => item.id),
      ];
      reorderCountdownItems(orderedIds);
    }
    setSelectedDateId(id);
  };

  const handleAddPinnedWidgetToDesktop = (
    item: CountdownDateItem,
    w: number,
    h: number
  ) => {
    addItemToActiveScreen(
      {
        type: 'countdown',
        mode: 'date',
        title: item.title || t.countdownDefaultDateTitle,
        targetDate: item.targetDate || getOffsetDateString(30),
        accentColor: item.accentColor || COUNTDOWN_COLORS[0],
        repeat: item.repeat === 'yearly' ? 'yearly' : 'none',
        pinnedDateId: item.id,
      },
      w,
      h
    );
    showToast({
      message: t.countdownAddedToDesktop.replace(
        '{title}',
        item.title || t.countdownDefaultDateTitle
      ),
      variant: 'success',
    });
  };

  const canDetachCountdownToWidget = (itemId: string): boolean => {
    let alreadyPinned = false;
    let hasSharedCarousel = false;

    for (const screen of screens) {
      for (const layoutItem of screen.layout) {
        const candidates =
          layoutItem.data.type === 'countdown'
            ? [layoutItem.data]
            : layoutItem.data.type === 'stack'
            ? layoutItem.data.items.filter(
                (child): child is CountdownWidgetData => child.type === 'countdown'
              )
            : [];
        for (const cw of candidates) {
          if (cw.mode !== 'date') continue;
          if (cw.pinnedDateId === itemId) {
            alreadyPinned = true;
            continue;
          }
          if (cw.pinnedDateId) continue;
          const excluded = Array.isArray(cw.excludedDateIds) ? cw.excludedDateIds : [];
          if (excluded.includes(itemId)) continue;
          const visibleCount = dateItems.filter((d) => !excluded.includes(d.id)).length;
          if (visibleCount >= 2) {
            hasSharedCarousel = true;
          }
        }
      }
    }

    return !alreadyPinned && hasSharedCarousel;
  };

  const handleDetachCountdownToWidget = (item: CountdownDateItem) => {
    for (const screen of screens) {
      let stackChanged = false;
      const nextLayout = screen.layout.map((layoutItem) => {
        if (layoutItem.data.type === 'countdown') {
          if (layoutItem.data.mode !== 'date' || layoutItem.data.pinnedDateId) {
            return layoutItem;
          }
          const prevExcluded = Array.isArray(layoutItem.data.excludedDateIds)
            ? layoutItem.data.excludedDateIds
            : [];
          if (!prevExcluded.includes(item.id)) {
            updateScreenItem(screen.id, layoutItem.id, {
              excludedDateIds: [...prevExcluded, item.id],
            });
          }
          return layoutItem;
        }
        if (layoutItem.data.type === 'stack') {
          let itemChanged = false;
          const nextItems = layoutItem.data.items.map((child) => {
            if (child.type !== 'countdown' || child.mode !== 'date' || child.pinnedDateId) {
              return child;
            }
            const prevExcluded = Array.isArray(child.excludedDateIds)
              ? child.excludedDateIds
              : [];
            if (prevExcluded.includes(item.id)) return child;
            itemChanged = true;
            return { ...child, excludedDateIds: [...prevExcluded, item.id] };
          });
          if (itemChanged) {
            stackChanged = true;
            return { ...layoutItem, data: { ...layoutItem.data, items: nextItems } };
          }
        }
        return layoutItem;
      });
      if (stackChanged) {
        commitGridLayout(screen.id, nextLayout);
      }
    }

    addItemToActiveScreen(
      {
        type: 'countdown',
        mode: 'date',
        title: item.title || t.countdownDefaultDateTitle,
        targetDate: item.targetDate || getOffsetDateString(30),
        accentColor: item.accentColor || COUNTDOWN_COLORS[0],
        repeat: item.repeat === 'yearly' ? 'yearly' : 'none',
        pinnedDateId: item.id,
      },
      2,
      2
    );
    showToast({
      message: t.countdownDetachedToWidget.replace(
        '{title}',
        item.title || t.countdownDefaultDateTitle
      ),
      variant: 'success',
    });
  };

  const handleToggleMultiSelectItem = (id: string) => {
    setSelectedMultiIds((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllMulti = () => {
    const visibleIds = filteredDateItems.map((item) => item.id);
    if (visibleIds.length === 0) return;
    const allSelected = visibleIds.every((id) => selectedMultiIds.includes(id));
    if (allSelected) {
      setSelectedMultiIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedMultiIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const isAllVisibleSelected =
    filteredDateItems.length > 0 &&
    filteredDateItems.every((item) => selectedMultiIds.includes(item.id));

  const handleExitMultiSelect = () => {
    setMultiSelectMode(false);
    setSelectedMultiIds([]);
  };

  const handleMergeSelectedToCarousel = () => {
    const validSelected = dateItems.filter((item) => selectedMultiIds.includes(item.id));
    if (validSelected.length < 2) return;
    const selectedSet = new Set(validSelected.map((item) => item.id));
    const excludedDateIds = dateItems
      .filter((item) => !selectedSet.has(item.id))
      .map((item) => item.id);
    const primary = validSelected[0];

    addItemToActiveScreen(
      {
        type: 'countdown',
        mode: 'date',
        title: primary.title || t.countdownDefaultDateTitle,
        targetDate: primary.targetDate || getOffsetDateString(30),
        accentColor: primary.accentColor || COUNTDOWN_COLORS[0],
        repeat: primary.repeat === 'yearly' ? 'yearly' : 'none',
        autoCarousel: true,
        ...(excludedDateIds.length > 0 ? { excludedDateIds } : {}),
      },
      2,
      2
    );
    handleExitMultiSelect();
    showToast({
      message: t.countdownMergedToCarousel.replace('{count}', String(validSelected.length)),
      variant: 'success',
    });
  };

  const contextMenuItem = contextMenu
    ? dateItems.find((d) => d.id === contextMenu.itemId)
    : undefined;
  const contextMenuEntries: ContextMenuEntry[] = contextMenuItem
    ? [
        {
          key: 'pin-toggle',
          label: contextMenuItem.pinned ? t.countdownUnpin : t.countdownPinFirst,
          onClick: () => handleTogglePinDate(contextMenuItem.id),
        },
        ...(canDetachCountdownToWidget(contextMenuItem.id)
          ? [
              {
                key: 'detach-widget',
                label: t.countdownDetachToWidget,
                onClick: () => handleDetachCountdownToWidget(contextMenuItem),
              },
            ]
          : []),
        ...(dateItems.length >= 2
          ? [
              {
                key: 'select-item',
                label: t.countdownSelectItem,
                onClick: () => {
                  setMultiSelectMode(true);
                  setSelectedMultiIds([contextMenuItem.id]);
                },
              },
            ]
          : []),
        {
          key: 'add-desktop-2x2',
          label: t.countdownAddToDesktopSmall,
          onClick: () => handleAddPinnedWidgetToDesktop(contextMenuItem, 2, 2),
        },
        {
          key: 'add-desktop-4x2',
          label: t.countdownAddToDesktopMedium,
          onClick: () => handleAddPinnedWidgetToDesktop(contextMenuItem, 4, 2),
        },
        { key: 'sep-delete', separator: true },
        {
          key: 'delete',
          label: t.countdownDeleteDate,
          danger: true,
          onClick: () => handleDeleteDateItem(contextMenuItem.id),
        },
      ]
    : [];

  const switchMode = (nextMode: CountdownMode) => {
    if (!hasWidget || nextMode === effectiveMode) return;
    setActiveTab(nextMode);
  };

  const handleSetDesktopMode = (targetMode: CountdownMode) => {
    if (!data || !onUpdate || targetMode === desktopMode) return;
    if (targetMode === 'date') {
      onUpdate({
        mode: 'date',
        title: data.title === t.countdownDefaultTimerTitle ? t.countdownDefaultDateTitle : data.title,
        targetDate: data.targetDate || getOffsetDateString(30),
        status: 'idle',
        endTime: null,
      });
    } else {
      const dur = data.durationSec ?? 1500;
      onUpdate({
        mode: 'timer',
        title: data.title === t.countdownDefaultDateTitle ? t.countdownDefaultTimerTitle : data.title,
        durationSec: dur,
        remainingSec: dur,
        status: 'idle',
        endTime: null,
      });
    }
  };

  const applyTimerMinutes = (minutes: number, color?: string) => {
    if (!onUpdate) return;
    const safeMin = Math.max(1, Math.min(180, Math.round(minutes)));
    const sec = safeMin * 60;
    onUpdate({
      durationSec: sec,
      remainingSec: sec,
      status: 'idle',
      endTime: null,
      ...(color ? { accentColor: color } : {}),
    });
  };

  const handleToggleTimer = () => {
    if (!onUpdate) return;
    if (isRunning) {
      onUpdate({ status: 'paused', remainingSec, endTime: null });
    } else {
      const baseSec = remainingSec > 0 ? remainingSec : totalSec;
      onUpdate({
        status: 'running',
        remainingSec: baseSec,
        endTime: Date.now() + baseSec * 1000,
      });
    }
  };

  const handleResetTimer = () => {
    if (!onUpdate) return;
    onUpdate({ status: 'idle', remainingSec: totalSec, endTime: null });
  };

  const dateMetaParts = [targetStr];
  if (activeDateItem?.repeat === 'yearly') dateMetaParts.push(t.countdownRepeatYearly);
  if (activeDateItem?.pinned) {
    dateMetaParts.push(t.countdownPinned);
  }

  return (
    <div
      ref={backdropRef}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c1e]/34 backdrop-blur-[8px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''} ${genieBackdropClassName}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`flex will-change-transform ${genieDialogClassName} ${
          fullscreen
            ? 'h-screen w-screen'
            : `${MAC_APP_WINDOW_SIZE_CLASS} drop-shadow-[0_24px_64px_rgba(0,0,0,0.34)]`
        }`}
      >
        <div
          ref={surfaceRef}
          data-theme={systemDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`relative flex min-h-0 flex-1 overflow-hidden ${
            systemDark
              ? 'bg-[#1c1c1e] text-white/94 ring-1 ring-inset ring-white/[0.14]'
              : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.08]'
          } ${fullscreen ? 'rounded-none' : 'rounded-[3vmin]'}`}
        >
          <MacWindowCornerControls
            positionClass="left-4 top-[22px]"
            variant={systemDark ? 'dark' : 'light'}
            onClose={requestClose}
            onMinimize={handleMinimizeClick}
            onToggleFullscreen={() => setFullscreen((v) => !v)}
            fullscreen={fullscreen}
          />

          <CollapsibleSidebar
            open={sidebarOpen}
            widthClass="w-[248px]"
            className={`${sidebarBgClass} ${sidebarOpen ? borderClass : ''}`}
          >
              <div className="flex h-[56px] shrink-0 items-center justify-end px-3 pt-1 select-none">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  aria-label={t.countdownHideSidebar}
                  title={t.countdownHideSidebar}
                  className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${flatControlPillClass}`}
                >
                  <PanelLeft className="h-[14px] w-[14px]" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-2.5 pt-1 pb-2.5 space-y-1">
                {effectiveMode === 'date' ? (
                  <>
                    <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5">
                      <span className={`text-[11px] font-semibold ${mutedTextClass}`}>
                        {t.countdownSortLabel}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {dateItems.length >= 2 && !multiSelectMode && (
                          <button
                            type="button"
                            onClick={() => {
                              setMultiSelectMode(true);
                              setSelectedMultiIds(
                                activeDateItem ? [activeDateItem.id] : []
                              );
                            }}
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                              systemDark
                                ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                                : 'bg-black/[0.05] text-[#3a3a3c] hover:bg-black/[0.09]'
                            }`}
                          >
                            {t.countdownMultiSelect}
                          </button>
                        )}
                        <MacSelect<CountdownDateSortMode>
                          value={sortMode}
                          onChange={setSortMode}
                          dark={systemDark}
                          size="xs"
                          ariaLabel={t.countdownSortAriaLabel}
                          options={[
                            { value: 'default', label: t.countdownSortDefault },
                            { value: 'soonest', label: t.countdownSortSoonest },
                            { value: 'latest', label: t.countdownSortLatest },
                            { value: 'newest', label: t.countdownSortNewest },
                            { value: 'oldest', label: t.countdownSortOldest },
                            { value: 'title', label: t.countdownSortTitle },
                          ]}
                        />
                      </div>
                    </div>
                    {filteredDateItems.length === 0 ? (
                      <div className={`py-10 text-center text-[12px] ${mutedTextClass}`}>
                        {t.countdownNoMatchingDates}
                      </div>
                    ) : (
                      filteredDateItems.map((item) => {
                      const realIdx = dateItems.findIndex((d) => d.id === item.id);
                      const isMultiChecked = selectedMultiIds.includes(item.id);
                      const selected = multiSelectMode
                        ? isMultiChecked
                        : realIdx === selectedIndex;
                      const itemEffectiveDate =
                        resolveEffectiveCountdownDate(item.targetDate, item.repeat, nowDate) ||
                        item.targetDate;
                      const itemDiff = computeDaysDiff(itemEffectiveDate, nowDate);
                      const itemColor = item.accentColor || COUNTDOWN_COLORS[0];
                      const badge =
                        itemDiff === 0
                          ? t.countdownToday
                          : `${Math.abs(itemDiff)} ${itemDiff > 0 ? t.countdownDaysLeftShort : t.countdownDaysAgoShort}`;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            if (multiSelectMode) {
                              handleToggleMultiSelectItem(item.id);
                            } else {
                              setSelectedDateId(item.id);
                            }
                          }}
                          onContextMenu={(e) => {
                            if (multiSelectMode) return;
                            e.preventDefault();
                            e.stopPropagation();
                            setContextMenu({
                              itemId: item.id,
                              x: e.clientX,
                              y: e.clientY,
                            });
                          }}
                          className={`w-full rounded-[11px] px-3 py-2.5 text-left transition cursor-pointer ${
                            selected
                              ? selectedRowClass
                              : systemDark
                              ? 'hover:bg-white/[0.055]'
                              : 'hover:bg-black/[0.04]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              {multiSelectMode && (
                                <span
                                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition ${
                                    isMultiChecked
                                      ? `${accentBlueClass} border-transparent text-white`
                                      : systemDark
                                      ? 'border-white/30 bg-white/[0.04]'
                                      : 'border-black/20 bg-white'
                                  }`}
                                >
                                  {isMultiChecked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                                </span>
                              )}
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: itemColor }}
                              />
                              <span className="truncate text-[13px] font-semibold">
                                {item.title || t.countdownDefaultDateTitle}
                              </span>
                            </div>
                            <span
                              className={`shrink-0 text-[11.5px] font-semibold tabular-nums ${
                                selected ? '' : secondaryTextClass
                              }`}
                              style={selected ? { color: itemColor } : undefined}
                            >
                              {badge}
                            </span>
                          </div>
                          <div
                            className={`mt-1 flex items-center justify-between ${
                              multiSelectMode ? 'pl-[42px]' : 'pl-[18px]'
                            } text-[11px] tabular-nums ${mutedTextClass}`}
                          >
                            <span>{itemEffectiveDate}</span>
                            <span>
                              {item.pinned
                                ? t.countdownPinned
                                : item.repeat === 'yearly'
                                ? t.countdownYearly
                                : ''}
                            </span>
                          </div>
                        </button>
                      );
                    })
                    )}
                  </>
                ) : (
                  <>
                    <div className={`px-2.5 pb-1 text-[11px] font-semibold ${mutedTextClass}`}>
                      {t.countdownPresetsTitle}
                    </div>
                    {TIMER_PRESETS.map((preset) => {
                      const active = totalSec === preset.min * 60;
                      return (
                        <button
                          key={preset.min}
                          type="button"
                          onClick={() => applyTimerMinutes(preset.min)}
                          className={`w-full rounded-[11px] px-3 py-2.5 text-left transition cursor-pointer ${
                            active
                              ? selectedRowClass
                              : systemDark
                              ? 'hover:bg-white/[0.055]'
                              : 'hover:bg-black/[0.04]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: active ? accent : preset.color }}
                              />
                              <span className="truncate text-[13px] font-semibold">
                                {preset.min} {t.countdownMinutes}
                              </span>
                            </div>
                            {active && (
                              <span
                                className="shrink-0 text-[11px] font-semibold"
                                style={{ color: accent }}
                              >
                                {t.countdownActiveBadge}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </>
                )}
              </div>

              <div className={`border-t px-3.5 py-2.5 shrink-0 ${borderClass}`}>
                {effectiveMode === 'date' ? (
                  multiSelectMode ? (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={handleToggleSelectAllMulti}
                          className={`rounded-[9px] py-1.5 text-[12px] font-semibold transition cursor-pointer ${
                            systemDark
                              ? 'bg-[#0a84ff]/20 text-[#64a8ff] hover:bg-[#0a84ff]/28'
                              : 'bg-[#007aff]/12 text-[#007aff] hover:bg-[#007aff]/18'
                          }`}
                        >
                          {isAllVisibleSelected
                            ? t.countdownDeselectAll
                            : t.countdownSelectAll}
                        </button>
                        <button
                          type="button"
                          onClick={handleExitMultiSelect}
                          className={`rounded-[9px] py-1.5 text-[12px] font-semibold transition cursor-pointer ${
                            systemDark
                              ? 'bg-white/[0.08] text-white/82 hover:bg-white/[0.14]'
                              : 'bg-black/[0.06] text-[#3a3a3c] hover:bg-black/[0.1]'
                          }`}
                        >
                          {t.countdownMultiSelectCancel}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={selectedMultiIds.length < 2}
                        onClick={handleMergeSelectedToCarousel}
                        className={`w-full rounded-[9px] py-1.5 text-[12px] font-semibold transition ${
                          selectedMultiIds.length >= 2
                            ? `${accentBlueClass} text-white hover:opacity-92 cursor-pointer`
                            : systemDark
                            ? 'bg-white/[0.08] text-white/35 cursor-not-allowed'
                            : 'bg-black/[0.06] text-black/30 cursor-not-allowed'
                        }`}
                      >
                        {t.countdownMergeToCarousel}
                      </button>
                    </div>
                  ) : hasWidget && data && onUpdate && dateItems.length > 1 ? (
                    <div className="space-y-2 text-[11.5px]">
                      <div className="flex items-center justify-between">
                        <span className={`font-medium ${secondaryTextClass}`}>
                          {t.countdownAutoCarousel}
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-label={t.countdownAutoCarousel}
                          aria-checked={Boolean(data.autoCarousel)}
                          onClick={() => onUpdate({ autoCarousel: !data.autoCarousel })}
                          className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full p-[2px] transition-colors cursor-pointer ${
                            data.autoCarousel
                              ? accentBlueClass
                              : systemDark
                              ? 'bg-white/20'
                              : 'bg-black/15'
                          }`}
                        >
                          <span
                            className={`h-[14px] w-[14px] rounded-full bg-white shadow transition-transform duration-150 ${
                              data.autoCarousel ? 'translate-x-[14px]' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                      {data.autoCarousel && (
                        <div className="flex items-center gap-1">
                          {COUNTDOWN_CAROUSEL_INTERVALS.map((sec) => {
                            const currentSec = resolveCountdownCarouselIntervalSec(
                              data.carouselIntervalSec
                            );
                            const active = currentSec === sec;
                            return (
                              <button
                                key={sec}
                                type="button"
                                onClick={() => onUpdate({ carouselIntervalSec: sec })}
                                className={`flex-1 rounded-full py-0.5 text-[11px] font-medium tabular-nums transition cursor-pointer ${
                                  active
                                    ? `${accentBlueClass} text-white`
                                    : systemDark
                                    ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                                    : 'bg-black/[0.05] text-[#3a3a3c] hover:bg-black/[0.09]'
                                }`}
                              >
                                {t.countdownCarouselSeconds.replace('{sec}', String(sec))}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className={`text-[11.5px] ${mutedTextClass}`}>
                      {t.countdownDatesCount.replace('{count}', String(dateItems.length))}
                    </div>
                  )
                ) : (
                  <div className={`flex items-center justify-between text-[11.5px] ${mutedTextClass}`}>
                    <span>{t.countdownStatusLabel}</span>
                    <span className={`font-medium ${secondaryTextClass}`}>
                      {isRunning
                        ? t.countdownStatusRunning
                        : data?.status === 'paused'
                        ? t.countdownStatusPaused
                        : t.countdownStatusReady}
                    </span>
                  </div>
                )}
              </div>
          </CollapsibleSidebar>

          <div className="relative flex min-w-0 flex-1 flex-col">
            <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 pt-[14px] pb-1 shrink-0 select-none">
              <div className="flex items-center gap-2">
                <div
                  inert={sidebarOpen}
                  className={`flex shrink-0 items-center justify-end overflow-hidden transition-[width,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    sidebarOpen
                      ? 'w-0 pl-0 opacity-0 pointer-events-none -mr-2'
                      : 'w-[100px] pl-[64px] opacity-100 pointer-events-auto mr-0'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setSidebarOpen(true);
                    }}
                    aria-label={t.countdownShowSidebar}
                    title={t.countdownShowSidebar}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${flatControlPillClass}`}
                  >
                    <PanelLeft className="h-[15px] w-[15px]" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleOpenCreateModal}
                  aria-label={t.countdownAddDate}
                  title={t.countdownAddDate}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-[opacity,background-color,transform] duration-200 active:scale-95 cursor-pointer ${flatControlPillClass} ${
                    effectiveMode === 'date' ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                >
                  <Plus className="h-4 w-4 stroke-[1.9]" />
                </button>
              </div>

              <div
                role="tablist"
                className={`relative grid grid-cols-2 items-center rounded-full p-[3px] ${flatGroupTrackClass}`}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 'calc((100% - 6px) / 2)',
                    transform: `translateX(${effectiveMode === 'date' ? 0 : 100}%)`,
                  }}
                  className={`pointer-events-none absolute left-[3px] top-[3px] bottom-[3px] rounded-full transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    systemDark
                      ? 'bg-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : 'bg-black/[0.068] shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]'
                  }`}
                />
                {(
                  [
                    { id: 'date', label: t.countdownDateMode },
                    { id: 'timer', label: t.countdownTimerMode },
                  ] as const
                ).map((tab) => {
                  const active = effectiveMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => switchMode(tab.id)}
                      className={`relative z-10 h-[30px] min-w-[78px] rounded-full px-4 text-[12.5px] transition-colors cursor-pointer ${
                        active
                          ? systemDark
                            ? 'text-white font-semibold'
                            : 'text-[#1c1c1e] font-semibold'
                          : systemDark
                          ? 'text-white/65 hover:text-white font-medium'
                          : 'text-[#3a3a3c] hover:text-[#1c1c1e] font-medium'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-end">
                <div
                  className={`relative flex h-9 items-center overflow-hidden rounded-full transition-[width,padding,opacity] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${flatControlPillClass} ${
                    effectiveMode === 'date' ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  } ${searchOpen && effectiveMode === 'date' ? 'w-[180px] pl-3 pr-2' : 'w-9 px-0'}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!searchOpen) {
                        setSearchOpen(true);
                        window.setTimeout(() => searchInputRef.current?.focus(), 40);
                      } else {
                        searchInputRef.current?.focus();
                      }
                    }}
                    aria-label={t.countdownSearchPlaceholder}
                    title={t.countdownSearchPlaceholder}
                    className={`flex h-9 shrink-0 items-center justify-center transition-[width,opacity] duration-200 cursor-pointer ${
                      searchOpen ? 'w-4 opacity-60' : 'w-9 opacity-100'
                    }`}
                  >
                    <Search className="h-3.5 w-3.5 stroke-[2]" />
                  </button>
                  {searchOpen && (
                    <div className="flex min-w-0 flex-1 items-center gap-1 pl-1.5">
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={t.countdownSearchPlaceholder}
                        className="w-full min-w-0 bg-transparent text-[12px] outline-none placeholder:opacity-50"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSearchOpen(false);
                        }}
                        aria-label={t.close}
                        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full opacity-60 hover:opacity-100 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </header>

            <div className="flex items-center justify-between gap-3 px-6 pt-2 pb-1 shrink-0 select-none">
              <div className="flex items-baseline gap-2">
                <h1 className="text-[26px] font-bold tracking-[-0.02em] leading-none">
                  {effectiveMode === 'date' ? t.countdownDateMode : t.countdownTimerMode}
                </h1>
                <span className={`text-[22px] font-light tracking-[-0.015em] leading-none tabular-nums ${mutedTextClass}`}>
                  {effectiveMode === 'date'
                    ? t.countdownDatesCount.replace('{count}', String(filteredDateItems.length))
                    : isRunning
                    ? t.countdownStatusRunning
                    : `${Math.round(totalSec / 60)} ${t.countdownMinutes}`}
                </span>
              </div>
              {hasWidget && (
                effectiveMode !== desktopMode ? (
                  <button
                    type="button"
                    onClick={() => handleSetDesktopMode(effectiveMode)}
                    className={`rounded-full px-3 py-1 text-[11.5px] font-medium transition active:scale-[0.97] cursor-pointer ${flatControlPillClass}`}
                  >
                    {t.countdownShowOnDesktop}
                  </button>
                ) : (
                  <span className={`text-[11.5px] font-medium ${mutedTextClass}`}>
                    {t.countdownActiveOnDesktop}
                  </span>
                )
              )}
            </div>

            <main className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-4">
              {effectiveMode === 'date' ? (
                !activeDateItem ? (
                  <div className="mx-auto my-auto flex flex-col items-center gap-4 text-center">
                    <div className={`text-[14px] font-medium ${mutedTextClass}`}>
                      {t.countdownNoMatchingDates}
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenCreateModal}
                      className={`inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-[13px] font-semibold text-white transition active:scale-[0.97] cursor-pointer ${accentBlueClass}`}
                    >
                      <Plus className="h-4 w-4" />
                      <span>{t.countdownAddDate}</span>
                    </button>
                  </div>
                ) : (
                <div className="mx-auto my-auto w-full max-w-[490px] space-y-5">
                  <div
                    className="rounded-[18px] px-6 py-6 text-white"
                    style={{
                      background: heroBg,
                      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22), 0 1px 2px rgba(0,0,0,0.08)',
                    }}
                  >
                    <div className="flex items-end justify-between gap-4">
                      <div className="min-w-0 space-y-1.5 pb-1">
                        <div className="truncate text-[18px] font-semibold tracking-[-0.015em] leading-snug">
                          {activeDateItem.title || t.countdownDefaultDateTitle}
                        </div>
                        <div className="text-[12.5px] font-normal text-white/82 tabular-nums">
                          {dateMetaParts.join(' · ')}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-baseline gap-1.5">
                        {diffDays === 0 ? (
                          <span
                            className="text-[40px] font-semibold leading-none tracking-[-0.02em]"
                            style={{ fontFamily: MAC_ROUNDED_FONT }}
                          >
                            {t.countdownToday}
                          </span>
                        ) : (
                          <>
                            <span
                              className="text-[60px] font-semibold leading-[0.9] tabular-nums tracking-[-0.04em]"
                              style={{ fontFamily: MAC_ROUNDED_FONT }}
                            >
                              {Math.abs(diffDays)}
                            </span>
                            <span className="text-[14px] font-medium text-white/88">
                              {diffDays > 0 ? t.countdownDaysLeft : t.countdownDaysPassed}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="mt-5 flex items-center gap-3 border-t border-white/18 pt-3.5 text-[11px] font-medium text-white/78 tabular-nums">
                      <span className="shrink-0">
                        {t.countdownYearProgressLabel.replace('{year}', String(yearInfo.year))}
                      </span>
                      <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/24">
                        <div
                          className="h-full rounded-full bg-white/92"
                          style={{ width: `${yearInfo.pct}%` }}
                        />
                      </div>
                      <span className="shrink-0">
                        {t.countdownDayOfYearLabel.replace('{day}', String(yearInfo.dayOfYear))}
                      </span>
                    </div>
                  </div>

                  <div className={`rounded-[15px] border divide-y ${cardBgClass} ${borderClass}`}>
                    <div className={`flex items-center justify-between gap-4 px-4 py-3 ${borderClass}`}>
                      <label className={`shrink-0 text-[13px] font-medium ${secondaryTextClass}`}>
                        {t.title}
                      </label>
                      <input
                        type="text"
                        value={activeDateItem.title}
                        onChange={(e) => updateActiveDateItem({ title: e.target.value })}
                        placeholder={t.countdownDefaultDateTitle}
                        className={`w-full max-w-[260px] px-2.5 py-1 text-right text-[13px] ${macFieldClass(systemDark)}`}
                      />
                    </div>

                    <div className={`space-y-2 px-4 py-3 ${borderClass}`}>
                      <div className="flex items-center justify-between gap-4">
                        <label className={`shrink-0 text-[13px] font-medium ${secondaryTextClass}`}>
                          {t.countdownTargetDate}
                        </label>
                        <MacDatePicker
                          value={rawTargetStr}
                          onChange={(next) => {
                            if (next) updateActiveDateItem({ targetDate: next });
                          }}
                          dark={systemDark}
                          size="sm"
                          variant="bordered"
                          ariaLabel={t.countdownTargetDate}
                        />
                      </div>
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {[
                          { label: t.countdownIn7Days, value: getOffsetDateString(7) },
                          { label: t.countdownIn30Days, value: getOffsetDateString(30) },
                          { label: t.countdownYearEnd, value: getYearEndDateString() },
                        ].map((preset) => {
                          const active = rawTargetStr === preset.value;
                          return (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => updateActiveDateItem({ targetDate: preset.value })}
                              className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition active:scale-[0.97] cursor-pointer ${
                                active
                                  ? `${accentBlueClass} text-white`
                                  : systemDark
                                  ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                                  : 'bg-black/[0.05] text-[#3a3a3c] hover:bg-black/[0.09]'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className={`px-4 py-3 ${borderClass}`}>
                      <div className="flex items-center justify-between gap-4">
                        <span className={`text-[13px] font-medium ${secondaryTextClass}`}>
                          {t.countdownRepeat}
                        </span>
                        <div className={`relative grid grid-cols-2 rounded-full p-[2.5px] text-[12px] ${flatGroupTrackClass}`}>
                          <span
                            aria-hidden="true"
                            style={{
                              width: 'calc((100% - 5px) / 2)',
                              transform: `translateX(${activeDateItem.repeat === 'yearly' ? 100 : 0}%)`,
                            }}
                            className={`pointer-events-none absolute top-[2.5px] bottom-[2.5px] left-[2.5px] rounded-full transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                              systemDark ? 'bg-white/[0.16]' : 'bg-black/[0.068]'
                            }`}
                          />
                          {(
                            [
                              { id: 'none', label: t.countdownRepeatNone },
                              { id: 'yearly', label: t.countdownRepeatYearly },
                            ] as Array<{ id: CountdownRepeat; label: string }>
                          ).map((opt) => {
                            const active = (activeDateItem.repeat ?? 'none') === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateActiveDateItem({ repeat: opt.id })}
                                className={`relative z-10 inline-flex items-center justify-center gap-1 rounded-full px-3 py-0.5 font-medium transition-colors cursor-pointer ${
                                  active
                                    ? systemDark
                                      ? 'text-white'
                                      : 'text-[#1c1c1e]'
                                    : mutedTextClass
                                }`}
                              >
                                {opt.id === 'yearly' && <Repeat className="h-3 w-3" />}
                                <span>{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      {activeDateItem.repeat === 'yearly' && isLeapDayAnchor && (
                        <p className={`mt-1.5 text-right text-[11px] ${mutedTextClass}`}>
                          {t.countdownLeapDayHint}
                        </p>
                      )}
                    </div>

                    <div className={`flex items-center justify-between gap-4 px-4 py-3 ${borderClass}`}>
                      <span className={`text-[13px] font-medium ${secondaryTextClass}`}>
                        {t.countdownAccentColor}
                      </span>
                      <div className="flex items-center gap-2">
                        {COUNTDOWN_COLORS.map((color) => (
                          <button
                            key={color}
                            type="button"
                            onClick={() => updateActiveDateItem({ accentColor: color })}
                            aria-label={color}
                            className={`h-5 w-5 rounded-full transition active:scale-95 cursor-pointer ${
                              accent === color
                                ? systemDark
                                  ? 'scale-110 ring-2 ring-offset-2 ring-offset-[#242426]'
                                  : 'scale-110 ring-2 ring-offset-2 ring-offset-[#f2f2f7]'
                                : 'hover:scale-105'
                            }`}
                            style={{
                              backgroundColor: color,
                              ...(accent === color ? { boxShadow: `0 0 0 2px ${color}` } : {}),
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => handleTogglePinDate(activeDateItem.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-semibold transition cursor-pointer active:scale-[0.97] ${selectedRowClass} ${
                        systemDark ? 'text-[#64d2ff]' : 'text-[#007aff]'
                      }`}
                    >
                      <Pin className="h-3.5 w-3.5" />
                      <span>
                        {activeDateItem.pinned
                          ? t.countdownUnpin
                          : t.countdownPinFirst}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDateItem(activeDateItem.id)}
                      className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-medium text-[#ff3b30] transition hover:bg-[#ff3b30]/10 cursor-pointer active:scale-[0.97]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t.countdownDeleteDate}</span>
                    </button>
                  </div>
                </div>
                )
              ) : (
                <div className="mx-auto my-auto flex w-full max-w-[440px] flex-col items-center space-y-6">
                  <div className="flex flex-col items-center gap-4 pt-1">
                    <div
                      onClick={handleToggleTimer}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleToggleTimer();
                        }
                      }}
                      aria-label={isRunning ? t.countdownPause : t.countdownStart}
                      className="w-[236px] transition-transform duration-150 active:scale-[0.97] cursor-pointer"
                    >
                      <HourglassGraphic
                        elapsedProgress={elapsedProgress}
                        accentColor={accent}
                        trackColor={systemDark ? '#2c2c2e' : '#f0f1f4'}
                        cutoutColor={systemDark ? '#1c1c1e' : '#ffffff'}
                      />
                    </div>
                    <div className="flex flex-col items-center text-center gap-1">
                      <span
                        className="text-[50px] font-normal leading-none tabular-nums tracking-[0.01em]"
                        style={{ fontFamily: "'Unlock', Georgia, 'Times New Roman', serif" }}
                      >
                        {formatMMSS(remainingSec)}
                      </span>
                      <span className={`text-[12.5px] font-medium ${mutedTextClass}`}>
                        {data?.title || t.countdownDefaultTimerTitle}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleToggleTimer}
                      style={{ backgroundColor: accent }}
                      className="inline-flex items-center gap-1.5 rounded-full px-8 py-2.5 text-[13.5px] font-semibold text-white transition active:scale-[0.97] hover:opacity-92 cursor-pointer"
                    >
                      {isRunning ? (
                        <>
                          <Pause className="h-4 w-4 fill-current" />
                          <span>{t.countdownPause}</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4 fill-current" />
                          <span>{data?.status === 'paused' ? t.countdownResume : t.countdownStart}</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleResetTimer}
                      className={`inline-flex items-center gap-1.5 rounded-full px-6 py-2.5 text-[13.5px] font-medium transition active:scale-[0.97] cursor-pointer ${flatControlPillClass}`}
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>{t.countdownReset}</span>
                    </button>
                  </div>

                  <div className={`w-full rounded-[15px] border divide-y ${cardBgClass} ${borderClass}`}>
                    <div className={`flex items-center justify-between gap-2 px-4 py-3 ${borderClass}`}>
                      <span className={`shrink-0 text-[12.5px] font-medium ${secondaryTextClass}`}>
                        {t.countdownDuration}
                      </span>
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {TIMER_PRESETS.map((preset) => {
                          const active = totalSec === preset.min * 60;
                          return (
                            <button
                              key={preset.min}
                              type="button"
                              onClick={() => applyTimerMinutes(preset.min)}
                              className={`rounded-full px-3 py-1 text-[12px] font-medium tabular-nums transition active:scale-[0.97] cursor-pointer ${
                                active
                                  ? `${accentBlueClass} text-white`
                                  : systemDark
                                  ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                                  : 'bg-black/[0.05] text-[#3a3a3c] hover:bg-black/[0.09]'
                              }`}
                            >
                              {preset.min} {t.countdownMinutes}
                            </button>
                          );
                        })}
                        <form
                          className="inline-flex"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const parsed = Number(customMinutes);
                            if (!Number.isNaN(parsed) && parsed > 0) {
                              applyTimerMinutes(parsed);
                              setCustomMinutes('');
                            }
                          }}
                        >
                          <input
                            type="number"
                            min={1}
                            max={180}
                            value={customMinutes}
                            onChange={(e) => setCustomMinutes(e.target.value)}
                            placeholder={t.countdownCustomMinutes}
                            className={`w-[100px] rounded-full px-2.5 py-1 text-center text-[12px] ${macFieldClass(systemDark)}`}
                          />
                        </form>
                      </div>
                    </div>

                    <div className={`flex items-center justify-between gap-4 px-4 py-3 ${borderClass}`}>
                      <label className={`shrink-0 text-[12.5px] font-medium ${secondaryTextClass}`}>
                        {t.title}
                      </label>
                      <input
                        type="text"
                        value={data?.title ?? ''}
                        onChange={(e) => onUpdate?.({ title: e.target.value })}
                        placeholder={t.countdownDefaultTimerTitle}
                        className={`w-full max-w-[230px] px-2.5 py-1 text-right text-[12.5px] ${macFieldClass(systemDark)}`}
                      />
                    </div>

                    <div className={`flex items-center justify-between gap-4 px-4 py-3 ${borderClass}`}>
                      <span className={`text-[12.5px] font-medium ${secondaryTextClass}`}>
                        {t.countdownAccentColor}
                      </span>
                      <div className="flex items-center gap-2">
                        {COUNTDOWN_COLORS.map((color) => (
                          <button
                            key={color}
                            type="button"
                            onClick={() => onUpdate?.({ accentColor: color })}
                            aria-label={color}
                            className={`h-5 w-5 rounded-full transition active:scale-95 cursor-pointer ${
                              accent === color
                                ? systemDark
                                  ? 'scale-110 ring-2 ring-offset-2 ring-offset-[#242426]'
                                  : 'scale-110 ring-2 ring-offset-2 ring-offset-[#f2f2f7]'
                                : 'hover:scale-105'
                            }`}
                            style={{
                              backgroundColor: color,
                              ...(accent === color ? { boxShadow: `0 0 0 2px ${color}` } : {}),
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </main>
          </div>

          {createOpen && (
            <div
              className={`absolute inset-0 z-50 flex items-center justify-center p-4 ${
                systemDark ? 'bg-black/42' : 'bg-black/18'
              }`}
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setCreateOpen(false);
              }}
            >
              <form
                onSubmit={handleConfirmCreate}
                className={`w-full max-w-[360px] rounded-[18px] border p-5 shadow-[0_20px_54px_rgba(0,0,0,0.28)] space-y-4 ${
                  systemDark
                    ? 'border-white/[0.12] bg-[#2c2c2e] text-white/94'
                    : 'border-black/[0.08] bg-white text-[#1c1c1e]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-[15px] font-semibold tracking-[-0.01em]">
                    {t.countdownAddDate}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    aria-label={t.close}
                    className={`flex h-6 w-6 items-center justify-center rounded-full transition cursor-pointer ${
                      systemDark
                        ? 'text-white/55 hover:bg-white/10 hover:text-white'
                        : 'text-black/45 hover:bg-black/6 hover:text-black'
                    }`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className={`block text-[12px] font-medium ${secondaryTextClass}`}>
                      {t.title}
                    </label>
                    <input
                      ref={draftTitleInputRef}
                      type="text"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      placeholder={t.countdownTitleExamplePlaceholder}
                      className={`w-full px-3 py-2 text-[13px] ${macFieldClass(systemDark)}`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className={`block text-[12px] font-medium ${secondaryTextClass}`}>
                      {t.countdownTargetDate}
                    </label>
                    <MacDatePicker
                      value={draftDate}
                      onChange={(next) => {
                        if (next) setDraftDate(next);
                      }}
                      dark={systemDark}
                      size="sm"
                      variant="bordered"
                      className="w-full !justify-start"
                      ariaLabel={t.countdownTargetDate}
                    />
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {[
                        { label: t.countdownIn7Days, value: getOffsetDateString(7) },
                        { label: t.countdownIn30Days, value: getOffsetDateString(30) },
                        { label: t.countdownYearEnd, value: getYearEndDateString() },
                      ].map((preset) => {
                        const active = draftDate === preset.value;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setDraftDate(preset.value)}
                            className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition cursor-pointer ${
                              active
                                ? `${accentBlueClass} text-white`
                                : systemDark
                                ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                                : 'bg-black/[0.05] text-[#3a3a3c] hover:bg-black/[0.09]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-0.5">
                    <span className={`text-[12px] font-medium ${secondaryTextClass}`}>
                      {t.countdownRepeat}
                    </span>
                    <div className={`relative grid grid-cols-2 rounded-full p-[2.5px] text-[12px] ${flatGroupTrackClass}`}>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 'calc((100% - 5px) / 2)',
                          transform: `translateX(${draftRepeat === 'yearly' ? 100 : 0}%)`,
                        }}
                        className={`pointer-events-none absolute top-[2.5px] bottom-[2.5px] left-[2.5px] rounded-full transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          systemDark ? 'bg-white/[0.16]' : 'bg-black/[0.068]'
                        }`}
                      />
                      {(
                        [
                          { id: 'none', label: t.countdownRepeatNone },
                          { id: 'yearly', label: t.countdownRepeatYearly },
                        ] as Array<{ id: CountdownRepeat; label: string }>
                      ).map((opt) => {
                        const active = draftRepeat === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setDraftRepeat(opt.id)}
                            className={`relative z-10 rounded-full px-3 py-0.5 font-medium transition-colors cursor-pointer ${
                              active
                                ? systemDark
                                  ? 'text-white'
                                  : 'text-[#1c1c1e]'
                                : mutedTextClass
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-0.5">
                    <span className={`text-[12px] font-medium ${secondaryTextClass}`}>
                      {t.countdownAccentColor}
                    </span>
                    <div className="flex items-center gap-2">
                      {COUNTDOWN_COLORS.map((color) => (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setDraftColor(color)}
                          aria-label={color}
                          className={`h-5 w-5 rounded-full transition active:scale-95 cursor-pointer ${
                            draftColor === color
                              ? systemDark
                                ? 'scale-110 ring-2 ring-offset-2 ring-offset-[#2c2c2e]'
                                : 'scale-110 ring-2 ring-offset-2 ring-offset-white'
                              : 'hover:scale-105'
                          }`}
                          style={{
                            backgroundColor: color,
                            ...(draftColor === color ? { boxShadow: `0 0 0 2px ${color}` } : {}),
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className={`h-8 rounded-full text-[12.5px] font-medium transition cursor-pointer ${
                      systemDark
                        ? 'bg-white/[0.12] text-white/88 hover:bg-white/[0.18]'
                        : 'bg-black/[0.06] text-[#1c1c1e] hover:bg-black/[0.1]'
                    }`}
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={!draftTitle.trim()}
                    className={`h-8 rounded-full text-[12.5px] font-semibold text-white transition ${accentBlueClass} ${
                      draftTitle.trim()
                        ? 'hover:opacity-92 active:scale-[0.98] cursor-pointer'
                        : 'opacity-40 cursor-default'
                    }`}
                  >
                    {t.countdownCreateBtn}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
      {contextMenu && contextMenuItem && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          isDark={systemDark}
          entries={contextMenuEntries}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  );
};
