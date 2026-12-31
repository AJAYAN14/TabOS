import React, { useEffect, useRef, useState } from 'react';
import { useSquircle } from '../../../hooks/useSquircle';
import {
  ArrowUp,
  Check,
  CheckSquare,
  Copy,
  FileText,
  Heading1,
  Languages,
  ListChecks,
  Loader2,
  Minimize2,
  Maximize2,
  PenLine,
  RotateCcw,
  Sparkles,
  SpellCheck,
  Square,
  Table2,
  Wand2,
  X,
} from 'lucide-react';
import { useT } from '../../../i18n';
import type { NoteAiPresetAction } from './noteAiService';

interface NotesAiPanelProps {
  systemDark: boolean;
  aiReady: boolean;
  hasSelection: boolean;
  busy: boolean;
  resultText: string;
  errorText: string;
  lastAction: NoteAiPresetAction | null;
  onClose: () => void;
  onRunPreset: (action: NoteAiPresetAction) => void;
  onRunCustom: (prompt: string) => void;
  onStop: () => void;
  onReplace: () => void;
  onInsertBelow: () => void;
  onCopyResult: () => void;
  onRetry: () => void;
  onDiscardResult: () => void;
  onExtractActions: () => void;
  onOpenAiSettings?: () => void;
}

export const NotesAiPanel: React.FC<NotesAiPanelProps> = ({
  systemDark,
  aiReady,
  hasSelection,
  busy,
  resultText,
  errorText,
  lastAction,
  onClose,
  onRunPreset,
  onRunCustom,
  onStop,
  onReplace,
  onInsertBelow,
  onCopyResult,
  onRetry,
  onDiscardResult,
  onExtractActions,
  onOpenAiSettings,
}) => {
  const t = useT();
  const [prompt, setPrompt] = useState('');
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, []);

  const primaryGrid: Array<{
    id: NoteAiPresetAction;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'polish', label: t.notepadAiActionPolish, icon: <Wand2 className="h-[13.5px] w-[13.5px] stroke-[1.75]" /> },
    { id: 'shorten', label: t.notepadAiActionShorten, icon: <Minimize2 className="h-[13px] w-[13px] stroke-[1.75]" /> },
    { id: 'expand', label: t.notepadAiActionExpand, icon: <Maximize2 className="h-[13px] w-[13px] stroke-[1.75]" /> },
    { id: 'fix_typos', label: t.notepadAiActionFixTypos, icon: <SpellCheck className="h-[13.5px] w-[13.5px] stroke-[1.75]" /> },
    { id: 'summarize', label: t.notepadAiActionSummarize, icon: <FileText className="h-[13.5px] w-[13.5px] stroke-[1.75]" /> },
    { id: 'title', label: t.notepadAiActionTitle, icon: <Heading1 className="h-[14px] w-[14px] stroke-[1.8]" /> },
    { id: 'checklist', label: t.notepadAiActionChecklist, icon: <CheckSquare className="h-[13.5px] w-[13.5px] stroke-[1.75]" /> },
    { id: 'table', label: t.notepadAiActionTable, icon: <Table2 className="h-[13.5px] w-[13.5px] stroke-[1.75]" /> },
  ];

  const handleSubmit = () => {
    const trimmed = prompt.trim();
    if (!trimmed || busy || !aiReady) return;
    onRunCustom(trimmed);
  };

  const panelShadowCls = systemDark
    ? 'shadow-[0_18px_48px_rgba(0,0,0,0.5),0_2px_10px_rgba(0,0,0,0.3)]'
    : 'shadow-[0_16px_42px_rgba(0,0,0,0.12),0_2px_10px_rgba(0,0,0,0.05)]';

  const panelCls = systemDark
    ? 'bg-[#2c2c2e] text-white/92 ring-1 ring-inset ring-white/[0.11]'
    : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.07]';

  const inputWrapCls = systemDark
    ? 'bg-white/[0.06] ring-1 ring-inset ring-white/[0.08] focus-within:bg-white/[0.08] focus-within:ring-white/[0.22]'
    : 'bg-[#f2f2f7] ring-1 ring-inset ring-black/[0.04] focus-within:bg-[#f0f0f3] focus-within:ring-black/[0.16]';

  const tileBaseCls = systemDark
    ? 'bg-white/[0.055] text-white/86 hover:bg-white/[0.11] hover:text-white active:scale-[0.98]'
    : 'bg-[#f2f2f7] text-[#1c1c1e]/88 hover:bg-[#ebebf0] hover:text-[#1c1c1e] active:scale-[0.98]';

  const tileActiveCls = systemDark
    ? 'bg-[#ffcc00]/18 text-[#ffd60a] ring-1 ring-inset ring-[#ffcc00]/35'
    : 'bg-[#ffe0ab] text-[#a97d4f] ring-1 ring-inset ring-[#ffb340]/32';

  const subtleBtnCls = systemDark
    ? 'text-white/62 hover:bg-white/[0.08] hover:text-white/92'
    : 'text-[#6c6c70] hover:bg-black/[0.05] hover:text-[#1c1c1e]';

  const secondaryActionCls = systemDark
    ? 'bg-white/[0.09] text-white/88 hover:bg-white/[0.15]'
    : 'bg-[#f2f2f7] text-[#1c1c1e] hover:bg-[#e5e5ea]';

  const primaryActionCls = systemDark
    ? 'bg-[#f2f2f7] text-[#1c1c1e] hover:bg-white'
    : 'bg-[#1c1c1e] text-white hover:bg-[#323234]';

  const dividerCls = systemDark ? 'border-white/[0.07]' : 'border-black/[0.06]';
  const mutedTextCls = systemDark ? 'text-white/44' : 'text-[#8e8e93]';
  const hasOutput = busy || Boolean(resultText);
  const panelSquircleRef = useSquircle<HTMLDivElement>(null, { radius: 20 });

  return (
    <div className="shrink-0 px-5 pb-4 pt-1.5">
      <div className={`mx-auto w-full max-w-[548px] rounded-[20px] ${panelShadowCls}`}>
      <div
        ref={panelSquircleRef}
        className={`w-full rounded-[20px] p-3 transition-all ${panelCls}`}
      >
        {!aiReady ? (
          <div className="flex items-center justify-between gap-3 px-1 py-0.5 text-[12.5px]">
            <div className="flex min-w-0 items-center gap-2">
              <Sparkles className={`h-3.5 w-3.5 shrink-0 ${mutedTextCls}`} />
              <span className={`truncate ${systemDark ? 'text-white/75' : 'text-[#6c6c70]'}`}>
                {t.notepadAiMissingConfig}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {onOpenAiSettings && (
                <button
                  type="button"
                  onClick={onOpenAiSettings}
                  className={`rounded-full px-3 py-1 text-[11.5px] font-medium transition cursor-pointer ${primaryActionCls}`}
                >
                  {t.notepadAiGoSettings}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label={t.close}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${subtleBtnCls}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div
                className={`flex h-[36px] min-w-0 flex-1 items-center gap-2 rounded-full pl-3.5 pr-1 transition ${inputWrapCls}`}
              >
                <Sparkles
                  className={`h-[14px] w-[14px] shrink-0 ${
                    systemDark ? 'text-[#ffd60a]/85' : 'text-[#ffb340]'
                  }`}
                />
                <input
                  ref={inputRef}
                  type="text"
                  value={prompt}
                  disabled={busy}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      handleSubmit();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      onClose();
                    }
                  }}
                  placeholder={t.notepadAiPromptPlaceholder}
                  className={`min-w-0 flex-1 bg-transparent text-[13px] outline-none ${
                    systemDark
                      ? 'text-white/92 placeholder:text-white/40'
                      : 'text-[#1c1c1e] placeholder:text-[#8e8e93]'
                  }`}
                />
                <span className={`shrink-0 pr-1 text-[11px] font-medium select-none ${mutedTextCls}`}>
                  {hasSelection ? t.notepadAiScopeSelection : t.notepadAiScopeFullNote}
                </span>
                {busy ? (
                  <button
                    type="button"
                    onClick={onStop}
                    aria-label={t.notepadAiStop}
                    title={t.notepadAiStop}
                    className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-full bg-[#ff453a] text-white transition hover:bg-[#ff6961] active:scale-95 cursor-pointer"
                  >
                    <Square className="h-2.5 w-2.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!prompt.trim()}
                    onClick={handleSubmit}
                    aria-label={t.notepadAiGenerate}
                    title={t.notepadAiGenerate}
                    className={`flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-full transition cursor-pointer disabled:cursor-default ${
                      prompt.trim()
                        ? `${primaryActionCls} active:scale-95`
                        : systemDark
                        ? 'bg-white/[0.1] text-white/30'
                        : 'bg-black/[0.08] text-black/28'
                    }`}
                  >
                    <ArrowUp className="h-3.5 w-3.5 stroke-[2.4]" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label={t.close}
                title={t.close}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${subtleBtnCls}`}
              >
                <X className="h-[15px] w-[15px] stroke-[1.9]" />
              </button>
            </div>

            {errorText && (
              <div
                className={`rounded-[10px] px-3 py-1.5 text-[12px] ${
                  systemDark
                    ? 'bg-[#ff453a]/14 text-[#e99475]'
                    : 'bg-[#ff3b30]/8 text-[#c92a2a]'
                }`}
              >
                {errorText}
              </div>
            )}

            {hasOutput ? (
              <div
                className={`rounded-[14px] border p-3 ${
                  systemDark
                    ? 'border-white/[0.08] bg-[#1e1e21]'
                    : 'border-black/[0.06] bg-[#ffffff]'
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <span className={mutedTextCls}>{t.notepadAiPreviewLabel}</span>
                  {busy && <Loader2 className={`h-3.5 w-3.5 animate-spin ${mutedTextCls}`} />}
                </div>
                <div
                  className={`max-h-[164px] overflow-y-auto whitespace-pre-wrap break-words text-[13px] leading-[1.6] ${
                    systemDark ? 'text-white/90' : 'text-[#1c1c1e]'
                  }`}
                >
                  {resultText || '…'}
                </div>
                {!busy && resultText && (
                  <div className={`mt-2.5 flex items-center justify-between gap-2 border-t pt-2.5 ${dividerCls}`}>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={onDiscardResult}
                        className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${subtleBtnCls}`}
                      >
                        {t.notepadAiDiscard}
                      </button>
                      <button
                        type="button"
                        onClick={onRetry}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${subtleBtnCls}`}
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>{t.notepadAiRetry}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onCopyResult();
                          setCopied(true);
                          window.setTimeout(() => setCopied(false), 1500);
                        }}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${subtleBtnCls}`}
                      >
                        {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        <span>{copied ? t.notepadCopied : t.notepadAiCopy}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={onInsertBelow}
                        className={`rounded-full px-3 py-1 text-[11.5px] font-medium transition active:scale-[0.97] cursor-pointer ${secondaryActionCls}`}
                      >
                        {t.notepadAiInsertBelow}
                      </button>
                      <button
                        type="button"
                        onClick={onReplace}
                        className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1 text-[11.5px] font-medium transition active:scale-[0.97] cursor-pointer ${primaryActionCls}`}
                      >
                        <Check className="h-3 w-3 stroke-[2.5]" />
                        <span>{t.notepadAiReplace}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-4 gap-1.5">
                  {primaryGrid.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={busy}
                      onClick={() => onRunPreset(item.id)}
                      className={`flex h-[34px] items-center justify-center gap-1.5 rounded-[10px] px-2 text-[12px] font-medium transition cursor-pointer disabled:opacity-45 ${
                        lastAction === item.id ? tileActiveCls : tileBaseCls
                      }`}
                    >
                      <span className="shrink-0 opacity-72">{item.icon}</span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  ))}
                </div>

                <div className={`flex items-center justify-between gap-2 border-t pt-2 ${dividerCls}`}>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRunPreset('continue')}
                      className={`inline-flex h-[26px] items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition cursor-pointer disabled:opacity-45 ${
                        lastAction === 'continue' ? tileActiveCls : subtleBtnCls
                      }`}
                    >
                      <PenLine className="h-3 w-3 opacity-75" />
                      <span>{t.notepadAiActionContinue}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRunPreset('to_en')}
                      className={`inline-flex h-[26px] items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition cursor-pointer disabled:opacity-45 ${
                        lastAction === 'to_en' ? tileActiveCls : subtleBtnCls
                      }`}
                    >
                      <Languages className="h-3 w-3 opacity-75" />
                      <span>{t.notepadAiActionToEn}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRunPreset('to_zh')}
                      className={`inline-flex h-[26px] items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition cursor-pointer disabled:opacity-45 ${
                        lastAction === 'to_zh' ? tileActiveCls : subtleBtnCls
                      }`}
                    >
                      <Languages className="h-3 w-3 opacity-75" />
                      <span>{t.notepadAiActionToZh}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={onExtractActions}
                    className={`inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium transition cursor-pointer disabled:opacity-45 ${
                      systemDark
                        ? 'text-[#ffd60a]/90 hover:bg-[#ffcc00]/14'
                        : 'text-[#a97d4f] hover:bg-[#ffcc00]/16'
                    }`}
                  >
                    <ListChecks className="h-3.5 w-3.5 stroke-[1.9]" />
                    <span>{t.notepadAiExtractActions}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
      </div>
    </div>
  );
};
