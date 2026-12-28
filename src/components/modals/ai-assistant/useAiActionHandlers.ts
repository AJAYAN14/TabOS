import { useAppStore } from '../../../store/useAppStore';
import type { useToastStore } from '../../../store/useToastStore';
import type { useT } from '../../../i18n';
import type { AiUiMessage } from '../../../platform/aiSessions';
import {
  executeProposedAction,
  isDeleteProposedAction,
  revertProposedAction,
  type AiActionUndoData,
  type AiProposedAction,
} from '../../../engine/aiTools';
import { requestOptionalPermissions } from '../../../platform/browser';

interface UseAiActionHandlersParams {
  sessionId: string;
  messagesRef: React.MutableRefObject<AiUiMessage[]>;
  setMessages: React.Dispatch<React.SetStateAction<AiUiMessage[]>>;
  persistSession: (
    sid: string,
    nextMessages: AiUiMessage[],
    explicitTitle?: string
  ) => Promise<void>;
  showToast: ReturnType<typeof useToastStore.getState>['showToast'];
  t: ReturnType<typeof useT>;
  onPermissionGrantedContinue?: (msgId: string) => void;
}

export function useAiActionHandlers({
  sessionId,
  messagesRef,
  setMessages,
  persistSession,
  showToast,
  t,
  onPermissionGrantedContinue,
}: UseAiActionHandlersParams) {
  const updateActionInMessage = (msgId: string, nextAction: AiProposedAction) => {
    setMessages((prev) => {
      const next = prev.map((m) =>
        m.id !== msgId
          ? m
          : {
              ...m,
              actions: m.actions?.map((a) => (a.id === nextAction.id ? nextAction : a)),
            }
      );
      void persistSession(sessionId, next);
      return next;
    });
  };

  const handleUndoAction = (msgId: string, actionId: string) => {
    const targetMsg = messagesRef.current.find((m) => m.id === msgId);
    const targetAction = targetMsg?.actions?.find((a) => a.id === actionId);
    if (!targetAction || targetAction.status !== 'confirmed' || !targetAction.undoData) return;

    const result = revertProposedAction(targetAction.undoData, useAppStore.getState());
    if (!result.ok) {
      showToast({ message: result.error || t.aiAssistantFailed, variant: 'error' });
      return;
    }

    updateActionInMessage(msgId, { ...targetAction, status: 'reverted', undoData: undefined });
    showToast({ message: t.aiAssistantToastReverted, variant: 'default' });
  };

  const handleConfirmAction = (msgId: string, actionId: string) => {
    const targetMsg = messagesRef.current.find((m) => m.id === msgId);
    const targetAction = targetMsg?.actions?.find((a) => a.id === actionId);
    if (!targetAction || targetAction.status !== 'pending') return;

    if (targetAction.kind === 'request_browser_permission') {
      const perm = targetAction.payload.permission;
      void requestOptionalPermissions([perm]).then((granted) => {
        if (!granted) {
          showToast({
            message: t.aiAssistantPermissionDenied,
            variant: 'error',
          });
          return;
        }
        const isLatestMsg =
          messagesRef.current[messagesRef.current.length - 1]?.id === msgId;
        updateActionInMessage(msgId, {
          ...targetAction,
          status: 'confirmed',
          errorMessage: undefined,
        });
        if (isLatestMsg && onPermissionGrantedContinue) {
          onPermissionGrantedContinue(msgId);
        } else {
          showToast({
            message: t.aiAssistantPermissionGranted,
            variant: 'success',
          });
        }
      });
      return;
    }

    const result = executeProposedAction(
      targetAction,
      useAppStore.getState(),
      useAppStore.getState
    );
    const nextStatus: AiProposedAction = result.ok
      ? {
          ...targetAction,
          status: 'confirmed',
          undoData: result.undoData,
          errorMessage: undefined,
        }
      : { ...targetAction, status: 'failed', errorMessage: result.error };

    updateActionInMessage(msgId, nextStatus);
    if (result.ok) {
      const isDelete = isDeleteProposedAction(targetAction);
      showToast({
        message: isDelete ? t.aiAssistantToastDeleted : t.aiAssistantToastAdded,
        variant: 'success',
        undoLabel: result.undoData ? t.aiAssistantUndo : undefined,
        onUndo: result.undoData ? () => handleUndoAction(msgId, actionId) : undefined,
      });
    }
  };

  const handleCancelAction = (msgId: string, actionId: string) => {
    const targetMsg = messagesRef.current.find((m) => m.id === msgId);
    const targetAction = targetMsg?.actions?.find((a) => a.id === actionId);
    if (!targetAction || targetAction.status !== 'pending') return;
    updateActionInMessage(msgId, { ...targetAction, status: 'cancelled' });
  };

  const handleConfirmAllInMessage = (msgId: string) => {
    const targetMsg = messagesRef.current.find((m) => m.id === msgId);
    if (!targetMsg?.actions?.length) return;
    let successCount = 0;
    let deleteCount = 0;
    const undoEntries: Array<{ actionId: string; undoData: AiActionUndoData }> = [];

    const updatedActions = targetMsg.actions.map((act): AiProposedAction => {
      if (act.status !== 'pending') return act;
      if (act.kind === 'request_browser_permission') return act;
      const res = executeProposedAction(act, useAppStore.getState(), useAppStore.getState);
      if (res.ok) {
        successCount += 1;
        if (isDeleteProposedAction(act)) deleteCount += 1;
        if (res.undoData) {
          undoEntries.push({ actionId: act.id, undoData: res.undoData });
        }
        return {
          ...act,
          status: 'confirmed',
          undoData: res.undoData,
          errorMessage: undefined,
        };
      }
      return { ...act, status: 'failed', errorMessage: res.error };
    });

    setMessages((prev) => {
      const next = prev.map((m) => (m.id === msgId ? { ...m, actions: updatedActions } : m));
      void persistSession(sessionId, next);
      return next;
    });

    if (successCount > 0) {
      const baseMsg =
        deleteCount === successCount ? t.aiAssistantToastDeleted : t.aiAssistantToastAdded;
      showToast({
        message: `${baseMsg} (${successCount})`,
        variant: 'success',
        undoLabel: undoEntries.length > 0 ? t.aiAssistantUndo : undefined,
        onUndo:
          undoEntries.length > 0
            ? () => {
                const revertedIds = new Set<string>();
                for (let i = undoEntries.length - 1; i >= 0; i -= 1) {
                  const entry = undoEntries[i];
                  const res = revertProposedAction(entry.undoData, useAppStore.getState());
                  if (res.ok) revertedIds.add(entry.actionId);
                }
                if (revertedIds.size > 0) {
                  setMessages((prev) => {
                    const next = prev.map((m) =>
                      m.id !== msgId
                        ? m
                        : {
                            ...m,
                            actions: m.actions?.map((a) =>
                              revertedIds.has(a.id)
                                ? { ...a, status: 'reverted' as const, undoData: undefined }
                                : a
                            ),
                          }
                    );
                    void persistSession(sessionId, next);
                    return next;
                  });
                  showToast({ message: t.aiAssistantToastReverted, variant: 'default' });
                }
              }
            : undefined,
      });
    }
  };

  return {
    updateActionInMessage,
    handleUndoAction,
    handleConfirmAction,
    handleCancelAction,
    handleConfirmAllInMessage,
  };
}
