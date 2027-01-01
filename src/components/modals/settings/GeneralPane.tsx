import React, { useState } from 'react';
import { Loader2, Settings } from 'lucide-react';
import { useAppStore } from '../../../store/useAppStore';
import { useSyncStore } from '../../../store/useSyncStore';
import { useToastStore } from '../../../store/useToastStore';
import {
  HOLIDAY_EFFECT_DEBUG_EVENT,
  HOLIDAY_EFFECT_OPTIONS,
  detectTodayHolidayEffect,
  getHolidayEffectDebugState,
  isHolidayEffectDeveloper,
  setHolidayEffectDebugOverride,
  triggerHolidayEffectDebugBurst,
  type HolidayEffectDebugState,
  type HolidayEffectId,
} from '../../../engine/holidayEffects';
import { resetDesktopLayoutWithUndo } from '../../../utils/undoableDesktop';
import { LANGUAGE_OPTIONS, useT, type SupportedLang } from '../../../i18n';
import { LiquidSwitch } from '../../ui/LiquidControls';
import { MacSelect } from '../../ui/MacPickers';
import {
  SETTINGS_NAV_ICON_STYLES,
  SettingsGroup,
  SettingsPageHero,
  SettingsRow,
  getSettingsButtonClasses,
  type SettingsStatusMsg,
} from './settingsPrimitives';
import { UpdateSection } from './UpdateSection';

interface GeneralPaneProps {
  isDark: boolean;
  live24h: string;
  live12h: string;
  onStatusMsg: (msg: SettingsStatusMsg | null) => void;
  onReplayOnboarding?: () => void;
  onClose: () => void;
}

