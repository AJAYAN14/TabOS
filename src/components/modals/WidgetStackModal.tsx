import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, Layers, Plus, Trash2 } from 'lucide-react';
import type { StackChildWidgetData, WidgetStackData, WidgetType } from '../../types';
import { useT } from '../../i18n';
import { Modal } from '../ui/Modal';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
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
  if (!open || !data) return null;

  const items = data.items || [];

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
      maxWidthClass="max-w-[500px]"
      bodyClassName="p-0"
      headerCenter={
        <div className="flex items-center gap-1.5 text-[14px] font-semibold text-[#1d1d1f]">
          <Layers className="h-3.5 w-3.5 text-[#007aff]" />
          <span>{t.stackEditTitle}</span>
        </div>
      }
    >
      <div
        className="max-h-[72vh] overflow-y-auto space-y-4 bg-[#f5f5f7] p-5 text-[#1d1d1f]"
        style={{ fontFamily: MAC_SYSTEM_FONT }}
      >
        <div className="space-y-2">
          {items.map((child, idx) => (
            <div
              key={`${child.type}-${idx}`}
              onClick={() => onUpdate({ activeIndex: idx })}
              className={`flex items-center justify-between rounded-xl border bg-white px-3.5 py-2.5 cursor-pointer transition ${
                (data.activeIndex ?? 0) === idx ? 'border-[#007aff]' : 'border-black/8'
              }`}
            >
              <span className="text-sm font-medium">
                {idx + 1}. {getWidgetLabel(child.type)}
              </span>

              <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveItem(idx, -1)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === items.length - 1}
                  onClick={() => moveItem(idx, 1)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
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
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-blue-50 hover:text-[#007aff] cursor-pointer"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                )}
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeItem(idx)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-[#ff3b30] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {items.length < 8 && screenCandidates.length > 0 && onMergeFromScreen && (
          <div>
            <div className="mb-2 text-xs font-medium text-[#6e6e73]">
              {t.stackMergeFromScreen}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {screenCandidates.map((cand) => (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => onMergeFromScreen(cand.id)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#007aff]/30 bg-[#007aff]/6 px-3 py-1.5 text-xs font-medium text-[#007aff] hover:bg-[#007aff]/14 cursor-pointer transition"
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
            <div className="mb-2 text-xs font-medium text-[#6e6e73]">{t.stackAddCard}</div>
            <div className="flex flex-wrap gap-1.5">
              {compatibleTemplates.map(({ key, variant }) => {
                if (variant.data.type === 'bookmark' || variant.data.type === 'folder' || variant.data.type === 'stack') {
                  return null;
                }
                const childData = variant.data as StackChildWidgetData;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => addTemplate(childData)}
                    className="inline-flex items-center gap-1 rounded-full border border-black/8 bg-white px-3 py-1.5 text-xs font-medium hover:border-[#007aff] hover:text-[#007aff] cursor-pointer transition"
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
          className="w-full rounded-xl bg-white border border-black/8 py-2.5 text-xs font-semibold text-[#ff3b30] hover:bg-red-50 cursor-pointer transition"
        >
          {t.stackUnstack}
        </button>
      </div>
    </Modal>
  );
};
