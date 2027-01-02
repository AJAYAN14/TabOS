import React, { useCallback, useRef, useState } from 'react';
import {
  FileText,
  Loader2,
  Paperclip,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { MailProvider } from '../../../types';
import type { MailAttachmentInput } from '../../../platform/mail/types';
import { useT } from '../../../i18n';
import { MacSegmentedControl } from '../../ui/Modal';
import {
  formatAttachmentSize,
  MAIL_ATTACHMENT_SINGLE_MAX_BYTES,
  MAIL_ATTACHMENT_TOTAL_MAX_BYTES,
  type MailComposeDraftState,
} from './mailModalTypes';

interface MailComposeSheetProps {
  isDark: boolean;
  draft: MailComposeDraftState;
  connectedProviders: MailProvider[];
  sending: boolean;
  savingDraft: boolean;
  onChangeDraft: (patch: Partial<MailComposeDraftState>) => void;
  onSend: () => void;
  onSaveDraft: () => void;
  onClose: () => void;
  onErrorToast: (message: string) => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Read file failed'));
    reader.readAsDataURL(file);
  });
}

export const MailComposeSheet: React.FC<MailComposeSheetProps> = ({
  isDark,
  draft,
  connectedProviders,
  sending,
  savingDraft,
  onChangeDraft,
  onSend,
  onSaveDraft,
  onClose,
  onErrorToast,
}) => {
  const t = useT();
  const [showCcBcc, setShowCcBcc] = useState(
    Boolean(draft.cc.trim() || draft.bcc.trim())
  );
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isDirty = Boolean(
    draft.to.trim() ||
      draft.cc.trim() ||
      draft.bcc.trim() ||
      draft.body.trim() ||
      draft.attachments.length > 0
  );

  const handleRequestClose = useCallback(() => {
    if (sending || savingDraft) return;
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }, [confirmDiscard, isDirty, onClose, savingDraft, sending]);

  const handlePickFiles = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      e.target.value = '';
      if (files.length === 0) return;

      let currentTotal = draft.attachments.reduce((acc, item) => acc + item.size, 0);
      const added: MailAttachmentInput[] = [];

      for (const file of files) {
        if (file.size > MAIL_ATTACHMENT_SINGLE_MAX_BYTES) {
          onErrorToast(t.aiAssistantMailAttachmentTooLarge);
          return;
        }
        if (currentTotal + file.size > MAIL_ATTACHMENT_TOTAL_MAX_BYTES) {
          onErrorToast(t.aiAssistantMailAttachmentTooLarge);
          return;
        }
        const contentBase64 = await readFileAsBase64(file);
        currentTotal += file.size;
        added.push({
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          contentBase64,
          size: file.size,
        });
      }

      if (added.length > 0) {
        onChangeDraft({
          attachments: [...draft.attachments, ...added],
        });
      }
    },
    [draft.attachments, onChangeDraft, onErrorToast, t.aiAssistantMailAttachmentTooLarge]
  );

  const modeTitle =
    draft.mode === 'reply'
      ? t.mailAppReply
      : draft.mode === 'replyAll'
      ? t.mailAppReplyAll
      : draft.mode === 'forward'
      ? t.mailAppForward
      : t.mailAppComposeNewTitle;

  const canSwitchProvider = draft.mode === 'new' && connectedProviders.length > 1;
  const busy = sending || savingDraft;
  const canSend = Boolean(draft.to.trim() && draft.body.trim() && !busy);

  const rowBorderClass = isDark ? 'border-white/[0.08]' : 'border-black/[0.07]';
  const labelClass = `w-16 shrink-0 text-[12px] font-medium ${
    isDark ? 'text-white/48' : 'text-[#8e8e93]'
  }`;
  const inputClass = `min-w-0 flex-1 bg-transparent text-[13px] outline-none ${
    isDark
      ? 'text-white/95 placeholder:text-white/32'
      : 'text-[#1c1c1e] placeholder:text-[#8e8e93]'
  }`;

  return (
    <div
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && canSend) {
          e.preventDefault();
          onSend();
        }
      }}
      className={`flex h-full flex-1 flex-col overflow-hidden ${
        isDark ? 'bg-[#232328]' : 'bg-white'
      }`}
    >
      <div
        className={`flex h-[52px] shrink-0 items-center justify-between gap-3 border-b px-5 ${rowBorderClass}`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <h3 className="truncate text-[14px] font-semibold">{modeTitle}</h3>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
              draft.provider === 'gmail'
                ? isDark
                  ? 'bg-[#ea4335]/18 text-[#ff8a80]'
                  : 'bg-[#ea4335]/10 text-[#c5221f]'
                : isDark
                ? 'bg-[#0078d4]/20 text-[#7cc4ff]'
                : 'bg-[#0078d4]/10 text-[#006cbe]'
            }`}
          >
            {draft.provider === 'gmail' ? 'Gmail' : 'Outlook'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {canSwitchProvider && (
            <MacSegmentedControl<MailProvider>
              dark={isDark}
              className="w-[148px]"
              value={draft.provider}
              onChange={(provider) => onChangeDraft({ provider })}
              options={[
                { id: 'gmail', label: 'Gmail' },
                { id: 'outlook', label: 'Outlook' },
              ]}
            />
          )}
          <button
            type="button"
            onClick={handleRequestClose}
            aria-label={t.close}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer ${
              isDark
                ? 'bg-white/[0.08] text-white/70 hover:bg-white/[0.15] hover:text-white'
                : 'bg-black/[0.05] text-[#6c6c70] hover:bg-black/[0.10] hover:text-[#1c1c1e]'
            }`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {confirmDiscard && (
        <div
          className={`flex shrink-0 items-center justify-between gap-3 border-b px-5 py-2.5 text-[12px] ${
            isDark
              ? 'border-[#ff9f0a]/25 bg-[#ff9f0a]/12 text-[#ffd479]'
              : 'border-[#ff9500]/25 bg-[#ff9500]/10 text-[#9a5700]'
          }`}
        >
          <span>{t.mailAppDiscardDraftConfirm}</span>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDiscard(false)}
              className={`rounded-[7px] px-2.5 py-1 font-medium transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.12] text-white hover:bg-white/[0.18]'
                  : 'bg-white text-[#1c1c1e] shadow-2xs hover:bg-black/[0.04]'
              }`}
            >
              {t.mailAppKeepEditingBtn}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-[7px] bg-[#ff453a] px-2.5 py-1 font-medium text-white transition hover:brightness-105 cursor-pointer"
            >
              {t.mailAppDiscardBtn}
            </button>
          </div>
        </div>
      )}

      <div className={`shrink-0 divide-y border-b px-5 ${rowBorderClass} ${
        isDark ? 'divide-white/[0.07]' : 'divide-black/[0.06]'
      }`}>
        <div className="flex items-center gap-2 py-2.5">
          <label className={labelClass}>{t.aiAssistantMailTo}</label>
          <input
            type="text"
            autoFocus={draft.mode === 'new' || draft.mode === 'forward'}
            value={draft.to}
            onChange={(e) => onChangeDraft({ to: e.target.value })}
            placeholder={t.aiAssistantMailToPlaceholder}
            className={inputClass}
          />
          {!showCcBcc && draft.mode !== 'forward' && (
            <button
              type="button"
              onClick={() => setShowCcBcc(true)}
              className={`shrink-0 rounded px-1.5 py-0.5 text-[11.5px] font-medium cursor-pointer ${
                isDark
                  ? 'text-white/50 hover:bg-white/[0.08] hover:text-white/85'
                  : 'text-[#6c6c70] hover:bg-black/[0.05] hover:text-[#1c1c1e]'
              }`}
            >
              {t.mailAppShowCcBcc}
            </button>
          )}
        </div>

        {showCcBcc && (
          <>
            <div className="flex items-center gap-2 py-2.5">
              <label className={labelClass}>{t.aiAssistantMailCc}</label>
              <input
                type="text"
                value={draft.cc}
                onChange={(e) => onChangeDraft({ cc: e.target.value })}
                placeholder={t.aiAssistantMailToPlaceholder}
                className={inputClass}
              />
            </div>
            {draft.mode !== 'forward' && (
              <div className="flex items-center gap-2 py-2.5">
                <label className={labelClass}>{t.aiAssistantMailBcc}</label>
                <input
                  type="text"
                  value={draft.bcc}
                  onChange={(e) => onChangeDraft({ bcc: e.target.value })}
                  placeholder={t.aiAssistantMailToPlaceholder}
                  className={inputClass}
                />
              </div>
            )}
          </>
        )}

        <div className="flex items-center gap-2 py-2.5">
          <label className={labelClass}>{t.aiAssistantMailSubject}</label>
          <input
            type="text"
            value={draft.subject}
            disabled={draft.mode === 'forward'}
            onChange={(e) => onChangeDraft({ subject: e.target.value })}
            placeholder={t.aiAssistantMailSubjectPlaceholder}
            className={`${inputClass} disabled:opacity-65`}
          />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-5 py-3.5">
        <textarea
          autoFocus={draft.mode === 'reply' || draft.mode === 'replyAll'}
          value={draft.body}
          onChange={(e) => onChangeDraft({ body: e.target.value })}
          placeholder={
            draft.mode === 'forward'
              ? t.aiAssistantMailForwardComment
              : draft.mode === 'new'
              ? t.aiAssistantMailNewBody
              : t.aiAssistantMailBody
          }
          className={`min-h-0 flex-1 resize-none bg-transparent text-[13.5px] leading-relaxed outline-none ${
            isDark
              ? 'text-white/92 placeholder:text-white/32'
              : 'text-[#1c1c1e] placeholder:text-[#8e8e93]'
          }`}
        />

        {draft.attachments.length > 0 && (
          <div
            className={`mt-3 flex flex-wrap gap-2 border-t pt-3 ${rowBorderClass}`}
          >
            {draft.attachments.map((att, idx) => (
              <div
                key={`${att.filename}-${idx}`}
                className={`inline-flex max-w-[240px] items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-[11.5px] ${
                  isDark
                    ? 'bg-white/[0.08] text-white/88'
                    : 'bg-black/[0.05] text-[#1c1c1e]'
                }`}
              >
                <Paperclip className="h-3 w-3 shrink-0 opacity-70" />
                <span className="truncate font-medium">{att.filename}</span>
                <span className="shrink-0 opacity-55 tabular-nums">
                  ({formatAttachmentSize(att.size)})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeDraft({
                      attachments: draft.attachments.filter((_, i) => i !== idx),
                    })
                  }
                  aria-label={t.delete}
                  className="ml-0.5 shrink-0 rounded p-0.5 opacity-65 hover:opacity-100 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div
        className={`flex shrink-0 items-center justify-between gap-3 border-t px-5 py-3 ${rowBorderClass}`}
      >
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => void handlePickFiles(e)}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1.5 text-[12px] font-medium transition cursor-pointer disabled:opacity-50 ${
              isDark
                ? 'bg-white/[0.08] text-white/85 hover:bg-white/[0.14]'
                : 'bg-black/[0.05] text-[#1c1c1e] hover:bg-black/[0.09]'
            }`}
          >
            <Paperclip className="h-3.5 w-3.5" />
            <span>{t.aiAssistantMailAddAttachment}</span>
          </button>
          <span
            className={`hidden text-[11px] sm:inline ${
              isDark ? 'text-white/38' : 'text-[#8e8e93]'
            }`}
          >
            {t.mailAppSendShortcutHint}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {draft.mode === 'new' && (
            <button
              type="button"
              disabled={busy || (!draft.subject.trim() && !draft.body.trim())}
              onClick={onSaveDraft}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium transition cursor-pointer disabled:opacity-45 ${
                isDark
                  ? 'bg-white/[0.10] text-white/90 hover:bg-white/[0.16]'
                  : 'bg-black/[0.06] text-[#1c1c1e] hover:bg-black/[0.10]'
              }`}
            >
              {savingDraft ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              <span>{t.aiAssistantMailConfirmDraft}</span>
            </button>
          )}
          <button
            type="button"
            disabled={!canSend}
            onClick={onSend}
            className={`inline-flex items-center gap-1.5 rounded-[8px] px-4 py-1.5 text-[12.5px] font-medium text-white transition active:scale-[0.98] cursor-pointer disabled:opacity-45 ${
              isDark
                ? 'bg-[#0a84ff] hover:bg-[#409cff]'
                : 'bg-[#007aff] hover:bg-[#0a84ff]'
            }`}
          >
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>
              {draft.mode === 'forward'
                ? t.aiAssistantMailConfirmForward
                : t.aiAssistantActionSendEmail}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
