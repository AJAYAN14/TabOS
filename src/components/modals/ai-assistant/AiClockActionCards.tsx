import React from 'react';
import { ArrowRight, Check, Clock, Globe, Trash2 } from 'lucide-react';
import type { AiProposedAction } from '../../../engine/aiTools';
import type { ClockViewType } from '../../../types';
import type { LocaleMessages } from '../../../i18n';

interface AiClockActionCardsProps {
  action: AiProposedAction;
  isDark: boolean;
  isPending: boolean;
  mutedText: string;
  t: LocaleMessages;
  onUpdate: (next: AiProposedAction) => void;
}

export function isClockProposedActionKind(kind: AiProposedAction['kind']): boolean {
  switch (kind) {
    case 'add_world_clock_city':
    case 'remove_world_clock_city':
    case 'batch_remove_world_clock_cities':
    case 'reorder_world_clock_cities':
    case 'update_clock_widget':
    case 'focus_world_clock':
      return true;
    default:
      return false;
  }
}

function getClockViewLabel(viewType: ClockViewType, t: LocaleMessages): string {
  switch (viewType) {
    case 'digital':
    case 'digital-1':
    case 'digital-ticks':
    case 'flip':
      return t.clockStyleDigital;
    case 'clock-1':
    case 'analog':
      return t.clockStyleClock1;
    case 'clock-2':
    case 'analog-1':
      return t.clockStyleClock2;
    case 'clock-3':
    case 'analog-2':
      return t.clockStyleClock3;
    case 'city-digital':
      return t.clockStyleCityDigital;
    case 'city-1':
      return t.clockStyleCity1;
    case 'city-2':
      return t.clockStyleCity2;
    case 'city-3':
      return t.clockStyleCity3;
    case 'world-clock':
      return t.clockStyleWorld;
  }
}

