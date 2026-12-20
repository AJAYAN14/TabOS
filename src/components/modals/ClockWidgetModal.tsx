import React, { useEffect, useState } from 'react';
import { Clock as ClockIcon } from 'lucide-react';
import type { ClockData, ClockViewType, WidgetAppearance } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { MacSegmentedControl, Modal, macFieldClass } from '../ui/Modal';
import {
  AppleClockAnalogFace,
  AppleWatchAnalogFace,
  DigitalTicksClockFace,
  MacMinimalAnalogFace,
} from '../widgets/ClockWidget';
import { resolveMacSurface } from '../widgets/widgetTheme';

interface ClockWidgetModalProps {
  open: boolean;
  data: ClockData;
  onUpdate: (patch: Partial<ClockData>) => void;
  onClose: () => void;
}

export const ClockWidgetModal: React.FC<ClockWidgetModalProps> = ({
  open,
  data,
  onUpdate,
  onClose,
}) => {
  const t = useT();
  const timeFormat = useAppStore((s) => s.settings.timeFormat);
  const lang = useAppStore((s) => s.settings.lang);
  const systemDark = useSystemDark();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!open) return;
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [open]);

  if (!open) return null;

  const locale = lang === 'zh-CN' ? 'zh-CN' : 'en-US';
  const rawH = now.getHours();
  const isPM = rawH >= 12;
  const h = timeFormat === 12 ? (rawH % 12 || 12) : rawH;
  const hh = String(h).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ampm = timeFormat === 12 ? (isPM ? 'PM' : 'AM') : '';
  const fullDateStr = now.toLocaleDateString(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });

  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDarkPreview = surface === 'dark';

  const styleOptions: Array<{ id: ClockViewType; label: string }> = [
    { id: 'analog', label: lang === 'zh-CN' ? '经典指针' : 'Classic' },
    { id: 'analog-1', label: lang === 'zh-CN' ? '数字表盘' : 'Dial' },
    { id: 'analog-2', label: lang === 'zh-CN' ? '精密刻度' : 'Chronograph' },
    { id: 'digital-ticks', label: lang === 'zh-CN' ? '刻度数字' : 'Ticks' },
    { id: 'digital-1', label: lang === 'zh-CN' ? '数字卡片' : 'Digital' },
    { id: 'flip', label: lang === 'zh-CN' ? '翻页时钟' : 'Flip' },
  ];

  const appearanceOptions: Array<{ id: WidgetAppearance; label: string }> = [
    { id: 'auto', label: t.widgetAppearanceAuto },
    { id: 'light', label: t.todoAppearanceLight },
    { id: 'dark', label: t.todoAppearanceDark },
    { id: 'glass', label: t.todoAppearanceGlass },
  ];

  const labelClass = systemDark ? 'text-white/58' : 'text-[#6e6e73]';

  return (
    <Modal
      open={open}
      onClose={onClose}
      allowFullscreen={false}
      showDoneFooter
      maxWidthClass="max-w-[480px]"
      bodyClassName="p-5"
      headerCenter={
        <div
          className={`flex items-center gap-1.5 text-[13.5px] font-semibold ${
            systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
          }`}
        >
          <ClockIcon className="h-3.5 w-3.5 text-[#007aff]" />
          <span>{t.clockTitle}</span>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div
          className={`flex items-center justify-between gap-4 rounded-[18px] p-5 shadow-sm transition-colors ${
            isDarkPreview
              ? 'bg-[#1c1c1e] text-white border border-white/10'
              : 'bg-white text-[#1d1d1f] border border-black/[0.06]'
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className={`text-xs font-semibold ${isDarkPreview ? 'text-white/60' : 'text-[#8e8e93]'}`}>
              {data.cityLabel?.trim() || t.clockLocalCity}
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 font-semibold leading-none tabular-nums tracking-tight">
              <span className="text-[40px]">
                {hh}:{mm}
              </span>
              <span className="text-[20px] font-normal opacity-65">:{ss}</span>
              {ampm && <span className="ml-1 text-sm font-semibold opacity-75">{ampm}</span>}
            </div>
            <div className={`mt-2 text-xs ${isDarkPreview ? 'text-white/55' : 'text-[#8e8e93]'}`}>
              {fullDateStr}
            </div>
          </div>

          <div className="h-24 w-24 shrink-0 flex items-center justify-center">
            {data.viewType === 'digital-ticks' ? (
              <div
                className={`h-full w-full overflow-hidden rounded-[22px] border ${
                  isDarkPreview
                    ? 'border-white/12 bg-[#2c2c2e]'
                    : 'border-black/[0.06] bg-white shadow-sm'
                }`}
              >
                <DigitalTicksClockFace
                  now={now}
                  timeFormat={timeFormat}
                  dark={isDarkPreview}
                />
              </div>
            ) : data.viewType === 'analog-1' ? (
              <MacMinimalAnalogFace dark={isDarkPreview} />
            ) : data.viewType === 'analog-2' ? (
              <AppleWatchAnalogFace dark={isDarkPreview} />
            ) : (
              <AppleClockAnalogFace dark={isDarkPreview} />
            )}
          </div>
        </div>

        <div>
          <label className={`mb-1.5 block text-[11.5px] font-medium ${labelClass}`}>
            {lang === 'zh-CN' ? '城市或标签名称' : 'City or Label'}
          </label>
          <input
            type="text"
            maxLength={24}
            value={data.cityLabel ?? ''}
            onChange={(e) => onUpdate({ cityLabel: e.target.value })}
            placeholder={t.clockLocalCity}
            className={`w-full px-3 py-2 text-[13px] ${macFieldClass(systemDark)}`}
          />
        </div>

        <div>
          <label className={`mb-1.5 block text-[11.5px] font-medium ${labelClass}`}>
            {t.clockStyleLabel}
          </label>
          <MacSegmentedControl<ClockViewType>
            dark={systemDark}
            value={data.viewType}
            onChange={(viewType) => onUpdate({ viewType })}
            options={styleOptions}
          />
        </div>

        <div>
          <label className={`mb-1.5 block text-[11.5px] font-medium ${labelClass}`}>
            {t.calendarAppearance}
          </label>
          <MacSegmentedControl<WidgetAppearance>
            dark={systemDark}
            value={data.appearance ?? 'auto'}
            onChange={(appearance) => onUpdate({ appearance })}
            options={appearanceOptions}
          />
        </div>
      </div>
    </Modal>
  );
};
