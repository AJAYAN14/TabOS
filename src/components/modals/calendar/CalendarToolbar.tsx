import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Search, Sparkles, X } from 'lucide-react';
import type { CalendarEvent } from '../../../types';
import { parseCalendarDateKey } from '../../../engine/calendar';
import type { LocaleMessages } from '../../../i18n';
import type { CalendarViewMode } from './calendarModalUtils';
import { GlassSurface } from '../../ui/GlassSurface';

export interface CalendarSearchResultItem {
  key: string;
  kind: 'event' | 'reminder';
  title: string;
  dateKey: string;
  timeText: string;
  colorHex: string;
  event?: CalendarEvent;
}

interface CalendarToolbarProps {
  plusBtnRef: React.RefObject<HTMLButtonElement | null>;
  searchBoxRef: React.RefObject<HTMLDivElement | null>;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  sidebarOpen: boolean;
  viewMode: CalendarViewMode;
  selectedDate: Date;
  searchOpen: boolean;
  searchQuery: string;
  searchResults: readonly CalendarSearchResultItem[];
  systemDark: boolean;
  hideSearchButton?: boolean;
  flatControlPillClass: string;
  flatGroupTrackClass: string;
  t: LocaleMessages;
  onCreateDraft: (
    targetDate: Date,
    allDay: boolean,
    startMinutes: number,
    anchorElOrRect:
      | HTMLElement
      | { left: number; top: number; right: number; bottom: number }
      | null
  ) => void;
  onOpenQuickAdd?: (anchorRect: { left: number; top: number; right: number; bottom: number }) => void;
  onAskAi?: (instruction: string, options?: { draftOnly?: boolean }) => void;
  onChangeViewMode: (mode: CalendarViewMode) => void;
  onOpenSearch: () => void;
  onCloseSearch: () => void;
  onClearAndCloseSearch: () => void;
  onChangeSearchQuery: (query: string) => void;
  onSelectDateAndSync: (date: Date, targetView?: CalendarViewMode) => void;
  onSelectEventId: (eventId: string) => void;
}

