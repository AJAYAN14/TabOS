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

  const inlineInputClass = `w-full min-w-0 bg-transparent py-1 text-[13px] outline-none ${
    isDark
      ? 'text-white/92 placeholder:text-white/32'
      : 'text-[#1d1d1f] placeholder:text-[#86868b]'
  }`;

  const dividerClass = `relative before:pointer-events-none before:absolute before:top-0 before:left-3.5 before:right-3.5 before:h-px ${
    isDark ? 'before:bg-white/[0.075]' : 'before:bg-black/[0.06]'
  }`;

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
    <form onSubmit={handleSaveAiConfig} className="min-w-0 space-y-5">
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
              className={`text-[11.5px] font-medium transition-colors cursor-pointer ${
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

            <div className={`${dividerClass} space-y-2 px-3.5 py-3`}>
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
                  className={`shrink-0 text-[12px] tabular-nums ${
                    isDark ? 'text-white/62' : 'text-[#6e6e73]'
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

      <SettingsGroup
        title={t.settingsSectionAiConnection}
        dark={isDark}
        footer={`${t.aiSettingsDesc} ${t.aiApiKeySecurityNote}`}
      >
        <div className="flex min-h-[42px] min-w-0 flex-wrap items-center justify-between gap-2.5 px-3.5 py-2">
          <span
            className={`text-[13px] ${
              isDark ? 'text-white/88' : 'text-[#1d1d1f]'
            }`}
          >
            {t.aiProviderPresets}
          </span>
          <div className="flex flex-wrap items-center gap-1">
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
                  }}
                  className={`rounded-[6px] px-2.5 py-1 text-[11.5px] font-medium transition-colors cursor-pointer ${
                    active
                      ? isDark
                        ? 'bg-white/[0.16] text-white'
                        : 'bg-black/[0.09] text-[#1d1d1f]'
                      : isDark
                      ? 'bg-white/[0.05] text-white/68 hover:bg-white/[0.10] hover:text-white/90'
                      : 'bg-black/[0.035] text-[#48484a] hover:bg-black/[0.065] hover:text-[#1d1d1f]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          className={`${dividerClass} flex min-h-[42px] min-w-0 items-center gap-3 px-3.5 py-1.5`}
        >
          <label
            htmlFor="tabos-ai-base-url"
            className={`w-[148px] shrink-0 whitespace-nowrap text-[13px] ${
              isDark ? 'text-white/88' : 'text-[#1d1d1f]'
            }`}
          >
            {t.aiBaseUrlLabel}
          </label>
          <input
            id="tabos-ai-base-url"
            type="url"
            value={aiBaseUrlDraft}
            onChange={(e) => setAiBaseUrlDraft(e.target.value)}
            placeholder={t.aiBaseUrlPlaceholder}
            className={inlineInputClass}
          />
        </div>

        <div
          className={`${dividerClass} flex min-h-[42px] min-w-0 items-center gap-3 px-3.5 py-1.5`}
        >
          <div className="w-[148px] shrink-0">
            <label
              htmlFor="tabos-ai-api-key"
              className={`block whitespace-nowrap text-[13px] ${
                isDark ? 'text-white/88' : 'text-[#1d1d1f]'
              }`}
            >
              {t.aiApiKeyLabel}
            </label>
            {aiEndpointIsLocal && (
              <span
                className={`block text-[10.5px] leading-tight ${
                  isDark ? 'text-white/44' : 'text-[#86868b]'
                }`}
              >
                {t.aiApiKeyLocalOptional}
              </span>
            )}
          </div>
          <div className="relative flex min-w-0 flex-1 items-center">
            <input
              id="tabos-ai-api-key"
              type={showAiKey ? 'text' : 'password'}
              value={aiApiKeyDraft}
              onChange={(e) => setAiApiKeyDraft(e.target.value)}
              placeholder={t.aiApiKeyPlaceholder}
              autoComplete="off"
              className={`${inlineInputClass} pr-7`}
            />
            <button
              type="button"
              onClick={() => setShowAiKey((v) => !v)}
              aria-label={showAiKey ? t.aiHideKey : t.aiShowKey}
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] transition-colors cursor-pointer ${
                isDark
                  ? 'text-white/46 hover:bg-white/[0.08] hover:text-white/86'
                  : 'text-[#86868b] hover:bg-black/[0.05] hover:text-[#1d1d1f]'
              }`}
            >
              {showAiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div
          className={`${dividerClass} flex min-h-[42px] min-w-0 items-center gap-3 px-3.5 py-1.5`}
        >
          <label
            htmlFor="tabos-ai-model"
            className={`w-[148px] shrink-0 whitespace-nowrap text-[13px] ${
              isDark ? 'text-white/88' : 'text-[#1d1d1f]'
            }`}
          >
            {t.aiModelLabel}
          </label>
          <input
            id="tabos-ai-model"
            type="text"
            value={aiModelDraft}
            onChange={(e) => setAiModelDraft(e.target.value)}
            placeholder={t.aiModelPlaceholder}
            className={inlineInputClass}
          />
        </div>

        <div className={`${dividerClass} flex flex-wrap items-center justify-end gap-2 px-3.5 py-2.5`}>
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
      </SettingsGroup>
    </form>
  );
};
