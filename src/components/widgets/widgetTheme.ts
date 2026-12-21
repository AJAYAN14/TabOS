import type React from 'react';
import type { IconStyle, WidgetStyle, WidgetType } from '../../types';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useAppStore } from '../../store/useAppStore';

export function normalizeHexColor(
  value: unknown,
  fallback = '#007aff'
): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  const shortMatch = trimmed.match(/^#([0-9a-f]{3})$/i);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].toLowerCase().split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

export interface IconTileAppearance {
  style: IconStyle;
  tileBg?: string;
  tileStyle: React.CSSProperties;
  getMediaStyle: (fullBleed?: boolean) => React.CSSProperties | undefined;
  letterFill: string;
  overlayRingShadow?: string;
  folderSurfaceStyle?: React.CSSProperties;
  getSystemButtonAppearance: (isDark: boolean) => {
    style: React.CSSProperties;
    iconColor: string;
    overlayRingShadow?: string;
  };
}

export function getIconTileAppearance(
  iconStyle: IconStyle = 'default'
): IconTileAppearance {
  if (iconStyle === 'dark') {
    const overlayRingShadow =
      'inset 0 1px 0 rgba(255,255,255,0.16), inset 0 0 0 1px rgba(255,255,255,0.09)';
    return {
      style: 'dark',
      tileBg: '#1c1d22',
      tileStyle: {
        backgroundImage: 'linear-gradient(155deg, #2a2c34 0%, #17181d 100%)',
      },
      getMediaStyle: (fullBleed) => ({
        filter: fullBleed
          ? 'brightness(0.84) contrast(1.08)'
          : 'brightness(0.92) contrast(1.06)',
      }),
      letterFill: '#ffffff',
      overlayRingShadow,
      folderSurfaceStyle: {
        background:
          'linear-gradient(155deg, rgba(36, 38, 46, 0.78) 0%, rgba(20, 21, 26, 0.72) 100%)',
        boxShadow:
          'inset 0 1px 0 rgba(255, 255, 255, 0.18), inset 0 0 0 1px rgba(255, 255, 255, 0.10)',
      },
      getSystemButtonAppearance: () => ({
        style: {
          backgroundColor: '#1c1d22',
          backgroundImage: 'linear-gradient(155deg, #2a2c34 0%, #17181d 100%)',
        },
        iconColor: 'rgba(255, 255, 255, 0.90)',
        overlayRingShadow,
      }),
    };
  }

  return {
    style: 'default',
    tileStyle: {},
    getMediaStyle: () => undefined,
    letterFill: '#ffffff',
    getSystemButtonAppearance: (isDark: boolean) => ({
      style: {
        backgroundColor: isDark ? '#2c2c2e' : '#ffffff',
      },
      iconColor: isDark ? 'rgba(255, 255, 255, 0.90)' : '#1d1d1f',
    }),
  };
}

export const MAC_SYSTEM_FONT =
  '"San Francisco Display", "San Francisco Text", "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif';

export const MAC_ROUNDED_FONT =
  'ui-rounded, "SF Pro Rounded", "San Francisco Display", "San Francisco Text", "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';

export const MAC_WIDGET_RADIUS_CLASS = 'rounded-[clamp(20px,2.75vmin,28px)]';
export const MAC_ICON_RADIUS_CLASS = 'rounded-[25.6%]';

export const MAC_BLUE = '#007aff';
export const MAC_BLUE_DARK = '#0a84ff';
export const MAC_RED = '#ff3b30';
export const MAC_RED_DARK = '#ff453a';

export type ResolvedColorScheme = 'light' | 'dark';

export interface ResolvedWidgetSurface {
  isDark: boolean;
  isGlass: boolean;
  colorScheme: ResolvedColorScheme;
  style: WidgetStyle;
}

export function resolveWidgetSurface(
  isDark: boolean,
  style: WidgetStyle = 'glass'
): ResolvedWidgetSurface {
  return {
    isDark,
    isGlass: style === 'glass',
    colorScheme: isDark ? 'dark' : 'light',
    style,
  };
}

export function useWidgetSurface(): ResolvedWidgetSurface {
  const isDark = useSystemDark();
  const style = useAppStore((s) => s.settings.widgetStyle ?? 'glass');
  return resolveWidgetSurface(isDark, style);
}

export function getWidgetSurfaceStyle(
  surface: Pick<ResolvedWidgetSurface, 'isDark' | 'isGlass'>
): React.CSSProperties {
  if (surface.isGlass) {
    if (surface.isDark) {
      return {
        background:
          'var(--widget-glass-dark-bg, linear-gradient(155deg, rgba(44, 44, 48, 0.56) 0%, rgba(22, 22, 26, 0.48) 100%))',
        backdropFilter: 'blur(30px) saturate(190%)',
        WebkitBackdropFilter: 'blur(30px) saturate(190%)',
        boxShadow:
          '0 14px 36px rgba(0, 0, 0, 0.34), inset 0 1px 0.5px rgba(255, 255, 255, 0.22), inset 0 -1px 0 rgba(255, 255, 255, 0.06), inset 0 0 0 1px rgba(255, 255, 255, 0.14)',
      };
    }
    return {
      background:
        'var(--widget-glass-light-bg, linear-gradient(155deg, rgba(255, 255, 255, 0.68) 0%, rgba(255, 255, 255, 0.48) 100%))',
      backdropFilter: 'blur(30px) saturate(190%)',
      WebkitBackdropFilter: 'blur(30px) saturate(190%)',
      boxShadow:
        '0 12px 32px rgba(15, 23, 42, 0.14), inset 0 1px 0.5px rgba(255, 255, 255, 0.82), inset 0 -1px 0 rgba(255, 255, 255, 0.2), inset 0 0 0 1px rgba(255, 255, 255, 0.5)',
    };
  }

  if (surface.isDark) {
    return {
      backgroundColor: '#1c1c1e',
      boxShadow:
        '0 14px 34px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.08), inset 0 0 0 1px rgba(255, 255, 255, 0.08)',
    };
  }

  return {
    backgroundColor: '#ffffff',
    boxShadow:
      '0 10px 28px rgba(15, 23, 42, 0.10), inset 0 0 0 1px rgba(0, 0, 0, 0.06)',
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
