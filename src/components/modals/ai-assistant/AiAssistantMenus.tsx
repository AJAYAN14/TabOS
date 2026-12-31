import React from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCheck,
  ClipboardPaste,
  Copy,
  RotateCcw,
  Scissors,
  Settings,
  Trash2,
} from 'lucide-react';
import type { AiConfigItem } from '../../../types';
import type { AiUiMessage } from '../../../platform/aiSessions';
import { saveAiDraft } from '../../../platform/aiSessions';
import { GlassSurface } from '../../ui/GlassSurface';
import type { useT } from '../../../i18n';
import {
  stripUserAttachmentPlaceholders,
  type ComposerContextMenuState,
  type ModelMenuAnchorState,
  type MsgContextMenuState,
} from './aiAssistantUtils';
import { ModelPlatformIcon } from './ModelPlatformIcon';

interface AiAssistantMenusProps {
  isDark: boolean;
  t: ReturnType<typeof useT>;
  textSubtle: string;
  msgContextMenu: MsgContextMenuState | null;
  setMsgContextMenu: React.Dispatch<React.SetStateAction<MsgContextMenuState | null>>;
  messagesRef: React.MutableRefObject<AiUiMessage[]>;
  handleCopyMessage: (msgId: string, text: string) => Promise<void>;
  handleRegenerate: (assistantMsgId: string) => Promise<void>;
  composerContextMenu: ComposerContextMenuState | null;
  setComposerContextMenu: React.Dispatch<React.SetStateAction<ComposerContextMenuState | null>>;
  inputValueRef: React.MutableRefObject<string>;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  draftDirtyRef: React.MutableRefObject<boolean>;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  canSwitchModel: boolean;
  modelMenuAnchor: ModelMenuAnchorState | null;
  setModelMenuAnchor: React.Dispatch<React.SetStateAction<ModelMenuAnchorState | null>>;
  usableModelConfigs: AiConfigItem[];
  activeModelConfig: AiConfigItem | undefined;
  activeConfigId: string;
  handleSelectModelConfig: (cfg: AiConfigItem) => void;
  onOpenAiSettings: () => void;
}

