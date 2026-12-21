import React, { useRef } from 'react';
import type { FolderData } from '../../types';
import { getFaviconUrl, isFullBleedSvgIcon } from '../../platform/browser';
import { useAppStore } from '../../store/useAppStore';
import { getElementOriginRect, type OriginRect } from '../../utils/originRect';
import { getAdaptiveLabelTextShadow } from '../../utils/wallpaperLuminance';
import { getAppleIconRadiusPx, useSquircle } from '../../hooks/useSquircle';
import {
  getIconTileAppearance,
  type IconTileAppearance,
} from './widgetTheme';

const getFolderMiniIconRadius = (w: number, h: number) => Math.min(w, h) * 0.26;
const FOLDER_OUTER_BORDER = {
  width: 1,
  color: 'rgba(255, 255, 255, 0.44)',
} as const;

const FolderMiniIconTile: React.FC<{
  tileBg: string;
  tileStyle?: React.CSSProperties;
  useNativeRadius?: boolean;
  children: React.ReactNode;
}> = ({ tileBg, tileStyle, useNativeRadius = false, children }) => {
  const tileRef = useSquircle<HTMLDivElement>(null, {
    radius: getFolderMiniIconRadius,
    enabled: !useNativeRadius,
  });
  return (
    <div
      ref={tileRef}
      className="relative flex h-full w-full min-h-0 min-w-0 items-center justify-center overflow-hidden"
      style={{
        borderRadius: useNativeRadius ? '26%' : '30%',
        backgroundColor: tileBg,
        ...tileStyle,
      }}
    >
      {children}
    </div>
  );
};

const FolderMiniItemTile: React.FC<{
  item: FolderData['items'][number];
  appearance: IconTileAppearance;
  useNativeRadius?: boolean;
}> = ({ item, appearance, useNativeRadius = false }) => {
  const isLetter = item.data.previewType === 'text';
  const fallbackBg = item.data.iconBg || item.data.background || '#ffffff';
  const useFullBleedSvg = !isLetter && isFullBleedSvgIcon(item.data.icon);
  const tileBg =
    appearance.tileBg ?? (useFullBleedSvg ? 'transparent' : fallbackBg);
  const iconSrc = item.data.icon || getFaviconUrl(item.data.url);
  const mediaStyle = appearance.getMediaStyle(Boolean(item.data.icon));

  return (
    <FolderMiniIconTile
      tileBg={tileBg}
      tileStyle={appearance.tileStyle}
      useNativeRadius={useNativeRadius}
    >
      {isLetter ? (
        <span
          className="font-semibold leading-none"
          style={{
            fontSize: 'var(--mini-font-size, 0.8vmin)',
            color: appearance.letterFill,
          }}
        >
          {(item.data.title || '?').slice(0, 1).toUpperCase()}
        </span>
      ) : (
        <img
          src={iconSrc}
          alt=""
          draggable={false}
          style={mediaStyle}
          className={
            item.data.icon
              ? 'h-full w-full object-cover'
              : 'w-[65%] h-[65%] object-contain'
          }
          onError={(e) => {
            const img = e.currentTarget as HTMLImageElement;
            if (item.data.icon && img.src !== getFaviconUrl(item.data.url)) {
              img.src = getFaviconUrl(item.data.url);
              img.className = 'w-[65%] h-[65%] object-contain';
              if (img.parentElement && !appearance.tileBg) {
                img.parentElement.style.backgroundColor = fallbackBg;
              }
            } else {
              img.style.display = 'none';
            }
          }}
        />
      )}
      {appearance.overlayRingShadow && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            borderRadius: useNativeRadius ? '26%' : '30%',
            boxShadow: appearance.overlayRingShadow,
          }}
        />
      )}
    </FolderMiniIconTile>
  );
};

