import React from 'react';
import { Cloud, CloudOff, Loader2 } from 'lucide-react';
import { useSyncStore } from '../../../store/useSyncStore';
import { useT } from '../../../i18n';
import {
  SETTINGS_NAV_ICON_STYLES,
  SettingsGroup,
  SettingsPageHero,
  type SettingsStatusMsg,
} from './settingsPrimitives';
import { AuthFormSection } from './AuthFormSection';
import { SyncStatusSection } from './SyncStatusSection';

interface AccountPaneProps {
  isDark: boolean;
  onStatusMsg: (msg: SettingsStatusMsg | null) => void;
}

export const AccountPane: React.FC<AccountPaneProps> = ({ isDark, onStatusMsg }) => {
  const t = useT();
  const authStatus = useSyncStore((s) => s.authStatus);
  const user = useSyncStore((s) => s.user);

  if (authStatus === 'initializing') {
    return (
      <div className="flex h-[260px] items-center justify-center gap-2 text-[13px] opacity-70">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>{t.accountInitializing}</span>
      </div>
    );
  }

  if (authStatus === 'unconfigured') {
    return (
      <div className="min-w-0 space-y-5">
        <SettingsPageHero
          icon={<Cloud className="h-[26px] w-[26px] text-white" strokeWidth={2} />}
          iconStyle={SETTINGS_NAV_ICON_STYLES.account}
          title={t.settingsNavAccount}
          description={t.settingsProfileSubtitle}
          dark={isDark}
        />
        <SettingsGroup title={t.settingsNavAccount} dark={isDark}>
          <div className="flex items-start gap-3 px-4 py-4">
            <CloudOff className={`mt-0.5 h-5 w-5 shrink-0 ${isDark ? 'text-white/50' : 'text-[#8e8e93]'}`} />
            <div className="space-y-1">
              <div className="text-[13px] font-semibold">{t.accountUnconfiguredTitle}</div>
              <p className={`text-[12px] leading-relaxed ${isDark ? 'text-white/58' : 'text-[#6c6c70]'}`}>
                {t.accountUnconfiguredDesc}
              </p>
            </div>
          </div>
        </SettingsGroup>
      </div>
    );
  }

  if (authStatus === 'signed_in' && user) {
    return <SyncStatusSection user={user} isDark={isDark} onStatusMsg={onStatusMsg} />;
  }

  return (
    <div className="min-w-0 space-y-5">
      <SettingsPageHero
        icon={<Cloud className="h-[26px] w-[26px] text-white" strokeWidth={2} />}
        iconStyle={SETTINGS_NAV_ICON_STYLES.account}
        title={t.settingsNavAccount}
        description={t.settingsProfileSubtitle}
        dark={isDark}
      />
      <AuthFormSection isDark={isDark} onStatusMsg={onStatusMsg} />
    </div>
  );
};
