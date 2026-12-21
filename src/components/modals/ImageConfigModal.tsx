import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { ImageChangeMode, ImageCropData, ImageWidgetData, LoadedCustomImage } from '../../types';
import { IMAGE_WIDGET_PRESETS } from '../../data/presets';
import { useAppStore, uid } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { CroppedImageView } from '../widgets/ImageWidget';
import { MacTrafficLights, macFieldClass } from '../ui/Modal';
import { MacSelect } from '../ui/MacPickers';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useSystemDark } from '../../hooks/useSystemDark';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

const getImageModalRadius = () => getViewportVminPx(3);

const ImageEditCropModal: React.FC<{
  open: boolean;
  imageUrl: string;
  initialCrop?: ImageCropData;
  isExisting: boolean;
  onCancel: () => void;
  onRemove?: () => void;
  onSave: (cropData: ImageCropData) => void;
}> = ({ open, imageUrl, initialCrop, isExisting, onCancel, onRemove, onSave }) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const systemDark = useSystemDark();
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [natSize, setNatSize] = useState<{ w: number; h: number } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [box, setBox] = useState({ x: 0.1, y: 0.1, size: 0.8 });
  const [fullscreen, setFullscreen] = useState(false);
  const cropSurfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getImageModalRadius,
    enabled: open && !fullscreen,
  });
  const dragModeRef = useRef<{
    type: 'move' | 'resize';
    startX: number;
    startY: number;
    orig: { x: number; y: number; size: number };
    rectW: number;
    rectH: number;
  } | null>(null);

  const {
    dialogRef: cropDialogRef,
    backdropRef: cropBackdropRef,
    isClosing: cropClosing,
    requestClose: requestCancel,
  } = useMacWindowMotion({
    open,
    onClose: onCancel,
    fullscreen,
    offsetDamp: 0.22,
    initialScale: 0.91,
    response: 0.26,
    dampingRatio: 1.0,
    exitDurationMs: 185,
  });

  useEffect(() => {
    if (!open) return;
    setFullscreen(false);
    setNatSize(null);
    setLoadFailed(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestCancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, imageUrl, requestCancel]);

  if (!open) return null;

  const handleImgLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    const nw = img.naturalWidth || 1;
    const nh = img.naturalHeight || 1;
    setNatSize({ w: nw, h: nh });

    if (initialCrop && initialCrop.width > 0 && initialCrop.naturalWidth) {
      setBox({
        x: initialCrop.x / nw,
        y: initialCrop.y / nh,
        size: initialCrop.width / Math.min(nw, nh),
      });
    } else {
      const minSide = Math.min(nw, nh);
      setBox({
        x: (nw - minSide) / 2 / nw,
        y: (nh - minSide) / 2 / nh,
        size: 1,
      });
    }
  };

  const startDrag = (type: 'move' | 'resize', e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const img = imgRef.current;
    if (!img) return;
    const rect = img.getBoundingClientRect();
    dragModeRef.current = {
      type,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...box },
      rectW: rect.width,
      rectH: rect.height,
    };

    const onMove = (ev: MouseEvent) => {
      const d = dragModeRef.current;
      if (!d || !natSize) return;
      const minDim = Math.min(d.rectW, d.rectH);
      const dx = ev.clientX - d.startX;
      const dy = ev.clientY - d.startY;
      if (d.type === 'move') {
        const boxPx = d.orig.size * minDim;
        const maxX = Math.max(0, (d.rectW - boxPx) / d.rectW);
        const maxY = Math.max(0, (d.rectH - boxPx) / d.rectH);
        setBox({
          ...d.orig,
          x: Math.max(0, Math.min(maxX, d.orig.x + dx / d.rectW)),
          y: Math.max(0, Math.min(maxY, d.orig.y + dy / d.rectH)),
        });
      } else {
        const delta = Math.max(dx, dy) / minDim;
        const maxAllowedW = (1 - d.orig.x) * (d.rectW / minDim);
        const maxAllowedH = (1 - d.orig.y) * (d.rectH / minDim);
        const maxSize = Math.min(1, maxAllowedW, maxAllowedH);
        const nextSize = Math.max(0.2, Math.min(maxSize, d.orig.size + delta));
        setBox({ ...d.orig, size: nextSize });
      }
    };

    const onUp = () => {
      dragModeRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleSave = () => {
    if (!natSize) return;
    const minSide = Math.min(natSize.w, natSize.h);
    const cropPx = Math.round(box.size * minSide);
    onSave({
      x: Math.round(box.x * natSize.w),
      y: Math.round(box.y * natSize.h),
      width: cropPx,
      height: cropPx,
      naturalWidth: natSize.w,
      naturalHeight: natSize.h,
    });
  };

  const aspectW = natSize ? Math.min(natSize.w, natSize.h) / natSize.w : 1;
  const aspectH = natSize ? Math.min(natSize.w, natSize.h) / natSize.h : 1;

  return (
    <div
      ref={cropBackdropRef}
      className={`fixed inset-0 z-[10010] flex items-center justify-center bg-[#1c1c20]/50 backdrop-blur-[10px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${cropClosing ? 'pointer-events-none' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestCancel();
      }}
    >
      <div
        ref={cropDialogRef}
        className={`flex flex-col will-change-transform ${
          fullscreen
            ? 'h-screen w-screen'
            : 'w-[110vmin] h-[76vmin] max-w-[94vw] max-h-[88vh] drop-shadow-[0_24px_64px_rgba(0,0,0,0.45)]'
        }`}
      >
        <div
          ref={cropSurfaceRef}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
            fullscreen ? 'rounded-none' : 'rounded-[3vmin]'
          }`}
        >
        <div className="grid grid-cols-[1fr_auto_1fr] items-center bg-[#181a1f] px-5 py-3 border-b border-white/10 shrink-0">
          <div className="flex items-center justify-start">
            <MacTrafficLights
              variant="dark"
              onClose={requestCancel}
              onToggleFullscreen={() => setFullscreen((v) => !v)}
              fullscreen={fullscreen}
            />
          </div>
          <h3 className="text-[13px] font-medium text-white/90">{t.cropImageTitle}</h3>
          <div />
        </div>
        <div className="relative flex flex-1 items-center justify-center bg-black overflow-hidden p-6">
          {loadFailed ? (
            <div className="flex flex-col items-center gap-2 text-center text-white/80">
              <img
                src="./static/svg/wifi-exclamation.svg"
                alt=""
                className="h-10 w-10 opacity-75 brightness-0 invert"
              />
              <p className="text-sm">
                {lang === 'zh-CN'
                  ? '图片加载失败，请检查链接是否有效或允许跨域访问'
                  : 'Failed to load image. Check the URL and try again.'}
              </p>
            </div>
          ) : (
            <div className="relative inline-block max-h-full max-w-full select-none">
              <img
                ref={imgRef}
                src={imageUrl}
                alt=""
                onLoad={handleImgLoad}
                onError={() => setLoadFailed(true)}
                draggable={false}
                className="block max-h-[56vmin] max-w-[96vmin] object-contain"
              />
              {natSize && (
                <div
                  onMouseDown={(e) => startDrag('move', e)}
                  className="absolute border-2 border-[#007aff] shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] cursor-move"
                  style={{
                    left: `${box.x * 100}%`,
                    top: `${box.y * 100}%`,
                    width: `${box.size * aspectW * 100}%`,
                    height: `${box.size * aspectH * 100}%`,
                  }}
                >
                  <div
                    onMouseDown={(e) => startDrag('resize', e)}
                    className="absolute -right-2 -bottom-2 h-4 w-4 rounded-full bg-[#007aff] border-2 border-white cursor-nwse-resize"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div
          className={`flex h-[64px] shrink-0 items-center justify-between border-t px-6 ${
            systemDark
              ? 'border-white/[0.08] bg-[#242428] text-white'
              : 'border-black/[0.07] bg-[#f5f5f7] text-[#1d1d1f]'
          }`}
        >
          <div>
            {isExisting && onRemove && (
              <button
                type="button"
                onClick={onRemove}
                className={`rounded-[9px] px-4 py-1.5 text-[12.5px] font-medium transition active:scale-[0.97] cursor-pointer ${
                  systemDark
                    ? 'bg-[#ff453a]/16 text-[#ff453a] hover:bg-[#ff453a]/25'
                    : 'bg-[#ff3b30]/10 text-[#ff3b30] hover:bg-[#ff3b30]/18'
                }`}
              >
                {t.delete}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={requestCancel}
              className={`rounded-[9px] px-4 py-1.5 text-[12.5px] font-medium transition active:scale-[0.97] cursor-pointer ${
                systemDark
                  ? 'bg-white/[0.1] text-white/85 hover:bg-white/[0.16]'
                  : 'bg-black/[0.06] text-[#1d1d1f] hover:bg-black/[0.1]'
              }`}
            >
              {t.cancel}
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!natSize}
              className={`rounded-[9px] disabled:opacity-50 px-5 py-1.5 text-[12.5px] font-medium text-white transition active:scale-[0.97] cursor-pointer ${
                systemDark ? 'bg-[#0a84ff] hover:bg-[#0071e3]' : 'bg-[#007aff] hover:bg-[#0066d6]'
              }`}
            >
              {t.save}
            </button>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};

interface ImageConfigModalProps {
  open: boolean;
  data: ImageWidgetData | null;
  onUpdate: (patch: Partial<ImageWidgetData>) => void;
  onClose: () => void;
}

export const ImageConfigModal: React.FC<ImageConfigModalProps> = ({
  open,
  data,
  onUpdate,
  onClose,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const systemDark = useSystemDark();
  const loadedImages = useAppStore((s) => s.loadedImages);
  const addLoadedImage = useAppStore((s) => s.addLoadedImage);
  const editLoadedImage = useAppStore((s) => s.editLoadedImage);
  const removeLoadedImage = useAppStore((s) => s.removeLoadedImage);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [urlInput, setUrlInput] = useState('');
  const [pushId, setPushId] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getImageModalRadius,
    enabled: Boolean(open && data) && !fullscreen,
  });
  const [cropState, setCropState] = useState<{
    mode: 'new' | 'edit';
    id?: string;
    url: string;
    cropData?: ImageCropData;
  } | null>(null);

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open: Boolean(open && data),
    onClose,
    fullscreen,
    offsetDamp: 0.24,
    initialScale: 0.91,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 190,
  });

  useEffect(() => {
    if (!open) return;
    registerModal();
    setFullscreen(false);
    setUrlInput('');
    setCropState(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      unregisterModal();
    };
  }, [open, requestClose, registerModal, unregisterModal]);

  if (!open || !data) return null;

  const triggerPush = (id: string) => {
    setPushId(id);
    setTimeout(() => setPushId((cur) => (cur === id ? null : cur)), 300);
  };

  const handleAddUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    setCropState({ mode: 'new', url: trimmed });
  };

  const handleSaveCrop = (cropData: ImageCropData) => {
    if (!cropState) return;
    if (cropState.mode === 'new') {
      const id = uid('cimg');
      const newEntry: LoadedCustomImage = {
        id,
        imageId: cropState.url,
        cropData,
      };
      addLoadedImage(newEntry);
      onUpdate({
        sourceType: 'custom',
        loadedImageId: id,
        imageId: cropState.url,
        cropData,
        change: 'static',
      });
      setUrlInput('');
    } else if (cropState.id) {
      editLoadedImage(cropState.id, { cropData });
      if (data.loadedImageId === cropState.id) {
        onUpdate({ cropData });
      }
    }
    setCropState(null);
  };

  const handleRemoveCustom = () => {
    if (!cropState?.id) return;
    const removingId = cropState.id;
    removeLoadedImage(removingId);
    if (data.sourceType === 'custom' && data.loadedImageId === removingId) {
      onUpdate({
        sourceType: 'preset',
        presetId: '1.svg',
        loadedImageId: undefined,
        imageId: undefined,
        cropData: undefined,
      });
    }
    setCropState(null);
  };

  return (
    <>
      <div
        ref={backdropRef}
        className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c20]/34 backdrop-blur-[10px] ${
          fullscreen ? 'p-0' : 'p-4'
        } ${isClosing ? 'pointer-events-none' : ''}`}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) requestClose();
        }}
      >
        <div
          ref={dialogRef}
          className={`relative flex flex-col will-change-transform ${
            fullscreen
              ? 'h-screen w-screen'
              : 'w-[min(90vmin,94vw)] min-w-[min(640px,94vw)] h-[min(66vmin,86vh)] min-h-[min(460px,86vh)] max-w-[94vw] max-h-[86vh] drop-shadow-[0_24px_56px_rgba(0,0,0,0.34)]'
          }`}
        >
          <div
            ref={surfaceRef}
            data-theme={systemDark ? 'dark' : 'light'}
            style={{ fontFamily: MAC_SYSTEM_FONT }}
            className={`mac-modal-glass flex min-h-0 flex-1 flex-col backdrop-blur-2xl overflow-hidden ${
              systemDark
                ? 'bg-[#1e1e22]/90 text-white/95 ring-1 ring-inset ring-white/[0.12]'
                : 'bg-[#f5f5f7]/92 text-[#1d1d1f] ring-1 ring-inset ring-black/[0.07]'
            } ${fullscreen ? 'rounded-none' : 'rounded-[3vmin]'}`}
          >
          <header
            className={`grid grid-cols-[1fr_auto_1fr] items-center border-b px-5 py-3 shrink-0 ${
              systemDark
                ? 'border-white/[0.08] bg-[#28282c]/78'
                : 'border-black/[0.07] bg-white/75'
            }`}
          >
            <div className="flex items-center justify-start">
              <MacTrafficLights
                variant={systemDark ? 'dark' : 'light'}
                onClose={requestClose}
              />
            </div>
            <h2
              className={`text-[13.5px] font-semibold ${
                systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
              }`}
            >
              {t.imageWidget}
            </h2>
            <div />
          </header>
          <div
            className={`shrink-0 px-6 py-4 space-y-3.5 border-b ${
              systemDark ? 'border-white/[0.08]' : 'border-black/[0.07]'
            }`}
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-[13px] font-medium">
                <img
                  src="./static/svg/clock.svg"
                  alt=""
                  className={`h-4 w-4 opacity-70 ${systemDark ? 'brightness-0 invert' : ''}`}
                />
                <span>{lang === 'zh-CN' ? '更换图片' : 'Change picture'}</span>
              </div>
              <MacSelect<ImageChangeMode>
                value={data.change}
                onChange={(change) =>
                  onUpdate({
                    change,
                    dateUpdated: Date.now(),
                  })
                }
                options={[
                  { value: 'static', label: lang === 'zh-CN' ? '固定不变' : 'Static' },
                  { value: 'newtab', label: lang === 'zh-CN' ? '每次新建标签页' : 'Every new tab' },
                  { value: 'day', label: lang === 'zh-CN' ? '每天更换' : 'Every day' },
                ]}
                ariaLabel={lang === 'zh-CN' ? '更换图片' : 'Change picture'}
                dark={systemDark}
                size="sm"
                variant="bordered"
              />
            </div>

            <form onSubmit={handleAddUrl} className="flex items-center gap-2.5">
              <div className="flex items-center gap-2 text-[13px] font-medium shrink-0">
                <img
                  src="./static/svg/picture.svg"
                  alt=""
                  className={`h-4 w-4 opacity-70 ${systemDark ? 'brightness-0 invert' : ''}`}
                />
                <span>{lang === 'zh-CN' ? '添加图片' : 'Add image'}</span>
              </div>
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder={
                  lang === 'zh-CN'
                    ? '粘贴图片链接 (.png .jpg .gif)'
                    : 'Paste image address (.png .jpg .gif)'
                }
                className={`flex-1 px-3 py-1.5 text-[13px] ${macFieldClass(systemDark)}`}
              />
              <button
                type="submit"
                className={`rounded-[9px] px-4 py-1.5 text-[12.5px] font-medium text-white transition active:scale-[0.97] cursor-pointer shrink-0 ${
                  systemDark ? 'bg-[#0a84ff] hover:bg-[#0071e3]' : 'bg-[#007aff] hover:bg-[#0066d6]'
                }`}
              >
                {lang === 'zh-CN' ? '添加' : 'Add'}
              </button>
            </form>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5">
            <div className="grid grid-cols-4 gap-4">
              {loadedImages.map((img) => {
                const isSelected = data.sourceType === 'custom' && data.loadedImageId === img.id;
                return (
                  <div
                    key={img.id}
                    onClick={() => {
                      triggerPush(img.id);
                      onUpdate({
                        sourceType: 'custom',
                        loadedImageId: img.id,
                        imageId: img.imageId,
                        cropData: img.cropData,
                        change: 'static',
                      });
                    }}
                    className={`group relative aspect-square overflow-hidden rounded-[16px] cursor-pointer transition ${
                      systemDark ? 'bg-white/10' : 'bg-black/10'
                    } ${pushId === img.id ? 'push-animation' : ''} ${
                      isSelected
                        ? systemDark
                          ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#1e1e22]'
                          : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-[#f5f5f7]'
                        : ''
                    }`}
                  >
                    <CroppedImageView src={img.imageId} cropData={img.cropData} lang={lang} />
                    {isSelected && (
                      <span className="absolute left-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#007aff] text-white shadow">
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCropState({
                          mode: 'edit',
                          id: img.id,
                          url: img.imageId,
                          cropData: img.cropData,
                        });
                      }}
                      className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-lg bg-[#007aff] text-white opacity-0 group-hover:opacity-100 transition-opacity duration-200 cursor-pointer"
                      aria-label="Edit image"
                    >
                      <img
                        src="./static/svg/menu-dots.svg"
                        alt=""
                        className="h-3.5 w-3.5 rotate-90 brightness-0 invert"
                      />
                    </button>
                  </div>
                );
              })}

              {IMAGE_WIDGET_PRESETS.map((preset) => {
                const isSelected =
                  data.sourceType === 'preset' && (data.presetId || '1.svg') === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      triggerPush(preset.id);
                      onUpdate({
                        sourceType: 'preset',
                        presetId: preset.id,
                        loadedImageId: undefined,
                        imageId: undefined,
                        cropData: undefined,
                      });
                    }}
                    className={`relative aspect-square overflow-hidden rounded-[16px] cursor-pointer transition ${
                      systemDark ? 'bg-white/10' : 'bg-black/10'
                    } ${pushId === preset.id ? 'push-animation' : ''} ${
                      isSelected
                        ? systemDark
                          ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#1e1e22]'
                          : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-[#f5f5f7]'
                        : ''
                    }`}
                  >
                    <img src={preset.src} alt={preset.name} className="h-full w-full object-cover" />
                    {isSelected && (
                      <span className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#007aff] text-white shadow">
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className={`flex items-center justify-end px-6 py-3 shrink-0 border-t ${
              systemDark
                ? 'border-white/[0.08] bg-[#26262a]/72'
                : 'border-black/[0.07] bg-white/70'
            }`}
          >
            <button
              type="button"
              onClick={requestClose}
              className={`rounded-[8px] px-4 py-1.5 text-[12.5px] font-medium text-white transition active:scale-[0.97] cursor-pointer ${
                systemDark ? 'bg-[#0a84ff] hover:bg-[#0071e3]' : 'bg-[#007aff] hover:bg-[#0066d6]'
              }`}
            >
              {t.done}
            </button>
          </div>
          </div>
        </div>
      </div>

      <ImageEditCropModal
        open={!!cropState}
        imageUrl={cropState?.url || ''}
        initialCrop={cropState?.cropData}
        isExisting={cropState?.mode === 'edit'}
        onCancel={() => setCropState(null)}
        onRemove={handleRemoveCustom}
        onSave={handleSaveCrop}
      />
    </>
  );
};
