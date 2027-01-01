import React, { useContext, useEffect, useState } from 'react';
import type { BookmarkData } from '../../types';
import { getFaviconUrl, isFullBleedSvgIcon, normalizeUrl, openLink, warmUpOrigin } from '../../platform/browser';
import { useAppStore } from '../../store/useAppStore';
import { useStoredImage } from '../../hooks/useStoredImage';
import { getAppleIconRadiusPx, useSquircle } from '../../hooks/useSquircle';
import { getAdaptiveLabelTextShadow } from '../../utils/wallpaperLuminance';
import { buildUrlUsageKey } from '../../utils/spotlightRecommendations';
import {
  DESKTOP_HOVER_TOOLTIP_DWELL_MS,
  DESKTOP_HOVER_TOOLTIP_IDLE_MS,
  DesktopIconHoverTooltipContext,
} from '../../utils/desktopItemLabel';
import { getIconTileAppearance, isLightHexColor, MAC_ICON_RADIUS_CLASS, MAC_ROUNDED_FONT } from './widgetTheme';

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
  const showIconLabels = useAppStore((s) => s.settings.showIconLabels !== false);
  const desktopHoverTooltip = useContext(DesktopIconHoverTooltipContext);
  const iconHoverTooltip = !compact ? desktopHoverTooltip : undefined;
  const setEditMode = useAppStore((s) => s.setEditMode);
  const recordUsage = useAppStore((s) => s.recordUsage);
  const [imgFailed, setImgFailed] = useState(false);
  const tileSquircleRef = useSquircle<HTMLAnchorElement>(null, {
    radius: getAppleIconRadiusPx,
  });
  const editOverlaySquircleRef = useSquircle<HTMLButtonElement>(null, {
    radius: getAppleIconRadiusPx,
    enabled: Boolean(editMode && onEdit),
  });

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

  const isCoverIcon = data.iconFit ? data.iconFit === 'cover' : Boolean(data.icon);
  const useFullBleedSvg = !showFullImage && !showLetter && isFullBleedSvgIcon(data.icon);
  const appearance = getIconTileAppearance(iconStyle);

  const hasCustomTextBg = data.previewType === 'text' && Boolean(data.background);
  const tileBg = showFullImage
    ? '#1e2025'
    : hasCustomTextBg
    ? data.background
    : appearance.tileBg ??
      (showLetter
        ? data.background || '#f1f1f1'
        : useFullBleedSvg || isCoverIcon
        ? 'transparent'
        : data.iconBg || '#ffffff');

  const tileStyle: React.CSSProperties = {
    backgroundColor: tileBg,
    ...(showFullImage || hasCustomTextBg ? {} : appearance.tileStyle),
  };

  const letterFill = isLightHexColor(tileBg) ? '#1c1c1e' : appearance.letterFill;

  const fullImageMediaStyle = appearance.getMediaStyle(true);
  const iconMediaStyle = appearance.getMediaStyle(isCoverIcon);

  const targetHref = normalizeUrl(data.url) || '#';

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    if (editMode) {
      setEditMode(false);
      return;
    }
    recordUsage(buildUrlUsageKey(data.url));
    openLink(data.url, openCase);
  };

  const handleAuxClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.button === 1 && !editMode) {
      e.preventDefault();
      recordUsage(buildUrlUsageKey(data.url));
      openLink(data.url, 'newTab');
    }
  };

  return (
    <div
      data-bookmark-widget="true"
      className="flex h-full w-full flex-col items-center justify-center select-none"
    >
      <div
        data-icon-hitbox="true"
        data-tooltip={iconHoverTooltip}
        data-tooltip-follow={iconHoverTooltip ? 'cursor' : undefined}
        data-tooltip-dwell-ms={iconHoverTooltip ? String(DESKTOP_HOVER_TOOLTIP_DWELL_MS) : undefined}
        data-tooltip-idle-ms={iconHoverTooltip ? String(DESKTOP_HOVER_TOOLTIP_IDLE_MS) : undefined}
        className={`relative shrink-0 ${compact ? 'h-full w-full' : 'aspect-square'}`}
        style={
          compact
            ? undefined
            : {
                width: 'var(--icon-size, 56px)',
                height: 'var(--icon-size, 56px)',
              }
        }
      >
        <a
          ref={tileSquircleRef}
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
          className={`mac-pressable relative flex h-full w-full cursor-pointer items-center justify-center ${MAC_ICON_RADIUS_CLASS} overflow-hidden focus:outline-none`}
          style={tileStyle}
        >
          {showFullImage ? (
            <img
              src={previewSrc!}
              alt={data.title}
              draggable={false}
              style={fullImageMediaStyle}
              className="h-full w-full object-cover"
            />
          ) : showLetter ? (
            <svg viewBox="0 0 200 200" className="h-[55%] w-[55%]">
              <text
                x="50%"
                y="55%"
                dominantBaseline="middle"
                textAnchor="middle"
                fill={letterFill}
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
              style={iconMediaStyle}
              className={isCoverIcon ? 'h-full w-full object-cover' : 'h-[62%] w-[62%] object-contain'}
              onError={() => setImgFailed(true)}
            />
          )}
          {appearance.overlayRingShadow && (
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 ${MAC_ICON_RADIUS_CLASS}`}
              style={{ boxShadow: appearance.overlayRingShadow }}
            />
          )}
        </a>

        {editMode && onEdit && (
          <button
            ref={editOverlaySquircleRef}
            type="button"
            data-widget-editmode-button="true"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onEdit();
            }}
            className={`absolute inset-0 z-20 flex items-center justify-center ${MAC_ICON_RADIUS_CLASS} bg-white/92 opacity-0 hover:opacity-100 transition-opacity duration-150 cursor-pointer`}
            aria-label="Edit bookmark"
          >
            <svg className="h-[44%] w-[44%] text-[#007aff]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
            </svg>
          </button>
        )}
      </div>

      {!compact && showIconLabels && (
        <span
          className="pointer-events-none w-full px-1 truncate text-center font-medium leading-[16px] h-[16px]"
          style={{
            marginTop: 'var(--icon-label-gap, 5px)',
            fontSize: 'var(--icon-label-size, 12px)',
            color: titleColor ?? fontColor,
            textShadow: getAdaptiveLabelTextShadow(titleColor ?? fontColor),
          }}
        >
          {data.title}
        </span>
      )}
    </div>
  );
});
