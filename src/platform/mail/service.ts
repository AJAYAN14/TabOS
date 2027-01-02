import type { MailSettings } from '../../types';
import { getT } from '../../i18n';
import {
  archiveGmailMessage,
  batchModifyGmailMessages,
  createGmailDraft,
  createGmailFilter,
  deleteGmailDraft,
  deleteGmailFilter,
  fetchMailApi,
  forwardGmailMessage,
  listGmailFilters,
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
  hasGmailSettingsScope,
} from './oauth';
import { requestHostOriginPermission } from '../browser';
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
  type GmailBlockSendersResult,
  type GmailFilterActionMode,
  type GmailSenderFilter,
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
  type MailUnsubscribeItemResult,
  type MailUnsubscribeTarget,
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

async function executeWithTokenRetry<T>(
  provider: MailProvider,
  mailSettings: MailSettings | undefined,
  runner: (accessToken: string) => Promise<T>
): Promise<T> {
  const clientId = getClientId(mailSettings, provider);
  const accessToken = await getValidMailAccessToken(provider, clientId);
  try {
    return await runner(accessToken);
  } catch (err) {
    if (err instanceof MailServiceError && err.code === 'TOKEN_EXPIRED' && err.status === 401) {
      const refreshedToken = await getValidMailAccessToken(provider, clientId, {
        forceRefresh: true,
      });
      return runner(refreshedToken);
    }
    throw err;
  }
}

type MailQueryResult = {
  messages: MailMessageSummary[];
  errors: Array<{ provider: MailProvider; message: string; code: string }>;
};

const inFlightMailQueries = new Map<string, Promise<MailQueryResult>>();

function buildMailQuerySignature(
  options: MailQueryOptions,
  mailSettings?: MailSettings
): string {
  return JSON.stringify({
    provider: options.provider ?? 'all',
    folder: options.folder ?? 'inbox',
    query: options.query?.trim() ?? '',
    from: options.from?.trim() ?? '',
    after: options.after?.trim() ?? '',
    before: options.before?.trim() ?? '',
    hasAttachment: Boolean(options.hasAttachment),
    unreadOnly: Boolean(options.unreadOnly),
    maxResults: options.maxResults ?? 15,
    gmailEnabled: mailSettings?.gmail?.enabled !== false,
    outlookEnabled: mailSettings?.outlook?.enabled !== false,
  });
}

export async function queryMailMessages(
  options: MailQueryOptions,
  mailSettings?: MailSettings
): Promise<MailQueryResult> {
  const signature = buildMailQuerySignature(options, mailSettings);
  const existingFlight = inFlightMailQueries.get(signature);
  if (existingFlight) {
    return existingFlight;
  }

  const queryPromise = (async (): Promise<MailQueryResult> => {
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
          const list = await executeWithTokenRetry(provider, mailSettings, (accessToken) =>
            provider === 'gmail'
              ? listGmailMessages(accessToken, options)
              : listOutlookMessages(accessToken, options)
          );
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
  })().finally(() => {
    inFlightMailQueries.delete(signature);
  });

  inFlightMailQueries.set(signature, queryPromise);
  return queryPromise;
}

export async function readMailMessage(
  provider: MailProvider,
  messageId: string,
  mailSettings?: MailSettings
): Promise<MailMessageDetail> {
  return executeWithTokenRetry(provider, mailSettings, (accessToken) =>
    provider === 'gmail'
      ? readGmailMessage(accessToken, messageId)
      : readOutlookMessage(accessToken, messageId)
  );
}

