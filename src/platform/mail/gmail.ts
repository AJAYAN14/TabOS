import { getT } from '../../i18n';
import {
  MailServiceError,
  type GmailFilterActionMode,
  type GmailSenderFilter,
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
  type MailUnsubscribeInfo,
} from './types';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
const MAX_BODY_CHARS = 4000;
const MAIL_FETCH_TIMEOUT_MS = 20_000;
const MAX_RETRY_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 350;
const MAX_RETRY_AFTER_MS = 5_000;
const GMAIL_METADATA_CONCURRENCY = 5;
const BASE64_CHUNK_SIZE = 0x8000;

export function extractCleanMailApiError(rawText: string, fallbackStatus?: number): string {
  const fallback = fallbackStatus ? `HTTP ${fallbackStatus}` : 'Mail API error';
  const trimmed = rawText.trim();
  if (!trimmed) return fallback;

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?:
          | string
          | {
              code?: number | string;
              message?: string;
              status?: string;
              errors?: Array<{ reason?: string; message?: string }>;
            };
        error_description?: string;
        message?: string;
      };
      if (typeof parsed.error_description === 'string' && parsed.error_description.trim()) {
        return parsed.error_description.trim().slice(0, 180);
      }
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim().slice(0, 180);
      }
      if (parsed.error && typeof parsed.error === 'object') {
        const reason = parsed.error.errors?.[0]?.reason?.trim();
        const msg = (
          parsed.error.message ||
          parsed.error.errors?.[0]?.message ||
          parsed.error.status ||
          ''
        ).trim();
        if (
          reason === 'userRateLimitExceeded' ||
          reason === 'rateLimitExceeded' ||
          reason === 'concurrentLimitExceeded'
        ) {
          return msg ? `${msg} (${reason})` : `Rate limit exceeded (${reason})`;
        }
        if (msg) return msg.slice(0, 180);
      }
      if (typeof parsed.message === 'string' && parsed.message.trim()) {
        return parsed.message.trim().slice(0, 180);
      }
    } catch {
      // 非标准 JSON 走下方纯文本降级
    }
  }

  const plain = trimmed
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return fallback;
  return plain.length > 180 ? `${plain.slice(0, 180)}…` : plain;
}

export function isTransientRateLimit403(rawText: string): boolean {
  if (!rawText) return false;
  if (
    /dailyLimitExceeded|insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient authentication scopes/i.test(
      rawText
    )
  ) {
    return false;
  }
  return /userRateLimitExceeded|rateLimitExceeded|concurrentLimitExceeded|backendError|User-rate limit exceeded/i.test(
    rawText
  );
}

function computeJitteredBackoffMs(attempt: number, retryAfterRaw: string | null): number {
  const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
  if (Number.isFinite(retryAfterSec) && retryAfterSec > 0) {
    return Math.min(Math.round(retryAfterSec * 1000), MAX_RETRY_AFTER_MS);
  }
  const expCap = Math.min(RETRY_BASE_DELAY_MS * 2 ** attempt, MAX_RETRY_AFTER_MS);
  const jitterFactor = 0.5 + Math.random() * 0.5;
  return Math.max(80, Math.round(expCap * jitterFactor));
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_SIZE) {
    const slice = bytes.subarray(i, i + BASE64_CHUNK_SIZE);
    chunks.push(String.fromCharCode(...slice));
  }
  return btoa(chunks.join(''));
}

export async function fetchMailApi(
  url: string,
  init: RequestInit,
  provider: 'gmail' | 'outlook',
  timeoutMs = MAIL_FETCH_TIMEOUT_MS
): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  const isIdempotent = method === 'GET' || method === 'HEAD' || method === 'PUT' || method === 'DELETE';

  for (let attempt = 0; attempt <= MAX_RETRY_ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal: controller.signal });
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === 'AbortError') {
        throw new MailServiceError('NETWORK_ERROR', `${provider} request timed out`, {
          provider,
        });
      }
      if (isIdempotent && attempt < MAX_RETRY_ATTEMPTS) {
        await new Promise((resolve) =>
          setTimeout(resolve, computeJitteredBackoffMs(attempt, null))
        );
        continue;
      }
      throw new MailServiceError(
        'NETWORK_ERROR',
        err instanceof Error ? err.message : 'Network error',
        { provider }
      );
    }
    clearTimeout(timer);

    const shouldRetryDirectStatus =
      response.status === 429 ||
      (isIdempotent &&
        (response.status === 500 ||
          response.status === 502 ||
          response.status === 503 ||
          response.status === 504));
    if (shouldRetryDirectStatus && attempt < MAX_RETRY_ATTEMPTS) {
      response.body?.cancel().catch(() => {});
      const delayMs = computeJitteredBackoffMs(attempt, response.headers.get('Retry-After'));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      continue;
    }

    // Gmail API 对每用户秒级突发配额超限常返回 HTTP 403 userRateLimitExceeded
    if (response.status === 403 && attempt < MAX_RETRY_ATTEMPTS) {
      const errBodyText = await response.text().catch(() => '');
      if (isTransientRateLimit403(errBodyText)) {
        const delayMs = computeJitteredBackoffMs(attempt, response.headers.get('Retry-After'));
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      return new Response(errBodyText, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    }

    return response;
  }

  throw new MailServiceError('NETWORK_ERROR', 'Request retry limit exceeded', { provider });
}

