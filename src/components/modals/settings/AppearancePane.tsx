import React from 'react';
import type { IconStyle, ThemeMode, WidgetStyle } from '../../../types';
import { useAppStore } from '../../../store/useAppStore';
import { FONT_COLOR_SWATCHES } from '../../../data/presets';
import { useT } from '../../../i18n';
import { MacSegmentedControl } from '../../ui/Modal';
import {
  ColorSwatches,
  IconStyleCard,
  SettingsGroup,
  SettingsRow,
} from './settingsPrimitives';

interface AppearancePaneProps {
  isDark: boolean;
}

export const AppearancePane: React.FC<AppearancePaneProps> = ({ isDark }) => {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const iconStyles: Array<{ id: IconStyle; label: string }> = [
    { id: 'default', label: t.iconStyleDefault },
    { id: 'dark', label: t.iconStyleDark },
  ];

  return (
    <div className="space-y-5">
      <SettingsGroup
        title={t.settingsSectionAppearance}
        footer={t.widgetStyleDesc}
        dark={isDark}
      >
        <div className="p-4 pb-3">
          <div
            className={`mb-2.5 text-[12px] font-medium ${
              isDark ? 'text-white/70' : 'text-[#3a3a3c]'
            }`}
          >
            {t.themeModeLabel}
          </div>
          <div className="grid grid-cols-3 gap-3.5">
            {(
              [
                { id: 'auto', label: t.themeModeAuto },
                { id: 'light', label: t.themeModeLight },
                { id: 'dark', label: t.themeModeDark },
              ] as Array<{ id: ThemeMode; label: string }>
            ).map((opt) => {
              const active = (settings.theme ?? 'auto') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateSettings({ theme: opt.id })}
                  className="group flex flex-col items-center gap-2 text-center cursor-pointer"
                >
                  <div
                    className={`relative aspect-[16/10] w-full overflow-hidden rounded-[11px] transition ${
                      active
                        ? isDark
                          ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#222227]'
                          : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-[#f4f5f7]'
                        : isDark
                        ? 'ring-1 ring-inset ring-white/14 group-hover:ring-white/28'
                        : 'ring-1 ring-inset ring-black/10 group-hover:ring-black/22'
                    }`}
                  >
                    {opt.id === 'light' && (
                      <div
                        className="h-full w-full p-2.5 flex flex-col justify-between"
                        style={{
                          background:
                            'linear-gradient(145deg, #dceeff 0%, #e9e4ff 55%, #fde7f3 100%)',
                        }}
                      >
                        <div className="h-2.5 w-10 rounded-full bg-white/85 shadow-sm" />
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="h-6 rounded-[6px] bg-white shadow-sm ring-1 ring-black/5" />
                          <div className="h-6 rounded-[6px] bg-white/75 backdrop-blur-sm ring-1 ring-white/80" />
                        </div>
                      </div>
                    )}
                    {opt.id === 'dark' && (
                      <div
                        className="h-full w-full p-2.5 flex flex-col justify-between"
                        style={{
                          background:
                            'linear-gradient(145deg, #1b2234 0%, #241b35 55%, #16181f 100%)',
                        }}
                      >
                        <div className="h-2.5 w-10 rounded-full bg-white/20" />
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="h-6 rounded-[6px] bg-[#1c1c1e] ring-1 ring-white/12" />
                          <div className="h-6 rounded-[6px] bg-white/12 ring-1 ring-white/15" />
                        </div>
                      </div>
                    )}
                    {opt.id === 'auto' && (
                      <div className="grid h-full w-full grid-cols-2">
                        <div
                          className="h-full w-full p-2 flex flex-col justify-between"
                          style={{
                            background:
                              'linear-gradient(160deg, #dceeff 0%, #ede9fe 100%)',
                          }}
                        >
                          <div className="h-2 w-6 rounded-full bg-white/85" />
                          <div className="h-6 rounded-[5px] bg-white shadow-sm ring-1 ring-black/5" />
                        </div>
                        <div
                          className="h-full w-full p-2 flex flex-col justify-between"
                          style={{
                            background:
                              'linear-gradient(160deg, #1e2436 0%, #15171e 100%)',
                          }}
                        >
                          <div className="h-2 w-6 rounded-full bg-white/20" />
                          <div className="h-6 rounded-[5px] bg-[#1c1c1e] ring-1 ring-white/12" />
                        </div>
                      </div>
                    )}
                  </div>
                  <span
                    className={`text-[12px] font-medium transition-colors ${
                      active
                        ? isDark
                          ? 'text-[#0a84ff]'
                          : 'text-[#007aff]'
                        : isDark
                        ? 'text-white/75 group-hover:text-white/95'
                        : 'text-[#3a3a3c] group-hover:text-[#1d1d1f]'
                    }`}
                  >
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <SettingsRow label={t.widgetStyleLabel} dark={isDark} divided>
          <div className="w-[180px]">
            <MacSegmentedControl<WidgetStyle>
              dark={isDark}
              value={settings.widgetStyle ?? 'glass'}
              onChange={(widgetStyle) => updateSettings({ widgetStyle })}
              options={[
                { id: 'solid', label: t.widgetStyleSolid },
                { id: 'glass', label: t.widgetStyleGlass },
              ]}
            />
          </div>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title={t.iconStyleLabel} dark={isDark}>
        <div className="grid max-w-[276px] grid-cols-2 gap-3.5 p-4">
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
      </SettingsGroup>

      <SettingsGroup title={t.settingsAppearanceIconSection} dark={isDark}>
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