export const AiAssistantMenus: React.FC<AiAssistantMenusProps> = ({
  isDark,
  t,
  textSubtle,
  msgContextMenu,
  setMsgContextMenu,
  messagesRef,
  handleCopyMessage,
  handleRegenerate,
  composerContextMenu,
  setComposerContextMenu,
  inputValueRef,
  inputRef,
  draftDirtyRef,
  setInput,
  canSwitchModel,
  modelMenuAnchor,
  setModelMenuAnchor,
  usableModelConfigs,
  activeModelConfig,
  activeConfigId,
  handleSelectModelConfig,
  onOpenAiSettings,
}) => {
  return (
    <>
      {msgContextMenu &&
        createPortal(
          <div
            role="menu"
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              left: `${Math.max(12, Math.min(msgContextMenu.x, window.innerWidth - 180))}px`,
              top: `${Math.max(12, Math.min(msgContextMenu.y, window.innerHeight - 108))}px`,
            }}
            className="fixed z-[10140] min-w-[160px] select-none"
          >
            <GlassSurface
              theme={isDark ? 'dark' : 'light'}
              radius={14}
              squircle
              blurPx={24}
              saturate={185}
              surfaceBackground={
                isDark ? 'rgba(44, 44, 46, 0.94)' : 'rgba(242, 242, 247, 0.94)'
              }
              borderColor={
                isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.09)'
              }
              shadow={
                isDark
                  ? '0 18px 36px rgba(0, 0, 0, 0.52)'
                  : '0 14px 32px rgba(15, 23, 42, 0.18)'
              }
              contentClassName={`p-1.5 ${isDark ? 'text-white/92' : 'text-[#1c1c1e]'}`}
            >
            {msgContextMenu.canCopy && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const target = messagesRef.current.find((m) => m.id === msgContextMenu.msgId);
                  setMsgContextMenu(null);
                  if (target?.content) {
                    const textToCopy =
                      target.role === 'user'
                        ? stripUserAttachmentPlaceholders(target.content)
                        : target.content;
                    if (textToCopy) {
                      void handleCopyMessage(target.id, textToCopy);
                    }
                  }
                }}
                className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] font-medium transition cursor-pointer ${
                  isDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.06]'
                }`}
              >
                <Copy className="h-3.5 w-3.5 opacity-75" />
                <span>{t.aiAssistantCopyMessage}</span>
              </button>
            )}
            {msgContextMenu.canRegenerate && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const targetId = msgContextMenu.msgId;
                  setMsgContextMenu(null);
                  void handleRegenerate(targetId);
                }}
                className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] font-medium transition cursor-pointer ${
                  isDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.06]'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5 opacity-75" />
                <span>{t.aiAssistantRegenerate}</span>
              </button>
            )}
            </GlassSurface>
          </div>,
          document.body
        )}
      {composerContextMenu &&
        createPortal(
          <div
            role="menu"
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              left: `${Math.max(12, Math.min(composerContextMenu.x, window.innerWidth - 176))}px`,
              top: `${Math.max(12, Math.min(composerContextMenu.y, window.innerHeight - 216))}px`,
            }}
            className="fixed z-[10140] min-w-[156px] select-none"
          >
            <GlassSurface
              theme={isDark ? 'dark' : 'light'}
              radius={14}
              squircle
              blurPx={24}
              saturate={185}
              surfaceBackground={
                isDark ? 'rgba(44, 44, 46, 0.94)' : 'rgba(242, 242, 247, 0.94)'
              }
              borderColor={
                isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.09)'
              }
              shadow={
                isDark
                  ? '0 18px 36px rgba(0, 0, 0, 0.52)'
                  : '0 14px 32px rgba(15, 23, 42, 0.18)'
              }
              contentClassName={`p-1.5 ${isDark ? 'text-white/92' : 'text-[#1c1c1e]'}`}
            >
            <button
              type="button"
              role="menuitem"
              disabled={!composerContextMenu.hasSelection}
              onClick={() => {
                const { selStart, selEnd } = composerContextMenu;
                setComposerContextMenu(null);
                const selected = inputValueRef.current.slice(selStart, selEnd);
                if (selected) {
                  void navigator.clipboard.writeText(selected).catch(() => undefined);
                }
                inputRef.current?.focus();
              }}
              className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] font-medium transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                isDark ? 'enabled:hover:bg-white/[0.1]' : 'enabled:hover:bg-black/[0.06]'
              }`}
            >
              <Copy className="h-3.5 w-3.5 opacity-75" />
              <span>{t.aiAssistantCopy}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!composerContextMenu.hasSelection}
              onClick={() => {
                const { selStart, selEnd } = composerContextMenu;
                setComposerContextMenu(null);
                const current = inputValueRef.current;
                const selected = current.slice(selStart, selEnd);
                if (!selected) return;
                void navigator.clipboard.writeText(selected).catch(() => undefined);
                const next = current.slice(0, selStart) + current.slice(selEnd);
                draftDirtyRef.current = true;
                setInput(next);
                window.requestAnimationFrame(() => {
                  const el = inputRef.current;
                  if (el) {
                    el.focus();
                    el.setSelectionRange(selStart, selStart);
                  }
                });
              }}
              className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] font-medium transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                isDark ? 'enabled:hover:bg-white/[0.1]' : 'enabled:hover:bg-black/[0.06]'
              }`}
            >
              <Scissors className="h-3.5 w-3.5 opacity-75" />
              <span>{t.aiAssistantCut}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={async () => {
                const { selStart, selEnd } = composerContextMenu;
                setComposerContextMenu(null);
                try {
                  const pasted = await navigator.clipboard.readText();
                  if (!pasted) {
                    inputRef.current?.focus();
                    return;
                  }
                  const current = inputValueRef.current;
                  const next = current.slice(0, selStart) + pasted + current.slice(selEnd);
                  const nextCursor = selStart + pasted.length;
                  draftDirtyRef.current = true;
                  setInput(next);
                  window.requestAnimationFrame(() => {
                    const el = inputRef.current;
                    if (el) {
                      el.focus();
                      el.setSelectionRange(nextCursor, nextCursor);
                    }
                  });
                } catch {
                  inputRef.current?.focus();
                }
              }}
              className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] font-medium transition cursor-pointer ${
                isDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.06]'
              }`}
            >
              <ClipboardPaste className="h-3.5 w-3.5 opacity-75" />
              <span>{t.aiAssistantPaste}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!composerContextMenu.hasText}
              onClick={() => {
                setComposerContextMenu(null);
                const el = inputRef.current;
                if (el) {
                  el.focus();
                  el.select();
                }
              }}
              className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] font-medium transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                isDark ? 'enabled:hover:bg-white/[0.1]' : 'enabled:hover:bg-black/[0.06]'
              }`}
            >
              <CheckCheck className="h-3.5 w-3.5 opacity-75" />
              <span>{t.aiAssistantSelectAll}</span>
            </button>
            <div className={`my-1 h-px ${isDark ? 'bg-white/[0.1]' : 'bg-black/[0.08]'}`} />
            <button
              type="button"
              role="menuitem"
              disabled={!composerContextMenu.hasText}
              onClick={() => {
                setComposerContextMenu(null);
                draftDirtyRef.current = true;
                setInput('');
                void saveAiDraft('');
                inputRef.current?.focus();
              }}
              className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] font-medium transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                isDark
                  ? 'text-[#ff6961] enabled:hover:bg-[#ff453a]/15'
                  : 'text-[#d92d20] enabled:hover:bg-[#ff3b30]/10'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5 opacity-85" />
              <span>{t.aiAssistantClearInput}</span>
            </button>
            </GlassSurface>
          </div>,
          document.body
        )}
      {canSwitchModel &&
        modelMenuAnchor &&
        createPortal(
          <div
            role="menu"
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              left: `${modelMenuAnchor.left}px`,
              bottom: `${modelMenuAnchor.bottom}px`,
            }}
            className="fixed z-[10140] w-[252px] max-w-[calc(100vw-24px)] select-none"
          >
            <GlassSurface
              theme={isDark ? 'dark' : 'light'}
              radius={14}
              squircle
              blurPx={24}
              saturate={185}
              surfaceBackground={
                isDark ? 'rgba(44, 44, 46, 0.94)' : 'rgba(242, 242, 247, 0.94)'
              }
              borderColor={
                isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.09)'
              }
              shadow={
                isDark
                  ? '0 18px 36px rgba(0, 0, 0, 0.52)'
                  : '0 14px 32px rgba(15, 23, 42, 0.18)'
              }
              contentClassName={`p-1.5 ${isDark ? 'text-white/92' : 'text-[#1c1c1e]'}`}
            >
            <div className="max-h-[260px] overflow-y-auto space-y-0.5">
              {usableModelConfigs.map((cfg) => {
                const isActive = cfg.id === (activeModelConfig?.id ?? activeConfigId);
                const displayModel = cfg.model?.trim() || cfg.name;
                return (
                  <button
                    key={cfg.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isActive}
                    onClick={() => handleSelectModelConfig(cfg)}
                    className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left transition cursor-pointer ${
                      isActive
                        ? isDark
                          ? 'bg-white/[0.11] text-white'
                          : 'bg-black/[0.07] text-[#1c1c1e]'
                        : isDark
                        ? 'hover:bg-white/[0.08] text-white/82'
                        : 'hover:bg-black/[0.05] text-[#2c2c2e]'
                    }`}
                  >
                    <ModelPlatformIcon platform={cfg.platform} className="h-4 w-4" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-medium leading-tight">
                        {displayModel}
                      </div>
                      {cfg.name && cfg.name.trim() !== displayModel && (
                        <div className={`truncate text-[11px] leading-tight mt-0.5 ${textSubtle}`}>
                          {cfg.name}
                        </div>
                      )}
                    </div>
                    {isActive && <Check className="h-3.5 w-3.5 shrink-0 opacity-85" />}
                  </button>
                );
              })}
            </div>
            <div className={`my-1 h-px ${isDark ? 'bg-white/[0.1]' : 'bg-black/[0.08]'}`} />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setModelMenuAnchor(null);
                onOpenAiSettings();
              }}
              className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[12.5px] font-medium transition cursor-pointer ${
                isDark ? 'hover:bg-white/[0.1] text-white/85' : 'hover:bg-black/[0.06] text-[#3a3a3c]'
              }`}
            >
              <Settings className="h-3.5 w-3.5 opacity-75" />
              <span>{t.aiAssistantManageModels}</span>
            </button>
            </GlassSurface>
          </div>,
          document.body
        )}
    </>
  );
};
