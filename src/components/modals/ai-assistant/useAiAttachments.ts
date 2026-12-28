import { useCallback, useEffect, useRef } from 'react';
import {
  MAX_AI_ATTACHMENTS,
  isImageFile,
  readAiAttachment,
  type AiPendingAttachment,
} from '../../../platform/aiAttachments';
import type { useToastStore } from '../../../store/useToastStore';
import type { useT } from '../../../i18n';

interface UseAiAttachmentsParams {
  allowImageAttachments: boolean;
  pendingAttachments: AiPendingAttachment[];
  setPendingAttachments: React.Dispatch<React.SetStateAction<AiPendingAttachment[]>>;
  showToast: ReturnType<typeof useToastStore.getState>['showToast'];
  t: ReturnType<typeof useT>;
}

export function useAiAttachments({
  allowImageAttachments,
  pendingAttachments,
  setPendingAttachments,
  showToast,
  t,
}: UseAiAttachmentsParams) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!allowImageAttachments) {
      setPendingAttachments((prev) => {
        const next = prev.filter((item) => item.kind !== 'image');
        if (next.length !== prev.length) {
          showToast({ message: t.aiAssistantImageNotSupported, variant: 'default' });
          return next;
        }
        return prev;
      });
    }
  }, [allowImageAttachments, showToast, t.aiAssistantImageNotSupported]);

  const handleAddFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      const remainingSlots = MAX_AI_ATTACHMENTS - pendingAttachments.length;
      if (remainingSlots <= 0) {
        showToast({
          message: t.aiAssistantAttachmentLimit.replace('{count}', String(MAX_AI_ATTACHMENTS)),
          variant: 'default',
        });
        return;
      }

      const added: AiPendingAttachment[] = [];
      for (const file of list) {
        if (added.length >= remainingSlots) {
          showToast({
            message: t.aiAssistantAttachmentLimit.replace('{count}', String(MAX_AI_ATTACHMENTS)),
            variant: 'default',
          });
          break;
        }
        if (isImageFile(file) && !allowImageAttachments) {
          showToast({ message: t.aiAssistantImageNotSupported, variant: 'default' });
          continue;
        }
        const res = await readAiAttachment(file);
        if (!res.ok) {
          const msg =
            res.reason === 'too_large'
              ? t.aiAssistantAttachmentTooLarge
              : res.reason === 'unsupported'
              ? t.aiAssistantAttachmentUnsupported
              : t.aiAssistantAttachmentReadFailed;
          showToast({ message: msg, variant: 'error' });
          continue;
        }
        added.push(res.attachment);
      }

      if (added.length > 0) {
        setPendingAttachments((prev) => [...prev, ...added].slice(0, MAX_AI_ATTACHMENTS));
      }
    },
    [
      allowImageAttachments,
      pendingAttachments.length,
      showToast,
      t.aiAssistantAttachmentLimit,
      t.aiAssistantAttachmentReadFailed,
      t.aiAssistantAttachmentTooLarge,
      t.aiAssistantAttachmentUnsupported,
      t.aiAssistantImageNotSupported,
    ]
  );

  const handleRemoveAttachment = useCallback((id: string) => {
    setPendingAttachments((prev) => prev.filter((item) => item.id !== id));
  }, []);

  return {
    fileInputRef,
    handleAddFiles,
    handleRemoveAttachment,
  };
}
