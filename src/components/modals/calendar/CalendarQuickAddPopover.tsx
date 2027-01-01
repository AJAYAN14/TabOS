import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarPlus, ListPlus, Sparkles } from 'lucide-react';
import type { LocaleMessages } from '../../../i18n';
import { MAC_SYSTEM_FONT } from '../../widgets/widgetTheme';
import { GlassSurface } from '../../ui/GlassSurface';

interface CalendarQuickAddPopoverProps {
  open: boolean;
  anchorRect: { left: number; top: number; right: number; bottom: number } | null;
  systemDark: boolean;
  t: LocaleMessages;
  onClose: () => void;
  onPickNewEvent: () => void;
  onPickNewReminder: () => void;
  onSubmitQuickEvent: (rawText: string) => void;
  onAskAiParse?: (rawText: string) => void;
}

export const CalendarQuickAddPopover: React.FC<CalendarQuickAddPopoverProps> = ({
  open,
  anchorRect,
  systemDark,
  t,
  onClose,
  onPickNewEvent,
  onPickNewReminder,
  onSubmitQuickEvent,
  onAskAiParse,
}) => {
  const [quickText, setQuickText] = useState('');
  const popRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuickText('');
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onPointerDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, onClose]);

  if (!open || !anchorRect) return null;

  const panelW = 248;
  const left = Math.max(12, Math.min(anchorRect.left - 84, window.innerWidth - panelW - 12));
  const top = Math.max(12, Math.min(anchorRect.bottom + 8, window.innerHeight - 196));

  return createPortal(
    <div
      ref={popRef}
      role="dialog"
      aria-label={t.calendarQuickAddTitle}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        left: `${Math.round(left)}px`,
        top: `${Math.round(top)}px`,
        width: `${panelW}px`,
        fontFamily: MAC_SYSTEM_FONT,
      }}
      className="fixed z-[10130] select-none"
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
            ? '0 20px 48px rgba(0, 0, 0, 0.58)'
            : '0 18px 44px rgba(15, 23, 42, 0.20)'
        }
        contentClassName={`p-3 ${systemDark ? 'text-white' : 'text-[#1c1c1e]'}`}
      >
      <div className="grid grid-cols-2 gap-2 pb-3">
        <button
          type="button"
          onClick={() => {
            onClose();
            onPickNewEvent();
          }}
          className={`flex flex-col items-center justify-center gap-1.5 rounded-[12px] py-2.5 transition-colors cursor-pointer ${
            systemDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.05]'
          }`}
        >
          <span
            className={`flex h-9 w-9 items-center justify-center rounded-full ${
              systemDark ? 'bg-white/[0.1]' : 'bg-black/[0.055]'
            }`}
          >
            <CalendarPlus className="h-[18px] w-[18px] opacity-85" />
          </span>
          <span className="text-[11.5px] font-medium">{t.calendarNewEvent}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onPickNewReminder();
          }}
          className={`flex flex-col items-center justify-center gap-1.5 rounded-[12px] py-2.5 transition-colors cursor-pointer ${
            systemDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.05]'
          }`}
        >
          <span
            className={`flex h-9 w-9 items-center justify-center rounded-full ${
              systemDark ? 'bg-white/[0.1]' : 'bg-black/[0.055]'
            }`}
          >
            <ListPlus className="h-[18px] w-[18px] opacity-85" />
          </span>
          <span className="text-[11.5px] font-medium">{t.calendarNewReminder}</span>
        </button>
      </div>

      <div
        className={`border-t pt-2.5 ${
          systemDark ? 'border-white/[0.09]' : 'border-black/[0.07]'
        }`}
      >
        <div
          className={`mb-1.5 text-[11px] font-semibold ${
            systemDark ? 'text-white/55' : 'text-[#6c6c70]'
          }`}
        >
          {t.calendarQuickAddTitle}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = quickText.trim();
            if (!trimmed) return;
            onSubmitQuickEvent(trimmed);
            setQuickText('');
            onClose();
          }}
          className="flex items-center gap-1.5"
        >
          <input
            ref={inputRef}
            type="text"
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter' && e.shiftKey && onAskAiParse) {
                e.preventDefault();
                const trimmed = quickText.trim();
                if (!trimmed) return;
                onAskAiParse(trimmed);
                setQuickText('');
                onClose();
              }
            }}
            placeholder={t.calendarQuickAddPlaceholder}
            className={`min-w-0 flex-1 rounded-[9px] px-2.5 py-1.5 text-[12.5px] outline-none ring-1 transition ${
              systemDark
                ? 'bg-white/[0.07] text-white ring-white/[0.08] placeholder:text-white/35 focus:ring-[#0a84ff]'
                : 'bg-black/[0.045] text-[#1c1c1e] ring-black/[0.05] placeholder:text-[#8e8e93] focus:ring-[#007aff]'
            }`}
          />
          {onAskAiParse && (
            <button
              type="button"
              disabled={!quickText.trim()}
              onClick={() => {
                const trimmed = quickText.trim();
                if (!trimmed) return;
                onAskAiParse(trimmed);
                setQuickText('');
                onClose();
              }}
              title={t.calendarAiQuickParse}
              aria-label={t.calendarAiQuickParse}
              className={`flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                systemDark
                  ? 'bg-[#0a84ff]/20 text-[#1ea5fc] hover:bg-[#0a84ff]/30'
                  : 'bg-[#007aff]/12 text-[#007aff] hover:bg-[#007aff]/20'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
            </button>
          )}
        </form>
      </div>
      </GlassSurface>
    </div>,
    document.body
  );
};
