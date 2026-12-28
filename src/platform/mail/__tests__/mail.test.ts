import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllMailTokens,
  isMailTokenExpired,
  loadMailToken,
  MAIL_TOKEN_KEYS,
  removeMailToken,
  saveMailToken,
} from '../tokenStore';
import {
  getMailRedirectUri,
  getValidMailAccessToken,
  isMailOAuthSupported,
} from '../oauth';
import {
  archiveGmailMessage,
  listGmailMessages,
  markGmailMessageRead,
  readGmailMessage,
  replyGmailMessage,
  restoreGmailMessage,
  sanitizeMailBody,
  sendGmailMessage,
  setGmailMessageStar,
  trashGmailMessage,
  unarchiveGmailMessage,
} from '../gmail';
import {
  archiveOutlookMessage,
  listOutlookMessages,
  markOutlookMessageRead,
  restoreOutlookMessage,
  sendOutlookMessage,
  setOutlookMessageStar,
  trashOutlookMessage,
  unarchiveOutlookMessage,
} from '../outlook';
import {
  archiveMailMessages,
  batchRestoreMailMessages,
  batchTrashMailMessages,
  markMailMessagesRead,
} from '../service';
import { createDefaultState } from '../../../store/slices/persistence';
import {
  hydrateCloudStateForLocal,
  serializeStateForCloud,
} from '../../../services/sync/stateCodec';

function createMockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;

describe('mail tokenStore', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMockStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalLocalStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: originalLocalStorage,
        configurable: true,
        writable: true,
      });
    }
  });

  it('stores and clears tokens in isolated aux keys', async () => {
    await saveMailToken({
      provider: 'gmail',
      accessToken: 'g-access',
      refreshToken: 'g-refresh',
      expiresAt: Date.now() + 3600_000,
      accountEmail: 'user@gmail.com',
      updatedAt: Date.now(),
    });
    await saveMailToken({
      provider: 'outlook',
      accessToken: 'o-access',
      expiresAt: Date.now() + 3600_000,
      updatedAt: Date.now(),
    });

    expect(localStorage.getItem(MAIL_TOKEN_KEYS.gmail)).toContain('g-access');
    expect(localStorage.getItem(MAIL_TOKEN_KEYS.outlook)).toContain('o-access');
    expect(localStorage.getItem('tabos_state_v6')).toBeNull();

    const gmail = await loadMailToken('gmail');
    expect(gmail?.accountEmail).toBe('user@gmail.com');
    expect(isMailTokenExpired(gmail)).toBe(false);

    await removeMailToken('gmail');
    expect(await loadMailToken('gmail')).toBeNull();
    expect(await loadMailToken('outlook')).not.toBeNull();

    await clearAllMailTokens();
    expect(await loadMailToken('outlook')).toBeNull();
  });

  it('detects expired tokens with buffer window', () => {
    const expired = {
      provider: 'gmail' as const,
      accessToken: 'tok',
      expiresAt: Date.now() + 10_000,
      updatedAt: Date.now(),
    };
    expect(isMailTokenExpired(expired, 60_000)).toBe(true);
    expect(isMailTokenExpired(null)).toBe(true);
  });
});

describe('mail oauth web fallback', () => {
  it('safely degrades when chrome.identity is unavailable', () => {
    expect(isMailOAuthSupported()).toBe(false);
    expect(getMailRedirectUri('gmail')).toContain('chromiumapp.org/mail-gmail');
    expect(getMailRedirectUri('outlook')).toContain('chromiumapp.org/mail-outlook');
  });
});

