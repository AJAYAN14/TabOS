import { useCallback, useEffect, useRef, useState } from 'react';
import type { AiConfigItem, AiSettings } from '../../../types';
import type { AiPendingAttachment } from '../../../platform/aiAttachments';
import { GENIE_DISMISS_TRANSIENTS_EVENT } from '../../../hooks/motion/useGenieWindowManager';
import type {
  ComposerContextMenuState,
  ModelMenuAnchorState,
  MsgContextMenuState,
} from './aiAssistantUtils';

interface UseAiMenusAndClipboardParams {
  open: boolean;
  minimized?: boolean;
  canSwitchModel: boolean;
  modelConfigs: AiConfigItem[];
  updateAiSettings: (patch: Partial<AiSettings>) => void;
  setPendingAttachments: React.Dispatch<React.SetStateAction<AiPendingAttachment[]>>;
  setSessionAttachmentsByMsgId: React.Dispatch<
    React.SetStateAction<Record<string, AiPendingAttachment[]>>
  >;
}

export function useAiMenusAndClipboard({
  open,
  minimized = false,
  canSwitchModel,
  modelConfigs,
  updateAiSettings,
  setPendingAttachments,
  setSessionAttachmentsByMsgId,
}: UseAiMenusAndClipboardParams) {
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [msgContextMenu, setMsgContextMenu] = useState<MsgContextMenuState | null>(null);
  const [composerContextMenu, setComposerContextMenu] =
    useState<ComposerContextMenuState | null>(null);
  const [modelMenuAnchor, setModelMenuAnchor] = useState<ModelMenuAnchorState | null>(null);
  const modelMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const minimizedRef = useRef(minimized);
  minimizedRef.current = minimized;

  const handleSelectModelConfig = useCallback(
    (cfg: AiConfigItem) => {
      setModelMenuAnchor(null);
      updateAiSettings({
        configs: modelConfigs,
        activeConfigId: cfg.id,
        platform: cfg.platform,
        baseUrl: cfg.baseUrl,
        apiKey: cfg.apiKey,
        model: cfg.model,
      });
    },
    [modelConfigs, updateAiSettings]
  );

  useEffect(() => {
    if (!open || !canSwitchModel) {
      setModelMenuAnchor(null);
    }
    if (!open) {
      setMsgContextMenu(null);
      setComposerContextMenu(null);
      if (!minimizedRef.current) {
        setPendingAttachments([]);
        setSessionAttachmentsByMsgId({});
      }
    }
  }, [canSwitchModel, open, setPendingAttachments, setSessionAttachmentsByMsgId]);

  useEffect(() => {
    if (!msgContextMenu && !composerContextMenu && !modelMenuAnchor) return;
    const closeMenu = () => {
      setMsgContextMenu(null);
      setComposerContextMenu(null);
      setModelMenuAnchor(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeMenu();
      }
    };
    window.addEventListener('mousedown', closeMenu);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, closeMenu);
    return () => {
      window.removeEventListener('mousedown', closeMenu);
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, closeMenu);
    };
  }, [msgContextMenu, composerContextMenu, modelMenuAnchor]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyMessage = useCallback(async (msgId: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(msgId);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedMsgId((prev) => (prev === msgId ? null : prev));
      }, 1600);
    } catch {
      setCopiedMsgId(null);
    }
  }, []);

  const handleToggleModelMenu = useCallback(() => {
    if (modelMenuAnchor) {
      setModelMenuAnchor(null);
      return;
    }
    const rect = modelMenuBtnRef.current?.getBoundingClientRect();
    if (!rect) return;
    setMsgContextMenu(null);
    setComposerContextMenu(null);
    setModelMenuAnchor({
      left: Math.max(12, Math.min(rect.left, window.innerWidth - 264)),
      bottom: Math.max(12, window.innerHeight - rect.top + 8),
    });
  }, [modelMenuAnchor]);

  const handleOpenComposerContextMenu = useCallback((menu: ComposerContextMenuState) => {
    setMsgContextMenu(null);
    setComposerContextMenu(menu);
  }, []);

  return {
    copiedMsgId,
    msgContextMenu,
    setMsgContextMenu,
    composerContextMenu,
    setComposerContextMenu,
    modelMenuAnchor,
    setModelMenuAnchor,
    modelMenuBtnRef,
    handleSelectModelConfig,
    handleCopyMessage,
    handleToggleModelMenu,
    handleOpenComposerContextMenu,
  };
}
