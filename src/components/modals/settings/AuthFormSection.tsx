import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Loader2, MailCheck, ShieldCheck } from 'lucide-react';
import {
  EMAIL_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  evaluatePasswordStrength,
  getThrottleRemainingSec,
} from '../../../services/supabase/authGuards';
import {
  requestPasswordReset,
  resendVerificationEmail,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../../../services/supabase/authService';
import type { AuthErrorCode } from '../../../services/supabase/types';
import { useSyncStore } from '../../../store/useSyncStore';
import { TurnstileWidget } from '../../auth/TurnstileWidget';
import { useT } from '../../../i18n';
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
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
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

  useEffect(() => {
    formOpenedAtRef.current = Date.now();
    setInlineNotice(null);
    onStatusMsg(null);
    const scope = mode === 'login' ? 'sign_in' : mode === 'signup' ? 'sign_up' : 'reset_password';
    setCooldownSec(getThrottleRemainingSec(scope));
  }, [mode, onStatusMsg]);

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

  const inputClass = `w-full rounded-[10px] px-3 py-2 text-[13px] outline-none transition ${
    isDark
      ? 'bg-white/[0.08] text-white/92 placeholder:text-white/36 ring-1 ring-inset ring-white/[0.1] focus:bg-white/[0.12] focus:ring-[#0a84ff]/70'
      : 'bg-black/[0.04] text-[#1d1d1f] placeholder:text-[#86868b] ring-1 ring-inset ring-black/[0.06] focus:bg-white focus:ring-[#007aff]/65'
  }`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || oauthLoading) return;
    setInlineNotice(null);
    setAuthCallbackError(null);
    onStatusMsg(null);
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
        const text = result.message || mapErrorText(result.code, result.retryAfterSec);
        setInlineNotice({ type: 'err', text });
        onStatusMsg({ type: 'err', text });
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
        }
        setPassword('');
        setConfirmPassword('');
        setInlineNotice({ type: 'ok', text });
        onStatusMsg({ type: 'ok', text });
        setCaptchaResetKey((k) => k + 1);
      } else if (mode === 'reset') {
        setCooldownSec(60);
        setInlineNotice({ type: 'ok', text: t.accountResetSent });
        onStatusMsg({ type: 'ok', text: t.accountResetSent });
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
    onStatusMsg(null);
    setOauthLoading(true);
    try {
      const result = await signInWithGoogle();
      if (!result.ok) {
        const text = result.message || mapErrorText(result.code, result.retryAfterSec);
        setInlineNotice({ type: 'err', text });
        onStatusMsg({ type: 'err', text });
      }
    } finally {
      setOauthLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingVerifyEmail || resending || cooldownSec > 0) return;
    setResending(true);
    try {
      const res = await resendVerificationEmail(pendingVerifyEmail, captchaToken);
      if (res.ok) {
        setCooldownSec(60);
        setInlineNotice({ type: 'ok', text: t.accountResendSuccess });
        onStatusMsg({ type: 'ok', text: t.accountResendSuccess });
      } else {
        if (res.retryAfterSec) setCooldownSec(res.retryAfterSec);
        const text = mapErrorText(res.code, res.retryAfterSec);
        setInlineNotice({ type: 'err', text });
        onStatusMsg({ type: 'err', text });
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="space-y-4">
      <SettingsGroup
        title={t.accountAuthSectionTitle}
        dark={isDark}
        footer={
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 opacity-75" />
            <span>{t.accountPrivacyFooter}</span>
          </span>
        }
      >
        <div className="p-4 space-y-4">
          <div
            className={`inline-flex rounded-full p-0.5 ${
              isDark ? 'bg-white/[0.07]' : 'bg-black/[0.05]'
            }`}
          >
            {(['login', 'signup', 'reset'] as const).map((item) => {
              const active = mode === item;
              const label =
                item === 'login'
                  ? t.accountTabLogin
                  : item === 'signup'
                  ? t.accountTabSignup
                  : t.accountTabReset;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setMode(item)}
                  className={`rounded-full px-3.5 py-1 text-[12px] font-medium transition cursor-pointer ${
                    active
                      ? isDark
                        ? 'bg-[#0a84ff] text-white shadow-sm'
                        : 'bg-white text-[#1d1d1f] shadow-sm'
                      : isDark
                      ? 'text-white/62 hover:text-white/90'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {mode !== 'reset' && (
            <>
              <button
                type="button"
                disabled={oauthLoading || submitting}
                onClick={() => void handleGoogleLogin()}
                className={`${secondaryBtnClass} w-full h-9`}
              >
                {oauthLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GoogleGlyph />}
                <span>{t.accountContinueWithGoogle}</span>
              </button>

              <div className="relative flex items-center gap-3">
                <span className={`h-px flex-1 ${isDark ? 'bg-white/[0.1]' : 'bg-black/[0.08]'}`} />
                <span className={`text-[11px] ${isDark ? 'text-white/40' : 'text-[#86868b]'}`}>
                  {t.accountOrEmailDivider}
                </span>
                <span className={`h-px flex-1 ${isDark ? 'bg-white/[0.1]' : 'bg-black/[0.08]'}`} />
              </div>
            </>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3" noValidate>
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

            <div className="space-y-1">
              <label
                htmlFor="tabos-auth-email"
                className={`block text-[12px] font-medium ${isDark ? 'text-white/75' : 'text-[#3a3a3c]'}`}
              >
                {t.accountEmailLabel}
              </label>
              <input
                id="tabos-auth-email"
                type="email"
                required
                maxLength={EMAIL_MAX_LENGTH}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t.accountEmailPlaceholder}
                className={inputClass}
              />
            </div>

            {mode !== 'reset' && (
              <div className="space-y-1">
                <label
                  htmlFor="tabos-auth-password"
                  className={`block text-[12px] font-medium ${isDark ? 'text-white/75' : 'text-[#3a3a3c]'}`}
                >
                  {t.accountPasswordLabel}
                </label>
                <div className="relative">
                  <input
                    id="tabos-auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    maxLength={PASSWORD_MAX_LENGTH}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'signup' ? t.accountPasswordRuleHint : t.accountPasswordPlaceholder
                    }
                    className={`${inputClass} pr-9`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? t.accountHidePassword : t.accountShowPassword}
                    className={`absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer ${
                      isDark ? 'text-white/48 hover:text-white/82' : 'text-[#86868b] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {mode === 'signup' && password.length > 0 && (
                  <div className="pt-1 space-y-1">
                    <div className="flex gap-1">
                      {[0, 1, 2, 3].map((idx) => (
                        <span
                          key={idx}
                          className={`h-1 flex-1 rounded-full transition-colors ${strengthBarColor(idx)}`}
                        />
                      ))}
                    </div>
                    <p className={`text-[11px] ${isDark ? 'text-white/52' : 'text-[#6e6e73]'}`}>
                      {t.accountPasswordStrengthPrefix}
                      {strengthLabel} · {t.accountPasswordRuleHint}
                    </p>
                  </div>
                )}
              </div>
            )}

            {mode === 'signup' && (
              <div className="space-y-1">
                <label
                  htmlFor="tabos-auth-confirm-password"
                  className={`block text-[12px] font-medium ${isDark ? 'text-white/75' : 'text-[#3a3a3c]'}`}
                >
                  {t.accountConfirmPasswordLabel}
                </label>
                <input
                  id="tabos-auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  maxLength={PASSWORD_MAX_LENGTH}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={t.accountConfirmPasswordPlaceholder}
                  className={inputClass}
                />
              </div>
            )}

            <TurnstileWidget
              isDark={isDark}
              resetKey={captchaResetKey}
              onTokenChange={setCaptchaToken}
            />

            {authCallbackError && !inlineNotice && (
              <div
                role="alert"
                className={`flex items-start justify-between gap-2 rounded-[10px] px-3 py-2 text-[12px] leading-snug ${
                  isDark
                    ? 'bg-[#ff453a]/14 text-[#ff6961] ring-1 ring-inset ring-[#ff453a]/28'
                    : 'bg-[#ff3b30]/9 text-[#c41411] ring-1 ring-inset ring-[#ff3b30]/22'
                }`}
              >
                <span>{mapErrorText(authCallbackError.code)}</span>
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
                className={`rounded-[10px] px-3 py-2 text-[12px] leading-snug ${
                  inlineNotice.type === 'ok'
                    ? isDark
                      ? 'bg-[#30d158]/14 text-[#63e685] ring-1 ring-inset ring-[#30d158]/28'
                      : 'bg-[#34c759]/10 text-[#1e8e3e] ring-1 ring-inset ring-[#34c759]/24'
                    : isDark
                    ? 'bg-[#ff453a]/14 text-[#ff6961] ring-1 ring-inset ring-[#ff453a]/28'
                    : 'bg-[#ff3b30]/9 text-[#c41411] ring-1 ring-inset ring-[#ff3b30]/22'
                }`}
              >
                {inlineNotice.text}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || oauthLoading || cooldownSec > 0}
              className={`${primaryBtnClass} w-full h-9`}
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
          </form>

          {pendingVerifyEmail && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-[12px] ${
                isDark ? 'bg-white/[0.05] text-white/75' : 'bg-black/[0.035] text-[#48484a]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <MailCheck className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t.accountVerifyPendingHint}</span>
              </span>
              <button
                type="button"
                disabled={resending || cooldownSec > 0}
                onClick={() => void handleResendVerification()}
                className="font-medium text-[#0a84ff] disabled:opacity-45 cursor-pointer"
              >
                {cooldownSec > 0
                  ? `${t.accountResendBtn} (${cooldownSec}s)`
                  : t.accountResendBtn}
              </button>
            </div>
          )}
        </div>
      </SettingsGroup>
    </div>
  );
};