export const GeneralPane: React.FC<GeneralPaneProps> = ({
  isDark,
  live24h,
  live12h,
  onStatusMsg,
  onReplayOnboarding,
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
  const userEmail = useSyncStore((s) => s.user?.email ?? '');
  const isHolidayDev = isHolidayEffectDeveloper(userEmail);

  const [exportIncludeApiKey, setExportIncludeApiKey] = useState(false);
  const [pendingResetAction, setPendingResetAction] = useState<'layout' | 'all' | null>(null);
  const [resettingAll, setResettingAll] = useState(false);
  const [holidayDebug, setHolidayDebug] = useState<HolidayEffectDebugState>(() =>
    getHolidayEffectDebugState()
  );

  React.useEffect(() => {
    if (!isHolidayDev) return;
    const onDebug = (e: Event) => {
      const detail = (e as CustomEvent<HolidayEffectDebugState>).detail;
      if (detail) setHolidayDebug(detail);
    };
    window.addEventListener(HOLIDAY_EFFECT_DEBUG_EVENT, onDebug);
    return () => window.removeEventListener(HOLIDAY_EFFECT_DEBUG_EVENT, onDebug);
  }, [isHolidayDev]);

  const todayHolidayId = detectTodayHolidayEffect();
  const todayHolidayLabel = todayHolidayId
    ? HOLIDAY_EFFECT_OPTIONS.find((item) => item.id === todayHolidayId)?.label ?? todayHolidayId
    : '无特定节日';

  const {
    primaryBtnClass,
    secondaryBtnClass,
    destructiveSubtleBtnClass,
    destructiveSolidBtnClass,
  } = getSettingsButtonClasses(isDark);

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
    <div className="min-w-0 space-y-5">
      <SettingsPageHero
        icon={<Settings className="h-[26px] w-[26px] text-white" strokeWidth={2} />}
        iconStyle={SETTINGS_NAV_ICON_STYLES.general}
        title={t.settingsNavGeneral}
        description={`${t.settingsTimeAndLinksSection} · ${t.settingsBackupSection}`}
        dark={isDark}
      />

      <SettingsGroup title={t.settingsTimeAndLinksSection} dark={isDark}>
        <SettingsRow label={t.language} dark={isDark}>
          <MacSelect<SupportedLang>
            value={settings.lang}
            onChange={(lang) => updateSettings({ lang })}
            options={LANGUAGE_OPTIONS.map((opt) => ({
              value: opt.code,
              label: opt.nativeLabel,
            }))}
            ariaLabel={t.language}
            dark={isDark}
            size="sm"
            variant="bordered"
          />
        </SettingsRow>

        <SettingsRow label={t.timeFormat} dark={isDark} divided>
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

        {onReplayOnboarding && (
          <SettingsRow
            label={t.onboardingReplayLabel}
            description={t.onboardingReplayDesc}
            dark={isDark}
            divided
          >
            <button
              type="button"
              onClick={onReplayOnboarding}
              className={secondaryBtnClass}
            >
              {t.onboardingReplayBtn}
            </button>
          </SettingsRow>
        )}
      </SettingsGroup>

      <SettingsGroup title="节日彩蛋" dark={isDark}>
        <SettingsRow
          label="启用节日彩蛋"
          description="在中外传统节日与节庆当天展示轻量桌面氛围动效（默认开启）"
          dark={isDark}
        >
          <LiquidSwitch
            checked={settings.holidayEffectsEnabled !== false}
            onChange={(checked) => updateSettings({ holidayEffectsEnabled: checked })}
            dark={isDark}
            ariaLabel="启用节日彩蛋"
          />
        </SettingsRow>

        {isHolidayDev && (
          <>
            <SettingsRow
              label="开发者调试 · 强制预览节日"
              description={`当前日期自动匹配：${todayHolidayLabel}（仅 ${userEmail} 可见，不写入云同步）`}
              dark={isDark}
              divided
            >
              <MacSelect<'auto' | HolidayEffectId>
                value={holidayDebug.overrideId ?? 'auto'}
                onChange={(val) => {
                  const nextOverride = val === 'auto' ? null : val;
                  if (nextOverride && settings.holidayEffectsEnabled === false) {
                    updateSettings({ holidayEffectsEnabled: true });
                  }
                  setHolidayEffectDebugOverride(nextOverride);
                }}
                options={[
                  { value: 'auto', label: '自动按当天日期' },
                  ...HOLIDAY_EFFECT_OPTIONS.map((opt) => ({
                    value: opt.id,
                    label: opt.label,
                  })),
                ]}
                ariaLabel="选择强制预览的节日彩蛋"
                dark={isDark}
                size="sm"
                variant="bordered"
              />
            </SettingsRow>

            <SettingsRow
              label="即时测试控制"
              description="无需等待特定日期，立即重播当前彩蛋粒子特效"
              dark={isDark}
              divided
            >
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (settings.holidayEffectsEnabled === false) {
                      updateSettings({ holidayEffectsEnabled: true });
                    }
                    if (!holidayDebug.overrideId && !todayHolidayId) {
                      setHolidayEffectDebugOverride('spring');
                    } else {
                      triggerHolidayEffectDebugBurst();
                    }
                    onStatusMsg({ type: 'ok', text: '已在桌面触发节日彩蛋特效' });
                  }}
                  className={primaryBtnClass}
                >
                  立即触发特效
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHolidayEffectDebugOverride(null);
                    onStatusMsg({ type: 'ok', text: '已恢复按当天日期自动匹配' });
                  }}
                  className={secondaryBtnClass}
                >
                  恢复自动
                </button>
              </div>
            </SettingsRow>
          </>
        )}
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
            {t.resetDesktopLayoutBtn}
          </button>
        </SettingsRow>

        {pendingResetAction === 'layout' && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2.5 border-t px-4 py-3 text-[12px] ${
              isDark
                ? 'border-white/[0.08] bg-[#ff9f0a]/10 text-[#ffd60a]'
                : 'border-black/[0.055] bg-[#ff9500]/[0.07] text-[#b25000]'
            }`}
          >
            <span className="min-w-0 break-words">{t.resetDesktopLayoutConfirm}</span>
            <div className="flex shrink-0 items-center gap-1.5">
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
                className={primaryBtnClass}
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
            className={destructiveSubtleBtnClass}
          >
            {t.resetAllDataBtn}
          </button>
        </SettingsRow>

        {pendingResetAction === 'all' && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2.5 border-t px-4 py-3 text-[12px] ${
              isDark
                ? 'border-white/[0.08] bg-[#ff453a]/12 text-[#ff6961]'
                : 'border-black/[0.055] bg-[#ff3b30]/[0.07] text-[#d70015]'
            }`}
          >
            <span className="min-w-0 break-words">
              {isCloudSignedIn ? t.resetAllDataSignedInConfirm : t.resetAllDataConfirm}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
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
                className={destructiveSolidBtnClass}
              >
                {resettingAll && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>{t.confirmAction}</span>
              </button>
            </div>
          </div>
        )}
      </SettingsGroup>

      <UpdateSection isDark={isDark} onStatusMsg={onStatusMsg} />
    </div>
  );
};
