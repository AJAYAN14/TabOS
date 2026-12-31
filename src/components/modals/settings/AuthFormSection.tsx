import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import {
  EMAIL_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  evaluatePasswordStrength,
  getThrottleRemainingSec,
} from '../../../services/supabase/authGuards';
import {
  needsExternalAuthWebFlow,
  requestPasswordReset,
  resendVerificationEmail,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../../../services/supabase/authService';
import type { AuthErrorCode } from '../../../services/supabase/types';
import { useSyncStore } from '../../../store/useSyncStore';
import { ImageCaptchaWidget } from '../../auth/ImageCaptchaWidget';
import { useT } from '../../../i18n';
import { MacSegmentedControl } from '../../ui/Modal';
import {
  SettingsGroup,
  getSettingsButtonClasses,
  type SettingsStatusMsg,
} from './settingsPrimitives';

type AuthMode = 'login' | 'signup' | 'reset';

interface AuthFormSectionProps {
  isDark: boolean;
  onStatusMsg: (msg: SettingsStatusMsg | null) => void;
}

const GoogleGlyph: React.FC = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M21.8 12.23c0-.72-.06-1.42-.19-2.09H12v3.95h5.5a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.5Z"
    />
    <path
      fill="#34A853"
      d="M12 22c2.75 0 5.06-.91 6.75-2.47l-3.3-2.56c-.91.61-2.08.97-3.45.97-2.65 0-4.9-1.79-5.7-4.2H2.89v2.64A10 10 0 0 0 12 22Z"
    />
    <path
      fill="#FBBC05"
      d="M6.3 13.74A6.01 6.01 0 0 1 6 12c0-.6.1-1.19.3-1.74V7.62H2.89A10 10 0 0 0 2 12c0 1.61.39 3.14 1.09 4.38l3.21-2.64Z"
    />
    <path
      fill="#EA4335"
      d="M12 6.06c1.5 0 2.84.51 3.9 1.52l2.92-2.92C17.05 3.02 14.74 2 12 2a10 10 0 0 0-9.11 5.62l3.41 2.64c.8-2.41 3.05-4.2 5.7-4.2Z"
    />
  </svg>
);

