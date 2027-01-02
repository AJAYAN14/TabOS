import { extractCleanMailApiError, fetchMailApi, sanitizeMailBody } from './gmail';
import {
  MailServiceError,
  type MailAttachmentInput,
  type MailAttachmentMeta,
  type MailDraftPayload,
  type MailDraftResult,
  type MailFolder,
  type MailFolderInfo,
  type MailForwardPayload,
  type MailForwardResult,
  type MailMessageDetail,
  type MailMessageSummary,
  type MailMoveResult,
  type MailQueryOptions,
  type MailReplyPayload,
  type MailReplyResult,
  type MailRestoreResult,
  type MailSendPayload,
  type MailSendResult,
  type MailSpamResult,
  type MailStarResult,
  type MailThreadDetail,
  type MailTrashResult,
} from './types';

const GRAPH_API_BASE = 'https://graph.microsoft.com/v1.0/me';

interface GraphEmailAddress {
  name?: string;
  address?: string;
}

interface GraphMessage {
  id?: string;
  conversationId?: string;
  subject?: string;
  bodyPreview?: string;
  receivedDateTime?: string;
  isRead?: boolean;
  hasAttachments?: boolean;
  webLink?: string;
  parentFolderId?: string;
  flag?: { flagStatus?: 'notFlagged' | 'complete' | 'flagged' };
  from?: { emailAddress?: GraphEmailAddress };
  toRecipients?: Array<{ emailAddress?: GraphEmailAddress }>;
  ccRecipients?: Array<{ emailAddress?: GraphEmailAddress }>;
  body?: { contentType?: string; content?: string };
}

interface GraphListResponse {
  value?: GraphMessage[];
}

function stripGraphHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function mapOutlookSummary(msg: GraphMessage): MailMessageSummary | null {
  if (!msg.id) return null;
  const sender = msg.from?.emailAddress;
  const fromName = sender?.name?.trim() || sender?.address?.trim() || 'Unknown';
  const rawDate = msg.receivedDateTime || '';
  const timestamp = Date.parse(rawDate) || Date.now();
  const isStarred = msg.flag?.flagStatus === 'flagged';
  return {
    id: msg.id,
    provider: 'outlook',
    ...(msg.conversationId ? { threadId: msg.conversationId } : {}),
    subject: (msg.subject ?? '').trim() || '(No Subject)',
    from: fromName,
    ...(sender?.address ? { fromEmail: sender.address.trim() } : {}),
    snippet: (msg.bodyPreview ?? '').trim(),
    date: rawDate || new Date(timestamp).toISOString(),
    timestamp,
    unread: msg.isRead === false,
    ...(isStarred ? { starred: true } : {}),
    webUrl: msg.webLink || 'https://outlook.live.com/mail/0/',
  };
}

async function graphFetch<T>(
  accessToken: string,
  path: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetchMailApi(
    `${GRAPH_API_BASE}${path}`,
    {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
    },
    'outlook'
  );

  if (response.status === 401) {
    throw new MailServiceError('TOKEN_EXPIRED', 'Outlook access token expired', {
      provider: 'outlook',
      status: 401,
    });
  }
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new MailServiceError(
      'API_ERROR',
      extractCleanMailApiError(errText, response.status),
      { provider: 'outlook', status: response.status }
    );
  }
  if (response.status === 202 || response.status === 204) {
    return {} as T;
  }
  return (await response.json()) as T;
}

