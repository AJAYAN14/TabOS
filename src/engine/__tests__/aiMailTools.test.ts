import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  classifyUserQueryIntent,
  executeReadOnlyToolAsync,
  isDeleteProposedAction,
  MUTATING_TOOL_NAMES,
  parseToolCallToProposedAction,
  type AiWorkspaceSnapshot,
} from '../aiTools';
import { saveMailToken } from '../../platform/mail/tokenStore';

const baseSnapshot: AiWorkspaceSnapshot = {
  calendars: [],
  calendarEvents: [],
  todoLists: [],
  todos: [],
  notes: [],
  habits: [],
  lang: 'zh-CN',
  mailStatus: { gmailConnected: true, outlookConnected: false },
};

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

describe('AI mail tools', () => {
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

  it('classifies email queries as workspace intent', () => {
    expect(classifyUserQueryIntent('帮我看看今天有什么未读邮件')).toBe('workspace');
    expect(classifyUserQueryIntent('Check my Gmail inbox')).toBe('workspace');
  });

  it('parses reply_email and trash_email actions and rejects invalid payloads', () => {
    const reply = parseToolCallToProposedAction(
      {
        id: 'tc1',
        type: 'function',
        function: {
          name: 'reply_email',
          arguments: JSON.stringify({
            provider: 'gmail',
            messageId: 'm1',
            to: 'a@example.com',
            subject: 'Hi',
            body: 'Thanks!',
          }),
        },
      },
      baseSnapshot
    );
    expect(reply?.kind).toBe('reply_email');
    expect(reply ? isDeleteProposedAction(reply) : null).toBe(false);

    const trash = parseToolCallToProposedAction(
      {
        id: 'tc2',
        type: 'function',
        function: {
          name: 'trash_email',
          arguments: JSON.stringify({
            provider: 'outlook',
            messageId: 'o1',
            subject: 'Promo',
            from: 'Ads',
          }),
        },
      },
      baseSnapshot
    );
    expect(trash?.kind).toBe('trash_email');
    expect(trash ? isDeleteProposedAction(trash) : null).toBe(true);

    const invalidReply = parseToolCallToProposedAction(
      {
        id: 'tc3',
        type: 'function',
        function: {
          name: 'reply_email',
          arguments: JSON.stringify({ provider: 'yahoo', messageId: 'm1', body: 'hi' }),
        },
      },
      baseSnapshot
    );
    expect(invalidReply).toBeNull();
  });

  it('dispatches query_emails and read_email through executeReadOnlyToolAsync', async () => {
    await saveMailToken({
      provider: 'gmail',
      accessToken: 'tok-1',
      expiresAt: Date.now() + 3600_000,
      updatedAt: Date.now(),
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/messages?')) {
        return new Response(JSON.stringify({ messages: [{ id: 'm1' }] }), { status: 200 });
      }
      if (url.includes('/messages/m1?format=full')) {
        return new Response(
          JSON.stringify({
            id: 'm1',
            snippet: 'Preview',
            payload: {
              mimeType: 'text/plain',
              headers: [
                { name: 'Subject', value: 'Hello' },
                { name: 'From', value: 'Bob <bob@example.com>' },
              ],
              body: { data: btoa('Full text').replace(/\+/g, '-').replace(/\//g, '_') },
            },
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          id: 'm1',
          snippet: 'Preview',
          internalDate: '1700000000000',
          payload: {
            headers: [
              { name: 'Subject', value: 'Hello' },
              { name: 'From', value: 'Bob <bob@example.com>' },
            ],
          },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    try {
      const listRaw = await executeReadOnlyToolAsync(
        {
          id: 'q1',
          type: 'function',
          function: {
            name: 'query_emails',
            arguments: JSON.stringify({ provider: 'gmail', maxResults: 5 }),
          },
        },
        baseSnapshot
      );
      const listParsed = JSON.parse(listRaw) as { ok: boolean; count: number };
      expect(listParsed.ok).toBe(true);
      expect(listParsed.count).toBe(1);

      const readRaw = await executeReadOnlyToolAsync(
        {
          id: 'r1',
          type: 'function',
          function: {
            name: 'read_email',
            arguments: JSON.stringify({ provider: 'gmail', messageId: 'm1' }),
          },
        },
        baseSnapshot
      );
      const readParsed = JSON.parse(readRaw) as { ok: boolean; email: { bodyText: string } };
      expect(readParsed.ok).toBe(true);
      expect(readParsed.email.bodyText).toBe('Full text');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('registers and parses all 6 new email automation tools', () => {
    for (const name of [
      'mark_emails_read',
      'batch_trash_emails',
      'send_email',
      'archive_emails',
      'star_email',
      'restore_email',
    ]) {
      expect(MUTATING_TOOL_NAMES.has(name)).toBe(true);
    }

    const markAll = parseToolCallToProposedAction(
      {
        id: 'm1',
        type: 'function',
        function: {
          name: 'mark_emails_read',
          arguments: JSON.stringify({ provider: 'gmail', markAllUnread: true, read: true }),
        },
      },
      baseSnapshot
    );
    expect(markAll?.kind).toBe('mark_emails_read');
    if (markAll?.kind === 'mark_emails_read') {
      expect(markAll.payload.markAllUnread).toBe(true);
      expect(markAll.payload.read).toBe(true);
    }

    const invalidMark = parseToolCallToProposedAction(
      {
        id: 'm2',
        type: 'function',
        function: {
          name: 'mark_emails_read',
          arguments: JSON.stringify({ provider: 'all', markAllUnread: false, items: [] }),
        },
      },
      baseSnapshot
    );
    expect(invalidMark).toBeNull();

    const batchTrash = parseToolCallToProposedAction(
      {
        id: 'bt1',
        type: 'function',
        function: {
          name: 'batch_trash_emails',
          arguments: JSON.stringify({
            items: [
              { provider: 'gmail', messageId: 'g1', subject: 'A' },
              { provider: 'gmail', messageId: 'g1', subject: 'Duplicate' },
              { provider: 'outlook', messageId: 'o1', subject: 'B' },
            ],
          }),
        },
      },
      baseSnapshot
    );
    expect(batchTrash?.kind).toBe('batch_trash_emails');
    expect(batchTrash ? isDeleteProposedAction(batchTrash) : false).toBe(true);
    if (batchTrash?.kind === 'batch_trash_emails') {
      expect(batchTrash.payload.items).toHaveLength(2);
    }

    const sendNew = parseToolCallToProposedAction(
      {
        id: 's1',
        type: 'function',
        function: {
          name: 'send_email',
          arguments: JSON.stringify({
            provider: 'outlook',
            to: 'dev@example.com',
            subject: 'Sync',
            body: 'Ready to ship.',
          }),
        },
      },
      baseSnapshot
    );
    expect(sendNew?.kind).toBe('send_email');
    expect(
      parseToolCallToProposedAction(
        {
          id: 's2',
          type: 'function',
          function: {
            name: 'send_email',
            arguments: JSON.stringify({ provider: 'gmail', to: '', body: 'hi' }),
          },
        },
        baseSnapshot
      )
    ).toBeNull();

    const archive = parseToolCallToProposedAction(
      {
        id: 'a1',
        type: 'function',
        function: {
          name: 'archive_emails',
          arguments: JSON.stringify({
            items: [{ provider: 'gmail', messageId: 'g2', subject: 'Newsletter' }],
          }),
        },
      },
      baseSnapshot
    );
    expect(archive?.kind).toBe('archive_emails');

    const star = parseToolCallToProposedAction(
      {
        id: 'st1',
        type: 'function',
        function: {
          name: 'star_email',
          arguments: JSON.stringify({
            provider: 'outlook',
            messageId: 'o2',
            starred: false,
            subject: 'Important',
          }),
        },
      },
      baseSnapshot
    );
    expect(star?.kind).toBe('star_email');
    if (star?.kind === 'star_email') {
      expect(star.payload.starred).toBe(false);
    }

    const restore = parseToolCallToProposedAction(
      {
        id: 're1',
        type: 'function',
        function: {
          name: 'restore_email',
          arguments: JSON.stringify({
            provider: 'gmail',
            messageId: 'g3',
            subject: 'Oops',
          }),
        },
      },
      baseSnapshot
    );
    expect(restore?.kind).toBe('restore_email');
  });

  it('registers and parses draft, forward, spam, and move tools', () => {
    for (const name of ['create_draft', 'forward_email', 'mark_spam', 'move_email']) {
      expect(MUTATING_TOOL_NAMES.has(name)).toBe(true);
    }

    const draft = parseToolCallToProposedAction(
      {
        id: 'd1',
        type: 'function',
        function: {
          name: 'create_draft',
          arguments: JSON.stringify({
            provider: 'gmail',
            to: 'a@example.com',
            cc: 'c@example.com',
            subject: 'Draft',
            body: 'Hello draft',
          }),
        },
      },
      baseSnapshot
    );
    expect(draft?.kind).toBe('create_draft');

    const fwd = parseToolCallToProposedAction(
      {
        id: 'f1',
        type: 'function',
        function: {
          name: 'forward_email',
          arguments: JSON.stringify({
            provider: 'outlook',
            messageId: 'o1',
            to: 'b@example.com',
            comment: 'FYI',
          }),
        },
      },
      baseSnapshot
    );
    expect(fwd?.kind).toBe('forward_email');

    const spam = parseToolCallToProposedAction(
      {
        id: 'sp1',
        type: 'function',
        function: {
          name: 'mark_spam',
          arguments: JSON.stringify({
            provider: 'gmail',
            messageId: 'g9',
            spam: true,
          }),
        },
      },
      baseSnapshot
    );
    expect(spam?.kind).toBe('mark_spam');

    const move = parseToolCallToProposedAction(
      {
        id: 'mv1',
        type: 'function',
        function: {
          name: 'move_email',
          arguments: JSON.stringify({
            provider: 'outlook',
            messageId: 'o9',
            folderId: 'folder-work',
            folderName: 'Work',
          }),
        },
      },
      baseSnapshot
    );
    expect(move?.kind).toBe('move_email');
  });

  it('parses block_sender and unsubscribe_email actions safely', () => {
    expect(MUTATING_TOOL_NAMES.has('block_sender')).toBe(true);
    expect(MUTATING_TOOL_NAMES.has('unsubscribe_email')).toBe(true);

    const block = parseToolCallToProposedAction(
      {
        id: 'blk1',
        type: 'function',
        function: {
          name: 'block_sender',
          arguments: JSON.stringify({
            senders: ['AI@gshh.top', 'ai@gshh.top', 'invalid', 'news@appllama.io'],
          }),
        },
      },
      baseSnapshot
    );
    expect(block?.kind).toBe('block_sender');
    if (block?.kind === 'block_sender') {
      expect(block.payload.mode).toBe('trash');
      expect(block.payload.senders).toEqual(['ai@gshh.top', 'news@appllama.io']);
    }

    const unsub = parseToolCallToProposedAction(
      {
        id: 'uns1',
        type: 'function',
        function: {
          name: 'unsubscribe_email',
          arguments: JSON.stringify({
            items: [
              {
                provider: 'gmail',
                messageId: 'm1',
                from: 'Pinterest',
                method: 'one_click',
                httpsUrl: 'https://pinterest.com/unsub',
              },
              {
                provider: 'gmail',
                messageId: 'm2',
                method: 'one_click',
                httpsUrl: 'http://insecure.example.com/unsub',
              },
              {
                provider: 'gmail',
                messageId: 'm3',
                from: 'Apple',
                method: 'mailto',
                mailtoAddress: 'unsub@apple.com',
              },
              {
                provider: 'gmail',
                messageId: 'm4',
                from: 'Dribbble',
                method: 'open_url',
                httpsUrl: 'https://dribbble.com/unsub',
              },
            ],
          }),
        },
      },
      baseSnapshot
    );
    expect(unsub?.kind).toBe('unsubscribe_email');
    if (unsub?.kind === 'unsubscribe_email') {
      expect(unsub.payload.items).toHaveLength(3);
      expect(unsub.payload.items.map((i) => i.method)).toEqual([
        'one_click',
        'mailto',
        'open_url',
      ]);
    }
  });

  it('returns scope_missing from list_mail_filters when Gmail token lacks settings scope', async () => {
    await saveMailToken({
      provider: 'gmail',
      accessToken: 'tok-readonly',
      expiresAt: Date.now() + 600_000,
      scope: 'https://www.googleapis.com/auth/gmail.modify',
      updatedAt: Date.now(),
    });
    const raw = await executeReadOnlyToolAsync(
      {
        id: 'lf1',
        type: 'function',
        function: { name: 'list_mail_filters', arguments: '{}' },
      },
      baseSnapshot
    );
    const parsed = JSON.parse(raw) as { ok: boolean; reason?: string };
    expect(parsed.ok).toBe(false);
    expect(parsed.reason).toBe('scope_missing');
  });
});
