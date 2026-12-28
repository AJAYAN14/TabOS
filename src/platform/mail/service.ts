import type { MailSettings } from '../../types';
import {
  archiveGmailMessage,
  batchModifyGmailMessages,
  createGmailDraft,
  deleteGmailDraft,
  forwardGmailMessage,
  listGmailLabels,
  listGmailMessages,
  listGmailUnreadIds,
  markGmailMessageRead,
  markGmailMessageSpam,
  moveGmailMessage,
  readGmailMessage,
  readGmailThread,
  replyGmailMessage,
  restoreGmailMessage,
  restoreGmailMessageLabels,
  sendGmailMessage,
  setGmailMessageStar,
  trashGmailMessage,
  unarchiveGmailMessage,
} from './gmail';
import {
  connectMailAccount,
  getValidMailAccessToken,
} from './oauth';
import {
  archiveOutlookMessage,
  createOutlookDraft,
  deleteOutlookDraft,
  forwardOutlookMessage,
  listOutlookFolders,
  listOutlookMessages,
  markOutlookMessageRead,
  markOutlookMessageSpam,
  moveOutlookMessage,
  readOutlookMessage,
  readOutlookThread,
  replyOutlookMessage,
  restoreOutlookMessage,
  sendOutlookMessage,
  setOutlookMessageStar,
  trashOutlookMessage,
  unarchiveOutlookMessage,
} from './outlook';
import {
  isMailTokenExpired,
  loadMailToken,
  removeMailToken,
} from './tokenStore';
import {
  MailServiceError,
  type MailAccountStatus,
  type MailArchiveResult,
  type MailBatchItemFailure,
  type MailBatchRestoreResult,
  type MailBatchTrashResult,
  type MailDraftPayload,
  type MailDraftResult,
  type MailFolderInfo,
  type MailForwardPayload,
  type MailForwardResult,
  type MailItemTarget,
  type MailMarkReadResult,
  type MailMessageDetail,
  type MailMessageSummary,
  type MailMoveResult,
  type MailProvider,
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
  type MailUnarchiveResult,
} from './types';

export const DEFAULT_MAIL_SETTINGS: MailSettings = {
  gmail: { clientId: '', enabled: true },
  outlook: { clientId: '', enabled: true },
};

const mailDataListeners = new Set<(provider?: MailProvider) => void>();

function notifyMailDataChange(provider?: MailProvider): void {
  mailDataListeners.forEach((listener) => listener(provider));
}

export function subscribeMailDataChange(
  listener: (provider?: MailProvider) => void
): () => void {
  mailDataListeners.add(listener);
  return () => {
    mailDataListeners.delete(listener);
  };
}

function notifyUpdatedProviders(items: ReadonlyArray<{ provider: MailProvider }>): void {
  if (items.length === 0) return;
  const providers = new Set(items.map((item) => item.provider));
  if (providers.size === 1) {
    notifyMailDataChange(items[0].provider);
  } else {
    notifyMailDataChange();
  }
}

export async function getMailAccountStatus(provider: MailProvider): Promise<MailAccountStatus> {
  const token = await loadMailToken(provider);
  if (!token) {
    return { provider, connected: false, expired: false };
  }
  return {
    provider,
    connected: true,
    expired: isMailTokenExpired(token),
    ...(token.accountEmail ? { accountEmail: token.accountEmail } : {}),
    expiresAt: token.expiresAt,
    updatedAt: token.updatedAt,
  };
}

export async function getAllMailAccountStatuses(): Promise<Record<MailProvider, MailAccountStatus>> {
  const [gmail, outlook] = await Promise.all([
    getMailAccountStatus('gmail'),
    getMailAccountStatus('outlook'),
  ]);
  return { gmail, outlook };
}

export async function connectProviderAccount(
  provider: MailProvider,
  clientId: string
): Promise<MailAccountStatus> {
  const record = await connectMailAccount(provider, clientId);
  return {
    provider,
    connected: true,
    expired: false,
    ...(record.accountEmail ? { accountEmail: record.accountEmail } : {}),
    expiresAt: record.expiresAt,
    updatedAt: record.updatedAt,
  };
}

