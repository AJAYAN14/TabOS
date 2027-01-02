import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveMailToken } from '../tokenStore';
import { getValidMailAccessToken } from '../oauth';
import { extractCleanMailApiError, fetchMailApi, isTransientRateLimit403 } from '../gmail';
import { queryMailMessages } from '../service';
import type { MailSettings } from '../../../types';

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
const originalFetch = globalThis.fetch;
const originalChrome = (globalThis as { chrome?: unknown }).chrome;

const OUTLOOK_SETTINGS: MailSettings = {
  gmail: { clientId: '', enabled: false },
  outlook: { clientId: 'outlook-client', enabled: true },
};

function graphListResponse(id: string): Response {
  return new Response(
    JSON.stringify({
      value: [
        {
          id,
          subject: 'Hello',
          bodyPreview: 'Preview',
          isRead: false,
          receivedDateTime: '2027-01-01T10:00:00Z',
          from: { emailAddress: { name: 'Bob', address: 'bob@example.com' } },
        },
      ],
    }),
    { status: 200 }
  );
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMockStorage(),
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalLocalStorage === undefined) {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  } else {
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalLocalStorage,
      configurable: true,
      writable: true,
    });
  }
  if (originalChrome === undefined) {
    delete (globalThis as { chrome?: unknown }).chrome;
  } else {
    Object.defineProperty(globalThis, 'chrome', {
      value: originalChrome,
      configurable: true,
      writable: true,
    });
  }
  vi.restoreAllMocks();
});

describe('mail api error cleanup', () => {
  it('extracts readable message from Google JSON error payloads', () => {
    const raw = JSON.stringify({
      error: {
        code: 403,
        message: 'User-rate limit exceeded.',
        errors: [{ reason: 'userRateLimitExceeded', message: 'User-rate limit exceeded.' }],
      },
    });
    expect(extractCleanMailApiError(raw, 403)).toBe(
      'User-rate limit exceeded. (userRateLimitExceeded)'
    );
    expect(extractCleanMailApiError('', 503)).toBe('HTTP 503');
    expect(extractCleanMailApiError('<html><body>Bad Gateway</body></html>', 502)).toBe(
      'Bad Gateway'
    );
  });

  it('distinguishes transient 403 rate limits from permission errors', () => {
    expect(isTransientRateLimit403('{"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}')).toBe(true);
    expect(isTransientRateLimit403('{"error":{"errors":[{"reason":"rateLimitExceeded"}]}}')).toBe(true);
    expect(isTransientRateLimit403('{"error":{"errors":[{"reason":"dailyLimitExceeded"}]}}')).toBe(false);
    expect(isTransientRateLimit403('ACCESS_TOKEN_SCOPE_INSUFFICIENT')).toBe(false);
  });
});

describe('fetchMailApi backoff', () => {
  it('retries Gmail 403 userRateLimitExceeded and eventually succeeds', async () => {
    let calls = 0;
    globalThis.fetch = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(
          JSON.stringify({ error: { errors: [{ reason: 'userRateLimitExceeded' }] } }),
          { status: 403, headers: { 'Retry-After': '0.05' } }
        );
      }
      return new Response('{"ok":true}', { status: 200 });
    }) as typeof fetch;

    const res = await fetchMailApi('https://gmail.googleapis.com/x', { method: 'GET' }, 'gmail');
    expect(res.status).toBe(200);
    expect(calls).toBe(2);
  });

  it('does not retry non-transient 403 and keeps body readable', async () => {
    let calls = 0;
    globalThis.fetch = vi.fn(async () => {
      calls += 1;
      return new Response('insufficient authentication scopes', { status: 403 });
    }) as typeof fetch;

    const res = await fetchMailApi('https://gmail.googleapis.com/x', { method: 'GET' }, 'gmail');
    expect(res.status).toBe(403);
    expect(await res.text()).toContain('insufficient');
    expect(calls).toBe(1);
  });
});

describe('queryMailMessages resilience', () => {
  it('forces a single token refresh and replays the request after HTTP 401', async () => {
    await saveMailToken({
      provider: 'outlook',
      accessToken: 'stale-token',
      refreshToken: 'refresh-1',
      expiresAt: Date.now() + 3600_000,
      updatedAt: Date.now(),
    });

    const seenAuth: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('login.microsoftonline.com')) {
        return new Response(
          JSON.stringify({ access_token: 'fresh-token', expires_in: 3600 }),
          { status: 200 }
        );
      }
      const auth = String((init?.headers as Record<string, string>)?.Authorization ?? '');
      seenAuth.push(auth);
      if (auth === 'Bearer stale-token') {
        return new Response('Unauthorized', { status: 401 });
      }
      return graphListResponse('o1');
    }) as typeof fetch;

    const res = await queryMailMessages({ provider: 'outlook' }, OUTLOOK_SETTINGS);
    expect(res.errors).toHaveLength(0);
    expect(res.messages).toHaveLength(1);
    expect(seenAuth).toEqual(['Bearer stale-token', 'Bearer fresh-token']);
  });

  it('dedupes concurrent identical queries into one in-flight request', async () => {
    await saveMailToken({
      provider: 'outlook',
      accessToken: 'tok',
      expiresAt: Date.now() + 3600_000,
      updatedAt: Date.now(),
    });

    let listCalls = 0;
    globalThis.fetch = vi.fn(async () => {
      listCalls += 1;
      await new Promise((r) => setTimeout(r, 10));
      return graphListResponse('o1');
    }) as typeof fetch;

    const [a, b] = await Promise.all([
      queryMailMessages({ provider: 'outlook', unreadOnly: true }, OUTLOOK_SETTINGS),
      queryMailMessages({ provider: 'outlook', unreadOnly: true }, OUTLOOK_SETTINGS),
    ]);
    expect(listCalls).toBe(1);
    expect(a.messages).toHaveLength(1);
    expect(b.messages).toHaveLength(1);
  });
});

describe('gmail silent refresh error classification', () => {
  it('classifies transient network failures as NETWORK_ERROR instead of TOKEN_EXPIRED', async () => {
    await saveMailToken({
      provider: 'gmail',
      accessToken: 'expired',
      expiresAt: Date.now() - 1000,
      updatedAt: Date.now() - 3600_000,
    });

    Object.defineProperty(globalThis, 'chrome', {
      value: {
        runtime: { id: 'ext-id', lastError: { message: 'net::ERR_INTERNET_DISCONNECTED' } },
        identity: {
          launchWebAuthFlow: (
            _details: { url: string; interactive?: boolean },
            callback: (responseUrl?: string) => void
          ) => callback(undefined),
          getRedirectURL: (path: string) => `https://ext-id.chromiumapp.org/${path}`,
        },
      },
      configurable: true,
      writable: true,
    });

    await expect(getValidMailAccessToken('gmail', 'client-id')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
  });
});
