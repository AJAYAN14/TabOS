import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { ScreenItem, WidgetAppearance } from '../../types';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { MacSegmentedControl, Modal } from '../ui/Modal';
import { getWidgetSupportedSizes } from '../widgets/widgetTheme';

interface WidgetAppearanceModalProps {
  open: boolean;
  item: ScreenItem | null;
  title: string;
  onUpdateAppearance: (appearance: WidgetAppearance) => void;
  onResize: (w: number, h: number) => void;
  onClose: () => void;
}

export const WidgetAppearanceModal: React.FC<WidgetAppearanceModalProps> = ({
  open,
  item,
  title,
  onUpdateAppearance,
  onResize,
  onClose,
}) => {
  const t = useT();
  const systemDark = useSystemDark();

  if (!open || !item) return null;

  const currentAppearance: WidgetAppearance =
    'appearance' in item.data &&
    (item.data.appearance === 'auto' ||
      item.data.appearance === 'light' ||
      item.data.appearance === 'dark' ||
      item.data.appearance === 'glass')
      ? item.data.appearance
      : 'auto';

  const sizeOptions = getWidgetSupportedSizes(item.data.type);
  const sizeLabels: Record<'small' | 'medium' | 'large', string> = {
    small: t.widgetResizeSmall,
    medium: t.widgetResizeMedium,
    large: t.widgetResizeLarge,
  };
  const currentSizeKey = `${item.position.w}x${item.position.h}`;

  const labelClass = systemDark ? 'text-white/58' : 'text-[#6e6e73]';
  const cardClass = systemDark
    ? 'border-white/[0.08] bg-white/[0.05]'
    : 'border-black/[0.06] bg-white/80';

  return (
    <Modal
      open={open}
      onClose={onClose}
      allowFullscreen={false}
      showDoneFooter
      maxWidthClass="max-w-[400px]"
      bodyClassName="p-5"
      headerCenter={
        <div
          className={`flex items-center gap-1.5 text-[13.5px] font-semibold ${
            systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#007aff]" />
          <span className="truncate">{title}</span>
        </div>
      }
    >
      <div className="space-y-4">
        <div className={`rounded-[14px] border p-3.5 space-y-2.5 ${cardClass}`}>
          <div className={`text-[11.5px] font-medium ${labelClass}`}>
            {t.calendarAppearance}
          </div>
          <MacSegmentedControl<WidgetAppearance>
            dark={systemDark}
            value={currentAppearance}
            onChange={onUpdateAppearance}
            options={[
              { id: 'auto', label: t.widgetAppearanceAuto },
              { id: 'light', label: t.todoAppearanceLight },
              { id: 'dark', label: t.todoAppearanceDark },
              { id: 'glass', label: t.todoAppearanceGlass },
            ]}
          />
        </div>

        {sizeOptions.length > 1 && (
          <div className={`rounded-[14px] border p-3.5 space-y-2.5 ${cardClass}`}>
            <div className={`text-[11.5px] font-medium ${labelClass}`}>
              {t.widgetSizeLabel}
            </div>
            <MacSegmentedControl<string>
              dark={systemDark}
              value={currentSizeKey}
              onChange={(val) => {
                const match = sizeOptions.find((opt) => `${opt.w}x${opt.h}` === val);
                if (match) onResize(match.w, match.h);
              }}
              options={sizeOptions.map((opt) => ({
                id: `${opt.w}x${opt.h}`,
                label: sizeLabels[opt.key],
              }))}
            />
          </div>
        )}
      </div>
    </Modal>
  );
};
