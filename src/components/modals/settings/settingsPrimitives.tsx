import React from 'react';
import type { IconStyle } from '../../../types';
import { normalizeHexColor } from '../../widgets/widgetTheme';

export interface SettingsStatusMsg {
  type: 'ok' | 'err';
  text: string;
}

export function getSettingsButtonClasses(isDark: boolean) {
  const primaryBtnClass = isDark
    ? 'inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0a84ff] hover:bg-[#1a8eff] active:scale-[0.97] disabled:opacity-45 px-4 py-1.5 text-[12.5px] font-medium text-white shadow-[0_2px_8px_rgba(10,132,255,0.34),inset_0_0.5px_0_rgba(255,255,255,0.32)] transition cursor-pointer'
    : 'inline-flex items-center justify-center gap-1.5 rounded-full bg-[#007aff] hover:bg-[#006be0] active:scale-[0.97] disabled:opacity-45 px-4 py-1.5 text-[12.5px] font-medium text-white shadow-[0_2px_8px_rgba(0,122,255,0.28),inset_0_0.5px_0_rgba(255,255,255,0.32)] transition cursor-pointer';

  const secondaryBtnClass = isDark
    ? 'inline-flex items-center justify-center gap-1.5 rounded-full bg-white/[0.11] hover:bg-white/[0.17] active:scale-[0.97] disabled:opacity-45 px-3.5 py-1.5 text-[12.5px] font-medium text-white/92 ring-1 ring-inset ring-white/[0.12] shadow-[inset_0_0.5px_0_rgba(255,255,255,0.16)] transition cursor-pointer'
    : 'inline-flex items-center justify-center gap-1.5 rounded-full bg-white/90 hover:bg-white active:scale-[0.97] disabled:opacity-45 px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] ring-1 ring-inset ring-black/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition cursor-pointer';

  const selectedThumbRing = isDark
    ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#1e1e22]'
    : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-[#f4f5f7]';

  return { primaryBtnClass, secondaryBtnClass, selectedThumbRing };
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
  <section className="space-y-2">
    {(title || trailing) && (
      <div className="flex items-center justify-between gap-2 px-1.5">
        {title ? (
          <h3
            className={`text-[12px] font-semibold tracking-[-0.008em] ${
              dark ? 'text-white/56' : 'text-[#6e6e73]'
            }`}
          >
            {title}
          </h3>
        ) : (
          <span />
        )}
        {trailing}
      </div>
    )}
    <div
      className={`overflow-hidden rounded-[14px] ${
        dark
          ? 'bg-white/[0.055] ring-1 ring-inset ring-white/[0.085]'
          : 'bg-white/78 ring-1 ring-inset ring-black/[0.055] shadow-[0_1px_2px_rgba(15,23,42,0.035)]'
      }`}
    >
      {children}
    </div>
    {footer && (
      <p
        className={`px-1.5 pt-0.5 text-[11px] leading-relaxed ${
          dark ? 'text-white/44' : 'text-[#86868b]'
        }`}
      >
        {footer}
      </p>
    )}
  </section>
);

interface SettingsRowProps {
  label: string;
  description?: string;
  dark: boolean;
  divided?: boolean;
  children: React.ReactNode;
}

export const SettingsRow: React.FC<SettingsRowProps> = ({
  label,
  description,
  dark,
  divided = false,
  children,
}) => (
  <div
    className={`relative flex min-h-[46px] items-center justify-between gap-4 px-4 py-2.5 ${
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
          dark ? 'text-white/92' : 'text-[#1d1d1f]'
        }`}
      >
        {label}
      </div>
      {description && (
        <div
          className={`mt-0.5 text-[11px] leading-snug ${
            dark ? 'text-white/48' : 'text-[#86868b]'
          }`}
        >
          {description}
        </div>
      )}
    </div>
    <div className="flex shrink-0 items-center gap-2.5">{children}</div>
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
    ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#26262b]'
    : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-white';
  return (
    <div className="flex items-center gap-2">
      {colors.map((color) => {
        const active = normalizedValue.toLowerCase() === color.toLowerCase();
        return (
          <button
            key={color}
            type="button"
            onClick={() => onChange(color)}
            style={{ backgroundColor: color }}
            aria-label={color}
            className={`h-[18px] w-[18px] rounded-full transition-transform active:scale-90 cursor-pointer ${
              active
                ? ringClass
                : dark
                ? 'ring-1 ring-inset ring-white/25'
                : 'ring-1 ring-inset ring-black/15'
            }`}
          />
        );
      })}
      <label
        aria-label={normalizedValue}
        title={normalizedValue}
        className={`relative flex h-[20px] w-[20px] items-center justify-center overflow-hidden rounded-full cursor-pointer transition-transform active:scale-90 ${
          isCustomActive
            ? ringClass
            : dark
            ? 'ring-1 ring-white/20'
            : 'ring-1 ring-black/15'
        }`}
        style={{
          background:
            'conic-gradient(#ff3b30, #ff9500, #ffcc00, #34c759, #007aff, #af52de, #ff3b30)',
        }}
      >
        {isCustomActive && (
          <span
            aria-hidden="true"
            className="pointer-events-none h-[10px] w-[10px] rounded-full ring-1 ring-white/85 shadow-sm"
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
          bg: 'linear-gradient(155deg, #2b2c32 0%, #16171c 100%)',
          tiles: ['#30323a', '#262830', '#383a44', '#22242b'],
          dotColors: ['#0a84ff', '#30d158', '#ff9f0a', '#bf5af2'],
        }
      : {
          bg: 'linear-gradient(145deg, #dbeafe 0%, #ede9fe 55%, #fce7f3 100%)',
          tiles: ['#007aff', '#34c759', '#ff9500', '#af52de'],
          dotColors: ['#ffffff', '#ffffff', '#ffffff', '#ffffff'],
        };

  return (
    <button
      type="button"
      onClick={onSelect}
      className="group flex flex-col items-center gap-2 text-center cursor-pointer"
    >
      <div
        style={{ background: previewSurface.bg }}
        className={`relative grid aspect-[16/11] w-full grid-cols-2 place-items-center gap-2 overflow-hidden rounded-[12px] p-3 transition ${
          active
            ? dark
              ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#222227]'
              : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-[#f4f5f7]'
            : dark
            ? 'ring-1 ring-inset ring-white/14 group-hover:ring-white/28'
            : 'ring-1 ring-inset ring-black/10 group-hover:ring-black/22'
        }`}
      >
        {previewSurface.tiles.map((tileBg, index) => (
          <span
            key={index}
            style={{ backgroundColor: tileBg }}
            className="flex h-6 w-6 items-center justify-center rounded-[7px] shadow-[0_2px_6px_rgba(0,0,0,0.16),inset_0_0.5px_0_rgba(255,255,255,0.3)]"
          >
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: previewSurface.dotColors[index] }}
            />
          </span>
        ))}
      </div>
      <span
        className={`text-[12px] font-medium transition-colors ${
          active
            ? dark
              ? 'text-[#0a84ff]'
              : 'text-[#007aff]'
            : dark
            ? 'text-white/75 group-hover:text-white/95'
            : 'text-[#3a3a3c] group-hover:text-[#1d1d1f]'
        }`}
      >
        {label}
      </span>
    </button>
  );
};