export async function listOutlookMessages(
  accessToken: string,
  options: Omit<MailQueryOptions, 'provider'> = {}
): Promise<MailMessageSummary[]> {
  const folder: MailFolder = options.folder ?? 'inbox';
  const maxResults = Math.max(1, Math.min(30, options.maxResults ?? 15));
  const params = new URLSearchParams({
    $top: String(maxResults),
    $select: 'id,conversationId,subject,bodyPreview,receivedDateTime,isRead,flag,webLink,from',
    $orderby: 'receivedDateTime desc',
  });
  const searchTerms: string[] = [];
  if (options.query?.trim()) {
    searchTerms.push(options.query.trim().replace(/"/g, ''));
  }
  if (options.from?.trim()) {
    searchTerms.push(`from:${options.from.trim().replace(/"/g, '')}`);
  }
  const hasSearch = searchTerms.length > 0;
  const extraHeaders: Record<string, string> = {};
  if (hasSearch) {
    params.set('$search', `"${searchTerms.join(' ')}"`);
    params.delete('$orderby');
    extraHeaders.ConsistencyLevel = 'eventual';
  } else {
    const filters: string[] = [];
    if (options.unreadOnly) filters.push('isRead eq false');
    if (folder === 'starred') filters.push("flag/flagStatus eq 'flagged'");
    if (options.hasAttachment) filters.push('hasAttachments eq true');
    if (options.after && /^\d{4}-\d{2}-\d{2}$/.test(options.after.trim())) {
      filters.push(`receivedDateTime ge ${options.after.trim()}T00:00:00Z`);
    }
    if (options.before && /^\d{4}-\d{2}-\d{2}$/.test(options.before.trim())) {
      filters.push(`receivedDateTime le ${options.before.trim()}T23:59:59Z`);
    }
    if (filters.length > 0) {
      params.set('$filter', filters.join(' and '));
    }
  }

  const folderPath =
    folder === 'trash'
      ? '/mailFolders/deleteditems/messages'
      : folder === 'spam'
      ? '/mailFolders/junkemail/messages'
      : folder === 'sent'
      ? '/mailFolders/sentitems/messages'
      : folder === 'drafts'
      ? '/mailFolders/drafts/messages'
      : folder === 'starred' || folder === 'all'
      ? '/messages'
      : '/mailFolders/inbox/messages';

  const data = await graphFetch<GraphListResponse>(
    accessToken,
    `${folderPath}?${params.toString()}`,
    { headers: extraHeaders }
  );

  return (data.value ?? [])
    .map(mapOutlookSummary)
    .filter((item): item is MailMessageSummary => item !== null)
    .sort((a, b) => b.timestamp - a.timestamp);
}

function mapOutlookDetail(
  msg: GraphMessage,
  attachments?: MailAttachmentMeta[]
): MailMessageDetail | null {
  const summary = mapOutlookSummary(msg);
  if (!summary) return null;
  const to = (msg.toRecipients ?? [])
    .map((r) => r.emailAddress?.address || r.emailAddress?.name)
    .filter(Boolean)
    .join(', ');
  const cc = (msg.ccRecipients ?? [])
    .map((r) => r.emailAddress?.address || r.emailAddress?.name)
    .filter(Boolean)
    .join(', ');
  const content = msg.body?.content ?? '';
  const rawBody =
    msg.body?.contentType?.toLowerCase() === 'html'
      ? stripGraphHtml(content)
      : content || summary.snippet;
  const { bodyText, truncated } = sanitizeMailBody(rawBody);
  return {
    ...summary,
    ...(to ? { to } : {}),
    ...(cc ? { cc } : {}),
    bodyText,
    truncated,
    ...(attachments && attachments.length > 0 ? { attachments } : {}),
  };
}

export async function readOutlookMessage(
  accessToken: string,
  messageId: string
): Promise<MailMessageDetail> {
  const params = new URLSearchParams({
    $select:
      'id,conversationId,subject,bodyPreview,receivedDateTime,isRead,hasAttachments,webLink,from,toRecipients,ccRecipients,body',
  });
  const msg = await graphFetch<GraphMessage>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}?${params.toString()}`
  );
  let attachments: MailAttachmentMeta[] | undefined;
  if (msg.hasAttachments) {
    try {
      const attRes = await graphFetch<{
        value?: Array<{ id?: string; name?: string; contentType?: string; size?: number }>;
      }>(
        accessToken,
        `/messages/${encodeURIComponent(messageId)}/attachments?$select=id,name,contentType,size`
      );
      attachments = (attRes.value ?? [])
        .filter((a): a is { id?: string; name: string; contentType?: string; size?: number } =>
          Boolean(a.name)
        )
        .map((a) => ({
          ...(a.id ? { id: a.id } : {}),
          filename: a.name,
          ...(a.contentType ? { mimeType: a.contentType } : {}),
          ...(typeof a.size === 'number' ? { size: a.size } : {}),
        }));
    } catch {
      attachments = undefined;
    }
  }
  const detail = mapOutlookDetail(msg, attachments);
  if (!detail) {
    throw new MailServiceError('API_ERROR', 'Invalid Outlook message payload', {
      provider: 'outlook',
    });
  }
  return detail;
}

export async function readOutlookThread(
  accessToken: string,
  conversationId: string
): Promise<MailThreadDetail> {
  const escapedId = conversationId.replace(/'/g, "''");
  const params = new URLSearchParams({
    $filter: `conversationId eq '${escapedId}'`,
    $top: '20',
    $select: 'id,conversationId,subject,bodyPreview,receivedDateTime,isRead,webLink,from,toRecipients,ccRecipients,body',
  });
  const data = await graphFetch<GraphListResponse>(
    accessToken,
    `/messages?${params.toString()}`
  );
  const messages = (data.value ?? [])
    .map((m) => mapOutlookDetail(m))
    .filter((item): item is MailMessageDetail => item !== null)
    .sort((a, b) => a.timestamp - b.timestamp);
  return {
    provider: 'outlook',
    threadId: conversationId,
    subject: messages[0]?.subject || '(No Subject)',
    messages,
  };
}

export async function listOutlookFolders(accessToken: string): Promise<MailFolderInfo[]> {
  const data = await graphFetch<{
    value?: Array<{
      id?: string;
      displayName?: string;
      unreadItemCount?: number;
      totalItemCount?: number;
    }>;
  }>(accessToken, '/mailFolders?$top=50&$select=id,displayName,unreadItemCount,totalItemCount');
  return (data.value ?? [])
    .filter((f): f is { id: string; displayName: string; unreadItemCount?: number; totalItemCount?: number } =>
      Boolean(f.id && f.displayName)
    )
    .map((f) => ({
      provider: 'outlook' as const,
      id: f.id,
      name: f.displayName,
      ...(typeof f.unreadItemCount === 'number' ? { unreadCount: f.unreadItemCount } : {}),
      ...(typeof f.totalItemCount === 'number' ? { totalCount: f.totalItemCount } : {}),
    }));
}

function parseEmailAddresses(raw?: string): Array<{ emailAddress: { address: string } }> {
  if (!raw?.trim()) return [];
  return raw
    .split(/[,;\s]+/)
    .map((addr) => addr.trim())
    .filter(Boolean)
    .map((address) => ({ emailAddress: { address } }));
}

function toGraphAttachments(attachments?: MailAttachmentInput[]) {
  if (!attachments || attachments.length === 0) return [];
  return attachments.map((att) => ({
    '@odata.type': '#microsoft.graph.fileAttachment',
    name: att.filename,
    contentType: att.mimeType || 'application/octet-stream',
    contentBytes: att.contentBase64,
  }));
}

const GRAPH_ATTACHMENT_CONCURRENCY = 3;

async function addGraphDraftAttachments(
  accessToken: string,
  messageId: string,
  attachments?: MailAttachmentInput[]
): Promise<void> {
  const graphAttachments = toGraphAttachments(attachments);
  if (graphAttachments.length === 0) return;
  let nextIdx = 0;
  const workerCount = Math.min(GRAPH_ATTACHMENT_CONCURRENCY, graphAttachments.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIdx < graphAttachments.length) {
        const current = graphAttachments[nextIdx];
        nextIdx += 1;
        const path = `/messages/${encodeURIComponent(messageId)}/attachments`;
        try {
          await graphFetch<Record<string, never>>(accessToken, path, {
            method: 'POST',
            body: JSON.stringify(current),
          });
        } catch (err) {
          if (err instanceof MailServiceError && err.status === 409) {
            await new Promise((resolve) => setTimeout(resolve, 250));
            await graphFetch<Record<string, never>>(accessToken, path, {
              method: 'POST',
              body: JSON.stringify(current),
            });
          } else {
            throw err;
          }
        }
      }
    })
  );
}

export async function replyOutlookMessage(
  accessToken: string,
  payload: MailReplyPayload
): Promise<MailReplyResult> {
  const ccList = parseEmailAddresses(payload.cc);
  const bccList = parseEmailAddresses(payload.bcc);
  const hasAttachments = Boolean(payload.attachments?.length);
  const hasExtraRecipients = ccList.length > 0 || bccList.length > 0 || hasAttachments;

  if (!hasExtraRecipients) {
    const endpoint = payload.replyAll ? 'replyAll' : 'reply';
    await graphFetch<Record<string, never>>(
      accessToken,
      `/messages/${encodeURIComponent(payload.messageId)}/${endpoint}`,
      {
        method: 'POST',
        body: JSON.stringify({
          comment: payload.body,
        }),
      }
    );
    return {
      provider: 'outlook',
      messageId: payload.messageId,
      sentAt: Date.now(),
    };
  }

  const createEndpoint = payload.replyAll ? 'createReplyAll' : 'createReply';
  const draft = await graphFetch<GraphMessage>(
    accessToken,
    `/messages/${encodeURIComponent(payload.messageId)}/${createEndpoint}`,
    {
      method: 'POST',
      body: JSON.stringify({ comment: payload.body }),
    }
  );
  if (!draft.id) {
    throw new MailServiceError('API_ERROR', 'Failed to create Outlook reply draft', {
      provider: 'outlook',
    });
  }
  if (ccList.length > 0 || bccList.length > 0) {
    await graphFetch<GraphMessage>(
      accessToken,
      `/messages/${encodeURIComponent(draft.id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          ...(ccList.length > 0 ? { ccRecipients: ccList } : {}),
          ...(bccList.length > 0 ? { bccRecipients: bccList } : {}),
        }),
      }
    );
  }
  if (hasAttachments) {
    await addGraphDraftAttachments(accessToken, draft.id, payload.attachments);
  }
  await graphFetch<Record<string, never>>(
    accessToken,
    `/messages/${encodeURIComponent(draft.id)}/send`,
    { method: 'POST' }
  );
  return {
    provider: 'outlook',
    messageId: payload.messageId,
    sentMessageId: draft.id,
    sentAt: Date.now(),
  };
}

