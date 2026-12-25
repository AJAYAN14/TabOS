import type React from 'react';
import {
  isExtensionStorageAvailable,
  readWidgetSnapshot,
  removeWidgetSnapshot,
  writeWidgetSnapshot,
} from '../../platform/storage';
import { isSafeHttpUrl } from './authGuards';
import { SUPABASE_AUTH_STORAGE_KEY } from './client';
import type { AuthStatus, AuthUserSummary } from './types';

export const ACCOUNT_PREVIEW_SNAPSHOT_KEY = 'account_preview_v1';

export interface AccountPreview {
  version: 1;
  userId: string;
  displayName: string;
  avatarUrl: string;
  isCustomAvatar: boolean;
  initial: string;
  updatedAt: number;
}

export type DisplayAccountMode = 'account' | 'pending' | 'guest';

export interface DisplayAccountState {
  mode: DisplayAccountMode;
  isAuthoritativeSignedIn: boolean;
  isPreview: boolean;
  userId: string;
  displayName: string;
  avatarUrl: string;
  initial: string;
}

interface AvatarGradientPair {
  top: string;
  bottom: string;
}

const AVATAR_GRADIENTS_LIGHT: readonly AvatarGradientPair[] = [
  { top: '#5e9ff7', bottom: '#3a78dc' },
  { top: '#56c2cf', bottom: '#2e98aa' },
  { top: '#62c48c', bottom: '#3a9c67' },
  { top: '#f3b25a', bottom: '#d9872b' },
  { top: '#ef8b6f', bottom: '#d46346' },
  { top: '#e57c97', bottom: '#c45473' },
  { top: '#7c96cc', bottom: '#556fa8' },
  { top: '#9898a0', bottom: '#74747c' },
];

const AVATAR_GRADIENTS_DARK: readonly AvatarGradientPair[] = [
  { top: '#4f8ae0', bottom: '#2e63b8' },
  { top: '#46a6b3', bottom: '#267d8c' },
  { top: '#4ea977', bottom: '#308256' },
  { top: '#db9b48', bottom: '#b87020' },
  { top: '#d6785e', bottom: '#b55238' },
  { top: '#cc6882', bottom: '#a6435e' },
  { top: '#6880b5', bottom: '#485f91' },
  { top: '#7c7c85', bottom: '#5c5c64' },
];

function hashAvatarSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function getAccountAvatarGradient(
  seed: string | null | undefined,
  isDark: boolean
): string {
  const palette = isDark ? AVATAR_GRADIENTS_DARK : AVATAR_GRADIENTS_LIGHT;
  const normalized = (seed ?? '').trim();
  const idx = normalized ? hashAvatarSeed(normalized) % palette.length : palette.length - 1;
  const pair = palette[idx];
  return `linear-gradient(180deg, ${pair.top} 0%, ${pair.bottom} 100%)`;
}

export function getAccountAvatarInitialStyle(
  seed: string | null | undefined,
  isDark: boolean
): React.CSSProperties {
  return {
    backgroundImage: getAccountAvatarGradient(seed, isDark),
    color: '#ffffff',
    boxShadow: isDark
      ? 'inset 0 1px 0 rgba(255, 255, 255, 0.22), inset 0 0 0 0.5px rgba(255, 255, 255, 0.12)'
      : 'inset 0 1px 0 rgba(255, 255, 255, 0.30), inset 0 0 0 0.5px rgba(0, 0, 0, 0.06)',
  };
}

export function deriveAccountInitial(
  displayName?: string | null,
  email?: string | null
): string {
  const source = (displayName ?? '').trim() || (email ?? '').trim() || 'T';
  return Array.from(source)[0]?.toUpperCase() || 'T';
}

export function hasSupabaseSessionMarker(raw: unknown): boolean {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return false;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return false;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return false;
  }
  const record = parsed as Record<string, unknown>;
  const hasAccess = typeof record.access_token === 'string' && record.access_token.trim().length > 0;
  const hasRefresh = typeof record.refresh_token === 'string' && record.refresh_token.trim().length > 0;
  return hasAccess || hasRefresh;
}