export async function disconnectProviderAccount(provider: MailProvider): Promise<void> {
  await removeMailToken(provider);
}

function getClientId(mailSettings: MailSettings | undefined, provider: MailProvider): string {
  return (mailSettings?.[provider]?.clientId ?? '').trim();
}

export async function queryMailMessages(
  options: MailQueryOptions,
  mailSettings?: MailSettings
): Promise<{
  messages: MailMessageSummary[];
  errors: Array<{ provider: MailProvider; message: string; code: string }>;
}> {
  const targetProviders: MailProvider[] =
    options.provider && options.provider !== 'all'
      ? [options.provider]
      : (['gmail', 'outlook'] as const).filter(
          (provider) => mailSettings?.[provider]?.enabled !== false
        );

  const messages: MailMessageSummary[] = [];
  const errors: Array<{ provider: MailProvider; message: string; code: string }> = [];

  await Promise.all(
    targetProviders.map(async (provider) => {
      const tokenRecord = await loadMailToken(provider);
      if (!tokenRecord) {
        if (options.provider && options.provider !== 'all') {
          errors.push({
            provider,
            code: 'NOT_CONNECTED',
            message: `${provider} is not connected`,
          });
        }
        return;
      }

      try {
        const accessToken = await getValidMailAccessToken(
          provider,
          getClientId(mailSettings, provider)
        );
        const list =
          provider === 'gmail'
            ? await listGmailMessages(accessToken, options)
            : await listOutlookMessages(accessToken, options);
        messages.push(...list);
      } catch (err) {
        if (err instanceof MailServiceError) {
          errors.push({ provider, code: err.code, message: err.message });
        } else {
          errors.push({
            provider,
            code: 'API_ERROR',
            message: err instanceof Error ? err.message : 'Unknown error',
          });
        }
      }
    })
  );

  messages.sort((a, b) => b.timestamp - a.timestamp);
  const limit = Math.max(1, Math.min(30, options.maxResults ?? 15));
  return { messages: messages.slice(0, limit), errors };
}

export async function readMailMessage(
  provider: MailProvider,
  messageId: string,
  mailSettings?: MailSettings
): Promise<MailMessageDetail> {
  const accessToken = await getValidMailAccessToken(
    provider,
    getClientId(mailSettings, provider)
  );
  return provider === 'gmail'
    ? readGmailMessage(accessToken, messageId)
    : readOutlookMessage(accessToken, messageId);
}

export async function readMailThread(
  provider: MailProvider,
  threadId: string,
  mailSettings?: MailSettings
): Promise<MailThreadDetail> {
  const accessToken = await getValidMailAccessToken(
    provider,
    getClientId(mailSettings, provider)
  );
  return provider === 'gmail'
    ? readGmailThread(accessToken, threadId)
    : readOutlookThread(accessToken, threadId);
}

export async function listMailFolders(
  provider: MailProvider | 'all' = 'all',
  mailSettings?: MailSettings
): Promise<{
  folders: MailFolderInfo[];
  errors: Array<{ provider: MailProvider; message: string; code: string }>;
}> {
  const targets: MailProvider[] =
    provider !== 'all'
      ? [provider]
      : (['gmail', 'outlook'] as const).filter(
          (p) => mailSettings?.[p]?.enabled !== false
        );

  const folders: MailFolderInfo[] = [];
  const errors: Array<{ provider: MailProvider; message: string; code: string }> = [];

  await Promise.all(
    targets.map(async (p) => {
      const tokenRecord = await loadMailToken(p);
      if (!tokenRecord) {
        if (provider !== 'all') {
          errors.push({ provider: p, code: 'NOT_CONNECTED', message: `${p} is not connected` });
        }
        return;
      }
      try {
        const accessToken = await getValidMailAccessToken(p, getClientId(mailSettings, p));
        const list =
          p === 'gmail'
            ? await listGmailLabels(accessToken)
            : await listOutlookFolders(accessToken);
        folders.push(...list);
      } catch (err) {
        if (err instanceof MailServiceError) {
          errors.push({ provider: p, code: err.code, message: err.message });
        } else {
          errors.push({
            provider: p,
            code: 'API_ERROR',
            message: err instanceof Error ? err.message : 'Unknown error',
          });
        }
      }
    })
  );

  return { folders, errors };
}

