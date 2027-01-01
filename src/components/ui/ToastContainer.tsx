import React from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, RotateCcw, X } from 'lucide-react';
import { useToastStore } from '../../store/useToastStore';
import { useAppStore } from '../../store/useAppStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useT } from '../../i18n';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

export const ToastContainer: React.FC = () => {
  const toasts = useToastStore((s) => s.toasts);
  const dismissToast = useToastStore((s) => s.dismissToast);
  const editMode = useAppStore((s) => s.editMode);
  const systemDark = useSystemDark();
  const t = useT();

  if (toasts.length === 0) return null;

  return createPortal(
    <div
      data-toast-container="true"
      aria-live="polite"
      style={{ fontFamily: MAC_SYSTEM_FONT }}
      className={`pointer-events-none fixed left-1/2 z-[12000] flex -translate-x-1/2 flex-col items-center gap-2 transition-[top] duration-200 ${
        editMode ? 'top-[62px]' : 'top-[18px]'
      }`}
    >
      {toasts.map((toast) => {
        const handleUndo = () => {
          const fn = toast.onUndo;
          dismissToast(toast.id);
          fn?.();
        };
        const handleAction = () => {
          const fn = toast.onAction;
          dismissToast(toast.id);
          fn?.();
        };

        return (
          <div
            key={toast.id}
            role="status"
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              backgroundColor: systemDark
                ? 'rgba(32, 32, 38, 0.82)'
                : 'rgba(255, 255, 255, 0.86)',
              backdropFilter: 'blur(26px) saturate(190%)',
              WebkitBackdropFilter: 'blur(26px) saturate(190%)',
              boxShadow: systemDark
                ? '0 14px 32px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.16)'
                : '0 12px 28px rgba(15, 23, 42, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.8)',
            }}
            className={`pointer-events-auto flex max-w-[min(92vw,440px)] items-center gap-2.5 rounded-full border px-3.5 py-2 text-[13px] font-medium transition-all ${
              systemDark
                ? 'border-white/15 text-white/92'
                : 'border-black/[0.08] text-[#1c1c1e]'
            }`}
          >
            {toast.variant === 'success' && (
              <CheckCircle2
                className={`h-4 w-4 shrink-0 ${
                  systemDark ? 'text-[#30d158]' : 'text-[#34c759]'
                }`}
              />
            )}
            {toast.variant === 'error' && (
              <AlertCircle
                className={`h-4 w-4 shrink-0 ${
                  systemDark ? 'text-[#ff453a]' : 'text-[#ff3b30]'
                }`}
              />
            )}
            <span className="truncate">{toast.message}</span>

            {toast.onUndo && (
              <button
                type="button"
                onClick={handleUndo}
                className={`ml-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold transition active:scale-95 cursor-pointer ${
                  systemDark
                    ? 'bg-[#0a84ff] text-white hover:bg-[#409cff]'
                    : 'bg-[#007aff] text-white hover:bg-[#007aff]'
                }`}
              >
                <RotateCcw className="h-3 w-3" />
                <span>{toast.undoLabel || t.undo}</span>
              </button>
            )}

            {toast.onAction && (
              <button
                type="button"
                onClick={handleAction}
                className={`ml-0.5 inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[12px] font-semibold transition active:scale-95 cursor-pointer ${
                  systemDark
                    ? 'bg-[#0a84ff] text-white hover:bg-[#409cff]'
                    : 'bg-[#007aff] text-white hover:bg-[#0a84ff]'
                }`}
              >
                {toast.actionLabel || '查看'}
              </button>
            )}

            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label={t.close}
              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                systemDark
                  ? 'text-white/45 hover:bg-white/12 hover:text-white/85'
                  : 'text-black/40 hover:bg-black/[0.07] hover:text-black/80'
              }`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>,
    document.body
  );
};
