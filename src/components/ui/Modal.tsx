import React, { useEffect } from 'react';
import { useAppStore } from '../../store/useAppStore';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
  bodyClassName?: string;
  hideHeader?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  children,
  maxWidthClass = 'max-w-[650px]',
  bodyClassName = 'p-6',
  hideHeader = false,
}) => {
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  useEffect(() => {
    if (!open) return;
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

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-[#303030]/42 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`animate-fade w-full ${maxWidthClass} rounded-[3vmin] bg-[#f9faff] text-[#363636] shadow-[0_24px_64px_rgba(0,0,0,0.28)] overflow-hidden`}
      >
        {!hideHeader && title && (
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/80 bg-white">
            <h2 className="text-[15px] font-semibold tracking-tight text-[#363636]">
              {title}
            </h2>
          </div>
        )}
        <div className={bodyClassName}>{children}</div>
      </div>
    </div>
  );
};
