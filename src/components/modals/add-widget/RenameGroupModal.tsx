import React from 'react';
import { GlassSurface } from '../../ui/GlassSurface';
import { useT } from '../../../i18n';

export interface RenameGroupModalProps {
  isDark: boolean;
  title: string;
  renameInputRef: React.RefObject<HTMLInputElement | null>;
  floatingModalBg: string;
  floatingModalShadow: string;
  floatingModalBorder: string;
  onChangeTitle: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const RenameGroupModal: React.FC<RenameGroupModalProps> = ({
  isDark,
  title,
  renameInputRef,
  floatingModalBg,
  floatingModalShadow,
  floatingModalBorder,
  onChangeTitle,
  onSubmit,
  onClose,
}) => {
  const t = useT();

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[10040] flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        className="animate-fade pointer-events-none fixed inset-0 bg-black/25"
      />
      <GlassSurface
        theme={isDark ? 'dark' : 'light'}
        radius={26}
        squircle
        blurPx={26}
        saturate={180}
        surfaceBackground={floatingModalBg}
        shadow={floatingModalShadow}
        borderColor={floatingModalBorder}
        contentClassName="p-6"
        className="w-full max-w-[380px]"
      >
        <h2
          className={`mb-4 text-[16px] font-semibold ${
            isDark ? 'text-white' : 'text-[#1c1c1e]'
          }`}
        >
          {t.appLibraryMenuRenameGroup}
        </h2>
        <form onSubmit={onSubmit} className="space-y-4">
          <input
            ref={renameInputRef}
            type="text"
            value={title}
            onChange={(e) => onChangeTitle(e.target.value)}
            placeholder={t.folderTitle}
            className={`h-[42px] w-full rounded-[12px] border px-3.5 text-[14px] outline-none transition ${
              isDark
                ? 'border-white/[0.12] bg-white/[0.08] text-white focus:border-[#0a84ff]'
                : 'border-black/[0.09] bg-white/90 text-[#1c1c1e] focus:border-[#007aff]'
            }`}
          />
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className={`h-[36px] rounded-[10px] px-4 text-[13px] font-medium transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.1] hover:bg-white/[0.16] text-white/85'
                  : 'bg-black/[0.06] hover:bg-black/[0.1] text-[#3a3a3c]'
              }`}
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className={`h-[36px] rounded-[10px] px-5 text-[13px] font-medium text-white transition cursor-pointer ${
                isDark
                  ? 'bg-[#0a84ff] hover:bg-[#409cff]'
                  : 'bg-[#007aff] hover:bg-[#007aff]'
              }`}
            >
              {t.save}
            </button>
          </div>
        </form>
      </GlassSurface>
    </div>
  );
};
