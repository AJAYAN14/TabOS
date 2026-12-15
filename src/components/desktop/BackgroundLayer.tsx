import React from 'react';
import { useAppStore } from '../../store/useAppStore';
import { WALLPAPER_PRESETS } from '../../data/presets';
import { useStoredImage } from '../../hooks/useStoredImage';

interface BackgroundLayerProps {
  className?: string;
}

export const BackgroundLayer: React.FC<BackgroundLayerProps> = ({ className = '' }) => {
  const background = useAppStore((s) => s.settings.background);
  const blur = useAppStore((s) => s.settings.backgroundBlur);

  const customImageSrc = useStoredImage(
    background.type === 'custom' ? background.src : null
  );

  const preset =
    WALLPAPER_PRESETS.find((p) => p.id === background.src) ?? WALLPAPER_PRESETS[0];

  const imgSrc =
    background.type === 'custom' ? customImageSrc : preset.src;

  return (
    <div className={`fixed inset-0 -z-10 overflow-hidden ${className}`}>
      <div
        className="h-full w-full bg-cover bg-center"
        style={{
          backgroundImage: imgSrc ? `url("${imgSrc}")` : undefined,
          transform: 'scale(1.15)',
          filter: blur > 0 ? `blur(${blur}px)` : undefined,
        }}
      />
    </div>
  );
};