export const FolderMiniGridPreview: React.FC<{
  items: FolderData['items'];
  useNativeRadius?: boolean;
}> = ({ items, useNativeRadius = false }) => {
  const iconStyle = useAppStore((s) => s.settings.iconStyle ?? 'default');
  const appearance = getIconTileAppearance(iconStyle);

  return (
    <div
      className="grid h-full w-full"
      style={{
        gridTemplateColumns: 'repeat(3, 1fr)',
        gridTemplateRows: 'repeat(3, 1fr)',
        gap: '8%',
      }}
    >
      {items.slice(0, 9).map((item) => (
        <FolderMiniItemTile
          key={item.id}
          item={item}
          appearance={appearance}
          useNativeRadius={useNativeRadius}
        />
      ))}
    </div>
  );
};

interface FolderWidgetProps {
  data: FolderData;
  onOpen: (originRect?: OriginRect | null) => void;
  compact?: boolean;
  originKey?: string;
  hidden?: boolean;
  revealing?: boolean;
}

export const FolderWidget: React.FC<FolderWidgetProps> = ({
  data,
  onOpen,
  compact = false,
  originKey,
  hidden = false,
  revealing = false,
}) => {
  const fontColor = useAppStore((s) => s.settings.fontColor);
  const iconStyle = useAppStore((s) => s.settings.iconStyle ?? 'default');
  const appearance = getIconTileAppearance(iconStyle);
  const iconBoxRef = useRef<HTMLDivElement | null>(null);
  const folderSurfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getAppleIconRadiusPx,
  });
  const folderBorderRef = useSquircle<HTMLDivElement>(null, {
    radius: getAppleIconRadiusPx,
    border: FOLDER_OUTER_BORDER,
  });

  const handleOpen = () => {
    onOpen(getElementOriginRect(iconBoxRef.current));
  };

  const rootLockClass = hidden || revealing ? 'folder-origin-locked' : '';
  const iconVisibilityClass = revealing
    ? 'folder-origin-icon-revealing'
    : hidden
    ? 'folder-origin-icon-hidden'
    : '';
  const labelVisibilityClass = revealing
    ? 'folder-origin-label-revealing'
    : hidden
    ? 'folder-origin-label-hidden'
    : '';

  return (
    <div
      onClick={handleOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') handleOpen();
      }}
      className={`flex h-full w-full flex-col items-center justify-center cursor-pointer select-none focus:outline-none ${rootLockClass}`}
    >
      <div
        ref={iconBoxRef}
        data-icon-hitbox="true"
        data-folder-origin-key={originKey}
        className={`mac-pressable mac-pressable-glass relative shrink-0 ${compact ? 'h-full w-full' : 'w-[40%] aspect-square'} ${iconVisibilityClass}`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            borderRadius: '25.6%',
            boxShadow: '0 6px 14px rgba(0, 0, 0, 0.2)',
          }}
        />
        <div
          ref={folderSurfaceRef}
          className="relative h-full w-full overflow-hidden"
          style={{
            borderRadius: '25.6%',
            background:
              'var(--glass-bg, linear-gradient(155deg, rgba(255, 255, 255, 0.42) 0%, rgba(255, 255, 255, 0.22) 100%))',
            backdropFilter: 'blur(20px) saturate(180%)',
            WebkitBackdropFilter: 'blur(20px) saturate(180%)',
            boxShadow: 'inset 0 1px 0 var(--glass-highlight, rgba(255, 255, 255, 0.45))',
            ...appearance.folderSurfaceStyle,
            padding: '15%',
          }}
        >
          <FolderMiniGridPreview items={data.items} />
        </div>
        <div
          ref={folderBorderRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
        />
      </div>

      {!compact && (
        <span
          className={`pointer-events-none mt-[1.3vmin] w-full px-[12px] min-h-[2.333vmin] truncate text-center text-[1.6vmin] font-medium leading-tight ${labelVisibilityClass}`}
          style={{
            color: fontColor,
            textShadow: getAdaptiveLabelTextShadow(fontColor),
          }}
        >
          {data.title}
        </span>
      )}
    </div>
  );
};