export const AiClockActionCards: React.FC<AiClockActionCardsProps> = ({
  action,
  isDark,
  isPending,
  mutedText,
  t,
  onUpdate,
}) => {
  if (action.kind === 'add_world_clock_city') {
    const p = action.payload;
    const subParts = [p.region, p.timeZone].filter(Boolean).join(' · ');
    return (
      <div className="space-y-1.5 text-[12px]">
        <div
          className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 ${
            isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#007aff]/[0.06] text-[#1c1c1e]'
          }`}
        >
          <Globe className="h-4 w-4 shrink-0 text-[#ff9f0a]" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13px] font-medium">{p.cityLabel}</span>
              {p.isCustom && (
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                    isDark ? 'bg-white/[0.1] text-white/70' : 'bg-black/[0.06] text-[#6c6c70]'
                  }`}
                >
                  {t.aiAssistantWorldClockCustomZoneTag}
                </span>
              )}
            </div>
            {subParts && (
              <div className={`mt-0.5 truncate text-[11px] ${mutedText}`}>{subParts}</div>
            )}
          </div>
          {p.alreadySaved ? (
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                isDark ? 'bg-[#ffd60a]/16 text-[#ffd60a]' : 'bg-[#ffcc00]/20 text-[#9a6b00]'
              }`}
            >
              {t.aiAssistantWorldClockAlreadySaved}
            </span>
          ) : (
            p.currentTimeText && (
              <div className="shrink-0 text-right tabular-nums">
                <div className="text-[13px] font-semibold">{p.currentTimeText}</div>
                {p.offsetLabel && (
                  <div className={`text-[10.5px] ${mutedText}`}>{p.offsetLabel}</div>
                )}
              </div>
            )
          )}
        </div>
      </div>
    );
  }

  if (action.kind === 'remove_world_clock_city') {
    const p = action.payload;
    const subParts = [p.region, p.timeZone].filter(Boolean).join(' · ');
    return (
      <div className="space-y-1.5 text-[12px]">
        <div
          className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 ${
            isDark ? 'bg-[#ff453a]/10 text-white/92' : 'bg-[#ff3b30]/[0.06] text-[#1c1c1e]'
          }`}
        >
          <Trash2 className="h-4 w-4 shrink-0 text-[#ff3b30]" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium">{p.cityLabel}</div>
            {subParts && (
              <div className={`mt-0.5 truncate text-[11px] ${mutedText}`}>{subParts}</div>
            )}
          </div>
        </div>
        <p className={`text-[11px] ${mutedText}`}>{t.aiAssistantDeleteHint}</p>
      </div>
    );
  }

  if (action.kind === 'batch_remove_world_clock_cities') {
    const p = action.payload;
    const selectedCount = p.items.filter((it) => it.selected).length;
    return (
      <div className="space-y-1.5 text-[12px]">
        {p.reason && <div className={`text-[11.5px] ${mutedText}`}>{p.reason}</div>}
        <div className="flex items-center justify-between text-[11px]">
          <span className={mutedText}>
            {t.aiAssistantBookmarkFolderSelectedCount
              .replace('{selected}', String(selectedCount))
              .replace('{total}', String(p.items.length))}
          </span>
          {isPending && (
            <button
              type="button"
              onClick={() => {
                const allSelected = selectedCount === p.items.length;
                onUpdate({
                  ...action,
                  payload: {
                    ...p,
                    items: p.items.map((it) => ({ ...it, selected: !allSelected })),
                  },
                });
              }}
              className={`font-medium cursor-pointer ${
                isDark ? 'text-[#409cff] hover:text-[#1ea5fc]' : 'text-[#007aff] hover:text-[#005ec4]'
              }`}
            >
              {selectedCount === p.items.length
                ? t.aiAssistantBookmarkFolderClearSelection
                : t.aiAssistantBookmarkFolderSelectAll}
            </button>
          )}
        </div>
        <div className="max-h-[168px] space-y-1 overflow-y-auto pr-0.5">
          {p.items.map((item) => (
            <label
              key={item.cityId}
              className={`flex items-center gap-2 rounded-[8px] px-2.5 py-1.5 ${
                isPending ? 'cursor-pointer' : 'cursor-default'
              } ${
                isDark
                  ? item.selected
                    ? 'bg-[#ff453a]/12 text-white/92'
                    : 'bg-white/[0.04] text-white/55'
                  : item.selected
                  ? 'bg-[#ff3b30]/[0.07] text-[#1c1c1e]'
                  : 'bg-black/[0.03] text-[#8e8e93]'
              }`}
            >
              <input
                type="checkbox"
                disabled={!isPending}
                checked={item.selected}
                onChange={() =>
                  onUpdate({
                    ...action,
                    payload: {
                      ...p,
                      items: p.items.map((it) =>
                        it.cityId === item.cityId ? { ...it, selected: !it.selected } : it
                      ),
                    },
                  })
                }
                className="sr-only"
              />
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition ${
                  item.selected
                    ? 'border-[#ff3b30] bg-[#ff3b30] text-white'
                    : isDark
                    ? 'border-white/25 bg-transparent'
                    : 'border-black/20 bg-white'
                }`}
              >
                {item.selected && <Check className="h-3 w-3" strokeWidth={2.8} />}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{item.cityLabel}</span>
              <span className={`shrink-0 text-[10.5px] ${mutedText}`}>{item.timeZone}</span>
            </label>
          ))}
        </div>
        {isPending && (
          <p className={`text-[11px] ${mutedText}`}>{t.aiAssistantWorldClockClearAllHint}</p>
        )}
      </div>
    );
  }

  if (action.kind === 'reorder_world_clock_cities') {
    const p = action.payload;
    return (
      <div className="space-y-1.5 text-[12px]">
        {(p.reason || p.resetDefault) && (
          <div className={`text-[11.5px] ${mutedText}`}>
            {p.resetDefault ? t.aiAssistantWorldClockResetDefault : p.reason}
          </div>
        )}
        <div
          className={`rounded-[10px] px-3 py-2 space-y-1 ${
            isDark ? 'bg-white/[0.05] text-white/90' : 'bg-black/[0.04] text-[#1c1c1e]'
          }`}
        >
          <div className={`text-[10.5px] font-medium ${mutedText}`}>
            {t.aiAssistantWorldClockOrderPreview}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {p.nextCities.map((city, idx) => (
              <span
                key={city.cityId}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  isDark ? 'bg-white/[0.08] text-white/92' : 'bg-white text-[#1c1c1e] shadow-2xs'
                }`}
              >
                <span className="text-[#ff9f0a] tabular-nums">{idx + 1}.</span>
                <span>{city.cityLabel}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (action.kind === 'update_clock_widget') {
    const p = action.payload;
    return (
      <div
        className={`rounded-[10px] px-3 py-2.5 text-[12px] space-y-1.5 ${
          isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#007aff]/[0.06] text-[#1c1c1e]'
        }`}
      >
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 shrink-0 text-[#ff9f0a]" />
          <div className="min-w-0 flex-1">
            {p.viewType ? (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className={mutedText}>{getClockViewLabel(p.previousViewType, t)}</span>
                <ArrowRight className="h-3 w-3 opacity-55" />
                <span className="font-semibold">{getClockViewLabel(p.viewType, t)}</span>
              </div>
            ) : (
              <div className="font-medium">{getClockViewLabel(p.previousViewType, t)}</div>
            )}
          </div>
        </div>
        {p.cityLabel && (
          <div className={`text-[11.5px] ${mutedText}`}>
            {p.cityLabel}
            {p.timeZone ? ` · ${p.timeZone}` : ''}
          </div>
        )}
        {p.cities && p.cities.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {p.cities.map((c, idx) => (
              <span
                key={`${c.cityId}-${idx}`}
                className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                  isDark ? 'bg-white/[0.08] text-white/88' : 'bg-white text-[#1c1c1e]'
                }`}
              >
                {c.cityLabel}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (action.kind === 'focus_world_clock') {
    const p = action.payload;
    return (
      <div
        className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[12px] ${
          isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#007aff]/[0.06] text-[#1c1c1e]'
        }`}
      >
        <Globe className="h-4 w-4 shrink-0 text-[#ff9f0a]" />
        <div className="min-w-0 flex-1">
          <div className="font-medium">
            {p.cityLabel ? `${t.clockTabWorld ?? '世界时钟'} · ${p.cityLabel}` : t.clockTabWorld ?? '世界时钟'}
          </div>
          <div className={`mt-0.5 text-[11px] ${mutedText}`}>
            {t.aiAssistantWorldClockOpenHint}
          </div>
        </div>
      </div>
    );
  }

  return null;
};
