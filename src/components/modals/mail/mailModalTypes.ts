import type { MailFilterMode, MailMessageSummary, MailProvider } from '../../../types';
import type {
  MailAttachmentInput,
  MailFolder,
  MailMessageDetail,
} from '../../../platform/mail/types';

export type MailAccountScope = MailProvider | 'all';

export type MailComposeMode = 'new' | 'reply' | 'replyAll' | 'forward';

export interface MailFocusRequest {
  nonce: number;
  provider?: MailAccountScope;
  folder?: MailFolder;
  filter?: MailFilterMode;
  focusMessage?: {
    provider: MailProvider;
    messageId: string;
  };
  composeNew?: boolean;
}

export interface MailComposeDraftState {
  mode: MailComposeMode;
  provider: MailProvider;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
  attachments: MailAttachmentInput[];
  replyMessageId?: string;
  originalSummary?: MailMessageSummary | MailMessageDetail;
}

export const MAIL_ATTACHMENT_SINGLE_MAX_BYTES = 3 * 1024 * 1024;
export const MAIL_ATTACHMENT_TOTAL_MAX_BYTES = 5 * 1024 * 1024;

export function makeMailItemKey(provider: MailProvider, messageId: string): string {
  return `${provider}:${messageId}`;
}

export function formatAttachmentSize(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const AVATAR_PALETTE = [
  '#007aff',
  '#34c759',
  '#ff9500',
  '#af52de',
  '#00c7be',
  '#5856d6',
  '#ff2d55',
];

export function getSenderAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export function getSenderInitial(from: string): string {
  const cleaned = from.replace(/["'<>]/g, '').trim();
  if (!cleaned) return '?';
  return Array.from(cleaned)[0].toUpperCase();
}
