import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { getIntlLocale, isZhLang, useT, type SupportedLang } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  addDaysToDate,
  buildMonthGrid,
  getSolarDaysInMonth,
  getWeekdayHeaders,
  parseCalendarDateKey,
  toDateKey,
} from '../../engine/calendar';
import { prefersReducedMotion, sampleAnalyticSpring } from '../../utils/spring';
import { GENIE_DISMISS_TRANSIENTS_EVENT } from '../../hooks/motion/useGenieWindowManager';
import { APPLE_SQUIRCLE_SMOOTHING, useSquircle } from '../../hooks/useSquircle';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

const PickerG3Border: React.FC<{ dark: boolean }> = ({ dark }) => {
  const ref = useSquircle<HTMLDivElement>(null, {
    radius: 12,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
    border: {
      width: 1,
      color: dark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.12)',
    },
  });
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-20"
    />
  );
};

const VIEWPORT_PAD = 8;
const ANCHOR_GAP = 6;
const ACCENT_LIGHT = '#007aff';
const ACCENT_DARK = '#0a84ff';

export const MAC_PICKER_LAYER_ATTR = 'data-mac-picker-layer';

/** 供父级弹窗的捕获阶段外部点击监听豁免选择器浮层（浮层挂载在 document.body 上）。 */
export function isInsideMacPickerLayer(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(`[${MAC_PICKER_LAYER_ATTR}]`));
}

export type MacPickerSize = 'xs' | 'sm' | 'md' | 'none';
export type MacPickerVariant = 'filled' | 'bordered' | 'plain';

const SIZE_CLASS: Record<MacPickerSize, string> = {
  xs: 'h-[24px] rounded-[6px] px-2 text-[11.5px] gap-1',
  sm: 'h-[28px] rounded-[7px] px-2.5 text-[12.5px] gap-1.5',
  md: 'h-[34px] rounded-[10px] px-3 text-[13px] gap-2',
  none: 'gap-1',
};

