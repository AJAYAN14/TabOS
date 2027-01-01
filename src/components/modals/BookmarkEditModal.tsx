import React, { useEffect, useId, useRef, useState } from 'react';
import type { BookmarkData, BookmarkPreviewType } from '../../types';
import {
  getFaviconUrl,
  isFullBleedSvgIcon,
  isValidUrl,
  normalizeUrl,
} from '../../platform/browser';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useStoredImage } from '../../hooks/useStoredImage';
import { APPLE_SQUIRCLE_SMOOTHING, useSquircle } from '../../hooks/useSquircle';
import { BookmarkPreviewSelect } from './BookmarkPreviewSelect';
import { Modal } from '../ui/Modal';
import { isLightHexColor } from '../widgets/widgetTheme';

const TEXT_BG_SWATCHES = [
  '#FF7A00',
  '#FF3B30',
  '#FFCC00',
  '#34C759',
  '#32ADE6',
  '#007AFF',
  '#AF52DE',
  '#2C2C2E',
] as const;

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

  const titleInputId = useId();
  const urlInputId = useId();
  const urlErrorId = useId();
  const urlInputRef = useRef<HTMLInputElement | null>(null);
  const requestCloseRef = useRef<(() => void) | null>(null);

  const handleRequestClose = () => {
    if (requestCloseRef.current) {
      requestCloseRef.current();
    } else {
      onClose();
    }
  };

  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState('');
  const [previewType, setPreviewType] = useState<BookmarkPreviewType>('icon');
  const [previewImageId, setPreviewImageId] = useState<string | undefined>(undefined);
  const [icon, setIcon] = useState<string | undefined>(undefined);
  const [background, setBackground] = useState<string>('#FF7A00');

  const storedPreview = useStoredImage(previewImageId);

  const heroTileRef = useSquircle<HTMLDivElement>(null, {
    radius: 18,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
    enabled: open,
  });
  const cancelBtnRef = useSquircle<HTMLButtonElement>(null, {
    radius: 9,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
    enabled: open,
  });
  const saveBtnRef = useSquircle<HTMLButtonElement>(null, {
    radius: 9,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
    enabled: open,
  });

  useEffect(() => {
    if (open && initial) {
      setTitle(initial.title);
      setUrl(initial.url);
      setUrlError('');
      setPreviewType(initial.previewType || 'icon');
      setPreviewImageId(initial.previewImageId);
      setIcon(initial.icon);
      setBackground(initial.background || '#FF7A00');
    }
  }, [open, initial]);

  if (!open || !initial) return null;

  const validUrl = isValidUrl(url);
  const sameUrl = url.trim() === initial.url.trim();
  const activeIcon = sameUrl ? icon : undefined;
  const liveLogo = activeIcon || (validUrl ? getFaviconUrl(url) : '');
  const fallbackChar = (title || url || 'A').trim().slice(0, 1).toUpperCase();

  const labelClass = systemDark ? 'text-white/60' : 'text-[#6b7280]';
  const inputClass = systemDark
    ? 'rounded-[10px] border border-white/[0.10] bg-white/[0.07] text-white/95 placeholder:text-white/35 outline-none transition focus:bg-white/[0.10] focus:border-[#ff9f0a] focus:ring-[3px] focus:ring-[#ff9f0a]/20'
    : 'rounded-[10px] border border-black/[0.08] bg-[#f9fafb] text-[#111827] placeholder:text-[#9ca3af] outline-none transition focus:bg-white focus:border-[#ff7a00] focus:ring-[3px] focus:ring-[#ff7a00]/16';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      setUrlError(t.urlRequiredError);
      urlInputRef.current?.focus();
      return;
    }
    if (!isValidUrl(url)) {
      setUrlError(t.urlInvalidError);
      urlInputRef.current?.focus();
      return;
    }
    onSave({
      ...initial,
      title: title.trim(),
      url: normalizeUrl(url),
      background: previewType === 'text' ? background : initial.background,
      previewType,
      previewImageId,
      icon: sameUrl ? icon : undefined,
    });
    handleRequestClose();
  };

  const renderHeroBackground = (): string => {
    if (previewType === 'icon') {
      if (!liveLogo) return 'linear-gradient(135deg, #ff9500, #ff6b00)';
      return isFullBleedSvgIcon(activeIcon) ? 'transparent' : initial.iconBg || '#ffffff';
    }
    if (previewType === 'text') {
      return background || '#FF7A00';
    }
    if ((previewType === 'uploaded' || previewType === 'created') && storedPreview) {
      return '#000000';
    }
    return systemDark ? '#2c2c2e' : '#fff7ed';
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      requestCloseRef={requestCloseRef}
      animateOpacity
      animateBackdropOpacity
      title={t.editBookmark}
      allowFullscreen={false}
      maxWidthClass="max-w-[460px]"
      bodyClassName="px-6 pb-6 pt-2"
      surfaceClassName={systemDark ? 'bg-[#1c1c1e] text-white/95' : 'bg-white text-[#111827]'}
      headerClassName={systemDark ? 'bg-[#1c1c1e]' : 'bg-white'}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="flex items-center gap-5">
          <div className="flex w-[96px] shrink-0 flex-col items-center">
            <div
              className="rounded-[18px]"
              style={{
                boxShadow: systemDark
                  ? '0 8px 22px rgba(0, 0, 0, 0.45)'
                  : '0 6px 18px rgba(0, 0, 0, 0.08)',
              }}
            >
              <div
                ref={heroTileRef}
                className="relative flex h-[80px] w-[80px] items-center justify-center overflow-hidden"
                style={{ background: renderHeroBackground() }}
              >
                {previewType === 'icon' &&
                  (liveLogo ? (
                    <img
                      src={liveLogo}
                      alt={title.trim() || t.bookmarkPreviewLogo}
                      className={
                        activeIcon
                          ? 'h-full w-full object-cover'
                          : 'h-[62%] w-[62%] object-contain'
                      }
                    />
                  ) : (
                    <img
                      src="./static/svg/link.svg"
                      alt=""
                      className="h-[44%] w-[44%] brightness-0 invert"
                    />
                  ))}

                {previewType === 'text' && (
                  <span
                    className={`text-[30px] font-bold tracking-tight select-none ${
                      isLightHexColor(background) ? 'text-[#1c1c1e]' : 'text-white'
                    }`}
                  >
                    {fallbackChar}
                  </span>
                )}

                {(previewType === 'uploaded' || previewType === 'created') &&
                  (storedPreview ? (
                    <img
                      src={storedPreview}
                      alt={title.trim() || t.previewMode}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <img
                      src={
                        previewType === 'uploaded'
                          ? './static/svg/upload-01.svg'
                          : './static/svg/create.svg'
                      }
                      alt=""
                      className="h-[40%] w-[40%]"
                      style={{
                        filter: systemDark
                          ? 'brightness(0) saturate(100%) invert(68%) sepia(84%) saturate(1720%) hue-rotate(355deg) brightness(102%) contrast(101%)'
                          : 'brightness(0) saturate(100%) invert(50%) sepia(93%) saturate(2100%) hue-rotate(359deg) brightness(101%) contrast(105%)',
                      }}
                    />
                  ))}
              </div>
            </div>
            <span
              className={`mt-2 max-w-[96px] truncate text-[11.5px] font-medium ${
                systemDark ? 'text-white/55' : 'text-[#6b7280]'
              }`}
            >
              {title.trim() || t.title}
            </span>
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <label
                htmlFor={titleInputId}
                className={`mb-1 block text-[11.5px] font-medium ${labelClass}`}
              >
                {t.title}
              </label>
              <input
                id={titleInputId}
                name="title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t.title}
                className={`w-full px-3 py-2 text-[13px] ${inputClass}`}
              />
            </div>

            <div>
              <label
                htmlFor={urlInputId}
                className={`mb-1 block text-[11.5px] font-medium ${labelClass}`}
              >
                {t.url}
              </label>
              <input
                ref={urlInputRef}
                id={urlInputId}
                name="url"
                type="url"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setUrlError('');
                }}
                placeholder="https://example.com"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={Boolean(urlError)}
                aria-describedby={urlError ? urlErrorId : undefined}
                className={`w-full px-3 py-2 text-[13px] ${inputClass} ${
                  urlError ? '!border-[#ef4444] focus:!ring-[#ef4444]/20' : ''
                }`}
              />
              {urlError && (
                <p
                  id={urlErrorId}
                  role="alert"
                  className={`mt-1 text-[11.5px] font-medium ${
                    systemDark ? 'text-[#ff453a]' : 'text-[#ef4444]'
                  }`}
                >
                  {urlError}
                </p>
              )}
            </div>
          </div>
        </div>

        <BookmarkPreviewSelect
          variant="segmented"
          title={title}
          url={url}
          background={background}
          icon={activeIcon}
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

        {previewType === 'text' && (
          <div className="flex items-center justify-between gap-2 px-0.5 pt-0.5">
            <div className="flex flex-wrap items-center gap-2">
              {TEXT_BG_SWATCHES.map((hex) => {
                const active = background.trim().toUpperCase() === hex.toUpperCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    aria-label={hex}
                    aria-pressed={active}
                    onClick={() => setBackground(hex)}
                    style={{ backgroundColor: hex }}
                    className={`h-6 w-6 rounded-full cursor-pointer transition-transform active:scale-90 ${
                      active
                        ? systemDark
                          ? 'ring-2 ring-[#ff9f0a] ring-offset-2 ring-offset-[#1c1c1e] scale-105'
                          : 'ring-2 ring-[#ff7a00] ring-offset-2 ring-offset-white scale-105'
                        : 'border border-black/10 hover:scale-105'
                    }`}
                  />
                );
              })}

              {(() => {
                const isCustomColor = !TEXT_BG_SWATCHES.some(
                  (hex) => hex.toUpperCase() === background.trim().toUpperCase()
                );
                return (
                  <label
                    title={background}
                    className={`relative flex h-6 w-6 items-center justify-center rounded-full cursor-pointer overflow-hidden transition-transform active:scale-90 ${
                      isCustomColor
                        ? systemDark
                          ? 'ring-2 ring-[#ff9f0a] ring-offset-2 ring-offset-[#1c1c1e] scale-105'
                          : 'ring-2 ring-[#ff7a00] ring-offset-2 ring-offset-white scale-105'
                        : systemDark
                        ? 'border border-white/20 hover:scale-105'
                        : 'border border-black/15 hover:scale-105'
                    }`}
                    style={{
                      background:
                        'conic-gradient(from 0deg, #ff3b30, #ff9500, #ffcc00, #34c759, #32ade6, #007aff, #af52de, #ff3b30)',
                    }}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full shadow-sm border border-black/15"
                      style={{ backgroundColor: isCustomColor ? background : '#ffffff' }}
                    />
                    <input
                      type="color"
                      value={/^#[0-9a-f]{6}$/i.test(background) ? background : '#FF7A00'}
                      onChange={(e) => setBackground(e.target.value.toUpperCase())}
                      aria-label="Custom color"
                      className="sr-only"
                    />
                  </label>
                );
              })()}
            </div>

            <span
              className={`font-mono text-[11px] tabular-nums select-all ${
                systemDark ? 'text-white/45' : 'text-[#6b7280]'
              }`}
            >
              {background.toUpperCase()}
            </span>
          </div>
        )}

        <div
          className={`flex items-center justify-end gap-2.5 border-t pt-4 ${
            systemDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
          }`}
        >
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={handleRequestClose}
            className={`px-4 py-1.5 text-[13px] font-medium transition active:scale-[0.97] cursor-pointer ${
              systemDark
                ? 'bg-white/[0.10] text-white/85 hover:bg-white/[0.16]'
                : 'bg-[#f3f4f6] text-[#374151] hover:bg-[#e5e7eb]'
            }`}
          >
            {t.cancel}
          </button>
          <div
            className="rounded-[9px]"
            style={{
              boxShadow: systemDark
                ? '0 2px 8px rgba(255, 159, 10, 0.25)'
                : '0 2px 8px rgba(255, 122, 0, 0.28)',
            }}
          >
            <button
              ref={saveBtnRef}
              type="submit"
              className={`px-5 py-1.5 text-[13px] transition active:scale-[0.97] cursor-pointer ${
                systemDark
                  ? 'bg-[#ff9f0a] text-black font-semibold hover:bg-[#ffb340]'
                  : 'bg-[#ff7a00] text-white font-medium hover:bg-[#ea580c]'
              }`}
            >
              {t.save}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
