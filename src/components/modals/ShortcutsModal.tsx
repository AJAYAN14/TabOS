import React from 'react';
import { Plus, Trash2, Zap } from 'lucide-react';
import type {
  ShortcutActionItem,
  ShortcutActionType,
  ShortcutsWidgetData,
  WidgetAppearance,
} from '../../types';
import { useT } from '../../i18n';
import { Modal } from '../ui/Modal';
import { MAC_BLUE, MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { createDefaultShortcutItems } from '../widgets/ShortcutsWidget';

interface ShortcutsModalProps {
  open: boolean;
  data: ShortcutsWidgetData | null;
  onUpdate: (patch: Partial<ShortcutsWidgetData>) => void;
  onClose: () => void;
}

const ACTION_COLORS = ['#007aff', '#5856d6', '#34c759', '#ff9500', '#ff3b30', '#af52de'];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  open,
  data,
  onUpdate,
  onClose,
}) => {
  const t = useT();
  if (!open || !data) return null;

  const items = data.items && data.items.length > 0 ? data.items : createDefaultShortcutItems();

  const updateItem = (id: string, patch: Partial<ShortcutActionItem>) => {
    onUpdate({
      items: items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    });
  };

  const handleAdd = () => {
    const next: ShortcutActionItem = {
      id: `sc-${Date.now().toString(36)}`,
      label: t.shortcutsAddGroup,
      color: ACTION_COLORS[items.length % ACTION_COLORS.length],
      actionType: 'open_urls',
      urls: ['https://github.com'],
    };
    onUpdate({ items: [...items, next] });
  };

  const handleRemove = (id: string) => {
    if (items.length <= 1) return;
    onUpdate({ items: items.filter((it) => it.id !== id) });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-[540px]"
      bodyClassName="p-0"
      headerCenter={
        <div className="flex items-center gap-1.5 text-[14px] font-semibold text-[#1d1d1f]">
          <Zap className="h-3.5 w-3.5 text-[#007aff]" />
          <span>{t.shortcutsTitle}</span>
        </div>
      }
    >
      <div
        className="max-h-[70vh] overflow-y-auto bg-[#f5f5f7] p-5 space-y-4 text-[#1d1d1f]"
        style={{ fontFamily: MAC_SYSTEM_FONT }}
      >
        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-black/8 bg-white p-1">
          {(
            [
              { id: 'auto', label: t.widgetAppearanceAuto },
              { id: 'light', label: t.todoAppearanceLight },
              { id: 'dark', label: t.todoAppearanceDark },
            ] as Array<{ id: WidgetAppearance; label: string }>
          ).map((opt) => {
            const active = (data.appearance ?? 'auto') === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdate({ appearance: opt.id })}
                className={`rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                  active ? 'text-white shadow-xs' : 'text-[#555b70] hover:bg-slate-50'
                }`}
                style={active ? { backgroundColor: MAC_BLUE } : undefined}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-black/6 bg-white p-3.5 space-y-2.5 shadow-xs"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={item.label}
                  onChange={(e) => updateItem(item.id, { label: e.target.value })}
                  className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium outline-none focus:border-[#007aff]"
                />
                <select
                  value={item.actionType}
                  onChange={(e) =>
                    updateItem(item.id, { actionType: e.target.value as ShortcutActionType })
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium outline-none focus:border-[#007aff]"
                >
                  <option value="open_urls">{t.shortcutsActionOpenUrls}</option>
                  <option value="toggle_theme">{t.shortcutsActionToggleTheme}</option>
                  <option value="open_settings">{t.shortcutsActionOpenSettings}</option>
                  <option value="start_screensaver">{t.shortcutsActionScreensaver}</option>
                </select>
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemove(item.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-[#ff3b30] cursor-pointer"
                    aria-label={t.delete}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              {item.actionType === 'open_urls' && (
                <textarea
                  rows={2}
                  value={(item.urls || []).join('\n')}
                  onChange={(e) =>
                    updateItem(item.id, {
                      urls: e.target.value
                        .split(/\r?\n/)
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder={t.shortcutsUrlsPlaceholder}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-[#007aff]"
                />
              )}

              <div className="flex items-center gap-2">
                {ACTION_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => updateItem(item.id, { color: c })}
                    style={{ backgroundColor: c }}
                    className={`h-5 w-5 rounded-full cursor-pointer transition ${
                      item.color === c ? 'ring-2 ring-offset-1 ring-[#007aff] scale-110' : ''
                    }`}
                    aria-label={c}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={handleAdd}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#007aff]/40 bg-white py-2.5 text-xs font-semibold text-[#007aff] hover:bg-[#007aff]/5 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t.shortcutsAddGroup}</span>
        </button>
      </div>
    </Modal>
  );
};
