import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ACCOUNT_PREVIEW_SNAPSHOT_KEY,
  clearAccountPreview,
  deriveAccountInitial,
  getAccountAvatarGradient,
  getAccountAvatarInitialStyle,
  hasLocalSessionHint,
  hasSupabaseSessionMarker,
  isAccountPreview,
  readAccountPreview,
  resolveDisplayAccount,
  toAccountPreview,
  writeAccountPreview,
  type AccountPreview,
} from '../accountPreview';
import { SUPABASE_AUTH_STORAGE_KEY } from '../client';
import type { AuthUserSummary } from '../types';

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
    id: 'user-123',
    email: 'secret@example.com',
    displayName: '林测试',
    avatarUrl: 'https://example.com/avatar.webp',
    emailVerified: true,
    provider: 'google',
    providers: ['google'],
    hasEmailIdentity: false,
    hasGoogleIdentity: true,
    pendingEmail: 'pending@example.com',
    isCustomAvatar: true,
    ...overrides,
  };
}

afterEach(() => {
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

describe('accountPreview', () => {
  it('derives initials safely for unicode, email fallback, and empty input', () => {
    expect(deriveAccountInitial('alice', 'bob@example.com')).toBe('A');
    expect(deriveAccountInitial('  🚀TabOS', 'bob@example.com')).toBe('🚀');
    expect(deriveAccountInitial('', 'charlie@example.com')).toBe('C');
    expect(deriveAccountInitial('   ', '')).toBe('T');
  });

  it('checks supabase session markers without reading token values into state', () => {
    expect(hasSupabaseSessionMarker(null)).toBe(false);
    expect(hasSupabaseSessionMarker('')).toBe(false);
    expect(hasSupabaseSessionMarker('{broken')).toBe(false);
    expect(hasSupabaseSessionMarker('[]')).toBe(false);
    expect(hasSupabaseSessionMarker('{}')).toBe(false);
    expect(hasSupabaseSessionMarker(JSON.stringify({ access_token: '   ' }))).toBe(false);
    expect(hasSupabaseSessionMarker(JSON.stringify({ access_token: 'tok-a' }))).toBe(true);
    expect(hasSupabaseSessionMarker({ refresh_token: 'tok-r' })).toBe(true);
  });

  it('strips sensitive fields and unsafe URLs when building account previews', () => {
    const preview = toAccountPreview(
      makeUser({ avatarUrl: 'javascript:alert(1)', isCustomAvatar: true }),
      1700000000000
    );

    expect(preview).toEqual({
      version: 1,
      userId: 'user-123',
      displayName: '林测试',
      avatarUrl: '',
      isCustomAvatar: false,
      initial: '林',
      updatedAt: 1700000000000,
    });
    expect('email' in preview).toBe(false);
    expect('pendingEmail' in preview).toBe(false);
    expect(isAccountPreview(preview)).toBe(true);
    expect(isAccountPreview({ ...preview, version: 2 })).toBe(false);
    expect(isAccountPreview({ ...preview, avatarUrl: 'data:image/svg+xml;base64,xx' })).toBe(false);
  });

  it('invalidates stale snapshots on Web when auth session marker is absent', () => {
    delete (globalThis as { chrome?: unknown }).chrome;
    const mockStorage = createMockStorage();
    (globalThis as { localStorage?: Storage }).localStorage = mockStorage;

    const preview = toAccountPreview(makeUser(), 123);
    writeAccountPreview(preview);
    expect(mockStorage.getItem(SNAP_STORAGE_KEY)).not.toBeNull();
    expect(hasLocalSessionHint()).toBe(false);

    expect(readAccountPreview()).toBeNull();
    expect(mockStorage.getItem(SNAP_STORAGE_KEY)).toBeNull();

    mockStorage.setItem(SUPABASE_AUTH_STORAGE_KEY, JSON.stringify({ access_token: 'present' }));
    writeAccountPreview(preview);
    expect(hasLocalSessionHint()).toBe(true);
    expect(readAccountPreview()).toEqual(preview);

    clearAccountPreview();
    expect(mockStorage.getItem(SNAP_STORAGE_KEY)).toBeNull();
  });

  it('retains snapshots in extension environment where auth storage is asynchronous', () => {
    const mockStorage = createMockStorage();
    (globalThis as { localStorage?: Storage }).localStorage = mockStorage;
    (globalThis as { chrome?: unknown }).chrome = {
      storage: {
        local: {
          get: async () => ({}),
        },
      },
    };

    const preview = toAccountPreview(makeUser(), 456);
    writeAccountPreview(preview);
    expect(hasLocalSessionHint()).toBe(false);
    expect(readAccountPreview()).toEqual(preview);
  });

  it('skips redundant writes when preview content is unchanged', () => {
    delete (globalThis as { chrome?: unknown }).chrome;
    const mockStorage = createMockStorage();
    const setItemSpy = vi.spyOn(mockStorage, 'setItem');
    (globalThis as { localStorage?: Storage }).localStorage = mockStorage;

    const first = toAccountPreview(makeUser(), 100);
    const sameDifferentTime = toAccountPreview(makeUser(), 200);
    const updated = toAccountPreview(makeUser({ displayName: '新昵称' }), 300);

    const writtenFirst = writeAccountPreview(first, null);
    expect(setItemSpy).toHaveBeenCalledTimes(1);

    const skipped = writeAccountPreview(sameDifferentTime, writtenFirst);
    expect(skipped).toBe(writtenFirst);
    expect(setItemSpy).toHaveBeenCalledTimes(1);

    writeAccountPreview(updated, skipped);
    expect(setItemSpy).toHaveBeenCalledTimes(2);
  });

  it('resolves display state cleanly across all auth and snapshot combinations', () => {
    const user = makeUser();
    const preview: AccountPreview = toAccountPreview(user, 999);

    expect(
      resolveDisplayAccount({
        authStatus: 'signed_in',
        user,
        accountPreview: null,
        hasSessionHint: false,
      })
    ).toEqual({
      mode: 'account',
      isAuthoritativeSignedIn: true,
      isPreview: false,
      userId: user.id,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      initial: '林',
    });

    expect(
      resolveDisplayAccount({
        authStatus: 'initializing',
        user: null,
        accountPreview: preview,
        hasSessionHint: false,
      })
    ).toEqual({
      mode: 'account',
      isAuthoritativeSignedIn: false,
      isPreview: true,
      userId: preview.userId,
      displayName: preview.displayName,
      avatarUrl: preview.avatarUrl,
      initial: '林',
    });

    expect(
      resolveDisplayAccount({
        authStatus: 'initializing',
        user: null,
        accountPreview: null,
        hasSessionHint: true,
      })
    ).toEqual({
      mode: 'pending',
      isAuthoritativeSignedIn: false,
      isPreview: false,
      userId: '',
      displayName: '',
      avatarUrl: '',
      initial: '',
    });

    expect(
      resolveDisplayAccount({
        authStatus: 'initializing',
        user: null,
        accountPreview: null,
        hasSessionHint: false,
      }).mode
    ).toBe('guest');

    expect(
      resolveDisplayAccount({
        authStatus: 'signed_out',
        user: null,
        accountPreview: preview,
        hasSessionHint: true,
      }).mode
    ).toBe('guest');

    expect(
      resolveDisplayAccount({
        authStatus: 'unconfigured',
        user: null,
        accountPreview: preview,
        hasSessionHint: true,
      }).mode
    ).toBe('guest');
  });

  it('produces deterministic gradient styles for account initial fallbacks', () => {
    const lightA = getAccountAvatarGradient('user-123', false);
    const lightB = getAccountAvatarGradient('user-123', false);
    const darkA = getAccountAvatarGradient('user-123', true);
    const emptyFallback = getAccountAvatarGradient('   ', false);

    expect(lightA).toBe(lightB);
    expect(lightA).toMatch(/^linear-gradient\(180deg, #[0-9a-f]{6} 0%, #[0-9a-f]{6} 100%\)$/i);
    expect(darkA).not.toBe(lightA);
    expect(emptyFallback).toContain('#9898a0');

    const style = getAccountAvatarInitialStyle('user-123', true);
    expect(style.backgroundImage).toBe(darkA);
    expect(style.color).toBe('#ffffff');
    expect(typeof style.boxShadow).toBe('string');
  });
});
