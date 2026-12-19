import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ImageOff, SlidersHorizontal, X } from 'lucide-react';
import type { ImageCropData, ImageWidgetData } from '../../types';
import { IMAGE_WIDGET_PRESETS } from '../../data/presets';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { getMacWidgetSurfaceStyle, MAC_SYSTEM_FONT, MAC_WIDGET_RADIUS_CLASS } from './widgetTheme';

interface ImageWidgetProps {
  data: ImageWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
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
  const systemDark = useSystemDark();
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  if (errored) {
    return (
      <div
        className="flex h-full w-full flex-col items-center justify-center gap-1.5 p-3 text-center"
        style={{
          ...getMacWidgetSurfaceStyle(systemDark ? 'dark' : 'light'),
          fontFamily: MAC_SYSTEM_FONT,
        }}
      >
        <ImageOff className={`h-[3.6vmin] w-[3.6vmin] ${systemDark ? 'text-white/55' : 'text-[#8e8e93]'}`} />
        <span className={`text-[1.15vmin] leading-tight ${systemDark ? 'text-white/75' : 'text-[#6e6e73]'}`}>
          {lang === 'zh-CN' ? '图片暂时无法加载' : 'Image unavailable'}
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
    const cx = Math.max(0, Math.min(100, ((cropData.x + cropData.width / 2) / natW) * 100));
    const cy = Math.max(0, Math.min(100, ((cropData.y + cropData.height / 2) / natH) * 100));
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
          transform: zoom > 1.01 ? `scale(${zoom})` : undefined,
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
  preview = false,
  onUpdate,
  onOpenConfig,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const loadedImages = useAppStore((s) => s.loadedImages);
  const editMode = useAppStore((s) => s.editMode);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const rotatedRef = useRef(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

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
    if (preview || rotatedRef.current) return;
    if (data.change === 'newtab') {
      rotatedRef.current = true;
      pickRandomImage();
    }
  }, []);

  useEffect(() => {
    if (preview || data.change !== 'day') return;
    const checkDay = () => {
      if (!data.dateUpdated || !isSameDay(data.dateUpdated, Date.now())) {
        pickRandomImage();
      }
    };
    checkDay();
    const id = setInterval(checkDay, 60_000);
    return () => clearInterval(id);
  }, [preview, data.change, data.dateUpdated]);

  useEffect(() => {
    if (!lightboxOpen) return;
    registerModal();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setLightboxOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      unregisterModal();
    };
  }, [lightboxOpen, registerModal, unregisterModal]);

  const customEntry =
    data.sourceType === 'custom'
      ? loadedImages.find((img) => img.id === data.loadedImageId)
      : undefined;

  const presetEntry =
    IMAGE_WIDGET_PRESETS.find((p) => p.id === data.presetId) ?? IMAGE_WIDGET_PRESETS[0];

  const src = customEntry?.imageId || data.imageId || presetEntry.src;
  const cropData = customEntry?.cropData ?? data.cropData;

  return (
    <>
      <div
        onClick={() => {
          if (preview || editMode) return;
          setLightboxOpen(true);
        }}
        className={`group relative h-full w-full overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} bg-black/20 shadow-[0_12px_30px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/20 cursor-pointer select-none`}
      >
        <CroppedImageView src={src} cropData={cropData} lang={lang} />

        {!preview && !editMode && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onOpenConfig();
            }}
            aria-label={t.widgetEditConfig}
            className="absolute right-[1.1vmin] top-[1.1vmin] z-10 flex h-[3vmin] w-[3vmin] min-h-[24px] min-w-[24px] items-center justify-center rounded-full bg-black/45 text-white opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100 hover:bg-black/65 cursor-pointer"
          >
            <SlidersHorizontal className="h-[1.45vmin] w-[1.45vmin] min-h-[12px] min-w-[12px]" />
          </button>
        )}
      </div>

      {lightboxOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/72 p-6 backdrop-blur-md animate-fade"
            style={{ fontFamily: MAC_SYSTEM_FONT }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setLightboxOpen(false);
            }}
          >
            <div className="relative flex max-h-[88vh] max-w-[90vw] flex-col items-center gap-4">
              <div className="overflow-hidden rounded-[20px] bg-[#1c1c1e] shadow-[0_24px_64px_rgba(0,0,0,0.55)] ring-1 ring-white/15">
                <img
                  src={src}
                  alt=""
                  className="block max-h-[76vh] max-w-[86vw] object-contain"
                />
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setLightboxOpen(false);
                    onOpenConfig();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/16 px-4 py-2 text-xs font-medium text-white backdrop-blur-md hover:bg-white/24 transition cursor-pointer"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>{t.imageViewerEdit}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  aria-label={t.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/16 text-white backdrop-blur-md hover:bg-white/24 transition cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
