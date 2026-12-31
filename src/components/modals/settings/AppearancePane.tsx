import React from 'react';
import { Palette } from 'lucide-react';
import type { IconStyle, ThemeMode } from '../../../types';
import { useAppStore } from '../../../store/useAppStore';
import { FONT_COLOR_SWATCHES } from '../../../data/presets';
import { useT } from '../../../i18n';
import { MacSegmentedControl } from '../../ui/Modal';
import {
  ColorSwatches,
  IconStyleCard,
  SETTINGS_NAV_ICON_STYLES,
  SettingsGroup,
  SettingsPageHero,
  SettingsRow,
} from './settingsPrimitives';

interface AppearancePaneProps {
  isDark: boolean;
}

const MiniWindowScene: React.FC<{ variant: 'light' | 'dark' }> = ({ variant }) => {
  const light = variant === 'light';
  return (
    <div
      className={`relative h-full w-full p-1.5 ${
        light ? 'bg-[#d8d8dc]' : 'bg-[#1c1c1e]'
      }`}
    >
      <div
        className={`flex h-full w-full flex-col overflow-hidden rounded-[4px] ${
          light
            ? 'bg-white ring-1 ring-black/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
            : 'bg-[#242426] ring-1 ring-white/[0.12] shadow-[0_1px_2px_rgba(0,0,0,0.36)]'
        }`}
      >
        <div
          className={`flex h-[10px] items-center gap-1 border-b px-1.5 ${
            light
              ? 'border-black/[0.06] bg-[#f2f2f7]'
              : 'border-white/[0.07] bg-[#2c2c2e]'
          }`}
        >
          <span className="h-[3.5px] w-[3.5px] rounded-full bg-[#ff453a]" />
          <span className="h-[3.5px] w-[3.5px] rounded-full bg-[#ffcc00]" />
          <span className="h-[3.5px] w-[3.5px] rounded-full bg-[#28cd41]" />
        </div>
        <div className="flex flex-1">
          <div
            className={`w-[28%] border-r p-1 space-y-1 ${
              light
                ? 'border-black/[0.05] bg-[#f2f2f7]'
                : 'border-white/[0.06] bg-[#1c1c1e]'
            }`}
          >
            <div className="h-[3px] w-full rounded-full bg-[#007aff]/85" />
            <div
              className={`h-[3px] w-[75%] rounded-full ${
                light ? 'bg-black/15' : 'bg-white/20'
              }`}
            />
          </div>
          <div className="flex-1 p-1.5 space-y-1">
            <div
              className={`h-[5px] w-[70%] rounded-[2px] ${
                light ? 'bg-black/[0.07]' : 'bg-white/[0.12]'
              }`}
            />
            <div
              className={`h-[5px] w-full rounded-[2px] ${
                light ? 'bg-black/[0.05]' : 'bg-white/[0.08]'
              }`}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export const AppearancePane: React.FC<AppearancePaneProps> = ({ isDark }) => {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const themeOptions: Array<{ id: ThemeMode; label: string }> = [
    { id: 'auto', label: t.themeModeAuto },
    { id: 'light', label: t.themeModeLight },
    { id: 'dark', label: t.themeModeDark },
  ];

  const iconStyles: Array<{ id: IconStyle; label: string }> = [
    { id: 'default', label: t.iconStyleDefault },
    { id: 'dark', label: t.iconStyleDark },
  ];

  return (
    <div className="min-w-0 space-y-5">
      <SettingsPageHero
        icon={<Palette className="h-[26px] w-[26px] text-white" strokeWidth={2} />}
        iconStyle={SETTINGS_NAV_ICON_STYLES.appearance}
        title={t.settingsNavAppearance}
        description={t.settingsSectionAppearance}
        dark={isDark}
      />

      <SettingsGroup title={t.settingsSectionAppearance} dark={isDark}>
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-4 px-4 py-3.5">
          <div
            className={`pt-1 text-[13px] ${
              isDark ? 'text-white/92' : 'text-[#1c1c1e]'
            }`}
          >
            {t.themeModeLabel}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {themeOptions.map((opt) => {
              const active = (settings.theme ?? 'auto') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateSettings({ theme: opt.id })}
                  className="group flex w-[84px] flex-col items-center gap-1.5 text-center cursor-pointer"
                >
                  <div
                    className={`relative h-[56px] w-full overflow-hidden rounded-[11px] transition ${
                      active
                        ? isDark
                          ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#242426]'
                          : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-white'
                        : isDark
                        ? 'ring-1 ring-inset ring-white/14 group-hover:ring-white/26'
                        : 'ring-1 ring-inset ring-black/10 group-hover:ring-black/20'
                    }`}
                  >
                    {opt.id === 'light' && <MiniWindowScene variant="light" />}
                    {opt.id === 'dark' && <MiniWindowScene variant="dark" />}
                    {opt.id === 'auto' && (
                      <div className="relative h-full w-full">
                        <div
                          className="absolute inset-0"
                          style={{ clipPath: 'inset(0 50% 0 0)' }}
                        >
                          <MiniWindowScene variant="light" />
                        </div>
                        <div
                          className="absolute inset-0"
                          style={{ clipPath: 'inset(0 0 0 50%)' }}
                        >
                          <MiniWindowScene variant="dark" />
                        </div>
                      </div>
                    )}
                  </div>
                  <span
                    className={`text-[11.5px] font-medium transition-colors ${
                      active
                        ? isDark
                          ? 'text-[#0a84ff]'
                          : 'text-[#007aff]'
                        : isDark
                        ? 'text-white/70 group-hover:text-white/92'
                        : 'text-[#48484a] group-hover:text-[#1c1c1e]'
                    }`}
                  >
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          className={`relative flex min-w-0 flex-wrap items-start justify-between gap-4 px-4 py-3.5 before:pointer-events-none before:absolute before:top-0 before:left-4 before:right-4 before:h-px ${
            isDark ? 'before:bg-white/[0.07]' : 'before:bg-black/[0.055]'
          }`}
        >
          <div
            className={`pt-1 text-[13px] ${
              isDark ? 'text-white/92' : 'text-[#1c1c1e]'
            }`}
          >
            {t.iconStyleLabel}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {iconStyles.map((item) => (
              <IconStyleCard
                key={item.id}
                id={item.id}
                label={item.label}
                active={(settings.iconStyle ?? 'default') === item.id}
                dark={isDark}
                onSelect={() => updateSettings({ iconStyle: item.id })}
              />
            ))}
          </div>
        </div>
      </SettingsGroup>

      <SettingsGroup title={t.settingsAppearanceIconSection} dark={isDark}>
        <SettingsRow label={t.iconLabelsLabel} dark={isDark}>
          <div className="w-[180px]">
            <MacSegmentedControl<'show' | 'hide'>
              value={settings.showIconLabels !== false ? 'show' : 'hide'}
              onChange={(val) => updateSettings({ showIconLabels: val === 'show' })}
              dark={isDark}
              shape="capsule"
              options={[
                { id: 'show', label: t.iconLabelsShow },
                { id: 'hide', label: t.iconLabelsHide },
              ]}
            />
          </div>
        </SettingsRow>
        <SettingsRow label={t.fontColor} dark={isDark}>
          <ColorSwatches
            colors={FONT_COLOR_SWATCHES}
            value={settings.fontColor}
            onChange={(fontColor) => updateSettings({ fontColor })}
            dark={isDark}
          />
        </SettingsRow>
      </SettingsGroup>
    </div>
  );
};
