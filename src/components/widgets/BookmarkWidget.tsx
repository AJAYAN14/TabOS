import React, { useEffect, useState } from 'react';
import type { BookmarkData } from '../../types';
import { getFaviconUrl, isFullBleedSvgIcon, normalizeUrl, openLink, warmUpOrigin } from '../../platform/browser';
import { useAppStore } from '../../store/useAppStore';
import { useStoredImage } from '../../hooks/useStoredImage';
import { MAC_ROUNDED_FONT } from './widgetTheme';

const WEBP_BOOKMARK_ICONS = new Set([
  'gemini',
  'chatgpt',
  'zhipuai',
  'github',
  'x',
  'gmail',
  'douyin',
  'supabase',
  'vqq',
  'iqiyi',
]);

function resolveBookmarkIconSrc(icon?: string): string | undefined {
  if (!icon) return icon;
  const match = icon.match(/^(\.?\/static\/images\/bookmarks\/)([a-z0-9-]+)\.svg$/i);
  if (match && WEBP_BOOKMARK_ICONS.has(match[2].toLowerCase())) {
    return `${match[1]}${match[2]}.webp`;
  }
  return icon;
}

interface BookmarkWidgetProps {
  data: BookmarkData;
  editMode?: boolean;
  onEdit?: () => void;
  titleColor?: string;
  compact?: boolean;
}