function triggerVariantClass(variant: MacPickerVariant, dark: boolean): string {
  if (variant === 'plain') return 'bg-transparent';
  if (variant === 'bordered') {
    return dark
      ? 'border border-white/[0.12] bg-white/[0.08] text-white/92 hover:bg-white/[0.12]'
      : 'border border-black/[0.12] bg-white text-[#1c1c1e] shadow-[0_0.5px_1.5px_rgba(0,0,0,0.07)] hover:bg-[#fafafa]';
  }
  return dark
    ? 'bg-white/[0.09] text-white/92 hover:bg-white/[0.14]'
    : 'bg-black/[0.05] text-[#1c1c1e] hover:bg-black/[0.08]';
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

const stopPropagation = (e: React.SyntheticEvent) => e.stopPropagation();

interface PopoverPlacement {
  left: number;
  top: number;
  maxHeight: number;
  origin: string;
}

interface RenderLayerOptions {
  dark: boolean;
  width?: number;
  minWidth?: number;
  contentClassName?: string;
  role?: string;
  ariaLabel?: string;
}

function parseScale(transform: string): number {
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

/**
 * 选择器浮层通用逻辑：锚点测量与视口避让、临界阻尼弹簧弹出、外部点击/滚动/缩放收起，
 * 以及捕获阶段拦截 Escape 以免父级弹窗被连带关闭。
 */
function usePickerPopover(align: 'start' | 'center' = 'start') {
  const [open, setOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [placement, setPlacement] = useState<PopoverPlacement | null>(null);
  const anchorRef = useRef<HTMLButtonElement | null>(null);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<Animation | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const closingRef = useRef(false);
  const openRef = useRef(false);
  openRef.current = open;

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const finishClose = useCallback(() => {
    clearCloseTimer();
    const el = layerRef.current;
    if (el) {
      // 先将内联样式锁定为不可见，再取消 fill: 'forwards' 动画，防止卸载前闪回 opacity: 1
      el.style.opacity = '0';
      el.style.visibility = 'hidden';
      el.style.pointerEvents = 'none';
    }
    animRef.current?.cancel();
    animRef.current = null;
    closingRef.current = false;
    setIsClosing(false);
    setOpen(false);
    setPlacement(null);
  }, [clearCloseTimer]);

  const close = useCallback(
    (restoreFocus = false) => {
      if (!openRef.current || closingRef.current) return;
      closingRef.current = true;
      setIsClosing(true);
      if (restoreFocus) anchorRef.current?.focus({ preventScroll: true });
      const el = layerRef.current;
      if (!el || typeof el.animate !== 'function') {
        finishClose();
        return;
      }

      const computed = window.getComputedStyle(el);
      const parsedOpacity = parseFloat(computed.opacity);
      const startOpacity = Number.isFinite(parsedOpacity) ? parsedOpacity : 1;
      const startScale = parseScale(computed.transform);

      el.style.pointerEvents = 'none';
      animRef.current?.cancel();
      clearCloseTimer();

      const reduced = prefersReducedMotion();
      const duration = reduced ? 90 : 120;
      const targetScale = reduced ? startScale : 0.96;
      const anim = el.animate(
        [
          { opacity: startOpacity, transform: `scale(${startScale.toFixed(4)})` },
          { opacity: 0, transform: `scale(${targetScale.toFixed(4)})` },
        ],
        { duration, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' }
      );
      animRef.current = anim;

      let done = false;
      const onDone = () => {
        if (done) return;
        done = true;
        finishClose();
      };
      anim.onfinish = onDone;
      closeTimerRef.current = window.setTimeout(onDone, duration + 60);
    },
    [clearCloseTimer, finishClose]
  );

  const openPicker = useCallback(() => {
    if (openRef.current || closingRef.current) return;
    clearCloseTimer();
    setIsClosing(false);
    setPlacement(null);
    setOpen(true);
  }, [clearCloseTimer]);

  useLayoutEffect(() => {
    if (!open || placement) return;
    const anchor = anchorRef.current;
    const layer = layerRef.current;
    if (!anchor || !layer) return;
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = layer.offsetWidth;
    const height = layer.offsetHeight;
    const spaceBelow = vh - rect.bottom - ANCHOR_GAP - VIEWPORT_PAD;
    const spaceAbove = rect.top - ANCHOR_GAP - VIEWPORT_PAD;
    const below = spaceBelow >= height || spaceBelow >= spaceAbove;
    const maxHeight = Math.max(96, Math.floor(below ? spaceBelow : spaceAbove));
    const finalHeight = Math.min(height, maxHeight);
    const rawLeft = align === 'center' ? rect.left + rect.width / 2 - width / 2 : rect.left;
    const left = clamp(rawLeft, VIEWPORT_PAD, Math.max(VIEWPORT_PAD, vw - width - VIEWPORT_PAD));
    const top = below ? rect.bottom + ANCHOR_GAP : rect.top - ANCHOR_GAP - finalHeight;
    const originX = clamp(rect.left + rect.width / 2 - left, 0, width);
    setPlacement({
      left: Math.round(left),
      top: Math.round(Math.max(VIEWPORT_PAD, top)),
      maxHeight,
      origin: `${originX.toFixed(1)}px ${below ? '0px' : `${finalHeight}px`}`,
    });
  }, [open, placement, align]);

  useLayoutEffect(() => {
    if (!open || !placement) return;
    const el = layerRef.current;
    if (!el || typeof el.animate !== 'function') return;
    animRef.current?.cancel();
    if (prefersReducedMotion()) {
      animRef.current = el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 110,
        easing: 'ease-out',
      });
      return;
    }
    const sample = sampleAnalyticSpring(0, 1, 0, {
      response: 0.26,
      dampingRatio: 1.0,
      maxDurationMs: 320,
    });
    const frames: Keyframe[] = sample.values.map((p) => ({
      transform: `scale(${(0.9 + 0.1 * p).toFixed(4)})`,
    }));
    frames[frames.length - 1] = { transform: 'scale(1)' };
    const anim = el.animate(frames, { duration: sample.durationMs, easing: 'linear' });
    anim.onfinish = () => {
      if (animRef.current === anim) animRef.current = null;
    };
    animRef.current = anim;
  }, [open, placement]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (layerRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close(true);
    };
    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && layerRef.current?.contains(target)) return;
      close(false);
    };
    const onResize = () => close(false);
    const onDismissTransients = () => finishClose();
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    window.addEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    };
  }, [open, close, finishClose]);

  useEffect(
    () => () => {
      clearCloseTimer();
      animRef.current?.cancel();
    },
    [clearCloseTimer]
  );

  const renderLayer = (content: React.ReactNode, opts: RenderLayerOptions) => {
    if (!open || typeof document === 'undefined') return null;
    const { dark } = opts;
    return createPortal(
      <div
        ref={layerRef}
        data-mac-picker-layer=""
        role={opts.role}
        aria-label={opts.ariaLabel}
        onMouseDown={stopPropagation}
        onPointerDown={stopPropagation}
        onClick={stopPropagation}
        onDoubleClick={stopPropagation}
        onWheel={stopPropagation}
        onKeyDown={stopPropagation}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        style={{
          position: 'fixed',
          left: placement ? placement.left : -9999,
          top: placement ? placement.top : 0,
          visibility: placement ? 'visible' : 'hidden',
          width: opts.width,
          minWidth: opts.minWidth,
          maxWidth: `calc(100vw - ${VIEWPORT_PAD * 2}px)`,
          maxHeight: placement?.maxHeight,
          transformOrigin: placement?.origin,
          fontFamily: MAC_SYSTEM_FONT,
          boxShadow: dark
            ? '0 18px 44px rgba(0,0,0,0.5), 0 2px 8px rgba(0,0,0,0.3)'
            : '0 14px 36px rgba(15,23,42,0.18), 0 2px 6px rgba(15,23,42,0.08)',
        }}
        className={`z-[10400] flex flex-col rounded-[12px] select-none outline-none ${
          isClosing ? 'pointer-events-none' : ''
        } ${dark ? 'text-white/92' : 'text-[#1c1c1e]'}`}
      >
        <div
          aria-hidden="true"
          data-theme={dark ? 'dark' : 'light'}
          className="mac-modal-glass pointer-events-none absolute inset-0 rounded-[inherit]"
          style={{
            background: dark ? 'rgba(38, 38, 42, 0.9)' : 'rgba(248, 248, 250, 0.9)',
            backdropFilter: 'blur(24px) saturate(180%)',
            WebkitBackdropFilter: 'blur(24px) saturate(180%)',
            boxShadow: dark
              ? 'inset 0 0.5px 0 rgba(255,255,255,0.12)'
              : 'inset 0 0.5px 0 rgba(255,255,255,0.9)',
          }}
        />
        <PickerG3Border dark={dark} />
        <div className={`relative flex min-h-0 flex-1 flex-col ${opts.contentClassName ?? ''}`}>
          {content}
        </div>
      </div>,
      document.body
    );
  };

  return { open, isClosing, placement, anchorRef, openPicker, close, renderLayer };
}

