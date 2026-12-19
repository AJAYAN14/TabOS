import React, { useEffect, useState } from 'react';
import { Clock as ClockIcon } from 'lucide-react';
import type { ClockData, ClockViewType, WidgetAppearance } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { Modal } from '../ui/Modal';
import {
  AppleClockAnalogFace,
  AppleWatchAnalogFace,
  MacMinimalAnalogFace,
} from '../widgets/ClockWidget';
import { MAC_BLUE, MAC_SYSTEM_FONT, resolveMacSurface } from '../widgets/widgetTheme';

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
    { id: 'digital-1', label: lang === 'zh-CN' ? '数字卡片' : 'Digital' },
    { id: 'flip', label: lang === 'zh-CN' ? '翻页时钟' : 'Flip' },
  ];

  const appearanceOptions: Array<{ id: WidgetAppearance; label: string }> = [
    { id: 'auto', label: t.widgetAppearanceAuto },
    { id: 'light', label: t.todoAppearanceLight },
    { id: 'dark', label: t.todoAppearanceDark },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-[500px]"
      bodyClassName="p-0"
      headerCenter={
        <div className="flex items-center gap-1.5 text-[14px] font-semibold text-[#1d1d1f]">
          <ClockIcon className="h-3.5 w-3.5 text-[#007aff]" />
          <span>{t.clockTitle}</span>
        </div>
      }
    >
      <div
        className="flex flex-col gap-5 bg-[#f5f5f7] p-6 text-[#1d1d1f]"
        style={{ fontFamily: MAC_SYSTEM_FONT }}
      >
        <div
          className={`flex items-center justify-between gap-4 rounded-[20px] p-5 shadow-sm transition-colors ${
            isDarkPreview
              ? 'bg-[#1c1c1e] text-white border border-white/10'
              : 'bg-white text-[#1d1d1f] border border-black/6'
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className={`text-xs font-semibold ${isDarkPreview ? 'text-white/60' : 'text-[#8e8e93]'}`}>
              {data.cityLabel?.trim() || t.clockLocalCity}
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 font-semibold leading-none tabular-nums tracking-tight">
              <span className="text-[42px]">
                {hh}:{mm}
              </span>
              <span className="text-[22px] font-normal opacity-65">:{ss}</span>
              {ampm && <span className="ml-1 text-sm font-semibold opacity-75">{ampm}</span>}
            </div>
            <div className={`mt-2 text-xs ${isDarkPreview ? 'text-white/55' : 'text-[#8e8e93]'}`}>
              {fullDateStr}
            </div>
          </div>

          <div className="h-24 w-24 shrink-0 flex items-center justify-center">
            {data.viewType === 'analog-1' ? (
              <MacMinimalAnalogFace dark={isDarkPreview} />
            ) : data.viewType === 'analog-2' ? (
              <AppleWatchAnalogFace dark={isDarkPreview} />
            ) : (
              <AppleClockAnalogFace dark={isDarkPreview} />
            )}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#6e6e73]">
            {lang === 'zh-CN' ? '城市或标签名称' : 'City or Label'}
          </label>
          <input
            type="text"
            maxLength={24}
            value={data.cityLabel ?? ''}
            onChange={(e) => onUpdate({ cityLabel: e.target.value })}
            placeholder={t.clockLocalCity}
            className="w-full rounded-xl border border-black/10 bg-white px-3.5 py-2 text-sm text-[#1d1d1f] outline-none focus:border-[#007aff]"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#6e6e73]">
            {t.clockStyleLabel}
          </label>
          <div className="grid grid-cols-5 gap-1.5 rounded-xl border border-black/8 bg-white p-1">
            {styleOptions.map((opt) => {
              const active = data.viewType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdate({ viewType: opt.id })}
                  className={`rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                    active ? 'text-white shadow-xs' : 'text-[#555b70] hover:bg-slate-50'
                  }`}
                  style={active ? { backgroundColor: MAC_BLUE } : undefined}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#6e6e73]">
            {t.calendarAppearance}
          </label>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-black/8 bg-white p-1">
            {appearanceOptions.map((opt) => {
              const current = data.appearance ?? 'auto';
              const active = current === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdate({ appearance: opt.id })}
                  className={`rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                    active ? 'text-white shadow-xs' : 'text-[#555b70] hover:bg-slate-50'
                  }`}
                  style={active ? { backgroundColor: MAC_BLUE } : undefined}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
};
