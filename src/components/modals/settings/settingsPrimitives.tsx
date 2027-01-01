import React, { useRef } from 'react';
import type { IconStyle } from '../../../types';
import { useSquircle } from '../../../hooks/useSquircle';
import { normalizeHexColor } from '../../widgets/widgetTheme';

export interface SettingsStatusMsg {
  type: 'ok' | 'err';
  text: string;
}

export interface SettingsIconStyle {
  gradient: string;
  innerBorder?: string;
  glowShadow?: string;
}

export const SETTINGS_NAV_ICON_STYLES: Record<string, SettingsIconStyle> = {
  account: {
    gradient: 'linear-gradient(180deg, #409cff 0%, #0a84ff 100%)',
    innerBorder: 'inset 0 1px 0 rgba(255,255,255,0.42), inset 0 -0.5px 0 rgba(0,0,0,0.14)',
  },
  appearance: {
    gradient: 'linear-gradient(180deg, #545456 0%, #1c1c1e 100%)',
    innerBorder: 'inset 0 1px 0 rgba(255,255,255,0.28), inset 0 -0.5px 0 rgba(0,0,0,0.25)',
  },
  background: {
    gradient: 'linear-gradient(180deg, #5ac8f5 0%, #1ea5fc 100%)',
    innerBorder: 'inset 0 1px 0 rgba(255,255,255,0.48), inset 0 -0.5px 0 rgba(0,0,0,0.12)',
  },
  general: {
    gradient: 'linear-gradient(180deg, #c7c7cc 0%, #8e8e93 100%)',
    innerBorder: 'inset 0 1px 0 rgba(255,255,255,0.58), inset 0 -0.5px 0 rgba(0,0,0,0.18)',
  },
  shortcuts: {
    gradient: 'linear-gradient(180deg, #636366 0%, #3a3a3c 100%)',
    innerBorder: 'inset 0 1px 0 rgba(255,255,255,0.34), inset 0 -0.5px 0 rgba(0,0,0,0.28)',
  },
  mail: {
    gradient: 'linear-gradient(180deg, #409cff 0%, #007aff 100%)',
    innerBorder: 'inset 0 1px 0 rgba(255,255,255,0.44), inset 0 -0.5px 0 rgba(0,0,0,0.14)',
  },
  ai: {
    gradient: 'linear-gradient(180deg, #8962f8 0%, #5856d6 100%)',
    innerBorder: 'inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -0.5px 0 rgba(0,0,0,0.16)',
  },
};

