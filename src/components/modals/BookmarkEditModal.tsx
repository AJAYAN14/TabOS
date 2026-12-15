import React, { useEffect, useState } from 'react';
import type { BookmarkData, BookmarkPreviewType } from '../../types';
import { isValidUrl, normalizeUrl } from '../../platform/browser';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { BookmarkPreviewSelect } from './BookmarkPreviewSelect';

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
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState('');
  const [previewType, setPreviewType] = useState<BookmarkPreviewType>('icon');
  const [previewImageId, setPreviewImageId] = useState<string | undefined>(undefined);
  const [icon, setIcon] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    registerModal();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      unregisterModal();
    };
  }, [open, onClose, registerModal, unregisterModal]);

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      setUrlError(lang === 'zh-CN' ? '* 请填写网址' : '* Please, add the URL');
      return;
    }
    if (!isValidUrl(url)) {
      setUrlError(lang === 'zh-CN' ? '* 请输入有效的网址' : '* Enter valid url');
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
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-[#303030]/42 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-fade w-full max-w-[520px] rounded-[3vmin] bg-[#f9faff] px-[4.5vmin] py-[4vmin] text-[#363636] shadow-[0_24px_64px_rgba(0,0,0,0.28)]">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.title}
              className="h-[6.2vmin] min-h-[44px] w-full rounded-[1.2vmin] border border-[#e3e7f3] bg-white px-4 text-[1.6vmin] text-[#363636] outline-none focus:border-[#6946ff]"
            />
          </div>

          <div>
            <input
              type="text"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setUrlError('');
              }}
              placeholder="https://example.com"
              className={`h-[6.2vmin] min-h-[44px] w-full rounded-[1.2vmin] border bg-white px-4 text-[1.6vmin] text-[#363636] outline-none focus:border-[#6946ff] ${
                urlError ? 'border-rose-500' : 'border-[#e3e7f3]'
              }`}
            />
            {urlError && (
              <p className="mt-1.5 text-xs text-rose-500">{urlError}</p>
            )}
          </div>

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
          />

          <div className="flex items-center justify-center gap-4 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-2 rounded-[1.2vmin] bg-[#e9ecf7] hover:bg-[#dce1f2] px-6 py-2.5 text-sm font-medium text-[#555b70] transition"
            >
              <img src="./static/svg/cancel-icon.svg" alt="" className="h-4 w-4" />
              {t.cancel}
            </button>
            <button
              type="submit"
              className="flex items-center gap-2 rounded-[1.2vmin] bg-[#6946ff] hover:bg-[#5835ec] px-7 py-2.5 text-sm font-medium text-white transition"
            >
              <img src="./static/svg/save-icon.svg" alt="" className="h-4 w-4 brightness-0 invert" />
              {t.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
