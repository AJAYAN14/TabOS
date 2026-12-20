import React, { useEffect, useState } from 'react';
import type { BookmarkData, BookmarkPreviewType } from '../../types';
import { isValidUrl, normalizeUrl } from '../../platform/browser';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { BookmarkPreviewSelect } from './BookmarkPreviewSelect';
import { Modal, macFieldClass } from '../ui/Modal';

interface BookmarkEditModalProps {
  open: boolean;
  initial: BookmarkData | null;
  onClose: () => void;
  onSave: (updated: BookmarkData) => void;
}

export const BookmarkEditModal: React.FC<BookmarkEditModalProps> = ({
  open,
  initial,
  onClose,
  onSave,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const systemDark = useSystemDark();

  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState('');
  const [previewType, setPreviewType] = useState<BookmarkPreviewType>('icon');
  const [previewImageId, setPreviewImageId] = useState<string | undefined>(undefined);
  const [icon, setIcon] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (open && initial) {
      setTitle(initial.title);
      setUrl(initial.url);
      setUrlError('');
      setPreviewType(initial.previewType || 'icon');
      setPreviewImageId(initial.previewImageId);
      setIcon(initial.icon);
    }
  }, [open, initial]);

  if (!open || !initial) return null;

  const labelClass = systemDark ? 'text-white/58' : 'text-[#6e6e73]';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      setUrlError(lang === 'zh-CN' ? '请填写网址' : 'Please enter a URL');
      return;
    }
    if (!isValidUrl(url)) {
      setUrlError(lang === 'zh-CN' ? '请输入有效的网址' : 'Enter a valid URL');
      return;
    }
    onSave({
      ...initial,
      title: title.trim(),
      url: normalizeUrl(url),
      previewType,
      previewImageId,
      icon: url.trim() === initial.url.trim() ? icon : undefined,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t.editBookmark}
      allowFullscreen={false}
      maxWidthClass="max-w-[460px]"
      bodyClassName="p-5"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className={`mb-1.5 block text-[11.5px] font-medium ${labelClass}`}>
            {t.title}
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t.title}
            className={`w-full px-3 py-2 text-[13px] ${macFieldClass(systemDark)}`}
          />
        </div>

        <div>
          <label className={`mb-1.5 block text-[11.5px] font-medium ${labelClass}`}>
            {t.url}
          </label>
          <input
            type="text"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setUrlError('');
            }}
            placeholder="https://example.com"
            className={`w-full px-3 py-2 text-[13px] ${macFieldClass(systemDark)} ${
              urlError ? '!border-[#ff3b30] focus:!ring-[#ff3b30]/25' : ''
            }`}
          />
          {urlError && (
            <p className={`mt-1.5 text-[12px] ${systemDark ? 'text-[#ff453a]' : 'text-[#ff3b30]'}`}>
              {urlError}
            </p>
          )}
        </div>

        <div>
          <div className={`mb-1.5 text-[11.5px] font-medium ${labelClass}`}>{t.previewMode}</div>
          <BookmarkPreviewSelect
            title={title}
            url={url}
            background={initial.background}
            icon={url.trim() === initial.url.trim() ? icon : undefined}
            iconBg={initial.iconBg}
            previewType={previewType}
            previewImageId={previewImageId}
            onChange={(patch) => {
              setPreviewType(patch.previewType);
              if (patch.previewImageId !== undefined) setPreviewImageId(patch.previewImageId);
            }}
            lang={lang}
            dark={systemDark}
          />
        </div>

        <div
          className={`flex items-center justify-end gap-2.5 border-t pt-4 ${
            systemDark ? 'border-white/[0.08]' : 'border-black/[0.07]'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className={`rounded-[8px] px-4 py-1.5 text-[12.5px] font-medium transition active:scale-[0.97] cursor-pointer ${
              systemDark
                ? 'bg-white/[0.1] text-white/85 hover:bg-white/[0.16]'
                : 'bg-black/[0.06] text-[#1d1d1f] hover:bg-black/[0.1]'
            }`}
          >
            {t.cancel}
          </button>
          <button
            type="submit"
            className={`rounded-[8px] px-5 py-1.5 text-[12.5px] font-medium text-white transition active:scale-[0.97] cursor-pointer ${
              systemDark ? 'bg-[#0a84ff] hover:bg-[#0071e3]' : 'bg-[#007aff] hover:bg-[#0066d6]'
            }`}
          >
            {t.save}
          </button>
        </div>
      </form>
    </Modal>
  );
};