export async function readMailThread(
  provider: MailProvider,
  threadId: string,
  mailSettings?: MailSettings
): Promise<MailThreadDetail> {
  return executeWithTokenRetry(provider, mailSettings, (accessToken) =>
    provider === 'gmail'
      ? readGmailThread(accessToken, threadId)
      : readOutlookThread(accessToken, threadId)
  );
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
        const list = await executeWithTokenRetry(p, mailSettings, (accessToken) =>
          p === 'gmail'
            ? listGmailLabels(accessToken)
            : listOutlookFolders(accessToken)
        );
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
  const result = await executeWithTokenRetry(payload.provider, mailSettings, (accessToken) =>
    payload.provider === 'gmail'
      ? replyGmailMessage(accessToken, payload)
      : replyOutlookMessage(accessToken, payload)
  );
  notifyMailDataChange(payload.provider);
  return result;
}

export async function trashMailMessage(
  provider: MailProvider,
  messageId: string,
  mailSettings?: MailSettings
): Promise<MailTrashResult> {
  const result = await executeWithTokenRetry(provider, mailSettings, (accessToken) =>
    provider === 'gmail'
      ? trashGmailMessage(accessToken, messageId)
      : trashOutlookMessage(accessToken, messageId)
  );
  notifyMailDataChange(provider);
  return result;
}

export async function restoreMailMessage(
  provider: MailProvider,
  messageId: string,
  mailSettings?: MailSettings,
  previousFolderId?: string
): Promise<MailRestoreResult> {
  const result = await executeWithTokenRetry(provider, mailSettings, (accessToken) =>
    provider === 'gmail'
      ? restoreGmailMessage(accessToken, messageId)
      : restoreOutlookMessage(accessToken, messageId, previousFolderId)
  );
  notifyMailDataChange(provider);
  return result;
}

export async function sendNewMail(
  payload: MailSendPayload,
  mailSettings?: MailSettings
): Promise<MailSendResult> {
  const result = await executeWithTokenRetry(payload.provider, mailSettings, (accessToken) =>
    payload.provider === 'gmail'
      ? sendGmailMessage(accessToken, payload)
      : sendOutlookMessage(accessToken, payload)
  );
  notifyMailDataChange(payload.provider);
  return result;
}

const MAIL_BATCH_CONCURRENCY = 6;
const MAIL_FILTER_CONCURRENCY = 4;

function createTokenResolver(
  mailSettings?: MailSettings
): (provider: MailProvider) => Promise<string> {
  const tokenPromiseCache = new Map<MailProvider, Promise<string>>();
  return (provider: MailProvider): Promise<string> => {
    const cached = tokenPromiseCache.get(provider);
    if (cached) return cached;
    const promise = getValidMailAccessToken(provider, getClientId(mailSettings, provider)).catch(
      (err) => {
        tokenPromiseCache.delete(provider);
        throw err;
      }
    );
    tokenPromiseCache.set(provider, promise);
    return promise;
  };
}

async function runWithConcurrency<T>(
  items: ReadonlyArray<T>,
  concurrency: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  let nextIdx = 0;
  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIdx < items.length) {
        const current = items[nextIdx];
        nextIdx += 1;
        await worker(current);
      }
    })
  );
}

