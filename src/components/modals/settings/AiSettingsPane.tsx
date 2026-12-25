import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Eye, EyeOff, Loader2, Pencil, Plug, Plus, Sparkles, Trash2, Zap } from 'lucide-react';
import type { AiConfigItem, AiPlatformConfig, AiPlatformId } from '../../../types';
import { generateAiPetSelfName, hasUsableAiConfig } from '../../../platform/ai';
import {
  buildChatCompletionsUrl,
  isLocalAiEndpoint,
  testAiConnection,
} from '../../../platform/translate';
import {
  BUILTIN_AI_PLATFORMS,
  fetchRemoteAiPlatforms,
  getAiPlatformMeta,
  loadCachedRemoteAiPlatforms,
  resolveAiPlatform,
} from '../../../platform/aiPlatformConfig';
import { useAppStore } from '../../../store/useAppStore';
import { useT } from '../../../i18n';
import { LiquidSlider, LiquidSwitch } from '../../ui/LiquidControls';
import {
  AI_PET_NAME_MAX_LENGTH,
  normalizeAiPetCallName,
  normalizeAiSettings,
} from '../../../store/slices/persistence';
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

function getPlatformDisplayName(
  id: AiPlatformId,
  lang: 'zh-CN' | 'en'
): string {
  const meta = getAiPlatformMeta(id);
  return lang === 'en' ? meta.labelEn : meta.labelZh;
}

const AI_PLATFORM_ICON_SRC: Partial<Record<AiPlatformId, string>> = {
  deepseek: './static/images/bookmarks/deepseek.svg',
  doubao: './static/images/bookmarks/doubao.svg',
  glm: './static/images/bookmarks/zhipuai.webp',
  kimi: './static/images/bookmarks/kimi.svg',
  mimo: './static/images/bookmarks/xiaomi.svg',
  qwen: './static/images/bookmarks/qwen.svg',
  claude: './static/images/bookmarks/claude.svg',
  openai: './static/images/bookmarks/chatgpt.webp',
  gemini: './static/images/bookmarks/gemini.webp',
};

const AiPlatformLogo: React.FC<{
  platform: AiPlatformId;
  isDark: boolean;
  size?: 'sm' | 'md';
}> = ({ platform, size = 'md' }) => {
  const src = AI_PLATFORM_ICON_SRC[platform];
  if (!src) {
    return (
      <Plug
        className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-5 w-5'}
        style={{ color: getAiPlatformMeta('custom').accentColor }}
      />
    );
  }
  const dim = size === 'sm' ? 'h-3.5 w-3.5 rounded-[3px]' : 'h-7 w-7 rounded-[7px]';
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`${dim} shrink-0 object-contain select-none`}
    />
  );
};