export async function sendMailReply(
  payload: MailReplyPayload,
  mailSettings?: MailSettings
): Promise<MailReplyResult> {
  const accessToken = await getValidMailAccessToken(
    payload.provider,
    getClientId(mailSettings, payload.provider)
  );
  const result =
    payload.provider === 'gmail'
      ? await replyGmailMessage(accessToken, payload)
      : await replyOutlookMessage(accessToken, payload);
  notifyMailDataChange(payload.provider);
  return result;
}

export async function trashMailMessage(
  provider: MailProvider,
  messageId: string,
  mailSettings?: MailSettings
): Promise<MailTrashResult> {
  const accessToken = await getValidMailAccessToken(
    provider,
    getClientId(mailSettings, provider)
  );
  const result =
    provider === 'gmail'
      ? await trashGmailMessage(accessToken, messageId)
      : await trashOutlookMessage(accessToken, messageId);
  notifyMailDataChange(provider);
  return result;
}

export async function restoreMailMessage(
  provider: MailProvider,
  messageId: string,
  mailSettings?: MailSettings,
  previousFolderId?: string
): Promise<MailRestoreResult> {
  const accessToken = await getValidMailAccessToken(
    provider,
    getClientId(mailSettings, provider)
  );
  const result =
    provider === 'gmail'
      ? await restoreGmailMessage(accessToken, messageId)
      : await restoreOutlookMessage(accessToken, messageId, previousFolderId);
  notifyMailDataChange(provider);
  return result;
}

export async function sendNewMail(
  payload: MailSendPayload,
  mailSettings?: MailSettings
): Promise<MailSendResult> {
  const accessToken = await getValidMailAccessToken(
    payload.provider,
    getClientId(mailSettings, payload.provider)
  );
  const result =
    payload.provider === 'gmail'
      ? await sendGmailMessage(accessToken, payload)
      : await sendOutlookMessage(accessToken, payload);
  notifyMailDataChange(payload.provider);
  return result;
}

