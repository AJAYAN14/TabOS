import React, { useEffect, useState } from 'react';
import type { BookmarkData } from '../../types';
import { getFaviconUrl, isFullBleedSvgIcon, normalizeUrl, openLink, warmUpOrigin } from '../../platform/browser';
import { useAppStore } from '../../store/useAppStore';
import { useStoredImage } from '../../hooks/useStoredImage';
import { useSquircle } from '../../hooks/useSquircle';
import { MAC_ROUNDED_FONT } from './widgetTheme';

const getIconSquircleRadius = (w: number, h: number) => Math.min(w, h) * 0.25;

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
  const setEditMode = useAppStore((s) => s.setEditMode);
  const [imgFailed, setImgFailed] = useState(false);
  const iconTileRef = useSquircle<HTMLAnchorElement>(null, {
    radius: getIconSquircleRadius,
  });
  const editOverlayRef = useSquircle<HTMLButtonElement>(null, {
    radius: getIconSquircleRadius,
    enabled: editMode && Boolean(onEdit),
  });

  useEffect(() => {
    setImgFailed(false);
  }, [data.url, data.icon]);

  const previewSrc = useStoredImage(
    data.previewType === 'created' || data.previewType === 'uploaded'
      ? data.previewImageId
      : null
  );

  const favicon = data.icon || getFaviconUrl(data.url);
  const showFullImage =
    (data.previewType === 'created' || data.previewType === 'uploaded') && !!previewSrc;
  const showLetter = data.previewType === 'text' || (!showFullImage && (imgFailed || !favicon));

  const useFullBleedSvg = !showFullImage && !showLetter && isFullBleedSvgIcon(data.icon);

  const tileBg = showFullImage
    ? '#1e2025'
    : showLetter
    ? data.background || '#f1f1f1'
    : useFullBleedSvg
    ? 'transparent'
    : data.iconBg || '#ffffff';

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
          ref={iconTileRef}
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
          className="relative flex h-full w-full cursor-pointer items-center justify-center rounded-[25%] overflow-hidden focus:outline-none"
          style={{ backgroundColor: tileBg }}
        >
          {showFullImage ? (
            <img
              src={previewSrc!}
              alt={data.title}
              draggable={false}
              className="h-full w-full object-cover"
            />
          ) : showLetter ? (
            <svg viewBox="0 0 200 200" className="h-[55%] w-[55%]">
              <text
                x="50%"
                y="55%"
                dominantBaseline="middle"
                textAnchor="middle"
                fill="#ffffff"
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
              className={data.icon ? 'h-full w-full object-cover' : 'h-[62%] w-[62%] object-contain'}
              onError={() => setImgFailed(true)}
            />
          )}
        </a>

        {/* Exact Tabrr edit-mode hover pencil overlay (.edit-button) */}
        {editMode && onEdit && (
          <button
            ref={editOverlayRef}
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
