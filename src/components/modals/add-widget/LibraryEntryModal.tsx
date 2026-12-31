import React from 'react';
import { X } from 'lucide-react';
import { GlassSurface } from '../../ui/GlassSurface';
import { useT, type SupportedLang } from '../../../i18n';
import type { BookmarkPreviewType } from '../../../types';
import {
  ManualBookmarkPane,
  type LibraryCategoryOption,
} from './ManualAndPresetPane';

export interface LibraryEntryModalProps {
  mode: 'create' | 'edit';
  lang: SupportedLang;
  isDark: boolean;
  nameInputRef: React.RefObject<HTMLInputElement | null>;
  bmTitle: string;
  bmUrl: string;
  bmBg: string;
  bmIcon?: string;
  bmIconBg?: string;
  bmPreviewType: BookmarkPreviewType;
  bmPreviewImageId?: string;
  bmCategory: string;
  categoryOptions: LibraryCategoryOption[];
  alsoAddToDesktop: boolean;
  bmUrlError: string;
  floatingModalBg: string;
  floatingModalShadow: string;
  floatingModalBorder: string;
  onChangeTitle: (val: string) => void;
  onChangeUrl: (val: string) => void;
  onChangeCategory: (categoryId: string) => void;
  onChangeAlsoAddToDesktop: (checked: boolean) => void;
  onChangePreview: (patch: {
    previewType: BookmarkPreviewType;
    previewImageId?: string;
    icon?: string;
  }) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const LibraryEntryModal: React.FC<LibraryEntryModalProps> = ({
  mode,
  lang,
  isDark,
  nameInputRef,
  bmTitle,
  bmUrl,
  bmBg,
  bmIcon,
  bmIconBg,
  bmPreviewType,
  bmPreviewImageId,
  bmCategory,
  categoryOptions,
  alsoAddToDesktop,
  bmUrlError,
  floatingModalBg,
  floatingModalShadow,
  floatingModalBorder,
  onChangeTitle,
  onChangeUrl,
  onChangeCategory,
  onChangeAlsoAddToDesktop,
  onChangePreview,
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
        blurPx={26}
        saturate={180}
        surfaceBackground={floatingModalBg}
        shadow={floatingModalShadow}
        borderColor={floatingModalBorder}
        contentClassName="p-6"
        className="w-full max-w-[440px]"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2
            className={`text-[17px] font-semibold tracking-[-0.01em] ${
              isDark ? 'text-white' : 'text-[#1c1c1e]'
            }`}
          >
            {mode === 'edit' ? t.editBookmark : t.customBookmark}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${
              isDark
                ? 'bg-white/[0.1] hover:bg-white/[0.18] text-white/80'
                : 'bg-black/[0.06] hover:bg-black/[0.12] text-[#3a3a3c]'
            }`}
          >
            <X className="h-3.5 w-3.5 stroke-[2.3]" />
          </button>
        </div>

        <ManualBookmarkPane
          mode={mode}
          lang={lang}
          isDark={isDark}
          nameInputRef={nameInputRef}
          bmTitle={bmTitle}
          bmUrl={bmUrl}
          bmBg={bmBg}
          bmIcon={bmIcon}
          bmIconBg={bmIconBg}
          bmPreviewType={bmPreviewType}
          bmPreviewImageId={bmPreviewImageId}
          bmCategory={bmCategory}
          categoryOptions={categoryOptions}
          alsoAddToDesktop={alsoAddToDesktop}
          bmUrlError={bmUrlError}
          onChangeTitle={onChangeTitle}
          onChangeUrl={onChangeUrl}
          onChangeCategory={onChangeCategory}
          onChangeAlsoAddToDesktop={onChangeAlsoAddToDesktop}
          onChangePreview={onChangePreview}
          onSubmit={onSubmit}
          onCancel={onClose}
        />
      </GlassSurface>
    </div>
  );
};
