import React, { useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import {
  AI_PROVIDER_PRESETS,
  buildChatCompletionsUrl,
  isLocalAiEndpoint,
  testAiConnection,
} from '../../../platform/translate';
import { useAppStore } from '../../../store/useAppStore';
import { useT } from '../../../i18n';
import { macFieldClass } from '../../ui/Modal';
import { LiquidSlider, LiquidSwitch } from '../../ui/LiquidControls';
import {
  AI_PET_DEFAULT_COLOR,
  AI_PET_DEFAULT_SIZE,
  AI_PET_MAX_SIZE,
  AI_PET_MIN_SIZE,
  AI_PET_PRESET_COLORS,
  clampAiPetSize,
  normalizeAiPetColor,
} from '../../desktop/AiPetCompanion';
import {
  ColorSwatches,
  SettingsGroup,
  SettingsRow,
  getSettingsButtonClasses,
  type SettingsStatusMsg,
} from './settingsPrimitives';

interface AiSettingsPaneProps {
  isDark: boolean;
  onStatusMsg: (msg: SettingsStatusMsg | null) => void;
}

export const AiSettingsPane: React.FC<AiSettingsPaneProps> = ({ isDark, onStatusMsg }) => {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const updateAiSettings = useAppStore((s) => s.updateAiSettings);

  const [aiBaseUrlDraft, setAiBaseUrlDraft] = useState(
    () => settings.ai?.baseUrl ?? 'https://api.openai.com/v1'
  );
  const [aiApiKeyDraft, setAiApiKeyDraft] = useState(() => settings.ai?.apiKey ?? '');
  const [aiModelDraft, setAiModelDraft] = useState(() => settings.ai?.model ?? 'gpt-4o-mini');
  const [showAiKey, setShowAiKey] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);

  const { primaryBtnClass, secondaryBtnClass } = getSettingsButtonClasses(isDark);
  const aiEndpointIsLocal = isLocalAiEndpoint(buildChatCompletionsUrl(aiBaseUrlDraft));

  const handleSaveAiConfig = (e?: React.FormEvent) => {
    e?.preventDefault();
    updateAiSettings({
      baseUrl: aiBaseUrlDraft.trim() || 'https://api.openai.com/v1',
      apiKey: aiApiKeyDraft.trim(),
      model: aiModelDraft.trim() || 'gpt-4o-mini',
    });
    onStatusMsg({ type: 'ok', text: t.aiConfigSaved });
  };

  const handleTestAiConfig = async () => {
    const nextAi = {
      baseUrl: aiBaseUrlDraft.trim() || 'https://api.openai.com/v1',
      apiKey: aiApiKeyDraft.trim(),
      model: aiModelDraft.trim() || 'gpt-4o-mini',
    };
    updateAiSettings(nextAi);
    setAiTesting(true);
    onStatusMsg(null);
    const res = await testAiConnection(nextAi);
    setAiTesting(false);
    if (res.ok) {
      onStatusMsg({ type: 'ok', text: t.aiTestSuccess });
      return;
    }
    const errText =
      res.error === 'missing_config'
        ? t.translateMissingKeyTip
        : res.error === 'invalid_url'
        ? t.translateErrorInvalidUrl
        : res.error === 'permission_denied'
        ? t.translateErrorPermissionDenied
        : res.error === 'unauthorized'
        ? t.translateErrorUnauthorized
        : res.error === 'rate_limited'
        ? t.translateErrorRateLimited
        : res.error === 'empty_response'
        ? t.translateErrorEmpty
        : res.error === 'api_error'
        ? res.detail
          ? `${t.translateErrorApi}: ${res.detail}`
          : t.translateErrorApi
        : t.translateErrorNetwork;
    onStatusMsg({ type: 'err', text: errText });
  };

  return (
    <form onSubmit={handleSaveAiConfig} className="space-y-5">
      <SettingsGroup
        title={t.aiPetSectionTitle}
        dark={isDark}
        trailing={
          settings.aiPetEnabled !== false &&
          (clampAiPetSize(settings.aiPetSize) !== AI_PET_DEFAULT_SIZE ||
            normalizeAiPetColor(settings.aiPetColor) !== AI_PET_DEFAULT_COLOR) ? (
            <button
              type="button"
              onClick={() =>
                updateSettings({
                  aiPetSize: AI_PET_DEFAULT_SIZE,
                  aiPetColor: AI_PET_DEFAULT_COLOR,
                })
              }
              className={`text-[11.5px] font-medium transition cursor-pointer ${
                isDark
                  ? 'text-[#0a84ff] hover:text-[#409cff]'
                  : 'text-[#007aff] hover:text-[#0062cc]'
              }`}
            >
              {t.aiPetSizeReset}
            </button>
          ) : null
        }
      >
        <SettingsRow
          label={t.aiPetEnableLabel}
          description={t.aiPetEnableDesc}
          dark={isDark}
        >
          <LiquidSwitch
            checked={settings.aiPetEnabled !== false}
            onChange={(enabled) => updateSettings({ aiPetEnabled: enabled })}
            ariaLabel={t.aiPetEnableLabel}
            dark={isDark}
          />
        </SettingsRow>

        {settings.aiPetEnabled !== false && (
          <>
            <SettingsRow
              label={t.aiPetRoamLabel}
              description={t.aiPetRoamDesc}
              dark={isDark}
              divided
            >
              <LiquidSwitch
                checked={settings.aiPetRoamPaused !== true}
                onChange={(roaming) => updateSettings({ aiPetRoamPaused: !roaming })}
                ariaLabel={t.aiPetRoamLabel}
                dark={isDark}
              />
            </SettingsRow>

            <SettingsRow
              label={t.aiPetColorLabel}
              description={t.aiPetColorDesc}
              dark={isDark}
              divided
            >
              <ColorSwatches
                colors={AI_PET_PRESET_COLORS}
                value={normalizeAiPetColor(settings.aiPetColor)}
                onChange={(aiPetColor) =>
                  updateSettings({
                    aiPetColor: normalizeAiPetColor(aiPetColor),
                  })
                }
                dark={isDark}
              />
            </SettingsRow>

            <div
              className={`space-y-2.5 border-t p-4 ${
                isDark ? 'border-white/[0.07]' : 'border-black/[0.06]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div
                    className={`text-[13px] font-normal leading-snug ${
                      isDark ? 'text-white/92' : 'text-[#1d1d1f]'
                    }`}
                  >
                    {t.aiPetSizeLabel}
                  </div>
                  <div
                    className={`mt-0.5 text-[11px] leading-snug ${
                      isDark ? 'text-white/46' : 'text-[#86868b]'
                    }`}
                  >
                    {t.aiPetSizeDesc}
                  </div>
                </div>
                <span
                  className={`shrink-0 text-[12.5px] font-semibold tabular-nums ${
                    isDark ? 'text-white/75' : 'text-[#3a3a3c]'
                  }`}
                >
                  {clampAiPetSize(settings.aiPetSize)} px
                </span>
              </div>
              <LiquidSlider
                min={AI_PET_MIN_SIZE}
                max={AI_PET_MAX_SIZE}
                step={2}
                value={clampAiPetSize(settings.aiPetSize)}
                onChange={(aiPetSize) =>
                  updateSettings({ aiPetSize: clampAiPetSize(aiPetSize) })
                }
                ariaLabel={t.aiPetSizeLabel}
                className="w-full"
                dark={isDark}
              />
            </div>
          </>
        )}
      </SettingsGroup>

      <p
        className={`px-1.5 text-[12px] leading-relaxed ${
          isDark ? 'text-white/55' : 'text-[#6e6e73]'
        }`}
      >
        {t.aiSettingsDesc}
      </p>

      <SettingsGroup title={t.aiProviderPresets} dark={isDark}>
        <div className="flex flex-wrap gap-1.5 p-4">
          {AI_PROVIDER_PRESETS.map((preset) => {
            const active =
              aiBaseUrlDraft.trim().replace(/\/+$/, '') ===
              preset.baseUrl.replace(/\/+$/, '');
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setAiBaseUrlDraft(preset.baseUrl);
                  setAiModelDraft(preset.model);
                  updateAiSettings({
                    baseUrl: preset.baseUrl,
                    model: preset.model,
                    apiKey: aiApiKeyDraft.trim(),
                  });
                  onStatusMsg(null);
                }}
                className={`rounded-full px-3.5 py-1 text-[12px] font-medium transition cursor-pointer ${
                  active
                    ? isDark
                      ? 'bg-[#0a84ff] text-white shadow-[0_1px_5px_rgba(10,132,255,0.35)]'
                      : 'bg-[#007aff] text-white shadow-[0_1px_5px_rgba(0,122,255,0.28)]'
                    : isDark
                    ? 'bg-white/[0.08] text-white/78 hover:bg-white/[0.14]'
                    : 'bg-black/[0.055] text-[#3a3a3c] hover:bg-black/[0.095]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </SettingsGroup>

      <SettingsGroup
        title={t.settingsSectionAiConnection}
        dark={isDark}
        footer={t.aiApiKeySecurityNote}
      >
        <div className="space-y-3.5 p-4">
          <div className="space-y-1.5">
            <label
              className={`block text-[12px] font-medium ${
                isDark ? 'text-white/75' : 'text-[#3a3a3c]'
              }`}
            >
              {t.aiBaseUrlLabel}
            </label>
            <input
              type="url"
              value={aiBaseUrlDraft}
              onChange={(e) => setAiBaseUrlDraft(e.target.value)}
              placeholder={t.aiBaseUrlPlaceholder}
              className={`w-full px-3.5 py-1.5 text-[13px] ${macFieldClass(isDark)}`}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                className={`text-[12px] font-medium ${
                  isDark ? 'text-white/75' : 'text-[#3a3a3c]'
                }`}
              >
                {t.aiApiKeyLabel}
              </label>
              {aiEndpointIsLocal && (
                <span
                  className={`text-[11px] ${
                    isDark ? 'text-white/45' : 'text-[#86868b]'
                  }`}
                >
                  {t.aiApiKeyLocalOptional}
                </span>
              )}
            </div>
            <div className="relative">
              <input
                type={showAiKey ? 'text' : 'password'}
                value={aiApiKeyDraft}
                onChange={(e) => setAiApiKeyDraft(e.target.value)}
                placeholder={t.aiApiKeyPlaceholder}
                autoComplete="off"
                className={`w-full py-1.5 pl-3.5 pr-9 text-[13px] ${macFieldClass(isDark)}`}
              />
              <button
                type="button"
                onClick={() => setShowAiKey((v) => !v)}
                aria-label={showAiKey ? t.aiHideKey : t.aiShowKey}
                className={`absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full transition cursor-pointer ${
                  isDark
                    ? 'text-white/50 hover:bg-white/[0.1] hover:text-white/90'
                    : 'text-[#86868b] hover:bg-black/[0.06] hover:text-[#1d1d1f]'
                }`}
              >
                {showAiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              className={`block text-[12px] font-medium ${
                isDark ? 'text-white/75' : 'text-[#3a3a3c]'
              }`}
            >
              {t.aiModelLabel}
            </label>
            <input
              type="text"
              value={aiModelDraft}
              onChange={(e) => setAiModelDraft(e.target.value)}
              placeholder={t.aiModelPlaceholder}
              className={`w-full px-3.5 py-1.5 text-[13px] ${macFieldClass(isDark)}`}
            />
          </div>
        </div>
      </SettingsGroup>

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          disabled={aiTesting}
          onClick={() => void handleTestAiConfig()}
          className={secondaryBtnClass}
        >
          {aiTesting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span>{aiTesting ? t.aiTesting : t.aiTestConnection}</span>
        </button>
        <button type="submit" className={primaryBtnClass}>
          {t.save}
        </button>
      </div>
    </form>
  );
};