export async function trashOutlookMessage(
  accessToken: string,
  messageId: string,
  knownPreviousFolderId?: string
): Promise<MailTrashResult> {
  let previousFolderId = knownPreviousFolderId;
  if (!previousFolderId) {
    const existing = await graphFetch<GraphMessage>(
      accessToken,
      `/messages/${encodeURIComponent(messageId)}?$select=id,parentFolderId`
    );
    previousFolderId = existing.parentFolderId;
  }
  const moved = await graphFetch<GraphMessage>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/move`,
    {
      method: 'POST',
      body: JSON.stringify({ destinationId: 'deleteditems' }),
    }
  );
  return {
    provider: 'outlook',
    messageId: moved.id || messageId,
    ...(previousFolderId ? { previousFolderId } : {}),
    trashedAt: Date.now(),
  };
}

export async function restoreOutlookMessage(
  accessToken: string,
  messageId: string,
  destinationFolderId = 'inbox'
): Promise<MailRestoreResult> {
  const moved = await graphFetch<GraphMessage>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/move`,
    {
      method: 'POST',
      body: JSON.stringify({ destinationId: destinationFolderId }),
    }
  );
  return {
    provider: 'outlook',
    messageId: moved.id || messageId,
    restoredAt: Date.now(),
  };
}

export async function sendOutlookMessage(
  accessToken: string,
  payload: Omit<MailSendPayload, 'provider'>
): Promise<MailSendResult> {
  const toRecipients = parseEmailAddresses(payload.to);
  const ccRecipients = parseEmailAddresses(payload.cc);
  const bccRecipients = parseEmailAddresses(payload.bcc);
  if (toRecipients.length === 0) {
    throw new MailServiceError('API_ERROR', 'Missing recipient address', { provider: 'outlook' });
  }
  if (!payload.body.trim()) {
    throw new MailServiceError('API_ERROR', 'Missing email body', { provider: 'outlook' });
  }

  const graphAttachments = toGraphAttachments(payload.attachments);
  await graphFetch<Record<string, never>>(accessToken, '/sendMail', {
    method: 'POST',
    body: JSON.stringify({
      message: {
        subject: payload.subject.trim() || '(No Subject)',
        body: {
          contentType: 'Text',
          content: payload.body,
        },
        toRecipients,
        ...(ccRecipients.length > 0 ? { ccRecipients } : {}),
        ...(bccRecipients.length > 0 ? { bccRecipients } : {}),
        ...(graphAttachments.length > 0 ? { attachments: graphAttachments } : {}),
      },
      saveToSentItems: true,
    }),
  });

  return {
    provider: 'outlook',
    sentAt: Date.now(),
  };
}

