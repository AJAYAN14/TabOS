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
}

/**
 * Exact 1:1 Tabrr PreviewSelect component:
 * 4 square/rounded visual preview tiles in a row: Logo, Text, Upload, Create.
 */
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
    'relative flex h-[8vmin] w-[8vmin] min-h-[54px] min-w-[54px] items-center justify-center rounded-[25%] overflow-hidden cursor-pointer transition-transform';

  return (
    <div className="space-y-2 pt-2">
      <div className="flex items-start justify-center gap-[3.5vmin]">
      {/* 1. Logo */}
      <button
        type="button"
        onClick={() => onChange({ previewType: 'icon' })}
        className="flex flex-col items-center gap-2 focus:outline-none"
      >
        <div
          className={`${tileBase} ${
            previewType === 'icon' ? 'ring-2 ring-[#6946ff] ring-offset-2' : ''
          }`}
          style={{
            background: liveLogo
              ? isFullBleedSvgIcon(icon)
                ? 'transparent'
                : iconBg || '#ffffff'
              : 'linear-gradient(135deg, #8b5cf6, #6366f1)',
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
        <span className={`text-[max(1.4vmin,11px)] ${previewType === 'icon' ? 'text-[#6946ff] font-medium' : 'text-[#8c92a4]'}`}>
          {labels.logo}
        </span>
      </button>

      {/* 2. Text */}
      <button
        type="button"
        onClick={() => onChange({ previewType: 'text' })}
        className="flex flex-col items-center gap-2 focus:outline-none"
      >
        <div
          className={`${tileBase} ${
            previewType === 'text' ? 'ring-2 ring-[#6946ff] ring-offset-2' : ''
          }`}
          style={{ backgroundColor: background || '#f1f1f1' }}
        >
          <span className="text-[3.4vmin] font-semibold text-white">
            {(title || url || 'A').trim().slice(0, 1).toUpperCase()}
          </span>
        </div>
        <span className={`text-[1.4vmin] ${previewType === 'text' ? 'text-[#6946ff] font-medium' : 'text-[#8c92a4]'}`}>
          {labels.text}
        </span>
      </button>

      {/* 3. Upload */}
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="flex flex-col items-center gap-2 focus:outline-none"
      >
        <div
          className={`${tileBase} ${
            previewType === 'uploaded' ? 'ring-2 ring-[#6946ff] ring-offset-2' : ''
          }`}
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
        <span className={`text-[1.4vmin] ${previewType === 'uploaded' ? 'text-[#6946ff] font-medium' : 'text-[#8c92a4]'}`}>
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
        className="flex flex-col items-center gap-2 focus:outline-none disabled:opacity-45"
      >
        <div
          className={`${tileBase} ${
            previewType === 'created' ? 'ring-2 ring-[#6946ff] ring-offset-2' : ''
          }`}
          style={{ backgroundColor: '#a3e385' }}
        >
          {previewType === 'created' && storedPreview ? (
            <img src={storedPreview} alt="Create" className="h-full w-full object-cover" />
          ) : (
            <img src="./static/svg/create.svg" alt="" className="h-[44%] w-[44%] brightness-0 invert" />
          )}
        </div>
        <span className={`text-[1.4vmin] ${previewType === 'created' ? 'text-[#6946ff] font-medium' : 'text-[#8c92a4]'}`}>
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