describe('gmail silent token refresh', () => {
  const originalChrome = (globalThis as { chrome?: unknown }).chrome;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMockStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalChrome === undefined) {
      delete (globalThis as { chrome?: unknown }).chrome;
    } else {
      Object.defineProperty(globalThis, 'chrome', {
        value: originalChrome,
        configurable: true,
        writable: true,
      });
    }
    if (originalLocalStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: originalLocalStorage,
        configurable: true,
        writable: true,
      });
    }
    vi.restoreAllMocks();
  });

  it('silently refreshes expired Gmail token and dedupes concurrent calls', async () => {
    await saveMailToken({
      provider: 'gmail',
      accessToken: 'expired-tok',
      expiresAt: Date.now() - 1000,
      accountEmail: 'me@gmail.com',
      updatedAt: Date.now() - 3600_000,
    });

    const launchWebAuthFlow = vi.fn(
      (
        details: { url: string; interactive?: boolean },
        callback: (responseUrl?: string) => void
      ) => {
        expect(details.interactive).toBe(false);
        const reqUrl = new URL(details.url);
        expect(reqUrl.searchParams.get('response_type')).toBe('token');
        expect(reqUrl.searchParams.get('prompt')).toBe('none');
        expect(reqUrl.searchParams.get('login_hint')).toBe('me@gmail.com');
        const state = reqUrl.searchParams.get('state') ?? '';
        setTimeout(() => {
          callback(
            `https://ext-id.chromiumapp.org/mail-gmail#access_token=fresh-tok&expires_in=3600&state=${encodeURIComponent(state)}&scope=email`
          );
        }, 10);
      }
    );

    Object.defineProperty(globalThis, 'chrome', {
      value: {
        runtime: { id: 'ext-id', lastError: undefined },
        identity: {
          launchWebAuthFlow,
          getRedirectURL: (path: string) => `https://ext-id.chromiumapp.org/${path}`,
        },
      },
      configurable: true,
      writable: true,
    });

    const [tok1, tok2] = await Promise.all([
      getValidMailAccessToken('gmail', 'my-client-id'),
      getValidMailAccessToken('gmail', 'my-client-id'),
    ]);

    expect(tok1).toBe('fresh-tok');
    expect(tok2).toBe('fresh-tok');
    expect(launchWebAuthFlow).toHaveBeenCalledTimes(1);

    const saved = await loadMailToken('gmail');
    expect(saved?.accessToken).toBe('fresh-tok');
    expect(saved?.accountEmail).toBe('me@gmail.com');
    expect(isMailTokenExpired(saved)).toBe(false);
  });

  it('throws TOKEN_EXPIRED when silent refresh fails', async () => {
    await saveMailToken({
      provider: 'gmail',
      accessToken: 'expired-tok',
      expiresAt: Date.now() - 1000,
      updatedAt: Date.now() - 3600_000,
    });

    Object.defineProperty(globalThis, 'chrome', {
      value: {
        runtime: { id: 'ext-id', lastError: { message: 'User interaction required.' } },
        identity: {
          launchWebAuthFlow: (
            _details: { url: string; interactive?: boolean },
            callback: (responseUrl?: string) => void
          ) => {
            callback(undefined);
          },
          getRedirectURL: (path: string) => `https://ext-id.chromiumapp.org/${path}`,
        },
      },
      configurable: true,
      writable: true,
    });

    await expect(getValidMailAccessToken('gmail', 'my-client-id')).rejects.toMatchObject({
      code: 'TOKEN_EXPIRED',
    });
  });
});

describe('mail body sanitizer', () => {
  it('redacts sensitive tokens/cards and truncates long text', () => {
    const raw = `card 4111222233334444 password=mysecret ${'a'.repeat(500)}`;
    const sanitized = sanitizeMailBody(raw, 120);
    expect(sanitized.bodyText).toContain('[REDACTED_CARD]');
    expect(sanitized.bodyText).toContain('[REDACTED]');
    expect(sanitized.bodyText).not.toContain('4111222233334444');
    expect(sanitized.bodyText).not.toContain('mysecret');
    expect(sanitized.truncated).toBe(true);
  });
});

