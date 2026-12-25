import React, { useState } from 'react';
import { AlertTriangle, Loader2, RotateCcw, Trash2 } from 'lucide-react';
import { useAppStore } from '../../../store/useAppStore';
import { useSyncStore } from '../../../store/useSyncStore';
import { useToastStore } from '../../../store/useToastStore';
import { resetDesktopLayoutWithUndo } from '../../../utils/undoableDesktop';
import { useT } from '../../../i18n';
import { LiquidSwitch } from '../../ui/LiquidControls';
import { MacSelect } from '../../ui/MacPickers';
import {
  SettingsGroup,
  SettingsRow,
  getSettingsButtonClasses,
  type SettingsStatusMsg,
} from './settingsPrimitives';

interface GeneralPaneProps {
  isDark: boolean;
  live24h: string;
  live12h: string;
  onStatusMsg: (msg: SettingsStatusMsg | null) => void;
  onClose: () => void;
}

export const GeneralPane: React.FC<GeneralPaneProps> = ({
  isDark,
  live24h,
  live12h,
  onStatusMsg,
  onClose,
}) => {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const exportBackupJSON = useAppStore((s) => s.exportBackupJSON);
  const importBackupJSON = useAppStore((s) => s.importBackupJSON);
  const resetAllData = useAppStore((s) => s.resetAllData);
  const isCloudSignedIn = useSyncStore(
    (s) => s.authStatus === 'signed_in' && Boolean(s.user)
  );

  const [exportIncludeApiKey, setExportIncludeApiKey] = useState(false);
  const [pendingResetAction, setPendingResetAction] = useState<'layout' | 'all' | null>(null);
  const [resettingAll, setResettingAll] = useState(false);

  const { primaryBtnClass, secondaryBtnClass } = getSettingsButtonClasses(isDark);

  const handleExport = async () => {
    const json = await exportBackupJSON({
      includeImages: true,
      includeApiKey: exportIncludeApiKey,
    });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const a = document.createElement('a');
    a.href = url;
    a.download = `TabOS_settings_${dd}-${mm}-${yyyy}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onStatusMsg({ type: 'ok', text: t.backupSuccess });
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onStatusMsg(null);
    try {
      const text = await file.text();
      const ok = await importBackupJSON(text);
      onStatusMsg(
        ok ? { type: 'ok', text: t.importSuccess } : { type: 'err', text: t.importError }
      );
    } catch {
      onStatusMsg({ type: 'err', text: t.importError });
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmResetLayout = () => {
    setPendingResetAction(null);
    resetDesktopLayoutWithUndo();
    onStatusMsg({ type: 'ok', text: t.toastLayoutReset });
  };

  const handleConfirmResetAll = async () => {
    if (resettingAll) return;
    setResettingAll(true);
    try {
      await resetAllData();
      setPendingResetAction(null);
      setExportIncludeApiKey(false);
      useToastStore.getState().showToast({
        message: t.toastAllDataReset,
        variant: 'success',
      });
      onClose();
    } finally {
      setResettingAll(false);
    }
  };

  return (
    <div className="space-y-5">
      <SettingsGroup title={t.settingsTimeAndLinksSection} dark={isDark}>
        <SettingsRow label={t.timeFormat} dark={isDark}>
          <MacSelect<12 | 24>
            value={settings.timeFormat}
            onChange={(timeFormat) => updateSettings({ timeFormat })}
            options={[
              { value: 24, label: live24h },
              { value: 12, label: live12h },
            ]}
            ariaLabel={t.timeFormat}
            dark={isDark}
            size="sm"
            variant="bordered"
          />
        </SettingsRow>

        <SettingsRow label={t.openLinks} dark={isDark} divided>
          <MacSelect<'current' | 'newTab'>
            value={settings.openCase}
            onChange={(openCase) => updateSettings({ openCase })}
            options={[
              { value: 'current', label: t.currentTab },
              { value: 'newTab', label: t.newTab },
            ]}
            ariaLabel={t.openLinks}
            dark={isDark}
            size="sm"
            variant="bordered"
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title={t.settingsBackupSection} dark={isDark}>
        <SettingsRow label={t.importBackup} dark={isDark}>
          <label className={secondaryBtnClass}>
            <span>{t.settingsSelectFile}</span>
            <input
              type="file"
              accept="application/json"
              onChange={handleImport}
              className="hidden"
            />
          </label>
        </SettingsRow>

        <SettingsRow
          label={t.exportIncludeApiKey}
          description={t.exportIncludeApiKeyDesc}
          dark={isDark}
          divided
        >
          <LiquidSwitch
            checked={exportIncludeApiKey}
            onChange={setExportIncludeApiKey}
            dark={isDark}
            ariaLabel={t.exportIncludeApiKey}
          />
        </SettingsRow>

        <SettingsRow label={t.exportBackup} dark={isDark} divided>
          <button type="button" onClick={handleExport} className={primaryBtnClass}>
            {t.settingsExportBtn}
          </button>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title={t.settingsDangerSection} dark={isDark}>
        <SettingsRow
          label={t.resetDesktopLayout}
          description={t.resetDesktopLayoutDesc}
          dark={isDark}
        >
          <button
            type="button"
            onClick={() =>
              setPendingResetAction((cur) => (cur === 'layout' ? null : 'layout'))
            }
            className={secondaryBtnClass}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.resetDesktopLayoutBtn}</span>
          </button>
        </SettingsRow>

        {pendingResetAction === 'layout' && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2.5 border-t px-4 py-3 text-[12px] ${
              isDark
                ? 'border-white/[0.08] bg-[#ff9f0a]/10 text-[#ffd60a]'
                : 'border-black/[0.06] bg-[#ff9500]/8 text-[#9a5b00]'
            }`}
          >
            <span className="flex items-center gap-1.5 font-medium">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>{t.resetDesktopLayoutConfirm}</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPendingResetAction(null)}
                className={secondaryBtnClass}
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmResetLayout}
                className={`inline-flex h-7 items-center gap-1 rounded-[8px] px-3 text-[12px] font-semibold text-white transition active:scale-[0.97] cursor-pointer ${
                  isDark
                    ? 'bg-[#ff9f0a] text-black hover:bg-[#ffb340]'
                    : 'bg-[#ff9500] hover:bg-[#e08600]'
                }`}
              >
                {t.confirmAction}
              </button>
            </div>
          </div>
        )}

        <SettingsRow
          label={t.resetAllData}
          description={t.resetAllDataDesc}
          dark={isDark}
          divided
        >
          <button
            type="button"
            onClick={() => setPendingResetAction((cur) => (cur === 'all' ? null : 'all'))}
            className={`inline-flex h-7 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium transition active:scale-[0.97] cursor-pointer ${
              isDark
                ? 'bg-[#ff453a]/16 text-[#ff6961] hover:bg-[#ff453a]/26'
                : 'bg-[#ff3b30]/10 text-[#d70015] hover:bg-[#ff3b30]/18'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{t.resetAllDataBtn}</span>
          </button>
        </SettingsRow>

        {pendingResetAction === 'all' && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2.5 border-t px-4 py-3 text-[12px] ${
              isDark
                ? 'border-white/[0.08] bg-[#ff453a]/14 text-[#ff6961]'
                : 'border-black/[0.06] bg-[#ff3b30]/8 text-[#c41411]'
            }`}
          >
            <span className="flex items-center gap-1.5 font-medium">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isCloudSignedIn ? t.resetAllDataSignedInConfirm : t.resetAllDataConfirm}
              </span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={resettingAll}
                onClick={() => setPendingResetAction(null)}
                className={secondaryBtnClass}
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={resettingAll}
                onClick={() => void handleConfirmResetAll()}
                className={`inline-flex h-7 items-center gap-1 rounded-[8px] px-3 text-[12px] font-semibold text-white transition active:scale-[0.97] cursor-pointer disabled:opacity-55 ${
                  isDark
                    ? 'bg-[#ff453a] hover:bg-[#ff5e54]'
                    : 'bg-[#ff3b30] hover:bg-[#e02d23]'
                }`}
              >
                {resettingAll && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>{t.confirmAction}</span>
              </button>
            </div>
          </div>
        )}
      </SettingsGroup>
    </div>
  );
};