export const BookmarkWidget: React.FC<BookmarkWidgetProps> = React.memo(({
  data,
  editMode = false,
  onEdit,
  titleColor,
  compact = false,
}) => {
  const openCase = useAppStore((s) => s.settings.openCase);
  const fontColor = useAppStore((s) => s.settings.fontColor);
  const iconStyle = useAppStore((s) => s.settings.iconStyle ?? 'default');
  const iconTintColor = useAppStore((s) => s.settings.iconTintColor ?? '#007aff');
  const setEditMode = useAppStore((s) => s.setEditMode);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [data.url, data.icon]);

  const previewSrc = useStoredImage(
    data.previewType === 'created' || data.previewType === 'uploaded'
      ? data.previewImageId
      : null
  );

  const resolvedIcon = resolveBookmarkIconSrc(data.icon);
  const favicon = resolvedIcon || getFaviconUrl(data.url);
  const showFullImage =
    (data.previewType === 'created' || data.previewType === 'uploaded') && !!previewSrc;
  const showLetter = data.previewType === 'text' || (!showFullImage && (imgFailed || !favicon));

  const useFullBleedSvg = !showFullImage && !showLetter && isFullBleedSvgIcon(data.icon);

  const tileBg = showFullImage
    ? '#1e2025'
    : iconStyle === 'dark'
    ? '#1c1d22'
    : iconStyle === 'clear'
    ? 'rgba(255, 255, 255, 0.24)'
    : iconStyle === 'tinted'
    ? 'rgba(22, 24, 30, 0.62)'
    : showLetter
    ? data.background || '#f1f1f1'
    : useFullBleedSvg
    ? 'transparent'
    : data.iconBg || '#ffffff';

  const tileStyle: React.CSSProperties = {
    backgroundColor: tileBg,
    ...(iconStyle === 'dark'
      ? {
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14), inset 0 0 0 1px rgba(255,255,255,0.08)',
        }
      : iconStyle === 'clear'
      ? {
          backdropFilter: 'blur(14px) saturate(160%)',
          WebkitBackdropFilter: 'blur(14px) saturate(160%)',
          boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.65), inset 0 0 0 1px rgba(255,255,255,0.34)',
        }
      : iconStyle === 'tinted'
      ? {
          backgroundImage: `linear-gradient(145deg, color-mix(in srgb, ${iconTintColor} 38%, rgba(255,255,255,0.18)), color-mix(in srgb, ${iconTintColor} 18%, rgba(16,18,24,0.82)))`,
          backdropFilter: 'blur(12px) saturate(150%)',
          WebkitBackdropFilter: 'blur(12px) saturate(150%)',
          boxShadow: `inset 0 1px 0 rgba(255,255,255,0.28), inset 0 0 0 1px color-mix(in srgb, ${iconTintColor} 45%, rgba(255,255,255,0.18))`,
        }
      : {}),
  };

  const iconMediaFilter =
    iconStyle === 'dark'
      ? 'brightness(0.92) contrast(1.06)'
      : iconStyle === 'clear'
      ? 'grayscale(1) contrast(1.15) brightness(1.12)'
      : iconStyle === 'tinted'
      ? 'grayscale(1) contrast(1.18) brightness(1.08)'
      : undefined;

  const targetHref = normalizeUrl(data.url) || '#';

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    if (editMode) {
      setEditMode(false);
      return;
    }
    openLink(data.url, openCase);
  };

  const handleAuxClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.button === 1 && !editMode) {
      e.preventDefault();
      openLink(data.url, 'newTab');
    }
  };

  return (
    <div
      data-bookmark-widget="true"
      className="flex h-full w-full flex-col items-center justify-center select-none"
    >
      {/* Exact Tabrr .folder-item > .icon-container: 40% x 40%, border-radius 25%, no shadow */}
      <div
        data-icon-hitbox="true"
        className={`relative shrink-0 ${compact ? 'h-full w-full' : 'w-[40%] aspect-square'}`}
      >
        <a
          href={targetHref}
          onClick={handleClick}
          onAuxClick={handleAuxClick}
          onMouseEnter={() => {
            if (!editMode) warmUpOrigin(data.url);
          }}
          onFocus={() => {
            if (!editMode) warmUpOrigin(data.url);
          }}
          draggable={false}
          className="mac-pressable relative flex h-full w-full cursor-pointer items-center justify-center rounded-[25%] overflow-hidden focus:outline-none"
          style={tileStyle}
        >
          {showFullImage ? (
            <img
              src={previewSrc!}
              alt={data.title}
              draggable={false}
              style={iconMediaFilter ? { filter: iconMediaFilter } : undefined}
              className="h-full w-full object-cover"
            />
          ) : showLetter ? (
            <svg viewBox="0 0 200 200" className="h-[55%] w-[55%]">
              <text
                x="50%"
                y="55%"
                dominantBaseline="middle"
                textAnchor="middle"
                fill={iconStyle === 'tinted' ? iconTintColor : '#ffffff'}
                fontSize="140"
                fontWeight="600"
                fontFamily={MAC_ROUNDED_FONT}
              >
                {(data.title || data.url || '?').trim().slice(0, 1).toUpperCase()}
              </text>
            </svg>
          ) : (
            <img
              src={favicon}
              alt={data.title}
              draggable={false}
              style={iconMediaFilter ? { filter: iconMediaFilter } : undefined}
              className={data.icon ? 'h-full w-full object-cover' : 'h-[62%] w-[62%] object-contain'}
              onError={() => setImgFailed(true)}
            />
          )}
          {iconStyle === 'tinted' && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 mix-blend-color opacity-85"
              style={{ backgroundColor: iconTintColor }}
            />
          )}
        </a>

        {/* Exact Tabrr edit-mode hover pencil overlay (.edit-button) */}
        {editMode && onEdit && (
          <button
            type="button"
            data-widget-editmode-button="true"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onEdit();
            }}
            className="absolute inset-0 z-20 flex items-center justify-center rounded-[25%] bg-white/85 backdrop-blur-sm opacity-0 hover:opacity-100 transition-opacity duration-150 cursor-pointer"
            aria-label="Edit bookmark"
          >
            <svg className="h-[44%] w-[44%] text-[#007aff]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
            </svg>
          </button>
        )}
      </div>

      {!compact && (
        <span
          className="pointer-events-none mt-[1.3vmin] w-full px-[12px] min-h-[2.333vmin] truncate text-center text-[1.6vmin] font-normal leading-tight"
          style={{ color: titleColor ?? fontColor }}
        >
          {data.title}
        </span>
      )}
    </div>
  );
});