describe('gmail & outlook REST adapters', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('lists and reads Gmail messages', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/messages?')) {
        return new Response(JSON.stringify({ messages: [{ id: 'm1', threadId: 't1' }] }), {
          status: 200,
        });
      }
      if (url.includes('/messages/m1?format=full')) {
        return new Response(
          JSON.stringify({
            id: 'm1',
            threadId: 't1',
            labelIds: ['UNREAD'],
            snippet: 'Hello snippet',
            payload: {
              mimeType: 'text/plain',
              headers: [
                { name: 'Subject', value: 'Weekly Update' },
                { name: 'From', value: 'Alice <alice@example.com>' },
                { name: 'To', value: 'me@example.com' },
              ],
              body: { data: btoa('Body content').replace(/\+/g, '-').replace(/\//g, '_') },
            },
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          id: 'm1',
          threadId: 't1',
          labelIds: ['UNREAD'],
          snippet: 'Hello snippet',
          internalDate: '1700000000000',
          payload: {
            headers: [
              { name: 'Subject', value: 'Weekly Update' },
              { name: 'From', value: 'Alice <alice@example.com>' },
            ],
          },
        }),
        { status: 200 }
      );
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const list = await listGmailMessages('tok', { unreadOnly: true });
    expect(list).toHaveLength(1);
    expect(list[0].subject).toBe('Weekly Update');
    expect(list[0].from).toBe('Alice');
    expect(list[0].unread).toBe(true);

    const detail = await readGmailMessage('tok', 'm1');
    expect(detail.bodyText).toBe('Body content');
    expect(detail.to).toBe('me@example.com');
  });

  it('trashes and restores Gmail and Outlook messages', async () => {
    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('$select=id,parentFolderId')) {
        return new Response(JSON.stringify({ id: 'o1', parentFolderId: 'inbox-id' }), {
          status: 200,
        });
      }
      if (url.includes('/move')) {
        return new Response(JSON.stringify({ id: 'o1-moved' }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 'm1' }), { status: 200 });
    }) as typeof fetch;

    const gTrash = await trashGmailMessage('tok', 'm1');
    expect(gTrash.messageId).toBe('m1');
    await restoreGmailMessage('tok', 'm1');

    const oTrash = await trashOutlookMessage('tok', 'o1');
    expect(oTrash.previousFolderId).toBe('inbox-id');
    const oRestore = await restoreOutlookMessage('tok', oTrash.messageId, oTrash.previousFolderId);
    expect(oRestore.messageId).toBe('o1-moved');

    expect(calls.some((u) => u.endsWith('/trash'))).toBe(true);
    expect(calls.some((u) => u.endsWith('/untrash'))).toBe(true);
    expect(calls.some((u) => u.endsWith('/move'))).toBe(true);
  });

  it('lists Outlook messages', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          value: [
            {
              id: 'o1',
              subject: 'Standup',
              bodyPreview: 'Notes',
              isRead: false,
              receivedDateTime: '2026-01-01T10:00:00Z',
              from: { emailAddress: { name: 'Bob', address: 'bob@outlook.com' } },
            },
          ],
        }),
        { status: 200 }
      )
    ) as typeof fetch;

    const list = await listOutlookMessages('tok', { unreadOnly: true });
    expect(list).toHaveLength(1);
    expect(list[0].provider).toBe('outlook');
    expect(list[0].from).toBe('Bob');
    expect(list[0].unread).toBe(true);
  });

  it('queries trash, spam, and all folders for Gmail and Outlook', async () => {
    const requestedUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('gmail.googleapis.com')) {
        return new Response(JSON.stringify({ messages: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ value: [] }), { status: 200 });
    }) as typeof fetch;

    await listGmailMessages('tok', { folder: 'trash' });
    await listGmailMessages('tok', { folder: 'spam' });
    await listGmailMessages('tok', { folder: 'all' });

    await listOutlookMessages('tok', { folder: 'trash' });
    await listOutlookMessages('tok', { folder: 'spam' });
    await listOutlookMessages('tok', { folder: 'all' });

    expect(
      requestedUrls.some(
        (u) => u.includes('q=in%3Atrash') && u.includes('includeSpamTrash=true')
      )
    ).toBe(true);
    expect(
      requestedUrls.some(
        (u) => u.includes('q=in%3Aspam') && u.includes('includeSpamTrash=true')
      )
    ).toBe(true);
    expect(
      requestedUrls.some(
        (u) =>
          u.includes('gmail.googleapis.com') &&
          !u.includes('q=') &&
          u.includes('includeSpamTrash=true')
      )
    ).toBe(true);
    expect(
      requestedUrls.some((u) => u.includes('/mailFolders/deleteditems/messages?'))
    ).toBe(true);
    expect(
      requestedUrls.some((u) => u.includes('/mailFolders/junkemail/messages?'))
    ).toBe(true);
    expect(
      requestedUrls.some((u) => u.includes('graph.microsoft.com/v1.0/me/messages?'))
    ).toBe(true);
  });

  it('replies to Gmail messages with long UTF-8 subjects without stack overflow', async () => {
    const longSubject = '周报汇总与进度跟踪 '.repeat(500);
    let sentBody = '';
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/messages/send')) {
        sentBody = typeof init?.body === 'string' ? init.body : '';
        return new Response(JSON.stringify({ id: 'sent-1' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          id: 'm1',
          threadId: 't1',
          payload: {
            headers: [
              { name: 'Subject', value: longSubject },
              { name: 'From', value: 'Alice <alice@example.com>' },
              { name: 'Message-ID', value: '<msg-1@example.com>' },
            ],
          },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const result = await replyGmailMessage('tok', {
      provider: 'gmail',
      messageId: 'm1',
      body: '收到，谢谢！',
    });
    expect(result.sentMessageId).toBe('sent-1');
    const parsed = JSON.parse(sentBody) as { raw: string; threadId?: string };
    expect(parsed.threadId).toBe('t1');
    expect(parsed.raw.length).toBeGreaterThan(100);
  });

  it('sends new Gmail and Outlook messages safely (long UTF-8 subject)', async () => {
    const longSubject = '重要项目进展通知 '.repeat(400);
    const seen: Array<{ url: string; method: string; body: string }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      seen.push({
        url,
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? init.body : '',
      });
      if (url.includes('/sendMail')) {
        return new Response(null, { status: 202 });
      }
      return new Response(JSON.stringify({ id: 'new-g-1' }), { status: 200 });
    }) as typeof fetch;

    const gRes = await sendGmailMessage('tok', {
      to: 'bob@example.com',
      subject: longSubject,
      body: '你好，这是一封测试邮件。',
    });
    expect(gRes.sentMessageId).toBe('new-g-1');
    expect(seen[0].url).toContain('/messages/send');

    const oRes = await sendOutlookMessage('tok', {
      to: 'alice@example.com, bob@example.com',
      subject: 'Hello',
      body: 'Testing Graph sendMail',
    });
    expect(oRes.provider).toBe('outlook');
    expect(seen[1].url).toBe('https://graph.microsoft.com/v1.0/me/sendMail');
    const graphPayload = JSON.parse(seen[1].body) as {
      message: { toRecipients: Array<{ emailAddress: { address: string } }> };
      saveToSentItems: boolean;
    };
    expect(graphPayload.saveToSentItems).toBe(true);
    expect(graphPayload.message.toRecipients).toHaveLength(2);
  });

  it('sends Gmail multipart/mixed and Outlook fileAttachment when attachments are provided', async () => {
    const seen: Array<{ url: string; body: string }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      seen.push({ url, body: typeof init?.body === 'string' ? init.body : '' });
      if (url.includes('/sendMail')) return new Response(null, { status: 202 });
      return new Response(JSON.stringify({ id: 'att-msg-1' }), { status: 200 });
    }) as typeof fetch;

    const sampleAtt = {
      filename: 'report.txt',
      mimeType: 'text/plain',
      contentBase64: btoa('hello attachment'),
      size: 16,
    };

    await sendGmailMessage('tok', {
      to: 'bob@example.com',
      subject: 'With file',
      body: 'See attached',
      attachments: [sampleAtt],
    });
    const gmailBody = JSON.parse(seen[0].body) as { raw: string };
    const decoded = atob(gmailBody.raw.replace(/-/g, '+').replace(/_/g, '/'));
    expect(decoded).toContain('multipart/mixed');
    expect(decoded).toContain('Content-Disposition: attachment');
    expect(decoded).toContain(sampleAtt.contentBase64);

    await sendOutlookMessage('tok', {
      to: 'bob@example.com',
      subject: 'With file',
      body: 'See attached',
      attachments: [sampleAtt],
    });
    const outlookBody = JSON.parse(seen[1].body) as {
      message: {
        attachments?: Array<{
          '@odata.type': string;
          name: string;
          contentType: string;
          contentBytes: string;
        }>;
      };
    };
    expect(outlookBody.message.attachments).toHaveLength(1);
    expect(outlookBody.message.attachments?.[0]['@odata.type']).toBe(
      '#microsoft.graph.fileAttachment'
    );
    expect(outlookBody.message.attachments?.[0].name).toBe('report.txt');
    expect(outlookBody.message.attachments?.[0].contentBytes).toBe(sampleAtt.contentBase64);
  });

  it('supports markRead, archive/unarchive, and star for Gmail and Outlook', async () => {
    const seen: Array<{ url: string; method: string; body: string }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      seen.push({
        url,
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? init.body : '',
      });
      if (url.includes('format=minimal')) {
        return new Response(JSON.stringify({ id: 'g1', labelIds: ['INBOX'] }), { status: 200 });
      }
      if (url.includes('$select=id,flag')) {
        return new Response(
          JSON.stringify({ id: 'o1', flag: { flagStatus: 'flagged' } }),
          { status: 200 }
        );
      }
      if (url.includes('$select=id,parentFolderId')) {
        return new Response(JSON.stringify({ id: 'o1', parentFolderId: 'inbox-1' }), {
          status: 200,
        });
      }
      if (url.includes('/move')) {
        return new Response(JSON.stringify({ id: 'o1-arch' }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 'ok' }), { status: 200 });
    }) as typeof fetch;

    await markGmailMessageRead('tok', 'g1', true);
    await markGmailMessageRead('tok', 'g1', false);
    await archiveGmailMessage('tok', 'g1');
    await unarchiveGmailMessage('tok', 'g1');
    const gStar = await setGmailMessageStar('tok', 'g1', true);
    expect(gStar.previousStarred).toBe(false);

    await markOutlookMessageRead('tok', 'o1', true);
    const oArch = await archiveOutlookMessage('tok', 'o1');
    expect(oArch.messageId).toBe('o1-arch');
    expect(oArch.previousFolderId).toBe('inbox-1');
    await unarchiveOutlookMessage('tok', oArch.messageId, oArch.previousFolderId);
    const oStar = await setOutlookMessageStar('tok', 'o1', false);
    expect(oStar.previousStarred).toBe(true);

    expect(seen.some((s) => s.url.endsWith('/g1/modify') && s.body.includes('"removeLabelIds":["UNREAD"]'))).toBe(true);
    expect(seen.some((s) => s.url.endsWith('/g1/modify') && s.body.includes('"removeLabelIds":["INBOX"]'))).toBe(true);
    expect(seen.some((s) => s.url.endsWith('/g1/modify') && s.body.includes('"addLabelIds":["STARRED"]'))).toBe(true);
    expect(seen.some((s) => s.method === 'PATCH' && s.body.includes('"isRead":true'))).toBe(true);
    expect(seen.some((s) => s.url.endsWith('/o1/move') && s.body.includes('"destinationId":"archive"'))).toBe(true);
    expect(seen.some((s) => s.method === 'PATCH' && s.body.includes('"flagStatus":"notFlagged"'))).toBe(true);
  });

  it('aggregates batch service results including partial failures', async () => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMockStorage(),
      configurable: true,
      writable: true,
    });
    await saveMailToken({
      provider: 'gmail',
      accessToken: 'g-tok',
      expiresAt: Date.now() + 3600_000,
      updatedAt: Date.now(),
    });

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/messages/batchModify')) {
        return new Response('Batch unsupported', { status: 400 });
      }
      if (url.includes('/bad/')) {
        return new Response('Not found', { status: 404 });
      }
      return new Response(JSON.stringify({ id: 'ok-id' }), { status: 200 });
    }) as typeof fetch;

    const readRes = await markMailMessagesRead({
      read: true,
      items: [
        { provider: 'gmail', messageId: 'm1', previousUnread: true },
        { provider: 'gmail', messageId: 'bad', previousUnread: false },
      ],
    });
    expect(readRes.updated).toHaveLength(1);
    expect(readRes.updated[0].previousUnread).toBe(true);
    expect(readRes.failed).toHaveLength(1);

    const trashRes = await batchTrashMailMessages([
      { provider: 'gmail', messageId: 'm1' },
      { provider: 'gmail', messageId: 'bad' },
    ]);
    expect(trashRes.trashed).toHaveLength(1);
    expect(trashRes.failed).toHaveLength(1);

    const restoreRes = await batchRestoreMailMessages([
      { provider: 'gmail', messageId: 'm1' },
    ]);
    expect(restoreRes.restored).toHaveLength(1);
    expect(restoreRes.failed).toHaveLength(0);

    const archRes = await archiveMailMessages([
      { provider: 'gmail', messageId: 'm1' },
      { provider: 'gmail', messageId: 'bad' },
    ]);
    expect(archRes.archived).toHaveLength(1);
    expect(archRes.failed).toHaveLength(1);

    const unconnMarkRes = await markMailMessagesRead({
      provider: 'outlook',
      read: true,
      markAllUnread: true,
    });
    expect(unconnMarkRes.updated).toHaveLength(0);
    expect(unconnMarkRes.failed).toHaveLength(1);
    expect(unconnMarkRes.failed[0].provider).toBe('outlook');
  });
});

