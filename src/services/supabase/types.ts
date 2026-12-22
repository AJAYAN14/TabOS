import type { PersistedState } from '../../types';

export type AuthStatus = 'unconfigured' | 'initializing' | 'signed_out' | 'signed_in';

export type SyncStatus =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'conflict'
  | 'error'
  | 'disabled';

export interface AuthUserSummary {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  emailVerified: boolean;
  provider: string;
  providers: string[];
  hasEmailIdentity: boolean;
  hasGoogleIdentity: boolean;
  pendingEmail: string | null;
  isCustomAvatar: boolean;
}

export interface UserProfileRecord {
  id: string;
  display_name: string;
  avatar_url: string;
  updated_at?: string;
}

export interface CloudStateSnapshot {
  user_id: string;
  schema_version: number;
  state_json: PersistedState;
  revision: number;
  device_id: string;
  checksum: string;
  updated_at: string;
}

export interface UpsertStateRpcResult {
  conflict: boolean;
  snapshot: CloudStateSnapshot;
}

export type SyncConflictReason = 'initial_login' | 'revision_conflict';

export interface SyncConflictPayload {
  reason: SyncConflictReason;
  localState: PersistedState;
  remoteSnapshot: CloudStateSnapshot;
}

export type AuthErrorCode =
  | 'not_configured'
  | 'invalid_email'
  | 'email_unchanged'
  | 'email_already_exists'
  | 'email_change_not_allowed'
  | 'password_change_not_allowed'
  | 'invalid_display_name'
  | 'invalid_avatar_file'
  | 'avatar_too_large'
  | 'avatar_upload_failed'
  | 'weak_password'
  | 'password_mismatch'
  | 'captcha_required'
  | 'bot_detected'
  | 'rate_limited'
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'network_error'
  | 'oauth_cancelled'
  | 'oauth_failed'
  | 'google_already_linked'
  | 'identity_already_exists'
  | 'manual_linking_disabled'
  | 'unsafe_redirect'
  | 'extension_captcha_redirect'
  | 'unknown';

export interface AuthActionResult {
  ok: boolean;
  code?: AuthErrorCode;
  message?: string;
  needsEmailConfirmation?: boolean;
  retryAfterSec?: number;
}

export interface SupabaseRuntimeConfig {
  url: string;
  anonKey: string;
  turnstileSiteKey: string;
  authWebUrl: string;
  configured: boolean;
}
