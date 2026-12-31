import type { Session, User } from '@supabase/supabase-js';
import { getT } from '../../i18n';
import { isExtensionEnv } from '../../platform/browser';
import { getSupabaseClient, getSupabaseConfig } from './client';
import {
  RESEND_COOLDOWN_MS,
  checkBotGuard,
  evaluatePasswordStrength,
  getThrottleRemainingSec,
  isSafeAuthRedirectUrl,
  isSafeHttpUrl,
  isValidEmail,
  mapSupabaseAuthError,
  normalizeEmail,
  recordAuthAttemptFailure,
  recordAuthAttemptSuccess,
  resolveAuthIdentities,
  setAuthCooldown,
  validateDisplayName,
} from './authGuards';
import {
  AVATAR_BUCKET,
  isCustomAvatarStorageUrl,
  processAvatarFile,
  resolveEffectiveAvatarUrl,
} from './avatarUtils';
import type {
  AuthActionResult,
  AuthErrorCode,
  AuthUserSummary,
  UserProfileRecord,
} from './types';

function toUserSummary(user: User, profile?: UserProfileRecord | null): AuthUserSummary {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const identities = resolveAuthIdentities(user);

  const profileName =
    typeof profile?.display_name === 'string' && profile.display_name.trim()
      ? profile.display_name.trim()
      : '';
  const metaFullName =
    typeof meta.full_name === 'string' && meta.full_name.trim()
      ? meta.full_name.trim()
      : '';
  const metaName =
    typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : '';

  const displayNameRaw =
    profileName || metaFullName || metaName || (user.email ?? '').split('@')[0] || 'TabOS';

  const { avatarUrl: safeAvatarUrl, isCustomAvatar } = resolveEffectiveAvatarUrl({
    profileAvatarUrl: typeof profile?.avatar_url === 'string' ? profile.avatar_url : '',
    metaPictureUrl: typeof meta.picture === 'string' ? meta.picture : '',
    metaAvatarUrl: typeof meta.avatar_url === 'string' ? meta.avatar_url : '',
  });

  const pendingEmail =
    typeof user.new_email === 'string' && user.new_email.trim()
      ? user.new_email.trim()
      : null;

  return {
    id: user.id,
    email: user.email ?? '',
    displayName: Array.from(displayNameRaw).slice(0, 80).join(''),
    avatarUrl: safeAvatarUrl,
    emailVerified: Boolean(user.email_confirmed_at),
    provider: identities.provider,
    providers: identities.providers,
    hasEmailIdentity: identities.hasEmailIdentity,
    hasGoogleIdentity: identities.hasGoogleIdentity,
    pendingEmail,
    isCustomAvatar,
  };
}

export function getUserSummaryFromSession(
  session: Session | null,
  profile?: UserProfileRecord | null
): AuthUserSummary | null {
  return session?.user ? toUserSummary(session.user, profile) : null;
}

export async function fetchUserProfile(userId: string): Promise<UserProfileRecord | null> {
  const client = getSupabaseClient();
  if (!client || !userId) return null;

  try {
    const { data, error } = await client
      .from('tabos_user_profiles')
      .select('id, display_name, avatar_url, updated_at')
      .eq('id', userId)
      .maybeSingle();

    if (error || !data) {
      return null;
    }
    return data as UserProfileRecord;
  } catch {
    return null;
  }
}

export async function getAuthoritativeUserSummary(
  fallbackUser?: User | null
): Promise<AuthUserSummary | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  let user = fallbackUser ?? null;
  try {
    const { data, error } = await client.auth.getUser();
    if (!error && data.user) {
      user = data.user;
    }
  } catch {
    // 弱网时回退使用传入的会话用户
  }
  if (!user) return null;

  const profile = await fetchUserProfile(user.id);
  return toUserSummary(user, profile);
}

export function isCaptchaEnabledForCurrentEnv(): boolean {
  const config = getSupabaseConfig();
  return !isExtensionEnv() && Boolean(config.turnstileSiteKey);
}

export function needsExternalAuthWebFlow(): boolean {
  const config = getSupabaseConfig();
  return isExtensionEnv() && Boolean(config.turnstileSiteKey);
}

function getWebRedirectUrl(): string | undefined {
  if (typeof window === 'undefined' || isExtensionEnv()) return undefined;
  const candidate = `${window.location.origin}${window.location.pathname}`;
  return isSafeAuthRedirectUrl(candidate) ? candidate : undefined;
}