export async function createOutlookDraft(
  accessToken: string,
  payload: Omit<MailDraftPayload, 'provider'>
): Promise<MailDraftResult> {
  const toRecipients = parseEmailAddresses(payload.to);
  const ccRecipients = parseEmailAddresses(payload.cc);
  const bccRecipients = parseEmailAddresses(payload.bcc);
  const graphAttachments = toGraphAttachments(payload.attachments);
  const draft = await graphFetch<GraphMessage>(accessToken, '/messages', {
    method: 'POST',
    body: JSON.stringify({
      subject: payload.subject.trim() || '(No Subject)',
      body: {
        contentType: 'Text',
        content: payload.body,
      },
      ...(toRecipients.length > 0 ? { toRecipients } : {}),
      ...(ccRecipients.length > 0 ? { ccRecipients } : {}),
      ...(bccRecipients.length > 0 ? { bccRecipients } : {}),
      ...(graphAttachments.length > 0 ? { attachments: graphAttachments } : {}),
    }),
  });
  if (!draft.id) {
    throw new MailServiceError('API_ERROR', 'Failed to create Outlook draft', {
      provider: 'outlook',
    });
  }
  return {
    provider: 'outlook',
    draftId: draft.id,
    createdAt: Date.now(),
  };
}

export async function deleteOutlookDraft(accessToken: string, draftId: string): Promise<void> {
  await graphFetch<Record<string, never>>(
    accessToken,
    `/messages/${encodeURIComponent(draftId)}`,
    { method: 'DELETE' }
  );
}

