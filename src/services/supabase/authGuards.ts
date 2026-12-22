import type { AuthErrorCode } from './types';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const EMAIL_MAX_LENGTH = 254;
export const DISPLAY_NAME_MAX_LENGTH = 32;
export const MIN_HUMAN_SUBMIT_MS = 1200;
export const RESEND_COOLDOWN_MS = 60_000;

export function normalizeDisplayName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function validateDisplayName(
  raw: string
): { ok: true; value: string } | { ok: false; code: AuthErrorCode } {
  const value = normalizeDisplayName(raw);
  const length = Array.from(value).length;
  if (length < 1 || length > DISPLAY_NAME_MAX_LENGTH) {
    return { ok: false, code: 'invalid_display_name' };
  }
  return { ok: true, value };
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface ResolvedAuthIdentities {
  provider: string;
  providers: string[];
  hasEmailIdentity: boolean;
  hasGoogleIdentity: boolean;
}

export function resolveAuthIdentities(user: {
  identities?: Array<{ provider?: string }> | null;
  app_metadata?: Record<string, unknown> | null;
}): ResolvedAuthIdentities {
  const set = new Set<string>();
  if (Array.isArray(user.identities)) {
    for (const identity of user.identities) {
      if (typeof identity?.provider === 'string' && identity.provider.trim()) {
        set.add(identity.provider.trim().toLowerCase());
      }
    }
  }
  if (set.size === 0) {
    const appMeta = user.app_metadata ?? {};
    const rawProviders = appMeta.providers;
    if (Array.isArray(rawProviders)) {
      for (const p of rawProviders) {
        if (typeof p === 'string' && p.trim()) {
          set.add(p.trim().toLowerCase());
        }
      }
    }
    if (set.size === 0 && typeof appMeta.provider === 'string' && appMeta.provider.trim()) {
      set.add(appMeta.provider.trim().toLowerCase());
    }
  }
  if (set.size === 0) {
    set.add('email');
  }

  const providers = Array.from(set);
  const hasEmailIdentity = set.has('email');
  const hasGoogleIdentity = set.has('google');
  const provider =
    hasGoogleIdentity && !hasEmailIdentity
      ? 'google'
      : hasEmailIdentity
      ? 'email'
      : providers[0] ?? 'email';

  return {
    provider,
    providers,
    hasEmailIdentity,
    hasGoogleIdentity,
  };
}

export interface PasswordStrengthResult {
  valid: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  hasMinLength: boolean;
  hasLetter: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
  hasMixedCase: boolean;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  const email = normalizeEmail(raw);
  if (!email || email.length > EMAIL_MAX_LENGTH) return false;
  if (email.includes('..')) return false;
  const [local, domain] = email.split('@');
  if (!local || !domain || local.length > 64) return false;
  return EMAIL_RE.test(email);
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const hasMinLength = password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH;
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasLetter = hasLower || hasUpper;
  const hasNumber = /\d/.test(password);
  const hasSymbol = /[^a-zA-Z0-9\s]/.test(password);
  const hasMixedCase = hasLower && hasUpper;

  let score = 0;
  if (password.length >= PASSWORD_MIN_LENGTH) score += 1;
  if (hasLetter && hasNumber) score += 1;
  if (hasMixedCase || password.length >= 12) score += 1;
  if (hasSymbol && password.length >= 10) score += 1;

  const valid = hasMinLength && hasLetter && hasNumber;
  return {
    valid,
    score: Math.min(4, score) as 0 | 1 | 2 | 3 | 4,
    hasMinLength,
    hasLetter,
    hasNumber,
    hasSymbol,
    hasMixedCase,
  };
}

export interface BotCheckInput {
  honeypot: string;
  formOpenedAtMs: number;
  nowMs?: number;
  requireCaptchaToken: boolean;
  captchaToken: string | null;
}

export function checkBotGuard(input: BotCheckInput): { ok: true } | { ok: false; code: AuthErrorCode } {
  if (input.honeypot.trim().length > 0) {
    return { ok: false, code: 'bot_detected' };
  }
  const now = input.nowMs ?? Date.now();
  if (now - input.formOpenedAtMs < MIN_HUMAN_SUBMIT_MS) {
    return { ok: false, code: 'bot_detected' };
  }
  if (input.requireCaptchaToken && !input.captchaToken?.trim()) {
    return { ok: false, code: 'captcha_required' };
  }
  return { ok: true };
}

interface ThrottleState {
  failures: number;
  blockedUntilMs: number;
  lastAttemptMs: number;
}

const throttleMap = new Map<string, ThrottleState>();

export function getThrottleRemainingSec(scope: string, nowMs = Date.now()): number {
  const entry = throttleMap.get(scope);
  if (!entry) return 0;
  const remainingMs = entry.blockedUntilMs - nowMs;
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

export function recordAuthAttemptFailure(scope: string, nowMs = Date.now()): number {
  const prev = throttleMap.get(scope) ?? { failures: 0, blockedUntilMs: 0, lastAttemptMs: 0 };
  const failures = prev.failures + 1;
  // 连续失败 3 次起按指数退避冷却，上限 5 分钟
  let cooldownMs = 0;
  if (failures >= 3) {
    const exp = Math.min(5, failures - 3);
    cooldownMs = Math.min(300_000, 10_000 * 2 ** exp);
  } else {
    cooldownMs = 1500;
  }
  throttleMap.set(scope, {
    failures,
    blockedUntilMs: nowMs + cooldownMs,
    lastAttemptMs: nowMs,
  });
  return Math.ceil(cooldownMs / 1000);
}

export function recordAuthAttemptSuccess(scope: string): void {
  throttleMap.delete(scope);
}

export function setAuthCooldown(scope: string, cooldownMs: number, nowMs = Date.now()): void {
  const prev = throttleMap.get(scope) ?? { failures: 0, blockedUntilMs: 0, lastAttemptMs: 0 };
  throttleMap.set(scope, {
    ...prev,
    blockedUntilMs: Math.max(prev.blockedUntilMs, nowMs + Math.max(0, cooldownMs)),
    lastAttemptMs: nowMs,
  });
}

export function resetAuthThrottles(): void {
  throttleMap.clear();
}

export function isSafeAuthRedirectUrl(rawUrl: string): boolean {
  if (!rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      return Boolean(parsed.hostname);
    }
    if (parsed.protocol === 'http:') {
      return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    }
    return false;
  } catch {
    return false;
  }
}

export function mapSupabaseAuthError(error: { message?: string; status?: number; code?: string } | null): {
  code: AuthErrorCode;
  isRetryable: boolean;
} {
  if (!error) {
    return { code: 'unknown', isRetryable: false };
  }
  const msg = (error.message ?? '').toLowerCase();
  const code = (error.code ?? '').toLowerCase();

  if (error.status === 429 || code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit' || msg.includes('rate limit') || msg.includes('too many')) {
    return { code: 'rate_limited', isRetryable: true };
  }
  if (msg.includes('captcha')) {
    return { code: 'captcha_required', isRetryable: false };
  }
  if (
    code === 'manual_linking_disabled' ||
    msg.includes('manual linking is disabled') ||
    msg.includes('manual_linking_disabled')
  ) {
    return { code: 'manual_linking_disabled', isRetryable: false };
  }
  if (
    code === 'identity_already_exists' ||
    msg.includes('identity is already linked') ||
    msg.includes('identity already exists') ||
    msg.includes('already linked to another user')
  ) {
    return { code: 'identity_already_exists', isRetryable: false };
  }
  if (
    msg.includes('email_exists') ||
    code === 'email_exists'
  ) {
    return { code: 'email_already_exists', isRetryable: false };
  }
  if (msg.includes('email not confirmed') || code === 'email_not_confirmed') {
    return { code: 'email_not_confirmed', isRetryable: false };
  }
  // 统一归类凭据错误，避免泄露邮箱是否存在
  if (
    msg.includes('invalid login credentials') ||
    msg.includes('user not found') ||
    msg.includes('user already registered') ||
    msg.includes('email address is already registered') ||
    code === 'invalid_credentials'
  ) {
    return { code: 'invalid_credentials', isRetryable: false };
  }
  if (msg.includes('password') && (msg.includes('short') || msg.includes('weak') || msg.includes('least'))) {
    return { code: 'weak_password', isRetryable: false };
  }
  if (msg.includes('failed to fetch') || msg.includes('network') || msg.includes('load failed')) {
    return { code: 'network_error', isRetryable: true };
  }
  if (msg.includes('cancel') || msg.includes('closed')) {
    return { code: 'oauth_cancelled', isRetryable: false };
  }
  return { code: 'unknown', isRetryable: false };
}