export interface OAuthCallbackOutcome {
  errorCode: AuthErrorCode;
  errorMessage?: string;
}

export async function consumeOAuthCallbackFromUrl(): Promise<OAuthCallbackOutcome | null> {
  if (typeof window === 'undefined' || isExtensionEnv()) return null;
  const client = getSupabaseClient();
  if (!client) return null;

  const url = new URL(window.location.href);
  const hashParams = new URLSearchParams(url.hash.startsWith('#') ? url.hash.slice(1) : '');
  const code = url.searchParams.get('code');
  const errorCodeRaw =
    url.searchParams.get('error_code') || hashParams.get('error_code') || '';
  const errorDesc =
    url.searchParams.get('error_description') ||
    url.searchParams.get('error') ||
    hashParams.get('error_description') ||
    hashParams.get('error') ||
    '';

  const hasAuthParams =
    Boolean(code) ||
    url.searchParams.has('error') ||
    url.searchParams.has('error_code') ||
    url.searchParams.has('error_description') ||
    hashParams.has('error') ||
    hashParams.has('error_code') ||
    hashParams.has('error_description');

  if (!hasAuthParams) return null;

  try {
    if (errorDesc || errorCodeRaw) {
      const mapped = mapSupabaseAuthError({
        code: errorCodeRaw || undefined,
        message: errorDesc || undefined,
      });
      return {
        errorCode: mapped.code === 'unknown' ? 'oauth_failed' : mapped.code,
        errorMessage: errorDesc || undefined,
      };
    }

    if (code) {
      const { error } = await client.auth.exchangeCodeForSession(code);
      if (error) {
        const mapped = mapSupabaseAuthError(error);
        return {
          errorCode: mapped.code === 'unknown' ? 'oauth_failed' : mapped.code,
          errorMessage: error.message || undefined,
        };
      }
    }
    return null;
  } finally {
    url.searchParams.delete('code');
    url.searchParams.delete('error');
    url.searchParams.delete('error_code');
    url.searchParams.delete('error_description');
    url.searchParams.delete('state');
    const cleanHash =
      hashParams.has('error') ||
      hashParams.has('error_code') ||
      hashParams.has('error_description')
        ? ''
        : url.hash;
    const clean = `${url.pathname}${url.search}${cleanHash}`;
    window.history.replaceState({}, document.title, clean);
  }
}

export async function signInWithEmail(params: {
  email: string;
  password: string;
  honeypot: string;
  formOpenedAtMs: number;
  captchaToken: string | null;
}): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, code: 'not_configured' };

  if (needsExternalAuthWebFlow()) {
    return { ok: false, code: 'extension_captcha_redirect' };
  }

  const retryAfterSec = getThrottleRemainingSec('sign_in');
  if (retryAfterSec > 0) {
    return { ok: false, code: 'rate_limited', retryAfterSec };
  }

  const email = normalizeEmail(params.email);
  if (!isValidEmail(email)) {
    return { ok: false, code: 'invalid_email' };
  }
  if (!params.password) {
    return { ok: false, code: 'invalid_credentials' };
  }

  const botCheck = checkBotGuard({
    honeypot: params.honeypot,
    formOpenedAtMs: params.formOpenedAtMs,
    requireCaptchaToken: isCaptchaEnabledForCurrentEnv(),
    captchaToken: params.captchaToken,
  });
  if (!botCheck.ok) {
    return { ok: false, code: botCheck.code };
  }

  const { error } = await client.auth.signInWithPassword({
    email,
    password: params.password,
    options: params.captchaToken ? { captchaToken: params.captchaToken } : undefined,
  });

  if (error) {
    const cooldown = recordAuthAttemptFailure('sign_in');
    const mapped = mapSupabaseAuthError(error);
    return {
      ok: false,
      code: mapped.code,
      retryAfterSec: mapped.code === 'rate_limited' ? cooldown : undefined,
    };
  }

  recordAuthAttemptSuccess('sign_in');
  return { ok: true };
}

