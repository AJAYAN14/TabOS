import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Trash2 } from 'lucide-react';
import type { CalendarColorId, CalendarGroup } from '../../../types';
import { CALENDAR_COLORS, resolveCalendarColorHex } from '../../../engine/calendar';
import type { LocaleMessages } from '../../../i18n';
import { MAC_SYSTEM_FONT } from '../../widgets/widgetTheme';
import { GlassSurface } from '../../ui/GlassSurface';

interface CalendarInfoPopoverProps {
  calendar: CalendarGroup | null;
  canDelete: boolean;
  systemDark: boolean;
  t: LocaleMessages;
  onClose: () => void;
  onUpdate: (id: string, patch: Partial<CalendarGroup>) => void;
  onDelete: (id: string) => void;
}

export const CalendarInfoPopover: React.FC<CalendarInfoPopoverProps> = ({
  calendar,
  canDelete,
  systemDark,
  t,
  onClose,
  onUpdate,
  onDelete,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [ignoreAlerts, setIgnoreAlerts] = useState(false);
  const [customHex, setCustomHex] = useState('#007aff');
  const popRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!calendar) return;
    setName(calendar.name);
    setDescription(calendar.description ?? '');
    setIgnoreAlerts(Boolean(calendar.ignoreAlerts));
    setCustomHex(resolveCalendarColorHex(calendar, systemDark));
  }, [calendar, systemDark]);

  useEffect(() => {
    if (!calendar) return;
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
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [calendar, onClose]);

  if (!calendar) return null;

  const commit = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onUpdate(calendar.id, {
      name: trimmed,
      description: description.trim() || undefined,
      ignoreAlerts,
      updatedAt: Date.now(),
    });
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10150] flex items-center justify-center bg-black/25"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={popRef}
        role="dialog"
        aria-label={t.calendarGetInfo}
        onMouseDown={(e) => e.stopPropagation()}
        style={{ width: '320px', fontFamily: MAC_SYSTEM_FONT }}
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
        <div className="mb-3 text-[14px] font-semibold">{t.calendarGetInfo}</div>

        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`flex-1 min-w-0 rounded-[8px] px-2.5 py-1.5 text-[13px] font-medium outline-none ring-1 ${
                systemDark
                  ? 'bg-white/[0.07] text-white ring-white/[0.1] focus:ring-[#0a84ff]'
                  : 'bg-black/[0.04] text-[#1c1c1e] ring-black/[0.08] focus:ring-[#007aff]'
              }`}
            />
            <label
              title={t.calendarCustomColor}
              className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-black/10 overflow-hidden cursor-pointer"
              style={{ backgroundColor: customHex }}
            >
              <input
                type="color"
                value={customHex}
                onChange={(e) => {
                  const hex = e.target.value;
                  setCustomHex(hex);
                  onUpdate(calendar.id, { customColorHex: hex, updatedAt: Date.now() });
                }}
                className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
              />
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            {CALENDAR_COLORS.map((col) => {
              const hex = systemDark ? col.darkHex : col.lightHex;
              const active = !calendar.customColorHex && calendar.color === col.id;
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => {
                    setCustomHex(hex);
                    onUpdate(calendar.id, {
                      color: col.id as CalendarColorId,
                      customColorHex: undefined,
                      updatedAt: Date.now(),
                    });
                  }}
                  style={{ backgroundColor: hex }}
                  className={`flex h-5 w-5 items-center justify-center rounded-full transition-transform cursor-pointer ${
                    active ? 'scale-110 ring-2 ring-offset-1 ring-white/80' : ''
                  }`}
                >
                  {active && <Check className="h-3 w-3 text-white stroke-[3]" />}
                </button>
              );
            })}
          </div>

          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t.calendarDescriptionPlaceholder}
            className={`w-full resize-none rounded-[8px] px-2.5 py-1.5 text-[12px] outline-none ${
              systemDark
                ? 'bg-white/[0.06] text-white placeholder:text-white/35'
                : 'bg-black/[0.04] text-[#1c1c1e] placeholder:text-[#8e8e93]'
            }`}
          />

          {calendar.isSubscription && calendar.subscriptionUrl && (
            <div
              className={`rounded-[8px] px-2.5 py-1.5 text-[11px] break-all ${
                systemDark ? 'bg-white/[0.05] text-white/55' : 'bg-black/[0.035] text-[#6c6c70]'
              }`}
            >
              {calendar.subscriptionUrl}
            </div>
          )}

          <label className="flex items-center justify-between text-[12px] cursor-pointer">
            <span className={systemDark ? 'text-white/75' : 'text-[#3a3a3c]'}>
              {t.calendarIgnoreAlerts}
            </span>
            <input
              type="checkbox"
              checked={ignoreAlerts}
              onChange={(e) => setIgnoreAlerts(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#007aff] cursor-pointer"
            />
          </label>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <button
            type="button"
            disabled={!canDelete}
            onClick={() => {
              onDelete(calendar.id);
              onClose();
            }}
            className={`inline-flex items-center gap-1 rounded-[7px] px-2 py-1 text-[12px] font-medium transition-colors ${
              !canDelete
                ? 'opacity-35 cursor-default'
                : systemDark
                ? 'text-[#ff453a] hover:bg-[#ff453a]/15 cursor-pointer'
                : 'text-[#ff3b30] hover:bg-[#ff3b30]/10 cursor-pointer'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>
              {calendar.isSubscription
                ? t.calendarSubscriptionUnsubscribe
                : t.calendarDeleteCalendar}
            </span>
          </button>

          <div className="flex items-center gap-2">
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
              type="button"
              onClick={commit}
              className={`rounded-full px-3.5 py-1 text-[12px] font-medium text-white cursor-pointer ${
                systemDark
                  ? 'bg-[#0a84ff] hover:bg-[#409cff]'
                  : 'bg-[#007aff] hover:bg-[#007aff]'
              }`}
            >
              {t.done}
            </button>
          </div>
        </div>
        </GlassSurface>
      </div>
    </div>,
    document.body
  );
};
