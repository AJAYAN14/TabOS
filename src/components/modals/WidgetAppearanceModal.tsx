import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Check, GripHorizontal, Search, X } from 'lucide-react';
import type {
  CalendarWidgetViewType,
  ClockData,
  CountdownMode,
  MailFilterMode,
  MailProvider,
  ScreenItem,
  SearchCategory,
  SearchEngine,
  SearchWidgetStyle,
  TodoSmartView,
  WeatherDetailSlot,
  WeatherWidgetViewMode,
  WidgetData,
} from '../../types';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import { prefersReducedMotion, sampleAnalyticSpring, smoothstep } from '../../utils/spring';
import { GlassSurface } from '../ui/GlassSurface';
import { isInsideMacPickerLayer } from '../ui/MacPickers';
import { MacSegmentedControl } from '../ui/Modal';
import {
  COUNTDOWN_CAROUSEL_INTERVALS,
  COUNTDOWN_COLORS,
  resolveCountdownCarouselIntervalSec,
} from '../widgets/CountdownWidget';
import {
  ALL_SEARCH_CATEGORIES,
  DEFAULT_SEARCH_CATEGORIES,
  resolveActiveSearchCategory,
  resolveSearchCategories,
  resolveSearchWidgetStyle,
} from '../widgets/SearchWidget';
import { getWidgetSupportedSizes, MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { toLogicalWidgetSpan } from '../../engine/grid';
import {
  findWorldClockCity,
  isCityClockView,
  isWorldClockView,
  resolveSingleCitySlot,
  resolveWorldClockSlots,
  WORLD_CLOCK_CITIES,
} from '../widgets/ClockWidget';
import type { WidgetKey } from './add-widget/constants';
import { WidgetAppIcon } from './add-widget/WidgetCatalogPane';

interface WidgetAppearanceModalProps {
  open: boolean;
  item: ScreenItem | null;
  title: string;
  anchorItemId?: string | null;
  onUpdateData?: (patch: Partial<WidgetData>) => void;
  onResize: (w: number, h: number) => boolean | void;
  onClose: () => void;
}

type ArrowSide = 'left' | 'right' | 'top' | 'bottom' | null;

interface PopoverPlacement {
  left: number;
  top: number;
  transformOrigin: string;
  arrowSide: ArrowSide;
  arrowOffset: number;
}

const POPOVER_WIDTH = 304;
const POPOVER_GAP = 16;
const VIEWPORT_PADDING = 12;
const ARROW_MARGIN = 26;

function computePopoverPlacement(
  anchorRect: DOMRect | null,
  popoverW: number,
  popoverH: number
): PopoverPlacement {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  if (!anchorRect) {
    return {
      left: Math.max(VIEWPORT_PADDING, Math.round((vw - popoverW) * 0.5)),
      top: Math.max(VIEWPORT_PADDING, Math.round((vh - popoverH) * 0.5)),
      transformOrigin: '50% 50%',
      arrowSide: null,
      arrowOffset: 0,
    };
  }

  const anchorCenterX = anchorRect.left + anchorRect.width * 0.5;
  const anchorCenterY = anchorRect.top + anchorRect.height * 0.5;

  const spaceRight = vw - anchorRect.right - VIEWPORT_PADDING;
  const spaceLeft = anchorRect.left - VIEWPORT_PADDING;
  const spaceBottom = vh - anchorRect.bottom - VIEWPORT_PADDING;
  const spaceTop = anchorRect.top - VIEWPORT_PADDING;

  let left: number;
  let top: number;
  let arrowSide: ArrowSide = null;

  if (spaceRight >= popoverW + POPOVER_GAP) {
    left = anchorRect.right + POPOVER_GAP;
    top = anchorCenterY - popoverH * 0.5;
    arrowSide = 'left';
  } else if (spaceLeft >= popoverW + POPOVER_GAP) {
    left = anchorRect.left - popoverW - POPOVER_GAP;
    top = anchorCenterY - popoverH * 0.5;
    arrowSide = 'right';
  } else if (spaceBottom >= popoverH + POPOVER_GAP) {
    left = anchorCenterX - popoverW * 0.5;
    top = anchorRect.bottom + POPOVER_GAP;
    arrowSide = 'top';
  } else if (spaceTop >= popoverH + POPOVER_GAP) {
    left = anchorCenterX - popoverW * 0.5;
    top = anchorRect.top - popoverH - POPOVER_GAP;
    arrowSide = 'bottom';
  } else {
    left = Math.round((vw - popoverW) * 0.5);
    top = Math.round((vh - popoverH) * 0.5);
    arrowSide = null;
  }

  const clampedLeft = Math.round(
    Math.max(VIEWPORT_PADDING, Math.min(left, vw - popoverW - VIEWPORT_PADDING))
  );
  const clampedTop = Math.round(
    Math.max(VIEWPORT_PADDING, Math.min(top, vh - popoverH - VIEWPORT_PADDING))
  );

  let arrowOffset = 0;
  let transformOrigin = '50% 50%';

  if (arrowSide === 'left' || arrowSide === 'right') {
    const maxOff = Math.max(ARROW_MARGIN, popoverH - ARROW_MARGIN);
    arrowOffset = Math.round(
      Math.max(Math.min(ARROW_MARGIN, maxOff), Math.min(anchorCenterY - clampedTop, maxOff))
    );
    transformOrigin = `${arrowSide === 'left' ? '0%' : '100%'} ${arrowOffset}px`;
  } else if (arrowSide === 'top' || arrowSide === 'bottom') {
    const maxOff = Math.max(ARROW_MARGIN, popoverW - ARROW_MARGIN);
    arrowOffset = Math.round(
      Math.max(Math.min(ARROW_MARGIN, maxOff), Math.min(anchorCenterX - clampedLeft, maxOff))
    );
    transformOrigin = `${arrowOffset}px ${arrowSide === 'top' ? '0%' : '100%'}`;
  }

  return {
    left: clampedLeft,
    top: clampedTop,
    transformOrigin,
    arrowSide,
    arrowOffset,
  };
}

function parsePopoverScale(transform: string): number {
  if (!transform || transform === 'none' || typeof DOMMatrixReadOnly === 'undefined') {
    return 1;
  }
  try {
    const matrix = new DOMMatrixReadOnly(transform);
    const scale = (Math.hypot(matrix.a, matrix.b) + Math.hypot(matrix.c, matrix.d)) * 0.5;
    return Number.isFinite(scale) && scale > 0.05 ? scale : 1;
  } catch {
    return 1;
  }
}

export const WidgetAppearanceModal: React.FC<WidgetAppearanceModalProps> = ({
  open,
  item,
  title,
  anchorItemId,
  onUpdateData,
  onResize,
  onClose,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const lang = useAppStore((s) => s.settings.lang);
  const weatherCities = useAppStore((s) => s.weatherCities);
  const todoLists = useAppStore((s) => s.todoLists);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const beakRef = useRef<HTMLSpanElement | null>(null);
  const arrowSideRef = useRef<ArrowSide>(null);
  const followRafRef = useRef<number | null>(null);
  const prevTrackSizeRef = useRef<{ itemId: string | null; w: number; h: number } | null>(null);
  const animRef = useRef<Animation | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const isClosingRef = useRef(false);
  const [isClosing, setIsClosing] = useState(false);
  const [resizeWarning, setResizeWarning] = useState('');
  const [placement, setPlacement] = useState<PopoverPlacement>({
    left: 0,
    top: 0,
    transformOrigin: '50% 50%',
    arrowSide: null,
    arrowOffset: 0,
  });
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const hasItem = Boolean(item);
  const itemId = item?.id ?? null;

  const clearFollowRaf = useCallback(() => {
    if (followRafRef.current !== null) {
      window.cancelAnimationFrame(followRafRef.current);
      followRafRef.current = null;
    }
  }, []);

  const clearPopoverMotion = useCallback(() => {
    clearFollowRaf();
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (animRef.current) {
      animRef.current.cancel();
      animRef.current = null;
    }
  }, [clearFollowRaf]);

  const requestClose = useCallback(() => {
    if (isClosingRef.current) return;
    const el = popoverRef.current;
    if (!el || typeof el.animate !== 'function' || prefersReducedMotion()) {
      clearPopoverMotion();
      onCloseRef.current();
      return;
    }

    const computed = window.getComputedStyle(el);
    const startScale = parsePopoverScale(computed.transform);
    const parsedOp = parseFloat(computed.opacity);
    const startOpacity = Number.isFinite(parsedOp) ? parsedOp : 1;
    const targetScale = 0.93;

    isClosingRef.current = true;
    setIsClosing(true);
    el.style.pointerEvents = 'none';
    clearPopoverMotion();

    let finished = false;
    const finishClose = () => {
      if (finished) return;
      finished = true;
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      el.style.opacity = '0';
      el.style.visibility = 'hidden';
      el.style.pointerEvents = 'none';
      if (animRef.current) {
        animRef.current.cancel();
        animRef.current = null;
      }
      onCloseRef.current();
    };

    const sample = sampleAnalyticSpring(0, 1, 0, {
      response: 0.17,
      dampingRatio: 1.0,
      precision: 0.002,
      velocityThreshold: 0.02,
    });
    const keyframes: Keyframe[] = sample.values.map((p) => ({
      opacity: Math.max(0, startOpacity * (1 - smoothstep(0, 0.85, p))),
      transform: `scale(${(startScale + (targetScale - startScale) * p).toFixed(4)})`,
    }));
    keyframes[keyframes.length - 1] = {
      opacity: 0,
      transform: `scale(${targetScale})`,
    };
    const anim = el.animate(keyframes, {
      duration: sample.durationMs,
      easing: 'linear',
      fill: 'forwards',
    });
    animRef.current = anim;
    anim.onfinish = finishClose;
    closeTimerRef.current = window.setTimeout(finishClose, sample.durationMs + 60);
  }, [clearPopoverMotion]);

  const applyPosition = useCallback(
    (syncState: boolean) => {
      const el = popoverRef.current;
      const width = el?.offsetWidth || POPOVER_WIDTH;
      const height = el?.offsetHeight || 168;
      const targetId = anchorItemId ?? itemId;
      const escapedId =
        targetId && typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(targetId)
          : targetId?.replace(/["\\]/g, '\\$&') ?? null;
      const anchorEl = escapedId
        ? document.querySelector<HTMLElement>(`[data-item-id="${escapedId}"]`)
        : null;
      const rect = anchorEl ? anchorEl.getBoundingClientRect() : null;
      const next = computePopoverPlacement(rect, width, height);
      if (el) {
        el.style.left = `${next.left}px`;
        el.style.top = `${next.top}px`;
        el.style.transformOrigin = next.transformOrigin;
      }
      const beakEl = beakRef.current;
      if (beakEl && next.arrowSide === arrowSideRef.current) {
        if (next.arrowSide === 'left' || next.arrowSide === 'right') {
          beakEl.style.top = `${next.arrowOffset - 6}px`;
        } else if (next.arrowSide === 'top' || next.arrowSide === 'bottom') {
          beakEl.style.left = `${next.arrowOffset - 6}px`;
        }
      }
      if (syncState || next.arrowSide !== arrowSideRef.current) {
        arrowSideRef.current = next.arrowSide;
        setPlacement((prev) =>
          prev.left === next.left &&
          prev.top === next.top &&
          prev.transformOrigin === next.transformOrigin &&
          prev.arrowSide === next.arrowSide &&
          prev.arrowOffset === next.arrowOffset
            ? prev
            : next
        );
      }
    },
    [anchorItemId, itemId]
  );

  const recalcPosition = useCallback(() => {
    applyPosition(true);
  }, [applyPosition]);

  useEffect(() => {
    if (!open || !hasItem) return;
    registerModal();
    return () => {
      unregisterModal();
    };
  }, [open, hasItem, registerModal, unregisterModal]);

  useLayoutEffect(() => {
    if (!open || !hasItem) return;
    isClosingRef.current = false;
    setIsClosing(false);
    setResizeWarning('');

    const el = popoverRef.current;
    clearPopoverMotion();
    if (el) {
      el.style.visibility = '';
      el.style.pointerEvents = '';
      el.style.transform = '';
      el.style.opacity = '';
    }
    recalcPosition();

    if (!el || typeof el.animate !== 'function' || prefersReducedMotion()) {
      return;
    }
    const sample = sampleAnalyticSpring(0, 1, 0.4, {
      response: 0.22,
      dampingRatio: 1.0,
      precision: 0.001,
      velocityThreshold: 0.01,
    });
    const keyframes: Keyframe[] = sample.values.map((p) => ({
      transform: `scale(${(0.92 + p * 0.08).toFixed(4)})`,
    }));
    keyframes[keyframes.length - 1] = {
      transform: 'scale(1)',
    };
    const anim = el.animate(keyframes, {
      duration: sample.durationMs,
      easing: 'linear',
    });
    animRef.current = anim;
    anim.onfinish = () => {
      if (animRef.current === anim) {
        el.style.transform = '';
        el.style.opacity = '';
        anim.cancel();
        animRef.current = null;
      }
    };

    return () => {
      if (!isClosingRef.current) {
        clearPopoverMotion();
      }
    };
  }, [open, hasItem, itemId, recalcPosition, clearPopoverMotion]);

  useEffect(() => {
    if (!open || !hasItem) {
      prevTrackSizeRef.current = null;
      clearFollowRaf();
      return;
    }
    const w = item?.position.w ?? 0;
    const h = item?.position.h ?? 0;
    const prev = prevTrackSizeRef.current;
    prevTrackSizeRef.current = { itemId, w, h };

    if (!prev || prev.itemId !== itemId || (prev.w === w && prev.h === h)) {
      return;
    }

    if (prefersReducedMotion()) {
      applyPosition(true);
      return;
    }

    clearFollowRaf();
    const startTime = performance.now();
    const followDurationMs = 320;
    const step = (now: number) => {
      if (isClosingRef.current) {
        followRafRef.current = null;
        return;
      }
      const done = now - startTime >= followDurationMs;
      applyPosition(done);
      if (done) {
        followRafRef.current = null;
      } else {
        followRafRef.current = window.requestAnimationFrame(step);
      }
    };
    followRafRef.current = window.requestAnimationFrame(step);
    return clearFollowRaf;
  }, [open, hasItem, itemId, item?.position.w, item?.position.h, applyPosition, clearFollowRaf]);

  useEffect(() => {
    if (!open || !hasItem) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (popoverRef.current && target && popoverRef.current.contains(target)) {
        return;
      }
      if (isInsideMacPickerLayer(target)) {
        return;
      }
      requestClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
      }
    };
    const handleResize = () => recalcPosition();

    window.addEventListener('mousedown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [open, hasItem, recalcPosition, requestClose]);

  useEffect(() => {
    return () => {
      clearPopoverMotion();
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    };
  }, [clearPopoverMotion]);

  if (!open || !item) return null;

  const sizeOptions = getWidgetSupportedSizes(item.data.type);
  const shortSizeLabel = (key: 'small' | 'medium' | 'large') => {
    return key === 'small'
      ? t.widgetShortSmall
      : key === 'medium'
      ? t.widgetShortMedium
      : t.widgetShortLarge;
  };
  const currentSizeKey = `${item.position.w}x${item.position.h}`;
  const logicalSpan = toLogicalWidgetSpan(item.position.w, item.position.h);

  const appIconKey: WidgetKey | null =
    item.data.type !== 'bookmark' && item.data.type !== 'folder'
      ? (item.data.type as WidgetKey)
      : null;

  const searchData = item.data.type === 'search' ? item.data : null;
  const calendarData = item.data.type === 'calendar' ? item.data : null;
  const weatherData = item.data.type === 'weather' ? item.data : null;
  const clockData = item.data.type === 'clock' ? item.data : null;
  const todoData = item.data.type === 'todo' ? item.data : null;
  const notepadData = item.data.type === 'notepad' ? item.data : null;
  const habitsData = item.data.type === 'habits' ? item.data : null;
  const countdownData = item.data.type === 'countdown' ? item.data : null;
  const systemMonitorData = item.data.type === 'system-monitor' ? item.data : null;
  const mailData = item.data.type === 'mail' ? item.data : null;
  const activeCategories = searchData
    ? resolveSearchCategories(searchData.searchCategories)
    : DEFAULT_SEARCH_CATEGORIES;
  const searchCatLabels: Record<SearchCategory, string> = {
    web: t.web,
    ai: t.aiSearch,
    images: t.images,
    videos: t.videos,
    news: t.news,
  };
  const hiddenSearchCategories = ALL_SEARCH_CATEGORIES.filter(
    (cat) => !activeCategories.includes(cat)
  );
  const orderedSearchEditorItems: SearchCategory[] = [
    ...activeCategories,
    ...hiddenSearchCategories,
  ];
  const isDefaultSearchCategories =
    activeCategories.length === DEFAULT_SEARCH_CATEGORIES.length &&
    activeCategories.every((cat, i) => cat === DEFAULT_SEARCH_CATEGORIES[i]);

  const applySearchCategories = (next: SearchCategory[]) => {
    if (!searchData || !onUpdateData || next.length < 2) return;
    const nextActiveCat = resolveActiveSearchCategory(searchData.searchCategory, next);
    onUpdateData({
      searchCategories: next,
      ...(nextActiveCat !== searchData.searchCategory ? { searchCategory: nextActiveCat } : {}),
    });
    requestAnimationFrame(recalcPosition);
  };

  const toggleSearchCategory = (cat: SearchCategory) => {
    const enabled = activeCategories.includes(cat);
    if (enabled) {
      if (activeCategories.length <= 2) return;
      applySearchCategories(activeCategories.filter((c) => c !== cat));
    } else {
      applySearchCategories([...activeCategories, cat]);
    }
  };

  const moveSearchCategory = (cat: SearchCategory, delta: -1 | 1) => {
    const idx = activeCategories.indexOf(cat);
    if (idx === -1) return;
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= activeCategories.length) return;
    const next = [...activeCategories];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    applySearchCategories(next);
  };

  const labelClass = systemDark ? 'text-white/62' : 'text-[#6c6c70]';
  const rowTitleClass = systemDark ? 'text-white/90' : 'text-[#1c1c1e]';
  const dividerClass = systemDark ? 'border-white/[0.08]' : 'border-black/[0.06]';
  const groupCardClass = systemDark
    ? 'rounded-[12px] bg-white/[0.055] ring-1 ring-inset ring-white/[0.07]'
    : 'rounded-[12px] bg-black/[0.032] ring-1 ring-inset ring-black/[0.045]';

  const surfaceBgColor = systemDark ? 'rgba(32, 32, 36, 0.92)' : 'rgba(248, 248, 250, 0.94)';
  const surfaceBorderColor = systemDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.10)';

  const renderPopoverBeak = () => {
    if (!placement.arrowSide) return null;
    const baseStyle: React.CSSProperties = {
      backgroundColor: surfaceBgColor,
      borderColor: surfaceBorderColor,
    };
    if (placement.arrowSide === 'left') {
      return (
        <span
          ref={beakRef}
          aria-hidden="true"
          style={{ ...baseStyle, top: `${placement.arrowOffset - 6}px` }}
          className="pointer-events-none absolute -left-[6px] z-20 h-3 w-3 rotate-45 rounded-bl-[3px] border-b border-l"
        />
      );
    }
    if (placement.arrowSide === 'right') {
      return (
        <span
          ref={beakRef}
          aria-hidden="true"
          style={{ ...baseStyle, top: `${placement.arrowOffset - 6}px` }}
          className="pointer-events-none absolute -right-[6px] z-20 h-3 w-3 rotate-45 rounded-tr-[3px] border-t border-r"
        />
      );
    }
    if (placement.arrowSide === 'top') {
      return (
        <span
          ref={beakRef}
          aria-hidden="true"
          style={{ ...baseStyle, left: `${placement.arrowOffset - 6}px` }}
          className="pointer-events-none absolute -top-[6px] z-20 h-3 w-3 rotate-45 rounded-tl-[3px] border-t border-l"
        />
      );
    }
    return (
      <span
        ref={beakRef}
        aria-hidden="true"
        style={{ ...baseStyle, left: `${placement.arrowOffset - 6}px` }}
        className="pointer-events-none absolute -bottom-[6px] z-20 h-3 w-3 rotate-45 rounded-br-[3px] border-b border-r"
      />
    );
  };

  return createPortal(
    <GlassSurface
      ref={popoverRef}
      role="dialog"
      aria-label={title}
      data-widget-appearance-popover="true"
      theme={systemDark ? 'dark' : 'light'}
      radius={20}
      squircle
      blurPx={26}
      saturate={185}
      surfaceBackground={surfaceBgColor}
      shadow={
        systemDark
          ? '0 22px 52px rgba(0, 0, 0, 0.54)'
          : '0 18px 44px rgba(15, 23, 42, 0.18)'
      }
      borderColor={surfaceBorderColor}
      innerHighlight={
        systemDark
          ? 'inset 0 1px 0 rgba(255, 255, 255, 0.14)'
          : 'inset 0 1px 0 rgba(255, 255, 255, 0.85)'
      }
      overlay={renderPopoverBeak()}
      contentClassName="px-3.5 py-3 space-y-2.5"
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        position: 'fixed',
        left: `${placement.left}px`,
        top: `${placement.top}px`,
        width: `${POPOVER_WIDTH}px`,
        transformOrigin: placement.transformOrigin,
        fontFamily: MAC_SYSTEM_FONT,
      }}
      className={`fixed z-[10950] select-none ${
        isClosing ? 'pointer-events-none' : ''
      } ${systemDark ? 'text-white/92' : 'text-[#1c1c1e]'}`}
    >
        <div className="flex items-center justify-between gap-2 px-0.5 pb-0.5">
          <div className="flex items-center gap-2 min-w-0">
            {appIconKey && (
              <span className="h-[22px] w-[22px] shrink-0 overflow-hidden rounded-[6px] shadow-xs">
                <WidgetAppIcon widgetKey={appIconKey} lang={lang} compact />
              </span>
            )}
            <span className="text-[13.5px] font-semibold tracking-[-0.01em] truncate">
              {title}
            </span>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label={t.close}
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
              systemDark
                ? 'bg-white/[0.10] text-white/65 hover:bg-white/[0.18] hover:text-white'
                : 'bg-black/[0.06] text-[#6c6c70] hover:bg-black/[0.11] hover:text-[#1c1c1e]'
            }`}
          >
            <X className="h-3.5 w-3.5 stroke-[2.3]" />
          </button>
        </div>

        {sizeOptions.length > 1 && (
          <div className={`${groupCardClass} flex items-center justify-between gap-3 px-3 py-2`}>
            <span className={`text-[12.5px] font-medium shrink-0 ${rowTitleClass}`}>
              {t.widgetSizeLabel}
            </span>
            <MacSegmentedControl<string>
              dark={systemDark}
              className="w-[136px] shrink-0"
              value={currentSizeKey}
              onChange={(val) => {
                const match = sizeOptions.find((opt) => `${opt.w}x${opt.h}` === val);
                if (!match) return;
                const ok = onResize(match.w, match.h);
                if (ok === false) {
                  setResizeWarning(t.widgetResizeNoSpace);
                  if (noticeTimerRef.current !== null) {
                    window.clearTimeout(noticeTimerRef.current);
                  }
                  noticeTimerRef.current = window.setTimeout(() => setResizeWarning(''), 2200);
                } else {
                  setResizeWarning('');
                }
              }}
              options={sizeOptions.map((opt) => ({
                id: `${opt.w}x${opt.h}`,
                label: shortSizeLabel(opt.key),
              }))}
            />
          </div>
        )}

        {calendarData && onUpdateData && (
          <div className={`${groupCardClass} divide-y ${systemDark ? 'divide-white/[0.07]' : 'divide-black/[0.055]'}`}>
            {logicalSpan.widthCells === 1 && logicalSpan.heightCells === 1 && (
              <div className="px-3 py-2.5 space-y-1.5">
                <div className={`text-[11.5px] font-medium ${labelClass}`}>
                  {t.calendarWidgetModeLabel}
                </div>
                <MacSegmentedControl<CalendarWidgetViewType>
                  dark={systemDark}
                  value={
                    calendarData.viewType === 'month' || calendarData.viewType === 'schedule'
                      ? calendarData.viewType
                      : 'date'
                  }
                  onChange={(viewType) => onUpdateData({ viewType })}
                  options={[
                    { id: 'date', label: t.calendarWidgetModeDate },
                    { id: 'month', label: t.calendarWidgetModeMonth },
                    { id: 'schedule', label: t.calendarWidgetModeSchedule },
                  ]}
                />
              </div>
            )}
            {logicalSpan.widthCells >= 2 && logicalSpan.heightCells === 1 && (
              <div className="flex items-center justify-between gap-3 px-3 py-2">
                <span className={`text-[12.5px] font-medium shrink-0 ${rowTitleClass}`}>
                  {t.calendarWidgetModeLabel}
                </span>
                <MacSegmentedControl<'month' | 'schedule'>
                  dark={systemDark}
                  className="w-[144px] shrink-0"
                  value={calendarData.viewType === 'schedule' ? 'schedule' : 'month'}
                  onChange={(viewType) => onUpdateData({ viewType })}
                  options={[
                    { id: 'month', label: t.calendarWidgetModeMonth },
                    { id: 'schedule', label: t.calendarWidgetModeSchedule },
                  ]}
                />
              </div>
            )}
            {logicalSpan.widthCells >= 2 && logicalSpan.heightCells >= 2 && (
              <div className="px-3 py-2.5 space-y-1.5">
                <div className={`text-[11.5px] font-medium ${labelClass}`}>
                  {t.calendarWidgetModeLabel}
                </div>
                <MacSegmentedControl<'month' | 'timeline' | 'list'>
                  dark={systemDark}
                  value={
                    calendarData.viewType === 'timeline' || calendarData.viewType === 'list'
                      ? calendarData.viewType
                      : 'month'
                  }
                  onChange={(viewType) => onUpdateData({ viewType })}
                  options={[
                    { id: 'month', label: t.calendarWidgetModeMonth },
                    { id: 'timeline', label: t.calendarModeTimeline },
                    { id: 'list', label: t.calendarModeList },
                  ]}
                />
              </div>
            )}
            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className={`text-[12.5px] font-medium shrink-0 ${rowTitleClass}`}>
                {t.calendarWeekStart}
              </span>
              <MacSegmentedControl<'1' | '0'>
                dark={systemDark}
                className="w-[136px] shrink-0"
                value={String(calendarData.weekStartsOn ?? 1) as '1' | '0'}
                onChange={(v) => onUpdateData({ weekStartsOn: v === '1' ? 1 : 0 })}
                options={[
                  { id: '1', label: t.calendarWeekMon },
                  { id: '0', label: t.calendarWeekSun },
                ]}
              />
            </div>
          </div>
        )}

        {weatherData && onUpdateData && (
          <div className="space-y-2">
            {!(logicalSpan.widthCells >= 2 && logicalSpan.heightCells >= 2) && (
              <div className={`${groupCardClass} divide-y ${systemDark ? 'divide-white/[0.07]' : 'divide-black/[0.055]'}`}>
                <div className="px-3 py-2.5 space-y-1.5">
                  <div className={`text-[11.5px] font-medium ${labelClass}`}>
                    {t.weatherViewModeLabel}
                  </div>
                  <MacSegmentedControl<WeatherWidgetViewMode>
                    dark={systemDark}
                    value={weatherData.viewMode ?? 'forecast'}
                    onChange={(viewMode) => {
                      onUpdateData({ viewMode });
                      requestAnimationFrame(recalcPosition);
                    }}
                    options={[
                      { id: 'forecast', label: t.weatherViewForecast },
                      { id: 'sunset', label: t.weatherViewSunset },
                      { id: 'precip', label: t.weatherViewPrecip },
                    ]}
                  />
                </div>

                {logicalSpan.widthCells === 1 &&
                  logicalSpan.heightCells === 1 &&
                  (weatherData.viewMode === undefined || weatherData.viewMode === 'forecast') && (
                    <div className="px-3 py-2 space-y-1.5">
                      <div className={`text-[11.5px] font-medium ${labelClass}`}>
                        {t.weatherDetailSlotTitle}
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {(
                          [
                            { id: 'overview', label: t.weatherSlotOverview },
                            { id: 'metrics', label: t.weatherSlotMetrics },
                            { id: 'hourly', label: t.weatherSlotHourly },
                            { id: 'daily', label: t.weatherSlotDaily },
                            { id: 'sun', label: t.weatherSlotSun },
                          ] as Array<{ id: WeatherDetailSlot; label: string }>
                        ).map((opt) => {
                          const active = (weatherData.detailSlot ?? 'overview') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => onUpdateData({ detailSlot: opt.id })}
                              className={`flex items-center justify-between rounded-[8px] px-2.5 py-1.5 text-left text-[12px] font-medium transition cursor-pointer ${
                                active
                                  ? systemDark
                                    ? 'bg-[#636366] text-white shadow-xs'
                                    : 'bg-white text-[#1c1c1e] shadow-[0_1px_3px_rgba(0,0,0,0.12)]'
                                  : systemDark
                                  ? 'text-white/70 hover:bg-white/[0.07]'
                                  : 'text-[#48484a] hover:bg-black/[0.05]'
                              }`}
                            >
                              <span className="truncate">{opt.label}</span>
                              {active && (
                                <Check
                                  className={`h-3.5 w-3.5 shrink-0 stroke-[2.5] ${
                                    systemDark ? 'text-[#0a84ff]' : 'text-[#007aff]'
                                  }`}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
              </div>
            )}

            <div className={`${groupCardClass} px-2 py-2 space-y-1`}>
              <div className={`px-1.5 text-[11.5px] font-medium ${labelClass}`}>
                {t.weatherLocationSourceLabel}
              </div>
              <div className="max-h-[132px] space-y-0.5 overflow-y-auto pr-0.5">
                {(() => {
                  const hasCustomUnpinned =
                    weatherData.locationMode === 'custom' &&
                    Boolean(weatherData.customLocationId) &&
                    Boolean(weatherData.customLocationName) &&
                    !weatherCities.some((c) => c.locationId === weatherData.customLocationId);

                  const locationChoices: Array<{
                    key: string;
                    label: string;
                    active: boolean;
                    apply: () => void;
                  }> = [
                    {
                      key: 'auto',
                      label: t.weatherMyLocation,
                      active: weatherData.locationMode === 'auto',
                      apply: () => {
                        if (weatherData.locationMode === 'auto') return;
                        onUpdateData({
                          locationMode: 'auto',
                          customLocationId: undefined,
                          customLocationName: undefined,
                          cached: null,
                        });
                      },
                    },
                    ...(hasCustomUnpinned
                      ? [
                          {
                            key: `custom-${weatherData.customLocationId}`,
                            label: weatherData.customLocationName!,
                            active: true,
                            apply: () => {},
                          },
                        ]
                      : []),
                    ...weatherCities.map((city) => ({
                      key: city.id,
                      label: city.name,
                      active:
                        weatherData.locationMode === 'custom' &&
                        weatherData.customLocationId === city.locationId,
                      apply: () => {
                        if (
                          weatherData.locationMode === 'custom' &&
                          weatherData.customLocationId === city.locationId
                        ) {
                          return;
                        }
                        onUpdateData({
                          locationMode: 'custom',
                          customLocationId: city.locationId,
                          customLocationName: city.name,
                          cached: city.cached ?? null,
                        });
                      },
                    })),
                  ];

                  return locationChoices.map((choice) => (
                    <button
                      key={choice.key}
                      type="button"
                      onClick={choice.apply}
                      className={`flex w-full items-center justify-between rounded-[8px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition cursor-pointer ${
                        choice.active
                          ? systemDark
                            ? 'bg-white/[0.11] text-white'
                            : 'bg-white text-[#1c1c1e] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                          : systemDark
                          ? 'text-white/78 hover:bg-white/[0.06]'
                          : 'text-[#3a3a3c] hover:bg-black/[0.04]'
                      }`}
                    >
                      <span className="truncate">{choice.label}</span>
                      {choice.active && (
                        <Check
                          className={`h-3.5 w-3.5 shrink-0 stroke-[2.6] ${
                            systemDark ? 'text-[#0a84ff]' : 'text-[#007aff]'
                          }`}
                        />
                      )}
                    </button>
                  ));
                })()}
              </div>
            </div>
          </div>
        )}

        {clockData && onUpdateData && (
          <ClockEditorSection
            clockData={clockData}
            systemDark={systemDark}
            groupCardClass={groupCardClass}
            labelClass={labelClass}
            onUpdateData={onUpdateData}
          />
        )}

        {todoData && onUpdateData && (
          <div className="space-y-2">
            <div className={`${groupCardClass} px-3 py-2.5 space-y-1.5`}>
              <div className={`text-[11.5px] font-medium ${labelClass}`}>
                {t.todoShowViewLabel}
              </div>
              <MacSegmentedControl<TodoSmartView>
                dark={systemDark}
                value={todoData.filterMode === 'list' ? 'all' : todoData.smartView ?? 'today'}
                onChange={(smartView) =>
                  onUpdateData({ filterMode: 'smart', smartView, listId: undefined })
                }
                options={[
                  { id: 'today', label: t.todoViewToday },
                  { id: 'scheduled', label: t.todoViewScheduled },
                  { id: 'all', label: t.todoViewAll },
                  { id: 'flagged', label: t.todoViewFlagged },
                ]}
              />
            </div>
            {todoLists.length > 0 && (
              <div className={`${groupCardClass} p-2 space-y-1`}>
                <div className={`px-1.5 text-[11.5px] font-medium ${labelClass}`}>
                  {t.todoCustomListLabel}
                </div>
                <div className="max-h-[108px] space-y-0.5 overflow-y-auto pr-0.5">
                  {todoLists.map((list) => {
                    const active = todoData.filterMode === 'list' && todoData.listId === list.id;
                    return (
                      <button
                        key={list.id}
                        type="button"
                        onClick={() => onUpdateData({ filterMode: 'list', listId: list.id })}
                        className={`flex w-full items-center justify-between rounded-[8px] px-2.5 py-1.5 text-left text-[12px] font-medium transition cursor-pointer ${
                          active
                            ? systemDark
                              ? 'bg-white/[0.11] text-white'
                              : 'bg-white text-[#1c1c1e] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                            : systemDark
                            ? 'text-white/78 hover:bg-white/[0.06]'
                            : 'text-[#3a3a3c] hover:bg-black/[0.04]'
                        }`}
                      >
                        <span className="truncate">{list.name}</span>
                        {active && (
                          <Check
                            className={`h-3.5 w-3.5 shrink-0 stroke-[2.6] ${
                              systemDark ? 'text-[#0a84ff]' : 'text-[#007aff]'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {notepadData && onUpdateData && (
          <div className={`${groupCardClass} flex items-center justify-between gap-3 px-3 py-2`}>
            <span className={`text-[12.5px] font-medium shrink-0 ${rowTitleClass}`}>
              {t.notepadDisplayLabel}
            </span>
            <MacSegmentedControl<'open' | 'closed'>
              dark={systemDark}
              className="w-[152px] shrink-0"
              value={notepadData.viewType === 'closed' ? 'closed' : 'open'}
              onChange={(viewType) => onUpdateData({ viewType })}
              options={[
                { id: 'open', label: t.notepadDisplayList },
                { id: 'closed', label: t.notepadDisplaySingle },
              ]}
            />
          </div>
        )}

        {habitsData && onUpdateData && (
          <div className={`${groupCardClass} flex items-center justify-between gap-3 px-3 py-2`}>
            <span className={`text-[12.5px] font-medium shrink-0 ${rowTitleClass}`}>
              {t.habitsLayoutLabel}
            </span>
            <MacSegmentedControl<'slider' | 'list'>
              dark={systemDark}
              className="w-[140px] shrink-0"
              value={habitsData.name === 'list' ? 'list' : 'slider'}
              onChange={(name) => onUpdateData({ name })}
              options={[
                { id: 'slider', label: t.habitsLayoutRings },
                { id: 'list', label: t.habitsLayoutList },
              ]}
            />
          </div>
        )}

        {countdownData && onUpdateData && (
          <div className={`${groupCardClass} divide-y ${systemDark ? 'divide-white/[0.07]' : 'divide-black/[0.055]'}`}>
            <div className="px-3 py-2.5 space-y-1.5">
              <div className={`text-[11.5px] font-medium ${labelClass}`}>
                {t.countdownModeLabel}
              </div>
              <MacSegmentedControl<CountdownMode>
                dark={systemDark}
                value={countdownData.mode}
                onChange={(mode) => {
                  onUpdateData({ mode });
                  requestAnimationFrame(recalcPosition);
                }}
                options={[
                  { id: 'date', label: t.countdownModeDate },
                  { id: 'timer', label: t.countdownModeTimer },
                ]}
              />
            </div>
            {countdownData.mode === 'date' && (countdownData.dates?.length ?? 0) > 1 && (
              <div className="px-3 py-2 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <span className={`text-[12.5px] font-medium shrink-0 ${rowTitleClass}`}>
                    {t.countdownAutoCarousel}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-label={t.countdownAutoCarousel}
                    aria-checked={Boolean(countdownData.autoCarousel)}
                    onClick={() => {
                      onUpdateData({ autoCarousel: !countdownData.autoCarousel });
                      requestAnimationFrame(recalcPosition);
                    }}
                    className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-150 cursor-pointer ${
                      countdownData.autoCarousel
                        ? systemDark
                          ? 'bg-[#0a84ff]'
                          : 'bg-[#007aff]'
                        : systemDark
                        ? 'bg-white/20'
                        : 'bg-black/15'
                    }`}
                  >
                    <span
                      className={`h-[14px] w-[14px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.28)] transition-transform duration-150 ${
                        countdownData.autoCarousel ? 'translate-x-[14px]' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                {countdownData.autoCarousel && (
                  <div className="space-y-1">
                    <div className={`text-[11px] font-medium ${labelClass}`}>
                      {t.countdownCarouselInterval}
                    </div>
                    <MacSegmentedControl<string>
                      dark={systemDark}
                      value={String(
                        resolveCountdownCarouselIntervalSec(countdownData.carouselIntervalSec)
                      )}
                      onChange={(val) => onUpdateData({ carouselIntervalSec: Number(val) })}
                      options={COUNTDOWN_CAROUSEL_INTERVALS.map((sec) => ({
                        id: String(sec),
                        label: t.countdownCarouselSeconds.replace('{sec}', String(sec)),
                      }))}
                    />
                  </div>
                )}
              </div>
            )}
            {countdownData.mode === 'timer' && (
              <CountdownTimerDurationSection
                durationSec={countdownData.durationSec ?? 1500}
                accentColor={countdownData.accentColor || COUNTDOWN_COLORS[0]}
                systemDark={systemDark}
                labelClass={labelClass}
                onApplyMinutes={(minutes) => {
                  const clampedMin = Math.max(1, Math.min(180, Math.round(minutes)));
                  const sec = clampedMin * 60;
                  onUpdateData({
                    durationSec: sec,
                    remainingSec: sec,
                    status: 'idle',
                    endTime: null,
                  });
                }}
              />
            )}
            <div className="px-3 py-2.5 space-y-2">
              <div className={`text-[11.5px] font-medium ${labelClass}`}>
                {t.countdownAccentColor}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {COUNTDOWN_COLORS.map((color) => {
                  const active =
                    (countdownData.accentColor || COUNTDOWN_COLORS[0]).toLowerCase() ===
                    color.toLowerCase();
                  return (
                    <button
                      key={color}
                      type="button"
                      onClick={() => onUpdateData({ accentColor: color })}
                      style={{ backgroundColor: color }}
                      aria-label={color}
                      className={`h-5 w-5 rounded-full transition cursor-pointer ${
                        active
                          ? 'ring-2 ring-offset-2 ring-[#007aff] scale-105'
                          : 'hover:scale-110'
                      } ${systemDark ? 'ring-offset-[#242426]' : 'ring-offset-[#f2f2f7]'}`}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {systemMonitorData && onUpdateData && (
          <div className={`${groupCardClass} px-3 py-2.5 space-y-1.5`}>
            <div className={`text-[11.5px] font-medium ${labelClass}`}>
              {t.systemMonitorSurfaceLabel}
            </div>
            <MacSegmentedControl<'glass' | 'solid'>
              dark={systemDark}
              value={systemMonitorData.surfaceStyle === 'solid' ? 'solid' : 'glass'}
              onChange={(surfaceStyle) => onUpdateData({ surfaceStyle })}
              options={[
                { id: 'glass', label: t.systemMonitorSurfaceGlass },
                { id: 'solid', label: t.systemMonitorSurfaceSolid },
              ]}
            />
          </div>
        )}

        {searchData && onUpdateData && (
          <div className="space-y-2">
            <div className={`${groupCardClass} px-3 py-2.5 space-y-1.5`}>
              <div className={`text-[11.5px] font-medium ${labelClass}`}>
                {t.searchStyleLabel}
              </div>
              <MacSegmentedControl<SearchWidgetStyle>
                dark={systemDark}
                value={resolveSearchWidgetStyle(searchData.style)}
                onChange={(style) => onUpdateData({ style })}
                options={[
                  { id: 'banner', label: t.searchStyleBanner },
                  { id: 'poster', label: t.searchStylePoster },
                  { id: 'tabs', label: t.searchStyleTabs },
                ]}
              />
            </div>

            <div className={`${groupCardClass} px-3 py-2.5 space-y-1.5`}>
              <div className={`text-[11.5px] font-medium ${labelClass}`}>
                {t.searchDefaultEngineLabel}
              </div>
              <MacSegmentedControl<SearchEngine>
                dark={systemDark}
                value={searchData.searchEngine}
                onChange={(searchEngine) => onUpdateData({ searchEngine })}
                options={[
                  { id: 'google', label: 'Google' },
                  { id: 'bing', label: 'Bing' },
                  { id: 'baidu', label: lang === 'zh-CN' ? '百度' : 'Baidu' },
                ]}
              />
            </div>

            <div className={`${groupCardClass} p-2 space-y-1`}>
              <div className="flex items-center justify-between px-1.5">
                <span className={`text-[11.5px] font-medium ${labelClass}`}>
                  {t.searchCategoriesLabel}
                </span>
                {!isDefaultSearchCategories ? (
                  <button
                    type="button"
                    onClick={() => applySearchCategories([...DEFAULT_SEARCH_CATEGORIES])}
                    className={`rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                      systemDark
                        ? 'text-[#0a84ff] hover:bg-white/10'
                        : 'text-[#007aff] hover:bg-black/[0.05]'
                    }`}
                  >
                    {t.searchCategoriesReset}
                  </button>
                ) : (
                  <span className={`text-[11px] ${systemDark ? 'text-white/40' : 'text-[#8e8e93]'}`}>
                    {t.searchCategoriesMinHint}
                  </span>
                )}
              </div>
              <div className={`divide-y ${dividerClass}`}>
                {orderedSearchEditorItems.map((cat) => {
                  const activeIdx = activeCategories.indexOf(cat);
                  const enabled = activeIdx !== -1;
                  const disableToggle = enabled && activeCategories.length <= 2;
                  return (
                    <div
                      key={cat}
                      className="flex items-center justify-between px-1.5 py-1.5"
                    >
                      <span
                        className={`text-[12.5px] font-medium ${
                          enabled
                            ? rowTitleClass
                            : systemDark
                            ? 'text-white/42'
                            : 'text-[#8e8e93]'
                        }`}
                      >
                        {searchCatLabels[cat]}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {enabled && (
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={activeIdx === 0}
                              onClick={() => moveSearchCategory(cat, -1)}
                              aria-label={`${searchCatLabels[cat]} ↑`}
                              className={`flex h-5 w-5 items-center justify-center rounded-[5px] transition-colors ${
                                activeIdx === 0
                                  ? 'cursor-default opacity-20'
                                  : systemDark
                                  ? 'cursor-pointer text-white/60 hover:bg-white/12 hover:text-white'
                                  : 'cursor-pointer text-[#6c6c70] hover:bg-black/[0.07] hover:text-[#1c1c1e]'
                              }`}
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={activeIdx === activeCategories.length - 1}
                              onClick={() => moveSearchCategory(cat, 1)}
                              aria-label={`${searchCatLabels[cat]} ↓`}
                              className={`flex h-5 w-5 items-center justify-center rounded-[5px] transition-colors ${
                                activeIdx === activeCategories.length - 1
                                  ? 'cursor-default opacity-20'
                                  : systemDark
                                  ? 'cursor-pointer text-white/60 hover:bg-white/12 hover:text-white'
                                  : 'cursor-pointer text-[#6c6c70] hover:bg-black/[0.07] hover:text-[#1c1c1e]'
                              }`}
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          disabled={disableToggle}
                          onClick={() => toggleSearchCategory(cat)}
                          className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-150 ${
                            disableToggle ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'
                          } ${
                            enabled
                              ? 'bg-[#34c759]'
                              : systemDark
                              ? 'bg-white/20'
                              : 'bg-black/15'
                          }`}
                        >
                          <span
                            className={`h-[14px] w-[14px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.28)] transition-transform duration-150 ${
                              enabled ? 'translate-x-[14px]' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {mailData && onUpdateData && (
          <div
            className={`${groupCardClass} divide-y ${
              systemDark ? 'divide-white/[0.07]' : 'divide-black/[0.055]'
            }`}
          >
            <div className="px-3 py-2.5 space-y-1.5">
              <div className={`text-[11.5px] font-medium ${labelClass}`}>
                {t.mailWidgetAccountSourceLabel}
              </div>
              <MacSegmentedControl<MailProvider | 'all'>
                dark={systemDark}
                value={mailData.provider ?? 'all'}
                onChange={(provider) => onUpdateData({ provider })}
                options={[
                  { id: 'all', label: t.mailWidgetTabAll },
                  { id: 'gmail', label: 'Gmail' },
                  { id: 'outlook', label: 'Outlook' },
                ]}
              />
            </div>
            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className={`text-[12.5px] font-medium shrink-0 ${rowTitleClass}`}>
                {t.mailWidgetDefaultFilterLabel}
              </span>
              <MacSegmentedControl<MailFilterMode>
                dark={systemDark}
                className="w-[136px] shrink-0"
                value={mailData.filter ?? 'all'}
                onChange={(filter) => onUpdateData({ filter })}
                options={[
                  { id: 'all', label: t.mailWidgetTabAll },
                  { id: 'unread', label: t.mailWidgetTabUnread },
                ]}
              />
            </div>
          </div>
        )}

        {resizeWarning && (
          <div
            className={`px-1 text-[11.5px] leading-snug ${
              systemDark ? 'text-[#ff6961]' : 'text-[#d70015]'
            }`}
          >
            {resizeWarning}
          </div>
        )}
    </GlassSurface>,
    document.body
  );
};

interface CountdownTimerDurationSectionProps {
  durationSec: number;
  accentColor: string;
  systemDark: boolean;
  labelClass: string;
  onApplyMinutes: (minutes: number) => void;
}

const POPOVER_TIMER_PRESETS = [5, 15, 25, 45, 60] as const;

const CountdownTimerDurationSection: React.FC<CountdownTimerDurationSectionProps> = ({
  durationSec,
  accentColor,
  systemDark,
  labelClass,
  onApplyMinutes,
}) => {
  const t = useT();
  const [customMinutes, setCustomMinutes] = useState('');
  const safeTotalSec = Math.max(60, durationSec);
  const currentMinutes = Math.round(safeTotalSec / 60);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(customMinutes);
    if (!Number.isNaN(parsed) && parsed > 0) {
      onApplyMinutes(parsed);
      setCustomMinutes('');
    }
  };

  return (
    <div className="px-3 py-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[11.5px] font-medium ${labelClass}`}>
          {t.countdownDuration}
        </span>
        <span
          className={`text-[11px] font-semibold tabular-nums ${
            systemDark ? 'text-white/72' : 'text-[#3a3a3c]'
          }`}
        >
          {currentMinutes} {t.countdownMinutes}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {POPOVER_TIMER_PRESETS.map((min) => {
          const active = safeTotalSec === min * 60;
          return (
            <button
              key={min}
              type="button"
              onClick={() => onApplyMinutes(min)}
              style={active ? { backgroundColor: accentColor } : undefined}
              className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium tabular-nums transition active:scale-[0.96] cursor-pointer ${
                active
                  ? 'text-white shadow-xs'
                  : systemDark
                  ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                  : 'bg-black/[0.05] text-[#3a3a3c] hover:bg-black/[0.09]'
              }`}
            >
              {min}m
            </button>
          );
        })}
      </div>
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <input
          type="number"
          min={1}
          max={180}
          value={customMinutes}
          onChange={(e) => setCustomMinutes(e.target.value)}
          placeholder={t.countdownCustomMinutes}
          className={`min-w-0 flex-1 rounded-[8px] border px-2.5 py-1 text-[12px] tabular-nums outline-none transition ${
            systemDark
              ? 'border-white/10 bg-white/[0.06] text-white placeholder:text-white/35 focus:border-white/30'
              : 'border-black/[0.08] bg-white text-[#1c1c1e] placeholder:text-[#8e8e93] focus:border-black/25'
          }`}
        />
        <button
          type="submit"
          disabled={!customMinutes.trim() || Number(customMinutes) <= 0}
          aria-label={t.countdownDuration}
          style={
            customMinutes.trim() && Number(customMinutes) > 0
              ? { backgroundColor: accentColor }
              : undefined
          }
          className={`flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[8px] transition active:scale-[0.95] ${
            customMinutes.trim() && Number(customMinutes) > 0
              ? 'text-white cursor-pointer hover:opacity-92'
              : systemDark
              ? 'bg-white/[0.06] text-white/30 cursor-not-allowed'
              : 'bg-black/[0.04] text-black/25 cursor-not-allowed'
          }`}
        >
          <Check className="h-3.5 w-3.5 stroke-[2.6]" />
        </button>
      </form>
    </div>
  );
};

interface ClockEditorSectionProps {
  clockData: ClockData;
  systemDark: boolean;
  groupCardClass: string;
  labelClass: string;
  onUpdateData: (patch: Partial<WidgetData>) => void;
}

const ClockEditorSection: React.FC<ClockEditorSectionProps> = ({
  clockData,
  systemDark,
  groupCardClass,
  labelClass,
  onUpdateData,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const isWorld = isWorldClockView(clockData.viewType);
  const isCity = isCityClockView(clockData.viewType);

  if (!isWorld && !isCity) {
    return (
      <div className={`${groupCardClass} px-3 py-2.5 text-[12px] ${labelClass}`}>
        {t.clockLocalNoOptions}
      </div>
    );
  }

  const formatCityDisplay = (name: string, region?: string) => {
    if (!region) return name;
    return lang === 'zh-CN' ? `${name}（${region}）` : `${name} (${region})`;
  };

  const q = query.trim().toLowerCase();
  const filteredCities = !q
    ? WORLD_CLOCK_CITIES
    : WORLD_CLOCK_CITIES.filter(
        (c) =>
          c.zhName.toLowerCase().includes(q) ||
          c.enName.toLowerCase().includes(q) ||
          c.zhRegion.toLowerCase().includes(q) ||
          c.enRegion.toLowerCase().includes(q) ||
          c.code.toLowerCase().includes(q) ||
          c.timeZone.toLowerCase().includes(q)
      );

  const worldSlots = resolveWorldClockSlots(clockData, lang);
  const singleCity = resolveSingleCitySlot(clockData, lang);

  const handleSelectCity = (city: (typeof WORLD_CLOCK_CITIES)[number]) => {
    const cityLabel = lang === 'zh-CN' ? city.zhName : city.enName;
    if (isWorld && editingIndex !== null) {
      const next = [...worldSlots];
      next[editingIndex] = {
        cityId: city.id,
        timeZone: city.timeZone,
        cityLabel,
      };
      onUpdateData({ cities: next });
    } else if (isCity) {
      onUpdateData({ timeZone: city.timeZone, cityLabel });
    }
    setEditingIndex(null);
    setQuery('');
  };

  const handleDropReorder = (targetIndex: number) => {
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      return;
    }
    const next = [...worldSlots];
    const [moved] = next.splice(dragIndex, 1);
    next.splice(targetIndex, 0, moved);
    onUpdateData({ cities: next });
    setDragIndex(null);
  };

  const orangeText = systemDark ? 'text-[#ff9f0a]' : 'text-[#fd820b]';
  const rowDivider = systemDark ? 'divide-white/[0.08]' : 'divide-black/[0.06]';

  return (
    <div className="space-y-2">
      <div className={`px-0.5 text-[11.5px] leading-snug ${labelClass}`}>
        {isWorld ? t.clockWorldEditDesc : t.clockCityEditDesc}
      </div>

      <div className={`px-0.5 text-[11px] font-medium ${labelClass}`}>
        {t.clockCityLabel}
      </div>

      <div className={`${groupCardClass} overflow-hidden divide-y ${rowDivider}`}>
        {isWorld ? (
          worldSlots.map((slot, idx) => {
            const matched = findWorldClockCity(slot);
            const name = matched
              ? lang === 'zh-CN'
                ? matched.zhName
                : matched.enName
              : slot.cityLabel;
            const region = matched
              ? lang === 'zh-CN'
                ? matched.zhRegion
                : matched.enRegion
              : '';
            const active = editingIndex === idx;
            return (
              <div
                key={`${slot.cityId}-${idx}`}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropReorder(idx)}
                onDragEnd={() => setDragIndex(null)}
                className={`flex items-center justify-between px-3 py-2 text-[12.5px] transition-colors ${
                  dragIndex === idx ? 'opacity-50' : ''
                } ${
                  active
                    ? systemDark
                      ? 'bg-white/[0.09]'
                      : 'bg-black/[0.05]'
                    : systemDark
                    ? 'hover:bg-white/[0.06]'
                    : 'hover:bg-black/[0.03]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setEditingIndex(active ? null : idx);
                    setQuery('');
                  }}
                  className={`min-w-0 flex-1 truncate text-left font-medium cursor-pointer ${orangeText}`}
                >
                  {formatCityDisplay(name, region)}
                </button>
                <span
                  className={`ml-2 shrink-0 cursor-grab active:cursor-grabbing ${
                    systemDark ? 'text-white/35' : 'text-black/30'
                  }`}
                  title={t.clockDragReorderHint}
                >
                  <GripHorizontal className="h-3.5 w-3.5" />
                </span>
              </div>
            );
          })
        ) : (
          <button
            type="button"
            onClick={() => {
              setEditingIndex(editingIndex === 0 ? null : 0);
              setQuery('');
            }}
            className={`flex w-full items-center justify-between px-3 py-2 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${orangeText} ${
              systemDark ? 'hover:bg-white/[0.06]' : 'hover:bg-black/[0.03]'
            }`}
          >
            <span className="truncate">
              {formatCityDisplay(
                lang === 'zh-CN' ? singleCity.zhName : singleCity.enName,
                lang === 'zh-CN' ? singleCity.zhRegion : singleCity.enRegion
              )}
            </span>
          </button>
        )}
      </div>

      {editingIndex !== null && (
        <div className={`${groupCardClass} overflow-hidden p-2 space-y-1.5`}>
          <div className="relative">
            <Search
              className={`pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
                systemDark ? 'text-white/40' : 'text-[#8e8e93]'
              }`}
            />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.clockSearchCityPlaceholder}
              className={`w-full rounded-[8px] border py-1.5 pl-8 pr-2.5 text-[12px] outline-none ${
                systemDark
                  ? 'border-white/10 bg-white/[0.06] text-white placeholder:text-white/35 focus:border-[#ff9f0a]/60'
                  : 'border-black/[0.08] bg-white text-[#1c1c1e] placeholder:text-[#8e8e93] focus:border-[#ff9500]/60'
              }`}
            />
          </div>
          <div className="max-h-[168px] overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.06]">
            {filteredCities.length === 0 ? (
              <div className={`px-2 py-4 text-center text-[11.5px] ${labelClass}`}>
                {t.clockNoMatchingCity}
              </div>
            ) : (
              filteredCities.map((city) => {
                const name = lang === 'zh-CN' ? city.zhName : city.enName;
                const region = lang === 'zh-CN' ? city.zhRegion : city.enRegion;
                const selected = isWorld
                  ? worldSlots[editingIndex]?.cityId === city.id
                  : singleCity.id === city.id;
                return (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => handleSelectCity(city)}
                    className={`flex w-full items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-[12px] transition cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.04]'
                    }`}
                  >
                    <span className="truncate">
                      <span className={systemDark ? 'text-white/92' : 'text-[#1c1c1e]'}>
                        {name}
                      </span>
                      <span className={`ml-1.5 text-[11px] ${labelClass}`}>{region}</span>
                    </span>
                    {selected && (
                      <Check
                        className={`h-3.5 w-3.5 shrink-0 ${
                          systemDark ? 'text-[#ff9f0a]' : 'text-[#ff9500]'
                        }`}
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
