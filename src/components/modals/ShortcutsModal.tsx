import React from 'react';
import { Plus, Trash2, Zap } from 'lucide-react';
import type {
  ShortcutActionItem,
  ShortcutActionType,
  ShortcutsWidgetData,
  WidgetAppearance,
} from '../../types';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { MacSegmentedControl, Modal, macFieldClass } from '../ui/Modal';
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
  const systemDark = useSystemDark();
  if (!open || !data) return null;

  const items = data.items && data.items.length > 0 ? data.items : createDefaultShortcutItems();
  const labelClass = systemDark ? 'text-white/58' : 'text-[#6e6e73]';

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
      allowFullscreen={false}
      showDoneFooter
      maxWidthClass="max-w-[520px]"
      bodyClassName="p-5"
      headerCenter={
        <div
          className={`flex items-center gap-1.5 text-[13.5px] font-semibold ${
            systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
          }`}
        >
          <Zap className="h-3.5 w-3.5 text-[#007aff]" />
          <span>{t.shortcutsTitle}</span>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <label className={`mb-1.5 block text-[11.5px] font-medium ${labelClass}`}>
            {t.calendarAppearance}
          </label>
          <MacSegmentedControl<WidgetAppearance>
            dark={systemDark}
            value={data.appearance ?? 'auto'}
            onChange={(appearance) => onUpdate({ appearance })}
            options={[
              { id: 'auto', label: t.widgetAppearanceAuto },
              { id: 'light', label: t.todoAppearanceLight },
              { id: 'dark', label: t.todoAppearanceDark },
              { id: 'glass', label: t.todoAppearanceGlass },
            ]}
          />
        </div>

        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className={`rounded-[14px] border p-3.5 space-y-2.5 ${
                systemDark
                  ? 'border-white/[0.08] bg-white/[0.05]'
                  : 'border-black/[0.07] bg-white shadow-2xs'
              }`}
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={item.label}
                  onChange={(e) => updateItem(item.id, { label: e.target.value })}
                  className={`flex-1 px-2.5 py-1.5 text-[13px] font-medium ${macFieldClass(systemDark)}`}
                />
                <select
                  value={item.actionType}
                  onChange={(e) =>
                    updateItem(item.id, { actionType: e.target.value as ShortcutActionType })
                  }
                  className={`px-2.5 py-1.5 text-[12px] font-medium cursor-pointer ${macFieldClass(systemDark)}`}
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
                    className={`rounded-lg p-1.5 transition active:scale-95 cursor-pointer ${
                      systemDark
                        ? 'text-white/45 hover:bg-[#ff453a]/15 hover:text-[#ff453a]'
                        : 'text-[#8e8e93] hover:bg-[#ff3b30]/10 hover:text-[#ff3b30]'
                    }`}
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
                  className={`w-full px-2.5 py-1.5 text-[12px] ${macFieldClass(systemDark)}`}
                />
              )}

              <div className="flex items-center gap-2 pt-0.5">
                {ACTION_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => updateItem(item.id, { color: c })}
                    style={{ backgroundColor: c }}
                    className={`h-5 w-5 rounded-full cursor-pointer transition active:scale-95 ${
                      item.color === c
                        ? systemDark
                          ? 'ring-2 ring-offset-2 ring-offset-[#26262a] ring-[#0a84ff] scale-110'
                          : 'ring-2 ring-offset-2 ring-offset-white ring-[#007aff] scale-110'
                        : 'hover:scale-105'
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
          className={`flex w-full items-center justify-center gap-1.5 rounded-[11px] border border-dashed py-2.5 text-[12.5px] font-medium transition active:scale-[0.98] cursor-pointer ${
            systemDark
              ? 'border-[#0a84ff]/45 bg-[#0a84ff]/8 text-[#64b5ff] hover:bg-[#0a84ff]/15'
              : 'border-[#007aff]/40 bg-white text-[#007aff] hover:bg-[#007aff]/6'
          }`}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t.shortcutsAddGroup}</span>
        </button>
      </div>
    </Modal>
  );
};