interface GmailHeader {
  name?: string;
  value?: string;
}

interface GmailMessagePart {
  filename?: string;
  mimeType?: string;
  body?: { attachmentId?: string; size?: number; data?: string };
  parts?: GmailMessagePart[];
}

interface GmailMessageResource {
  id?: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: {
    mimeType?: string;
    headers?: GmailHeader[];
    body?: { data?: string };
    parts?: GmailMessagePart[];
  };
}

interface GmailListResponse {
  messages?: Array<{ id?: string; threadId?: string }>;
}

function getHeader(headers: GmailHeader[] | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  const found = headers.find((h) => h.name?.toLowerCase() === target);
  return (found?.value ?? '').trim();
}

function parseFromField(rawFrom: string): { name: string; email?: string } {
  const trimmed = rawFrom.trim();
  if (!trimmed) return { name: 'Unknown' };
  const angleMatch = trimmed.match(/^(.*?)<([^>]+)>/);
  if (angleMatch) {
    const name = angleMatch[1].replace(/^["']|["']$/g, '').trim();
    const email = angleMatch[2].trim();
    return { name: name || email, email };
  }
  if (trimmed.includes('@')) {
    return { name: trimmed, email: trimmed };
  }
  return { name: trimmed };
}

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function stripHtmlTags(html: string): string {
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

function extractBodyText(payload: GmailMessageResource['payload']): string {
  if (!payload) return '';
  if (payload.body?.data && payload.mimeType === 'text/plain') {
    return decodeBase64Url(payload.body.data);
  }

  const stack: GmailMessagePart[] = [...(payload.parts ?? [])];
  let htmlFallback = '';
  while (stack.length > 0) {
    const part = stack.shift();
    if (!part) continue;
    if (part.mimeType === 'text/plain' && part.body?.data) {
      return decodeBase64Url(part.body.data);
    }
    if (part.mimeType === 'text/html' && part.body?.data && !htmlFallback) {
      htmlFallback = decodeBase64Url(part.body.data);
    }
    if (part.parts?.length) {
      stack.unshift(...part.parts);
    }
  }

  if (htmlFallback) return stripHtmlTags(htmlFallback);
  if (payload.body?.data) {
    const decoded = decodeBase64Url(payload.body.data);
    return payload.mimeType === 'text/html' ? stripHtmlTags(decoded) : decoded;
  }
  return '';
}

export function sanitizeMailBody(text: string, maxChars = MAX_BODY_CHARS): {
  bodyText: string;
  truncated: boolean;
} {
  const masked = text
    .replace(/\b\d{16,19}\b/g, '[REDACTED_CARD]')
    .replace(/\b(password|passwd|secret|token|otp)\s*[:=]\s*\S+/gi, '$1: [REDACTED]');
  const normalized = masked.trim();
  if (normalized.length <= maxChars) {
    return { bodyText: normalized, truncated: false };
  }
  return { bodyText: `${normalized.slice(0, maxChars)}…`, truncated: true };
}

function mapGmailSummary(msg: GmailMessageResource): MailMessageSummary | null {
  if (!msg.id) return null;
  const headers = msg.payload?.headers;
  const subject = getHeader(headers, 'Subject') || '(No Subject)';
  const { name, email } = parseFromField(getHeader(headers, 'From'));
  const rawDate = getHeader(headers, 'Date');
  const timestamp = msg.internalDate
    ? Number.parseInt(msg.internalDate, 10)
    : Date.parse(rawDate) || Date.now();
  const safeTimestamp = Number.isFinite(timestamp) ? timestamp : Date.now();
  const isStarred = Array.isArray(msg.labelIds) && msg.labelIds.includes('STARRED');
  return {
    id: msg.id,
    provider: 'gmail',
    ...(msg.threadId ? { threadId: msg.threadId } : {}),
    subject,
    from: name,
    ...(email ? { fromEmail: email } : {}),
    snippet: (msg.snippet ?? '').trim(),
    date: rawDate || new Date(safeTimestamp).toISOString(),
    timestamp: safeTimestamp,
    unread: Array.isArray(msg.labelIds) && msg.labelIds.includes('UNREAD'),
    ...(isStarred ? { starred: true } : {}),
    webUrl: `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(msg.id)}`,
  };
}

async function gmailFetch<T>(
  accessToken: string,
  path: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetchMailApi(
    `${GMAIL_API_BASE}${path}`,
    {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
    },
    'gmail'
  );

  if (response.status === 401) {
    throw new MailServiceError('TOKEN_EXPIRED', 'Gmail access token expired', {
      provider: 'gmail',
      status: 401,
    });
  }
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const isScopeMissing =
      response.status === 403 &&
      /ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient authentication scopes|insufficient permission/i.test(
        errText
      );
    if (isScopeMissing) {
      throw new MailServiceError(
        'SCOPE_MISSING',
        getT().mailGmailScopeMissing,
        { provider: 'gmail', status: 403 }
      );
    }
    throw new MailServiceError(
      'API_ERROR',
      extractCleanMailApiError(errText, response.status),
      { provider: 'gmail', status: response.status }
    );
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export async function listGmailUnreadIds(
  accessToken: string,
  maxResults = 30
): Promise<string[]> {
  const safeMax = Math.min(Math.max(Math.trunc(maxResults) || 30, 1), 100);
  const listParams = new URLSearchParams({
    maxResults: String(safeMax),
    q: 'is:unread',
  });
  const listData = await gmailFetch<GmailListResponse>(
    accessToken,
    `/messages?${listParams.toString()}`
  );
  return (listData.messages ?? [])
    .map((ref) => ref.id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);
}

export async function batchModifyGmailMessages(
  accessToken: string,
  messageIds: string[],
  labels: { addLabelIds?: string[]; removeLabelIds?: string[] }
): Promise<void> {
  if (messageIds.length === 0) return;
  await gmailFetch<void>(accessToken, '/messages/batchModify', {
    method: 'POST',
    body: JSON.stringify({
      ids: messageIds,
      addLabelIds: labels.addLabelIds ?? [],
      removeLabelIds: labels.removeLabelIds ?? [],
    }),
  });
}

function extractAttachments(payload: GmailMessageResource['payload']): MailAttachmentMeta[] {
  const result: MailAttachmentMeta[] = [];
  if (!payload?.parts?.length) return result;
  const stack: GmailMessagePart[] = [...payload.parts];
  while (stack.length > 0) {
    const part = stack.shift();
    if (!part) continue;
    const filename = (part.filename ?? '').trim();
    if (filename) {
      result.push({
        ...(part.body?.attachmentId ? { id: part.body.attachmentId } : {}),
        filename,
        ...(part.mimeType ? { mimeType: part.mimeType } : {}),
        ...(typeof part.body?.size === 'number' ? { size: part.body.size } : {}),
      });
    }
    if (part.parts?.length) {
      stack.unshift(...part.parts);
    }
  }
  return result;
}

function normalizeGmailDateQuery(value: string): string | null {
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return `${match[1]}/${match[2]}/${match[3]}`;
}

export async function listGmailMessages(
  accessToken: string,
  options: Omit<MailQueryOptions, 'provider'> = {}
): Promise<MailMessageSummary[]> {
  const folder: MailFolder = options.folder ?? 'inbox';
  const qParts: string[] = [];
  if (folder === 'inbox') qParts.push('in:inbox');
  else if (folder === 'sent') qParts.push('in:sent');
  else if (folder === 'drafts') qParts.push('in:draft');
  else if (folder === 'starred') qParts.push('is:starred');
  else if (folder === 'trash') qParts.push('in:trash');
  else if (folder === 'spam') qParts.push('in:spam');
  if (options.unreadOnly) qParts.push('is:unread');
  if (options.hasAttachment) qParts.push('has:attachment');
  if (options.from?.trim()) qParts.push(`from:(${options.from.trim()})`);
  if (options.after) {
    const d = normalizeGmailDateQuery(options.after);
    if (d) qParts.push(`after:${d}`);
  }
  if (options.before) {
    const d = normalizeGmailDateQuery(options.before);
    if (d) qParts.push(`before:${d}`);
  }
  if (options.query?.trim()) qParts.push(options.query.trim());

  const maxResults = Math.max(1, Math.min(30, options.maxResults ?? 15));
  const listParams = new URLSearchParams({
    maxResults: String(maxResults),
  });
  if (qParts.length > 0) {
    listParams.set('q', qParts.join(' '));
  }
  if (folder === 'trash' || folder === 'spam' || folder === 'all') {
    listParams.set('includeSpamTrash', 'true');
  }
  const listData = await gmailFetch<GmailListResponse>(
    accessToken,
    `/messages?${listParams.toString()}`
  );
  const refs = listData.messages ?? [];
  if (refs.length === 0) return [];

  const validRefs = refs.filter(
    (ref): ref is { id: string } => typeof ref.id === 'string' && ref.id.length > 0
  );
  if (validRefs.length === 0) return [];

  const details: GmailMessageResource[] = new Array(validRefs.length);
  let nextIdx = 0;
  const workerCount = Math.min(GMAIL_METADATA_CONCURRENCY, validRefs.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIdx < validRefs.length) {
        const currentIdx = nextIdx;
        nextIdx += 1;
        const ref = validRefs[currentIdx];
        const metaParams = new URLSearchParams({ format: 'metadata' });
        metaParams.append('metadataHeaders', 'Subject');
        metaParams.append('metadataHeaders', 'From');
        metaParams.append('metadataHeaders', 'Date');
        details[currentIdx] = await gmailFetch<GmailMessageResource>(
          accessToken,
          `/messages/${encodeURIComponent(ref.id)}?${metaParams.toString()}`
        );
      }
    })
  );

  return details
    .map(mapGmailSummary)
    .filter((item): item is MailMessageSummary => item !== null)
    .sort((a, b) => b.timestamp - a.timestamp);
}

export function parseListUnsubscribeHeaders(
  headers: GmailHeader[] | undefined
): MailUnsubscribeInfo | undefined {
  const rawList = getHeader(headers, 'List-Unsubscribe');
  if (!rawList) return undefined;
  const rawPost = getHeader(headers, 'List-Unsubscribe-Post');

  const bracketMatches = Array.from(rawList.matchAll(/<([^>]+)>/g)).map((m) => m[1].trim());
  const candidates =
    bracketMatches.length > 0
      ? bracketMatches
      : rawList
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);

  let httpsUrl: string | undefined;
  let mailtoAddress: string | undefined;
  let mailtoSubject: string | undefined;
  let mailtoBody: string | undefined;

  for (const entry of candidates) {
    if (/^https:\/\//i.test(entry) && !httpsUrl) {
      try {
        const parsed = new URL(entry);
        if (parsed.protocol === 'https:') {
          httpsUrl = parsed.toString();
        }
      } catch {
        // 忽略非法退订 URL
      }
      continue;
    }

    if (/^mailto:/i.test(entry) && !mailtoAddress) {
      const withoutScheme = entry.slice('mailto:'.length);
      const qIdx = withoutScheme.indexOf('?');
      const rawAddr = (qIdx >= 0 ? withoutScheme.slice(0, qIdx) : withoutScheme).trim();
      const addr = decodeURIComponentSafe(rawAddr).trim();
      if (addr && addr.includes('@')) {
        mailtoAddress = addr;
        if (qIdx >= 0) {
          const params = new URLSearchParams(withoutScheme.slice(qIdx + 1));
          const subj = params.get('subject')?.trim();
          const body = params.get('body')?.trim();
          if (subj) mailtoSubject = subj;
          if (body) mailtoBody = body;
        }
      }
    }
  }

  if (!httpsUrl && !mailtoAddress) return undefined;
  const oneClick = Boolean(httpsUrl) && /list-unsubscribe\s*=\s*one-click/i.test(rawPost);

  return {
    ...(httpsUrl ? { httpsUrl } : {}),
    ...(mailtoAddress ? { mailtoAddress } : {}),
    ...(mailtoSubject ? { mailtoSubject } : {}),
    ...(mailtoBody ? { mailtoBody } : {}),
    oneClick,
  };
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function mapGmailDetail(resource: GmailMessageResource): MailMessageDetail | null {
  const summary = mapGmailSummary(resource);
  if (!summary) return null;
  const to = getHeader(resource.payload?.headers, 'To');
  const cc = getHeader(resource.payload?.headers, 'Cc');
  const rawBody = extractBodyText(resource.payload) || summary.snippet;
  const { bodyText, truncated } = sanitizeMailBody(rawBody);
  const attachments = extractAttachments(resource.payload);
  const unsubscribe = parseListUnsubscribeHeaders(resource.payload?.headers);
  return {
    ...summary,
    ...(to ? { to } : {}),
    ...(cc ? { cc } : {}),
    bodyText,
    truncated,
    ...(attachments.length > 0 ? { attachments } : {}),
    ...(unsubscribe ? { unsubscribe } : {}),
  };
}

export async function readGmailMessage(
  accessToken: string,
  messageId: string
): Promise<MailMessageDetail> {
  const resource = await gmailFetch<GmailMessageResource>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}?format=full`
  );
  const detail = mapGmailDetail(resource);
  if (!detail) {
    throw new MailServiceError('API_ERROR', 'Invalid Gmail message payload', {
      provider: 'gmail',
    });
  }
  return detail;
}

export async function readGmailThread(
  accessToken: string,
  threadId: string
): Promise<MailThreadDetail> {
  const resource = await gmailFetch<{ id?: string; messages?: GmailMessageResource[] }>(
    accessToken,
    `/threads/${encodeURIComponent(threadId)}?format=full`
  );
  const messages = (resource.messages ?? [])
    .map(mapGmailDetail)
    .filter((item): item is MailMessageDetail => item !== null)
    .sort((a, b) => a.timestamp - b.timestamp);
  return {
    provider: 'gmail',
    threadId: resource.id || threadId,
    subject: messages[0]?.subject || '(No Subject)',
    messages,
  };
}

export async function listGmailLabels(accessToken: string): Promise<MailFolderInfo[]> {
  const data = await gmailFetch<{
    labels?: Array<{
      id?: string;
      name?: string;
      type?: 'system' | 'user';
      messagesUnread?: number;
      messagesTotal?: number;
    }>;
  }>(accessToken, '/labels');
  return (data.labels ?? [])
    .filter((label): label is { id: string; name: string; type?: 'system' | 'user'; messagesUnread?: number; messagesTotal?: number } =>
      Boolean(label.id && label.name)
    )
    .map((label) => ({
      provider: 'gmail' as const,
      id: label.id,
      name: label.name,
      ...(label.type ? { type: label.type } : {}),
      ...(typeof label.messagesUnread === 'number' ? { unreadCount: label.messagesUnread } : {}),
      ...(typeof label.messagesTotal === 'number' ? { totalCount: label.messagesTotal } : {}),
    }));
}

function encodeUtf8HeaderBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  return `=?UTF-8?B?${bytesToBase64(bytes)}?=`;
}

function wrapBase64(b64: string, width = 76): string {
  const clean = b64.replace(/\s+/g, '');
  const parts: string[] = [];
  for (let i = 0; i < clean.length; i += width) {
    parts.push(clean.slice(i, i + width));
  }
  return parts.join('\r\n');
}

function appendMimeBody(
  headerLines: string[],
  body: string,
  attachments?: MailAttachmentInput[]
): string {
  if (!attachments || attachments.length === 0) {
    return [
      ...headerLines,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: 8bit',
      '',
      body,
    ].join('\r\n');
  }

  const boundary = `tabos_boundary_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const lines = [
    ...headerLines,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    body,
  ];
  for (const att of attachments) {
    const safeName = att.filename.replace(/[\r\n"]+/g, ' ').trim() || 'attachment';
    const encodedName = encodeUtf8HeaderBase64(safeName);
    const mimeType = (att.mimeType || 'application/octet-stream').replace(/[\r\n;]+/g, '').trim();
    lines.push(
      `--${boundary}`,
      `Content-Type: ${mimeType}; name="${encodedName}"`,
      `Content-Disposition: attachment; filename="${encodedName}"`,
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(att.contentBase64)
    );
  }
  lines.push(`--${boundary}--`);
  return lines.join('\r\n');
}

function buildReplyRawMime(params: {
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  attachments?: MailAttachmentInput[];
}): string {
  const safeSubject = params.subject.replace(/[\r\n]+/g, ' ').trim();
  const normalizedSubject = /^re:/i.test(safeSubject) ? safeSubject : `Re: ${safeSubject}`;
  const encodedSubject = encodeUtf8HeaderBase64(normalizedSubject);
  const lines = [`To: ${params.to.replace(/[\r\n]+/g, ' ').trim()}`];
  if (params.cc?.trim()) {
    lines.push(`Cc: ${params.cc.replace(/[\r\n]+/g, ' ').trim()}`);
  }
  if (params.bcc?.trim()) {
    lines.push(`Bcc: ${params.bcc.replace(/[\r\n]+/g, ' ').trim()}`);
  }
  lines.push(`Subject: ${encodedSubject}`);
  if (params.inReplyTo) {
    const cleanId = params.inReplyTo.replace(/[\r\n]+/g, '').trim();
    lines.push(`In-Reply-To: ${cleanId}`);
    lines.push(`References: ${cleanId}`);
  }
  return appendMimeBody(lines, params.body, params.attachments);
}

function buildSendRawMime(params: {
  to?: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  attachments?: MailAttachmentInput[];
}): string {
  const safeSubject = params.subject.replace(/[\r\n]+/g, ' ').trim() || '(No Subject)';
  const encodedSubject = encodeUtf8HeaderBase64(safeSubject);
  const lines: string[] = [];
  if (params.to?.trim()) {
    lines.push(`To: ${params.to.replace(/[\r\n]+/g, ' ').trim()}`);
  }
  if (params.cc?.trim()) {
    lines.push(`Cc: ${params.cc.replace(/[\r\n]+/g, ' ').trim()}`);
  }
  if (params.bcc?.trim()) {
    lines.push(`Bcc: ${params.bcc.replace(/[\r\n]+/g, ' ').trim()}`);
  }
  lines.push(`Subject: ${encodedSubject}`);
  return appendMimeBody(lines, params.body, params.attachments);
}

export async function replyGmailMessage(
  accessToken: string,
  payload: MailReplyPayload
): Promise<MailReplyResult> {
  const original = await gmailFetch<GmailMessageResource>(
    accessToken,
    `/messages/${encodeURIComponent(payload.messageId)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Message-ID`
  );
  const headers = original.payload?.headers;
  const to = payload.to?.trim() || getHeader(headers, 'From');
  let cc = payload.cc?.trim() || '';
  if (payload.replyAll) {
    const extraCc = [getHeader(headers, 'To'), getHeader(headers, 'Cc'), cc]
      .filter(Boolean)
      .join(', ');
    cc = extraCc;
  }
  const subject = payload.subject?.trim() || getHeader(headers, 'Subject') || '(No Subject)';
  const messageHeaderId = getHeader(headers, 'Message-ID') || undefined;

  if (!to) {
    throw new MailServiceError('API_ERROR', 'Missing reply recipient', { provider: 'gmail' });
  }

  const raw = encodeBase64Url(
    buildReplyRawMime({
      to,
      cc: cc || undefined,
      bcc: payload.bcc?.trim() || undefined,
      subject,
      body: payload.body,
      inReplyTo: messageHeaderId,
      attachments: payload.attachments,
    })
  );

  const sent = await gmailFetch<{ id?: string }>(accessToken, '/messages/send', {
    method: 'POST',
    body: JSON.stringify({
      raw,
      ...(original.threadId ? { threadId: original.threadId } : {}),
    }),
  });

  return {
    provider: 'gmail',
    messageId: payload.messageId,
    ...(sent.id ? { sentMessageId: sent.id } : {}),
    sentAt: Date.now(),
  };
}

export async function trashGmailMessage(
  accessToken: string,
  messageId: string
): Promise<MailTrashResult> {
  await gmailFetch<GmailMessageResource>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/trash`,
    { method: 'POST' }
  );
  return {
    provider: 'gmail',
    messageId,
    trashedAt: Date.now(),
  };
}

export async function restoreGmailMessage(
  accessToken: string,
  messageId: string
): Promise<MailRestoreResult> {
  await gmailFetch<GmailMessageResource>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/untrash`,
    { method: 'POST' }
  );
  return {
    provider: 'gmail',
    messageId,
    restoredAt: Date.now(),
  };
}

export async function sendGmailMessage(
  accessToken: string,
  payload: Omit<MailSendPayload, 'provider'>
): Promise<MailSendResult> {
  const to = payload.to.trim();
  const body = payload.body.trim();
  if (!to) {
    throw new MailServiceError('API_ERROR', 'Missing recipient address', { provider: 'gmail' });
  }
  if (!body) {
    throw new MailServiceError('API_ERROR', 'Missing email body', { provider: 'gmail' });
  }

  const raw = encodeBase64Url(
    buildSendRawMime({
      to,
      cc: payload.cc?.trim() || undefined,
      bcc: payload.bcc?.trim() || undefined,
      subject: payload.subject,
      body: payload.body,
      attachments: payload.attachments,
    })
  );

  const sent = await gmailFetch<{ id?: string }>(accessToken, '/messages/send', {
    method: 'POST',
    body: JSON.stringify({ raw }),
  });

  return {
    provider: 'gmail',
    ...(sent.id ? { sentMessageId: sent.id } : {}),
    sentAt: Date.now(),
  };
}

export async function createGmailDraft(
  accessToken: string,
  payload: Omit<MailDraftPayload, 'provider'>
): Promise<MailDraftResult> {
  const raw = encodeBase64Url(
    buildSendRawMime({
      to: payload.to?.trim() || undefined,
      cc: payload.cc?.trim() || undefined,
      bcc: payload.bcc?.trim() || undefined,
      subject: payload.subject,
      body: payload.body,
      attachments: payload.attachments,
    })
  );
  const draft = await gmailFetch<{ id?: string }>(accessToken, '/drafts', {
    method: 'POST',
    body: JSON.stringify({ message: { raw } }),
  });
  if (!draft.id) {
    throw new MailServiceError('API_ERROR', 'Failed to create Gmail draft', { provider: 'gmail' });
  }
  return {
    provider: 'gmail',
    draftId: draft.id,
    createdAt: Date.now(),
  };
}

export async function deleteGmailDraft(accessToken: string, draftId: string): Promise<void> {
  await gmailFetch<void>(accessToken, `/drafts/${encodeURIComponent(draftId)}`, {
    method: 'DELETE',
  });
}

export async function forwardGmailMessage(
  accessToken: string,
  payload: Omit<MailForwardPayload, 'provider'>
): Promise<MailForwardResult> {
  const to = payload.to.trim();
  if (!to) {
    throw new MailServiceError('API_ERROR', 'Missing forward recipient', { provider: 'gmail' });
  }
  const original = await readGmailMessage(accessToken, payload.messageId);
  const fwdSubject = /^fwd:/i.test(original.subject)
    ? original.subject
    : `Fwd: ${original.subject}`;
  const headerLines = [
    '---------- Forwarded message ---------',
    `From: ${original.fromEmail ? `${original.from} <${original.fromEmail}>` : original.from}`,
    `Date: ${original.date}`,
    `Subject: ${original.subject}`,
    ...(original.to ? [`To: ${original.to}`] : []),
    '',
    original.bodyText,
  ];
  const fullBody = payload.comment?.trim()
    ? `${payload.comment.trim()}\n\n${headerLines.join('\n')}`
    : headerLines.join('\n');

  const raw = encodeBase64Url(
    buildSendRawMime({
      to,
      cc: payload.cc?.trim() || undefined,
      subject: fwdSubject,
      body: fullBody,
      attachments: payload.attachments,
    })
  );
  const sent = await gmailFetch<{ id?: string }>(accessToken, '/messages/send', {
    method: 'POST',
    body: JSON.stringify({ raw }),
  });
  return {
    provider: 'gmail',
    messageId: payload.messageId,
    ...(sent.id ? { sentMessageId: sent.id } : {}),
    sentAt: Date.now(),
  };
}

export async function markGmailMessageSpam(
  accessToken: string,
  messageId: string,
  spam: boolean
): Promise<MailSpamResult> {
  await gmailFetch<GmailMessageResource>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/modify`,
    {
      method: 'POST',
      body: JSON.stringify({
        addLabelIds: spam ? ['SPAM'] : ['INBOX'],
        removeLabelIds: spam ? ['INBOX'] : ['SPAM'],
      }),
    }
  );
  return {
    provider: 'gmail',
    messageId,
    spam,
    updatedAt: Date.now(),
  };
}

export async function moveGmailMessage(
  accessToken: string,
  messageId: string,
  folderId: string
): Promise<MailMoveResult> {
  let previousLabelIds: string[] | undefined;
  try {
    const existing = await gmailFetch<GmailMessageResource>(
      accessToken,
      `/messages/${encodeURIComponent(messageId)}?format=minimal`
    );
    if (Array.isArray(existing.labelIds)) {
      previousLabelIds = existing.labelIds;
    }
  } catch {
    previousLabelIds = undefined;
  }
  const removeLabelIds = folderId === 'INBOX' ? [] : ['INBOX'];
  await gmailFetch<GmailMessageResource>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/modify`,
    {
      method: 'POST',
      body: JSON.stringify({
        addLabelIds: [folderId],
        removeLabelIds,
      }),
    }
  );
  return {
    provider: 'gmail',
    messageId,
    folderId,
    ...(previousLabelIds ? { previousLabelIds } : {}),
    movedAt: Date.now(),
  };
}

