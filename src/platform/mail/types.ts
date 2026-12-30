import type { MailProvider, MailMessageSummary } from '../../types';

export type { MailProvider, MailMessageSummary };

export interface MailTokenRecord {
  provider: MailProvider;
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scope?: string;
  accountEmail?: string;
  updatedAt: number;
}

export interface MailAttachmentMeta {
  id?: string;
  filename: string;
  mimeType?: string;
  size?: number;
}

export interface MailAttachmentInput {
  filename: string;
  mimeType: string;
  contentBase64: string;
  size: number;
}

export interface MailUnsubscribeInfo {
  httpsUrl?: string;
  mailtoAddress?: string;
  mailtoSubject?: string;
  mailtoBody?: string;
  oneClick: boolean;
}

export interface MailMessageDetail extends MailMessageSummary {
  to?: string;
  cc?: string;
  bodyText: string;
  truncated: boolean;
  attachments?: MailAttachmentMeta[];
  unsubscribe?: MailUnsubscribeInfo;
}

export interface MailThreadDetail {
  provider: MailProvider;
  threadId: string;
  subject: string;
  messages: MailMessageDetail[];
}

export interface MailFolderInfo {
  provider: MailProvider;
  id: string;
  name: string;
  type?: 'system' | 'user';
  unreadCount?: number;
  totalCount?: number;
}

export type MailErrorCode =
  | 'WEB_ENV_UNSUPPORTED'
  | 'MISSING_CLIENT_ID'
  | 'PERMISSION_DENIED'
  | 'SCOPE_MISSING'
  | 'OAUTH_CANCELLED'
  | 'OAUTH_FAILED'
  | 'NOT_CONNECTED'
  | 'TOKEN_EXPIRED'
  | 'API_ERROR'
  | 'NETWORK_ERROR';

export class MailServiceError extends Error {
  readonly code: MailErrorCode;
  readonly provider?: MailProvider;
  readonly status?: number;

  constructor(
    code: MailErrorCode,
    message: string,
    options?: { provider?: MailProvider; status?: number }
  ) {
    super(message);
    this.name = 'MailServiceError';
    this.code = code;
    this.provider = options?.provider;
    this.status = options?.status;
  }
}

export interface MailAccountStatus {
  provider: MailProvider;
  connected: boolean;
  expired: boolean;
  accountEmail?: string;
  expiresAt?: number;
  updatedAt?: number;
}

export type MailFolder =
  | 'inbox'
  | 'sent'
  | 'drafts'
  | 'starred'
  | 'trash'
  | 'spam'
  | 'all';

export interface MailQueryOptions {
  provider?: MailProvider | 'all';
  folder?: MailFolder;
  query?: string;
  from?: string;
  after?: string;
  before?: string;
  hasAttachment?: boolean;
  unreadOnly?: boolean;
  maxResults?: number;
}

export interface MailReplyPayload {
  provider: MailProvider;
  messageId: string;
  to?: string;
  cc?: string;
  bcc?: string;
  replyAll?: boolean;
  subject?: string;
  body: string;
  attachments?: MailAttachmentInput[];
}

export interface MailReplyResult {
  provider: MailProvider;
  messageId: string;
  sentMessageId?: string;
  sentAt: number;
}

export interface MailTrashResult {
  provider: MailProvider;
  messageId: string;
  previousFolderId?: string;
  trashedAt: number;
}

export interface MailRestoreResult {
  provider: MailProvider;
  messageId: string;
  restoredAt: number;
}

export interface MailItemTarget {
  provider: MailProvider;
  messageId: string;
  subject?: string;
  from?: string;
  previousUnread?: boolean;
  previousFolderId?: string;
}

export interface MailBatchItemFailure {
  provider: MailProvider;
  messageId: string;
  error: string;
}

export interface MailMarkReadResult {
  updated: Array<{
    provider: MailProvider;
    messageId: string;
    previousUnread: boolean;
  }>;
  failed: MailBatchItemFailure[];
  read: boolean;
  updatedAt: number;
}

export interface MailBatchTrashResult {
  trashed: Array<{
    provider: MailProvider;
    messageId: string;
    originalMessageId: string;
    previousFolderId?: string;
  }>;
  failed: MailBatchItemFailure[];
  trashedAt: number;
}

export interface MailSendPayload {
  provider: MailProvider;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  attachments?: MailAttachmentInput[];
}

export interface MailSendResult {
  provider: MailProvider;
  sentMessageId?: string;
  sentAt: number;
}

export interface MailDraftPayload {
  provider: MailProvider;
  to?: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  attachments?: MailAttachmentInput[];
}

export interface MailDraftResult {
  provider: MailProvider;
  draftId: string;
  createdAt: number;
}

export interface MailForwardPayload {
  provider: MailProvider;
  messageId: string;
  to: string;
  cc?: string;
  comment?: string;
  attachments?: MailAttachmentInput[];
}

export interface MailForwardResult {
  provider: MailProvider;
  messageId: string;
  sentMessageId?: string;
  sentAt: number;
}

export interface MailSpamResult {
  provider: MailProvider;
  messageId: string;
  spam: boolean;
  previousFolderId?: string;
  updatedAt: number;
}

export interface MailMoveResult {
  provider: MailProvider;
  messageId: string;
  folderId: string;
  previousFolderId?: string;
  previousLabelIds?: string[];
  movedAt: number;
}

export interface MailArchiveResult {
  archived: Array<{
    provider: MailProvider;
    messageId: string;
    originalMessageId: string;
    previousFolderId?: string;
  }>;
  failed: MailBatchItemFailure[];
  archivedAt: number;
}

export interface MailUnarchiveResult {
  restored: Array<{
    provider: MailProvider;
    messageId: string;
  }>;
  failed: MailBatchItemFailure[];
  restoredAt: number;
}

export interface MailStarResult {
  provider: MailProvider;
  messageId: string;
  starred: boolean;
  previousStarred?: boolean;
  updatedAt: number;
}

export interface MailBatchRestoreResult {
  restored: MailRestoreResult[];
  failed: MailBatchItemFailure[];
}

export type GmailFilterActionMode = 'trash' | 'spam' | 'archive';

export interface GmailSenderFilter {
  id: string;
  from: string;
  query?: string;
  addLabelIds?: string[];
  removeLabelIds?: string[];
}

export interface GmailBlockSendersResult {
  created: Array<{ filterId: string; sender: string }>;
  skipped: Array<{ sender: string; reason: 'already_exists' }>;
  failed: Array<{ sender: string; error: string; code?: MailErrorCode }>;
  mode: GmailFilterActionMode;
  createdAt: number;
}

export type MailUnsubscribeMethod = 'one_click' | 'mailto' | 'open_url';

export interface MailUnsubscribeTarget {
  provider: MailProvider;
  messageId?: string;
  from?: string;
  subject?: string;
  method: MailUnsubscribeMethod;
  httpsUrl?: string;
  mailtoAddress?: string;
  mailtoSubject?: string;
  mailtoBody?: string;
}

export interface MailUnsubscribeItemResult {
  key: string;
  ok: boolean;
  method: MailUnsubscribeMethod;
  fallbackOpenUrl?: string;
  error?: string;
}