export const AiSettingsPane: React.FC<AiSettingsPaneProps> = ({ isDark, onStatusMsg }) => {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const updateAiSettings = useAppStore((s) => s.updateAiSettings);

  const normalizedAi = useMemo(() => normalizeAiSettings(settings.ai), [settings.ai]);
  const configs = normalizedAi.configs ?? [];
  const activeConfigId = normalizedAi.activeConfigId ?? '';

  const [remotePlatforms, setRemotePlatforms] = useState<Record<string, AiPlatformConfig>>({});
  const [editingConfig, setEditingConfig] = useState<AiConfigItem | null>(null);
  const [showAiKey, setShowAiKey] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const savedPetName = normalizeAiPetCallName(settings.aiPetName);
  const savedUserCallName = normalizeAiPetCallName(settings.aiPetUserCallName);
  const [petNameDraft, setPetNameDraft] = useState(savedPetName);
  const [userCallNameDraft, setUserCallNameDraft] = useState(savedUserCallName);
  const [namingPet, setNamingPet] = useState(false);
  const [triedPetNames, setTriedPetNames] = useState<string[]>([]);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setPetNameDraft(savedPetName);
  }, [savedPetName]);

  useEffect(() => {
    setUserCallNameDraft(savedUserCallName);
  }, [savedUserCallName]);

  useEffect(() => {
    let active = true;
    void loadCachedRemoteAiPlatforms().then((cached) => {
      if (active && Object.keys(cached).length > 0) {
        setRemotePlatforms(cached);
      }
    });
    void fetchRemoteAiPlatforms(true).then((latest) => {
      if (active && Object.keys(latest).length > 0) {
        setRemotePlatforms(latest);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const sanitizeDraftName = (raw: string) =>
    Array.from(raw.replace(/[\u0000-\u001f\u007f]/g, ''))
      .slice(0, AI_PET_NAME_MAX_LENGTH)
      .join('');

  const commitPetName = () => {
    const normalized = normalizeAiPetCallName(petNameDraft);
    setPetNameDraft(normalized);
    if (normalized !== savedPetName) {
      updateSettings({ aiPetName: normalized });
    }
  };

  const commitUserCallName = () => {
    const normalized = normalizeAiPetCallName(userCallNameDraft);
    setUserCallNameDraft(normalized);
    if (normalized !== savedUserCallName) {
      updateSettings({ aiPetUserCallName: normalized });
    }
  };

  const handleAutoNamePet = async () => {
    if (namingPet) return;
    if (!hasUsableAiConfig(normalizedAi)) {
      onStatusMsg({ type: 'err', text: t.translateMissingKeyTip });
      return;
    }

    setNamingPet(true);
    const avoidNames = [...triedPetNames, petNameDraft, savedPetName]
      .map((n) => n.trim())
      .filter(Boolean);

    const res = await generateAiPetSelfName({
      ai: normalizedAi,
      color: normalizeAiPetColor(settings.aiPetColor),
      userCallName: savedUserCallName || userCallNameDraft.trim(),
      avoidNames,
      lang: settings.lang,
    });

    if (!mountedRef.current) return;
    setNamingPet(false);

    if (!res.ok) {
      onStatusMsg({ type: 'err', text: mapTestError(res) });
      return;
    }

    const normalized = normalizeAiPetCallName(res.name);
    if (!normalized) {
      onStatusMsg({ type: 'err', text: t.translateErrorEmpty });
      return;
    }

    setPetNameDraft(normalized);
    setTriedPetNames((prev) => (prev.includes(normalized) ? prev : [...prev.slice(-11), normalized]));
    if (normalized !== savedPetName) {
      updateSettings({ aiPetName: normalized });
    }
    onStatusMsg({
      type: 'ok',
      text: t.aiPetAutoNameSuccess.replace('{name}', normalized),
    });
  };

  const { primaryBtnClass, secondaryBtnClass } = getSettingsButtonClasses(isDark);

  const inlineInputClass = `w-full min-w-0 bg-transparent py-1 text-[13px] outline-none ${
    isDark
      ? 'text-white/92 placeholder:text-white/32'
      : 'text-[#1d1d1f] placeholder:text-[#86868b]'
  }`;

  const dividerClass = `relative before:pointer-events-none before:absolute before:top-0 before:left-3.5 before:right-3.5 before:h-px ${
    isDark ? 'before:bg-white/[0.075]' : 'before:bg-black/[0.06]'
  }`;

  const mapTestError = (res: { error?: string; detail?: string }) => {
    if (res.error === 'missing_config') return t.translateMissingKeyTip;
    if (res.error === 'invalid_url') return t.translateErrorInvalidUrl;
    if (res.error === 'permission_denied') return t.translateErrorPermissionDenied;
    if (res.error === 'unauthorized') return t.translateErrorUnauthorized;
    if (res.error === 'rate_limited') return t.translateErrorRateLimited;
    if (res.error === 'empty_response') return t.translateErrorEmpty;
    if (res.error === 'api_error') {
      return res.detail ? `${t.translateErrorApi}: ${res.detail}` : t.translateErrorApi;
    }
    return t.translateErrorNetwork;
  };

  const openCreateEditor = () => {
    const defaultPlatform = resolveAiPlatform('gemini', remotePlatforms);
    setShowAiKey(false);
    setEditingConfig({
      id: `ai_${Date.now()}`,
      name: '',
      platform: defaultPlatform.id,
      baseUrl: defaultPlatform.defaultUrl,
      apiKey: '',
      model: defaultPlatform.models[0] ?? '',
    });
  };

  const openEditEditor = (cfg: AiConfigItem) => {
    setShowAiKey(false);
    setEditingConfig({ ...cfg });
  };

  const handleSelectPlatformInEditor = (platformId: AiPlatformId) => {
    if (!editingConfig) return;
    const resolved = resolveAiPlatform(platformId, remotePlatforms);
    setEditingConfig({
      ...editingConfig,
      platform: resolved.id,
      baseUrl: resolved.defaultUrl,
      model: resolved.models[0] ?? '',
    });
  };

  const validateDraft = (draft: AiConfigItem): AiConfigItem | null => {
    const finalName = draft.name.trim() || getPlatformDisplayName(draft.platform, settings.lang) || t.aiConfigUnnamed;
    const finalKey = draft.apiKey.trim();
    const resolved = resolveAiPlatform(draft.platform, remotePlatforms);
    const finalBaseUrl = draft.baseUrl.trim() || resolved.defaultUrl;
    const finalModel = draft.model.trim() || resolved.models[0] || '';

    const duplicateName = configs.some(
      (c) => c.id !== draft.id && c.name.trim().toLowerCase() === finalName.toLowerCase()
    );
    if (duplicateName) {
      onStatusMsg({ type: 'err', text: t.aiConfigDuplicateName });
      return null;
    }

    if (finalKey) {
      const duplicateKey = configs.some(
        (c) => c.id !== draft.id && c.apiKey.trim() === finalKey
      );
      if (duplicateKey) {
        onStatusMsg({ type: 'err', text: t.aiConfigDuplicateKey });
        return null;
      }
    }

    return {
      ...draft,
      name: finalName,
      baseUrl: finalBaseUrl,
      apiKey: finalKey,
      model: finalModel,
    };
  };

  const persistConfigList = (nextConfigs: AiConfigItem[], nextActiveId: string) => {
    const active =
      nextConfigs.find((c) => c.id === nextActiveId) ?? nextConfigs[0];
    updateAiSettings({
      configs: nextConfigs,
      activeConfigId: active?.id ?? '',
      ...(active
        ? {
            platform: active.platform,
            baseUrl: active.baseUrl,
            apiKey: active.apiKey,
            model: active.model,
          }
        : {
            platform: 'openai',
            baseUrl: 'https://api.openai.com/v1',
            apiKey: '',
            model: 'gpt-6-astra',
          }),
    });
  };

  const handleSaveEditor = (e?: React.FormEvent) => {
    e?.preventDefault();
    void handleTestEditor();
  };

  const handleTestEditor = async () => {
    if (!editingConfig) return;
    const validated = validateDraft(editingConfig);
    if (!validated) return;

    setTestingId(validated.id);
    const res = await testAiConnection(validated, 15_000, { probeVision: true });
    setTestingId(null);
    if (res.ok) {
      const savedConfig: AiConfigItem = {
        ...validated,
        ...(typeof res.supportsVision === 'boolean'
          ? { supportsVision: res.supportsVision }
          : {}),
      };
      const existingIdx = configs.findIndex((c) => c.id === savedConfig.id);
      const nextConfigs = [...configs];
      if (existingIdx >= 0) {
        nextConfigs[existingIdx] = savedConfig;
      } else {
        nextConfigs.unshift(savedConfig);
      }
      const nextActiveId =
        existingIdx >= 0 && activeConfigId ? activeConfigId : savedConfig.id;
      persistConfigList(nextConfigs, nextActiveId);
      setEditingConfig(null);
      const visionTip =
        res.supportsVision === true
          ? `（${t.aiTestVisionSupported}）`
          : res.supportsVision === false
          ? `（${t.aiTestVisionUnsupported}）`
          : '';
      onStatusMsg({ type: 'ok', text: `${t.aiTestSuccess}${visionTip}` });
      return;
    }
    onStatusMsg({ type: 'err', text: mapTestError(res) });
  };

  const handleTestSavedConfig = async (cfg: AiConfigItem) => {
    setTestingId(cfg.id);
    const res = await testAiConnection(cfg, 15_000, { probeVision: true });
    setTestingId(null);
    if (res.ok) {
      if (typeof res.supportsVision === 'boolean' && res.supportsVision !== cfg.supportsVision) {
        const nextConfigs = configs.map((item) =>
          item.id === cfg.id ? { ...item, supportsVision: res.supportsVision } : item
        );
        persistConfigList(nextConfigs, activeConfigId || cfg.id);
      }
      const visionTip =
        res.supportsVision === true
          ? `（${t.aiTestVisionSupported}）`
          : res.supportsVision === false
          ? `（${t.aiTestVisionUnsupported}）`
          : '';
      onStatusMsg({
        type: 'ok',
        text: `${t.aiConfigTestSuccessNamed.replace('{name}', cfg.name)}${visionTip}`,
      });
      return;
    }
    onStatusMsg({
      type: 'err',
      text: t.aiConfigTestFailedNamed
        .replace('{name}', cfg.name)
        .replace('{msg}', mapTestError(res)),
    });
  };

  const handleActivateConfig = (id: string) => {
    if (id === activeConfigId) return;
    persistConfigList(configs, id);
  };

  const handleDeleteConfig = (id: string) => {
    const nextConfigs = configs.filter((c) => c.id !== id);
    const nextActiveId = activeConfigId === id ? (nextConfigs[0]?.id ?? '') : activeConfigId;
    persistConfigList(nextConfigs, nextActiveId);
    if (editingConfig?.id === id) {
      setEditingConfig(null);
    }
    setConfirmDeleteId(null);
  };

  const editorPlatform = editingConfig
    ? resolveAiPlatform(editingConfig.platform, remotePlatforms)
    : null;
  const editorIsCustomLocal =
    editingConfig?.platform === 'custom' &&
    isLocalAiEndpoint(buildChatCompletionsUrl(editingConfig.baseUrl));

  const cnPlatforms = BUILTIN_AI_PLATFORMS.filter((p) => p.group === 'cn');
  const globalPlatforms = BUILTIN_AI_PLATFORMS.filter((p) => p.group === 'global');
  const customPlatforms = BUILTIN_AI_PLATFORMS.filter((p) => p.group === 'custom');

  return (
    <div className="min-w-0 space-y-5">
      <SettingsGroup
        title={t.aiPetSectionTitle}
        dark={isDark}
        trailing={
          settings.aiPetEnabled !== false &&
          (clampAiPetSize(settings.aiPetSize) !== AI_PET_DEFAULT_SIZE ||
            normalizeAiPetColor(settings.aiPetColor) !== AI_PET_DEFAULT_COLOR ||
            savedPetName !== '' ||
            savedUserCallName !== '') ? (
            <button
              type="button"
              onClick={() => {
                setPetNameDraft('');
                setUserCallNameDraft('');
                updateSettings({
                  aiPetSize: AI_PET_DEFAULT_SIZE,
                  aiPetColor: AI_PET_DEFAULT_COLOR,
                  aiPetName: '',
                  aiPetUserCallName: '',
                });
              }}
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
            <div
              className={`${dividerClass} flex min-h-[42px] min-w-0 items-center justify-between gap-3 px-3.5 py-2`}
            >
              <div className="w-[148px] shrink-0">
                <label
                  htmlFor="tabos-ai-pet-name"
                  className={`block whitespace-nowrap text-[13px] leading-snug ${
                    isDark ? 'text-white/88' : 'text-[#1d1d1f]'
                  }`}
                >
                  {t.aiPetNameLabel}
                </label>
                <div
                  className={`mt-0.5 text-[11px] leading-snug ${
                    isDark ? 'text-white/46' : 'text-[#86868b]'
                  }`}
                >
                  {t.aiPetNameDesc}
                </div>
              </div>
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <input
                  id="tabos-ai-pet-name"
                  type="text"
                  value={petNameDraft}
                  onChange={(e) => setPetNameDraft(sanitizeDraftName(e.target.value))}
                  onBlur={commitPetName}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitPetName();
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder={t.aiPetNamePlaceholder}
                  className={inlineInputClass}
                />
                {petNameDraft.length > 0 && (
                  <span
                    className={`shrink-0 text-[11px] tabular-nums ${
                      isDark ? 'text-white/38' : 'text-[#86868b]'
                    }`}
                  >
                    {Array.from(petNameDraft).length}/{AI_PET_NAME_MAX_LENGTH}
                  </span>
                )}
                <button
                  type="button"
                  disabled={namingPet}
                  onClick={() => void handleAutoNamePet()}
                  title={t.aiPetAutoNameBtn}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-[6px] px-2 py-1 text-[11.5px] font-medium transition-colors cursor-pointer disabled:cursor-wait disabled:opacity-60 ${
                    isDark
                      ? 'bg-white/[0.08] text-white/86 hover:bg-white/[0.14]'
                      : 'bg-black/[0.05] text-[#1d1d1f] hover:bg-black/[0.09]'
                  }`}
                >
                  {namingPet ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Sparkles className="h-3 w-3" />
                  )}
                  <span className="whitespace-nowrap">
                    {namingPet ? t.aiPetAutoNameLoading : t.aiPetAutoNameBtn}
                  </span>
                </button>
              </div>
            </div>

            <div
              className={`${dividerClass} flex min-h-[42px] min-w-0 items-center justify-between gap-3 px-3.5 py-2`}
            >
              <div className="w-[148px] shrink-0">
                <label
                  htmlFor="tabos-ai-pet-user-call-name"
                  className={`block whitespace-nowrap text-[13px] leading-snug ${
                    isDark ? 'text-white/88' : 'text-[#1d1d1f]'
                  }`}
                >
                  {t.aiPetUserCallNameLabel}
                </label>
                <div
                  className={`mt-0.5 text-[11px] leading-snug ${
                    isDark ? 'text-white/46' : 'text-[#86868b]'
                  }`}
                >
                  {t.aiPetUserCallNameDesc}
                </div>
              </div>
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <input
                  id="tabos-ai-pet-user-call-name"
                  type="text"
                  value={userCallNameDraft}
                  onChange={(e) => setUserCallNameDraft(sanitizeDraftName(e.target.value))}
                  onBlur={commitUserCallName}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitUserCallName();
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder={t.aiPetUserCallNamePlaceholder}
                  className={inlineInputClass}
                />
                {userCallNameDraft.length > 0 && (
                  <span
                    className={`shrink-0 text-[11px] tabular-nums ${
                      isDark ? 'text-white/38' : 'text-[#86868b]'
                    }`}
                  >
                    {Array.from(userCallNameDraft).length}/{AI_PET_NAME_MAX_LENGTH}
                  </span>
                )}
              </div>
            </div>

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
        trailing={
          <button
            type="button"
            onClick={openCreateEditor}
            className={`inline-flex items-center gap-1 text-[11.5px] font-medium transition-colors cursor-pointer ${
              isDark
                ? 'text-[#0a84ff] hover:text-[#409cff]'
                : 'text-[#007aff] hover:text-[#0062cc]'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t.aiConfigAdd}</span>
          </button>
        }
      >
        {configs.length === 0 ? (
          <div
            className={`px-3.5 py-5 text-center text-[12.5px] ${
              isDark ? 'text-white/48' : 'text-[#86868b]'
            }`}
          >
            {t.aiConfigsEmpty}
          </div>
        ) : (
          configs.map((cfg, idx) => {
            const isActive = cfg.id === activeConfigId;
            const isTestingThis = testingId === cfg.id;
            const isConfirmingDelete = confirmDeleteId === cfg.id;
            return (
              <div
                key={cfg.id}
                className={`${idx > 0 ? dividerClass : ''} flex min-h-[54px] min-w-0 items-center justify-between gap-2.5 px-3.5 py-2.5 transition-colors`}
              >
                <button
                  type="button"
                  onClick={() => handleActivateConfig(cfg.id)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center">
                    <AiPlatformLogo platform={cfg.platform} isDark={isDark} size="md" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`truncate text-[13px] font-medium ${
                          isDark ? 'text-white/92' : 'text-[#1d1d1f]'
                        }`}
                      >
                        {cfg.name}
                      </span>
                      {isActive && (
                        <span
                          className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                            isDark
                              ? 'bg-[#0a84ff]/20 text-[#5ac8fa]'
                              : 'bg-[#007aff]/12 text-[#007aff]'
                          }`}
                        >
                          <Check className="h-2.5 w-2.5" />
                          {t.aiConfigActiveBadge}
                        </span>
                      )}
                    </div>
                    <div
                      className={`mt-0.5 truncate text-[11px] ${
                        isDark ? 'text-white/46' : 'text-[#86868b]'
                      }`}
                    >
                      {getPlatformDisplayName(cfg.platform, settings.lang)} · {cfg.model}
                    </div>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  {isConfirmingDelete ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDeleteConfig(cfg.id)}
                        className="rounded-[6px] bg-[#ff3b30] px-2 py-1 text-[11px] font-medium text-white hover:bg-[#ff453a] cursor-pointer"
                      >
                        {t.aiConfigDelete}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className={`rounded-[6px] px-2 py-1 text-[11px] font-medium cursor-pointer ${
                          isDark
                            ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                            : 'bg-black/[0.05] text-[#48484a] hover:bg-black/[0.09]'
                        }`}
                      >
                        {t.aiConfigCancel}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={isTestingThis}
                        onClick={() => void handleTestSavedConfig(cfg)}
                        title={t.aiConfigTestOne}
                        aria-label={t.aiConfigTestOne}
                        className={`flex h-7 w-7 items-center justify-center rounded-[7px] transition-colors cursor-pointer disabled:opacity-50 ${
                          isDark
                            ? 'text-white/62 hover:bg-white/[0.09] hover:text-white/92'
                            : 'text-[#6e6e73] hover:bg-black/[0.06] hover:text-[#1d1d1f]'
                        }`}
                      >
                        {isTestingThis ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Zap className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditEditor(cfg)}
                        title={t.aiConfigEdit}
                        aria-label={t.aiConfigEdit}
                        className={`flex h-7 w-7 items-center justify-center rounded-[7px] transition-colors cursor-pointer ${
                          isDark
                            ? 'text-white/62 hover:bg-white/[0.09] hover:text-white/92'
                            : 'text-[#6e6e73] hover:bg-black/[0.06] hover:text-[#1d1d1f]'
                        }`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(cfg.id)}
                        title={t.aiConfigDelete}
                        aria-label={t.aiConfigDelete}
                        className={`flex h-7 w-7 items-center justify-center rounded-[7px] transition-colors cursor-pointer ${
                          isDark
                            ? 'text-white/48 hover:bg-[#ff453a]/16 hover:text-[#ff6961]'
                            : 'text-[#86868b] hover:bg-[#ff3b30]/10 hover:text-[#ff3b30]'
                        }`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </SettingsGroup>

      {editingConfig && editorPlatform && (
        <form onSubmit={handleSaveEditor} className="min-w-0">
          <SettingsGroup
            title={
              configs.some((c) => c.id === editingConfig.id)
                ? t.aiConfigEdit
                : t.aiConfigAdd
            }
            dark={isDark}
          >
            <div className="space-y-2.5 px-3.5 py-3">
              {(
                [
                  { label: t.aiPlatformGroupCn, items: cnPlatforms },
                  { label: t.aiPlatformGroupGlobal, items: globalPlatforms },
                  { label: t.aiPlatformGroupCustom, items: customPlatforms },
                ] as const
              ).map((group) => (
                <div key={group.label} className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`w-[58px] shrink-0 text-[11px] ${
                      isDark ? 'text-white/45' : 'text-[#86868b]'
                    }`}
                  >
                    {group.label}
                  </span>
                  <div className="flex flex-1 flex-wrap gap-1">
                    {group.items.map((platform) => {
                      const selected = editingConfig.platform === platform.id;
                      const label =
                        settings.lang === 'en' ? platform.labelEn : platform.labelZh;
                      return (
                        <button
                          key={platform.id}
                          type="button"
                          onClick={() => handleSelectPlatformInEditor(platform.id)}
                          className={`inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-[11.5px] font-medium transition-colors cursor-pointer ${
                            selected
                              ? isDark
                                ? 'bg-white/[0.16] text-white ring-1 ring-white/25'
                                : 'bg-white text-[#1d1d1f] shadow-sm ring-1 ring-black/10'
                              : isDark
                              ? 'bg-white/[0.05] text-white/70 hover:bg-white/[0.11] hover:text-white/95'
                              : 'bg-black/[0.04] text-[#48484a] hover:bg-black/[0.08] hover:text-[#1d1d1f]'
                          }`}
                        >
                          <AiPlatformLogo platform={platform.id} isDark={isDark} size="sm" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div
              className={`${dividerClass} flex min-h-[42px] min-w-0 items-center gap-3 px-3.5 py-1.5`}
            >
              <label
                htmlFor="tabos-ai-cfg-name"
                className={`w-[128px] shrink-0 whitespace-nowrap text-[13px] ${
                  isDark ? 'text-white/88' : 'text-[#1d1d1f]'
                }`}
              >
                {t.aiConfigNameLabel}
              </label>
              <input
                id="tabos-ai-cfg-name"
                type="text"
                value={editingConfig.name}
                onChange={(e) =>
                  setEditingConfig({ ...editingConfig, name: e.target.value })
                }
                placeholder={t.aiConfigNamePlaceholder}
                className={inlineInputClass}
              />
            </div>

            <div
              className={`${dividerClass} flex min-h-[42px] min-w-0 items-center gap-3 px-3.5 py-1.5`}
            >
              <label
                htmlFor="tabos-ai-base-url"
                className={`w-[128px] shrink-0 whitespace-nowrap text-[13px] ${
                  isDark ? 'text-white/88' : 'text-[#1d1d1f]'
                }`}
              >
                {t.aiBaseUrlLabel}
              </label>
              <input
                id="tabos-ai-base-url"
                type="url"
                value={editingConfig.baseUrl}
                onChange={(e) =>
                  setEditingConfig({ ...editingConfig, baseUrl: e.target.value })
                }
                placeholder={editorPlatform.defaultUrl || t.aiBaseUrlPlaceholder}
                className={inlineInputClass}
              />
            </div>

            <div
              className={`${dividerClass} flex min-h-[42px] min-w-0 items-center gap-3 px-3.5 py-1.5`}
            >
              <div className="w-[128px] shrink-0">
                <label
                  htmlFor="tabos-ai-api-key"
                  className={`block whitespace-nowrap text-[13px] ${
                    isDark ? 'text-white/88' : 'text-[#1d1d1f]'
                  }`}
                >
                  {t.aiApiKeyLabel}
                </label>
                {editorIsCustomLocal && (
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
                  value={editingConfig.apiKey}
                  onChange={(e) =>
                    setEditingConfig({ ...editingConfig, apiKey: e.target.value })
                  }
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
                  {showAiKey ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className={`${dividerClass} space-y-2 px-3.5 py-2.5`}>
              <div className="flex min-w-0 items-center gap-3">
                <label
                  htmlFor="tabos-ai-model"
                  className={`w-[128px] shrink-0 whitespace-nowrap text-[13px] ${
                    isDark ? 'text-white/88' : 'text-[#1d1d1f]'
                  }`}
                >
                  {t.aiModelLabel}
                </label>
                <input
                  id="tabos-ai-model"
                  type="text"
                  value={editingConfig.model}
                  onChange={(e) =>
                    setEditingConfig({ ...editingConfig, model: e.target.value })
                  }
                  placeholder={t.aiModelPlaceholder}
                  className={inlineInputClass}
                />
              </div>
              {editorPlatform.models.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 pl-0 sm:pl-[140px]">
                  <span
                    className={`mr-1 text-[10.5px] ${
                      isDark ? 'text-white/42' : 'text-[#86868b]'
                    }`}
                  >
                    {t.aiConfigRecommendedModels}:
                  </span>
                  {editorPlatform.models.map((modelName) => {
                    const active = editingConfig.model.trim() === modelName;
                    return (
                      <button
                        key={modelName}
                        type="button"
                        onClick={() =>
                          setEditingConfig({ ...editingConfig, model: modelName })
                        }
                        className={`rounded-[5px] px-2 py-0.5 text-[11px] transition-colors cursor-pointer ${
                          active
                            ? isDark
                              ? 'bg-white/[0.18] text-white font-medium'
                              : 'bg-black/[0.1] text-[#1d1d1f] font-medium'
                            : isDark
                            ? 'bg-white/[0.04] text-white/60 hover:bg-white/[0.09] hover:text-white/88'
                            : 'bg-black/[0.03] text-[#6e6e73] hover:bg-black/[0.06] hover:text-[#1d1d1f]'
                        }`}
                      >
                        {modelName}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className={`${dividerClass} flex flex-wrap items-center justify-end gap-2 px-3.5 py-2.5`}>
              <button
                type="button"
                onClick={() => setEditingConfig(null)}
                className={secondaryBtnClass}
              >
                {t.aiConfigCancel}
              </button>
              <button
                type="submit"
                disabled={testingId === editingConfig.id}
                className={primaryBtnClass}
              >
                {testingId === editingConfig.id && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                <span>
                  {testingId === editingConfig.id ? t.aiTesting : t.aiTestAndSave}
                </span>
              </button>
            </div>
          </SettingsGroup>
        </form>
      )}
    </div>
  );
};
