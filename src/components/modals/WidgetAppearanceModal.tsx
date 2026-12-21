import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import type {
  CalendarWidgetViewType,
  ScreenItem,
  SearchCategory,
  WeatherDetailSlot,
  WeatherWidgetViewMode,
  WidgetData,
} from '../../types';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useSquircle } from '../../hooks/useSquircle';
import { prefersReducedMotion, sampleAnalyticSpring, smoothstep } from '../../utils/spring';
import { isInsideMacPickerLayer } from '../ui/MacPickers';
import { MacSegmentedControl } from '../ui/Modal';
import {
  ALL_SEARCH_CATEGORIES,
  DEFAULT_SEARCH_CATEGORIES,
  resolveActiveSearchCategory,
  resolveSearchCategories,
} from '../widgets/SearchWidget';
import { getWidgetSupportedSizes, MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

interface WidgetAppearanceModalProps {
  open: boolean;
  item: ScreenItem | null;
  title: string;
  anchorItemId?: string | null;
  onUpdateData?: (patch: Partial<WidgetData>) => void;
  onResize: (w: number, h: number) => boolean | void;
  onClose: () => void;
}

const POPOVER_WIDTH = 288;
const POPOVER_GAP = 14;
const VIEWPORT_PADDING = 12;

function computePopoverPlacement(
  anchorRect: DOMRect | null,
  popoverW: number,
  popoverH: number
): { left: number; top: number; transformOrigin: string } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  if (!anchorRect) {
    return {
      left: Math.max(VIEWPORT_PADDING, Math.round((vw - popoverW) * 0.5)),
      top: Math.max(VIEWPORT_PADDING, Math.round((vh - popoverH) * 0.5)),
      transformOrigin: '50% 50%',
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
  let originX = '0%';
  let originY = '50%';

  if (spaceRight >= popoverW + POPOVER_GAP) {
    left = anchorRect.right + POPOVER_GAP;
    top = anchorCenterY - popoverH * 0.5;
    originX = '0%';
  } else if (spaceLeft >= popoverW + POPOVER_GAP) {
    left = anchorRect.left - popoverW - POPOVER_GAP;
    top = anchorCenterY - popoverH * 0.5;
    originX = '100%';
  } else if (spaceBottom >= popoverH + POPOVER_GAP) {
    left = anchorCenterX - popoverW * 0.5;
    top = anchorRect.bottom + POPOVER_GAP;
    originX = '50%';
    originY = '0%';
  } else if (spaceTop >= popoverH + POPOVER_GAP) {
    left = anchorCenterX - popoverW * 0.5;
    top = anchorRect.top - popoverH - POPOVER_GAP;
    originX = '50%';
    originY = '100%';
  } else {
    left = Math.round((vw - popoverW) * 0.5);
    top = Math.round((vh - popoverH) * 0.5);
    originX = '50%';
    originY = '50%';
  }

  const clampedLeft = Math.max(VIEWPORT_PADDING, Math.min(left, vw - popoverW - VIEWPORT_PADDING));
  const clampedTop = Math.max(VIEWPORT_PADDING, Math.min(top, vh - popoverH - VIEWPORT_PADDING));

  return {
    left: Math.round(clampedLeft),
    top: Math.round(clampedTop),
    transformOrigin: `${originX} ${originY}`,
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
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<Animation | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const isClosingRef = useRef(false);
  const [isClosing, setIsClosing] = useState(false);
  const [resizeWarning, setResizeWarning] = useState('');
  const [placement, setPlacement] = useState({
    left: 0,
    top: 0,
    transformOrigin: '50% 50%',
  });
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const hasItem = Boolean(item);
  const itemId = item?.id ?? null;

  const glassShellRef = useSquircle<HTMLDivElement>(null, {
    radius: 18,
    enabled: open && hasItem,
  });
  const borderShellRef = useSquircle<HTMLDivElement>(null, {
    radius: 18,
    enabled: open && hasItem,
    border: {
      width: 1,
      color: systemDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.10)',
    },
  });

  const clearPopoverMotion = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (animRef.current) {
      animRef.current.cancel();
      animRef.current = null;
    }
  }, []);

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

  const recalcPosition = useCallback(() => {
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
    setPlacement((prev) =>
      prev.left === next.left &&
      prev.top === next.top &&
      prev.transformOrigin === next.transformOrigin
        ? prev
        : next
    );
  }, [anchorItemId, itemId]);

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
      opacity: smoothstep(0, 0.35, p),
      transform: `scale(${(0.92 + p * 0.08).toFixed(4)})`,
    }));
    keyframes[keyframes.length - 1] = {
      opacity: 1,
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
    if (!open || !hasItem) return;
    recalcPosition();
    const timer = window.setTimeout(recalcPosition, 270);
    return () => window.clearTimeout(timer);
  }, [open, hasItem, item?.position.w, item?.position.h, recalcPosition]);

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
    if (lang === 'zh-CN') {
      return key === 'small' ? '小' : key === 'medium' ? '中' : '大';
    }
    return key === 'small' ? 'S' : key === 'medium' ? 'M' : 'L';
  };
  const currentSizeKey = `${item.position.w}x${item.position.h}`;

  const searchData = item.data.type === 'search' ? item.data : null;
  const calendarData = item.data.type === 'calendar' ? item.data : null;
  const weatherData = item.data.type === 'weather' ? item.data : null;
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

  const labelClass = systemDark ? 'text-white/60' : 'text-[#6e6e73]';
  const dividerClass = systemDark ? 'border-white/[0.08]' : 'border-black/[0.07]';

  const glassStyle: React.CSSProperties = {
    backgroundColor: systemDark ? 'rgba(32, 32, 36, 0.90)' : 'rgba(248, 248, 250, 0.92)',
    backdropFilter: 'blur(44px) saturate(185%)',
    WebkitBackdropFilter: 'blur(44px) saturate(185%)',
    boxShadow: systemDark
      ? 'inset 0 1px 0 rgba(255, 255, 255, 0.14)'
      : 'inset 0 1px 0 rgba(255, 255, 255, 0.85)',
  };

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={title}
      data-widget-appearance-popover="true"
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        left: `${placement.left}px`,
        top: `${placement.top}px`,
        width: `${POPOVER_WIDTH}px`,
        transformOrigin: placement.transformOrigin,
        fontFamily: MAC_SYSTEM_FONT,
      }}
      className={`fixed z-[10950] select-none ${
        isClosing ? 'pointer-events-none' : ''
      } ${systemDark ? 'text-white/92' : 'text-[#1d1d1f]'}`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 rounded-[18px] ${
          systemDark
            ? 'shadow-[0_20px_48px_rgba(0,0,0,0.52)]'
            : 'shadow-[0_16px_40px_rgba(15,23,42,0.18)]'
        }`}
      />
      <div
        ref={glassShellRef}
        aria-hidden="true"
        style={glassStyle}
        className="pointer-events-none absolute inset-0 rounded-[18px]"
      />
      <div
        ref={borderShellRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 rounded-[18px]"
      />

      <div className="relative z-10 px-4 py-3 space-y-3">
        <div className={`pb-2 border-b text-[13px] font-semibold tracking-[-0.01em] truncate ${dividerClass}`}>
          {title}
        </div>

        {sizeOptions.length > 1 && (
          <div className="space-y-1.5">
            <div className={`text-[11.5px] font-normal ${labelClass}`}>
              {t.widgetSizeLabel}
            </div>
            <MacSegmentedControl<string>
              dark={systemDark}
              value={currentSizeKey}
              onChange={(val) => {
                const match = sizeOptions.find((opt) => `${opt.w}x${opt.h}` === val);
                if (!match) return;
                const ok = onResize(match.w, match.h);
                if (ok === false) {
                  setResizeWarning(
                    lang === 'zh-CN'
                      ? '当前屏空间不足，无法调整至此尺寸'
                      : 'Not enough space on this screen'
                  );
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
          <div className={`space-y-2.5 border-t pt-2.5 ${dividerClass}`}>
            {item.position.w === 1 && item.position.h === 1 && (
              <div className="space-y-1.5">
                <div className={`text-[11.5px] font-normal ${labelClass}`}>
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
            {item.position.w >= 2 && item.position.h === 1 && (
              <div className="space-y-1.5">
                <div className={`text-[11.5px] font-normal ${labelClass}`}>
                  {t.calendarWidgetModeLabel}
                </div>
                <MacSegmentedControl<'month' | 'schedule'>
                  dark={systemDark}
                  value={calendarData.viewType === 'schedule' ? 'schedule' : 'month'}
                  onChange={(viewType) => onUpdateData({ viewType })}
                  options={[
                    { id: 'month', label: t.calendarWidgetModeMonth },
                    { id: 'schedule', label: t.calendarWidgetModeSchedule },
                  ]}
                />
              </div>
            )}
            {item.position.w >= 2 && item.position.h >= 2 && (
              <div className="space-y-1.5">
                <div className={`text-[11.5px] font-normal ${labelClass}`}>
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
                    { id: 'timeline', label: lang === 'zh-CN' ? '时间轴' : 'Timeline' },
                    { id: 'list', label: lang === 'zh-CN' ? '列表' : 'List' },
                  ]}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <div className={`text-[11.5px] font-normal ${labelClass}`}>
                {t.calendarWeekStart}
              </div>
              <MacSegmentedControl<'1' | '0'>
                dark={systemDark}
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
          <div className={`space-y-2.5 border-t pt-2.5 ${dividerClass}`}>
            <div className="space-y-1.5">
              <div className={`text-[11.5px] font-normal ${labelClass}`}>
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

            {item.position.w === 1 &&
              item.position.h === 1 &&
              (weatherData.viewMode === undefined || weatherData.viewMode === 'forecast') && (
                <div className="space-y-1.5">
                  <div className={`text-[11.5px] font-normal ${labelClass}`}>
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
                          className={`flex items-center justify-between rounded-[8px] px-2 py-1 text-left text-[12px] font-medium transition cursor-pointer ${
                            active
                              ? systemDark
                                ? 'bg-[#0a84ff]/22 text-[#64b5ff] ring-1 ring-inset ring-[#0a84ff]/45'
                                : 'bg-[#007aff]/10 text-[#007aff] ring-1 ring-inset ring-[#007aff]/35'
                              : systemDark
                              ? 'bg-white/[0.06] text-white/75 hover:bg-white/[0.11]'
                              : 'bg-black/[0.04] text-[#3a3a3c] hover:bg-black/[0.07]'
                          }`}
                        >
                          <span className="truncate">{opt.label}</span>
                          {active && <Check className="h-3 w-3 shrink-0 stroke-[2.5]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

            <div className="space-y-1.5">
              <div className={`text-[11.5px] font-normal ${labelClass}`}>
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
                            ? 'bg-[#0a84ff]/20 text-[#64b5ff]'
                            : 'bg-[#007aff]/10 text-[#007aff]'
                          : systemDark
                          ? 'text-white/82 hover:bg-white/[0.07]'
                          : 'text-[#1d1d1f] hover:bg-black/[0.045]'
                      }`}
                    >
                      <span className="truncate">{choice.label}</span>
                      {choice.active && <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.5]" />}
                    </button>
                  ));
                })()}
              </div>
            </div>
          </div>
        )}

        {searchData && onUpdateData && (
          <div className={`space-y-1.5 border-t pt-2.5 ${dividerClass}`}>
            <div className="flex items-center justify-between">
              <span className={`text-[11.5px] font-normal ${labelClass}`}>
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
            <div className="space-y-0.5">
              {orderedSearchEditorItems.map((cat) => {
                const activeIdx = activeCategories.indexOf(cat);
                const enabled = activeIdx !== -1;
                const disableToggle = enabled && activeCategories.length <= 2;
                return (
                  <div
                    key={cat}
                    className={`flex items-center justify-between rounded-[9px] px-1.5 py-1 transition-colors ${
                      systemDark ? 'hover:bg-white/[0.06]' : 'hover:bg-black/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={disableToggle}
                      onClick={() => toggleSearchCategory(cat)}
                      className={`flex flex-1 items-center gap-2 text-left text-[12.5px] font-medium focus:outline-none ${
                        disableToggle ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                      } ${
                        enabled
                          ? systemDark
                            ? 'text-white/92'
                            : 'text-[#1d1d1f]'
                          : systemDark
                          ? 'text-white/45'
                          : 'text-[#8e8e93]'
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] transition-colors ${
                          enabled
                            ? systemDark
                              ? 'bg-[#0a84ff] text-white'
                              : 'bg-[#007aff] text-white'
                            : systemDark
                            ? 'border border-white/25 bg-transparent'
                            : 'border border-black/20 bg-transparent'
                        }`}
                      >
                        {enabled && <Check className="h-3 w-3 stroke-[2.6]" />}
                      </span>
                      <span>{searchCatLabels[cat]}</span>
                    </button>
                    {enabled && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          disabled={activeIdx === 0}
                          onClick={() => moveSearchCategory(cat, -1)}
                          aria-label={`${searchCatLabels[cat]} ↑`}
                          className={`flex h-6 w-6 items-center justify-center rounded-[6px] transition-colors ${
                            activeIdx === 0
                              ? 'cursor-default opacity-25'
                              : systemDark
                              ? 'cursor-pointer text-white/65 hover:bg-white/12 hover:text-white'
                              : 'cursor-pointer text-[#6e6e73] hover:bg-black/[0.07] hover:text-[#1d1d1f]'
                          }`}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={activeIdx === activeCategories.length - 1}
                          onClick={() => moveSearchCategory(cat, 1)}
                          aria-label={`${searchCatLabels[cat]} ↓`}
                          className={`flex h-6 w-6 items-center justify-center rounded-[6px] transition-colors ${
                            activeIdx === activeCategories.length - 1
                              ? 'cursor-default opacity-25'
                              : systemDark
                              ? 'cursor-pointer text-white/65 hover:bg-white/12 hover:text-white'
                              : 'cursor-pointer text-[#6e6e73] hover:bg-black/[0.07] hover:text-[#1d1d1f]'
                          }`}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {resizeWarning && (
          <div
            className={`text-[11.5px] leading-snug ${
              systemDark ? 'text-[#ff6961]' : 'text-[#d70015]'
            }`}
          >
            {resizeWarning}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
