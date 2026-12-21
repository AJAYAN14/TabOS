import type React from 'react';
import type { WidgetType } from '../../types';

export const MAC_SYSTEM_FONT =
  '"San Francisco Display", "San Francisco Text", "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif';

export const MAC_ROUNDED_FONT =
  'ui-rounded, "SF Pro Rounded", "San Francisco Display", "San Francisco Text", "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';

export const MAC_WIDGET_RADIUS_CLASS = 'rounded-[clamp(18px,2.4vmin,24px)]';

export const MAC_BLUE = '#007aff';
export const MAC_BLUE_DARK = '#0a84ff';
export const MAC_RED = '#ff3b30';
export const MAC_RED_DARK = '#ff453a';

export type ResolvedMacSurface = 'light' | 'dark' | 'glass';

export function resolveMacSurface(
  appearance: 'auto' | 'light' | 'dark' | 'glass' | 'tinted' | undefined,
  systemDark: boolean,
  fallbackAuto = true
): ResolvedMacSurface {
  if (appearance === 'glass') return 'glass';
  if (appearance === 'light') return 'light';
  if (appearance === 'dark') return 'dark';
  if (appearance === 'auto' || fallbackAuto) {
    return systemDark ? 'dark' : 'light';
  }
  return 'light';
}

export function isDarkMacSurface(mode: ResolvedMacSurface): boolean {
  return mode === 'dark' || mode === 'glass';
}

export function getMacWidgetSurfaceStyle(mode: ResolvedMacSurface): React.CSSProperties {
  if (mode === 'glass') {
    return {
      background:
        'var(--widget-glass-bg, linear-gradient(155deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0.06) 46%, rgba(16, 18, 24, 0.14) 100%), rgba(24, 26, 32, 0.28))',
      backdropFilter: 'blur(28px) saturate(200%)',
      WebkitBackdropFilter: 'blur(28px) saturate(200%)',
      boxShadow:
        '0 14px 36px rgba(0, 0, 0, 0.26), inset 0 1px 0.5px var(--glass-highlight, rgba(255, 255, 255, 0.46)), inset 0 -1px 0 rgba(255, 255, 255, 0.1), inset 0 0 0 1px var(--widget-glass-border, rgba(255, 255, 255, 0.28))',
    };
  }
  if (mode === 'dark') {
    return {
      backgroundColor: 'rgba(28, 28, 30, 0.68)',
      backdropFilter: 'blur(26px) saturate(185%)',
      WebkitBackdropFilter: 'blur(26px) saturate(185%)',
      boxShadow:
        '0 14px 36px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.16), inset 0 0 0 1px rgba(255, 255, 255, 0.11)',
    };
  }
  return {
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    backdropFilter: 'blur(26px) saturate(185%)',
    WebkitBackdropFilter: 'blur(26px) saturate(185%)',
    boxShadow:
      '0 12px 30px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.8), inset 0 0 0 1px rgba(255, 255, 255, 0.56)',
  };
}

export interface WidgetSizeOption {
  w: number;
  h: number;
  key: 'small' | 'medium' | 'large';
}

const WIDGET_SIZE_MAP: Partial<Record<WidgetType, WidgetSizeOption[]>> = {
  calendar: [
    { w: 1, h: 1, key: 'small' },
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  clock: [
    { w: 1, h: 1, key: 'small' },
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  search: [{ w: 2, h: 1, key: 'medium' }],
  todo: [
    { w: 1, h: 1, key: 'small' },
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  notepad: [
    { w: 1, h: 1, key: 'small' },
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  habits: [
    { w: 1, h: 1, key: 'small' },
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  image: [
    { w: 1, h: 1, key: 'small' },
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  countdown: [
    { w: 1, h: 1, key: 'small' },
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  weather: [
    { w: 1, h: 1, key: 'small' },
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  shortcuts: [
    { w: 1, h: 1, key: 'small' },
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  audio: [
    { w: 1, h: 1, key: 'small' },
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  calculator: [
    { w: 1, h: 1, key: 'small' },
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  rss: [
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  tabs: [
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  history: [
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  'bookmarks-folder': [
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  'screen-time': [
    { w: 1, h: 1, key: 'small' },
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  downloads: [
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  translate: [
    { w: 1, h: 1, key: 'small' },
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
  stack: [
    { w: 1, h: 1, key: 'small' },
    { w: 2, h: 1, key: 'medium' },
    { w: 2, h: 2, key: 'large' },
  ],
};

export function getWidgetSupportedSizes(type: WidgetType): WidgetSizeOption[] {
  return WIDGET_SIZE_MAP[type] ?? [];
}

export function getStackSupportedSizes(items: Array<{ type: WidgetType }>): WidgetSizeOption[] {
  const base = WIDGET_SIZE_MAP.stack ?? [];
  if (items.length === 0) return base;
  return base.filter((opt) =>
    items.every((child) => {
      const childSizes = getWidgetSupportedSizes(child.type);
      return childSizes.some((s) => s.w === opt.w && s.h === opt.h);
    })
  );
}
