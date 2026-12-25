import { afterEach, describe, expect, it } from 'vitest';
import {
  ACCOUNT_PREVIEW_SNAPSHOT_KEY,
  readAccountPreview,
} from '../../services/supabase/accountPreview';
import { SUPABASE_AUTH_STORAGE_KEY } from '../../services/supabase/client';
import type { AuthUserSummary } from '../../services/supabase/types';
import { useSyncStore } from '../useSyncStore';

function createMockStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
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

const SNAP_STORAGE_KEY = `tabos_widget_snap_v1:${ACCOUNT_PREVIEW_SNAPSHOT_KEY}`;
const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;
const originalChrome = (globalThis as { chrome?: unknown }).chrome;

function makeUser(overrides: Partial<AuthUserSummary> = {}): AuthUserSummary {
  return {
    id: 'u-1',
    email: 'a@example.com',
    displayName: 'Alice',
    avatarUrl: 'https://example.com/alice.webp',
    emailVerified: true,
    provider: 'google',
    providers: ['google'],
    hasEmailIdentity: false,
    hasGoogleIdentity: true,
    pendingEmail: null,
    isCustomAvatar: true,
    ...overrides,
  };
}

afterEach(() => {
  useSyncStore.getState().resetForSignOut();
  if (originalLocalStorage === undefined) {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  } else {
    (globalThis as { localStorage?: Storage }).localStorage = originalLocalStorage;
  }
  if (originalChrome === undefined) {
    delete (globalThis as { chrome?: unknown }).chrome;
  } else {
    (globalThis as { chrome?: unknown }).chrome = originalChrome;
  }
});

describe('useSyncStore account preview consistency', () => {
  it('syncs preview snapshot on sign-in, matching profile update, and sign-out', () => {
    delete (globalThis as { chrome?: unknown }).chrome;
    const mockStorage = createMockStorage({
      [SUPABASE_AUTH_STORAGE_KEY]: JSON.stringify({ access_token: 'valid-token' }),
    });
    (globalThis as { localStorage?: Storage }).localStorage = mockStorage;

    const user = makeUser();
    useSyncStore.getState().setAuthState('signed_in', user);
    expect(useSyncStore.getState().accountPreview?.userId).toBe('u-1');
    expect(useSyncStore.getState().accountPreview?.avatarUrl).toBe(user.avatarUrl);
    expect(readAccountPreview()?.displayName).toBe('Alice');

    useSyncStore.getState().updateUserIfMatches('other-user', makeUser({ displayName: 'Ignored' }));
    expect(useSyncStore.getState().user?.displayName).toBe('Alice');
    expect(useSyncStore.getState().accountPreview?.displayName).toBe('Alice');

    useSyncStore.getState().updateUserIfMatches('u-1', makeUser({ displayName: 'Alice Updated' }));
    expect(useSyncStore.getState().user?.displayName).toBe('Alice Updated');
    expect(useSyncStore.getState().accountPreview?.displayName).toBe('Alice Updated');
    expect(readAccountPreview()?.displayName).toBe('Alice Updated');

    useSyncStore.getState().resetForSignOut();
    expect(useSyncStore.getState().authStatus).toBe('signed_out');
    expect(useSyncStore.getState().user).toBeNull();
    expect(useSyncStore.getState().accountPreview).toBeNull();
    expect(mockStorage.getItem(SNAP_STORAGE_KEY)).toBeNull();
  });

  it('clears preview snapshot when transitioning to unconfigured or signed_out via setAuthState', () => {
    delete (globalThis as { chrome?: unknown }).chrome;
    const mockStorage = createMockStorage({
      [SUPABASE_AUTH_STORAGE_KEY]: JSON.stringify({ access_token: 'valid-token' }),
    });
    (globalThis as { localStorage?: Storage }).localStorage = mockStorage;

    useSyncStore.getState().setAuthState('signed_in', makeUser());
    expect(mockStorage.getItem(SNAP_STORAGE_KEY)).not.toBeNull();

    useSyncStore.getState().setAuthState('unconfigured', null);
    expect(useSyncStore.getState().accountPreview).toBeNull();
    expect(mockStorage.getItem(SNAP_STORAGE_KEY)).toBeNull();
  });
});