export async function forwardOutlookMessage(
  accessToken: string,
  payload: Omit<MailForwardPayload, 'provider'>
): Promise<MailForwardResult> {
  const toRecipients = parseEmailAddresses(payload.to);
  const ccRecipients = parseEmailAddresses(payload.cc);
  const hasAttachments = Boolean(payload.attachments?.length);
  if (toRecipients.length === 0) {
    throw new MailServiceError('API_ERROR', 'Missing forward recipient', { provider: 'outlook' });
  }
  if (ccRecipients.length === 0 && !hasAttachments) {
    await graphFetch<Record<string, never>>(
      accessToken,
      `/messages/${encodeURIComponent(payload.messageId)}/forward`,
      {
        method: 'POST',
        body: JSON.stringify({
          comment: payload.comment?.trim() || '',
          toRecipients,
        }),
      }
    );
    return {
      provider: 'outlook',
      messageId: payload.messageId,
      sentAt: Date.now(),
    };
  }

  const draft = await graphFetch<GraphMessage>(
    accessToken,
    `/messages/${encodeURIComponent(payload.messageId)}/createForward`,
    {
      method: 'POST',
      body: JSON.stringify({ comment: payload.comment?.trim() || '' }),
    }
  );
  if (!draft.id) {
    throw new MailServiceError('API_ERROR', 'Failed to create Outlook forward draft', {
      provider: 'outlook',
    });
  }
  await graphFetch<GraphMessage>(
    accessToken,
    `/messages/${encodeURIComponent(draft.id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        toRecipients,
        ...(ccRecipients.length > 0 ? { ccRecipients } : {}),
      }),
    }
  );
  if (hasAttachments) {
    await addGraphDraftAttachments(accessToken, draft.id, payload.attachments);
  }
  await graphFetch<Record<string, never>>(
    accessToken,
    `/messages/${encodeURIComponent(draft.id)}/send`,
    { method: 'POST' }
  );
  return {
    provider: 'outlook',
    messageId: payload.messageId,
    sentMessageId: draft.id,
    sentAt: Date.now(),
  };
}

export async function markOutlookMessageSpam(
  accessToken: string,
  messageId: string,
  spam: boolean,
  destinationFolderId?: string
): Promise<MailSpamResult> {
  let previousFolderId: string | undefined;
  try {
    const existing = await graphFetch<GraphMessage>(
      accessToken,
      `/messages/${encodeURIComponent(messageId)}?$select=id,parentFolderId`
    );
    if (existing.parentFolderId) previousFolderId = existing.parentFolderId;
  } catch {
    previousFolderId = undefined;
  }
  const dest = spam ? 'junkemail' : destinationFolderId || 'inbox';
  const moved = await graphFetch<GraphMessage>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/move`,
    {
      method: 'POST',
      body: JSON.stringify({ destinationId: dest }),
    }
  );
  return {
    provider: 'outlook',
    messageId: moved.id || messageId,
    spam,
    ...(previousFolderId ? { previousFolderId } : {}),
    updatedAt: Date.now(),
  };
}

