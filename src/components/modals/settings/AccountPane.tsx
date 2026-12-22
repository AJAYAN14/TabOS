import React from 'react';
import { CloudOff, Loader2 } from 'lucide-react';
import { useSyncStore } from '../../../store/useSyncStore';
import { useT } from '../../../i18n';
import { SettingsGroup, type SettingsStatusMsg } from './settingsPrimitives';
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
      <SettingsGroup title={t.settingsNavAccount} dark={isDark}>
        <div className="flex items-start gap-3 px-4 py-4">
          <CloudOff className={`mt-0.5 h-5 w-5 shrink-0 ${isDark ? 'text-white/50' : 'text-[#86868b]'}`} />
          <div className="space-y-1">
            <div className="text-[13px] font-semibold">{t.accountUnconfiguredTitle}</div>
            <p className={`text-[12px] leading-relaxed ${isDark ? 'text-white/58' : 'text-[#6e6e73]'}`}>
              {t.accountUnconfiguredDesc}
            </p>
          </div>
        </div>
      </SettingsGroup>
    );
  }

  if (authStatus === 'signed_in' && user) {
    return <SyncStatusSection user={user} isDark={isDark} onStatusMsg={onStatusMsg} />;
  }

  return <AuthFormSection isDark={isDark} onStatusMsg={onStatusMsg} />;
};
