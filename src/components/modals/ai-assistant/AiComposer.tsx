import React from 'react';
import {
  ArrowUp,
  ChevronDown,
  Plus,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {
  AI_ATTACHMENT_ACCEPT,
  type AiPendingAttachment,
} from '../../../platform/aiAttachments';
import type { AiPlatformId } from '../../../types';
import type { useT } from '../../../i18n';
import {
  formatAttachmentSize,
  getFileBadgeLabel,
  middleTruncateFileName,
  type ComposerContextMenuState,
  type ModelMenuAnchorState,
} from './aiAssistantUtils';
import { AiFilePaperIcon } from './AiMessageItem';
import { ModelPlatformIcon } from './ModelPlatformIcon';
import { AiComposerWorkingBeam } from './AiComposerWorkingBeam';

interface AiComposerProps {
  isDark: boolean;
  aiReady: boolean;
  suppressFocusSweep?: boolean;
  sending: boolean;
  petRgb: string;
  input: string;
  onInputChange: (value: string) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  composerBoxRef?: React.RefObject<HTMLDivElement | null>;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  modelMenuBtnRef: React.RefObject<HTMLButtonElement | null>;
  pendingAttachments: AiPendingAttachment[];
  allowImageAttachments: boolean;
  onAddFiles: (files: FileList | File[]) => Promise<void>;
  onRemoveAttachment: (id: string) => void;
  onSend: () => void;
  onStop: () => void;
  onOpenComposerContextMenu: (menu: ComposerContextMenuState) => void;
  canSwitchModel: boolean;
  usableModelConfigsCount: number;
  activePlatform: AiPlatformId;
  activeModelLabel: string;
  modelMenuAnchor: ModelMenuAnchorState | null;
  onToggleModelMenu: () => void;
  textSubtle: string;
  primaryBtnClass: string;
  t: ReturnType<typeof useT>;
}

export const AiComposer: React.FC<AiComposerProps> = ({
  isDark,
  aiReady,
  suppressFocusSweep = false,
  sending,
  petRgb,
  input,
  onInputChange,
  inputRef,
  composerBoxRef,
  fileInputRef,
  modelMenuBtnRef,
  pendingAttachments,
  allowImageAttachments,
  onAddFiles,
  onRemoveAttachment,
  onSend,
  onStop,
  onOpenComposerContextMenu,
  canSwitchModel,
  usableModelConfigsCount,
  activePlatform,
  activeModelLabel,
  modelMenuAnchor,
  onToggleModelMenu,
  textSubtle,
  primaryBtnClass,
  t,
}) => {
  return (
    <div className={`shrink-0 px-5 pb-4 pt-2 ${isDark ? 'bg-[#161618]' : 'bg-white'}`}>
      <div
        ref={composerBoxRef}
        style={{ animationDelay: '105ms' }}
        className={`ai-assistant-composer-enter relative mx-auto flex max-w-[1060px] flex-col gap-1.5 rounded-2xl border pl-3.5 pr-2 pb-2 pt-2.5 transition-colors ${
          aiReady
            ? isDark
              ? 'border-white/[0.11] bg-[#1c1c1f] focus-within:border-white/[0.28]'
              : 'border-black/[0.1] bg-white shadow-[0_2px_10px_rgba(0,0,0,0.03)] focus-within:border-[#1c1c1e]/35'
            : isDark
            ? 'border-white/[0.07] bg-white/[0.03] opacity-65'
            : 'border-black/[0.06] bg-[#f2f2f7] opacity-75'
        }`}
      >
        {aiReady && !suppressFocusSweep && (
          <span
            aria-hidden="true"
            style={{
              boxShadow: `0 0 0 2px rgba(${petRgb}, ${
                isDark ? 0.34 : 0.24
              }), 0 0 0 6px rgba(${petRgb}, ${isDark ? 0.08 : 0.06})`,
            }}
            className="ai-assistant-focus-sweep pointer-events-none absolute -inset-[1px] rounded-2xl"
          />
        )}
        <AiComposerWorkingBeam active={sending} isDark={isDark} />
        {pendingAttachments.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pb-1 pr-1.5">
            {pendingAttachments.map((att) => (
              <div
                key={att.id}
                title={att.name}
                className={`group/att relative flex items-center gap-2 rounded-xl border ${
                  att.kind === 'image' && att.previewUrl
                    ? 'p-1 pr-2'
                    : 'py-1.5 pl-2 pr-1.5'
                } text-[12px] ${
                  isDark
                    ? 'border-white/[0.11] bg-[#222225] text-white/88'
                    : 'border-black/[0.08] bg-[#f2f2f7] text-[#1c1c1e]'
                }`}
              >
                {att.kind === 'image' && att.previewUrl ? (
                  <>
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="h-9 w-9 shrink-0 rounded-lg object-cover"
                    />
                    <span className="max-w-[140px] truncate font-medium">
                      {att.name}
                    </span>
                  </>
                ) : (
                  <>
                    <AiFilePaperIcon
                      name={att.name}
                      isDark={isDark}
                      width={30}
                      height={35}
                    />
                    <div className="min-w-0 max-w-[168px]">
                      <div className="truncate text-[12.5px] font-medium leading-[16px]">
                        {middleTruncateFileName(att.name, 12, 9)}
                      </div>
                      <div
                        className={`mt-0.5 flex items-center gap-1 text-[11px] leading-[14px] tabular-nums ${
                          isDark ? 'text-white/48' : 'text-[#6c6c70]'
                        }`}
                      >
                        <span>{getFileBadgeLabel(att.name)}</span>
                        <span className="opacity-50">·</span>
                        <span>{formatAttachmentSize(att.size)}</span>
                      </div>
                    </div>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(att.id)}
                  aria-label={t.aiAssistantRemoveAttachment}
                  className={`ml-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                    isDark
                      ? 'text-white/50 hover:bg-white/[0.15] hover:text-white'
                      : 'text-[#8e8e93] hover:bg-black/[0.1] hover:text-[#1c1c1e]'
                  }`}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
        <textarea
          ref={inputRef}
          rows={1}
          disabled={!aiReady}
          value={input}
          onChange={(e) => onInputChange(e.target.value)}
          onPaste={(e) => {
            if (!aiReady) return;
            const files = e.clipboardData?.files;
            if (files && files.length > 0) {
              const hasSupported = Array.from(files).some(
                (f) => f.type.startsWith('image/') || f.type.startsWith('text/')
              );
              if (hasSupported) {
                e.preventDefault();
                void onAddFiles(files);
              }
            }
          }}
          onContextMenu={(e) => {
            if (!aiReady) return;
            e.preventDefault();
            e.stopPropagation();
            const el = e.currentTarget;
            const selStart = el.selectionStart ?? 0;
            const selEnd = el.selectionEnd ?? selStart;
            onOpenComposerContextMenu({
              x: e.clientX,
              y: e.clientY,
              selStart,
              selEnd,
              hasSelection: selEnd > selStart,
              hasText: el.value.length > 0,
            });
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSend();
            }
          }}
          placeholder={
            aiReady ? t.aiAssistantPlaceholder : t.aiAssistantConfigDisabledPlaceholder
          }
          className={`max-h-[280px] w-full resize-none bg-transparent py-0.5 pr-1.5 text-[13.5px] leading-snug outline-none disabled:cursor-not-allowed ${
            isDark
              ? 'text-white placeholder:text-white/38'
              : 'text-[#1c1c1e] placeholder:text-[#8e8e93]'
          }`}
        />

        <div className="flex items-center justify-between gap-2 pr-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={
                allowImageAttachments
                  ? AI_ATTACHMENT_ACCEPT
                  : '.txt,.md,.csv,.json,.log,.xml,.yaml,.yml'
              }
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void onAddFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={!aiReady || sending}
              onClick={() => fileInputRef.current?.click()}
              title={
                allowImageAttachments
                  ? t.aiAssistantAddAttachment
                  : t.aiAssistantAddTextFileOnly
              }
              aria-label={
                allowImageAttachments
                  ? t.aiAssistantAddAttachment
                  : t.aiAssistantAddTextFileOnly
              }
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer ${
                isDark
                  ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14] hover:text-white'
                  : 'bg-black/[0.05] text-[#48484a] hover:bg-black/[0.09] hover:text-[#1c1c1e]'
              }`}
            >
              <Plus className="h-4 w-4 stroke-[2.2]" />
            </button>
            {canSwitchModel ? (
              <button
                ref={modelMenuBtnRef}
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={onToggleModelMenu}
                aria-label={t.aiAssistantSwitchModel}
                aria-expanded={Boolean(modelMenuAnchor)}
                aria-haspopup="menu"
                className={`inline-flex max-w-[240px] items-center gap-1.5 rounded-full px-2 py-1 text-[12.5px] font-medium transition active:scale-[0.97] cursor-pointer ${
                  modelMenuAnchor
                    ? isDark
                      ? 'bg-white/[0.1] text-white'
                      : 'bg-black/[0.06] text-[#1c1c1e]'
                    : isDark
                    ? 'text-white/72 hover:bg-white/[0.08] hover:text-white'
                    : 'text-[#48484a] hover:bg-black/[0.05] hover:text-[#1c1c1e]'
                }`}
              >
                <ModelPlatformIcon platform={activePlatform} className="h-3.5 w-3.5" />
                <span className="truncate">{activeModelLabel}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 opacity-60 transition-transform duration-150 ${
                    modelMenuAnchor ? 'rotate-180' : ''
                  }`}
                />
              </button>
            ) : usableModelConfigsCount === 1 ? (
              <div
                className={`inline-flex max-w-[240px] items-center gap-1.5 px-2 py-1 text-[12.5px] font-medium ${
                  isDark ? 'text-white/62' : 'text-[#6c6c70]'
                }`}
              >
                <ModelPlatformIcon platform={activePlatform} className="h-3.5 w-3.5" />
                <span className="truncate">{activeModelLabel}</span>
              </div>
            ) : (
              <Sparkles className={`h-4 w-4 shrink-0 ${textSubtle}`} />
            )}
          </div>
          {sending ? (
            <button
              type="button"
              onClick={onStop}
              aria-label={t.aiAssistantStop}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#ff3b30] text-white transition hover:opacity-90 active:scale-95 cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              disabled={!aiReady || (!input.trim() && pendingAttachments.length === 0)}
              onClick={onSend}
              aria-label={t.aiAssistantSend}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer ${primaryBtnClass}`}
            >
              <ArrowUp className="h-4 w-4 stroke-[2.4]" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