export async function signUpWithEmail(params: {
  email: string;
  password: string;
  confirmPassword: string;
  honeypot: string;
  formOpenedAtMs: number;
  captchaToken: string | null;
}): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, code: 'not_configured' };

  if (needsExternalAuthWebFlow()) {
    return { ok: false, code: 'extension_captcha_redirect' };
  }

  const retryAfterSec = getThrottleRemainingSec('sign_up');
  if (retryAfterSec > 0) {
    return { ok: false, code: 'rate_limited', retryAfterSec };
  }

  const email = normalizeEmail(params.email);
  if (!isValidEmail(email)) {
    return { ok: false, code: 'invalid_email' };
  }
  const strength = evaluatePasswordStrength(params.password);
  if (!strength.valid) {
    return { ok: false, code: 'weak_password' };
  }
  if (params.password !== params.confirmPassword) {
    return { ok: false, code: 'password_mismatch' };
  }

  const botCheck = checkBotGuard({
    honeypot: params.honeypot,
    formOpenedAtMs: params.formOpenedAtMs,
    requireCaptchaToken: isCaptchaEnabledForCurrentEnv(),
    captchaToken: params.captchaToken,
  });
  if (!botCheck.ok) {
    return { ok: false, code: botCheck.code };
  }

  const redirectTo = getWebRedirectUrl();
  const { data, error } = await client.auth.signUp({
    email,
    password: params.password,
    options: {
      ...(redirectTo ? { emailRedirectTo: redirectTo } : {}),
      ...(params.captchaToken ? { captchaToken: params.captchaToken } : {}),
    },
  });

  if (error) {
    const cooldown = recordAuthAttemptFailure('sign_up');
    const mapped = mapSupabaseAuthError(error);
    if (mapped.code === 'invalid_credentials') {
      // 防账户枚举：注册遇到已存在邮箱时不泄露明确状态
      setAuthCooldown('sign_up', RESEND_COOLDOWN_MS);
      return { ok: true, needsEmailConfirmation: true };
    }
    return {
      ok: false,
      code: mapped.code,
      retryAfterSec: mapped.code === 'rate_limited' ? cooldown : undefined,
    };
  }

  setAuthCooldown('sign_up', RESEND_COOLDOWN_MS);
  const needsEmailConfirmation = !data.session;
  return { ok: true, needsEmailConfirmation };
}

export async function requestPasswordReset(params: {
  email: string;
  honeypot: string;
  formOpenedAtMs: number;
  captchaToken: string | null;
}): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, code: 'not_configured' };

  if (needsExternalAuthWebFlow()) {
    return { ok: false, code: 'extension_captcha_redirect' };
  }

  const retryAfterSec = getThrottleRemainingSec('reset_password');
  if (retryAfterSec > 0) {
    return { ok: false, code: 'rate_limited', retryAfterSec };
  }

  const email = normalizeEmail(params.email);
  if (!isValidEmail(email)) {
    return { ok: false, code: 'invalid_email' };
  }

  const botCheck = checkBotGuard({
    honeypot: params.honeypot,
    formOpenedAtMs: params.formOpenedAtMs,
    requireCaptchaToken: isCaptchaEnabledForCurrentEnv(),
    captchaToken: params.captchaToken,
  });
  if (!botCheck.ok) {
    return { ok: false, code: botCheck.code };
  }

  const redirectTo = getWebRedirectUrl();
  const { error } = await client.auth.resetPasswordForEmail(email, {
    ...(redirectTo ? { redirectTo } : {}),
    ...(params.captchaToken ? { captchaToken: params.captchaToken } : {}),
  });

  setAuthCooldown('reset_password', RESEND_COOLDOWN_MS);
  if (error) {
    const mapped = mapSupabaseAuthError(error);
    if (mapped.code === 'rate_limited' || mapped.code === 'captcha_required' || mapped.code === 'network_error') {
      return { ok: false, code: mapped.code, retryAfterSec: Math.ceil(RESEND_COOLDOWN_MS / 1000) };
    }
  }
  // 防枚举：无论邮箱是否存在均返回一致的成功反馈
  return { ok: true, needsEmailConfirmation: true };
}