describe('stateCodec mail cache isolation', () => {
  it('strips mail cachedMessages for cloud and restores local cache on hydrate', () => {
    const base = createDefaultState();
    base.screens[0].layout.push({
      id: 'mail-1',
      position: { x: 0, y: 0, w: 2, h: 1 },
      data: {
        type: 'mail',
        provider: 'all',
        filter: 'unread',
        cachedMessages: [
          {
            id: 'msg-1',
            provider: 'gmail',
            subject: 'Secret',
            from: 'Alice',
            snippet: 'Confidential',
            date: '2026-01-01',
            timestamp: 1700000000000,
            unread: true,
            webUrl: 'https://mail.google.com',
          },
        ],
        updatedAt: 1700000000000,
      },
    });

    const cloud = serializeStateForCloud(base);
    const cloudMail = cloud.screens[0].layout.find((i) => i.id === 'mail-1');
    expect(cloudMail?.data.type).toBe('mail');
    if (cloudMail?.data.type === 'mail') {
      expect(cloudMail.data.cachedMessages).toBeUndefined();
      expect(cloudMail.data.updatedAt).toBeUndefined();
    }

    const hydrated = hydrateCloudStateForLocal(cloud, base);
    const localMail = hydrated?.screens[0].layout.find((i) => i.id === 'mail-1');
    expect(localMail?.data.type).toBe('mail');
    if (localMail?.data.type === 'mail') {
      expect(localMail.data.cachedMessages).toHaveLength(1);
      expect(localMail.data.cachedMessages?.[0].subject).toBe('Secret');
    }
  });
});
