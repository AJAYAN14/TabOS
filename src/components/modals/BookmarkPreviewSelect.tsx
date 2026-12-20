import React, { useEffect, useRef, useState } from 'react';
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
  lang: 'zh-CN' | 'en';
  dark?: boolean;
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
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cleanupCaptureRef = useRef<(() => void) | null>(null);
  const [notice, setNotice] = useState('');

  const storedPreview = useStoredImage(previewImageId);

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
      setNotice(lang === 'zh-CN' ? '图片读取失败，请更换有效图片文件' : 'Failed to load image file');
    } finally {
      e.target.value = '';
    }
  };

  const handleCreatePreview = async () => {
    if (!validUrl) return;
    setNotice('');
    if (!isExtensionEnv()) {
      setNotice(
        lang === 'zh-CN'
          ? '网页截图裁剪仅在 Chrome 扩展模式下可用'
          : 'Screenshot cropper is only available in Chrome Extension mode'
      );
      return;
    }
    const granted = await requestHostOriginPermission(url);
    if (!granted) {
      setNotice(
        lang === 'zh-CN'
          ? '未获得该站点访问权限，无法执行网页截图'
          : 'Site permission was denied; screenshot capture cancelled'
      );
      return;
    }
    cleanupCaptureRef.current?.();
    cleanupCaptureRef.current = startBookmarkScreenshotCapture(url, async (dataUrl) => {
      const id = uid('shot');
      await saveImageToDB(id, dataUrl);
      onChange({ previewType: 'created', previewImageId: id });
    });
  };

  const labels =
    lang === 'zh-CN'
      ? { logo: '图标', text: '文字', upload: '上传', create: '截图' }
      : { logo: 'Logo', text: 'Text', upload: 'Upload', create: 'Create' };

  const tileBase =
    'relative flex h-[58px] w-[58px] items-center justify-center rounded-[14px] overflow-hidden cursor-pointer transition-transform active:scale-95';

  const activeRing = dark
    ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#1e1e22]'
    : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-[#f5f5f7]';

  const activeLabel = dark ? 'text-[#64b5ff] font-medium' : 'text-[#007aff] font-medium';
  const idleLabel = dark ? 'text-white/55' : 'text-[#6e6e73]';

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