export async function markMailMessagesRead(
  params: {
    provider?: MailProvider | 'all';
    items?: MailItemTarget[];
    read: boolean;
    markAllUnread?: boolean;
    maxResults?: number;
  },
  mailSettings?: MailSettings
): Promise<MailMarkReadResult> {
  const updated: MailMarkReadResult['updated'] = [];
  const failed: MailBatchItemFailure[] = [];

  let targets: MailItemTarget[] = params.items ? [...params.items] : [];
  const maxBatch = params.maxResults ?? 30;
  const tokenCache = new Map<MailProvider, string>();
  const getToken = async (provider: MailProvider): Promise<string> => {
    const cached = tokenCache.get(provider);
    if (cached) return cached;
    const tok = await getValidMailAccessToken(provider, getClientId(mailSettings, provider));
    tokenCache.set(provider, tok);
    return tok;
  };

  if (params.markAllUnread && targets.length === 0) {
    const statuses = await getAllMailAccountStatuses();
    const providers: MailProvider[] =
      params.provider && params.provider !== 'all' ? [params.provider] : ['gmail', 'outlook'];
    const activeProviders = providers.filter((p) => statuses[p].connected);

    if (activeProviders.length === 0) {
      for (const p of providers) {
        failed.push({
          provider: p,
          messageId: 'query',
          error: `${p} is not connected`,
        });
      }
    } else {
      const discovered = await Promise.all(
        activeProviders.map(async (p) => {
          try {
            if (p === 'gmail') {
              const accessToken = await getToken('gmail');
              const ids = await listGmailUnreadIds(accessToken, maxBatch);
              return ids.map((id) => ({
                provider: 'gmail' as const,
                messageId: id,
                previousUnread: true,
              }));
            }
            const queried = await queryMailMessages(
              {
                provider: 'outlook',
                unreadOnly: true,
                maxResults: maxBatch,
              },
              mailSettings
            );
            for (const qErr of queried.errors) {
              failed.push({
                provider: qErr.provider,
                messageId: 'query',
                error: qErr.message,
              });
            }
            return queried.messages.map((m) => ({
              provider: m.provider,
              messageId: m.id,
              subject: m.subject,
              from: m.from,
              previousUnread: m.unread,
            }));
          } catch (err) {
            failed.push({
              provider: p,
              messageId: 'query',
              error: err instanceof Error ? err.message : String(err),
            });
            return [];
          }
        })
      );
      targets = discovered.flat();
    }
  }

  const gmailTargets = targets.filter((t) => t.provider === 'gmail');
  const outlookTargets = targets.filter((t) => t.provider === 'outlook');

  if (gmailTargets.length > 0) {
    try {
      const accessToken = await getToken('gmail');
      await batchModifyGmailMessages(
        accessToken,
        gmailTargets.map((t) => t.messageId),
        {
          addLabelIds: params.read ? [] : ['UNREAD'],
          removeLabelIds: params.read ? ['UNREAD'] : [],
        }
      );
      for (const item of gmailTargets) {
        updated.push({
          provider: 'gmail',
          messageId: item.messageId,
          previousUnread:
            typeof item.previousUnread === 'boolean' ? item.previousUnread : !params.read,
        });
      }
    } catch {
      const accessToken = await getToken('gmail').catch(() => null);
      if (!accessToken) {
        for (const item of gmailTargets) {
          failed.push({
            provider: 'gmail',
            messageId: item.messageId,
            error: 'Failed to get Gmail access token',
          });
        }
      } else {
        await Promise.all(
          gmailTargets.map(async (item) => {
            try {
              await markGmailMessageRead(accessToken, item.messageId, params.read);
              updated.push({
                provider: 'gmail',
                messageId: item.messageId,
                previousUnread:
                  typeof item.previousUnread === 'boolean' ? item.previousUnread : !params.read,
              });
            } catch (err) {
              failed.push({
                provider: 'gmail',
                messageId: item.messageId,
                error: err instanceof Error ? err.message : String(err),
              });
            }
          })
        );
      }
    }
  }

  if (outlookTargets.length > 0) {
    await Promise.all(
      outlookTargets.map(async (item) => {
        try {
          const accessToken = await getToken('outlook');
          await markOutlookMessageRead(accessToken, item.messageId, params.read);
          updated.push({
            provider: 'outlook',
            messageId: item.messageId,
            previousUnread:
              typeof item.previousUnread === 'boolean' ? item.previousUnread : !params.read,
          });
        } catch (err) {
          failed.push({
            provider: 'outlook',
            messageId: item.messageId,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      })
    );
  }

  notifyUpdatedProviders(updated);
  return {
    updated,
    failed,
    read: params.read,
    updatedAt: Date.now(),
  };
}

export async function batchTrashMailMessages(
  items: MailItemTarget[],
  mailSettings?: MailSettings
): Promise<MailBatchTrashResult> {
  const tokenCache = new Map<MailProvider, string>();
  const getToken = async (provider: MailProvider): Promise<string> => {
    const cached = tokenCache.get(provider);
    if (cached) return cached;
    const tok = await getValidMailAccessToken(provider, getClientId(mailSettings, provider));
    tokenCache.set(provider, tok);
    return tok;
  };

  const trashed: MailBatchTrashResult['trashed'] = [];
  const failed: MailBatchItemFailure[] = [];

  await Promise.all(
    items.map(async (item) => {
      try {
        const accessToken = await getToken(item.provider);
        const res =
          item.provider === 'gmail'
            ? await trashGmailMessage(accessToken, item.messageId)
            : await trashOutlookMessage(accessToken, item.messageId);
        trashed.push({
          provider: res.provider,
          messageId: res.messageId,
          originalMessageId: item.messageId,
          ...(res.previousFolderId ? { previousFolderId: res.previousFolderId } : {}),
        });
      } catch (err) {
        failed.push({
          provider: item.provider,
          messageId: item.messageId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })
  );

  notifyUpdatedProviders(trashed);
  return {
    trashed,
    failed,
    trashedAt: Date.now(),
  };
}

export async function batchRestoreMailMessages(
  items: Array<{ provider: MailProvider; messageId: string; previousFolderId?: string }>,
  mailSettings?: MailSettings
): Promise<MailBatchRestoreResult> {
  const tokenCache = new Map<MailProvider, string>();
  const getToken = async (provider: MailProvider): Promise<string> => {
    const cached = tokenCache.get(provider);
    if (cached) return cached;
    const tok = await getValidMailAccessToken(provider, getClientId(mailSettings, provider));
    tokenCache.set(provider, tok);
    return tok;
  };

  const restored: MailRestoreResult[] = [];
  const failed: MailBatchItemFailure[] = [];

  await Promise.all(
    items.map(async (item) => {
      try {
        const accessToken = await getToken(item.provider);
        const res =
          item.provider === 'gmail'
            ? await restoreGmailMessage(accessToken, item.messageId)
            : await restoreOutlookMessage(accessToken, item.messageId, item.previousFolderId);
        restored.push(res);
      } catch (err) {
        failed.push({
          provider: item.provider,
          messageId: item.messageId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })
  );

  notifyUpdatedProviders(restored);
  return { restored, failed };
}

export async function archiveMailMessages(
  items: MailItemTarget[],
  mailSettings?: MailSettings
): Promise<MailArchiveResult> {
  const tokenCache = new Map<MailProvider, string>();
  const getToken = async (provider: MailProvider): Promise<string> => {
    const cached = tokenCache.get(provider);
    if (cached) return cached;
    const tok = await getValidMailAccessToken(provider, getClientId(mailSettings, provider));
    tokenCache.set(provider, tok);
    return tok;
  };

  const archived: MailArchiveResult['archived'] = [];
  const failed: MailBatchItemFailure[] = [];

  for (const item of items) {
    try {
      const accessToken = await getToken(item.provider);
      if (item.provider === 'gmail') {
        const res = await archiveGmailMessage(accessToken, item.messageId);
        archived.push({
          provider: 'gmail',
          messageId: res.messageId,
          originalMessageId: item.messageId,
        });
      } else {
        const res = await archiveOutlookMessage(accessToken, item.messageId);
        archived.push({
          provider: 'outlook',
          messageId: res.messageId,
          originalMessageId: item.messageId,
          ...(res.previousFolderId ? { previousFolderId: res.previousFolderId } : {}),
        });
      }
    } catch (err) {
      failed.push({
        provider: item.provider,
        messageId: item.messageId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  notifyUpdatedProviders(archived);
  return {
    archived,
    failed,
    archivedAt: Date.now(),
  };
}

export async function unarchiveMailMessages(
  items: Array<{ provider: MailProvider; messageId: string; previousFolderId?: string }>,
  mailSettings?: MailSettings
): Promise<MailUnarchiveResult> {
  const tokenCache = new Map<MailProvider, string>();
  const getToken = async (provider: MailProvider): Promise<string> => {
    const cached = tokenCache.get(provider);
    if (cached) return cached;
    const tok = await getValidMailAccessToken(provider, getClientId(mailSettings, provider));
    tokenCache.set(provider, tok);
    return tok;
  };

  const restored: MailUnarchiveResult['restored'] = [];
  const failed: MailBatchItemFailure[] = [];

  for (const item of items) {
    try {
      const accessToken = await getToken(item.provider);
      if (item.provider === 'gmail') {
        const res = await unarchiveGmailMessage(accessToken, item.messageId);
        restored.push({ provider: 'gmail', messageId: res.messageId });
      } else {
        const res = await unarchiveOutlookMessage(
          accessToken,
          item.messageId,
          item.previousFolderId
        );
        restored.push({ provider: 'outlook', messageId: res.messageId });
      }
    } catch (err) {
      failed.push({
        provider: item.provider,
        messageId: item.messageId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  notifyUpdatedProviders(restored);
  return {
    restored,
    failed,
    restoredAt: Date.now(),
  };
}

export async function starMailMessage(
  params: { provider: MailProvider; messageId: string; starred: boolean },
  mailSettings?: MailSettings
): Promise<MailStarResult> {
  const accessToken = await getValidMailAccessToken(
    params.provider,
    getClientId(mailSettings, params.provider)
  );
  const result =
    params.provider === 'gmail'
      ? await setGmailMessageStar(accessToken, params.messageId, params.starred)
      : await setOutlookMessageStar(accessToken, params.messageId, params.starred);
  notifyMailDataChange(params.provider);
  return result;
}

export async function createMailDraft(
  payload: MailDraftPayload,
  mailSettings?: MailSettings
): Promise<MailDraftResult> {
  const accessToken = await getValidMailAccessToken(
    payload.provider,
    getClientId(mailSettings, payload.provider)
  );
  const result =
    payload.provider === 'gmail'
      ? await createGmailDraft(accessToken, payload)
      : await createOutlookDraft(accessToken, payload);
  notifyMailDataChange(payload.provider);
  return result;
}

export async function deleteMailDraft(
  provider: MailProvider,
  draftId: string,
  mailSettings?: MailSettings
): Promise<void> {
  const accessToken = await getValidMailAccessToken(
    provider,
    getClientId(mailSettings, provider)
  );
  if (provider === 'gmail') {
    await deleteGmailDraft(accessToken, draftId);
  } else {
    await deleteOutlookDraft(accessToken, draftId);
  }
  notifyMailDataChange(provider);
}

export async function forwardMailMessage(
  payload: MailForwardPayload,
  mailSettings?: MailSettings
): Promise<MailForwardResult> {
  const accessToken = await getValidMailAccessToken(
    payload.provider,
    getClientId(mailSettings, payload.provider)
  );
  const result =
    payload.provider === 'gmail'
      ? await forwardGmailMessage(accessToken, payload)
      : await forwardOutlookMessage(accessToken, payload);
  notifyMailDataChange(payload.provider);
  return result;
}

export async function markMailMessageSpam(
  params: {
    provider: MailProvider;
    messageId: string;
    spam: boolean;
    previousFolderId?: string;
  },
  mailSettings?: MailSettings
): Promise<MailSpamResult> {
  const accessToken = await getValidMailAccessToken(
    params.provider,
    getClientId(mailSettings, params.provider)
  );
  const result =
    params.provider === 'gmail'
      ? await markGmailMessageSpam(accessToken, params.messageId, params.spam)
      : await markOutlookMessageSpam(
          accessToken,
          params.messageId,
          params.spam,
          params.previousFolderId
        );
  notifyMailDataChange(params.provider);
  return result;
}

export async function moveMailMessage(
  params: { provider: MailProvider; messageId: string; folderId: string },
  mailSettings?: MailSettings
): Promise<MailMoveResult> {
  const accessToken = await getValidMailAccessToken(
    params.provider,
    getClientId(mailSettings, params.provider)
  );
  const result =
    params.provider === 'gmail'
      ? await moveGmailMessage(accessToken, params.messageId, params.folderId)
      : await moveOutlookMessage(accessToken, params.messageId, params.folderId);
  notifyMailDataChange(params.provider);
  return result;
}

export async function undoMoveMailMessage(
  params: {
    provider: MailProvider;
    messageId: string;
    folderId: string;
    previousFolderId?: string;
    previousLabelIds?: string[];
  },
  mailSettings?: MailSettings
): Promise<void> {
  const accessToken = await getValidMailAccessToken(
    params.provider,
    getClientId(mailSettings, params.provider)
  );
  if (params.provider === 'gmail') {
    await restoreGmailMessageLabels(
      accessToken,
      params.messageId,
      params.folderId,
      params.previousLabelIds
    );
  } else {
    await moveOutlookMessage(
      accessToken,
      params.messageId,
      params.previousFolderId || 'inbox'
    );
  }
  notifyMailDataChange(params.provider);
}