export function hasLocalSessionHint(): boolean {
  if (isExtensionStorageAvailable() || typeof localStorage === 'undefined') {
    return false;
  }
  try {
    return hasSupabaseSessionMarker(localStorage.getItem(SUPABASE_AUTH_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function isAccountPreview(value: unknown): value is AccountPreview {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Partial<AccountPreview>;
  if (candidate.version !== 1) return false;
  if (typeof candidate.userId !== 'string' || candidate.userId.trim().length === 0) {
    return false;
  }
  if (typeof candidate.displayName !== 'string') return false;
  if (typeof candidate.avatarUrl !== 'string') return false;
  if (candidate.avatarUrl.length > 0 && !isSafeHttpUrl(candidate.avatarUrl)) {
    return false;
  }
  if (typeof candidate.isCustomAvatar !== 'boolean') return false;
  if (typeof candidate.initial !== 'string' || candidate.initial.trim().length === 0) {
    return false;
  }
  if (typeof candidate.updatedAt !== 'number' || !Number.isFinite(candidate.updatedAt)) {
    return false;
  }
  return true;
}

export function toAccountPreview(user: AuthUserSummary, updatedAt = Date.now()): AccountPreview {
  const safeAvatarUrl = isSafeHttpUrl(user.avatarUrl) ? user.avatarUrl.trim() : '';
  const safeDisplayName = Array.from((user.displayName ?? '').trim()).slice(0, 80).join('');
  return {
    version: 1,
    userId: user.id,
    displayName: safeDisplayName,
    avatarUrl: safeAvatarUrl,
    isCustomAvatar: Boolean(user.isCustomAvatar && safeAvatarUrl),
    initial: deriveAccountInitial(safeDisplayName, user.email),
    updatedAt,
  };
}

export function isSameAccountPreview(
  a: AccountPreview | null,
  b: AccountPreview | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.version === b.version &&
    a.userId === b.userId &&
    a.displayName === b.displayName &&
    a.avatarUrl === b.avatarUrl &&
    a.isCustomAvatar === b.isCustomAvatar &&
    a.initial === b.initial
  );
}

export function readAccountPreview(): AccountPreview | null {
  const snapshot = readWidgetSnapshot<AccountPreview>(
    ACCOUNT_PREVIEW_SNAPSHOT_KEY,
    isAccountPreview
  );
  if (!snapshot) return null;

  // Web 端会话键同步可读，若已无有效会话标记则立即判定快照过期并清理
  if (!isExtensionStorageAvailable() && !hasLocalSessionHint()) {
    removeWidgetSnapshot(ACCOUNT_PREVIEW_SNAPSHOT_KEY);
    return null;
  }

  return snapshot;
}

export function writeAccountPreview(
  preview: AccountPreview,
  previous?: AccountPreview | null
): AccountPreview {
  if (previous && isSameAccountPreview(previous, preview)) {
    return previous;
  }
  writeWidgetSnapshot<AccountPreview>(ACCOUNT_PREVIEW_SNAPSHOT_KEY, preview);
  return preview;
}

export function clearAccountPreview(): void {
  removeWidgetSnapshot(ACCOUNT_PREVIEW_SNAPSHOT_KEY);
}

export function resolveDisplayAccount(input: {
  authStatus: AuthStatus;
  user: AuthUserSummary | null;
  accountPreview: AccountPreview | null;
  hasSessionHint: boolean;
}): DisplayAccountState {
  if (input.authStatus === 'signed_in' && input.user) {
    return {
      mode: 'account',
      isAuthoritativeSignedIn: true,
      isPreview: false,
      userId: input.user.id,
      displayName: input.user.displayName,
      avatarUrl: isSafeHttpUrl(input.user.avatarUrl) ? input.user.avatarUrl.trim() : '',
      initial: deriveAccountInitial(input.user.displayName, input.user.email),
    };
  }

  if (input.authStatus === 'initializing') {
    if (input.accountPreview) {
      return {
        mode: 'account',
        isAuthoritativeSignedIn: false,
        isPreview: true,
        userId: input.accountPreview.userId,
        displayName: input.accountPreview.displayName,
        avatarUrl: input.accountPreview.avatarUrl,
        initial: input.accountPreview.initial,
      };
    }
    if (input.hasSessionHint) {
      return {
        mode: 'pending',
        isAuthoritativeSignedIn: false,
        isPreview: false,
        userId: '',
        displayName: '',
        avatarUrl: '',
        initial: '',
      };
    }
  }

  return {
    mode: 'guest',
    isAuthoritativeSignedIn: false,
    isPreview: false,
    userId: '',
    displayName: '',
    avatarUrl: '',
    initial: '',
  };
}