export async function resendVerificationEmail(
  emailRaw: string,
  captchaToken: string | null
): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, code: 'not_configured' };

  if (needsExternalAuthWebFlow()) {
    return { ok: false, code: 'extension_captcha_redirect' };
  }

  const retryAfterSec = getThrottleRemainingSec('resend_email');
  if (retryAfterSec > 0) {
    return { ok: false, code: 'rate_limited', retryAfterSec };
  }

  const email = normalizeEmail(emailRaw);
  if (!isValidEmail(email)) {
    return { ok: false, code: 'invalid_email' };
  }

  const redirectTo = getWebRedirectUrl();
  const { error } = await client.auth.resend({
    type: 'signup',
    email,
    options: {
      ...(redirectTo ? { emailRedirectTo: redirectTo } : {}),
      ...(captchaToken ? { captchaToken } : {}),
    },
  });

  setAuthCooldown('resend_email', RESEND_COOLDOWN_MS);
  if (error) {
    const mapped = mapSupabaseAuthError(error);
    if (mapped.code === 'rate_limited' || mapped.code === 'captcha_required' || mapped.code === 'network_error') {
      return { ok: false, code: mapped.code, retryAfterSec: Math.ceil(RESEND_COOLDOWN_MS / 1000) };
    }
  }
  return { ok: true };
}

export interface ProfileActionResult extends AuthActionResult {
  user?: AuthUserSummary;
}

async function cleanupOldAvatarFiles(userId: string, keepFileName: string | null): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !userId) return;

  try {
    const { data: items, error } = await client.storage.from(AVATAR_BUCKET).list(userId, {
      limit: 50,
    });
    if (error || !items || items.length === 0) return;

    const pathsToRemove = items
      .filter((item) => item.name && item.name !== keepFileName)
      .map((item) => `${userId}/${item.name}`);

    if (pathsToRemove.length > 0) {
      await client.storage.from(AVATAR_BUCKET).remove(pathsToRemove);
    }
  } catch {
    // 清理旧头像失败不阻断主流程
  }
}

export async function updateAccountDisplayName(rawName: string): Promise<ProfileActionResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, code: 'not_configured' };

  const validation = validateDisplayName(rawName);
  if (!validation.ok) {
    return { ok: false, code: validation.code };
  }

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) {
    const mapped = mapSupabaseAuthError(userError);
    return { ok: false, code: mapped.code };
  }
  const currentUser = userData.user;
  const existingProfile = await fetchUserProfile(currentUser.id);

  const nextProfile: UserProfileRecord = {
    id: currentUser.id,
    display_name: validation.value,
    avatar_url: existingProfile?.avatar_url ?? '',
  };

  const { error: upsertError } = await client
    .from('tabos_user_profiles')
    .upsert(nextProfile, { onConflict: 'id' });

  if (upsertError) {
    const mapped = mapSupabaseAuthError(upsertError);
    return { ok: false, code: mapped.code };
  }

  let updatedUser = currentUser;
  try {
    const { data: authUpdated } = await client.auth.updateUser({
      data: { full_name: validation.value },
    });
    if (authUpdated?.user) {
      updatedUser = authUpdated.user;
    }
  } catch {
    // 权威数据源已写入 tabos_user_profiles，metadata 同步失败不回滚
  }

  return {
    ok: true,
    user: toUserSummary(updatedUser, nextProfile),
  };
}

export async function uploadAccountAvatar(file: File): Promise<ProfileActionResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, code: 'not_configured' };

  const processed = await processAvatarFile(file);
  if (!processed.ok) {
    return { ok: false, code: processed.code };
  }

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) {
    const mapped = mapSupabaseAuthError(userError);
    return { ok: false, code: mapped.code };
  }
  const currentUser = userData.user;
  const existingProfile = await fetchUserProfile(currentUser.id);

  const fileName = `avatar_${Date.now()}.${processed.ext}`;
  const storagePath = `${currentUser.id}/${fileName}`;

  const { error: uploadError } = await client.storage
    .from(AVATAR_BUCKET)
    .upload(storagePath, processed.blob, {
      contentType: processed.contentType,
      upsert: true,
      cacheControl: '31536000',
    });

  if (uploadError) {
    const lower = (uploadError.message ?? '').toLowerCase();
    if (lower.includes('payload') || lower.includes('exceeded') || lower.includes('size')) {
      return { ok: false, code: 'avatar_too_large' };
    }
    return { ok: false, code: 'avatar_upload_failed', message: uploadError.message || undefined };
  }

  const { data: publicUrlData } = client.storage.from(AVATAR_BUCKET).getPublicUrl(storagePath);
  const publicUrl = publicUrlData?.publicUrl ?? '';
  if (!isSafeHttpUrl(publicUrl)) {
    void client.storage.from(AVATAR_BUCKET).remove([storagePath]);
    return { ok: false, code: 'avatar_upload_failed' };
  }

  const nextProfile: UserProfileRecord = {
    id: currentUser.id,
    display_name: existingProfile?.display_name ?? '',
    avatar_url: publicUrl,
  };

  const { error: upsertError } = await client
    .from('tabos_user_profiles')
    .upsert(nextProfile, { onConflict: 'id' });

  if (upsertError) {
    // 写入资料表失败时回滚新上传文件，避免残留孤儿对象
    void client.storage.from(AVATAR_BUCKET).remove([storagePath]);
    const mapped = mapSupabaseAuthError(upsertError);
    return { ok: false, code: mapped.code === 'unknown' ? 'avatar_upload_failed' : mapped.code };
  }

  void cleanupOldAvatarFiles(currentUser.id, fileName);

  let updatedUser = currentUser;
  try {
    const { data: authUpdated } = await client.auth.updateUser({
      data: { avatar_url: publicUrl },
    });
    if (authUpdated?.user) {
      updatedUser = authUpdated.user;
    }
  } catch {
    // 权威数据源已写入 tabos_user_profiles，metadata 同步失败不回滚
  }

  return {
    ok: true,
    user: toUserSummary(updatedUser, nextProfile),
  };
}

