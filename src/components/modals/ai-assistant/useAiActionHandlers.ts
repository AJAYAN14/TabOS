import { useRef, useState } from 'react';
import { useAppStore } from '../../../store/useAppStore';
import type { useToastStore } from '../../../store/useToastStore';
import type { useT } from '../../../i18n';
import type { AiUiMessage } from '../../../platform/aiSessions';
import {
  collectWeatherWidgets,
  executeProposedAction,
  isDeleteProposedAction,
  revertProposedAction,
  type AiActionUndoData,
  type AiProposedAction,
} from '../../../engine/aiTools';
import {
  getStandaloneCalculatorData,
  updateStandaloneCalculatorData,
} from '../../../engine/calculatorCommands';

function getActionStoreDeps() {
  return {
    ...useAppStore.getState(),
    standaloneCalculatorData: getStandaloneCalculatorData(),
    updateStandaloneCalculator: updateStandaloneCalculatorData,
  };
}
import { pickWeatherCredentials } from '../../../engine/ai-tools/weatherHelpers';
import { fetchWeatherSnapshot } from '../../../platform/weather';
import { fetchAndParseCalendarFeed } from '../../../platform/calendarFeed';
import { normalizeSubscriptionUrl } from '../../../engine/calendar';
import { requestOptionalPermissions } from '../../../platform/browser';
import {
  archiveMailMessages,
  batchRestoreMailMessages,
  batchTrashMailMessages,
  blockGmailSenders,
  createMailDraft,
  deleteGmailSenderFilter,
  deleteMailDraft,
  forwardMailMessage,
  markMailMessageSpam,
  markMailMessagesRead,
  moveMailMessage,
  restoreMailMessage,
  sendMailReply,
  sendNewMail,
  starMailMessage,
  trashMailMessage,
  unarchiveMailMessages,
  undoMoveMailMessage,
  unsubscribeMailTargets,
} from '../../../platform/mail/service';
import type { MailAttachmentInput } from '../../../platform/mail/types';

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
  const inFlightActionIdsRef = useRef<Set<string>>(new Set());
  const [pendingActionIds, setPendingActionIds] = useState<Set<string>>(() => new Set());

  const markActionBusy = (actionId: string) => {
    inFlightActionIdsRef.current.add(actionId);
    setPendingActionIds((prev) => {
      if (prev.has(actionId)) return prev;
      const next = new Set(prev);
      next.add(actionId);
      return next;
    });
  };

  const unmarkActionBusy = (actionId: string) => {
    inFlightActionIdsRef.current.delete(actionId);
    setPendingActionIds((prev) => {
      if (!prev.has(actionId)) return prev;
      const next = new Set(prev);
      next.delete(actionId);
      return next;
    });
  };

  const updateActionInMessage = (msgId: string, nextAction: AiProposedAction) => {
    const nextSnapshot = messagesRef.current.map((m) =>
      m.id !== msgId
        ? m
        : {
            ...m,
            actions: m.actions?.map((a) => (a.id === nextAction.id ? nextAction : a)),
          }
    );
    messagesRef.current = nextSnapshot;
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

    if (targetAction.undoData.type === 'restore_trashed_email') {
      const undo = targetAction.undoData;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void restoreMailMessage(
        undo.provider,
        undo.messageId,
        useAppStore.getState().settings.mail,
        undo.previousFolderId
      )
        .then(() => {
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'reverted',
            undoData: undefined,
          });
          showToast({ message: t.aiAssistantToastReverted, variant: 'default' });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          showToast({
            message: t.aiAssistantMailRestoreFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.undoData.type === 'revert_mark_emails_read') {
      const undo = targetAction.undoData;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      const toRead = undo.items.filter((i) => !i.unread);
      const toUnread = undo.items.filter((i) => i.unread);
      const mailSettings = useAppStore.getState().settings.mail;
      void Promise.all([
        toRead.length > 0
          ? markMailMessagesRead({ items: toRead, read: true }, mailSettings)
          : Promise.resolve({ updated: [], failed: [], read: true, updatedAt: Date.now() }),
        toUnread.length > 0
          ? markMailMessagesRead({ items: toUnread, read: false }, mailSettings)
          : Promise.resolve({ updated: [], failed: [], read: false, updatedAt: Date.now() }),
      ])
        .then(([r1, r2]) => {
          const successCount = r1.updated.length + r2.updated.length;
          const failedCount = r1.failed.length + r2.failed.length;
          if (failedCount > 0 && successCount === 0) {
            throw new Error(r1.failed[0]?.error || r2.failed[0]?.error || 'Undo failed');
          }
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'reverted',
            undoData: undefined,
          });
          showToast({
            message:
              failedCount > 0
                ? t.aiAssistantToastMailBatchPartial
                    .replace('{success}', String(successCount))
                    .replace('{failed}', String(failedCount))
                : t.aiAssistantToastReverted,
            variant: 'default',
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          showToast({
            message: t.aiAssistantMailRestoreFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.undoData.type === 'restore_batch_trashed_emails') {
      const undo = targetAction.undoData;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void batchRestoreMailMessages(undo.items, useAppStore.getState().settings.mail)
        .then((res) => {
          if (res.restored.length === 0 && res.failed.length > 0) {
            throw new Error(res.failed[0]?.error || 'Restore failed');
          }
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'reverted',
            undoData: undefined,
          });
          showToast({
            message:
              res.failed.length > 0
                ? t.aiAssistantToastMailBatchPartial
                    .replace('{success}', String(res.restored.length))
                    .replace('{failed}', String(res.failed.length))
                : t.aiAssistantToastReverted,
            variant: 'default',
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          showToast({
            message: t.aiAssistantMailRestoreFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.undoData.type === 'restore_archived_emails') {
      const undo = targetAction.undoData;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void unarchiveMailMessages(undo.items, useAppStore.getState().settings.mail)
        .then((res) => {
          if (res.restored.length === 0 && res.failed.length > 0) {
            throw new Error(res.failed[0]?.error || 'Unarchive failed');
          }
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'reverted',
            undoData: undefined,
          });
          showToast({
            message:
              res.failed.length > 0
                ? t.aiAssistantToastMailBatchPartial
                    .replace('{success}', String(res.restored.length))
                    .replace('{failed}', String(res.failed.length))
                : t.aiAssistantToastReverted,
            variant: 'default',
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          showToast({
            message: t.aiAssistantMailRestoreFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.undoData.type === 'revert_star_email') {
      const undo = targetAction.undoData;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void starMailMessage(
        {
          provider: undo.provider,
          messageId: undo.messageId,
          starred: undo.starred,
        },
        useAppStore.getState().settings.mail
      )
        .then(() => {
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'reverted',
            undoData: undefined,
          });
          showToast({ message: t.aiAssistantToastReverted, variant: 'default' });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          showToast({
            message: t.aiAssistantMailRestoreFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.undoData.type === 'revert_restored_email') {
      const undo = targetAction.undoData;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void trashMailMessage(
        undo.provider,
        undo.messageId,
        useAppStore.getState().settings.mail
      )
        .then(() => {
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'reverted',
            undoData: undefined,
          });
          showToast({ message: t.aiAssistantToastReverted, variant: 'default' });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          showToast({
            message: t.aiAssistantMailRestoreFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.undoData.type === 'delete_created_draft') {
      const undo = targetAction.undoData;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void deleteMailDraft(
        undo.provider,
        undo.draftId,
        useAppStore.getState().settings.mail
      )
        .then(() => {
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'reverted',
            undoData: undefined,
          });
          showToast({ message: t.aiAssistantToastReverted, variant: 'default' });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          showToast({
            message: t.aiAssistantMailRestoreFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.undoData.type === 'revert_spam_email') {
      const undo = targetAction.undoData;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void markMailMessageSpam(
        {
          provider: undo.provider,
          messageId: undo.messageId,
          spam: undo.spam,
          previousFolderId: undo.previousFolderId,
        },
        useAppStore.getState().settings.mail
      )
        .then(() => {
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'reverted',
            undoData: undefined,
          });
          showToast({ message: t.aiAssistantToastReverted, variant: 'default' });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          showToast({
            message: t.aiAssistantMailRestoreFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.undoData.type === 'revert_move_email') {
      const undo = targetAction.undoData;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void undoMoveMailMessage(
        {
          provider: undo.provider,
          messageId: undo.messageId,
          folderId: undo.folderId,
          previousFolderId: undo.previousFolderId,
          previousLabelIds: undo.previousLabelIds,
        },
        useAppStore.getState().settings.mail
      )
        .then(() => {
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'reverted',
            undoData: undefined,
          });
          showToast({ message: t.aiAssistantToastReverted, variant: 'default' });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          showToast({
            message: t.aiAssistantMailRestoreFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.undoData.type === 'delete_created_gmail_filters') {
      const undo = targetAction.undoData;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      const mailSettings = useAppStore.getState().settings.mail;
      void Promise.allSettled(
        undo.filterIds.map((filterId) => deleteGmailSenderFilter(filterId, mailSettings))
      )
        .then((results) => {
          const failed = results.find((r) => r.status === 'rejected');
          if (failed && failed.status === 'rejected') {
            const msg =
              failed.reason instanceof Error ? failed.reason.message : String(failed.reason);
            showToast({
              message: t.aiAssistantMailRestoreFailed.replace('{msg}', msg),
              variant: 'error',
            });
            return;
          }
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'reverted',
            undoData: undefined,
          });
          showToast({ message: t.aiAssistantToastReverted, variant: 'default' });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    const result = revertProposedAction(
      targetAction.undoData,
      getActionStoreDeps(),
      getActionStoreDeps
    );
    if (!result.ok) {
      showToast({ message: result.error || t.aiAssistantFailed, variant: 'error' });
      return;
    }

    updateActionInMessage(msgId, { ...targetAction, status: 'reverted', undoData: undefined });
    showToast({ message: t.aiAssistantToastReverted, variant: 'default' });
  };

  const handleConfirmAction = (
    msgId: string,
    actionId: string,
    attachments?: MailAttachmentInput[]
  ) => {
    const targetMsg = messagesRef.current.find((m) => m.id === msgId);
    const targetAction = targetMsg?.actions?.find((a) => a.id === actionId);
    if (!targetAction || targetAction.status !== 'pending') return;

    if (targetAction.kind === 'request_browser_permission') {
      const perms =
        targetAction.payload.permissions && targetAction.payload.permissions.length > 0
          ? targetAction.payload.permissions
          : [targetAction.payload.permission];
      void requestOptionalPermissions(perms).then((granted) => {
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

    if (targetAction.kind === 'reply_email') {
      const trimmedBody = targetAction.payload.body.trim();
      if (!trimmedBody) return;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void sendMailReply(
        {
          provider: targetAction.payload.provider,
          messageId: targetAction.payload.messageId,
          to: targetAction.payload.to || undefined,
          cc: targetAction.payload.cc || undefined,
          bcc: targetAction.payload.bcc || undefined,
          replyAll: targetAction.payload.replyAll,
          subject: targetAction.payload.subject || undefined,
          body: trimmedBody,
          ...(attachments?.length ? { attachments } : {}),
        },
        useAppStore.getState().settings.mail
      )
        .then(() => {
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'confirmed',
            undoData: undefined,
            errorMessage: undefined,
          });
          showToast({
            message: t.aiAssistantToastMailSent,
            variant: 'success',
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({
            message: t.aiAssistantMailSendFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'trash_email') {
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void trashMailMessage(
        targetAction.payload.provider,
        targetAction.payload.messageId,
        useAppStore.getState().settings.mail
      )
        .then((res) => {
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'confirmed',
            undoData: {
              type: 'restore_trashed_email',
              provider: res.provider,
              messageId: res.messageId,
              ...(res.previousFolderId ? { previousFolderId: res.previousFolderId } : {}),
            },
            errorMessage: undefined,
          });
          showToast({
            message: t.aiAssistantToastMailTrashed,
            variant: 'success',
            undoLabel: t.aiAssistantUndo,
            onUndo: () => handleUndoAction(msgId, actionId),
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({
            message: t.aiAssistantMailTrashFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'mark_emails_read') {
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void markMailMessagesRead(
        {
          provider: targetAction.payload.provider,
          items: targetAction.payload.items,
          read: targetAction.payload.read,
          markAllUnread: targetAction.payload.markAllUnread,
        },
        useAppStore.getState().settings.mail
      )
        .then((res) => {
          if (res.updated.length === 0 && res.failed.length > 0) {
            throw new Error(res.failed[0]?.error || 'Mark read failed');
          }
          const undoData: AiActionUndoData | undefined =
            res.updated.length > 0
              ? {
                  type: 'revert_mark_emails_read',
                  items: res.updated.map((u) => ({
                    provider: u.provider,
                    messageId: u.messageId,
                    unread: u.previousUnread,
                  })),
                }
              : undefined;
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'confirmed',
            undoData,
            errorMessage: undefined,
          });
          showToast({
            message:
              res.failed.length > 0
                ? t.aiAssistantToastMailBatchPartial
                    .replace('{success}', String(res.updated.length))
                    .replace('{failed}', String(res.failed.length))
                : t.aiAssistantToastMailMarkedRead.replace('{count}', String(res.updated.length)),
            variant: 'success',
            undoLabel: undoData ? t.aiAssistantUndo : undefined,
            onUndo: undoData ? () => handleUndoAction(msgId, actionId) : undefined,
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({
            message: t.aiAssistantMailActionFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'batch_trash_emails') {
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void batchTrashMailMessages(targetAction.payload.items, useAppStore.getState().settings.mail)
        .then((res) => {
          if (res.trashed.length === 0 && res.failed.length > 0) {
            throw new Error(res.failed[0]?.error || 'Batch trash failed');
          }
          const undoData: AiActionUndoData | undefined =
            res.trashed.length > 0
              ? {
                  type: 'restore_batch_trashed_emails',
                  items: res.trashed.map((item) => ({
                    provider: item.provider,
                    messageId: item.messageId,
                    ...(item.previousFolderId ? { previousFolderId: item.previousFolderId } : {}),
                  })),
                }
              : undefined;
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'confirmed',
            undoData,
            errorMessage: undefined,
          });
          showToast({
            message:
              res.failed.length > 0
                ? t.aiAssistantToastMailBatchPartial
                    .replace('{success}', String(res.trashed.length))
                    .replace('{failed}', String(res.failed.length))
                : t.aiAssistantToastMailBatchTrashed.replace('{count}', String(res.trashed.length)),
            variant: 'success',
            undoLabel: undoData ? t.aiAssistantUndo : undefined,
            onUndo: undoData ? () => handleUndoAction(msgId, actionId) : undefined,
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({
            message: t.aiAssistantMailTrashFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'send_email') {
      const trimmedTo = targetAction.payload.to.trim();
      const trimmedBody = targetAction.payload.body.trim();
      if (!trimmedTo || !trimmedBody) return;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void sendNewMail(
        {
          provider: targetAction.payload.provider,
          to: trimmedTo,
          cc: targetAction.payload.cc || undefined,
          bcc: targetAction.payload.bcc || undefined,
          subject: targetAction.payload.subject.trim(),
          body: trimmedBody,
          ...(attachments?.length ? { attachments } : {}),
        },
        useAppStore.getState().settings.mail
      )
        .then(() => {
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'confirmed',
            undoData: undefined,
            errorMessage: undefined,
          });
          showToast({
            message: t.aiAssistantToastMailSentNew,
            variant: 'success',
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({
            message: t.aiAssistantMailSendFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'archive_emails') {
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void archiveMailMessages(targetAction.payload.items, useAppStore.getState().settings.mail)
        .then((res) => {
          if (res.archived.length === 0 && res.failed.length > 0) {
            throw new Error(res.failed[0]?.error || 'Archive failed');
          }
          const undoData: AiActionUndoData | undefined =
            res.archived.length > 0
              ? {
                  type: 'restore_archived_emails',
                  items: res.archived.map((item) => ({
                    provider: item.provider,
                    messageId: item.messageId,
                    ...(item.previousFolderId ? { previousFolderId: item.previousFolderId } : {}),
                  })),
                }
              : undefined;
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'confirmed',
            undoData,
            errorMessage: undefined,
          });
          showToast({
            message:
              res.failed.length > 0
                ? t.aiAssistantToastMailBatchPartial
                    .replace('{success}', String(res.archived.length))
                    .replace('{failed}', String(res.failed.length))
                : t.aiAssistantToastMailArchived.replace('{count}', String(res.archived.length)),
            variant: 'success',
            undoLabel: undoData ? t.aiAssistantUndo : undefined,
            onUndo: undoData ? () => handleUndoAction(msgId, actionId) : undefined,
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({
            message: t.aiAssistantMailActionFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'star_email') {
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void starMailMessage(
        {
          provider: targetAction.payload.provider,
          messageId: targetAction.payload.messageId,
          starred: targetAction.payload.starred,
        },
        useAppStore.getState().settings.mail
      )
        .then((res) => {
          const undoData: AiActionUndoData = {
            type: 'revert_star_email',
            provider: res.provider,
            messageId: res.messageId,
            starred:
              typeof res.previousStarred === 'boolean' ? res.previousStarred : !res.starred,
          };
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'confirmed',
            undoData,
            errorMessage: undefined,
          });
          showToast({
            message: t.aiAssistantToastMailStarred,
            variant: 'success',
            undoLabel: t.aiAssistantUndo,
            onUndo: () => handleUndoAction(msgId, actionId),
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({
            message: t.aiAssistantMailActionFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'restore_email') {
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void restoreMailMessage(
        targetAction.payload.provider,
        targetAction.payload.messageId,
        useAppStore.getState().settings.mail
      )
        .then((res) => {
          const undoData: AiActionUndoData = {
            type: 'revert_restored_email',
            provider: res.provider,
            messageId: res.messageId,
          };
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'confirmed',
            undoData,
            errorMessage: undefined,
          });
          showToast({
            message: t.aiAssistantToastMailRestored,
            variant: 'success',
            undoLabel: t.aiAssistantUndo,
            onUndo: () => handleUndoAction(msgId, actionId),
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({
            message: t.aiAssistantMailRestoreFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'create_draft') {
      const trimmedBody = targetAction.payload.body.trim();
      if (!trimmedBody) return;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void createMailDraft(
        {
          provider: targetAction.payload.provider,
          to: targetAction.payload.to.trim() || undefined,
          cc: targetAction.payload.cc?.trim() || undefined,
          bcc: targetAction.payload.bcc?.trim() || undefined,
          subject: targetAction.payload.subject.trim(),
          body: trimmedBody,
          ...(attachments?.length ? { attachments } : {}),
        },
        useAppStore.getState().settings.mail
      )
        .then((res) => {
          const undoData: AiActionUndoData = {
            type: 'delete_created_draft',
            provider: res.provider,
            draftId: res.draftId,
          };
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'confirmed',
            undoData,
            errorMessage: undefined,
          });
          showToast({
            message: t.aiAssistantToastMailDraftCreated,
            variant: 'success',
            undoLabel: t.aiAssistantUndo,
            onUndo: () => handleUndoAction(msgId, actionId),
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({
            message: t.aiAssistantMailActionFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'forward_email') {
      const trimmedTo = targetAction.payload.to.trim();
      if (!trimmedTo) return;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void forwardMailMessage(
        {
          provider: targetAction.payload.provider,
          messageId: targetAction.payload.messageId,
          to: trimmedTo,
          cc: targetAction.payload.cc?.trim() || undefined,
          comment: targetAction.payload.comment.trim() || undefined,
          ...(attachments?.length ? { attachments } : {}),
        },
        useAppStore.getState().settings.mail
      )
        .then(() => {
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'confirmed',
            undoData: undefined,
            errorMessage: undefined,
          });
          showToast({
            message: t.aiAssistantToastMailForwarded,
            variant: 'success',
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({
            message: t.aiAssistantMailSendFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'mark_spam') {
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void markMailMessageSpam(
        {
          provider: targetAction.payload.provider,
          messageId: targetAction.payload.messageId,
          spam: targetAction.payload.spam,
        },
        useAppStore.getState().settings.mail
      )
        .then((res) => {
          const undoData: AiActionUndoData = {
            type: 'revert_spam_email',
            provider: res.provider,
            messageId: res.messageId,
            spam: !res.spam,
            ...(res.previousFolderId ? { previousFolderId: res.previousFolderId } : {}),
          };
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'confirmed',
            undoData,
            errorMessage: undefined,
          });
          showToast({
            message: t.aiAssistantToastMailSpamUpdated,
            variant: 'success',
            undoLabel: t.aiAssistantUndo,
            onUndo: () => handleUndoAction(msgId, actionId),
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({
            message: t.aiAssistantMailActionFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'move_email') {
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void moveMailMessage(
        {
          provider: targetAction.payload.provider,
          messageId: targetAction.payload.messageId,
          folderId: targetAction.payload.folderId,
        },
        useAppStore.getState().settings.mail
      )
        .then((res) => {
          const undoData: AiActionUndoData = {
            type: 'revert_move_email',
            provider: res.provider,
            messageId: res.messageId,
            folderId: res.folderId,
            ...(res.previousFolderId ? { previousFolderId: res.previousFolderId } : {}),
            ...(res.previousLabelIds ? { previousLabelIds: res.previousLabelIds } : {}),
          };
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'confirmed',
            undoData,
            errorMessage: undefined,
          });
          showToast({
            message: t.aiAssistantToastMailMoved,
            variant: 'success',
            undoLabel: t.aiAssistantUndo,
            onUndo: () => handleUndoAction(msgId, actionId),
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({
            message: t.aiAssistantMailActionFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'block_sender') {
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);
      void blockGmailSenders(
        targetAction.payload.senders,
        targetAction.payload.mode,
        useAppStore.getState().settings.mail
      )
        .then((res) => {
          if (res.created.length === 0 && res.failed.length > 0) {
            const errMsg = res.failed.map((f) => `${f.sender}: ${f.error}`).join('; ');
            updateActionInMessage(msgId, {
              ...targetAction,
              status: 'failed',
              errorMessage: errMsg,
            });
            showToast({
              message: t.aiAssistantMailActionFailed.replace('{msg}', errMsg),
              variant: 'error',
            });
            return;
          }
          const createdIds = res.created.map((c) => c.filterId);
          const undoData: AiActionUndoData | undefined =
            createdIds.length > 0
              ? { type: 'delete_created_gmail_filters', filterIds: createdIds }
              : undefined;
          const partialErr =
            res.failed.length > 0
              ? res.failed.map((f) => `${f.sender}: ${f.error}`).join('; ')
              : undefined;
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'confirmed',
            undoData,
            errorMessage: partialErr,
          });
          if (createdIds.length > 0) {
            showToast({
              message: t.aiAssistantToastMailBlocked.replace(
                '{count}',
                String(createdIds.length)
              ),
              variant: 'success',
              undoLabel: t.aiAssistantUndo,
              onUndo: () => handleUndoAction(msgId, actionId),
            });
          } else {
            showToast({
              message: t.aiAssistantToastMailBlockedAllSkipped,
              variant: 'default',
            });
          }
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({
            message: t.aiAssistantMailActionFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'unsubscribe_email') {
      const selectedItems = targetAction.payload.items.filter(
        (item) =>
          item.selected && (item.method === 'one_click' || item.method === 'mailto')
      );
      if (selectedItems.length === 0) return;
      if (inFlightActionIdsRef.current.has(actionId)) return;
      markActionBusy(actionId);

      const keyFor = (item: (typeof selectedItems)[number]) =>
        item.messageId || item.httpsUrl || item.mailtoAddress || item.from || 'unknown';

      void unsubscribeMailTargets(
        selectedItems.map((item) => ({
          provider: item.provider,
          messageId: item.messageId,
          from: item.from,
          subject: item.subject,
          method: item.method,
          httpsUrl: item.httpsUrl,
          mailtoAddress: item.mailtoAddress,
          mailtoSubject: item.mailtoSubject,
          mailtoBody: item.mailtoBody,
        })),
        useAppStore.getState().settings.mail
      )
        .then((results) => {
          const byKey = new Map(results.map((r) => [r.key, r]));
          const nextItems = targetAction.payload.items.map((item) => {
            if (!item.selected || (item.method !== 'one_click' && item.method !== 'mailto')) {
              return item;
            }
            const res = byKey.get(keyFor(item));
            if (!res) return item;
            return {
              ...item,
              resultStatus: (res.ok ? 'ok' : 'failed') as 'ok' | 'failed',
              ...(res.fallbackOpenUrl ? { fallbackOpenUrl: res.fallbackOpenUrl } : {}),
              errorMessage: res.error,
            };
          });
          const successCount = results.filter((r) => r.ok).length;
          const failedCount = results.length - successCount;
          updateActionInMessage(msgId, {
            ...targetAction,
            status: successCount > 0 ? 'confirmed' : 'failed',
            payload: { items: nextItems },
            errorMessage:
              failedCount > 0
                ? t.aiAssistantToastMailBatchPartial
                    .replace('{success}', String(successCount))
                    .replace('{failed}', String(failedCount))
                : undefined,
          });
          showToast({
            message: t.aiAssistantToastMailUnsubDone
              .replace('{success}', String(successCount))
              .replace('{failed}', String(failedCount)),
            variant: failedCount === 0 ? 'success' : successCount > 0 ? 'default' : 'error',
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({
            message: t.aiAssistantMailActionFailed.replace('{msg}', msg),
            variant: 'error',
          });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'subscribe_calendar') {
      if (inFlightActionIdsRef.current.has(actionId)) return;
      const normalizedUrl = normalizeSubscriptionUrl(targetAction.payload.url);
      if (!normalizedUrl) {
        updateActionInMessage(msgId, {
          ...targetAction,
          status: 'failed',
          errorMessage: t.calendarSubscriptionInvalidUrl,
        });
        return;
      }
      const latestState = useAppStore.getState();
      const duplicate = latestState.calendars.find(
        (c) => c.isSubscription && c.subscriptionUrl === normalizedUrl
      );
      if (duplicate) {
        updateActionInMessage(msgId, {
          ...targetAction,
          status: 'failed',
          errorMessage: t.aiAssistantCalendarSubDuplicate,
        });
        showToast({
          message: t.aiAssistantCalendarSubDuplicate,
          variant: 'error',
        });
        return;
      }

      markActionBusy(actionId);
      const pendingCalId = `sub_tmp_${Date.now()}`;
      void fetchAndParseCalendarFeed(normalizedUrl, pendingCalId, {
        requestPermissionIfNeeded: true,
      })
        .then((res) => {
          if (!res.ok) {
            const msg =
              res.errorCode === 'invalid_url'
                ? t.calendarSubscriptionInvalidUrl
                : res.errorCode === 'permission_denied'
                ? t.calendarSubscriptionPermissionDenied
                : res.errorCode === 'not_ics'
                ? t.calendarSubscriptionNotIcs
                : t.calendarSubscriptionCorsError;
            updateActionInMessage(msgId, {
              ...targetAction,
              status: 'failed',
              errorMessage: msg,
            });
            showToast({ message: msg, variant: 'error' });
            return;
          }

          const storeNow = useAppStore.getState();
          const finalName = targetAction.payload.name.trim() || res.suggestedName;
          const newCalId = storeNow.addCalendar(finalName, targetAction.payload.color);
          if (!newCalId) {
            updateActionInMessage(msgId, {
              ...targetAction,
              status: 'failed',
              errorMessage: t.calendarImportEmpty,
            });
            return;
          }
          storeNow.updateCalendar(newCalId, {
            isSubscription: true,
            subscriptionUrl: res.url,
            lastSyncedAt: Date.now(),
          });
          let importedCount = 0;
          if (res.events.length > 0) {
            importedCount = storeNow.importCalendarEvents(
              res.events.map((ev) => ({ ...ev, calendarId: newCalId }))
            );
          }
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'confirmed',
            payload: { ...targetAction.payload, url: res.url, name: finalName },
            undoData: { type: 'remove_created_calendar', id: newCalId },
            errorMessage: undefined,
          });
          showToast({
            message: `${t.aiAssistantToastSubscribed}: ${finalName}${
              importedCount > 0 ? ` (${importedCount})` : ''
            }`,
            variant: 'success',
            undoLabel: t.aiAssistantUndo,
            onUndo: () => handleUndoAction(msgId, actionId),
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : t.calendarSubscriptionCorsError;
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({ message: msg, variant: 'error' });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    if (targetAction.kind === 'refresh_calendar_subscriptions') {
      if (inFlightActionIdsRef.current.has(actionId)) return;
      const targets = targetAction.payload.targets;
      if (targets.length === 0) {
        updateActionInMessage(msgId, {
          ...targetAction,
          status: 'failed',
          errorMessage: t.calendarImportEmpty,
        });
        return;
      }

      markActionBusy(actionId);
      void (async () => {
        const previousEvents = [];
        const addedEventIds: string[] = [];
        const previousCalendars: Array<{ id: string; lastSyncedAt?: number }> = [];
        let totalImported = 0;
        let failedCount = 0;

        for (const target of targets) {
          const storeNow = useAppStore.getState();
          const calObj = storeNow.calendars.find((c) => c.id === target.id);
          if (!calObj || !calObj.subscriptionUrl) {
            failedCount += 1;
            continue;
          }
          const res = await fetchAndParseCalendarFeed(calObj.subscriptionUrl, calObj.id, {
            requestPermissionIfNeeded: true,
          });
          if (!res.ok) {
            failedCount += 1;
            continue;
          }

          const latest = useAppStore.getState();
          previousCalendars.push({ id: calObj.id, lastSyncedAt: calObj.lastSyncedAt });
          const existing = latest.calendarEvents.filter((ev) => ev.calendarId === calObj.id);
          const beforeIds = new Set(latest.calendarEvents.map((ev) => ev.id));
          for (const ev of existing) {
            previousEvents.push(structuredClone(ev));
            latest.removeCalendarEvent(ev.id);
          }
          if (res.events.length > 0) {
            totalImported += latest.importCalendarEvents(
              res.events.map((ev) => ({ ...ev, calendarId: calObj.id }))
            );
            const after = useAppStore.getState().calendarEvents;
            for (const ev of after) {
              if (!beforeIds.has(ev.id)) addedEventIds.push(ev.id);
            }
          }
          useAppStore.getState().updateCalendar(calObj.id, { lastSyncedAt: Date.now() });
        }

        if (previousCalendars.length === 0 && failedCount > 0) {
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: t.calendarSubscriptionCorsError,
          });
          showToast({ message: t.calendarSubscriptionCorsError, variant: 'error' });
          return;
        }

        updateActionInMessage(msgId, {
          ...targetAction,
          status: 'confirmed',
          undoData: {
            type: 'revert_refresh_calendar_subscriptions',
            previousEvents,
            addedEventIds,
            previousCalendars,
          },
          errorMessage: undefined,
        });
        showToast({
          message: `${t.aiAssistantToastCalendarSubsRefreshed} (${totalImported})`,
          variant: 'success',
          undoLabel: t.aiAssistantUndo,
          onUndo: () => handleUndoAction(msgId, actionId),
        });
      })()
        .catch((err) => {
          const msg = err instanceof Error ? err.message : t.calendarSubscriptionCorsError;
          updateActionInMessage(msgId, {
            ...targetAction,
            status: 'failed',
            errorMessage: msg,
          });
          showToast({ message: msg, variant: 'error' });
        })
        .finally(() => {
          unmarkActionBusy(actionId);
        });
      return;
    }

    const result = executeProposedAction(
      targetAction,
      getActionStoreDeps(),
      getActionStoreDeps
    );
    const nextStatus: AiProposedAction = result.ok
      ? {
          ...targetAction,
          ...(targetAction.kind === 'add_note' && result.undoData?.type === 'remove_created_note'
            ? { payload: { ...targetAction.payload, createdNoteId: result.undoData.id } }
            : {}),
          ...(targetAction.kind === 'duplicate_note' && result.undoData?.type === 'remove_created_note'
            ? { payload: { ...targetAction.payload, createdNoteId: result.undoData.id } }
            : {}),
          status: 'confirmed',
          undoData: result.undoData,
          errorMessage: undefined,
        } as AiProposedAction
      : { ...targetAction, status: 'failed', errorMessage: result.error };

    updateActionInMessage(msgId, nextStatus);
    if (result.ok) {
      if (targetAction.kind === 'add_weather_city' && targetAction.payload.locationId) {
        const state = useAppStore.getState();
        const creds = pickWeatherCredentials(collectWeatherWidgets(state.screens));
        if (creds.apiHost && creds.apiKey) {
          const { locationId, name, coord } = targetAction.payload;
          void fetchWeatherSnapshot({
            locationMode: 'custom',
            customLocationId: locationId,
            customLocationName: name,
            apiHost: creds.apiHost,
            apiKey: creds.apiKey,
            coord,
          })
            .then((snap) => {
              useAppStore.getState().updateWeatherCityCache(locationId, snap, snap.coord);
            })
            .catch(() => {
              // 后台预拉取失败不阻塞已完成的城市添加
            });
        }
      }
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
    let skippedMailCount = 0;
    const undoEntries: Array<{ actionId: string; undoData: AiActionUndoData }> = [];

    const updatedActions = targetMsg.actions.map((act): AiProposedAction => {
      if (act.status !== 'pending') return act;
      if (act.kind === 'request_browser_permission') return act;
      if (
        act.kind === 'subscribe_calendar' ||
        act.kind === 'refresh_calendar_subscriptions'
      ) {
        skippedMailCount += 1;
        return act;
      }
      if (
        act.kind === 'reply_email' ||
        act.kind === 'send_email' ||
        act.kind === 'trash_email' ||
        act.kind === 'batch_trash_emails' ||
        act.kind === 'mark_emails_read' ||
        act.kind === 'archive_emails' ||
        act.kind === 'star_email' ||
        act.kind === 'restore_email' ||
        act.kind === 'create_draft' ||
        act.kind === 'forward_email' ||
        act.kind === 'mark_spam' ||
        act.kind === 'move_email' ||
        act.kind === 'block_sender' ||
        act.kind === 'unsubscribe_email'
      ) {
        skippedMailCount += 1;
        return act;
      }
      const res = executeProposedAction(act, getActionStoreDeps(), getActionStoreDeps);
      if (res.ok) {
        successCount += 1;
        if (isDeleteProposedAction(act)) deleteCount += 1;
        if (res.undoData) {
          undoEntries.push({ actionId: act.id, undoData: res.undoData });
        }
        return {
          ...act,
          ...(act.kind === 'add_note' && res.undoData?.type === 'remove_created_note'
            ? { payload: { ...act.payload, createdNoteId: res.undoData.id } }
            : {}),
          ...(act.kind === 'duplicate_note' && res.undoData?.type === 'remove_created_note'
            ? { payload: { ...act.payload, createdNoteId: res.undoData.id } }
            : {}),
          status: 'confirmed',
          undoData: res.undoData,
          errorMessage: undefined,
        } as AiProposedAction;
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
                  const res = revertProposedAction(
                    entry.undoData,
                    getActionStoreDeps(),
                    getActionStoreDeps
                  );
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
    } else if (skippedMailCount > 0) {
      showToast({
        message: t.aiAssistantMailSkipBatchToast,
        variant: 'default',
      });
    }
  };

  return {
    pendingActionIds,
    updateActionInMessage,
    handleUndoAction,
    handleConfirmAction,
    handleCancelAction,
    handleConfirmAllInMessage,
  };
}
