import React, { useEffect, useRef, useState } from 'react';
import type { ImageCropData, ImageWidgetData } from '../../types';
import { IMAGE_WIDGET_PRESETS } from '../../data/presets';
import { useAppStore } from '../../store/useAppStore';

interface ImageWidgetProps {
  data: ImageWidgetData;
  onUpdate: (patch: Partial<ImageWidgetData>) => void;
  onOpenConfig: () => void;
}

function isSameDay(tsA: number, tsB: number): boolean {
  const a = new Date(tsA);
  const b = new Date(tsB);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export const CroppedImageView: React.FC<{
  src: string;
  cropData?: ImageCropData;
  lang: 'zh-CN' | 'en';
}> = ({ src, cropData, lang }) => {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  if (errored) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#26282e] p-3 text-center text-white/80">
        <img
          src="./static/svg/wifi-exclamation.svg"
          alt=""
          className="mb-2 h-[5vmin] w-[5vmin] opacity-75 brightness-0 invert"
        />
        <span className="text-[1.2vmin] leading-tight">
          {lang === 'zh-CN' ? '无网络连接或链接无效' : 'No internet connection or link invalid'}
        </span>
      </div>
    );
  }

  const hasCrop =
    cropData &&
    cropData.width > 0 &&
    cropData.height > 0 &&
    cropData.naturalWidth &&
    cropData.naturalHeight;

  if (hasCrop && cropData) {
    const natW = cropData.naturalWidth!;
    const natH = cropData.naturalHeight!;
    const cx = ((cropData.x + cropData.width / 2) / natW) * 100;
    const cy = ((cropData.y + cropData.height / 2) / natH) * 100;
    const scaleX = natW / cropData.width;
    const scaleY = natH / cropData.height;
    const zoom = Math.max(1, Math.min(scaleX, scaleY));

    return (
      <img
        src={src}
        alt=""
        draggable={false}
        onError={() => setErrored(true)}
        className="h-full w-full object-cover"
        style={{
          objectPosition: `${cx}% ${cy}%`,
          transform: `scale(${zoom})`,
          transformOrigin: `${cx}% ${cy}%`,
        }}
      />
    );
  }

  return (
    <img
      src={src}
      alt=""
      draggable={false}
      onError={() => setErrored(true)}
      className="h-full w-full object-cover"
    />
  );
};

export const ImageWidget: React.FC<ImageWidgetProps> = ({
  data,
  onUpdate,
  onOpenConfig,
}) => {
  const lang = useAppStore((s) => s.settings.lang);
  const loadedImages = useAppStore((s) => s.loadedImages);
  const rotatedRef = useRef(false);

  const pickRandomImage = () => {
    if (data.sourceType === 'custom' && loadedImages.length > 1) {
      const pool = loadedImages.filter((img) => img.id !== data.loadedImageId);
      const chosen = pool[Math.floor(Math.random() * pool.length)] ?? loadedImages[0];
      onUpdate({
        sourceType: 'custom',
        loadedImageId: chosen.id,
        imageId: chosen.imageId,
        cropData: chosen.cropData,
        dateUpdated: Date.now(),
      });
      return;
    }
    if (data.sourceType === 'custom' && loadedImages.length === 1) {
      onUpdate({ dateUpdated: Date.now() });
      return;
    }
    const pool = IMAGE_WIDGET_PRESETS.filter((p) => p.id !== data.presetId);
    const chosen = pool[Math.floor(Math.random() * pool.length)] ?? IMAGE_WIDGET_PRESETS[0];
    onUpdate({
      sourceType: 'preset',
      presetId: chosen.id,
      dateUpdated: Date.now(),
    });
  };

  useEffect(() => {
    if (rotatedRef.current) return;
    if (data.change === 'newtab') {
      rotatedRef.current = true;
      pickRandomImage();
    }
  }, []);

  useEffect(() => {
    if (data.change !== 'day') return;
    const checkDay = () => {
      if (!data.dateUpdated || !isSameDay(data.dateUpdated, Date.now())) {
        pickRandomImage();
      }
    };
    checkDay();
    const id = setInterval(checkDay, 60_000);
    return () => clearInterval(id);
  }, [data.change, data.dateUpdated]);

  const customEntry =
    data.sourceType === 'custom'
      ? loadedImages.find((img) => img.id === data.loadedImageId)
      : undefined;

  const presetEntry =
    IMAGE_WIDGET_PRESETS.find((p) => p.id === data.presetId) ?? IMAGE_WIDGET_PRESETS[0];

  const src = customEntry?.imageId || data.imageId || presetEntry.src;
  const cropData = customEntry?.cropData ?? data.cropData;

  return (
    <div
      onClick={onOpenConfig}
      className="h-full w-full overflow-hidden rounded-[3vmin] bg-[#202328] cursor-pointer select-none"
    >
      <CroppedImageView src={src} cropData={cropData} lang={lang} />
    </div>
  );
};