export async function removeAccountAvatar(): Promise<ProfileActionResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, code: 'not_configured' };

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) {
    const mapped = mapSupabaseAuthError(userError);
    return { ok: false, code: mapped.code };
  }
  const currentUser = userData.user;
  const existingProfile = await fetchUserProfile(currentUser.id);

  const nextProfile: UserProfileRecord = {
    id: currentUser.id,
    display_name: existingProfile?.display_name ?? '',
    avatar_url: '',
  };

  const { error: upsertError } = await client
    .from('tabos_user_profiles')
    .upsert(nextProfile, { onConflict: 'id' });

  if (upsertError) {
    const mapped = mapSupabaseAuthError(upsertError);
    return { ok: false, code: mapped.code };
  }

  void cleanupOldAvatarFiles(currentUser.id, null);

  let updatedUser = currentUser;
  const meta = (currentUser.user_metadata ?? {}) as Record<string, unknown>;
  const metaAvatar = typeof meta.avatar_url === 'string' ? meta.avatar_url : '';
  if (isCustomAvatarStorageUrl(metaAvatar)) {
    const fallbackPicture =
      typeof meta.picture === 'string' && isSafeHttpUrl(meta.picture) && !isCustomAvatarStorageUrl(meta.picture)
        ? meta.picture
        : '';
    try {
      const { data: authUpdated } = await client.auth.updateUser({
        data: { avatar_url: fallbackPicture || null },
      });
      if (authUpdated?.user) {
        updatedUser = authUpdated.user;
      }
    } catch {
      // ignore metadata cleanup errors
    }
  }

  return {
    ok: true,
    user: toUserSummary(updatedUser, nextProfile),
  };
}

export async function updateAccountEmail(newEmailRaw: string): Promise<ProfileActionResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, code: 'not_configured' };

  const retryAfterSec = getThrottleRemainingSec('change_email');
  if (retryAfterSec > 0) {
    return { ok: false, code: 'rate_limited', retryAfterSec };
  }

  const nextEmail = normalizeEmail(newEmailRaw);
  if (!isValidEmail(nextEmail)) {
    return { ok: false, code: 'invalid_email' };
  }

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) {
    const mapped = mapSupabaseAuthError(userError);
    return { ok: false, code: mapped.code };
  }
  const currentUser = userData.user;
  const identities = resolveAuthIdentities(currentUser);

  if (!identities.hasEmailIdentity) {
    return { ok: false, code: 'email_change_not_allowed' };
  }

  if (normalizeEmail(currentUser.email ?? '') === nextEmail) {
    return { ok: false, code: 'email_unchanged' };
  }

  const redirectTo = getWebRedirectUrl();
  const { data, error } = await client.auth.updateUser(
    { email: nextEmail },
    redirectTo ? { emailRedirectTo: redirectTo } : undefined
  );

  if (error) {
    const msg = (error.message ?? '').toLowerCase();
    const code = (error.code ?? '').toLowerCase();
    if (
      code === 'email_exists' ||
      msg.includes('already registered') ||
      msg.includes('already been registered') ||
      msg.includes('email_exists')
    ) {
      return { ok: false, code: 'email_already_exists' };
    }
    const mapped = mapSupabaseAuthError(error);
    return {
      ok: false,
      code: mapped.code,
      retryAfterSec: mapped.code === 'rate_limited' ? Math.ceil(RESEND_COOLDOWN_MS / 1000) : undefined,
    };
  }

  setAuthCooldown('change_email', RESEND_COOLDOWN_MS);
  const profile = await fetchUserProfile(currentUser.id);
  const updatedUser = data.user ?? currentUser;
  const needsEmailConfirmation =
    normalizeEmail(updatedUser.email ?? '') !== nextEmail || Boolean(updatedUser.new_email);

  return {
    ok: true,
    needsEmailConfirmation,
    user: toUserSummary(updatedUser, profile),
  };
}