export async function moveOutlookMessage(
  accessToken: string,
  messageId: string,
  folderId: string
): Promise<MailMoveResult> {
  let previousFolderId: string | undefined;
  try {
    const existing = await graphFetch<GraphMessage>(
      accessToken,
      `/messages/${encodeURIComponent(messageId)}?$select=id,parentFolderId`
    );
    if (existing.parentFolderId) previousFolderId = existing.parentFolderId;
  } catch {
    previousFolderId = undefined;
  }
  const moved = await graphFetch<GraphMessage>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/move`,
    {
      method: 'POST',
      body: JSON.stringify({ destinationId: folderId }),
    }
  );
  return {
    provider: 'outlook',
    messageId: moved.id || messageId,
    folderId,
    ...(previousFolderId ? { previousFolderId } : {}),
    movedAt: Date.now(),
  };
}

export async function markOutlookMessageRead(
  accessToken: string,
  messageId: string,
  read: boolean
): Promise<void> {
  await graphFetch<GraphMessage>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ isRead: read }),
    }
  );
}

export async function archiveOutlookMessage(
  accessToken: string,
  messageId: string,
  knownPreviousFolderId?: string
): Promise<{ messageId: string; previousFolderId?: string }> {
  let previousFolderId: string | undefined = knownPreviousFolderId;
  if (!previousFolderId) {
    try {
      const existing = await graphFetch<GraphMessage>(
        accessToken,
        `/messages/${encodeURIComponent(messageId)}?$select=id,parentFolderId`
      );
      if (existing.parentFolderId) {
        previousFolderId = existing.parentFolderId;
      }
    } catch {
      previousFolderId = 'inbox';
    }
  }

  const moved = await graphFetch<GraphMessage>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/move`,
    {
      method: 'POST',
      body: JSON.stringify({ destinationId: 'archive' }),
    }
  );

  return {
    messageId: moved.id || messageId,
    ...(previousFolderId ? { previousFolderId } : {}),
  };
}

export async function unarchiveOutlookMessage(
  accessToken: string,
  messageId: string,
  destinationFolderId = 'inbox'
): Promise<{ messageId: string }> {
  const moved = await graphFetch<GraphMessage>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/move`,
    {
      method: 'POST',
      body: JSON.stringify({ destinationId: destinationFolderId }),
    }
  );
  return { messageId: moved.id || messageId };
}

export async function setOutlookMessageStar(
  accessToken: string,
  messageId: string,
  starred: boolean
): Promise<MailStarResult> {
  let previousStarred: boolean | undefined;
  try {
    const existing = await graphFetch<GraphMessage>(
      accessToken,
      `/messages/${encodeURIComponent(messageId)}?$select=id,flag`
    );
    if (existing.flag?.flagStatus) {
      previousStarred = existing.flag.flagStatus === 'flagged';
    }
  } catch {
    previousStarred = !starred;
  }

  await graphFetch<GraphMessage>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        flag: { flagStatus: starred ? 'flagged' : 'notFlagged' },
      }),
    }
  );

  return {
    provider: 'outlook',
    messageId,
    starred,
    ...(previousStarred !== undefined ? { previousStarred } : {}),
    updatedAt: Date.now(),
  };
}
