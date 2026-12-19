import React, { useRef } from 'react';
import type { FolderData } from '../../types';
import { getFaviconUrl, isFullBleedSvgIcon } from '../../platform/browser';
import { useAppStore } from '../../store/useAppStore';
import { getElementOriginRect, type OriginRect } from '../../utils/originRect';
import { useSquircle } from '../../hooks/useSquircle';

const getFolderOuterRadius = (w: number, h: number) => Math.min(w, h) * 0.2;
const getFolderMiniIconRadius = (w: number, h: number) => Math.min(w, h) * 0.3;

const FolderMiniIconTile: React.FC<{
  tileBg: string;
  children: React.ReactNode;
}> = ({ tileBg, children }) => {
  const tileRef = useSquircle<HTMLDivElement>(null, {
    radius: getFolderMiniIconRadius,
  });
  return (
    <div
      ref={tileRef}
      className="relative flex h-full w-full min-h-0 min-w-0 items-center justify-center overflow-hidden"
      style={{
        borderRadius: '30%',
        backgroundColor: tileBg,
      }}
    >
      {children}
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
  const iconBoxRef = useRef<HTMLDivElement | null>(null);
  const folderSurfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getFolderOuterRadius,
  });

  const handleOpen = () => {
    onOpen(getElementOriginRect(iconBoxRef.current));
  };

  const visibilityClass = revealing
    ? 'folder-origin-revealing'
    : hidden
    ? 'folder-origin-hidden'
    : '';

  return (
    <div
      onClick={handleOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') handleOpen();
      }}
      className={`flex h-full w-full flex-col items-center justify-center cursor-pointer select-none focus:outline-none ${visibilityClass}`}
    >
      {/* Outer 40%x40% .icon-container so inner padding: 16% is relative to the icon box, not the full grid cell */}
      <div
        ref={iconBoxRef}
        data-icon-hitbox="true"
        data-folder-origin-key={originKey}
        className={`shrink-0 ${compact ? 'h-full w-full' : 'w-[40%] aspect-square'}`}
      >
        <div
          ref={folderSurfaceRef}
          className="h-full w-full overflow-hidden backdrop-blur-md"
          style={{
            borderRadius: '20%',
            background: 'rgba(255, 255, 255, 0.5)',
            padding: '16%',
          }}
        >
          <div
            className="grid h-full w-full"
            style={{
              gridTemplateColumns: 'repeat(3, 1fr)',
              gridTemplateRows: 'repeat(3, 1fr)',
              gap: '8%',
            }}
          >
            {data.items.slice(0, 9).map((item) => {
              const fallbackBg = item.data.iconBg || item.data.background || '#ffffff';
              const useFullBleedSvg =
                item.data.previewType !== 'text' && isFullBleedSvgIcon(item.data.icon);
              const tileBg = useFullBleedSvg ? 'transparent' : fallbackBg;
              const iconSrc = item.data.icon || getFaviconUrl(item.data.url);

              return (
                <FolderMiniIconTile key={item.id} tileBg={tileBg}>
                  {item.data.previewType === 'text' ? (
                    <span className="text-[0.8vmin] font-semibold text-white">
                      {(item.data.title || '?').slice(0, 1).toUpperCase()}
                    </span>
                  ) : (
                    <img
                      src={iconSrc}
                      alt=""
                      draggable={false}
                      className={item.data.icon ? 'h-full w-full object-cover' : 'w-[65%] h-[65%] object-contain'}
                      onError={(e) => {
                        const img = e.currentTarget as HTMLImageElement;
                        if (item.data.icon && img.src !== getFaviconUrl(item.data.url)) {
                          img.src = getFaviconUrl(item.data.url);
                          img.className = 'w-[65%] h-[65%] object-contain';
                          if (img.parentElement) {
                            img.parentElement.style.backgroundColor = fallbackBg;
                          }
                        } else {
                          img.style.display = 'none';
                        }
                      }}
                    />
                  )}
                </FolderMiniIconTile>
              );
            })}
          </div>
        </div>
      </div>

      {!compact && (
        <span
          className="pointer-events-none mt-[1.3vmin] w-full px-[12px] min-h-[2.333vmin] truncate text-center text-[1.6vmin] font-normal leading-tight"
          style={{ color: fontColor }}
        >
          {data.title}
        </span>
      )}
    </div>
  );
};
