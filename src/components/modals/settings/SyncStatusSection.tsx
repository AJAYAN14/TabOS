import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  CloudOff,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Mail,
  MailCheck,
  Pencil,
  RefreshCw,
  RotateCcw,
  UserCheck,
  WifiOff,
  X,
} from 'lucide-react';
import type { AuthErrorCode, AuthUserSummary } from '../../../services/supabase/types';
import { useSyncStore } from '../../../store/useSyncStore';
import {
  clearUserSyncMeta,
  setCloudAutoSyncEnabled,
  triggerManualSync,
} from '../../../services/sync/storeBridge';
import {
  DISPLAY_NAME_MAX_LENGTH,
  EMAIL_MAX_LENGTH,
  getThrottleRemainingSec,
  normalizeDisplayName,
} from '../../../services/supabase/authGuards';
import {
  linkGoogleAccount,
  removeAccountAvatar,
  signOutAccount,
  updateAccountDisplayName,
  updateAccountEmail,
  updateAccountPassword,
  uploadAccountAvatar,
} from '../../../services/supabase/authService';
import { isExtensionEnv } from '../../../platform/browser';
import { useAppStore } from '../../../store/useAppStore';
import { useT } from '../../../i18n';
import { LiquidSwitch } from '../../ui/LiquidControls';
import {
  SettingsGroup,
  SettingsRow,
  getSettingsButtonClasses,
  type SettingsStatusMsg,
} from './settingsPrimitives';
import { SyncConflictCard } from './SyncConflictCard';

interface SyncStatusSectionProps {
  user: AuthUserSummary;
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

export const SyncStatusSection: React.FC<SyncStatusSectionProps> = ({
  user,
  isDark,
  onStatusMsg,
}) => {
  const t = useT();
  const syncStatus = useSyncStore((s) => s.syncStatus);
  const lastSyncedAt = useSyncStore((s) => s.lastSyncedAt);
  const lastRevision = useSyncStore((s) => s.lastRevision);
  const deviceId = useSyncStore((s) => s.deviceId);
  const syncError = useSyncStore((s) => s.syncError);
  const autoSyncEnabled = useSyncStore((s) => s.autoSyncEnabled);
  const pendingConflict = useSyncStore((s) => s.pendingConflict);
  const authCallbackError = useSyncStore((s) => s.authCallbackError);
  const setAuthCallbackError = useSyncStore((s) => s.setAuthCallbackError);
  const updateUserIfMatches = useSyncStore((s) => s.updateUserIfMatches);
  const resetAllData = useAppStore((s) => s.resetAllData);

  const [syncingNow, setSyncingNow] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [confirmSignOutClear, setConfirmSignOutClear] = useState(false);

  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [removingAvatar, setRemovingAvatar] = useState(false);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(user.displayName);
  const [savingName, setSavingName] = useState(false);

  const [emailOpen, setEmailOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [updatingEmail, setUpdatingEmail] = useState(false);
  const [emailCooldownSec, setEmailCooldownSec] = useState(() =>
    getThrottleRemainingSec('change_email')
  );

  const [linkingGoogle, setLinkingGoogle] = useState(false);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setAvatarLoadFailed(false);
  }, [user.avatarUrl]);

  useEffect(() => {
    if (!editingName) {
      setNameDraft(user.displayName);
    }
  }, [user.displayName, editingName]);