export async function updateAccountPassword(newPassword: string, confirmPassword: string): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, code: 'not_configured' };

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) {
    const mapped = mapSupabaseAuthError(userError);
    return { ok: false, code: mapped.code };
  }
  const identities = resolveAuthIdentities(userData.user);
  if (!identities.hasEmailIdentity) {
    return { ok: false, code: 'password_change_not_allowed' };
  }

  const strength = evaluatePasswordStrength(newPassword);
  if (!strength.valid) {
    return { ok: false, code: 'weak_password' };
  }
  if (newPassword !== confirmPassword) {
    return { ok: false, code: 'password_mismatch' };
  }

  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) {
    const mapped = mapSupabaseAuthError(error);
    return { ok: false, code: mapped.code };
  }
  return { ok: true };
}

export async function linkGoogleAccount(): Promise<ProfileActionResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, code: 'not_configured' };

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) {
    const mapped = mapSupabaseAuthError(userError);
    return { ok: false, code: mapped.code };
  }
  const currentUser = userData.user;
  const identities = resolveAuthIdentities(currentUser);
  if (!identities.hasEmailIdentity) {
    return { ok: false, code: 'oauth_failed' };
  }
  if (identities.hasGoogleIdentity) {
    return { ok: false, code: 'google_already_linked' };
  }

  if (isExtensionEnv()) {
    if (!chrome.identity?.launchWebAuthFlow || !chrome.identity?.getRedirectURL) {
      return {
        ok: false,
        code: 'oauth_failed',
        message: getT().authIdentityMissing,
      };
    }
    try {
      const redirectTo = chrome.identity.getRedirectURL('supabase-auth');
      const { data, error } = await client.auth.linkIdentity({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      if (error || !data?.url) {
        const mapped = mapSupabaseAuthError(error);
        return {
          ok: false,
          code: mapped.code === 'unknown' ? 'oauth_failed' : mapped.code,
          message: error?.message || undefined,
        };
      }

      const callbackUrl = await chrome.identity.launchWebAuthFlow({
        url: data.url,
        interactive: true,
      });
      if (!callbackUrl) {
        return { ok: false, code: 'oauth_cancelled' };
      }

      const parsed = new URL(callbackUrl);
      const callbackErrorCode = parsed.searchParams.get('error_code') || '';
      const callbackError =
        parsed.searchParams.get('error_description') ||
        parsed.searchParams.get('error') ||
        '';
      if (callbackError || callbackErrorCode) {
        const mapped = mapSupabaseAuthError({
          code: callbackErrorCode || undefined,
          message: callbackError || undefined,
        });
        return {
          ok: false,
          code: mapped.code === 'unknown' ? 'oauth_failed' : mapped.code,
          message: callbackError || undefined,
        };
      }

      const code = parsed.searchParams.get('code');
      if (!code) {
        return { ok: false, code: 'oauth_failed' };
      }

      const { error: exchangeError } = await client.auth.exchangeCodeForSession(code);
      if (exchangeError) {
        const mapped = mapSupabaseAuthError(exchangeError);
        return {
          ok: false,
          code: mapped.code === 'unknown' ? 'oauth_failed' : mapped.code,
          message: exchangeError.message || undefined,
        };
      }

      const refreshed = await getAuthoritativeUserSummary();
      return {
        ok: true,
        user: refreshed ?? undefined,
      };
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : String(err);
      const lower = rawMessage.toLowerCase();
      if (lower.includes('did not approve') || lower.includes('cancel')) {
        return { ok: false, code: 'oauth_cancelled' };
      }
      const mapped = mapSupabaseAuthError({ message: rawMessage });
      return {
        ok: false,
        code: mapped.code === 'unknown' ? 'oauth_failed' : mapped.code,
        message: rawMessage || undefined,
      };
    }
  }

  const redirectTo = getWebRedirectUrl();
  if (!redirectTo) {
    return { ok: false, code: 'unsafe_redirect' };
  }

  const { error } = await client.auth.linkIdentity({
    provider: 'google',
    options: {
      redirectTo,
      queryParams: {
        prompt: 'select_account',
      },
    },
  });

  if (error) {
    const mapped = mapSupabaseAuthError(error);
    return {
      ok: false,
      code: mapped.code === 'unknown' ? 'oauth_failed' : mapped.code,
      message: error.message || undefined,
    };
  }
  return { ok: true };
}

export async function signInWithGoogle(): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, code: 'not_configured' };

  if (isExtensionEnv()) {
    if (!chrome.identity?.launchWebAuthFlow || !chrome.identity?.getRedirectURL) {
      return {
        ok: false,
        code: 'oauth_failed',
        message: getT().authIdentityMissing,
      };
    }
    try {
      const redirectTo = chrome.identity.getRedirectURL('supabase-auth');
      const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      if (error || !data?.url) {
        console.error('[TabOS Auth] Failed to build Google OAuth URL:', error);
        return {
          ok: false,
          code: 'oauth_failed',
          message: error?.message
            ? getT().authOauthInitFailed.replace('{message}', error.message)
            : undefined,
        };
      }

      const callbackUrl = await chrome.identity.launchWebAuthFlow({
        url: data.url,
        interactive: true,
      });

      if (!callbackUrl) {
        return { ok: false, code: 'oauth_cancelled' };
      }

      const parsed = new URL(callbackUrl);
      const callbackError =
        parsed.searchParams.get('error_description') ||
        parsed.searchParams.get('error');
      if (callbackError) {
        console.error('[TabOS Auth] Google OAuth callback error:', callbackError);
        return {
          ok: false,
          code: 'oauth_failed',
          message: getT().authGoogleCallbackFailed.replace('{message}', callbackError),
        };
      }

      const code = parsed.searchParams.get('code');
      if (!code) {
        console.error('[TabOS Auth] Google OAuth callback missing code:', parsed.origin + parsed.pathname);
        return {
          ok: false,
          code: 'oauth_failed',
          message: getT().authMissingCode.replace('{redirectTo}', redirectTo),
        };
      }

      const { error: exchangeError } = await client.auth.exchangeCodeForSession(code);
      if (exchangeError) {
        console.error('[TabOS Auth] Failed to exchange OAuth code:', exchangeError);
        const mapped = mapSupabaseAuthError(exchangeError);
        return {
          ok: false,
          code: mapped.code,
          message: getT().authSessionExchangeFailed.replace('{message}', exchangeError.message),
        };
      }
      return { ok: true };
    } catch (err) {
      console.error('[TabOS Auth] Google OAuth exception:', err);
      const rawMessage = err instanceof Error ? err.message : String(err);
      const lower = rawMessage.toLowerCase();
      if (lower.includes('did not approve') || lower.includes('cancel')) {
        return { ok: false, code: 'oauth_cancelled' };
      }
      return {
        ok: false,
        code: 'oauth_failed',
        message: rawMessage
          ? getT().authGoogleError.replace('{message}', rawMessage)
          : undefined,
      };
    }
  }

  const redirectTo = getWebRedirectUrl();
  if (!redirectTo) {
    return { ok: false, code: 'unsafe_redirect' };
  }

  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      queryParams: {
        prompt: 'select_account',
      },
    },
  });

  if (error) {
    const mapped = mapSupabaseAuthError(error);
    return { ok: false, code: mapped.code };
  }
  return { ok: true };
}

export async function signOutAccount(): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, code: 'not_configured' };

  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) {
    const mapped = mapSupabaseAuthError(error);
    return { ok: false, code: mapped.code };
  }
  return { ok: true };
}

export function openExternalAuthWebPage(): boolean {
  const config = getSupabaseConfig();
  if (!isSafeAuthRedirectUrl(config.authWebUrl)) return false;
  try {
    if (isExtensionEnv() && chrome.tabs?.create) {
      void chrome.tabs.create({ url: config.authWebUrl });
      return true;
    }
    if (typeof window !== 'undefined') {
      window.open(config.authWebUrl, '_blank', 'noopener,noreferrer');
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
