import { beforeEach, describe, expect, it } from 'vitest';
import {
  DISPLAY_NAME_MAX_LENGTH,
  MIN_HUMAN_SUBMIT_MS,
  checkBotGuard,
  evaluatePasswordStrength,
  getThrottleRemainingSec,
  isSafeAuthRedirectUrl,
  isSafeHttpUrl,
  isValidEmail,
  mapSupabaseAuthError,
  normalizeDisplayName,
  normalizeEmail,
  recordAuthAttemptFailure,
  recordAuthAttemptSuccess,
  resetAuthThrottles,
  resolveAuthIdentities,
  validateDisplayName,
} from '../authGuards';
import {
  AVATAR_MAX_BYTES,
  GOOGLE_AVATAR_TARGET_SIZE,
  detectImageMimeFromMagicBytes,
  extractAvatarStoragePath,
  resolveEffectiveAvatarUrl,
  upgradeGoogleAvatarUrl,
  validateAvatarFileMeta,
} from '../avatarUtils';

describe('authGuards', () => {
  beforeEach(() => {
    resetAuthThrottles();
  });

  it('validates and normalizes email addresses', () => {
    expect(normalizeEmail('  User@Example.COM  ')).toBe('user@example.com');
    expect(isValidEmail('user@example.com')).toBe(true);
    expect(isValidEmail('bad..email@example.com')).toBe(false);
    expect(isValidEmail('missing-domain@')).toBe(false);
    expect(isValidEmail('no-at-sign.com')).toBe(false);
  });

  it('evaluates password strength rules', () => {
    expect(evaluatePasswordStrength('short1').valid).toBe(false);
    expect(evaluatePasswordStrength('alllettersonly').valid).toBe(false);
    expect(evaluatePasswordStrength('1234567890').valid).toBe(false);
    const strong = evaluatePasswordStrength('TabOS2026!Safe');
    expect(strong.valid).toBe(true);
    expect(strong.score).toBe(4);
  });

  it('blocks honeypot, too-fast submits, and missing captcha tokens', () => {
    const opened = 10_000;
    expect(
      checkBotGuard({
        honeypot: 'http://spam.example',
        formOpenedAtMs: opened,
        nowMs: opened + 5000,
        requireCaptchaToken: false,
        captchaToken: null,
      })
    ).toEqual({ ok: false, code: 'bot_detected' });

    expect(
      checkBotGuard({
        honeypot: '',
        formOpenedAtMs: opened,
        nowMs: opened + MIN_HUMAN_SUBMIT_MS - 1,
        requireCaptchaToken: false,
        captchaToken: null,
      })
    ).toEqual({ ok: false, code: 'bot_detected' });

    expect(
      checkBotGuard({
        honeypot: '',
        formOpenedAtMs: opened,
        nowMs: opened + MIN_HUMAN_SUBMIT_MS + 100,
        requireCaptchaToken: true,
        captchaToken: null,
      })
    ).toEqual({ ok: false, code: 'captcha_required' });

    expect(
      checkBotGuard({
        honeypot: '',
        formOpenedAtMs: opened,
        nowMs: opened + MIN_HUMAN_SUBMIT_MS + 100,
        requireCaptchaToken: true,
        captchaToken: 'valid-token',
      })
    ).toEqual({ ok: true });
  });

  it('applies escalating cooldowns on repeated failures and resets on success', () => {
    const now = 100_000;
    expect(recordAuthAttemptFailure('sign_in', now)).toBe(2);
    expect(recordAuthAttemptFailure('sign_in', now)).toBe(2);
    expect(recordAuthAttemptFailure('sign_in', now)).toBe(10);
    expect(recordAuthAttemptFailure('sign_in', now)).toBe(20);
    expect(getThrottleRemainingSec('sign_in', now + 1000)).toBe(19);
    recordAuthAttemptSuccess('sign_in');
    expect(getThrottleRemainingSec('sign_in', now + 1000)).toBe(0);
  });

  it('guards redirect URLs and avoids account enumeration in error mapping', () => {
    expect(isSafeAuthRedirectUrl('https://tabos.example.com/')).toBe(true);
    expect(isSafeAuthRedirectUrl('http://localhost:5173/')).toBe(true);
    expect(isSafeAuthRedirectUrl('http://evil.example.com/')).toBe(false);
    expect(isSafeAuthRedirectUrl('javascript:alert(1)')).toBe(false);

    expect(mapSupabaseAuthError({ message: 'User already registered' }).code).toBe(
      'invalid_credentials'
    );
    expect(mapSupabaseAuthError({ message: 'Invalid login credentials' }).code).toBe(
      'invalid_credentials'
    );
    expect(mapSupabaseAuthError({ status: 429, message: 'Too many requests' }).code).toBe(
      'rate_limited'
    );
    expect(mapSupabaseAuthError({ message: 'Manual linking is disabled' }).code).toBe(
      'manual_linking_disabled'
    );
    expect(mapSupabaseAuthError({ message: 'Identity is already linked to another user' }).code).toBe(
      'identity_already_exists'
    );
    expect(mapSupabaseAuthError({ code: 'email_exists', message: 'email exists' }).code).toBe(
      'email_already_exists'
    );
  });

  it('validates display names with unicode and whitespace normalization', () => {
    expect(normalizeDisplayName('  张三   TabOS  ')).toBe('张三 TabOS');
    expect(validateDisplayName('   ')).toEqual({ ok: false, code: 'invalid_display_name' });
    expect(validateDisplayName('TabOS 用户🚀')).toEqual({ ok: true, value: 'TabOS 用户🚀' });
    expect(validateDisplayName('a'.repeat(DISPLAY_NAME_MAX_LENGTH + 1))).toEqual({
      ok: false,
      code: 'invalid_display_name',
    });
    expect(validateDisplayName('🚀'.repeat(DISPLAY_NAME_MAX_LENGTH))).toEqual({
      ok: true,
      value: '🚀'.repeat(DISPLAY_NAME_MAX_LENGTH),
    });
  });

  it('resolves pure Google, pure email, and dual-identity accounts accurately', () => {
    expect(
      resolveAuthIdentities({
        identities: [{ provider: 'google' }],
        app_metadata: { provider: 'google', providers: ['google'] },
      })
    ).toEqual({
      provider: 'google',
      providers: ['google'],
      hasEmailIdentity: false,
      hasGoogleIdentity: true,
    });

    expect(
      resolveAuthIdentities({
        identities: [{ provider: 'email' }],
        app_metadata: { provider: 'email', providers: ['email'] },
      })
    ).toEqual({
      provider: 'email',
      providers: ['email'],
      hasEmailIdentity: true,
      hasGoogleIdentity: false,
    });

    expect(
      resolveAuthIdentities({
        identities: [{ provider: 'email' }, { provider: 'google' }],
        app_metadata: { provider: 'email', providers: ['email', 'google'] },
      })
    ).toEqual({
      provider: 'email',
      providers: ['email', 'google'],
      hasEmailIdentity: true,
      hasGoogleIdentity: true,
    });

    expect(
      resolveAuthIdentities({
        identities: [],
        app_metadata: { provider: 'google' },
      })
    ).toEqual({
      provider: 'google',
      providers: ['google'],
      hasEmailIdentity: false,
      hasGoogleIdentity: true,
    });
  });

  it('validates avatar MIME, size, magic bytes, and safe URLs', () => {
    expect(isSafeHttpUrl('https://example.com/avatar.png')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:image/svg+xml;base64,abc')).toBe(false);

    expect(validateAvatarFileMeta({ type: 'image/svg+xml', size: 1024 })).toEqual({
      ok: false,
      code: 'invalid_avatar_file',
    });
    expect(validateAvatarFileMeta({ type: 'image/png', size: AVATAR_MAX_BYTES + 1 })).toEqual({
      ok: false,
      code: 'avatar_too_large',
    });
    expect(validateAvatarFileMeta({ type: 'image/gif', size: 512_000 })).toEqual({
      ok: true,
      mimeType: 'image/gif',
    });

    expect(detectImageMimeFromMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      'image/jpeg'
    );
    expect(
      detectImageMimeFromMagicBytes(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      )
    ).toBe('image/png');
    expect(
      detectImageMimeFromMagicBytes(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))
    ).toBe('image/gif');
    expect(
      detectImageMimeFromMagicBytes(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])
      )
    ).toBe('image/webp');
    expect(detectImageMimeFromMagicBytes(new Uint8Array([0x3c, 0x73, 0x76, 0x67]))).toBeNull();

    expect(
      extractAvatarStoragePath(
        'https://fzzkxymwcambugbxfsvj.supabase.co/storage/v1/object/public/tabos_avatars/user-1/avatar_123.webp'
      )
    ).toBe('user-1/avatar_123.webp');
    expect(
      extractAvatarStoragePath(
        'https://fzzkxymwcambugbxfsvj.supabase.co/storage/v1/object/public/tabos_avatars/..%2Fsecret'
      )
    ).toBeNull();
    expect(extractAvatarStoragePath('https://lh3.googleusercontent.com/a/photo')).toBeNull();
  });

  it('prioritizes custom avatars while syncing updated Google picture otherwise', () => {
    const customUrl =
      'https://fzzkxymwcambugbxfsvj.supabase.co/storage/v1/object/public/tabos_avatars/u1/avatar_1.webp';
    const oldGoogle = 'https://lh3.googleusercontent.com/a/old-photo';
    const newGoogle = 'https://lh3.googleusercontent.com/a/new-photo';

    expect(
      resolveEffectiveAvatarUrl({
        profileAvatarUrl: customUrl,
        metaPictureUrl: newGoogle,
        metaAvatarUrl: newGoogle,
      })
    ).toEqual({ avatarUrl: customUrl, isCustomAvatar: true });

    expect(
      resolveEffectiveAvatarUrl({
        profileAvatarUrl: oldGoogle,
        metaPictureUrl: newGoogle,
        metaAvatarUrl: oldGoogle,
      })
    ).toEqual({ avatarUrl: newGoogle, isCustomAvatar: false });

    expect(
      resolveEffectiveAvatarUrl({
        profileAvatarUrl: '',
        metaPictureUrl: '',
        metaAvatarUrl: customUrl,
      })
    ).toEqual({ avatarUrl: '', isCustomAvatar: false });

    expect(
      resolveEffectiveAvatarUrl({
        profileAvatarUrl: oldGoogle,
        metaPictureUrl: '',
        metaAvatarUrl: '',
      })
    ).toEqual({ avatarUrl: oldGoogle, isCustomAvatar: false });

    expect(
      resolveEffectiveAvatarUrl({
        profileAvatarUrl: 'https://lh3.googleusercontent.com/a/old=s96-c',
        metaPictureUrl: 'https://lh3.googleusercontent.com/a/new=s96-c',
        metaAvatarUrl: 'https://lh3.googleusercontent.com/a/old=s96-c',
      })
    ).toEqual({
      avatarUrl: `https://lh3.googleusercontent.com/a/new=s${GOOGLE_AVATAR_TARGET_SIZE}-c`,
      isCustomAvatar: false,
    });
  });

  it('upgrades low-res Google avatar URLs without downgrading or touching non-Google URLs', () => {
    expect(upgradeGoogleAvatarUrl('https://lh3.googleusercontent.com/a/ACg8ocTest=s96-c')).toBe(
      `https://lh3.googleusercontent.com/a/ACg8ocTest=s${GOOGLE_AVATAR_TARGET_SIZE}-c`
    );
    expect(
      upgradeGoogleAvatarUrl('https://lh3.googleusercontent.com/a/ACg8ocTest=s96-c-mo?sz=96#hash')
    ).toBe(
      `https://lh3.googleusercontent.com/a/ACg8ocTest=s${GOOGLE_AVATAR_TARGET_SIZE}-c-mo?sz=96#hash`
    );
    expect(upgradeGoogleAvatarUrl('https://lh4.googleusercontent.com/a-/AOh14Test=s64')).toBe(
      `https://lh4.googleusercontent.com/a-/AOh14Test=s${GOOGLE_AVATAR_TARGET_SIZE}`
    );
    expect(
      upgradeGoogleAvatarUrl('https://lh3.googleusercontent.com/a-/AOh14/AAAA/s96-c/photo.jpg')
    ).toBe(
      `https://lh3.googleusercontent.com/a-/AOh14/AAAA/s${GOOGLE_AVATAR_TARGET_SIZE}-c/photo.jpg`
    );
    expect(upgradeGoogleAvatarUrl('https://lh3.googleusercontent.com/a/ACg8ocTest=s0')).toBe(
      'https://lh3.googleusercontent.com/a/ACg8ocTest=s0'
    );
    expect(upgradeGoogleAvatarUrl('https://lh3.googleusercontent.com/a/ACg8ocTest=s1024-c')).toBe(
      'https://lh3.googleusercontent.com/a/ACg8ocTest=s1024-c'
    );
    expect(upgradeGoogleAvatarUrl('https://lh3.googleusercontent.com/a/s96-c/test=s0')).toBe(
      'https://lh3.googleusercontent.com/a/s96-c/test=s0'
    );
    expect(upgradeGoogleAvatarUrl('https://lh3.googleusercontent.com/a/no-size-suffix')).toBe(
      'https://lh3.googleusercontent.com/a/no-size-suffix'
    );
    expect(upgradeGoogleAvatarUrl('https://example.com/a/avatar=s96-c')).toBe(
      'https://example.com/a/avatar=s96-c'
    );
    expect(upgradeGoogleAvatarUrl('http://lh3.googleusercontent.com/a/ACg8ocTest=s96-c')).toBe(
      'http://lh3.googleusercontent.com/a/ACg8ocTest=s96-c'
    );
  });
});