  useEffect(() => {
    if (editingName) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }
  }, [editingName]);

  useEffect(() => {
    if (emailCooldownSec <= 0) return;
    const timer = window.setTimeout(() => {
      setEmailCooldownSec((cur) => Math.max(0, cur - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [emailCooldownSec]);

  const { primaryBtnClass, secondaryBtnClass } = getSettingsButtonClasses(isDark);

  const isPureGoogle = user.hasGoogleIdentity && !user.hasEmailIdentity;
  const isDualIdentity = user.hasEmailIdentity && user.hasGoogleIdentity;

  const mapErrorText = (code?: AuthErrorCode, retryAfterSec?: number): string => {
    switch (code) {
      case 'not_configured':
        return t.accountErrNotConfigured;
      case 'invalid_display_name':
        return t.accountErrInvalidDisplayName;
      case 'invalid_avatar_file':
        return t.accountErrInvalidAvatarFile;
      case 'avatar_too_large':
        return t.accountErrAvatarTooLarge;
      case 'avatar_upload_failed':
        return t.accountErrAvatarUploadFailed;
      case 'invalid_email':
        return t.accountErrInvalidEmail;
      case 'email_unchanged':
        return t.accountErrEmailUnchanged;
      case 'email_already_exists':
        return t.accountErrEmailAlreadyExists;
      case 'email_change_not_allowed':
        return t.accountErrEmailChangeNotAllowed;
      case 'password_change_not_allowed':
        return t.accountErrPasswordChangeNotAllowed;
      case 'google_already_linked':
        return t.accountErrGoogleAlreadyLinked;
      case 'identity_already_exists':
        return t.accountErrIdentityAlreadyExists;
      case 'manual_linking_disabled':
        return t.accountErrManualLinkingDisabled;
      case 'weak_password':
        return t.accountErrWeakPassword;
      case 'password_mismatch':
        return t.accountErrPasswordMismatch;
      case 'rate_limited':
        return t.accountErrRateLimited.replace('{sec}', String(retryAfterSec ?? 15));
      case 'email_not_confirmed':
        return t.accountErrEmailNotConfirmed;
      case 'network_error':
        return t.accountErrNetwork;
      case 'oauth_cancelled':
        return t.accountErrOauthCancelled;
      case 'oauth_failed':
      case 'unsafe_redirect':
        return t.accountErrOauthFailed;
      default:
        return t.accountErrUnknown;
    }
  };

  const formattedLastSync = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleString()
    : t.accountSyncNever;

  const statusMeta = (() => {
    switch (syncStatus) {
      case 'synced':
        return {
          label: t.accountSyncStatusSynced,
          icon: <CheckCircle2 className="h-3.5 w-3.5 text-[#34c759]" />,
          colorClass: isDark ? 'text-[#63e685]' : 'text-[#1e8e3e]',
        };
      case 'syncing':
        return {
          label: t.accountSyncStatusSyncing,
          icon: <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0a84ff]" />,
          colorClass: isDark ? 'text-[#64d2ff]' : 'text-[#007aff]',
        };
      case 'offline':
        return {
          label: t.accountSyncStatusOffline,
          icon: <WifiOff className="h-3.5 w-3.5 text-[#ff9f0a]" />,
          colorClass: isDark ? 'text-[#ffd60a]' : 'text-[#9a5b00]',
        };
      case 'conflict':
        return {
          label: t.accountSyncStatusConflict,
          icon: <CloudOff className="h-3.5 w-3.5 text-[#ff9f0a]" />,
          colorClass: isDark ? 'text-[#ffd60a]' : 'text-[#9a5b00]',
        };
      case 'disabled':
        return {
          label: t.accountSyncStatusDisabled,
          icon: <CloudOff className="h-3.5 w-3.5 opacity-60" />,
          colorClass: isDark ? 'text-white/55' : 'text-[#6e6e73]',
        };
      case 'error':
        return {
          label:
            syncError === 'payload_too_large'
              ? t.accountSyncErrorTooLarge
              : t.accountSyncStatusError,
          icon: <CloudOff className="h-3.5 w-3.5 text-[#ff453a]" />,
          colorClass: isDark ? 'text-[#ff6961]' : 'text-[#d70015]',
        };
      default:
        return {
          label: t.accountSyncStatusIdle,
          icon: <UserCheck className="h-3.5 w-3.5 opacity-70" />,
          colorClass: isDark ? 'text-white/70' : 'text-[#48484a]',
        };
    }
  })();

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingAvatar || removingAvatar) return;

    const targetUserId = user.id;
    setUploadingAvatar(true);
    onStatusMsg(null);
    try {
      const res = await uploadAccountAvatar(file);
      if (!mountedRef.current || useSyncStore.getState().user?.id !== targetUserId) return;
      if (!res.ok) {
        onStatusMsg({ type: 'err', text: res.message || mapErrorText(res.code) });
        return;
      }
      if (res.user) {
        setAvatarLoadFailed(false);
        updateUserIfMatches(targetUserId, res.user);
      }
      onStatusMsg({ type: 'ok', text: t.accountAvatarUpdated });
    } finally {
      if (mountedRef.current) {
        setUploadingAvatar(false);
      }
    }
  };

  const handleRemoveAvatar = async () => {
    if (removingAvatar || uploadingAvatar || !user.isCustomAvatar) return;
    const targetUserId = user.id;
    setRemovingAvatar(true);
    onStatusMsg(null);
    try {
      const res = await removeAccountAvatar();
      if (!mountedRef.current || useSyncStore.getState().user?.id !== targetUserId) return;
      if (!res.ok) {
        onStatusMsg({ type: 'err', text: mapErrorText(res.code) });
        return;
      }
      if (res.user) {
        setAvatarLoadFailed(false);
        updateUserIfMatches(targetUserId, res.user);
      }
      onStatusMsg({ type: 'ok', text: t.accountAvatarRemoved });
    } finally {
      if (mountedRef.current) {
        setRemovingAvatar(false);
      }
    }
  };

  const handleSaveDisplayName = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (savingName) return;
    const normalizedDraft = normalizeDisplayName(nameDraft);
    const normalizedCurrent = normalizeDisplayName(user.displayName);
    if (normalizedDraft === normalizedCurrent) {
      setEditingName(false);
      setNameDraft(user.displayName);
      return;
    }

    const targetUserId = user.id;
    setSavingName(true);
    onStatusMsg(null);
    try {
      const res = await updateAccountDisplayName(nameDraft);
      if (!mountedRef.current || useSyncStore.getState().user?.id !== targetUserId) return;
      if (!res.ok) {
        onStatusMsg({ type: 'err', text: mapErrorText(res.code) });
        return;
      }
      if (res.user) {
        updateUserIfMatches(targetUserId, res.user);
      }
      setEditingName(false);
      onStatusMsg({ type: 'ok', text: t.accountDisplayNameUpdated });
    } finally {
      if (mountedRef.current) {
        setSavingName(false);
      }
    }
  };

  const handleUpdateEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (updatingEmail || emailCooldownSec > 0 || isPureGoogle) return;

    const targetUserId = user.id;
    setUpdatingEmail(true);
    onStatusMsg(null);
    try {
      const res = await updateAccountEmail(newEmail);
      if (!mountedRef.current || useSyncStore.getState().user?.id !== targetUserId) return;
      if (!res.ok) {
        if (res.retryAfterSec) {
          setEmailCooldownSec(res.retryAfterSec);
        }
        onStatusMsg({ type: 'err', text: mapErrorText(res.code, res.retryAfterSec) });
        return;
      }
      if (res.user) {
        updateUserIfMatches(targetUserId, res.user);
      }
      setNewEmail('');
      setEmailOpen(false);
      setEmailCooldownSec(60);
      onStatusMsg({
        type: 'ok',
        text: res.needsEmailConfirmation ? t.accountEmailChangeSent : t.accountEmailUpdated,
      });
    } finally {
      if (mountedRef.current) {
        setUpdatingEmail(false);
      }
    }
  };

  const handleLinkGoogle = async () => {
    if (linkingGoogle || !user.hasEmailIdentity || user.hasGoogleIdentity) return;
    const targetUserId = user.id;
    setLinkingGoogle(true);
    setAuthCallbackError(null);
    onStatusMsg(null);
    try {
      const res = await linkGoogleAccount();
      if (!mountedRef.current || useSyncStore.getState().user?.id !== targetUserId) return;
      if (!res.ok) {
        const text =
          res.code === 'manual_linking_disabled' || res.code === 'identity_already_exists'
            ? mapErrorText(res.code)
            : res.message || mapErrorText(res.code);
        onStatusMsg({ type: 'err', text });
        return;
      }
      if (res.user) {
        updateUserIfMatches(targetUserId, res.user);
        onStatusMsg({ type: 'ok', text: t.accountLinkGoogleSuccess });
      } else if (!isExtensionEnv()) {
        onStatusMsg({ type: 'ok', text: t.accountLinkGoogleRedirecting });
      }
    } finally {
      if (mountedRef.current) {
        setLinkingGoogle(false);
      }
    }
  };

  const handleManualSync = async () => {
    if (syncingNow) return;
    setSyncingNow(true);
    onStatusMsg(null);
    try {
      await triggerManualSync();
      onStatusMsg({ type: 'ok', text: t.accountSyncTriggered });
    } finally {
      if (mountedRef.current) {
        setSyncingNow(false);
      }
    }
  };

  const handleSignOut = async (clearLocal: boolean) => {
    if (signingOut) return;
    const targetUserId = user.id;
    setSigningOut(true);
    onStatusMsg(null);
    try {
      const res = await signOutAccount();
      if (!res.ok) {
        onStatusMsg({ type: 'err', text: t.accountErrUnknown });
        return;
      }
      setAuthCallbackError(null);
      if (clearLocal) {
        await clearUserSyncMeta(targetUserId);
        await resetAllData();
      }
      setConfirmSignOutClear(false);
      onStatusMsg({ type: 'ok', text: t.accountSignOutSuccess });
    } finally {
      if (mountedRef.current) {
        setSigningOut(false);
      }
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (updatingPassword || isPureGoogle) return;
    setUpdatingPassword(true);
    onStatusMsg(null);
    try {
      const res = await updateAccountPassword(newPassword, confirmPassword);
      if (!res.ok) {
        onStatusMsg({ type: 'err', text: mapErrorText(res.code) });
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      setPasswordOpen(false);
      onStatusMsg({ type: 'ok', text: t.accountPasswordUpdated });
    } finally {
      if (mountedRef.current) {
        setUpdatingPassword(false);
      }
    }
  };

  const initials = Array.from(user.displayName || user.email || 'T')[0]?.toUpperCase() || 'T';
  const inputClass = `w-full rounded-[10px] px-3 py-1.5 text-[12.5px] outline-none transition ${
    isDark
      ? 'bg-white/[0.08] text-white/92 placeholder:text-white/36 ring-1 ring-inset ring-white/[0.1] focus:ring-[#0a84ff]/70'
      : 'bg-black/[0.04] text-[#1d1d1f] placeholder:text-[#86868b] ring-1 ring-inset ring-black/[0.06] focus:bg-white focus:ring-[#007aff]/65'
  }`;

  const inlineEscapeHandler = (onCancel: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      e.nativeEvent.stopPropagation();
      onCancel();
    }
  };

  const avatarBusy = uploadingAvatar || removingAvatar;
  const showAvatarImage = Boolean(user.avatarUrl) && !avatarLoadFailed;

  return (
    <div className="space-y-5">
      {authCallbackError && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-2 rounded-[12px] px-3.5 py-2.5 text-[12px] leading-snug ${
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

      <SettingsGroup title={t.accountProfileSection} dark={isDark} footer={t.accountAvatarHint}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={(e) => void handleAvatarFileChange(e)}
            />
            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => avatarInputRef.current?.click()}
              aria-label={t.accountAvatarUploadBtn}
              title={t.accountAvatarUploadBtn}
              className="group relative h-12 w-12 shrink-0 overflow-hidden rounded-full cursor-pointer disabled:cursor-wait focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0a84ff]"
            >
              {showAvatarImage ? (
                <img
                  src={user.avatarUrl}
                  alt={user.displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarLoadFailed(true)}
                  className="h-full w-full object-cover ring-1 ring-black/10"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#5ac8fa] via-[#007aff] to-[#5856d6] text-[17px] font-semibold text-white">
                  {initials}
                </div>
              )}
              <span
                className={`absolute inset-0 flex items-center justify-center bg-black/45 text-white transition-opacity ${
                  avatarBusy ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
                }`}
              >
                {avatarBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
              </span>
            </button>

            <div className="min-w-0 flex-1">
              {editingName ? (
                <form
                  onSubmit={(e) => void handleSaveDisplayName(e)}
                  className="flex items-center gap-1.5"
                >
                  <input
                    ref={nameInputRef}
                    type="text"
                    maxLength={DISPLAY_NAME_MAX_LENGTH}
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onKeyDown={inlineEscapeHandler(() => {
                      setEditingName(false);
                      setNameDraft(user.displayName);
                    })}
                    placeholder={t.accountDisplayNamePlaceholder}
                    className={`${inputClass} py-1`}
                  />
                  <button
                    type="submit"
                    disabled={savingName}
                    aria-label={t.accountDisplayNameSaveBtn}
                    className={`${primaryBtnClass} h-7 shrink-0 px-2.5 text-[11.5px]`}
                  >
                    {savingName ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    <span>{t.accountDisplayNameSaveBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingName}
                    onClick={() => {
                      setEditingName(false);
                      setNameDraft(user.displayName);
                    }}
                    aria-label={t.cancel}
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                      isDark
                        ? 'text-white/60 hover:bg-white/[0.1] hover:text-white/90'
                        : 'text-[#6e6e73] hover:bg-black/[0.06] hover:text-[#1d1d1f]'
                    }`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-1.5">
                  <div className="truncate text-[14.5px] font-semibold">{user.displayName}</div>
                  <button
                    type="button"
                    onClick={() => {
                      setNameDraft(user.displayName);
                      setEditingName(true);
                    }}
                    aria-label={t.accountDisplayNameEditBtn}
                    title={t.accountDisplayNameEditBtn}
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                      isDark
                        ? 'text-white/50 hover:bg-white/[0.1] hover:text-white/90'
                        : 'text-[#86868b] hover:bg-black/[0.06] hover:text-[#1d1d1f]'
                    }`}
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                </div>
              )}

              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {user.hasEmailIdentity && (
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                      isDark ? 'bg-white/[0.08] text-white/75' : 'bg-black/[0.05] text-[#48484a]'
                    }`}
                  >
                    {t.accountEmailBadge}
                  </span>
                )}
                {user.hasGoogleIdentity && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                      isDark ? 'bg-white/[0.08] text-white/82' : 'bg-black/[0.05] text-[#3a3a3c]'
                    }`}
                  >
                    <GoogleGlyph />
                    <span>{isDualIdentity ? t.accountGoogleLinkedBadge : 'Google'}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => avatarInputRef.current?.click()}
              className={`${secondaryBtnClass} h-8 px-3 text-[12px]`}
            >
              {uploadingAvatar ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
              <span>{uploadingAvatar ? t.accountAvatarUploading : t.accountAvatarUploadBtn}</span>
            </button>
            {user.isCustomAvatar && (
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => void handleRemoveAvatar()}
                title={t.accountAvatarRemoveBtn}
                className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium transition cursor-pointer disabled:opacity-45 ${
                  isDark
                    ? 'text-white/62 hover:bg-white/[0.08] hover:text-white/90'
                    : 'text-[#6e6e73] hover:bg-black/[0.055] hover:text-[#1d1d1f]'
                }`}
              >
                {removingAvatar ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RotateCcw className="h-3 w-3" />
                )}
                <span>{t.accountAvatarRemoveBtn}</span>
              </button>
            )}
          </div>
        </div>

        <SettingsRow
          label={t.accountEmailRowLabel}
          description={
            isPureGoogle
              ? t.accountGoogleEmailReadonlyHint
              : isDualIdentity
              ? t.accountDualIdentityEmailHint
              : undefined
          }
          dark={isDark}
          divided
        >
          <div className="flex items-center gap-2">
            <span className={`max-w-[190px] truncate text-[12.5px] ${isDark ? 'text-white/75' : 'text-[#48484a]'}`}>
              {user.email}
            </span>
            {user.hasEmailIdentity && (
              <button
                type="button"
                onClick={() => {
                  setEmailOpen((v) => !v);
                  setNewEmail('');
                }}
                className={`${secondaryBtnClass} h-7 px-2.5 text-[11.5px]`}
              >
                <Mail className="h-3 w-3" />
                <span>{emailOpen ? t.cancel : t.accountChangeEmailBtn}</span>
              </button>
            )}
          </div>
        </SettingsRow>

        {user.pendingEmail && (
          <div
            className={`flex items-start gap-2 border-t px-4 py-2 text-[11.5px] ${
              isDark
                ? 'border-white/[0.08] bg-[#ff9f0a]/12 text-[#ffd60a]'
                : 'border-black/[0.06] bg-[#ff9f0a]/10 text-[#9a5b00]'
            }`}
          >
            <MailCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="break-all">
              {t.accountPendingEmailHint.replace('{email}', user.pendingEmail)}
            </span>
          </div>
        )}

        {user.hasEmailIdentity && emailOpen && (
          <form
            onSubmit={(e) => void handleUpdateEmail(e)}
            className={`space-y-2 border-t px-4 py-3 ${
              isDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
            }`}
          >
            <input
              type="email"
              required
              autoComplete="email"
              maxLength={EMAIL_MAX_LENGTH}
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              onKeyDown={inlineEscapeHandler(() => {
                setEmailOpen(false);
                setNewEmail('');
              })}
              placeholder={t.accountNewEmailPlaceholder}
              className={inputClass}
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={updatingEmail || emailCooldownSec > 0}
                className={primaryBtnClass}
              >
                {updatingEmail && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>
                  {emailCooldownSec > 0
                    ? `${t.accountCooldownWait} (${emailCooldownSec}s)`
                    : t.accountSaveEmailBtn}
                </span>
              </button>
            </div>
          </form>
        )}
      </SettingsGroup>

      {pendingConflict && <SyncConflictCard conflict={pendingConflict} isDark={isDark} />}

      <SettingsGroup
        title={t.accountSyncSection}
        dark={isDark}
        footer={t.accountSyncPrivacyNote}
      >
        <SettingsRow label={t.accountSyncStatusLabel} dark={isDark}>
          <span className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium ${statusMeta.colorClass}`}>
            {statusMeta.icon}
            <span>{statusMeta.label}</span>
          </span>
        </SettingsRow>

        <SettingsRow label={t.accountAutoSyncLabel} dark={isDark} divided>
          <LiquidSwitch
            checked={autoSyncEnabled}
            onChange={(checked) => setCloudAutoSyncEnabled(checked)}
            dark={isDark}
            ariaLabel={t.accountAutoSyncLabel}
          />
        </SettingsRow>

        <SettingsRow
          label={t.accountLastSyncLabel}
          description={
            lastRevision !== null
              ? `${t.accountRevisionPrefix}${lastRevision} · ${deviceId.slice(0, 14)}`
              : deviceId
              ? deviceId.slice(0, 14)
              : undefined
          }
          dark={isDark}
          divided
        >
          <span className={`text-[12px] ${isDark ? 'text-white/58' : 'text-[#6e6e73]'}`}>
            {formattedLastSync}
          </span>
        </SettingsRow>

        <SettingsRow label={t.accountManualSyncLabel} dark={isDark} divided>
          <button
            type="button"
            disabled={syncingNow || syncStatus === 'syncing' || Boolean(pendingConflict)}
            onClick={() => void handleManualSync()}
            className={primaryBtnClass}
          >
            {syncingNow || syncStatus === 'syncing' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>{t.accountSyncNowBtn}</span>
          </button>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title={t.accountSecuritySection} dark={isDark}>
        {user.hasEmailIdentity && (
          <SettingsRow
            label={t.accountLinkGoogleLabel}
            description={
              user.hasGoogleIdentity
                ? undefined
                : !user.emailVerified
                ? t.accountLinkGoogleUnverifiedHint
                : t.accountLinkGoogleDesc
            }
            dark={isDark}
          >
            {user.hasGoogleIdentity ? (
              <span
                className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium ${
                  isDark ? 'text-[#63e685]' : 'text-[#1e8e3e]'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{t.accountLinkGoogleLinkedText}</span>
              </span>
            ) : (
              <button
                type="button"
                disabled={linkingGoogle}
                onClick={() => void handleLinkGoogle()}
                className={secondaryBtnClass}
              >
                {linkingGoogle ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Link2 className="h-3.5 w-3.5 opacity-70" />
                )}
                <GoogleGlyph />
                <span>{t.accountLinkGoogleBtn}</span>
              </button>
            )}
          </SettingsRow>
        )}

        {user.hasEmailIdentity && (
          <>
            <SettingsRow label={t.accountChangePasswordLabel} dark={isDark} divided>
              <button
                type="button"
                onClick={() => setPasswordOpen((v) => !v)}
                className={secondaryBtnClass}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>{passwordOpen ? t.cancel : t.accountChangePasswordBtn}</span>
              </button>
            </SettingsRow>

            {passwordOpen && (
              <form
                onSubmit={(e) => void handleUpdatePassword(e)}
                className={`space-y-2.5 border-t px-4 py-3 ${
                  isDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
                }`}
              >
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  onKeyDown={inlineEscapeHandler(() => setPasswordOpen(false))}
                  placeholder={t.accountPasswordRuleHint}
                  className={inputClass}
                />
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  onKeyDown={inlineEscapeHandler(() => setPasswordOpen(false))}
                  placeholder={t.accountConfirmPasswordPlaceholder}
                  className={inputClass}
                />
                <div className="flex justify-end">
                  <button type="submit" disabled={updatingPassword} className={primaryBtnClass}>
                    {updatingPassword && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{t.accountSavePasswordBtn}</span>
                  </button>
                </div>
              </form>
            )}
          </>
        )}

        <SettingsRow label={t.accountSignOutLabel} dark={isDark} divided={user.hasEmailIdentity}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void handleSignOut(false)}
              className={secondaryBtnClass}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t.accountSignOutKeepBtn}</span>
            </button>
            <button
              type="button"
              disabled={signingOut}
              onClick={() => setConfirmSignOutClear((v) => !v)}
              className={`inline-flex h-8 items-center rounded-full px-3 text-[12px] font-medium transition cursor-pointer ${
                isDark
                  ? 'bg-[#ff453a]/16 text-[#ff6961] hover:bg-[#ff453a]/26'
                  : 'bg-[#ff3b30]/10 text-[#d70015] hover:bg-[#ff3b30]/18'
              }`}
            >
              {t.accountSignOutClearBtn}
            </button>
          </div>
        </SettingsRow>

        {confirmSignOutClear && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-[12px] ${
              isDark
                ? 'border-white/[0.08] bg-[#ff453a]/12 text-[#ff6961]'
                : 'border-black/[0.06] bg-[#ff3b30]/8 text-[#c41411]'
            }`}
          >
            <span>{t.accountSignOutClearConfirm}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmSignOutClear(false)}
                className={secondaryBtnClass}
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleSignOut(true)}
                className="inline-flex h-8 items-center gap-1 rounded-full bg-[#ff3b30] px-3 text-[12px] font-medium text-white cursor-pointer"
              >
                {signingOut && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>{t.confirmAction}</span>
              </button>
            </div>
          </div>
        )}
      </SettingsGroup>
    </div>
  );
};
