import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  Loader2,
  ShieldCheck,
  Unlink,
} from 'lucide-react';
import type { MailProvider, MailSettings } from '../../../types';
import { useAppStore } from '../../../store/useAppStore';
import { useT } from '../../../i18n';
import {
  getMailRedirectUri,
  isMailOAuthSupported,
} from '../../../platform/mail/oauth';
import {
  connectProviderAccount,
  DEFAULT_MAIL_SETTINGS,
  disconnectProviderAccount,
  getAllMailAccountStatuses,
} from '../../../platform/mail/service';
import { subscribeMailTokenChange } from '../../../platform/mail/tokenStore';
import { MailServiceError, type MailAccountStatus } from '../../../platform/mail/types';
import { LiquidSwitch } from '../../ui/LiquidControls';
import {
  getSettingsButtonClasses,
  getSettingsFieldClass,
  SettingsGroup,
  SettingsRow,
  type SettingsStatusMsg,
} from './settingsPrimitives';

interface MailSettingsPaneProps {
  isDark: boolean;
  onStatusMsg: (msg: SettingsStatusMsg | null) => void;
}

const PROVIDERS: readonly MailProvider[] = ['gmail', 'outlook'];

export const MailSettingsPane: React.FC<MailSettingsPaneProps> = ({
  isDark,
  onStatusMsg,
}) => {
  const t = useT();
  const mailSettings = useAppStore((s) => s.settings.mail) ?? DEFAULT_MAIL_SETTINGS;
  const updateSettings = useAppStore((s) => s.updateSettings);

  const [statuses, setStatuses] = useState<Record<MailProvider, MailAccountStatus>>({
    gmail: { provider: 'gmail', connected: false, expired: false },
    outlook: { provider: 'outlook', connected: false, expired: false },
  });
  const [connecting, setConnecting] = useState<Record<MailProvider, boolean>>({
    gmail: false,
    outlook: false,
  });
  const [copiedProvider, setCopiedProvider] = useState<MailProvider | null>(null);

  const oauthSupported = isMailOAuthSupported();
  const btns = getSettingsButtonClasses(isDark);
  const fieldClass = getSettingsFieldClass(isDark);

  const refreshStatuses = useCallback(async () => {
    const next = await getAllMailAccountStatuses();
    setStatuses(next);
  }, []);

  useEffect(() => {
    void refreshStatuses();
    return subscribeMailTokenChange(() => {
      void refreshStatuses();
    });
  }, [refreshStatuses]);

  const updateProviderSettings = useCallback(
    (provider: MailProvider, patch: Partial<MailSettings['gmail']>) => {
      const current = useAppStore.getState().settings.mail ?? DEFAULT_MAIL_SETTINGS;
      updateSettings({
        mail: {
          ...current,
          [provider]: {
            ...current[provider],
            ...patch,
          },
        },
      });
    },
    [updateSettings]
  );

  const handleCopyRedirectUri = useCallback(
    async (provider: MailProvider) => {
      const uri = getMailRedirectUri(provider);
      try {
        await navigator.clipboard.writeText(uri);
        setCopiedProvider(provider);
        onStatusMsg({ type: 'ok', text: t.mailSettingsUriCopied });
        window.setTimeout(() => {
          setCopiedProvider((prev) => (prev === provider ? null : prev));
        }, 1600);
      } catch {
        onStatusMsg({ type: 'err', text: uri });
      }
    },
    [onStatusMsg, t.mailSettingsUriCopied]
  );

  const handleConnect = useCallback(
    async (provider: MailProvider) => {
      const providerLabel = provider === 'gmail' ? t.mailSettingsGmailTitle : t.mailSettingsOutlookTitle;
      const clientId = (mailSettings[provider]?.clientId ?? '').trim();
      if (!clientId) {
        onStatusMsg({ type: 'err', text: t.mailSettingsMissingClientId });
        return;
      }
      if (!oauthSupported) {
        onStatusMsg({ type: 'err', text: t.mailSettingsWebUnsupportedToast });
        return;
      }

      setConnecting((prev) => ({ ...prev, [provider]: true }));
      try {
        const status = await connectProviderAccount(provider, clientId);
        setStatuses((prev) => ({ ...prev, [provider]: status }));
        updateProviderSettings(provider, {
          accountEmail: status.accountEmail,
          enabled: true,
        });
        onStatusMsg({
          type: 'ok',
          text: t.mailSettingsConnectedToast.replace('{provider}', providerLabel),
        });
      } catch (err) {
        if (err instanceof MailServiceError) {
          if (err.code === 'PERMISSION_DENIED') {
            onStatusMsg({ type: 'err', text: t.mailSettingsPermissionDenied });
          } else if (err.code === 'WEB_ENV_UNSUPPORTED') {
            onStatusMsg({ type: 'err', text: t.mailSettingsWebUnsupportedToast });
          } else {
            onStatusMsg({
              type: 'err',
              text: t.mailSettingsConnectFailed.replace('{msg}', err.message),
            });
          }
        } else {
          const msg = err instanceof Error ? err.message : String(err);
          onStatusMsg({
            type: 'err',
            text: t.mailSettingsConnectFailed.replace('{msg}', msg),
          });
        }
      } finally {
        setConnecting((prev) => ({ ...prev, [provider]: false }));
      }
    },
    [
      mailSettings,
      oauthSupported,
      onStatusMsg,
      t.mailSettingsConnectFailed,
      t.mailSettingsConnectedToast,
      t.mailSettingsGmailTitle,
      t.mailSettingsMissingClientId,
      t.mailSettingsOutlookTitle,
      t.mailSettingsPermissionDenied,
      t.mailSettingsWebUnsupportedToast,
      updateProviderSettings,
    ]
  );

  const handleDisconnect = useCallback(
    async (provider: MailProvider) => {
      const providerLabel = provider === 'gmail' ? t.mailSettingsGmailTitle : t.mailSettingsOutlookTitle;
      await disconnectProviderAccount(provider);
      updateProviderSettings(provider, { accountEmail: undefined });
      await refreshStatuses();
      onStatusMsg({
        type: 'ok',
        text: t.mailSettingsDisconnectedToast.replace('{provider}', providerLabel),
      });
    },
    [
      onStatusMsg,
      refreshStatuses,
      t.mailSettingsDisconnectedToast,
      t.mailSettingsGmailTitle,
      t.mailSettingsOutlookTitle,
      updateProviderSettings,
    ]
  );

  return (
    <div className="space-y-4">
      <div className="space-y-1 px-1">
        <div
          className={`text-[14px] font-semibold ${
            isDark ? 'text-white/92' : 'text-[#1d1d1f]'
          }`}
        >
          {t.mailSettingsTitle}
        </div>
        <p
          className={`text-[12px] leading-relaxed ${
            isDark ? 'text-white/56' : 'text-[#6e6e73]'
          }`}
        >
          {t.mailSettingsDesc}
        </p>
      </div>

      {!oauthSupported && (
        <div
          className={`rounded-[11px] px-3.5 py-2.5 text-[12px] leading-relaxed ${
            isDark
              ? 'bg-[#ff9f0a]/12 text-[#ffd479] ring-1 ring-inset ring-[#ff9f0a]/28'
              : 'bg-[#ff9500]/[0.09] text-[#9a5700] ring-1 ring-inset ring-[#ff9500]/22'
          }`}
        >
          {t.mailSettingsWebNotice}
        </div>
      )}

      {PROVIDERS.map((provider) => {
        const cfg = mailSettings[provider] ?? { clientId: '', enabled: true };
        const status = statuses[provider];
        const isConnecting = connecting[provider];
        const redirectUri = getMailRedirectUri(provider);
        const providerTitle =
          provider === 'gmail' ? t.mailSettingsGmailTitle : t.mailSettingsOutlookTitle;
        const placeholder =
          provider === 'gmail'
            ? t.mailSettingsGmailClientIdPlaceholder
            : t.mailSettingsOutlookClientIdPlaceholder;

        const statusLabel = status.connected
          ? status.expired
            ? t.mailSettingsStatusExpired
            : t.mailSettingsStatusConnected
          : t.mailSettingsStatusDisconnected;

        const statusClass = status.connected
          ? status.expired
            ? isDark
              ? 'bg-[#ff9f0a]/18 text-[#ffd479]'
              : 'bg-[#ff9500]/12 text-[#9a5700]'
            : isDark
            ? 'bg-[#30d158]/18 text-[#7be895]'
            : 'bg-[#34c759]/12 text-[#1d7a36]'
          : isDark
          ? 'bg-white/[0.1] text-white/62'
          : 'bg-black/[0.06] text-[#6e6e73]';

        return (
          <SettingsGroup
            key={provider}
            dark={isDark}
            title={providerTitle}
            trailing={
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${statusClass}`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    status.connected
                      ? status.expired
                        ? 'bg-[#ff9500]'
                        : 'bg-[#34c759]'
                      : isDark
                      ? 'bg-white/38'
                      : 'bg-black/28'
                  }`}
                />
                {statusLabel}
              </span>
            }
          >
            <SettingsRow
              dark={isDark}
              label={t.mailSettingsEnabledLabel}
              description={status.accountEmail || cfg.accountEmail}
            >
              <LiquidSwitch
                checked={cfg.enabled}
                onChange={(checked) => updateProviderSettings(provider, { enabled: checked })}
              />
            </SettingsRow>

            <SettingsRow
              dark={isDark}
              divided
              label={t.mailSettingsClientIdLabel}
              controlClassName="w-[260px] max-w-[58%]"
            >
              <input
                type="text"
                value={cfg.clientId}
                onChange={(e) => updateProviderSettings(provider, { clientId: e.target.value })}
                placeholder={placeholder}
                className={`${fieldClass} w-full`}
                spellCheck={false}
                autoComplete="off"
              />
            </SettingsRow>

            <SettingsRow
              dark={isDark}
              divided
              label={t.mailSettingsRedirectUriLabel}
              description={redirectUri}
            >
              <button
                type="button"
                onClick={() => void handleCopyRedirectUri(provider)}
                className={btns.secondaryBtnClass}
              >
                {copiedProvider === provider ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{t.mailSettingsCopyUri}</span>
              </button>
            </SettingsRow>

            <div
              className={`relative flex items-center justify-end gap-2 px-3.5 py-2.5 before:pointer-events-none before:absolute before:top-0 before:left-3.5 before:right-3.5 before:h-px ${
                isDark ? 'before:bg-white/[0.075]' : 'before:bg-black/[0.06]'
              }`}
            >
              {status.connected && (
                <button
                  type="button"
                  onClick={() => void handleDisconnect(provider)}
                  className={btns.destructiveSubtleBtnClass}
                >
                  <Unlink className="h-3.5 w-3.5" />
                  <span>{t.mailSettingsDisconnectBtn}</span>
                </button>
              )}
              <button
                type="button"
                disabled={isConnecting}
                onClick={() => void handleConnect(provider)}
                className={btns.primaryBtnClass}
              >
                {isConnecting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                <span>
                  {status.connected ? t.mailSettingsReconnectBtn : t.mailSettingsConnectBtn}
                </span>
              </button>
            </div>
          </SettingsGroup>
        );
      })}

      <SettingsGroup
        dark={isDark}
        title={t.mailSettingsGuideTitle}
        footer={
          <div className="flex items-start gap-1.5">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-75" />
            <span>{t.mailSettingsSecurityFooter}</span>
          </div>
        }
      >
        <div
          className={`space-y-2 px-3.5 py-3 text-[12px] leading-relaxed ${
            isDark ? 'text-white/68' : 'text-[#48484a]'
          }`}
        >
          <p>{t.mailSettingsGuideGmail}</p>
          <p>{t.mailSettingsGuideOutlook}</p>
        </div>
      </SettingsGroup>
    </div>
  );
};
