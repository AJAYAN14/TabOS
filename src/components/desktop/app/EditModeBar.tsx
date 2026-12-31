import React from 'react';
import { Plus } from 'lucide-react';
import { MAC_SYSTEM_FONT } from '../../widgets/widgetTheme';

export interface EditModeBarProps {
  systemDark: boolean;
  widgetGalleryOpen: boolean;
  addWidgetLabel: string;
  doneLabel: string;
  onToggleGallery: () => void;
  onDone: () => void;
}

export const EditModeBar: React.FC<EditModeBarProps> = ({
  systemDark,
  widgetGalleryOpen,
  addWidgetLabel,
  doneLabel,
  onToggleGallery,
  onDone,
}) => (
  <div
    data-edit-mode-bar="true"
    style={{ fontFamily: MAC_SYSTEM_FONT }}
    className="pointer-events-none fixed inset-x-0 top-3.5 z-[10350] flex justify-center px-4"
  >
    <div
      onMouseDown={(e) => e.stopPropagation()}
      className="pointer-events-auto relative flex items-center gap-2 rounded-full p-1"
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 rounded-full border ${
          systemDark
            ? 'border-white/[0.14] bg-[#1c1c1e]/88 shadow-[0_12px_28px_rgba(0,0,0,0.42)]'
            : 'border-black/[0.08] bg-[#f4f4f7]/90 shadow-[0_10px_24px_rgba(15,23,42,0.16)]'
        }`}
        style={{
          backdropFilter: 'blur(36px) saturate(180%)',
          WebkitBackdropFilter: 'blur(36px) saturate(180%)',
        }}
      />
      <button
        type="button"
        onClick={onToggleGallery}
        className={`relative z-10 inline-flex items-center gap-1 rounded-full px-3.5 h-[28px] text-[12.5px] font-medium active:scale-[0.96] transition-colors cursor-pointer ${
          widgetGalleryOpen
            ? systemDark
              ? 'bg-white/[0.14] text-white'
              : 'bg-black/[0.08] text-[#1c1c1e]'
            : systemDark
            ? 'text-white/88 hover:bg-white/[0.09]'
            : 'text-[#1c1c1e] hover:bg-black/[0.055]'
        }`}
      >
        <Plus className="h-3.5 w-3.5 stroke-[2.2]" />
        <span>{addWidgetLabel}</span>
      </button>
      <button
        type="button"
        onClick={onDone}
        className={`relative z-10 rounded-full px-4 h-[28px] text-[12.5px] font-medium text-white active:scale-[0.96] transition-colors cursor-pointer ${
          systemDark ? 'bg-[#0a84ff] hover:bg-[#409cff]' : 'bg-[#007aff] hover:bg-[#007aff]'
        }`}
      >
        {doneLabel}
      </button>
    </div>
  </div>
);