export const CalendarToolbar: React.FC<CalendarToolbarProps> = ({
  plusBtnRef,
  searchBoxRef,
  searchInputRef,
  sidebarOpen,
  viewMode,
  selectedDate,
  searchOpen,
  searchQuery,
  searchResults,
  systemDark,
  hideSearchButton = false,
  flatControlPillClass,
  flatGroupTrackClass,
  t,
  onCreateDraft,
  onOpenQuickAdd,
  onAskAi,
  onChangeViewMode,
  onOpenSearch,
  onCloseSearch,
  onClearAndCloseSearch,
  onChangeSearchQuery,
  onSelectDateAndSync,
  onSelectEventId,
}) => {
  const aiBtnRef = useRef<HTMLButtonElement | null>(null);
  const aiMenuRef = useRef<HTMLDivElement | null>(null);
  const [aiMenuRect, setAiMenuRect] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    if (!aiMenuRect) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        aiMenuRef.current?.contains(target) ||
        aiBtnRef.current?.contains(target)
      ) {
        return;
      }
      setAiMenuRect(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAiMenuRect(null);
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [aiMenuRect]);

  return (
  <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3.5 pt-[14px] pb-1 shrink-0 select-none">
    <div className="flex items-center">
      <div
        aria-hidden="true"
        className={`shrink-0 transition-[width] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          sidebarOpen ? 'w-0' : 'w-[146px]'
        }`}
      />
      <button
        ref={plusBtnRef}
        type="button"
        onClick={() => {
          if (onOpenQuickAdd && plusBtnRef.current) {
            const r = plusBtnRef.current.getBoundingClientRect();
            onOpenQuickAdd({
              left: r.left,
              top: r.top,
              right: r.right,
              bottom: r.bottom,
            });
            return;
          }
          onCreateDraft(
            selectedDate,
            viewMode === 'month' || viewMode === 'year',
            9 * 60,
            plusBtnRef.current
          );
        }}
        aria-label={t.calendarNewEvent}
        title={t.calendarNewEvent}
        className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${flatControlPillClass}`}
      >
        <Plus className="h-4 w-4 stroke-[1.9]" />
      </button>
      {onAskAi && (
        <button
          ref={aiBtnRef}
          type="button"
          onClick={() => {
            if (aiMenuRect) {
              setAiMenuRect(null);
              return;
            }
            const r = aiBtnRef.current?.getBoundingClientRect();
            if (!r) return;
            const left = Math.max(12, Math.min(r.left, window.innerWidth - 220));
            const top = Math.max(12, Math.min(r.bottom + 8, window.innerHeight - 200));
            setAiMenuRect({ left, top });
          }}
          aria-label={t.calendarAiMenuTitle}
          title={t.calendarAiMenuTitle}
          className={`ml-1.5 flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition active:scale-95 cursor-pointer ${flatControlPillClass}`}
        >
          <Sparkles className="h-3.5 w-3.5 text-[#007aff]" />
          <span className="hidden sm:inline">AI</span>
        </button>
      )}
      {aiMenuRect &&
        onAskAi &&
        createPortal(
          <div
            ref={aiMenuRef}
            style={{ left: `${Math.round(aiMenuRect.left)}px`, top: `${Math.round(aiMenuRect.top)}px` }}
            className="fixed z-[10140] w-[208px] select-none"
          >
            <GlassSurface
              theme={systemDark ? 'dark' : 'light'}
              radius={14}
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
                  ? '0 18px 40px rgba(0, 0, 0, 0.55)'
                  : '0 16px 36px rgba(15, 23, 42, 0.18)'
              }
              contentClassName={`p-1.5 ${systemDark ? 'text-white' : 'text-[#1c1c1e]'}`}
            >
            {[
              {
                label: t.calendarAiCheckConflicts,
                prompt: '帮我检查当前视图及本周日程是否有时间冲突，若有请给出差异化重排建议。',
              },
              {
                label: t.calendarAiPlanTodos,
                prompt: '请查看我当前未完成待办和本周空闲时段，帮我做一份 Time Blocking 时间块排期方案。',
              },
              {
                label: t.calendarAiSummarize,
                prompt: '请帮我汇总当前日期范围的日程分布、总时长、最忙日期与重点提醒。',
              },
              {
                label: t.calendarAiFreePrompt,
                prompt: '帮我',
                draftOnly: true,
              },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setAiMenuRect(null);
                  onAskAi(item.prompt, { draftOnly: item.draftOnly });
                }}
                className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[12px] font-medium transition-colors cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.09]' : 'hover:bg-black/[0.05]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0 opacity-75" />
                <span className="truncate">{item.label}</span>
              </button>
            ))}
            </GlassSurface>
          </div>,
          document.body
        )}
    </div>

    <div
      role="tablist"
      className={`relative grid grid-cols-4 items-center rounded-full p-[3px] ${flatGroupTrackClass}`}
    >
      <span
        aria-hidden="true"
        style={{
          width: 'calc((100% - 6px) / 4)',
          transform: `translateX(${Math.max(0, ['day', 'week', 'month', 'year'].indexOf(viewMode)) * 100}%)`,
        }}
        className={`pointer-events-none absolute left-[3px] top-[3px] bottom-[3px] rounded-full transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          systemDark
            ? 'bg-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
            : 'bg-black/[0.065] shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]'
        }`}
      />
      {(
        [
          { id: 'day', label: t.calendarViewDay },
          { id: 'week', label: t.calendarViewWeek },
          { id: 'month', label: t.calendarViewMonth },
          { id: 'year', label: t.calendarViewYear },
        ] as const
      ).map((tab) => {
        const active = viewMode === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChangeViewMode(tab.id)}
            className={`relative z-10 min-w-[46px] sm:min-w-[52px] rounded-full px-3 py-[3px] text-[12px] transition-colors cursor-pointer ${
              active
                ? systemDark
                  ? 'text-white font-semibold'
                  : 'text-[#1c1c1e] font-semibold'
                : systemDark
                ? 'text-white/65 hover:text-white font-medium'
                : 'text-[#3a3a3c] hover:text-[#1c1c1e] font-medium'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>

    <div ref={hideSearchButton ? undefined : searchBoxRef} className="relative flex justify-end">
      {!hideSearchButton && (
        <>
          <div
            className={`relative flex h-7 items-center overflow-hidden rounded-full transition-[width,padding] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${flatControlPillClass} ${
              searchOpen ? 'w-[180px] sm:w-[214px] pl-2.5 pr-1.5' : 'w-7 px-0'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                if (!searchOpen) {
                  onOpenSearch();
                } else {
                  searchInputRef.current?.focus();
                }
              }}
              aria-label={t.calendarSearchPlaceholder}
              title={t.calendarSearchPlaceholder}
              className={`flex h-7 shrink-0 items-center justify-center transition-[width,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none cursor-pointer ${
                searchOpen ? 'w-4 opacity-60' : 'w-7 opacity-100'
              }`}
            >
              <Search className="h-3.5 w-3.5 stroke-[2]" />
            </button>

            <div
              className={`flex flex-1 min-w-0 items-center gap-1 transition-[opacity,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                searchOpen
                  ? 'pl-1.5 opacity-100 translate-x-0 pointer-events-auto'
                  : 'pl-0 opacity-0 translate-x-2 pointer-events-none'
              }`}
            >
              <input
                ref={searchInputRef}
                type="text"
                tabIndex={searchOpen ? 0 : -1}
                value={searchQuery}
                onChange={(e) => onChangeSearchQuery(e.target.value)}
                placeholder={t.calendarSearchPlaceholder}
                className="w-full min-w-0 bg-transparent text-[12px] outline-none placeholder:opacity-50"
              />
              <button
                type="button"
                tabIndex={searchOpen ? 0 : -1}
                onClick={() => {
                  searchInputRef.current?.blur();
                  onClearAndCloseSearch();
                }}
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div
            aria-hidden={!(searchOpen && searchQuery.trim())}
            className={`absolute right-0 top-9 z-40 w-[264px] max-h-[280px] overflow-y-auto rounded-[14px] p-1.5 border backdrop-blur-2xl transition-[opacity,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none origin-top-right ${
              searchOpen && searchQuery.trim()
                ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
                : 'opacity-0 -translate-y-1.5 scale-[0.97] pointer-events-none'
            } ${
              systemDark
                ? 'bg-[#28282c]/96 border-white/[0.14] shadow-[0_18px_40px_rgba(0,0,0,0.5)]'
                : 'bg-white/98 border-black/[0.08] shadow-[0_16px_36px_rgba(15,23,42,0.16)]'
            }`}
          >
            {searchResults.length === 0 ? (
              <div
                className={`px-3 py-4 text-center text-[12px] ${
                  systemDark ? 'text-white/45' : 'text-[#8e8e93]'
                }`}
              >
                {t.calendarSearchEmpty}
              </div>
            ) : (
              searchResults.map((res) => (
                <button
                  key={res.key}
                  type="button"
                  onClick={() => {
                    const parsed = parseCalendarDateKey(res.dateKey);
                    if (parsed) {
                      onSelectDateAndSync(
                        parsed,
                        viewMode === 'year' ? 'month' : undefined
                      );
                    }
                    if (res.event) {
                      onSelectEventId(res.event.id);
                    }
                    onCloseSearch();
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-[9px] px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                    systemDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.05]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: res.colorHex }}
                    />
                    <span className="truncate text-[12px] font-medium">
                      {res.title}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 text-[10.5px] tabular-nums ${
                      systemDark ? 'text-white/48' : 'text-[#8e8e93]'
                    }`}
                  >
                    {res.dateKey.slice(5)}
                  </span>
                </button>
              ))
            )}
          </div>
        </>
      )}
    </div>
  </header>
  );
};
