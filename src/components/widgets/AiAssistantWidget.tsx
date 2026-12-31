import React, { useId, useMemo, useState } from 'react';
import { ArrowUp, ArrowUpRight, Calendar, FileText, Flame, ListTodo } from 'lucide-react';
import type { AiWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { hasUsableAiConfig } from '../../platform/ai';
import { formatShortcutLabel, resolveShortcutMap } from '../../utils/shortcuts';
import {
  buildDynamicQuickPrompts,
  type AiQuickPromptCategory,
} from '../../engine/aiQuickPrompts';
import {
  getWidgetSurfaceStyle,
  MAC_BLUE,
  MAC_BLUE_DARK,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';

interface AiAssistantWidgetProps {
  data: AiWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onOpenAssistant?: (initialPrompt?: string) => void;
  onOpenAiSettings?: () => void;
}

export const AppleAiAssistantIcon: React.FC<{ className?: string }> = ({
  className = 'h-6 w-6',
}) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `tabos-ai-bg-${uid}`;
  const starId = `tabos-ai-star-${uid}`;

  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1f2937" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
        <linearGradient id={starId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="55%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="7.5" fill={`url(#${bgId})`} />
      <path
        d="M16 6.8 C16.9 12.1 19.9 15.1 25.2 16 C19.9 16.9 16.9 19.9 16 25.2 C15.1 19.9 12.1 16.9 6.8 16 C12.1 15.1 15.1 12.1 16 6.8 Z"
        fill={`url(#${starId})`}
      />
      <circle cx="22.8" cy="9.4" r="1.45" fill="#93c5fd" />
    </svg>
  );
};

export const AiAssistantWidget: React.FC<AiAssistantWidgetProps> = ({
  widthCells = 2,
  heightCells = 2,
  preview = false,
  onOpenAssistant,
  onOpenAiSettings,
}) => {
  const t = useT();
  const aiSettings = useAppStore((s) => s.settings.ai);
  const lang = useAppStore((s) => s.settings.lang);
  const calendars = useAppStore((s) => s.calendars);
  const calendarEvents = useAppStore((s) => s.calendarEvents);
  const todos = useAppStore((s) => s.todos);
  const habits = useAppStore((s) => s.habits);
  const notes = useAppStore((s) => s.notes);
  const surface = useWidgetSurface();
  const [quickInput, setQuickInput] = useState('');

  const isDark = surface.isDark;
  const aiReady = hasUsableAiConfig(aiSettings);
  const appleBlue = isDark ? MAC_BLUE_DARK : MAC_BLUE;
  const is1x1 = widthCells === 1 && heightCells === 1;
  const is2x1 = widthCells >= 2 && heightCells === 1;
  const is2x2 = !is1x1 && !is2x1;

  const quickChips = useMemo(() => {
    if (!is2x2) return [];
    const iconByCategory: Record<AiQuickPromptCategory, React.ReactNode> = {
      calendar: <Calendar className="h-3.5 w-3.5 text-[#ff3b30]" />,
      todo: <ListTodo className="h-3.5 w-3.5 text-[#007aff]" />,
      note: <FileText className="h-3.5 w-3.5 text-[#d99b00]" />,
      habit: <Flame className="h-3.5 w-3.5 text-[#ff9500]" />,
    };
    return buildDynamicQuickPrompts({
      calendars,
      calendarEvents,
      todos,
      habits,
      notes,
      lang,
      t,
    }).map((item) => ({
      key: `${item.category}-${item.id}`,
      icon: iconByCategory[item.category],
      label: item.tag,
      prompt: item.prompt,
    }));
  }, [calendarEvents, calendars, habits, is2x2, lang, notes, t, todos]);

  const textPrimary = isDark ? 'text-white/95' : 'text-[#1c1c1e]';
  const textSecondary = isDark ? 'text-white/58' : 'text-[#6c6c70]';

  const outerStyle: React.CSSProperties = {
    ...getWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
    containerType: 'size',
  };

  const shortcutsOverrides = useAppStore((s) => s.settings.shortcuts);
  const toggleAiShortcut = useMemo(
    () => formatShortcutLabel(resolveShortcutMap(shortcutsOverrides).toggleAi),
    [shortcutsOverrides]
  );

  const handleOpen = (prompt?: string) => {
    if (preview) return;
    onOpenAssistant?.(prompt);
  };

  const handleSubmitQuick = () => {
    if (preview) return;
    const text = quickInput.trim();
    if (!aiReady) {
      onOpenAiSettings?.();
      return;
    }
    setQuickInput('');
    onOpenAssistant?.(text || undefined);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (preview || e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleOpen();
    }
  };

  if (is1x1) {
    return (
      <div
        onClick={() => handleOpen()}
        onKeyDown={handleKeyDown}
        role="button"
        tabIndex={0}
        aria-label={t.aiWidget}
        style={outerStyle}
        className={`group h-full w-full cursor-pointer select-none overflow-hidden transition-transform duration-150 active:scale-[0.97] ${MAC_WIDGET_RADIUS_CLASS} ${textPrimary}`}
      >
        <div className="flex h-full w-full flex-col justify-between p-[clamp(12px,10cqh,18px)]">
          <div className="flex items-start justify-between gap-1">
            <AppleAiAssistantIcon className="h-[clamp(30px,28cqh,42px)] w-[clamp(30px,28cqh,42px)] shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.16)]" />
            {!aiReady && !preview ? (
              <span
                className="mt-0.5 h-2.5 w-2.5 rounded-full bg-[#ff9f0a] ring-2 ring-[#ff9f0a]/25"
                title={t.translateMissingKeyTip}
              />
            ) : (
              <span
                className={`flex h-[clamp(22px,17cqh,28px)] w-[clamp(22px,17cqh,28px)] items-center justify-center rounded-full transition ${
                  isDark
                    ? 'bg-white/[0.08] text-white/60 group-hover:text-white/95'
                    : 'bg-black/[0.05] text-black/50 group-hover:text-black/85'
                }`}
              >
                <ArrowUpRight className="h-[clamp(12px,9cqh,15px)] w-[clamp(12px,9cqh,15px)]" />
              </span>
            )}
          </div>

          <div className="min-w-0 space-y-0.5">
            <div className="truncate text-[clamp(14px,13cqh,19px)] font-semibold tracking-[-0.02em] leading-tight">
              {t.aiWidget}
            </div>
            <div className={`truncate text-[clamp(11px,8.5cqh,13px)] font-medium ${textSecondary}`}>
              {toggleAiShortcut}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (is2x1) {
    return (
      <div
        onClick={() => handleOpen()}
        onKeyDown={handleKeyDown}
        role="button"
        tabIndex={0}
        aria-label={t.aiWidget}
        style={outerStyle}
        className={`h-full w-full cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${textPrimary}`}
      >
        <div className="flex h-full w-full flex-col justify-between gap-2 px-[clamp(14px,7cqw,20px)] py-[clamp(11px,9cqh,16px)]">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <AppleAiAssistantIcon className="h-[clamp(22px,18cqh,26px)] w-[clamp(22px,18cqh,26px)] shrink-0" />
              <span className="truncate text-[clamp(13px,11cqh,16px)] font-semibold tracking-[-0.015em]">
                {t.aiWidget}
              </span>
            </div>
            <span className={`shrink-0 text-[clamp(11px,8.5cqh,12.5px)] font-medium ${textSecondary}`}>
              {toggleAiShortcut}
            </span>
          </div>

          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className={`flex items-center gap-1.5 rounded-full pl-3.5 pr-1 py-1 min-w-0 transition ${
              isDark
                ? 'bg-white/[0.08] focus-within:bg-white/[0.12]'
                : 'bg-black/[0.05] focus-within:bg-white/85 focus-within:shadow-xs'
            }`}
          >
            <input
              type="text"
              value={quickInput}
              readOnly={preview}
              onChange={(e) => setQuickInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleSubmitQuick();
                }
              }}
              placeholder={aiReady || preview ? t.aiAssistantShortPlaceholder : t.translateMissingKeyTip}
              className={`min-w-0 flex-1 bg-transparent text-[clamp(12.5px,10cqh,14.5px)] outline-none ${
                isDark ? 'text-white placeholder:text-white/40' : 'text-[#1c1c1e] placeholder:text-black/40'
              }`}
            />
            <button
              type="button"
              onClick={handleSubmitQuick}
              aria-label={t.aiAssistantSend}
              className="flex h-[clamp(24px,19cqh,28px)] w-[clamp(24px,19cqh,28px)] shrink-0 items-center justify-center rounded-full text-white transition active:scale-95 cursor-pointer"
              style={{ backgroundColor: appleBlue }}
            >
              <ArrowUp className="h-3.5 w-3.5 stroke-[2.4]" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2x2 大尺寸
  return (
    <div
      onClick={() => handleOpen()}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
      aria-label={t.aiWidget}
      style={outerStyle}
      className={`h-full w-full cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${textPrimary}`}
    >
      <div className="flex h-full w-full flex-col justify-between gap-2.5 p-[clamp(14px,5.5cqh,20px)]">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <AppleAiAssistantIcon className="h-[clamp(24px,9cqh,28px)] w-[clamp(24px,9cqh,28px)] shrink-0" />
            <div className="min-w-0">
              <div className="truncate text-[clamp(14px,5.2cqh,16px)] font-semibold tracking-[-0.015em]">
                {t.aiWidget}
              </div>
              <div className={`truncate text-[clamp(11px,3.8cqh,12.5px)] ${textSecondary}`}>
                {t.aiAssistantSubtitle}
              </div>
            </div>
          </div>
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
              isDark ? 'bg-white/[0.08] text-white/75' : 'bg-black/[0.05] text-[#3a3a3c]'
            }`}
          >
            <ArrowUpRight className="h-4 w-4" />
          </span>
        </div>

        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="grid grid-cols-2 gap-1.5"
        >
          {quickChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => handleOpen(chip.prompt)}
              className={`flex items-center gap-1.5 rounded-[11px] px-2.5 py-2 text-left text-[clamp(11.5px,4cqh,13px)] font-medium transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.06] text-white/88 hover:bg-white/[0.11]'
                  : 'bg-black/[0.04] text-[#1c1c1e] hover:bg-black/[0.07]'
              }`}
            >
              <span className="shrink-0">{chip.icon}</span>
              <span className="truncate">{chip.label}</span>
            </button>
          ))}
        </div>

        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={`flex items-center gap-1.5 rounded-full pl-3.5 pr-1 py-1 min-w-0 transition ${
            isDark
              ? 'bg-white/[0.08] focus-within:bg-white/[0.12]'
              : 'bg-black/[0.05] focus-within:bg-white/85 focus-within:shadow-xs'
          }`}
        >
          <input
            type="text"
            value={quickInput}
            readOnly={preview}
            onChange={(e) => setQuickInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleSubmitQuick();
              }
            }}
            placeholder={aiReady || preview ? t.aiAssistantShortPlaceholder : t.translateMissingKeyTip}
            className={`min-w-0 flex-1 bg-transparent text-[clamp(12.5px,4.4cqh,14px)] outline-none ${
              isDark ? 'text-white placeholder:text-white/40' : 'text-[#1c1c1e] placeholder:text-black/40'
            }`}
          />
          <button
            type="button"
            onClick={handleSubmitQuick}
            aria-label={t.aiAssistantSend}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white transition active:scale-95 cursor-pointer"
            style={{ backgroundColor: appleBlue }}
          >
            <ArrowUp className="h-3.5 w-3.5 stroke-[2.4]" />
          </button>
        </div>
      </div>
    </div>
  );
};