export async function restoreGmailMessageLabels(
  accessToken: string,
  messageId: string,
  addedLabelId: string,
  previousLabelIds?: string[]
): Promise<void> {
  const shouldKeepAdded = previousLabelIds?.includes(addedLabelId);
  const shouldRestoreInbox = !previousLabelIds || previousLabelIds.includes('INBOX');
  await gmailFetch<GmailMessageResource>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/modify`,
    {
      method: 'POST',
      body: JSON.stringify({
        addLabelIds: shouldRestoreInbox ? ['INBOX'] : [],
        removeLabelIds: shouldKeepAdded ? [] : [addedLabelId],
      }),
    }
  );
}

export async function markGmailMessageRead(
  accessToken: string,
  messageId: string,
  read: boolean
): Promise<void> {
  await gmailFetch<GmailMessageResource>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/modify`,
    {
      method: 'POST',
      body: JSON.stringify({
        addLabelIds: read ? [] : ['UNREAD'],
        removeLabelIds: read ? ['UNREAD'] : [],
      }),
    }
  );
}

export async function archiveGmailMessage(
  accessToken: string,
  messageId: string
): Promise<{ messageId: string }> {
  await gmailFetch<GmailMessageResource>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/modify`,
    {
      method: 'POST',
      body: JSON.stringify({
        removeLabelIds: ['INBOX'],
      }),
    }
  );
  return { messageId };
}

export async function unarchiveGmailMessage(
  accessToken: string,
  messageId: string
): Promise<{ messageId: string }> {
  await gmailFetch<GmailMessageResource>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/modify`,
    {
      method: 'POST',
      body: JSON.stringify({
        addLabelIds: ['INBOX'],
      }),
    }
  );
  return { messageId };
}

