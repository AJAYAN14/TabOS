import React from 'react';
import { Check } from 'lucide-react';
import { useAppStore } from '../../../store/useAppStore';
import { FONT_COLOR_SWATCHES } from '../../../data/presets';
import { useT } from '../../../i18n';
import { FlipClockDisplay } from '../../widgets/FlipClockDisplay';
import { LiquidSwitch } from '../../ui/LiquidControls';
import { MacSelect } from '../../ui/MacPickers';
import {
  ColorSwatches,
  SettingsGroup,
  SettingsRow,
  getSettingsButtonClasses,
} from './settingsPrimitives';

const DELAY_OPTIONS = [
  { value: 10, labelZh: '10 秒', labelEn: '10 sec' },
  { value: 20, labelZh: '20 秒', labelEn: '20 sec' },
  { value: 30, labelZh: '30 秒', labelEn: '30 sec' },
  { value: 60, labelZh: '1 分钟', labelEn: '1 min' },
  { value: 120, labelZh: '2 分钟', labelEn: '2 min' },
  { value: 300, labelZh: '5 分钟', labelEn: '5 min' },
  { value: 600, labelZh: '10 分钟', labelEn: '10 min' },
];

interface ScreenSaverPaneProps {
  isDark: boolean;
  now: Date;
  liveDigitalPreview: string;
  activeBgPreviewUrl: string;
}

export const ScreenSaverPane: React.FC<ScreenSaverPaneProps> = ({
  isDark,
  now,
  liveDigitalPreview,
  activeBgPreviewUrl,
}) => {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const updateScreenSaverSettings = useAppStore((s) => s.updateScreenSaverSettings);
  const { selectedThumbRing } = getSettingsButtonClasses(isDark);

  return (
    <div className="min-w-0 space-y-5">
      <SettingsGroup title={t.screenSaverStyle} dark={isDark}>
        <div className="grid grid-cols-2 gap-3.5 p-3.5">
          <button
            type="button"
            onClick={() => updateScreenSaverSettings({ style: 'digital' })}
            className="group flex flex-col items-center gap-1.5 text-center cursor-pointer"
          >
            <div
              className={`relative aspect-[16/10] w-full overflow-hidden rounded-[9px] transition ${
                settings.screenSaver.style === 'digital'
                  ? selectedThumbRing
                  : isDark
                  ? 'ring-1 ring-white/14'
                  : 'ring-1 ring-black/10'
              }`}
            >
              <div
                className="flex h-full w-full flex-col items-center justify-center bg-cover bg-center"
                style={{
                  backgroundImage: `url("${activeBgPreviewUrl}")`,
                  color: settings.screenSaver.fontColor,
                }}
              >
                <span
                  className="text-[26px] font-thin leading-none tracking-tight tabular-nums"
                  style={{ fontFamily: '"Barlow", sans-serif' }}
                >
                  {liveDigitalPreview}
                </span>
              </div>
              {settings.screenSaver.style === 'digital' && (
                <span
                  className={`absolute right-2 top-2 flex h-[18px] w-[18px] items-center justify-center rounded-full text-white shadow-sm ${
                    isDark ? 'bg-[#0a84ff]' : 'bg-[#007aff]'
                  }`}
                >
                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                </span>
              )}
            </div>
            <span
              className={`text-[12px] font-medium ${
                settings.screenSaver.style === 'digital'
                  ? isDark
                    ? 'text-[#0a84ff]'
                    : 'text-[#007aff]'
                  : isDark
                  ? 'text-white/70'
                  : 'text-[#48484a]'
              }`}
            >
              {t.settingsScreenSaverDigital}
            </span>
          </button>

          <button
            type="button"
            onClick={() => updateScreenSaverSettings({ style: 'flip' })}
            className="group flex flex-col items-center gap-1.5 text-center cursor-pointer"
          >
            <div
              className={`relative aspect-[16/10] w-full overflow-hidden rounded-[9px] bg-[#111214] transition ${
                settings.screenSaver.style === 'flip'
                  ? selectedThumbRing
                  : isDark
                  ? 'ring-1 ring-white/14'
                  : 'ring-1 ring-black/10'
              }`}
            >
              <div className="flex h-full w-full scale-[0.52] items-center justify-center">
                <FlipClockDisplay
                  now={now}
                  timeFormat={settings.timeFormat}
                  textColor={settings.screenSaver.fontColor}
                  compact
                />
              </div>
              {settings.screenSaver.style === 'flip' && (
                <span
                  className={`absolute right-2 top-2 flex h-[18px] w-[18px] items-center justify-center rounded-full text-white shadow-sm ${
                    isDark ? 'bg-[#0a84ff]' : 'bg-[#007aff]'
                  }`}
                >
                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                </span>
              )}
            </div>
            <span
              className={`text-[12px] font-medium ${
                settings.screenSaver.style === 'flip'
                  ? isDark
                    ? 'text-[#0a84ff]'
                    : 'text-[#007aff]'
                  : isDark
                  ? 'text-white/70'
                  : 'text-[#48484a]'
              }`}
            >
              {t.settingsScreenSaverFlip}
            </span>
          </button>
        </div>
      </SettingsGroup>

      <SettingsGroup title={t.settingsSectionScreenSaverBasic} dark={isDark}>
        <SettingsRow label={t.enableScreenSaver} dark={isDark}>
          <LiquidSwitch
            checked={settings.screenSaver.enabled}
            onChange={(enabled) => updateScreenSaverSettings({ enabled })}
            ariaLabel={t.enableScreenSaver}
            dark={isDark}
          />
        </SettingsRow>

        <SettingsRow label={t.idleDelay} dark={isDark} divided>
          <MacSelect<number>
            value={settings.screenSaver.delaySec}
            onChange={(delaySec) => updateScreenSaverSettings({ delaySec })}
            options={DELAY_OPTIONS.map((opt) => ({
              value: opt.value,
              label: settings.lang === 'zh-CN' ? opt.labelZh : opt.labelEn,
            }))}
            ariaLabel={t.idleDelay}
            dark={isDark}
            size="sm"
            variant="bordered"
          />
        </SettingsRow>

        <SettingsRow label={t.fontColor} dark={isDark} divided>
          <ColorSwatches
            colors={FONT_COLOR_SWATCHES}
            value={settings.screenSaver.fontColor}
            onChange={(fontColor) => updateScreenSaverSettings({ fontColor })}
            dark={isDark}
          />
        </SettingsRow>
      </SettingsGroup>
    </div>
  );
};
