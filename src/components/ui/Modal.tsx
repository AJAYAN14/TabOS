import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { prefersReducedMotion, sampleSpringProgress } from '../../utils/spring';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';

const getModalSquircleRadius = () => getViewportVminPx(3);

interface MacTrafficLightsProps {
  onClose: () => void;
  onMinimize?: () => void;
  onToggleFullscreen?: () => void;
  fullscreen?: boolean;
  variant?: 'light' | 'dark';
  className?: string;
}

export const MacTrafficLights: React.FC<MacTrafficLightsProps> = ({
  onClose,
  onMinimize,
  onToggleFullscreen,
  fullscreen = false,
  variant = 'light',
  className = '',
}) => {
  const t = useT();
  const ringBorder =
    variant === 'dark' ? 'border border-black/30' : 'border border-black/12';

  return (
    <div
      className={`group/traffic inline-flex shrink-0 items-center gap-[8px] select-none ${className}`}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label={t.close}
        title={t.close}
        className={`relative flex h-3 w-3 items-center justify-center rounded-full bg-[#ff5f57] ${ringBorder} shadow-[inset_0_0.5px_0_rgba(255,255,255,0.35)] transition-transform duration-150 active:brightness-90 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff5f57]/50`}
      >
        <svg
          viewBox="0 0 12 12"
          className="h-[8px] w-[8px] opacity-0 transition-opacity duration-150 group-hover/traffic:opacity-100 group-focus-within/traffic:opacity-100"
          aria-hidden="true"
        >
          <path
            d="M3.2 3.2L8.8 8.8M8.8 3.2L3.2 8.8"
            stroke="#4d0000"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </button>

      <button
        type="button"
        onClick={onMinimize ?? onClose}
        aria-label={t.minimize}
        title={t.minimize}
        className={`relative flex h-3 w-3 items-center justify-center rounded-full bg-[#febc2e] ${ringBorder} shadow-[inset_0_0.5px_0_rgba(255,255,255,0.4)] transition-transform duration-150 active:brightness-90 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#febc2e]/50`}
      >
        <svg
          viewBox="0 0 12 12"
          className="h-[8px] w-[8px] opacity-0 transition-opacity duration-150 group-hover/traffic:opacity-100 group-focus-within/traffic:opacity-100"
          aria-hidden="true"
        >
          <path
            d="M2.6 6H9.4"
            stroke="#5c3c00"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </button>

      <button
        type="button"
        onClick={onToggleFullscreen}
        disabled={!onToggleFullscreen}
        aria-label={fullscreen ? t.exitFullscreen : t.enterFullscreen}
        title={fullscreen ? t.exitFullscreen : t.enterFullscreen}
        className={`relative flex h-3 w-3 items-center justify-center rounded-full ${
          onToggleFullscreen
            ? `bg-[#28c840] ${ringBorder} shadow-[inset_0_0.5px_0_rgba(255,255,255,0.35)] active:brightness-90 cursor-pointer`
            : 'bg-slate-300/80 border border-black/10 cursor-default'
        } transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#28c840]/50`}
      >
        {onToggleFullscreen && (
          <svg
            viewBox="0 0 12 12"
            className="h-[8px] w-[8px] opacity-0 transition-opacity duration-150 group-hover/traffic:opacity-100 group-focus-within/traffic:opacity-100"
            aria-hidden="true"
          >
            {fullscreen ? (
              <>
                <path d="M5.4 5.4H2.4L5.4 2.4V5.4Z" fill="#004d00" />
                <path d="M6.6 6.6H9.6L6.6 9.6V6.6Z" fill="#004d00" />
              </>
            ) : (
              <>
                <path d="M2.5 5.6V2.5H5.6L2.5 5.6Z" fill="#004d00" />
                <path d="M9.5 6.4V9.5H6.4L9.5 6.4Z" fill="#004d00" />
              </>
            )}
          </svg>
        )}
      </button>
    </div>
  );
};

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
  bodyClassName?: string;
  hideHeader?: boolean;
  headerCenter?: React.ReactNode;
  headerRight?: React.ReactNode;
  headerClassName?: string;
  allowFullscreen?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  children,
  maxWidthClass = 'max-w-[650px]',
  bodyClassName = 'p-6',
  hideHeader = false,
  headerCenter,
  headerRight,
  headerClassName = 'border-b border-slate-200/70 bg-white',
  allowFullscreen = true,
}) => {
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const [fullscreen, setFullscreen] = useState(false);
  const backdropRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const modalSurfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getModalSquircleRadius,
    enabled: open && !fullscreen,
  });

  useEffect(() => {
    if (!open) return;
    setFullscreen(false);
    registerModal();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      unregisterModal();
    };
  }, [open, onClose, registerModal, unregisterModal]);

  useLayoutEffect(() => {
    if (!open) return;
    const dialogEl = dialogRef.current;
    const backdropEl = backdropRef.current;
    if (!dialogEl || typeof dialogEl.animate !== 'function') return;

    const anims: Animation[] = [];
    if (prefersReducedMotion()) {
      anims.push(
        dialogEl.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 160,
          easing: 'ease-out',
        })
      );
      if (backdropEl && typeof backdropEl.animate === 'function') {
        anims.push(
          backdropEl.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 160,
            easing: 'ease-out',
          })
        );
      }
      return () => {
        anims.forEach((a) => a.cancel());
      };
    }

    const { values, durationMs } = sampleSpringProgress({
      dampingRatio: 1.0,
      response: 0.26,
      maxDurationMs: 420,
    });
    const keyframes: Keyframe[] = values.map((p) => ({
      transform: `translate3d(0, ${(10 * (1 - p)).toFixed(2)}px, 0) scale(${(0.94 + 0.06 * p).toFixed(4)})`,
      opacity: Math.min(1, p * 1.4),
    }));
    keyframes[keyframes.length - 1] = {
      transform: 'translate3d(0, 0, 0) scale(1)',
      opacity: 1,
    };
    anims.push(dialogEl.animate(keyframes, { duration: durationMs, easing: 'linear' }));

    if (backdropEl && typeof backdropEl.animate === 'function') {
      anims.push(
        backdropEl.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: Math.min(220, durationMs),
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        })
      );
    }

    return () => {
      anims.forEach((a) => a.cancel());
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      ref={backdropRef}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#303030]/42 ${
        fullscreen ? 'p-0' : 'p-4'
      }`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`flex flex-col ${
          fullscreen
            ? 'h-screen w-screen max-w-none max-h-none'
            : `w-full ${maxWidthClass} max-h-[90vh] drop-shadow-[0_24px_48px_rgba(0,0,0,0.28)]`
        }`}
      >
        <div
          ref={modalSurfaceRef}
          className={`flex min-h-0 flex-1 flex-col bg-[#f9faff] text-[#363636] overflow-hidden ${
            fullscreen ? 'rounded-none' : 'rounded-[3vmin]'
          }`}
        >
          {!hideHeader && (
            <div
              className={`grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 py-3.5 shrink-0 ${headerClassName}`}
            >
              <div className="flex items-center justify-start">
                <MacTrafficLights
                  onClose={onClose}
                  onMinimize={onClose}
                  onToggleFullscreen={allowFullscreen ? () => setFullscreen((v) => !v) : undefined}
                  fullscreen={fullscreen}
                />
              </div>
              <div className="flex items-center justify-center min-w-0">
                {headerCenter ??
                  (title ? (
                    <h2 className="truncate text-[14px] font-semibold tracking-tight text-[#363636]">
                      {title}
                    </h2>
                  ) : null)}
              </div>
              <div className="flex items-center justify-end">{headerRight}</div>
            </div>
          )}
          <div className={`flex-1 min-h-0 overflow-y-auto ${bodyClassName}`}>{children}</div>
        </div>
      </div>
    </div>
  );
};