interface SettingsIconBadgeProps {
  icon: React.ReactNode;
  iconStyle: SettingsIconStyle;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const SettingsIconBadge: React.FC<SettingsIconBadgeProps> = ({
  icon,
  iconStyle,
  size = 'sm',
  className = '',
}) => {
  const radius = size === 'lg' ? 15 : size === 'md' ? 8 : 6.5;
  const dimClass =
    size === 'lg'
      ? 'h-[54px] w-[54px] rounded-[15px]'
      : size === 'md'
      ? 'h-[28px] w-[28px] rounded-[8px]'
      : 'h-[22px] w-[22px] rounded-[6.5px]';
  const shadow =
    size === 'lg'
      ? '0 8px 18px rgba(0,0,0,0.12), 0 1px 3px rgba(0,0,0,0.08)'
      : '0 1px 2px rgba(0,0,0,0.12)';
  const clipRef = useRef<HTMLSpanElement | null>(null);
  useSquircle(clipRef, { radius, enabled: size !== 'sm' });

  return (
    <span
      style={{ boxShadow: shadow }}
      className={`relative inline-flex shrink-0 ${dimClass} ${className}`}
    >
      <span
        ref={clipRef}
        style={{ background: iconStyle.gradient }}
        className={`relative inline-flex h-full w-full items-center justify-center ${dimClass}`}
      >
        {icon}
      </span>
      {iconStyle.innerBorder && (
        <span
          aria-hidden="true"
          style={{ boxShadow: iconStyle.innerBorder }}
          className={`pointer-events-none absolute inset-0 ${dimClass}`}
        />
      )}
    </span>
  );
};

interface SettingsPageHeroProps {
  icon: React.ReactNode;
  iconStyle: SettingsIconStyle;
  title: string;
  description?: string;
  dark: boolean;
}

export const SettingsPageHero: React.FC<SettingsPageHeroProps> = ({
  icon,
  iconStyle,
  title,
  description,
  dark,
}) => {
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  useSquircle(surfaceRef, { radius: 18 });
  return (
    <section
      className={`rounded-[18px] ${
        dark
          ? 'shadow-[0_1px_3px_rgba(0,0,0,0.2)]'
          : 'shadow-[0_1px_3px_rgba(15,23,42,0.04)]'
      }`}
    >
      <div
        ref={surfaceRef}
        className={`flex flex-col items-center justify-center rounded-[18px] px-6 py-5 text-center ${
          dark
            ? 'bg-white/[0.055] ring-1 ring-inset ring-white/[0.09]'
            : 'bg-white ring-1 ring-inset ring-black/[0.045]'
        }`}
      >
        <SettingsIconBadge icon={icon} iconStyle={iconStyle} size="lg" />
        <h2
          className={`mt-2.5 text-[18px] font-semibold tracking-[-0.02em] ${
            dark ? 'text-white/95' : 'text-[#1c1c1e]'
          }`}
        >
          {title}
        </h2>
        {description && (
          <p
            className={`mt-1 max-w-[420px] text-[12px] leading-relaxed ${
              dark ? 'text-white/54' : 'text-[#6c6c70]'
            }`}
          >
            {description}
          </p>
        )}
      </div>
    </section>
  );
};

export function getSettingsButtonClasses(isDark: boolean) {
  const primaryBtnClass = isDark
    ? 'inline-flex h-[30px] items-center justify-center gap-1.5 rounded-full bg-[#0a84ff] hover:bg-[#409cff] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed px-3.5 text-[12.5px] font-medium text-white shadow-[0_1px_4px_rgba(10,132,255,0.3),inset_0_0.5px_0_rgba(255,255,255,0.28)] transition-[background-color,transform] duration-100 cursor-pointer'
    : 'inline-flex h-[30px] items-center justify-center gap-1.5 rounded-full bg-[#007aff] hover:bg-[#0a84ff] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed px-3.5 text-[12.5px] font-medium text-white shadow-[0_1px_3px_rgba(0,122,255,0.22),inset_0_0.5px_0_rgba(255,255,255,0.28)] transition-[background-color,transform] duration-100 cursor-pointer';

  const secondaryBtnClass = isDark
    ? 'inline-flex h-[30px] items-center justify-center gap-1.5 rounded-full bg-white/[0.11] hover:bg-white/[0.17] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed px-3.5 text-[12.5px] font-medium text-white/92 ring-1 ring-inset ring-white/[0.12] shadow-[0_1px_2px_rgba(0,0,0,0.22),inset_0_0.5px_0_rgba(255,255,255,0.1)] transition-[background-color,transform] duration-100 cursor-pointer'
    : 'inline-flex h-[30px] items-center justify-center gap-1.5 rounded-full bg-white hover:bg-[#f2f2f7] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed px-3.5 text-[12.5px] font-medium text-[#1c1c1e] ring-1 ring-inset ring-black/[0.09] shadow-[0_1px_2px_rgba(0,0,0,0.045)] transition-[background-color,transform] duration-100 cursor-pointer';

  const destructiveSubtleBtnClass = isDark
    ? 'inline-flex h-[30px] items-center justify-center gap-1.5 rounded-full bg-[#ff453a]/16 hover:bg-[#ff453a]/24 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed px-3.5 text-[12.5px] font-medium text-[#ff6961] ring-1 ring-inset ring-[#ff453a]/25 transition-[background-color,transform] duration-100 cursor-pointer'
    : 'inline-flex h-[30px] items-center justify-center gap-1.5 rounded-full bg-[#ff3b30]/[0.08] hover:bg-[#ff3b30]/[0.14] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed px-3.5 text-[12.5px] font-medium text-[#d70015] ring-1 ring-inset ring-[#ff3b30]/20 transition-[background-color,transform] duration-100 cursor-pointer';

  const destructiveSolidBtnClass = isDark
    ? 'inline-flex h-[30px] items-center justify-center gap-1.5 rounded-full bg-[#ff453a] hover:bg-[#ff6961] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed px-3.5 text-[12.5px] font-medium text-white shadow-[0_1px_3px_rgba(0,0,0,0.28)] transition-[background-color,transform] duration-100 cursor-pointer'
    : 'inline-flex h-[30px] items-center justify-center gap-1.5 rounded-full bg-[#ff3b30] hover:bg-[#d70015] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed px-3.5 text-[12.5px] font-medium text-white shadow-[0_1px_3px_rgba(255,59,48,0.22)] transition-[background-color,transform] duration-100 cursor-pointer';

  const selectedThumbRing = isDark
    ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#1c1c1e]'
    : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-white';

  return {
    primaryBtnClass,
    secondaryBtnClass,
    destructiveSubtleBtnClass,
    destructiveSolidBtnClass,
    selectedThumbRing,
  };
}

export function getSettingsFieldClass(isDark: boolean): string {
  return isDark
    ? 'rounded-[10px] bg-white/[0.07] px-3 py-1.5 text-[12.5px] text-white/92 placeholder:text-white/36 ring-1 ring-inset ring-white/[0.11] outline-none transition focus:bg-white/[0.10] focus:ring-[2px] focus:ring-[#0a84ff]/75 disabled:opacity-45 disabled:cursor-not-allowed'
    : 'rounded-[10px] bg-black/[0.04] px-3 py-1.5 text-[12.5px] text-[#1c1c1e] placeholder:text-[#8e8e93] ring-1 ring-inset ring-black/[0.06] outline-none transition focus:bg-white focus:ring-[2px] focus:ring-[#007aff]/60 disabled:opacity-45 disabled:cursor-not-allowed';
}

interface SettingsGroupProps {
  title?: string;
  trailing?: React.ReactNode;
  footer?: React.ReactNode;
  dark: boolean;
  children: React.ReactNode;
}

export const SettingsGroup: React.FC<SettingsGroupProps> = ({
  title,
  trailing,
  footer,
  dark,
  children,
}) => {
  const groupSurfaceRef = useRef<HTMLDivElement | null>(null);
  useSquircle(groupSurfaceRef, { radius: 16 });
  return (
    <section className="min-w-0 space-y-1.5">
      {(title || trailing) && (
        <div className="flex min-w-0 items-center justify-between gap-2 px-2">
          {title ? (
            <h3
              className={`truncate text-[12.5px] font-semibold tracking-[-0.008em] ${
                dark ? 'text-white/78' : 'text-[#1c1c1e]/82'
              }`}
            >
              {title}
            </h3>
          ) : (
            <span />
          )}
          {trailing && <div className="shrink-0">{trailing}</div>}
        </div>
      )}
      <div
        className={`min-w-0 rounded-[16px] ${
          dark
            ? 'shadow-[0_1px_2px_rgba(0,0,0,0.18)]'
            : 'shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
        }`}
      >
        <div
          ref={groupSurfaceRef}
          className={`min-w-0 overflow-hidden rounded-[16px] ${
            dark
              ? 'bg-white/[0.055] ring-1 ring-inset ring-white/[0.09]'
              : 'bg-white ring-1 ring-inset ring-black/[0.045]'
          }`}
        >
          {children}
        </div>
      </div>
      {footer && (
        <div
          className={`px-2 pt-0.5 text-[11.5px] leading-relaxed break-words ${
            dark ? 'text-white/46' : 'text-[#6c6c70]'
          }`}
        >
          {footer}
        </div>
      )}
    </section>
  );
};

interface SettingsRowProps {
  label: React.ReactNode;
  description?: string;
  dark: boolean;
  divided?: boolean;
  controlClassName?: string;
  children: React.ReactNode;
}

export const SettingsRow: React.FC<SettingsRowProps> = ({
  label,
  description,
  dark,
  divided = false,
  controlClassName = 'flex shrink-0 items-center gap-2',
  children,
}) => (
  <div
    className={`relative flex min-h-[46px] min-w-0 items-center justify-between gap-4 px-4 py-2.5 ${
      divided
        ? `before:pointer-events-none before:absolute before:top-0 before:left-4 before:right-4 before:h-px ${
            dark ? 'before:bg-white/[0.07]' : 'before:bg-black/[0.055]'
          }`
        : ''
    }`}
  >
    <div className="min-w-0">
      <div
        className={`text-[13px] font-normal leading-snug ${
          dark ? 'text-white/92' : 'text-[#1c1c1e]'
        }`}
      >
        {label}
      </div>
      {description && (
        <div
          className={`mt-0.5 text-[11px] leading-snug break-words ${
            dark ? 'text-white/46' : 'text-[#8e8e93]'
          }`}
        >
          {description}
        </div>
      )}
    </div>
    <div className={controlClassName}>{children}</div>
  </div>
);

interface ColorSwatchesProps {
  colors: ReadonlyArray<string>;
  value: string;
  onChange: (color: string) => void;
  dark: boolean;
}

export const ColorSwatches: React.FC<ColorSwatchesProps> = ({ colors, value, onChange, dark }) => {
  const normalizedValue = normalizeHexColor(value, colors[0] ?? '#007aff');
  const isCustomActive = !colors.some(
    (color) => color.toLowerCase() === normalizedValue.toLowerCase()
  );
  const ringClass = dark
    ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#242426]'
    : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-white';
  return (
    <div className="flex flex-wrap items-center gap-2">
      {colors.map((color) => {
        const active = normalizedValue.toLowerCase() === color.toLowerCase();
        return (
          <button
            key={color}
            type="button"
            onClick={() => onChange(color)}
            style={{ backgroundColor: color }}
            aria-label={color}
            className={`h-[17px] w-[17px] rounded-full transition-transform active:scale-90 cursor-pointer ${
              active
                ? ringClass
                : dark
                ? 'ring-1 ring-inset ring-white/24'
                : 'ring-1 ring-inset ring-black/14'
            }`}
          />
        );
      })}
      <label
        aria-label={normalizedValue}
        title={normalizedValue}
        className={`relative flex h-[18px] w-[18px] items-center justify-center overflow-hidden rounded-full cursor-pointer transition-transform active:scale-90 ${
          isCustomActive
            ? ringClass
            : dark
            ? 'ring-1 ring-white/20'
            : 'ring-1 ring-black/14'
        }`}
        style={{
          background:
            'conic-gradient(#ff3b30, #ff9500, #ffcc00, #34c759, #007aff, #af52de, #ff3b30)',
        }}
      >
        {isCustomActive && (
          <span
            aria-hidden="true"
            className="pointer-events-none h-[9px] w-[9px] rounded-full ring-1 ring-white/85 shadow-sm"
            style={{ backgroundColor: normalizedValue }}
          />
        )}
        <input
          type="color"
          value={normalizedValue}
          onChange={(e) => onChange(normalizeHexColor(e.target.value, normalizedValue))}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
    </div>
  );
};

interface IconStyleCardProps {
  id: IconStyle;
  label: string;
  active: boolean;
  dark: boolean;
  onSelect: () => void;
}

export const IconStyleCard: React.FC<IconStyleCardProps> = ({
  id,
  label,
  active,
  dark,
  onSelect,
}) => {
  const previewSurface =
    id === 'dark'
      ? {
          canvasClass: dark ? 'bg-[#1c1c1e]' : 'bg-[#242426]',
          tiles: ['#2c2c2e', '#242426', '#363638', '#242426'],
          dotColors: ['#0a84ff', '#30d158', '#ff9f0a', '#5e5ce6'],
        }
      : {
          canvasClass: dark ? 'bg-[#2c2c2e]' : 'bg-[#ebebf0]',
          tiles: ['#007aff', '#34c759', '#ff9500', '#5856d6'],
          dotColors: ['#ffffff', '#ffffff', '#ffffff', '#ffffff'],
        };

  return (
    <button
      type="button"
      onClick={onSelect}
      className="group flex w-[84px] flex-col items-center gap-1.5 text-center cursor-pointer"
    >
      <div
        className={`relative grid h-[56px] w-full grid-cols-2 place-items-center gap-1.5 overflow-hidden rounded-[11px] px-3 py-2 transition ${
          previewSurface.canvasClass
        } ${
          active
            ? dark
              ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#242426]'
              : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-white'
            : dark
            ? 'ring-1 ring-inset ring-white/14 group-hover:ring-white/26'
            : 'ring-1 ring-inset ring-black/10 group-hover:ring-black/20'
        }`}
      >
        {previewSurface.tiles.map((tileBg, index) => (
          <span
            key={index}
            style={{ backgroundColor: tileBg }}
            className="flex h-[16px] w-[16px] items-center justify-center rounded-[4.5px] shadow-[0_1px_2px_rgba(0,0,0,0.18),inset_0_0.5px_0_rgba(255,255,255,0.25)]"
          >
            <span
              className="h-[6px] w-[6px] rounded-full"
              style={{ backgroundColor: previewSurface.dotColors[index] }}
            />
          </span>
        ))}
      </div>
      <span
        className={`text-[11.5px] font-medium transition-colors ${
          active
            ? dark
              ? 'text-[#0a84ff]'
              : 'text-[#007aff]'
            : dark
            ? 'text-white/70 group-hover:text-white/92'
            : 'text-[#48484a] group-hover:text-[#1c1c1e]'
        }`}
      >
        {label}
      </span>
    </button>
  );
};