const UpDownChevron: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 8 12"
    aria-hidden="true"
    className={`shrink-0 ${className}`}
    style={{ width: '0.62em', height: '0.95em' }}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.4}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M1.5 4.5L4 2l2.5 2.5M1.5 7.5L4 10l2.5-2.5" />
  </svg>
);

/* ------------------------------------------------------------------ */
/* MacSelect                                                           */
/* ------------------------------------------------------------------ */

export interface MacSelectOption<T extends string | number> {
  value: T;
  label: string;
  group?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

interface MacSelectProps<T extends string | number> {
  value: T;
  options: ReadonlyArray<MacSelectOption<T>>;
  onChange: (value: T) => void;
  dark?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  size?: MacPickerSize;
  variant?: MacPickerVariant;
  className?: string;
  menuMinWidth?: number;
}

export function MacSelect<T extends string | number>({
  value,
  options,
  onChange,
  dark: darkProp,
  disabled = false,
  ariaLabel,
  size = 'sm',
  variant = 'filled',
  className = '',
  menuMinWidth = 0,
}: MacSelectProps<T>) {
  const systemDark = useSystemDark();
  const dark = darkProp ?? systemDark;
  const accent = dark ? ACCENT_DARK : ACCENT_LIGHT;
  const pop = usePickerPopover('start');
  const listRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [anchorWidth, setAnchorWidth] = useState(0);

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const findEnabled = (from: number, dir: 1 | -1): number => {
    for (let i = from; i >= 0 && i < options.length; i += dir) {
      if (!options[i].disabled) return i;
    }
    return -1;
  };

  const openMenu = () => {
    if (disabled) return;
    setAnchorWidth(pop.anchorRef.current?.offsetWidth ?? 0);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : findEnabled(0, 1));
    pop.openPicker();
  };

  useLayoutEffect(() => {
    if (!pop.open || !pop.placement) return;
    const list = listRef.current;
    if (!list) return;
    const el = list.querySelector<HTMLElement>('[data-selected="true"]');
    if (el) {
      list.scrollTop = Math.max(0, el.offsetTop - list.clientHeight / 2 + el.offsetHeight / 2);
    }
    list.focus({ preventScroll: true });
  }, [pop.open, pop.placement]);

