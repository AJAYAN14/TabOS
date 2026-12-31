import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LocaleMessages } from '../../../i18n';
import { MAC_SYSTEM_FONT } from '../../widgets/widgetTheme';
import { GlassSurface } from '../../ui/GlassSurface';

interface CalendarSubscribePopoverProps {
  open: boolean;
  systemDark: boolean;
  t: LocaleMessages;
  onClose: () => void;
  onSubscribe: (rawUrl: string, customName: string) => Promise<string | null>;
}

export const CalendarSubscribePopover: React.FC<CalendarSubscribePopoverProps> = ({
  open,
  systemDark,
  t,
  onClose,
  onSubscribe,
}) => {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setUrl('');
      setName('');
      setLoading(false);
      setErrorMsg('');
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setErrorMsg('');
    const err = await onSubscribe(url, name);
    setLoading(false);
    if (err) {
      setErrorMsg(err);
    } else {
      onClose();
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10150] flex items-center justify-center bg-black/25"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label={t.calendarNewSubscription}
        onMouseDown={(e) => e.stopPropagation()}
        style={{ width: '360px', fontFamily: MAC_SYSTEM_FONT }}
        className="select-none"
      >
        <GlassSurface
          theme={systemDark ? 'dark' : 'light'}
          radius={16}
          squircle
          blurPx={24}
          saturate={185}
          surfaceBackground={
            systemDark ? 'rgba(44, 44, 46, 0.94)' : 'rgba(255, 255, 255, 0.96)'
          }
          borderColor={
            systemDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.10)'
          }
          shadow={
            systemDark
              ? '0 24px 60px rgba(0, 0, 0, 0.62)'
              : '0 20px 48px rgba(15, 23, 42, 0.22)'
          }
          contentClassName={`p-4 ${systemDark ? 'text-white' : 'text-[#1c1c1e]'}`}
        >
        <div className="mb-3 text-[14px] font-semibold">{t.calendarNewSubscription}</div>
        <form onSubmit={handleSubmit} className="space-y-2.5">
          <input
            ref={inputRef}
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={t.calendarSubscriptionUrlPlaceholder}
            className={`w-full rounded-[9px] px-2.5 py-1.5 text-[12.5px] outline-none ring-1 ${
              systemDark
                ? 'bg-white/[0.07] text-white ring-white/[0.1] placeholder:text-white/35 focus:ring-[#0a84ff]'
                : 'bg-black/[0.04] text-[#1c1c1e] ring-black/[0.08] placeholder:text-[#8e8e93] focus:ring-[#007aff]'
            }`}
          />
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.calendarSubscriptionNamePlaceholder}
            className={`w-full rounded-[9px] px-2.5 py-1.5 text-[12.5px] outline-none ring-1 ${
              systemDark
                ? 'bg-white/[0.07] text-white ring-white/[0.1] placeholder:text-white/35 focus:ring-[#0a84ff]'
                : 'bg-black/[0.04] text-[#1c1c1e] ring-black/[0.08] placeholder:text-[#8e8e93] focus:ring-[#007aff]'
            }`}
          />
          {errorMsg && (
            <div className="rounded-[8px] bg-[#ff3b30]/12 px-2.5 py-1.5 text-[11.5px] text-[#ff3b30]">
              {errorMsg}
            </div>
          )}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className={`rounded-full px-3 py-1 text-[12px] font-medium cursor-pointer ${
                systemDark
                  ? 'text-white/65 hover:bg-white/[0.08]'
                  : 'text-[#6c6c70] hover:bg-black/[0.05]'
              }`}
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={!url.trim() || loading}
              className={`rounded-full px-3.5 py-1 text-[12px] font-medium text-white cursor-pointer disabled:opacity-40 disabled:cursor-default ${
                systemDark
                  ? 'bg-[#0a84ff] hover:bg-[#409cff]'
                  : 'bg-[#007aff] hover:bg-[#007aff]'
              }`}
            >
              {loading ? '...' : t.calendarSubscriptionAdd}
            </button>
          </div>
        </form>
        </GlassSurface>
      </div>
    </div>,
    document.body
  );
};
