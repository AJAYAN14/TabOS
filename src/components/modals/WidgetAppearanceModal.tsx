import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import type { ScreenItem, SearchCategory, WidgetAppearance, WidgetData } from '../../types';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useSquircle } from '../../hooks/useSquircle';
import { prefersReducedMotion, sampleAnalyticSpring, smoothstep } from '../../utils/spring';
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
  onUpdateAppearance: (appearance: WidgetAppearance) => void;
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

export const WidgetAppearanceModal: React.FC<WidgetAppearanceModalProps> = ({
  open,
  item,
  title,
  anchorItemId,
  onUpdateAppearance,
  onUpdateData,
  onResize,
  onClose,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const lang = useAppStore((s) => s.settings.lang);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<Animation | null>(null);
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

  const glassShellRef = useSquircle<HTMLDivElement>(null, {
    radius: 18,
    enabled: open && Boolean(item),
  });
  const borderShellRef = useSquircle<HTMLDivElement>(null, {
    radius: 18,
    enabled: open && Boolean(item),
    border: {
      width: 1,
      color: systemDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.10)',
    },
  });

  const requestClose = useCallback(() => {
    if (isClosingRef.current) return;
    const el = popoverRef.current;
    if (!el || prefersReducedMotion()) {
      onCloseRef.current();
      return;
    }
    isClosingRef.current = true;
    setIsClosing(true);
    animRef.current?.cancel();

    const sample = sampleAnalyticSpring(1, 0, 0, {
      response: 0.17,
      dampingRatio: 1.0,
      precision: 0.002,
      velocityThreshold: 0.02,
    });
    const anim = el.animate(
      sample.values.map((p) => ({
        opacity: smoothstep(0, 0.55, p),
        transform: `scale(${(0.93 + p * 0.07).toFixed(4)})`,
      })),
      { duration: sample.durationMs, easing: 'linear' }
    );
    animRef.current = anim;
    anim.onfinish = () => {
      if (animRef.current === anim) {
        anim.cancel();
        animRef.current = null;
        isClosingRef.current = false;
        setIsClosing(false);
        onCloseRef.current();
      }
    };
  }, []);

  const recalcPosition = useCallback(() => {
    const el = popoverRef.current;
    const width = el?.offsetWidth || POPOVER_WIDTH;
    const height = el?.offsetHeight || 168;
    const targetId = anchorItemId ?? item?.id ?? null;
    const anchorEl = targetId
      ? (document.querySelector(`[data-item-id="${CSS.escape(targetId)}"]`) as HTMLElement | null)
      : null;
    const rect = anchorEl ? anchorEl.getBoundingClientRect() : null;
    setPlacement(computePopoverPlacement(rect, width, height));
  }, [anchorItemId, item?.id]);

  useLayoutEffect(() => {
    if (!open || !item) return;
    isClosingRef.current = false;
    setIsClosing(false);
    setResizeWarning('');
    recalcPosition();

    const el = popoverRef.current;
    if (!el) return;
    animRef.current?.cancel();
    el.style.transform = '';
    el.style.opacity = '';
    if (prefersReducedMotion()) {
      return;
    }
    const sample = sampleAnalyticSpring(0, 1, 0.4, {
      response: 0.22,
      dampingRatio: 1.0,
      precision: 0.001,
      velocityThreshold: 0.01,
    });
    const anim = el.animate(
      sample.values.map((p) => ({
        opacity: smoothstep(0, 0.35, p),
        transform: `scale(${(0.92 + p * 0.08).toFixed(4)})`,
      })),
      { duration: sample.durationMs, easing: 'linear' }
    );
    animRef.current = anim;
    anim.onfinish = () => {
      if (animRef.current === anim) {
        anim.cancel();
        animRef.current = null;
        el.style.transform = '';
        el.style.opacity = '';
      }
    };

    return () => {
      animRef.current?.cancel();
      animRef.current = null;
    };
  }, [open, item?.id, recalcPosition]);

  useEffect(() => {
    if (!open || !item) return;
    const timer = window.setTimeout(recalcPosition, 220);
    return () => window.clearTimeout(timer);
  }, [open, item, item?.position.w, item?.position.h, recalcPosition]);

  useEffect(() => {
    if (!open || !item) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (popoverRef.current && target && popoverRef.current.contains(target)) {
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
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    };
  }, [open, item, recalcPosition, requestClose]);

  if (!open || !item) return null;

  const currentAppearance: WidgetAppearance =
    'appearance' in item.data &&
    (item.data.appearance === 'auto' ||
      item.data.appearance === 'light' ||
      item.data.appearance === 'dark' ||
      item.data.appearance === 'glass')
      ? item.data.appearance
      : 'auto';

  const sizeOptions = getWidgetSupportedSizes(item.data.type);
  const shortSizeLabel = (key: 'small' | 'medium' | 'large') => {
    if (lang === 'zh-CN') {
      return key === 'small' ? '小' : key === 'medium' ? '中' : '大';
    }
    return key === 'small' ? 'S' : key === 'medium' ? 'M' : 'L';
  };
  const currentSizeKey = `${item.position.w}x${item.position.h}`;

  const searchData = item.data.type === 'search' ? item.data : null;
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

        <div className="space-y-1.5">
          <div className={`text-[11.5px] font-normal ${labelClass}`}>
            {t.widgetAppearanceLabel}
          </div>
          <MacSegmentedControl<WidgetAppearance>
            dark={systemDark}
            value={currentAppearance}
            onChange={onUpdateAppearance}
            options={[
              { id: 'auto', label: t.widgetAppearanceAuto },
              { id: 'light', label: t.todoAppearanceLight },
              { id: 'dark', label: t.todoAppearanceDark },
              { id: 'glass', label: t.todoAppearanceGlass },
            ]}
          />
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