  const revealIndex = (index: number) => {
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    if (!list || !el) return;
    if (el.offsetTop < list.scrollTop) {
      list.scrollTop = el.offsetTop - 4;
    } else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight + 4;
    }
  };

  const commit = (index: number) => {
    const opt = options[index];
    if (!opt || opt.disabled) return;
    if (opt.value !== value) onChange(opt.value);
    pop.close(true);
  };

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      const start = activeIndex < 0 ? (dir === 1 ? 0 : options.length - 1) : activeIndex + dir;
      const next = findEnabled(start, dir);
      if (next >= 0) {
        setActiveIndex(next);
        revealIndex(next);
      }
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const next = e.key === 'Home' ? findEnabled(0, 1) : findEnabled(options.length - 1, -1);
      if (next >= 0) {
        setActiveIndex(next);
        revealIndex(next);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (activeIndex >= 0) commit(activeIndex);
    } else if (e.key === 'Tab') {
      pop.close(false);
    }
  };

  const menu = (
    <div
      ref={listRef}
      role="listbox"
      tabIndex={-1}
      aria-label={ariaLabel}
      onKeyDown={handleListKeyDown}
      onMouseLeave={() => setActiveIndex(-1)}
      className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain p-[5px] outline-none [scrollbar-width:thin]"
    >
      {options.map((opt, i) => {
        const prevGroup = i > 0 ? options[i - 1].group : undefined;
        const showGroup = Boolean(opt.group) && opt.group !== prevGroup;
        const isSelected = i === selectedIndex;
        const isActive = i === activeIndex && !opt.disabled;
        return (
          <React.Fragment key={`${String(opt.value)}-${i}`}>
            {showGroup && (
              <>
                {i > 0 && (
                  <div
                    className={`mx-2 my-[5px] h-px ${dark ? 'bg-white/[0.1]' : 'bg-black/[0.08]'}`}
                  />
                )}
                <div
                  className={`px-2 pb-0.5 pt-1 text-[11px] font-semibold ${
                    dark ? 'text-white/45' : 'text-[#8e8e93]'
                  }`}
                >
                  {opt.group}
                </div>
              </>
            )}
            <div
              role="option"
              aria-selected={isSelected}
              aria-disabled={opt.disabled || undefined}
              data-index={i}
              data-selected={isSelected ? 'true' : undefined}
              onMouseEnter={() => setActiveIndex(i)}
              onClick={() => commit(i)}
              style={isActive ? { backgroundColor: accent, color: '#fff' } : undefined}
              className={`flex cursor-default items-center gap-1.5 rounded-[6px] py-[4px] pl-1.5 pr-3 text-[13px] leading-[18px] ${
                opt.disabled ? 'opacity-40' : ''
              }`}
            >
              <span className="flex w-[14px] shrink-0 justify-center">
                {isSelected && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
              {opt.icon && <span className="flex shrink-0 items-center">{opt.icon}</span>}
              <span className="min-w-0 truncate">{opt.label}</span>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );

  return (
    <>
      <button
        ref={pop.anchorRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={pop.open}
        aria-label={ariaLabel}
        onClick={() => (pop.open ? pop.close(false) : openMenu())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!pop.open) openMenu();
          }
        }}
        className={`inline-flex min-w-0 items-center justify-between whitespace-nowrap transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-[3px] ${
          dark ? 'focus-visible:ring-[#0a84ff]/35' : 'focus-visible:ring-[#007aff]/28'
        } disabled:cursor-default disabled:opacity-50 ${SIZE_CLASS[size]} ${triggerVariantClass(
          variant,
          dark
        )} ${className}`}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {selected?.icon}
          <span className="min-w-0 truncate">{selected?.label ?? ''}</span>
        </span>
        <UpDownChevron className="opacity-55" />
      </button>
      {pop.renderLayer(menu, {
        dark,
        minWidth: Math.max(anchorWidth, menuMinWidth, 120),
        role: 'presentation',
      })}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* MacDatePicker                                                       */
/* ------------------------------------------------------------------ */

interface MacDatePickerProps {
  value: string;
  onChange: (next: string) => void;
  min?: string;
  max?: string;
  clearable?: boolean;
  placeholder?: string;
  dark?: boolean;
  disabled?: boolean;
  size?: MacPickerSize;
  variant?: MacPickerVariant;
  className?: string;
  ariaLabel?: string;
  weekStartsOn?: 0 | 1;
}

function formatDateLabel(date: Date, lang: SupportedLang): string {
  if (isZhLang(lang)) return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  return date.toLocaleDateString(getIntlLocale(lang), {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const MacDatePicker: React.FC<MacDatePickerProps> = ({
  value,
  onChange,
  min,
  max,
  clearable = false,
  placeholder,
  dark: darkProp,
  disabled = false,
  size = 'sm',
  variant = 'filled',
  className = '',
  ariaLabel,
  weekStartsOn = 1,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const dark = darkProp ?? systemDark;
  const lang = useAppStore((s) => s.settings.lang);
  const isZh = isZhLang(lang);
  const accent = dark ? ACCENT_DARK : ACCENT_LIGHT;
  const pop = usePickerPopover('start');
  const gridRef = useRef<HTMLDivElement | null>(null);

  const todayKey = toDateKey(new Date());
  const selectedDate = value ? parseCalendarDateKey(value) : null;

  const [viewYear, setViewYear] = useState(() => (selectedDate ?? new Date()).getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (selectedDate ?? new Date()).getMonth());
  const [mode, setMode] = useState<'day' | 'month'>('day');
  const [focusKey, setFocusKey] = useState('');
  const [keyboardNav, setKeyboardNav] = useState(false);

  const isKeyDisabled = useCallback(
    (key: string) => Boolean((min && key < min) || (max && key > max)),
    [min, max]
  );

  const openPicker = () => {
    if (disabled) return;
    const fallbackKey = min && min > todayKey ? min : todayKey;
    const base = selectedDate ?? parseCalendarDateKey(fallbackKey) ?? new Date();
    setViewYear(base.getFullYear());
    setViewMonth(base.getMonth());
    setMode('day');
    setFocusKey(toDateKey(base));
    setKeyboardNav(false);
    pop.openPicker();
  };

  useLayoutEffect(() => {
    if (pop.open && pop.placement) gridRef.current?.focus({ preventScroll: true });
  }, [pop.open, pop.placement]);

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth, new Date(), weekStartsOn),
    [viewYear, viewMonth, weekStartsOn]
  );
  const weekdayHeaders = useMemo(
    () => getWeekdayHeaders(lang, weekStartsOn, true),
    [lang, weekStartsOn]
  );

  const setView = (date: Date) => {
    const y = clamp(date.getFullYear(), 1900, 2100);
    setViewYear(y);
    setViewMonth(y === date.getFullYear() ? date.getMonth() : y === 1900 ? 0 : 11);
  };

  const shift = (delta: number) => {
    if (mode === 'month') {
      setViewYear((y) => clamp(y + delta, 1900, 2100));
      return;
    }
    setView(new Date(viewYear, viewMonth + delta, 1));
  };

  const commit = (key: string) => {
    if (isKeyDisabled(key)) return;
    if (key !== value) onChange(key);
    pop.close(true);
  };

  const moveFocusTo = (date: Date) => {
    if (date.getFullYear() < 1900 || date.getFullYear() > 2100) return;
    setFocusKey(toDateKey(date));
    setViewYear(date.getFullYear());
    setViewMonth(date.getMonth());
    setKeyboardNav(true);
  };

  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (mode !== 'day') return;
    const base = parseCalendarDateKey(focusKey) ?? new Date(viewYear, viewMonth, 1);
    const shiftMonthKeepDay = (delta: number) => {
      const target = new Date(base.getFullYear(), base.getMonth() + delta, 1);
      const day = Math.min(
        base.getDate(),
        getSolarDaysInMonth(target.getFullYear(), target.getMonth() + 1)
      );
      return new Date(target.getFullYear(), target.getMonth(), day);
    };
    const handlers: Record<string, () => void> = {
      ArrowLeft: () => moveFocusTo(addDaysToDate(base, -1)),
      ArrowRight: () => moveFocusTo(addDaysToDate(base, 1)),
      ArrowUp: () => moveFocusTo(addDaysToDate(base, -7)),
      ArrowDown: () => moveFocusTo(addDaysToDate(base, 7)),
      PageUp: () => moveFocusTo(shiftMonthKeepDay(-1)),
      PageDown: () => moveFocusTo(shiftMonthKeepDay(1)),
      Home: () => moveFocusTo(new Date()),
      Enter: () => commit(focusKey),
      ' ': () => commit(focusKey),
    };
    const handler = handlers[e.key];
    if (handler) {
      e.preventDefault();
      handler();
    }
  };

  const headerLabel =
    mode === 'month'
      ? isZh
        ? `${viewYear}年`
        : String(viewYear)
      : new Date(viewYear, viewMonth, 1).toLocaleDateString(getIntlLocale(lang), {
          month: 'long',
          year: 'numeric',
        });

  const subtle = dark ? 'text-white/45' : 'text-[#8e8e93]';
  const hoverCell = dark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.06]';
  const navBtn = `flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer ${
    dark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.06]'
  }`;

  const content = (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2.5">
      <div className="mb-1.5 flex items-center justify-between pl-1">
        <button
          type="button"
          onClick={() => setMode((m) => (m === 'day' ? 'month' : 'day'))}
          style={{ color: mode === 'month' ? accent : undefined }}
          className="inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-[14px] font-semibold tracking-[-0.01em] cursor-pointer"
        >
          {headerLabel}
          <ChevronRight
            className={`h-3.5 w-3.5 transition-transform duration-200 ${
              mode === 'month' ? 'rotate-90' : ''
            }`}
            style={{ color: accent }}
            strokeWidth={2.6}
          />
        </button>
        <div className="flex items-center" style={{ color: accent }}>
          <button
            type="button"
            onClick={() => shift(-1)}
            className={navBtn}
            aria-label={mode === 'month' ? t.calendarPrevYear : t.calendarPrevMonth}
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2.4} />
          </button>
          <button
            type="button"
            onClick={() => shift(1)}
            className={navBtn}
            aria-label={mode === 'month' ? t.calendarNextYear : t.calendarNextMonth}
          >
            <ChevronRight className="h-4 w-4" strokeWidth={2.4} />
          </button>
        </div>
      </div>

      {mode === 'day' ? (
        <div
          ref={gridRef}
          tabIndex={0}
          role="grid"
          aria-label={headerLabel}
          onKeyDown={handleGridKeyDown}
          className="outline-none"
        >
          <div className="grid grid-cols-7 pb-1">
            {weekdayHeaders.map((label, i) => (
              <span
                key={`${label}-${i}`}
                className={`text-center text-[10.5px] font-semibold uppercase ${subtle}`}
              >
                {label}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-0.5">
            {cells.map((cell) => {
              if (!cell.isCurrentMonth) {
                return <span key={cell.dateKey} aria-hidden="true" className="h-[32px]" />;
              }
              const key = cell.dateKey;
              const isSelected = key === value;
              const isToday = key === todayKey;
              const isDisabled = isKeyDisabled(key);
              const isFocused = keyboardNav && key === focusKey && !isSelected;
              const style: React.CSSProperties | undefined = isSelected
                ? { backgroundColor: accent, color: '#fff' }
                : isToday
                ? { color: accent, boxShadow: isFocused ? `inset 0 0 0 1.5px ${accent}` : undefined }
                : isFocused
                ? { boxShadow: `inset 0 0 0 1.5px ${accent}` }
                : undefined;
              return (
                <button
                  key={key}
                  type="button"
                  tabIndex={-1}
                  disabled={isDisabled}
                  aria-pressed={isSelected}
                  aria-label={formatDateLabel(cell.date, lang)}
                  onClick={() => commit(key)}
                  style={style}
                  className={`mx-auto flex h-[32px] w-[32px] items-center justify-center rounded-full text-[13.5px] tabular-nums transition-colors duration-100 ${
                    isSelected || isToday ? 'font-semibold' : ''
                  } ${isDisabled ? 'cursor-default opacity-25' : `cursor-pointer ${isSelected ? '' : hoverCell}`}`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1.5 py-1">
          {Array.from({ length: 12 }, (_, m) => {
            const isSelectedMonth =
              selectedDate?.getFullYear() === viewYear && selectedDate.getMonth() === m;
            const isViewMonth = m === viewMonth;
            const label = new Date(2000, m, 1).toLocaleDateString(getIntlLocale(lang), {
              month: 'short',
            });
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setViewMonth(m);
                  setMode('day');
                  window.requestAnimationFrame(() => gridRef.current?.focus({ preventScroll: true }));
                }}
                style={
                  isSelectedMonth
                    ? { backgroundColor: accent, color: '#fff' }
                    : isViewMonth
                    ? { color: accent }
                    : undefined
                }
                className={`h-[42px] rounded-[10px] text-[13.5px] transition-colors cursor-pointer ${
                  isSelectedMonth || isViewMonth ? 'font-semibold' : ''
                } ${isSelectedMonth ? '' : hoverCell}`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      <div
        className={`mt-2 flex items-center justify-between border-t pt-2 text-[12.5px] ${
          dark ? 'border-white/[0.08]' : 'border-black/[0.07]'
        }`}
      >
        <button
          type="button"
          disabled={isKeyDisabled(todayKey)}
          onClick={() => commit(todayKey)}
          style={{ color: accent }}
          className="rounded-md px-1.5 py-0.5 font-medium cursor-pointer disabled:cursor-default disabled:opacity-35"
        >
          {t.calendarToday}
        </button>
        {clearable && value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              pop.close(true);
            }}
            className={`rounded-md px-1.5 py-0.5 font-medium cursor-pointer ${subtle} ${
              dark ? 'hover:text-white/80' : 'hover:text-[#1c1c1e]'
            }`}
          >
            {isZh ? '清除' : 'Clear'}
          </button>
        )}
      </div>
    </div>
  );

  const label = selectedDate
    ? formatDateLabel(selectedDate, lang)
    : placeholder ?? (isZh ? '选择日期' : 'Select date');

  return (
    <>
      <button
        ref={pop.anchorRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={pop.open}
        aria-label={ariaLabel}
        onClick={() => (pop.open ? pop.close(false) : openPicker())}
        style={pop.open && !pop.isClosing ? { color: accent } : undefined}
        className={`inline-flex min-w-0 items-center justify-center whitespace-nowrap tabular-nums transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-[3px] ${
          dark ? 'focus-visible:ring-[#0a84ff]/35' : 'focus-visible:ring-[#007aff]/28'
        } disabled:cursor-default disabled:opacity-50 ${SIZE_CLASS[size]} ${triggerVariantClass(
          variant,
          dark
        )} ${selectedDate ? '' : subtle} ${className}`}
      >
        <span className="min-w-0 truncate">{label}</span>
      </button>
      {pop.renderLayer(content, {
        dark,
        width: 264,
        role: 'dialog',
        ariaLabel: ariaLabel ?? label,
      })}
    </>
  );
};

/* ------------------------------------------------------------------ */
/* MacTimePicker                                                       */
/* ------------------------------------------------------------------ */

interface MacTimePickerProps {
  value: string;
  onChange: (next: string) => void;
  clearable?: boolean;
  placeholder?: string;
  dark?: boolean;
  disabled?: boolean;
  size?: MacPickerSize;
  variant?: MacPickerVariant;
  className?: string;
  ariaLabel?: string;
  minuteStep?: number;
  timeFormat?: 12 | 24;
}

function parseHHMM(value: string): { h: number; m: number } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return { h, m };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

function formatTimeLabel(h: number, m: number, timeFormat: 12 | 24, isZh: boolean): string {
  if (timeFormat === 24) return `${pad2(h)}:${pad2(m)}`;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (isZh) return `${h < 12 ? '上午' : '下午'} ${h12}:${pad2(m)}`;
  return `${h12}:${pad2(m)} ${h < 12 ? 'AM' : 'PM'}`;
}

export const MacTimePicker: React.FC<MacTimePickerProps> = ({
  value,
  onChange,
  clearable = false,
  placeholder,
  dark: darkProp,
  disabled = false,
  size = 'sm',
  variant = 'filled',
  className = '',
  ariaLabel,
  minuteStep = 1,
  timeFormat: timeFormatProp,
}) => {
  const systemDark = useSystemDark();
  const dark = darkProp ?? systemDark;
  const lang = useAppStore((s) => s.settings.lang);
  const storeTimeFormat = useAppStore((s) => s.settings.timeFormat);
  const timeFormat = timeFormatProp ?? storeTimeFormat;
  const isZh = lang === 'zh-CN';
  const accent = dark ? ACCENT_DARK : ACCENT_LIGHT;
  const pop = usePickerPopover('center');
  const columnsRef = useRef<HTMLDivElement | null>(null);

  const parsed = parseHHMM(value);
  const curH = parsed?.h ?? null;
  const curM = parsed?.m ?? null;

  useLayoutEffect(() => {
    if (!pop.open || !pop.placement) return;
    const root = columnsRef.current;
    if (!root) return;
    root.querySelectorAll<HTMLElement>('[data-column]').forEach((col) => {
      const el = col.querySelector<HTMLElement>('[data-selected="true"]');
      if (el) {
        col.scrollTop = Math.max(0, el.offsetTop - col.clientHeight / 2 + el.offsetHeight / 2);
      } else {
        col.scrollTop = 0;
      }
    });
  }, [pop.open, pop.placement]);

  const emit = (h: number, m: number) => {
    const next = `${pad2(h)}:${pad2(m)}`;
    if (next !== value) onChange(next);
  };

  const hourItems = useMemo(() => {
    if (timeFormat === 24) {
      return Array.from({ length: 24 }, (_, h) => ({ key: h, label: pad2(h) }));
    }
    return [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => ({ key: h, label: String(h) }));
  }, [timeFormat]);

  const minuteItems = useMemo(() => {
    const step = Math.max(1, Math.min(30, Math.floor(minuteStep)));
    const list = Array.from({ length: Math.ceil(60 / step) }, (_, i) => i * step);
    if (curM !== null && !list.includes(curM)) list.push(curM);
    return list.sort((a, b) => a - b);
  }, [minuteStep, curM]);

  const isPM = (curH ?? 9) >= 12;

  const hourSelected = (key: number) => {
    if (curH === null) return false;
    if (timeFormat === 24) return key === curH;
    return (curH % 12 === 0 ? 12 : curH % 12) === key;
  };

  const pickHour = (key: number) => {
    const h24 = timeFormat === 24 ? key : (key % 12) + (isPM ? 12 : 0);
    emit(h24, curM ?? 0);
  };

  const pickMinute = (m: number) => {
    emit(curH ?? 9, m);
    pop.close(true);
  };

  const pickPeriod = (pm: boolean) => {
    const base = (curH ?? 9) % 12;
    emit(pm ? base + 12 : base, curM ?? 0);
  };

  const hoverItem = dark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.06]';
  const columnClass =
    'flex h-[216px] w-[54px] flex-col gap-0.5 overflow-y-auto overscroll-contain px-0.5 py-1.5 [scrollbar-width:none]';

  const renderItem = (key: string | number, label: string, isSelected: boolean, onPick: () => void) => (
    <button
      key={key}
      type="button"
      tabIndex={-1}
      data-selected={isSelected ? 'true' : undefined}
      onClick={onPick}
      style={isSelected ? { backgroundColor: accent, color: '#fff' } : undefined}
      className={`flex h-[30px] w-full shrink-0 items-center justify-center rounded-[7px] text-[13.5px] tabular-nums transition-colors duration-100 cursor-pointer ${
        isSelected ? 'font-semibold' : hoverItem
      }`}
    >
      {label}
    </button>
  );

  const divider = <div className={`my-3 w-px ${dark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />;

  const content = (
    <div className="flex flex-col p-1.5">
      <div ref={columnsRef} className="relative flex">
        <div data-column="" className={columnClass} aria-label={isZh ? '小时' : 'Hour'}>
          {hourItems.map((it) => renderItem(it.key, it.label, hourSelected(it.key), () => pickHour(it.key)))}
        </div>
        {divider}
        <div data-column="" className={columnClass} aria-label={isZh ? '分钟' : 'Minute'}>
          {minuteItems.map((m) => renderItem(m, pad2(m), curM === m, () => pickMinute(m)))}
        </div>
        {timeFormat === 12 && (
          <>
            {divider}
            <div className="flex w-[58px] flex-col justify-center gap-0.5 px-0.5">
              {renderItem('am', isZh ? '上午' : 'AM', curH !== null && !isPM, () => pickPeriod(false))}
              {renderItem('pm', isZh ? '下午' : 'PM', curH !== null && isPM, () => pickPeriod(true))}
            </div>
          </>
        )}
      </div>
      {clearable && value && (
        <div
          className={`mt-1 flex justify-end border-t px-1 pt-1.5 text-[12.5px] ${
            dark ? 'border-white/[0.08]' : 'border-black/[0.07]'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onChange('');
              pop.close(true);
            }}
            className={`rounded-md px-1.5 py-0.5 font-medium cursor-pointer ${
              dark ? 'text-white/45 hover:text-white/80' : 'text-[#8e8e93] hover:text-[#1c1c1e]'
            }`}
          >
            {isZh ? '清除' : 'Clear'}
          </button>
        </div>
      )}
    </div>
  );

  const label = parsed
    ? formatTimeLabel(parsed.h, parsed.m, timeFormat, isZh)
    : placeholder ?? (isZh ? '选择时间' : 'Select time');

  return (
    <>
      <button
        ref={pop.anchorRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={pop.open}
        aria-label={ariaLabel}
        onClick={() => (pop.open ? pop.close(false) : pop.openPicker())}
        style={pop.open && !pop.isClosing ? { color: accent } : undefined}
        className={`inline-flex min-w-0 items-center justify-center whitespace-nowrap tabular-nums transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-[3px] ${
          dark ? 'focus-visible:ring-[#0a84ff]/35' : 'focus-visible:ring-[#007aff]/28'
        } disabled:cursor-default disabled:opacity-50 ${SIZE_CLASS[size]} ${triggerVariantClass(
          variant,
          dark
        )} ${parsed ? '' : dark ? 'text-white/45' : 'text-[#8e8e93]'} ${className}`}
      >
        <span className="min-w-0 truncate">{label}</span>
      </button>
      {pop.renderLayer(content, { dark, role: 'dialog', ariaLabel: ariaLabel ?? label })}
    </>
  );
};
