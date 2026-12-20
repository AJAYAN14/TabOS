import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, Layers, Plus, Trash2 } from 'lucide-react';
import type { StackChildWidgetData, WidgetStackData, WidgetType } from '../../types';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { Modal } from '../ui/Modal';
import { WIDGET_VARIANTS, type WidgetKey } from './add-widget/constants';

interface WidgetStackModalProps {
  open: boolean;
  data: WidgetStackData | null;
  widthCells: number;
  heightCells: number;
  screenCandidates?: Array<{ id: string; label: string }>;
  onUpdate: (patch: Partial<WidgetStackData>) => void;
  onMergeFromScreen?: (sourceId: string) => void;
  onReleaseChild?: (childIndex: number) => void;
  onUnstack: () => void;
  onClose: () => void;
}

export const WidgetStackModal: React.FC<WidgetStackModalProps> = ({
  open,
  data,
  widthCells,
  heightCells,
  screenCandidates = [],
  onUpdate,
  onMergeFromScreen,
  onReleaseChild,
  onUnstack,
  onClose,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  if (!open || !data) return null;

  const items = data.items || [];
  const labelClass = systemDark ? 'text-white/58' : 'text-[#6e6e73]';

  const getWidgetLabel = (type: WidgetType): string => {
    const map: Partial<Record<WidgetType, string>> = {
      calendar: t.calendarWidget,
      clock: t.clockWidget,
      search: t.searchWidget,
      notepad: t.notepadWidget,
      image: t.imageWidget,
      todo: t.todoWidget,
      habits: t.habitsWidget,
      countdown: t.countdownWidget,
      weather: t.weatherWidget,
      shortcuts: t.shortcutsWidget,
      audio: t.audioWidget,
      calculator: t.calculatorWidget,
      rss: t.rssWidget,
      tabs: t.tabsWidget,
      history: t.historyWidget,
      'bookmarks-folder': t.bookmarksFolderWidget,
      'screen-time': t.screenTimeWidget,
      downloads: t.downloadsWidget,
    };
    return map[type] ?? type;
  };

  const compatibleTemplates = (Object.keys(WIDGET_VARIANTS) as WidgetKey[])
    .filter((k) => k !== 'stack')
    .map((key) => {
      const match = WIDGET_VARIANTS[key].find((v) => v.w === widthCells && v.h === heightCells);
      return match ? { key, variant: match } : null;
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  const moveItem = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onUpdate({ items: next, activeIndex: target });
  };

  const removeItem = (idx: number) => {
    if (items.length <= 1) return;
    const next = items.filter((_, i) => i !== idx);
    const nextActive = Math.min(data.activeIndex ?? 0, next.length - 1);
    onUpdate({ items: next, activeIndex: nextActive });
  };

  const addTemplate = (child: StackChildWidgetData) => {
    if (items.length >= 8) return;
    const next = [...items, child];
    onUpdate({ items: next, activeIndex: next.length - 1 });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      allowFullscreen={false}
      showDoneFooter
      maxWidthClass="max-w-[480px]"
      bodyClassName="p-5"
      headerCenter={
        <div
          className={`flex items-center gap-1.5 text-[13.5px] font-semibold ${
            systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
          }`}
        >
          <Layers className="h-3.5 w-3.5 text-[#007aff]" />
          <span>{t.stackEditTitle}</span>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="space-y-2">
          {items.map((child, idx) => {
            const active = (data.activeIndex ?? 0) === idx;
            return (
              <div
                key={`${child.type}-${idx}`}
                onClick={() => onUpdate({ activeIndex: idx })}
                className={`flex items-center justify-between rounded-[12px] border px-3.5 py-2.5 cursor-pointer transition ${
                  active
                    ? systemDark
                      ? 'border-[#0a84ff] bg-[#0a84ff]/14'
                      : 'border-[#007aff] bg-[#007aff]/6'
                    : systemDark
                    ? 'border-white/[0.08] bg-white/[0.05] hover:bg-white/[0.08]'
                    : 'border-black/[0.07] bg-white hover:bg-black/[0.02]'
                }`}
              >
                <span className="text-[13px] font-medium">
                  {idx + 1}. {getWidgetLabel(child.type)}
                </span>

                <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, -1)}
                    className={`rounded-lg p-1.5 disabled:opacity-30 transition active:scale-95 cursor-pointer ${
                      systemDark
                        ? 'text-white/65 hover:bg-white/10'
                        : 'text-[#6e6e73] hover:bg-black/[0.06]'
                    }`}
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === items.length - 1}
                    onClick={() => moveItem(idx, 1)}
                    className={`rounded-lg p-1.5 disabled:opacity-30 transition active:scale-95 cursor-pointer ${
                      systemDark
                        ? 'text-white/65 hover:bg-white/10'
                        : 'text-[#6e6e73] hover:bg-black/[0.06]'
                    }`}
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  {items.length > 1 && onReleaseChild && (
                    <button
                      type="button"
                      title={t.stackReleaseCard}
                      aria-label={t.stackReleaseCard}
                      onClick={() => {
                        onReleaseChild(idx);
                        if (items.length <= 2) {
                          onClose();
                        }
                      }}
                      className={`rounded-lg p-1.5 transition active:scale-95 cursor-pointer ${
                        systemDark
                          ? 'text-white/65 hover:bg-[#0a84ff]/18 hover:text-[#64b5ff]'
                          : 'text-[#6e6e73] hover:bg-[#007aff]/10 hover:text-[#007aff]'
                      }`}
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      className={`rounded-lg p-1.5 transition active:scale-95 cursor-pointer ${
                        systemDark
                          ? 'text-white/45 hover:bg-[#ff453a]/16 hover:text-[#ff453a]'
                          : 'text-[#8e8e93] hover:bg-[#ff3b30]/10 hover:text-[#ff3b30]'
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {items.length < 8 && screenCandidates.length > 0 && onMergeFromScreen && (
          <div>
            <div className={`mb-2 text-[11.5px] font-medium ${labelClass}`}>
              {t.stackMergeFromScreen}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {screenCandidates.map((cand) => (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => onMergeFromScreen(cand.id)}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[12px] font-medium active:scale-[0.97] cursor-pointer transition ${
                    systemDark
                      ? 'border-[#0a84ff]/40 bg-[#0a84ff]/14 text-[#64b5ff] hover:bg-[#0a84ff]/24'
                      : 'border-[#007aff]/30 bg-[#007aff]/8 text-[#007aff] hover:bg-[#007aff]/14'
                  }`}
                >
                  <Plus className="h-3 w-3" />
                  <span>{cand.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {items.length < 8 && compatibleTemplates.length > 0 && (
          <div>
            <div className={`mb-2 text-[11.5px] font-medium ${labelClass}`}>{t.stackAddCard}</div>
            <div className="flex flex-wrap gap-1.5">
              {compatibleTemplates.map(({ key, variant }) => {
                if (
                  variant.data.type === 'bookmark' ||
                  variant.data.type === 'folder' ||
                  variant.data.type === 'stack'
                ) {
                  return null;
                }
                const childData = variant.data as StackChildWidgetData;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => addTemplate(childData)}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[12px] font-medium active:scale-[0.97] cursor-pointer transition ${
                      systemDark
                        ? 'border-white/[0.1] bg-white/[0.06] text-white/85 hover:border-[#0a84ff] hover:text-[#64b5ff]'
                        : 'border-black/[0.08] bg-white text-[#1d1d1f] hover:border-[#007aff] hover:text-[#007aff]'
                    }`}
                  >
                    <Plus className="h-3 w-3" />
                    <span>{getWidgetLabel(childData.type)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            onUnstack();
            onClose();
          }}
          className={`w-full rounded-[11px] border py-2.5 text-[12.5px] font-semibold active:scale-[0.98] cursor-pointer transition ${
            systemDark
              ? 'border-[#ff453a]/25 bg-[#ff453a]/10 text-[#ff453a] hover:bg-[#ff453a]/18'
              : 'border-black/[0.07] bg-white text-[#ff3b30] hover:bg-[#ff3b30]/8'
          }`}
        >
          {t.stackUnstack}
        </button>
      </div>
    </Modal>
  );
};