function shouldFallbackFromBatchModify(err: unknown): boolean {
  if (!(err instanceof MailServiceError)) return true;
  if (err.code === 'TOKEN_EXPIRED' || err.code === 'NETWORK_ERROR' || err.code === 'SCOPE_MISSING' || err.code === 'PERMISSION_DENIED') {
    return false;
  }
  return err.status === undefined || err.status === 400 || err.status === 404;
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
  const getToken = createTokenResolver(mailSettings);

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
    } catch (batchErr) {
      if (!shouldFallbackFromBatchModify(batchErr)) {
        const message = batchErr instanceof Error ? batchErr.message : String(batchErr);
        for (const item of gmailTargets) {
          failed.push({
            provider: 'gmail',
            messageId: item.messageId,
            error: message,
          });
        }
      } else {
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
          await runWithConcurrency(gmailTargets, MAIL_BATCH_CONCURRENCY, async (item) => {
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
          });
        }
      }
    }
  }

  if (outlookTargets.length > 0) {
    await runWithConcurrency(outlookTargets, MAIL_BATCH_CONCURRENCY, async (item) => {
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
    });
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
  const getToken = createTokenResolver(mailSettings);

  const trashed: MailBatchTrashResult['trashed'] = [];
  const failed: MailBatchItemFailure[] = [];

  await runWithConcurrency(items, MAIL_BATCH_CONCURRENCY, async (item) => {
    try {
      const accessToken = await getToken(item.provider);
      const res =
        item.provider === 'gmail'
          ? await trashGmailMessage(accessToken, item.messageId)
          : await trashOutlookMessage(accessToken, item.messageId, item.previousFolderId);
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
  });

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
  const getToken = createTokenResolver(mailSettings);

  const restored: MailRestoreResult[] = [];
  const failed: MailBatchItemFailure[] = [];

  await runWithConcurrency(items, MAIL_BATCH_CONCURRENCY, async (item) => {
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
  });

  notifyUpdatedProviders(restored);
  return { restored, failed };
}

export async function archiveMailMessages(
  items: MailItemTarget[],
  mailSettings?: MailSettings
): Promise<MailArchiveResult> {
  const getToken = createTokenResolver(mailSettings);

  const archived: MailArchiveResult['archived'] = [];
  const failed: MailBatchItemFailure[] = [];

  const gmailItems = items.filter((item) => item.provider === 'gmail');
  const outlookItems = items.filter((item) => item.provider === 'outlook');

  if (gmailItems.length > 0) {
    try {
      const accessToken = await getToken('gmail');
      await batchModifyGmailMessages(
        accessToken,
        gmailItems.map((item) => item.messageId),
        { removeLabelIds: ['INBOX'] }
      );
      for (const item of gmailItems) {
        archived.push({
          provider: 'gmail',
          messageId: item.messageId,
          originalMessageId: item.messageId,
        });
      }
    } catch (batchErr) {
      if (!shouldFallbackFromBatchModify(batchErr)) {
        const message = batchErr instanceof Error ? batchErr.message : String(batchErr);
        for (const item of gmailItems) {
          failed.push({
            provider: 'gmail',
            messageId: item.messageId,
            error: message,
          });
        }
      } else {
        const accessToken = await getToken('gmail').catch(() => null);
        if (!accessToken) {
          for (const item of gmailItems) {
            failed.push({
              provider: 'gmail',
              messageId: item.messageId,
              error: 'Failed to get Gmail access token',
            });
          }
        } else {
          await runWithConcurrency(gmailItems, MAIL_BATCH_CONCURRENCY, async (item) => {
            try {
              const res = await archiveGmailMessage(accessToken, item.messageId);
              archived.push({
                provider: 'gmail',
                messageId: res.messageId,
                originalMessageId: item.messageId,
              });
            } catch (err) {
              failed.push({
                provider: 'gmail',
                messageId: item.messageId,
                error: err instanceof Error ? err.message : String(err),
              });
            }
          });
        }
      }
    }
  }

  if (outlookItems.length > 0) {
    await runWithConcurrency(outlookItems, MAIL_BATCH_CONCURRENCY, async (item) => {
      try {
        const accessToken = await getToken('outlook');
        const res = await archiveOutlookMessage(
          accessToken,
          item.messageId,
          item.previousFolderId
        );
        archived.push({
          provider: 'outlook',
          messageId: res.messageId,
          originalMessageId: item.messageId,
          ...(res.previousFolderId ? { previousFolderId: res.previousFolderId } : {}),
        });
      } catch (err) {
        failed.push({
          provider: 'outlook',
          messageId: item.messageId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });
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
  const getToken = createTokenResolver(mailSettings);

  const restored: MailUnarchiveResult['restored'] = [];
  const failed: MailBatchItemFailure[] = [];

  const gmailItems = items.filter((item) => item.provider === 'gmail');
  const outlookItems = items.filter((item) => item.provider === 'outlook');

  if (gmailItems.length > 0) {
    try {
      const accessToken = await getToken('gmail');
      await batchModifyGmailMessages(
        accessToken,
        gmailItems.map((item) => item.messageId),
        { addLabelIds: ['INBOX'] }
      );
      for (const item of gmailItems) {
        restored.push({ provider: 'gmail', messageId: item.messageId });
      }
    } catch (batchErr) {
      if (!shouldFallbackFromBatchModify(batchErr)) {
        const message = batchErr instanceof Error ? batchErr.message : String(batchErr);
        for (const item of gmailItems) {
          failed.push({
            provider: 'gmail',
            messageId: item.messageId,
            error: message,
          });
        }
      } else {
        const accessToken = await getToken('gmail').catch(() => null);
        if (!accessToken) {
          for (const item of gmailItems) {
            failed.push({
              provider: 'gmail',
              messageId: item.messageId,
              error: 'Failed to get Gmail access token',
            });
          }
        } else {
          await runWithConcurrency(gmailItems, MAIL_BATCH_CONCURRENCY, async (item) => {
            try {
              const res = await unarchiveGmailMessage(accessToken, item.messageId);
              restored.push({ provider: 'gmail', messageId: res.messageId });
            } catch (err) {
              failed.push({
                provider: 'gmail',
                messageId: item.messageId,
                error: err instanceof Error ? err.message : String(err),
              });
            }
          });
        }
      }
    }
  }

  if (outlookItems.length > 0) {
    await runWithConcurrency(outlookItems, MAIL_BATCH_CONCURRENCY, async (item) => {
      try {
        const accessToken = await getToken('outlook');
        const res = await unarchiveOutlookMessage(
          accessToken,
          item.messageId,
          item.previousFolderId
        );
        restored.push({ provider: 'outlook', messageId: res.messageId });
      } catch (err) {
        failed.push({
          provider: 'outlook',
          messageId: item.messageId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });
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
  const result = await executeWithTokenRetry(params.provider, mailSettings, (accessToken) =>
    params.provider === 'gmail'
      ? setGmailMessageStar(accessToken, params.messageId, params.starred)
      : setOutlookMessageStar(accessToken, params.messageId, params.starred)
  );
  notifyMailDataChange(params.provider);
  return result;
}

export async function createMailDraft(
  payload: MailDraftPayload,
  mailSettings?: MailSettings
): Promise<MailDraftResult> {
  const result = await executeWithTokenRetry(payload.provider, mailSettings, (accessToken) =>
    payload.provider === 'gmail'
      ? createGmailDraft(accessToken, payload)
      : createOutlookDraft(accessToken, payload)
  );
  notifyMailDataChange(payload.provider);
  return result;
}

export async function deleteMailDraft(
  provider: MailProvider,
  draftId: string,
  mailSettings?: MailSettings
): Promise<void> {
  await executeWithTokenRetry(provider, mailSettings, async (accessToken) => {
    if (provider === 'gmail') {
      await deleteGmailDraft(accessToken, draftId);
    } else {
      await deleteOutlookDraft(accessToken, draftId);
    }
  });
  notifyMailDataChange(provider);
}

export async function forwardMailMessage(
  payload: MailForwardPayload,
  mailSettings?: MailSettings
): Promise<MailForwardResult> {
  const result = await executeWithTokenRetry(payload.provider, mailSettings, (accessToken) =>
    payload.provider === 'gmail'
      ? forwardGmailMessage(accessToken, payload)
      : forwardOutlookMessage(accessToken, payload)
  );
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
  const result = await executeWithTokenRetry(params.provider, mailSettings, (accessToken) =>
    params.provider === 'gmail'
      ? markGmailMessageSpam(accessToken, params.messageId, params.spam)
      : markOutlookMessageSpam(
          accessToken,
          params.messageId,
          params.spam,
          params.previousFolderId
        )
  );
  notifyMailDataChange(params.provider);
  return result;
}

export async function moveMailMessage(
  params: { provider: MailProvider; messageId: string; folderId: string },
  mailSettings?: MailSettings
): Promise<MailMoveResult> {
  const result = await executeWithTokenRetry(params.provider, mailSettings, (accessToken) =>
    params.provider === 'gmail'
      ? moveGmailMessage(accessToken, params.messageId, params.folderId)
      : moveOutlookMessage(accessToken, params.messageId, params.folderId)
  );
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
  await executeWithTokenRetry(params.provider, mailSettings, async (accessToken) => {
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
  });
  notifyMailDataChange(params.provider);
}

async function ensureGmailSettingsScope(): Promise<void> {
  const token = await loadMailToken('gmail');
  if (!token) {
    throw new MailServiceError('NOT_CONNECTED', 'gmail is not connected', { provider: 'gmail' });
  }
  if (token.scope && !hasGmailSettingsScope(token.scope)) {
    throw new MailServiceError(
      'SCOPE_MISSING',
      getT().mailGmailScopeMissing,
      { provider: 'gmail', status: 403 }
    );
  }
}

export async function listGmailSenderFilters(
  mailSettings?: MailSettings
): Promise<GmailSenderFilter[]> {
  await ensureGmailSettingsScope();
  const accessToken = await getValidMailAccessToken('gmail', getClientId(mailSettings, 'gmail'));
  return listGmailFilters(accessToken);
}

export async function blockGmailSenders(
  senders: string[],
  mode: GmailFilterActionMode,
  mailSettings?: MailSettings
): Promise<GmailBlockSendersResult> {
  await ensureGmailSettingsScope();
  const accessToken = await getValidMailAccessToken('gmail', getClientId(mailSettings, 'gmail'));

  const uniqueSenders = Array.from(
    new Set(senders.map((s) => s.trim().toLowerCase()).filter(Boolean))
  );
  const existing = await listGmailFilters(accessToken);
  const existingKeys = new Set(existing.map((f) => f.from.trim().toLowerCase()).filter(Boolean));

  const created: GmailBlockSendersResult['created'] = [];
  const skipped: GmailBlockSendersResult['skipped'] = [];
  const failed: GmailBlockSendersResult['failed'] = [];

  const toCreate: string[] = [];
  for (const sender of uniqueSenders) {
    if (existingKeys.has(sender)) {
      skipped.push({ sender, reason: 'already_exists' });
    } else {
      existingKeys.add(sender);
      toCreate.push(sender);
    }
  }

  let scopeMissingError: MailServiceError | null = null;
  await runWithConcurrency(toCreate, MAIL_FILTER_CONCURRENCY, async (sender) => {
    if (scopeMissingError) return;
    try {
      const filter = await createGmailFilter(accessToken, sender, mode);
      created.push({ filterId: filter.id, sender });
    } catch (err) {
      if (err instanceof MailServiceError && err.code === 'SCOPE_MISSING') {
        scopeMissingError = err;
        return;
      }
      failed.push({
        sender,
        error: err instanceof Error ? err.message : String(err),
        ...(err instanceof MailServiceError ? { code: err.code } : {}),
      });
    }
  });
  if (scopeMissingError) {
    throw scopeMissingError;
  }

  return {
    created,
    skipped,
    failed,
    mode,
    createdAt: Date.now(),
  };
}

export async function deleteGmailSenderFilter(
  filterId: string,
  mailSettings?: MailSettings
): Promise<void> {
  await ensureGmailSettingsScope();
  const accessToken = await getValidMailAccessToken('gmail', getClientId(mailSettings, 'gmail'));
  await deleteGmailFilter(accessToken, filterId);
}

export async function unsubscribeMailTargets(
  targets: MailUnsubscribeTarget[],
  mailSettings?: MailSettings
): Promise<MailUnsubscribeItemResult[]> {
  const results: MailUnsubscribeItemResult[] = [];
  const getToken = createTokenResolver(mailSettings);
  const getGmailToken = () => getToken('gmail');

  for (const target of targets) {
    const key =
      target.messageId || target.httpsUrl || target.mailtoAddress || target.from || 'unknown';

    if (target.method === 'open_url') {
      results.push({
        key,
        ok: Boolean(target.httpsUrl),
        method: 'open_url',
        ...(target.httpsUrl ? { fallbackOpenUrl: target.httpsUrl } : { error: 'Missing URL' }),
      });
      continue;
    }

    if (target.method === 'one_click') {
      if (!target.httpsUrl || !/^https:\/\//i.test(target.httpsUrl)) {
        results.push({ key, ok: false, method: 'one_click', error: 'Invalid HTTPS URL' });
        continue;
      }
      try {
        const granted = await requestHostOriginPermission(target.httpsUrl);
        if (!granted) {
          results.push({
            key,
            ok: false,
            method: 'one_click',
            fallbackOpenUrl: target.httpsUrl,
            error: getT().mailUnsubscribePermissionDenied,
          });
          continue;
        }
        let parsedUnsub: URL;
        try {
          parsedUnsub = new URL(target.httpsUrl);
        } catch {
          results.push({
            key,
            ok: false,
            method: 'one_click',
            fallbackOpenUrl: target.httpsUrl,
            error: 'Invalid unsubscribe URL',
          });
          continue;
        }
        const unsubHost = parsedUnsub.hostname.toLowerCase();
        const isLocalOrPrivateHost =
          unsubHost === 'localhost' ||
          unsubHost === '127.0.0.1' ||
          unsubHost === '::1' ||
          unsubHost === '[::1]' ||
          /^10\./.test(unsubHost) ||
          /^192\.168\./.test(unsubHost) ||
          /^172\.(1[6-9]|2\d|3[0-1])\./.test(unsubHost) ||
          /^169\.254\./.test(unsubHost);
        if (parsedUnsub.protocol !== 'https:' || isLocalOrPrivateHost) {
          results.push({
            key,
            ok: false,
            method: 'one_click',
            fallbackOpenUrl: target.httpsUrl,
            error: 'Blocked unsafe unsubscribe target',
          });
          continue;
        }
        const response = await fetchMailApi(
          target.httpsUrl,
          {
            method: 'POST',
            credentials: 'omit',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'List-Unsubscribe=One-Click',
          },
          target.provider,
          15_000
        );
        if (response.ok || (response.status >= 200 && response.status < 300)) {
          results.push({ key, ok: true, method: 'one_click' });
        } else {
          results.push({
            key,
            ok: false,
            method: 'one_click',
            fallbackOpenUrl: target.httpsUrl,
            error: `HTTP ${response.status}`,
          });
        }
      } catch (err) {
        results.push({
          key,
          ok: false,
          method: 'one_click',
          fallbackOpenUrl: target.httpsUrl,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      continue;
    }

    if (target.method === 'mailto') {
      if (!target.mailtoAddress || target.provider !== 'gmail') {
        results.push({
          key,
          ok: false,
          method: 'mailto',
          ...(target.httpsUrl ? { fallbackOpenUrl: target.httpsUrl } : {}),
          error: 'Missing mailto address or unsupported provider',
        });
        continue;
      }
      try {
        const accessToken = await getGmailToken();
        await sendGmailMessage(accessToken, {
          to: target.mailtoAddress,
          subject: target.mailtoSubject || 'Unsubscribe',
          body: target.mailtoBody || 'Please unsubscribe me from this mailing list.',
        });
        results.push({ key, ok: true, method: 'mailto' });
      } catch (err) {
        results.push({
          key,
          ok: false,
          method: 'mailto',
          ...(target.httpsUrl ? { fallbackOpenUrl: target.httpsUrl } : {}),
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  return results;
}