export const AuthFormSection: React.FC<AuthFormSectionProps> = ({ isDark, onStatusMsg }) => {
  const t = useT();
  const { primaryBtnClass, secondaryBtnClass } = getSettingsButtonClasses(isDark);
  const authCallbackError = useSyncStore((s) => s.authCallbackError);
  const setAuthCallbackError = useSyncStore((s) => s.setAuthCallbackError);

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [inlineNotice, setInlineNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const formOpenedAtRef = useRef(Date.now());
  const extCaptchaRestricted = needsExternalAuthWebFlow();
  const emailInputsDisabled = extCaptchaRestricted || submitting || oauthLoading;

  useEffect(() => {
    formOpenedAtRef.current = Date.now();
    setInlineNotice(null);
    setCaptchaResetKey((k) => k + 1);
    const scope = mode === 'login' ? 'sign_in' : mode === 'signup' ? 'sign_up' : 'reset_password';
    setCooldownSec(getThrottleRemainingSec(scope));
  }, [mode]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldownSec((cur) => Math.max(0, cur - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSec]);

  const mapErrorText = (code?: AuthErrorCode, retryAfterSec?: number): string => {
    switch (code) {
      case 'not_configured':
        return t.accountErrNotConfigured;
      case 'invalid_email':
        return t.accountErrInvalidEmail;
      case 'weak_password':
        return t.accountErrWeakPassword;
      case 'password_mismatch':
        return t.accountErrPasswordMismatch;
      case 'captcha_required':
        return t.accountErrCaptchaRequired;
      case 'bot_detected':
        return t.accountErrBotDetected;
      case 'rate_limited':
        return t.accountErrRateLimited.replace('{sec}', String(retryAfterSec ?? 15));
      case 'invalid_credentials':
        return t.accountErrInvalidCredentials;
      case 'email_not_confirmed':
        return t.accountErrEmailNotConfirmed;
      case 'network_error':
        return t.accountErrNetwork;
      case 'oauth_cancelled':
        return t.accountErrOauthCancelled;
      case 'identity_already_exists':
        return t.accountErrIdentityAlreadyExists;
      case 'manual_linking_disabled':
        return t.accountErrManualLinkingDisabled;
      case 'oauth_failed':
      case 'unsafe_redirect':
        return t.accountErrOauthFailed;
      case 'extension_captcha_redirect':
        return t.accountExtCaptchaHint;
      default:
        return t.accountErrUnknown;
    }
  };

  const strength = evaluatePasswordStrength(password);
  const strengthLabel = [
    t.accountPasswordWeak,
    t.accountPasswordWeak,
    t.accountPasswordFair,
    t.accountPasswordGood,
    t.accountPasswordStrong,
  ][strength.score];

  const visibleBars = password.length > 0 ? Math.max(1, strength.score) : 0;
  const strengthBarColor = (idx: number) => {
    if (idx >= visibleBars) {
      return isDark ? 'bg-white/12' : 'bg-black/10';
    }
    if (strength.score <= 1) return 'bg-[#ff453a]';
    if (strength.score === 2) return 'bg-[#ff9f0a]';
    return 'bg-[#34c759]';
  };

  const inlineFieldClass = `w-full min-w-0 bg-transparent py-1 text-[13px] outline-none disabled:cursor-not-allowed ${
    isDark
      ? 'text-white/92 placeholder:text-white/32 disabled:text-white/38'
      : 'text-[#1c1c1e] placeholder:text-[#8e8e93] disabled:text-[#8e8e93]'
  }`;

  const dividerClass = `relative before:pointer-events-none before:absolute before:top-0 before:left-4 before:right-4 before:h-px ${
    isDark ? 'before:bg-white/[0.07]' : 'before:bg-black/[0.055]'
  }`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (extCaptchaRestricted || submitting || oauthLoading) return;
    setInlineNotice(null);
    setAuthCallbackError(null);
    setSubmitting(true);

    try {
      const common = {
        email,
        honeypot,
        formOpenedAtMs: formOpenedAtRef.current,
        captchaToken,
      };

      const result =
        mode === 'login'
          ? await signInWithEmail({ ...common, password })
          : mode === 'signup'
          ? await signUpWithEmail({ ...common, password, confirmPassword })
          : await requestPasswordReset(common);

      if (!result.ok) {
        if (result.retryAfterSec) {
          setCooldownSec(result.retryAfterSec);
        }
        if (result.code === 'email_not_confirmed') {
          setPendingVerifyEmail(email.trim().toLowerCase());
        }
        if (result.code !== 'extension_captcha_redirect') {
          const text = result.message || mapErrorText(result.code, result.retryAfterSec);
          setInlineNotice({ type: 'err', text });
        }
        setCaptchaResetKey((k) => k + 1);
        return;
      }

      if (mode === 'signup') {
        const text = result.needsEmailConfirmation
          ? t.accountSignupVerifySent
          : t.accountSignupSuccess;
        if (result.needsEmailConfirmation) {
          setPendingVerifyEmail(email.trim().toLowerCase());
          setCooldownSec(60);
          setInlineNotice({ type: 'ok', text });
        } else {
          onStatusMsg({ type: 'ok', text });
        }
        setPassword('');
        setConfirmPassword('');
        setCaptchaResetKey((k) => k + 1);
      } else if (mode === 'reset') {
        setCooldownSec(60);
        setInlineNotice({ type: 'ok', text: t.accountResetSent });
        setCaptchaResetKey((k) => k + 1);
      } else {
        setPassword('');
        onStatusMsg({ type: 'ok', text: t.accountLoginSuccess });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (oauthLoading || submitting) return;
    setInlineNotice(null);
    setAuthCallbackError(null);
    setOauthLoading(true);
    try {
      const result = await signInWithGoogle();
      if (!result.ok) {
        const text = result.message || mapErrorText(result.code, result.retryAfterSec);
        setInlineNotice({ type: 'err', text });
      }
    } finally {
      setOauthLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingVerifyEmail || extCaptchaRestricted || resending || cooldownSec > 0) return;
    setResending(true);
    try {
      const res = await resendVerificationEmail(pendingVerifyEmail, captchaToken);
      if (res.ok) {
        setCooldownSec(60);
        setInlineNotice({ type: 'ok', text: t.accountResendSuccess });
      } else {
        if (res.retryAfterSec) setCooldownSec(res.retryAfterSec);
        const text = mapErrorText(res.code, res.retryAfterSec);
        setInlineNotice({ type: 'err', text });
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="min-w-0 space-y-4" noValidate>
      <div className="sr-only" aria-hidden="true">
        <label htmlFor="tabos-auth-website">Website</label>
        <input
          id="tabos-auth-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
        <div className="w-[248px] max-w-full">
          <MacSegmentedControl<AuthMode>
            dark={isDark}
            value={mode}
            onChange={setMode}
            options={[
              { id: 'login', label: t.accountTabLogin },
              { id: 'signup', label: t.accountTabSignup },
              { id: 'reset', label: t.accountTabReset },
            ]}
          />
        </div>

        {mode !== 'reset' && (
          <button
            type="button"
            disabled={oauthLoading || submitting}
            onClick={() => void handleGoogleLogin()}
            className={secondaryBtnClass}
          >
            {oauthLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GoogleGlyph />}
            <span>{t.accountContinueWithGoogle}</span>
          </button>
        )}
      </div>

      <SettingsGroup
        title={t.accountAuthSectionTitle}
        dark={isDark}
        footer={t.accountPrivacyFooter}
      >
        <div className={extCaptchaRestricted ? 'opacity-60' : ''}>
          <div className="flex min-h-[42px] min-w-0 items-center gap-3 px-3.5 py-1.5">
            <label
              htmlFor="tabos-auth-email"
              className={`w-[84px] shrink-0 text-[13px] ${
                isDark ? 'text-white/88' : 'text-[#1c1c1e]'
              }`}
            >
              {t.accountEmailLabel}
            </label>
            <input
              id="tabos-auth-email"
              type="email"
              required
              disabled={emailInputsDisabled}
              maxLength={EMAIL_MAX_LENGTH}
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.accountEmailPlaceholder}
              className={inlineFieldClass}
            />
          </div>

          {mode !== 'reset' && (
            <div className={dividerClass}>
              <div className="flex min-h-[42px] min-w-0 items-center gap-3 px-3.5 py-1.5">
                <label
                  htmlFor="tabos-auth-password"
                  className={`w-[84px] shrink-0 text-[13px] ${
                    isDark ? 'text-white/88' : 'text-[#1c1c1e]'
                  }`}
                >
                  {t.accountPasswordLabel}
                </label>
                <div className="relative flex min-w-0 flex-1 items-center">
                  <input
                    id="tabos-auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    disabled={emailInputsDisabled}
                    maxLength={PASSWORD_MAX_LENGTH}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'signup' ? t.accountPasswordRuleHint : t.accountPasswordPlaceholder
                    }
                    className={`${inlineFieldClass} pr-7`}
                  />
                  <button
                    type="button"
                    disabled={emailInputsDisabled}
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? t.accountHidePassword : t.accountShowPassword}
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                      isDark
                        ? 'text-white/46 hover:bg-white/[0.08] hover:text-white/82'
                        : 'text-[#8e8e93] hover:bg-black/[0.05] hover:text-[#1c1c1e]'
                    }`}
                  >
                    {showPassword ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {mode === 'signup' && password.length > 0 && !extCaptchaRestricted && (
                <div className="space-y-1 px-3.5 pb-2.5 pl-[110px]">
                  <div className="flex gap-1">
                    {[0, 1, 2, 3].map((idx) => (
                      <span
                        key={idx}
                        className={`h-[3px] flex-1 rounded-full transition-colors ${strengthBarColor(
                          idx
                        )}`}
                      />
                    ))}
                  </div>
                  <p className={`text-[11px] ${isDark ? 'text-white/48' : 'text-[#6c6c70]'}`}>
                    {t.accountPasswordStrengthPrefix}
                    {strengthLabel} · {t.accountPasswordRuleHint}
                  </p>
                </div>
              )}
            </div>
          )}

          {mode === 'signup' && (
            <div
              className={`${dividerClass} flex min-h-[42px] min-w-0 items-center gap-3 px-3.5 py-1.5`}
            >
              <label
                htmlFor="tabos-auth-confirm-password"
                className={`w-[84px] shrink-0 text-[13px] ${
                  isDark ? 'text-white/88' : 'text-[#1c1c1e]'
                }`}
              >
                {t.accountConfirmPasswordLabel}
              </label>
              <input
                id="tabos-auth-confirm-password"
                type={showPassword ? 'text' : 'password'}
                required
                disabled={emailInputsDisabled}
                maxLength={PASSWORD_MAX_LENGTH}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t.accountConfirmPasswordPlaceholder}
                className={inlineFieldClass}
              />
            </div>
          )}
        </div>

        <div className={`${dividerClass} space-y-2.5 px-3.5 py-2.5`}>
          <ImageCaptchaWidget
            isDark={isDark}
            resetKey={captchaResetKey}
            onTokenChange={setCaptchaToken}
          />

          {authCallbackError && !inlineNotice && (
            <div
              role="alert"
              className={`flex min-w-0 items-start justify-between gap-2 rounded-[8px] px-3 py-2 text-[12px] leading-snug ${
                isDark
                  ? 'bg-[#ff453a]/14 text-[#ff6961] ring-1 ring-inset ring-[#ff453a]/26'
                  : 'bg-[#ff3b30]/[0.08] text-[#d70015] ring-1 ring-inset ring-[#ff3b30]/20'
              }`}
            >
              <span className="min-w-0 break-words">{mapErrorText(authCallbackError.code)}</span>
              <button
                type="button"
                onClick={() => setAuthCallbackError(null)}
                className="shrink-0 text-[11px] font-medium underline opacity-85 hover:opacity-100 cursor-pointer"
              >
                {t.accountDismissNotice}
              </button>
            </div>
          )}

          {inlineNotice && (
            <div
              role="alert"
              className={`min-w-0 rounded-[8px] px-3 py-2 text-[12px] leading-snug break-words ${
                inlineNotice.type === 'ok'
                  ? isDark
                    ? 'bg-[#30d158]/14 text-[#30db5b] ring-1 ring-inset ring-[#30d158]/26'
                    : 'bg-[#34c759]/10 text-[#248a3d] ring-1 ring-inset ring-[#34c759]/22'
                  : isDark
                  ? 'bg-[#ff453a]/14 text-[#ff6961] ring-1 ring-inset ring-[#ff453a]/26'
                  : 'bg-[#ff3b30]/[0.08] text-[#d70015] ring-1 ring-inset ring-[#ff3b30]/20'
              }`}
            >
              {inlineNotice.text}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            {pendingVerifyEmail && !extCaptchaRestricted ? (
              <div
                className={`flex min-w-0 flex-wrap items-center gap-1.5 text-[11.5px] ${
                  isDark ? 'text-white/62' : 'text-[#6c6c70]'
                }`}
              >
                <span>{t.accountVerifyPendingHint}</span>
                <button
                  type="button"
                  disabled={resending || cooldownSec > 0}
                  onClick={() => void handleResendVerification()}
                  className={`font-medium hover:underline disabled:opacity-45 cursor-pointer ${
                    isDark ? 'text-[#0a84ff]' : 'text-[#007aff]'
                  }`}
                >
                  {cooldownSec > 0
                    ? `${t.accountResendBtn} (${cooldownSec}s)`
                    : t.accountResendBtn}
                </button>
              </div>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={emailInputsDisabled || cooldownSec > 0}
              className={primaryBtnClass}
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>
                {cooldownSec > 0
                  ? `${t.accountCooldownWait} (${cooldownSec}s)`
                  : mode === 'login'
                  ? t.accountLoginBtn
                  : mode === 'signup'
                  ? t.accountSignupBtn
                  : t.accountResetBtn}
              </span>
            </button>
          </div>
        </div>
      </SettingsGroup>
    </form>
  );
};