export async function setGmailMessageStar(
  accessToken: string,
  messageId: string,
  starred: boolean
): Promise<MailStarResult> {
  let previousStarred: boolean | undefined;
  try {
    const existing = await gmailFetch<GmailMessageResource>(
      accessToken,
      `/messages/${encodeURIComponent(messageId)}?format=minimal`
    );
    if (Array.isArray(existing.labelIds)) {
      previousStarred = existing.labelIds.includes('STARRED');
    }
  } catch {
    previousStarred = !starred;
  }

  await gmailFetch<GmailMessageResource>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/modify`,
    {
      method: 'POST',
      body: JSON.stringify({
        addLabelIds: starred ? ['STARRED'] : [],
        removeLabelIds: starred ? [] : ['STARRED'],
      }),
    }
  );

  return {
    provider: 'gmail',
    messageId,
    starred,
    ...(previousStarred !== undefined ? { previousStarred } : {}),
    updatedAt: Date.now(),
  };
}

interface GmailFilterResource {
  id?: string;
  criteria?: {
    from?: string;
    query?: string;
  };
  action?: {
    addLabelIds?: string[];
    removeLabelIds?: string[];
  };
}

export async function listGmailFilters(accessToken: string): Promise<GmailSenderFilter[]> {
  const data = await gmailFetch<{ filter?: GmailFilterResource[] }>(
    accessToken,
    '/settings/filters'
  );
  return (data.filter ?? [])
    .filter((f): f is GmailFilterResource & { id: string } => typeof f.id === 'string' && f.id.length > 0)
    .map((f) => ({
      id: f.id,
      from: (f.criteria?.from ?? '').trim(),
      ...(f.criteria?.query ? { query: f.criteria.query } : {}),
      ...(f.action?.addLabelIds?.length ? { addLabelIds: f.action.addLabelIds } : {}),
      ...(f.action?.removeLabelIds?.length ? { removeLabelIds: f.action.removeLabelIds } : {}),
    }));
}

export function buildGmailFilterActionPayload(mode: GmailFilterActionMode): {
  addLabelIds?: string[];
  removeLabelIds: string[];
} {
  if (mode === 'spam') {
    return { addLabelIds: ['SPAM'], removeLabelIds: ['INBOX'] };
  }
  if (mode === 'archive') {
    return { removeLabelIds: ['INBOX'] };
  }
  return { addLabelIds: ['TRASH'], removeLabelIds: ['INBOX'] };
}

export async function createGmailFilter(
  accessToken: string,
  from: string,
  mode: GmailFilterActionMode = 'trash'
): Promise<GmailSenderFilter> {
  const normalizedFrom = from.trim();
  if (!normalizedFrom) {
    throw new MailServiceError('API_ERROR', 'Missing filter sender address', {
      provider: 'gmail',
    });
  }
  const created = await gmailFetch<GmailFilterResource>(accessToken, '/settings/filters', {
    method: 'POST',
    body: JSON.stringify({
      criteria: { from: normalizedFrom },
      action: buildGmailFilterActionPayload(mode),
    }),
  });
  if (!created.id) {
    throw new MailServiceError('API_ERROR', 'Failed to create Gmail filter', {
      provider: 'gmail',
    });
  }
  return {
    id: created.id,
    from: created.criteria?.from?.trim() || normalizedFrom,
    ...(created.action?.addLabelIds?.length ? { addLabelIds: created.action.addLabelIds } : {}),
    ...(created.action?.removeLabelIds?.length ? { removeLabelIds: created.action.removeLabelIds } : {}),
  };
}

export async function deleteGmailFilter(accessToken: string, filterId: string): Promise<void> {
  await gmailFetch<void>(accessToken, `/settings/filters/${encodeURIComponent(filterId)}`, {
    method: 'DELETE',
  });
}
