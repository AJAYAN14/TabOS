import React from 'react';
import type { IconStyle } from '../../../types';
import { normalizeHexColor } from '../../widgets/widgetTheme';

export interface SettingsStatusMsg {
  type: 'ok' | 'err';
  text: string;
}

export function getSettingsButtonClasses(isDark: boolean) {
  const primaryBtnClass = isDark
    ? 'inline-flex h-[28px] items-center justify-center gap-1.5 rounded-[7px] bg-[#0a84ff] hover:bg-[#1a8eff] active:brightness-95 disabled:opacity-45 disabled:cursor-not-allowed px-3 text-[12.5px] font-medium text-white shadow-[0_0.5px_1.5px_rgba(0,0,0,0.32),inset_0_0.5px_0_rgba(255,255,255,0.24)] transition-colors cursor-pointer'
    : 'inline-flex h-[28px] items-center justify-center gap-1.5 rounded-[7px] bg-[#007aff] hover:bg-[#006ee6] active:brightness-95 disabled:opacity-45 disabled:cursor-not-allowed px-3 text-[12.5px] font-medium text-white shadow-[0_0.5px_1.5px_rgba(0,0,0,0.12),inset_0_0.5px_0_rgba(255,255,255,0.26)] transition-colors cursor-pointer';

  const secondaryBtnClass = isDark
    ? 'inline-flex h-[28px] items-center justify-center gap-1.5 rounded-[7px] bg-white/[0.11] hover:bg-white/[0.16] active:brightness-95 disabled:opacity-45 disabled:cursor-not-allowed px-3 text-[12.5px] font-medium text-white/90 ring-1 ring-inset ring-white/[0.12] shadow-[0_0.5px_1px_rgba(0,0,0,0.24),inset_0_0.5px_0_rgba(255,255,255,0.1)] transition-colors cursor-pointer'
    : 'inline-flex h-[28px] items-center justify-center gap-1.5 rounded-[7px] bg-white hover:bg-[#f7f7f8] active:brightness-95 disabled:opacity-45 disabled:cursor-not-allowed px-3 text-[12.5px] font-medium text-[#1d1d1f] ring-1 ring-inset ring-black/[0.11] shadow-[0_0.5px_1.5px_rgba(0,0,0,0.05)] transition-colors cursor-pointer';

  const destructiveSubtleBtnClass = isDark
    ? 'inline-flex h-[28px] items-center justify-center gap-1.5 rounded-[7px] bg-[#ff453a]/16 hover:bg-[#ff453a]/24 active:brightness-95 disabled:opacity-45 disabled:cursor-not-allowed px-3 text-[12.5px] font-medium text-[#ff6961] ring-1 ring-inset ring-[#ff453a]/25 transition-colors cursor-pointer'
    : 'inline-flex h-[28px] items-center justify-center gap-1.5 rounded-[7px] bg-[#ff3b30]/[0.08] hover:bg-[#ff3b30]/[0.14] active:brightness-95 disabled:opacity-45 disabled:cursor-not-allowed px-3 text-[12.5px] font-medium text-[#d70015] ring-1 ring-inset ring-[#ff3b30]/20 transition-colors cursor-pointer';

  const destructiveSolidBtnClass = isDark
    ? 'inline-flex h-[28px] items-center justify-center gap-1.5 rounded-[7px] bg-[#ff453a] hover:bg-[#ff5e54] active:brightness-95 disabled:opacity-45 disabled:cursor-not-allowed px-3 text-[12.5px] font-medium text-white shadow-[0_0.5px_1.5px_rgba(0,0,0,0.28)] transition-colors cursor-pointer'
    : 'inline-flex h-[28px] items-center justify-center gap-1.5 rounded-[7px] bg-[#ff3b30] hover:bg-[#e02d23] active:brightness-95 disabled:opacity-45 disabled:cursor-not-allowed px-3 text-[12.5px] font-medium text-white shadow-[0_0.5px_1.5px_rgba(0,0,0,0.14)] transition-colors cursor-pointer';

  const selectedThumbRing = isDark
    ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#1f2024]'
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
    ? 'rounded-[7px] bg-white/[0.07] px-2.5 py-1.5 text-[12.5px] text-white/92 placeholder:text-white/34 ring-1 ring-inset ring-white/[0.11] outline-none transition focus:bg-white/[0.10] focus:ring-[2px] focus:ring-[#0a84ff]/75 disabled:opacity-45 disabled:cursor-not-allowed'
    : 'rounded-[7px] bg-black/[0.035] px-2.5 py-1.5 text-[12.5px] text-[#1d1d1f] placeholder:text-[#86868b] ring-1 ring-inset ring-black/[0.08] outline-none transition focus:bg-white focus:ring-[2px] focus:ring-[#007aff]/65 disabled:opacity-45 disabled:cursor-not-allowed';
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
}) => (
  <section className="min-w-0 space-y-1.5">
    {(title || trailing) && (
      <div className="flex min-w-0 items-center justify-between gap-2 px-1">
        {title ? (
          <h3
            className={`truncate text-[12px] font-semibold tracking-[-0.006em] ${
              dark ? 'text-white/82' : 'text-[#1d1d1f]/86'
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
      className={`min-w-0 overflow-hidden rounded-[11px] ${
        dark
          ? 'bg-white/[0.055] ring-1 ring-inset ring-white/[0.085]'
          : 'bg-white/90 ring-1 ring-inset ring-black/[0.065] shadow-[0_0.5px_1.5px_rgba(0,0,0,0.03)]'
      }`}
    >
      {children}
    </div>
    {footer && (
      <div
        className={`px-1 pt-0.5 text-[11.5px] leading-relaxed break-words ${
          dark ? 'text-white/46' : 'text-[#6e6e73]'
        }`}
      >
        {footer}
      </div>
    )}
  </section>
);

interface SettingsRowProps {
  label: string;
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
    className={`relative flex min-h-[42px] min-w-0 items-center justify-between gap-4 px-3.5 py-2 ${
      divided
        ? `before:pointer-events-none before:absolute before:top-0 before:left-3.5 before:right-3.5 before:h-px ${
            dark ? 'before:bg-white/[0.075]' : 'before:bg-black/[0.06]'
          }`
        : ''
    }`}
  >
    <div className="min-w-0">
      <div
        className={`text-[13px] font-normal leading-snug ${
          dark ? 'text-white/92' : 'text-[#1d1d1f]'
        }`}
      >
        {label}
      </div>
      {description && (
        <div
          className={`mt-0.5 text-[11px] leading-snug break-words ${
            dark ? 'text-white/46' : 'text-[#86868b]'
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
    ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#24252a]'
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
          canvasClass: dark ? 'bg-[#17181c]' : 'bg-[#232429]',
          tiles: ['#2c2e35', '#272930', '#31333b', '#25272e'],
          dotColors: ['#0a84ff', '#30d158', '#ff9f0a', '#5e5ce6'],
        }
      : {
          canvasClass: dark ? 'bg-[#2b2d34]' : 'bg-[#eef0f4]',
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
        className={`relative grid h-[54px] w-full grid-cols-2 place-items-center gap-1.5 overflow-hidden rounded-[8px] px-3 py-2 transition ${
          previewSurface.canvasClass
        } ${
          active
            ? dark
              ? 'ring-2 ring-[#0a84ff] ring-offset-1 ring-offset-[#222328]'
              : 'ring-2 ring-[#007aff] ring-offset-1 ring-offset-white'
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
            : 'text-[#48484a] group-hover:text-[#1d1d1f]'
        }`}
      >
        {label}
      </span>
    </button>
  );
};
