import React, { useEffect, useRef, useState } from 'react';
import { getT, type SupportedLang } from '../../i18n';
import type { BookmarkPreviewType } from '../../types';
import {
  getFaviconUrl,
  isExtensionEnv,
  isFullBleedSvgIcon,
  isValidUrl,
  requestHostOriginPermission,
  startBookmarkScreenshotCapture,
} from '../../platform/browser';
import { compressImageFile, saveImageToDB } from '../../platform/storage';
import { useStoredImage } from '../../hooks/useStoredImage';
import { APPLE_SQUIRCLE_SMOOTHING, useSquircle } from '../../hooks/useSquircle';
import { uid } from '../../store/useAppStore';

interface BookmarkPreviewSelectProps {
  title: string;
  url: string;
  background: string;
  icon?: string;
  iconBg?: string;
  previewType: BookmarkPreviewType;
  previewImageId?: string;
  onChange: (patch: {
    previewType: BookmarkPreviewType;
    previewImageId?: string;
    icon?: string;
  }) => void;
  lang: SupportedLang;
  dark?: boolean;
  variant?: 'tiles' | 'segmented';
}

export const BookmarkPreviewSelect: React.FC<BookmarkPreviewSelectProps> = ({
  title,
  url,
  background,
  icon,
  iconBg,
  previewType,
  previewImageId,
  onChange,
  lang,
  dark = false,
  variant = 'tiles',
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cleanupCaptureRef = useRef<(() => void) | null>(null);
  const [notice, setNotice] = useState('');

  const t = getT(lang);
  const storedPreview = useStoredImage(previewImageId);
  const segTrackRef = useSquircle<HTMLDivElement>(null, {
    radius: 10,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
    enabled: variant === 'segmented',
  });
  const segThumbRef = useSquircle<HTMLDivElement>(null, {
    radius: 8,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
    enabled: variant === 'segmented',
  });

  useEffect(() => {
    return () => {
      cleanupCaptureRef.current?.();
    };
  }, []);

  const validUrl = isValidUrl(url);
  const liveLogo = icon || (validUrl ? getFaviconUrl(url) : '');

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNotice('');
    try {
      const dataUrl = await compressImageFile(file, 640, 0.85);
      const id = uid('bmimg');
      await saveImageToDB(id, dataUrl);
      onChange({ previewType: 'uploaded', previewImageId: id });
    } catch {
      setNotice(t.bookmarkPreviewImageLoadFailed);
    } finally {
      e.target.value = '';
    }
  };

  const handleCreatePreview = async () => {
    if (!validUrl) return;
    setNotice('');
    if (!isExtensionEnv()) {
      setNotice(t.extensionOnlyTip);
      return;
    }
    const granted = await requestHostOriginPermission(url);
    if (!granted) {
      setNotice(t.bookmarkPreviewPermissionDenied);
      return;
    }
    cleanupCaptureRef.current?.();
    cleanupCaptureRef.current = startBookmarkScreenshotCapture(url, async (dataUrl) => {
      const id = uid('shot');
      await saveImageToDB(id, dataUrl);
      onChange({ previewType: 'created', previewImageId: id });
    });
  };

  const labels = {
    logo: t.bookmarkPreviewLogo,
    text: t.bookmarkPreviewText,
    upload: t.bookmarkPreviewUpload,
    create: t.bookmarkPreviewCreate,
  };

  const tileBase =
    'relative flex h-[58px] w-[58px] items-center justify-center rounded-[14px] overflow-hidden cursor-pointer transition-transform active:scale-95';

  const activeRing = dark
    ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#1c1c1e]'
    : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-[#f2f2f7]';

  const activeLabel = dark ? 'text-[#1ea5fc] font-medium' : 'text-[#007aff] font-medium';
  const idleLabel = dark ? 'text-white/55' : 'text-[#6c6c70]';

  if (variant === 'segmented') {
    const segOptions: Array<{ id: BookmarkPreviewType; label: string }> = [
      { id: 'icon', label: labels.logo },
      { id: 'text', label: labels.text },
      { id: 'uploaded', label: labels.upload },
      { id: 'created', label: labels.create },
    ];
    const activeIdx = Math.max(
      0,
      segOptions.findIndex((item) => item.id === previewType)
    );
    const accentTextClass = dark
      ? 'text-[#ff9f0a] hover:text-[#ffb340]'
      : 'text-[#ff7a00] hover:text-[#ea580c]';

    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between min-h-[20px]">
          <span
            className={`text-[11.5px] font-medium ${
              dark ? 'text-white/60' : 'text-[#6b7280]'
            }`}
          >
            {t.previewMode}
          </span>

          {previewType === 'uploaded' && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`inline-flex items-center gap-1 text-[11.5px] font-medium transition-transform active:scale-[0.97] cursor-pointer ${accentTextClass}`}
            >
              <img
                src="./static/svg/upload-01.svg"
                alt=""
                className="h-3.5 w-3.5"
                style={{
                  filter: dark
                    ? 'brightness(0) saturate(100%) invert(68%) sepia(84%) saturate(1720%) hue-rotate(355deg) brightness(102%) contrast(101%)'
                    : 'brightness(0) saturate(100%) invert(50%) sepia(93%) saturate(2100%) hue-rotate(359deg) brightness(101%) contrast(105%)',
                }}
              />
              <span>{labels.upload}</span>
            </button>
          )}

          {previewType === 'created' && (
            <button
              type="button"
              onClick={handleCreatePreview}
              disabled={!validUrl}
              className={`inline-flex items-center gap-1 text-[11.5px] font-medium transition-transform active:scale-[0.97] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${accentTextClass}`}
            >
              <img
                src="./static/svg/create.svg"
                alt=""
                className="h-3.5 w-3.5"
                style={{
                  filter: dark
                    ? 'brightness(0) saturate(100%) invert(68%) sepia(84%) saturate(1720%) hue-rotate(355deg) brightness(102%) contrast(101%)'
                    : 'brightness(0) saturate(100%) invert(50%) sepia(93%) saturate(2100%) hue-rotate(359deg) brightness(101%) contrast(105%)',
                }}
              />
              <span>{labels.create}</span>
            </button>
          )}
        </div>

        <div
          ref={segTrackRef}
          role="radiogroup"
          aria-label={t.previewMode}
          className={`relative grid grid-cols-4 p-1 select-none border ${
            dark
              ? 'bg-white/[0.07] border-white/[0.07]'
              : 'bg-[#f3f4f6] border-black/[0.05]'
          }`}
        >
          <div
            aria-hidden="true"
            style={{
              width: 'calc((100% - 8px) / 4)',
              transform: `translate3d(${activeIdx * 100}%, 0, 0)`,
              transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              boxShadow: dark
                ? '0 1px 3px rgba(0, 0, 0, 0.42)'
                : '0 1px 3px rgba(0, 0, 0, 0.08)',
            }}
            className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-[8px]"
          >
            <div
              ref={segThumbRef}
              className={`h-full w-full ${dark ? 'bg-[#3a3a3c]' : 'bg-white'}`}
            />
          </div>

          {segOptions.map((opt) => {
            const active = previewType === opt.id;
            const disabled = opt.id === 'created' && !validUrl;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={disabled}
                onClick={() => {
                  if (opt.id === 'uploaded') {
                    onChange({ previewType: 'uploaded' });
                    if (!storedPreview) {
                      fileInputRef.current?.click();
                    }
                    return;
                  }
                  if (opt.id === 'created') {
                    onChange({ previewType: 'created' });
                    if (!storedPreview && validUrl) {
                      void handleCreatePreview();
                    }
                    return;
                  }
                  onChange({ previewType: opt.id });
                }}
                className={`relative z-10 py-1.5 text-[12px] transition-colors duration-150 cursor-pointer active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed ${
                  active
                    ? dark
                      ? 'font-semibold text-[#ff9f0a]'
                      : 'font-semibold text-[#ff7a00]'
                    : dark
                    ? 'font-medium text-white/60 hover:text-white/90'
                    : 'font-medium text-[#6b7280] hover:text-[#111827]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={handleUploadFile}
          className="hidden"
        />

        {notice && (
          <p
            role="status"
            aria-live="polite"
            className={`text-[11.5px] ${dark ? 'text-amber-400' : 'text-amber-600'}`}
          >
            {notice}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2 pt-1">
      <div className="flex items-start justify-center gap-5">
      {/* 1. Logo */}
      <button
        type="button"
        onClick={() => onChange({ previewType: 'icon' })}
        className="flex flex-col items-center gap-1.5 focus:outline-none"
      >
        <div
          className={`${tileBase} ${previewType === 'icon' ? activeRing : ''}`}
          style={{
            background: liveLogo
              ? isFullBleedSvgIcon(icon)
                ? 'transparent'
                : iconBg || '#ffffff'
              : 'linear-gradient(135deg, #007aff, #5856d6)',
          }}
        >
          {liveLogo ? (
            <img
              src={liveLogo}
              alt="Logo"
              className={icon ? 'h-full w-full object-cover' : 'h-[62%] w-[62%] object-contain'}
            />
          ) : (
            <img src="./static/svg/link.svg" alt="" className="h-[44%] w-[44%] brightness-0 invert" />
          )}
        </div>
        <span className={`text-[11.5px] ${previewType === 'icon' ? activeLabel : idleLabel}`}>
          {labels.logo}
        </span>
      </button>

      {/* 2. Text */}
      <button
        type="button"
        onClick={() => onChange({ previewType: 'text' })}
        className="flex flex-col items-center gap-1.5 focus:outline-none"
      >
        <div
          className={`${tileBase} ${previewType === 'text' ? activeRing : ''}`}
          style={{ backgroundColor: background || '#8e8e93' }}
        >
          <span className="text-[22px] font-semibold text-white">
            {(title || url || 'A').trim().slice(0, 1).toUpperCase()}
          </span>
        </div>
        <span className={`text-[11.5px] ${previewType === 'text' ? activeLabel : idleLabel}`}>
          {labels.text}
        </span>
      </button>

      {/* 3. Upload */}
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="flex flex-col items-center gap-1.5 focus:outline-none"
      >
        <div
          className={`${tileBase} ${previewType === 'uploaded' ? activeRing : ''}`}
          style={{
            background: 'linear-gradient(135deg, #fbbf24, #f97316)',
          }}
        >
          {previewType === 'uploaded' && storedPreview ? (
            <img src={storedPreview} alt="Upload" className="h-full w-full object-cover" />
          ) : (
            <img src="./static/svg/upload-01.svg" alt="" className="h-[44%] w-[44%] brightness-0 invert" />
          )}
        </div>
        <span className={`text-[11.5px] ${previewType === 'uploaded' ? activeLabel : idleLabel}`}>
          {labels.upload}
        </span>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={handleUploadFile}
          className="hidden"
        />
      </button>

      {/* 4. Create (Screenshot) */}
      <button
        type="button"
        onClick={handleCreatePreview}
        disabled={!validUrl}
        className="flex flex-col items-center gap-1.5 focus:outline-none disabled:opacity-45"
      >
        <div
          className={`${tileBase} ${previewType === 'created' ? activeRing : ''}`}
          style={{ backgroundColor: '#34c759' }}
        >
          {previewType === 'created' && storedPreview ? (
            <img src={storedPreview} alt="Create" className="h-full w-full object-cover" />
          ) : (
            <img src="./static/svg/create.svg" alt="" className="h-[44%] w-[44%] brightness-0 invert" />
          )}
        </div>
        <span className={`text-[11.5px] ${previewType === 'created' ? activeLabel : idleLabel}`}>
          {labels.create}
        </span>
      </button>
      </div>
      {notice && (
        <p className="text-center text-xs text-amber-600">{notice}</p>
      )}
    </div>
  );
};
