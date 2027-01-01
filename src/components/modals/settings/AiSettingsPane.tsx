import { isZhLang, type SupportedLang } from '../../../i18n/types';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Loader2,
  Plug,
  Plus,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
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
import { createGrokBot, type GrokBotInstance } from '../../../engine/grokBotEngine';
import { BOT_VIEWBOX_SIZE, buildBotTheme } from '../../desktop/aiPet/petTypesAndUtils';
import { prefersReducedMotion } from '../../../utils/spring';
import { GENIE_DISMISS_TRANSIENTS_EVENT } from '../../../hooks/motion/useGenieWindowManager';
import {
  ColorSwatches,
  getSettingsButtonClasses,
  getSettingsFieldClass,
  type SettingsStatusMsg,
} from './settingsPrimitives';

interface AiSettingsPaneProps {
  isDark: boolean;
  onStatusMsg: (msg: SettingsStatusMsg | null) => void;
}

function getPlatformDisplayName(
  id: AiPlatformId,
  lang: SupportedLang
): string {
  const meta = getAiPlatformMeta(id);
  return isZhLang(lang) ? meta.labelZh : meta.labelEn;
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
  size?: 'sm' | 'md';
}> = ({ platform, size = 'md' }) => {
  const src = AI_PLATFORM_ICON_SRC[platform];
  if (!src) {
    return (
      <Plug
        className={size === 'sm' ? 'h-3.5 w-3.5 shrink-0' : 'h-5 w-5 shrink-0'}
        style={{ color: getAiPlatformMeta('custom').accentColor }}
      />
    );
  }
  const dim = size === 'sm' ? 'h-4 w-4 rounded-[4px]' : 'h-6 w-6 rounded-[6px]';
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

const AiPetPreviewOrb: React.FC<{
  color: string;
  size: number;
  enabled: boolean;
}> = ({ color, size, enabled }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const botRef = useRef<GrokBotInstance | null>(null);
  const reducedMotion = prefersReducedMotion();

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const bot = createGrokBot(host, {
      size: BOT_VIEWBOX_SIZE,
      zoomMul: 1.05,
      state: 'idle',
      seed: 42,
      follow: false,
      gazeAlways: true,
      reducedMotion,
      theme: buildBotTheme(color),
      glow: null,
      recipesUrl: './static/grok-recipes.json',
    });
    void bot.ready.then(() => {
      const svg = bot.el;
      if (svg) {
        svg.style.width = '100%';
        svg.style.height = '100%';
      }
    });
    botRef.current = bot;
    return () => {
      bot.destroy();
      botRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  useEffect(() => {
    botRef.current?.setTheme(buildBotTheme(color));
  }, [color]);

  useEffect(() => {
    botRef.current?.setResting(!enabled);
  }, [enabled]);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className="pointer-events-none shrink-0 transition-all duration-150"
      style={{
        width: size,
        height: size,
        opacity: enabled ? 1 : 0.35,
        filter: 'drop-shadow(0 10px 20px rgba(15, 23, 42, 0.22))',
      }}
    />
  );
};

interface ModelComboBoxProps {
  id: string;
  value: string;
  presets: string[];
  placeholder: string;
  isDark: boolean;
  onChange: (value: string) => void;
}

const ModelComboBox: React.FC<ModelComboBoxProps> = ({
  id,
  value,
  presets,
  placeholder,
  isDark,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const t = useT();
  const containerRef = useRef<HTMLDivElement>(null);
  const fieldClass = getSettingsFieldClass(isDark);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setFiltering(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && presets.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        setFiltering(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, presets.length]);

  const query = value.trim().toLowerCase();
  const filteredPresets = useMemo(() => {
    if (!filtering || !query) return presets;
    const matched = presets.filter((item) => item.toLowerCase().includes(query));
    return matched;
  }, [filtering, presets, query]);

  const hasPresets = presets.length > 0;

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open && hasPresets}
          aria-autocomplete="list"
          value={value}
          onFocus={() => {
            if (hasPresets) {
              setOpen(true);
              setFiltering(false);
            }
          }}
          onChange={(e) => {
            onChange(e.target.value);
            if (hasPresets) {
              setOpen(true);
              setFiltering(true);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open) {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              setFiltering(false);
            }
          }}
          placeholder={placeholder}
          autoComplete="off"
          className={`${fieldClass} h-[40px] w-full rounded-[12px] px-3.5 text-[13px] ${
            hasPresets ? 'pr-9' : ''
          }`}
        />
        {hasPresets && (
          <button
            type="button"
            tabIndex={-1}
            aria-label={open ? t.aiCollapsePresetModels : t.aiExpandPresetModels}
            onClick={() => {
              setOpen((prev) => !prev);
              setFiltering(false);
            }}
            className={`absolute right-1.5 flex h-6 w-6 items-center justify-center rounded-[5px] transition-colors cursor-pointer ${
              isDark
                ? 'text-white/50 hover:bg-white/[0.08] hover:text-white/88'
                : 'text-[#8e8e93] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
            }`}
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </button>
        )}
      </div>

      {open && hasPresets && (
        <div
          role="listbox"
          className={`absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-[188px] overflow-y-auto rounded-[14px] p-1.5 backdrop-blur-2xl backdrop-saturate-150 ${
            isDark
              ? 'bg-[#2c2c2e]/95 shadow-[0_18px_44px_rgba(0,0,0,0.48),0_0_0_0.5px_rgba(255,255,255,0.16),inset_0_0.5px_0_rgba(255,255,255,0.12)]'
              : 'bg-white/95 shadow-[0_18px_44px_rgba(0,0,0,0.14),0_0_0_0.5px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.9)]'
          }`}
        >
          {filteredPresets.length > 0 ? (
            filteredPresets.map((modelName) => {
              const selected = value.trim() === modelName;
              return (
                <button
                  key={modelName}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange(modelName);
                    setOpen(false);
                    setFiltering(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-[9px] px-3 py-2 text-left text-[12.5px] transition-colors cursor-pointer ${
                    selected
                      ? isDark
                        ? 'bg-[#0a84ff]/22 font-medium text-[#64d2ff]'
                        : 'bg-[#007aff]/10 font-medium text-[#007aff]'
                      : isDark
                      ? 'text-white/88 hover:bg-white/[0.08]'
                      : 'text-[#1c1c1e] hover:bg-black/[0.045]'
                  }`}
                >
                  <span className="truncate">{modelName}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              );
            })
          ) : (
            <div
              className={`px-3 py-2.5 text-[12px] ${
                isDark ? 'text-white/52' : 'text-[#8e8e93]'
              }`}
            >
              {t.aiNoPresetModelHint}
            </div>
          )}
        </div>
      )}
    </div>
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
  const activeConfig = configs.find((c) => c.id === activeConfigId) ?? configs[0] ?? null;

  const [remotePlatforms, setRemotePlatforms] = useState<Record<string, AiPlatformConfig>>({});
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [editingConfig, setEditingConfig] = useState<AiConfigItem | null>(null);
  const [showAiKey, setShowAiKey] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [confirmDeleteInModal, setConfirmDeleteInModal] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  const savedPetName = normalizeAiPetCallName(settings.aiPetName);
  const savedUserCallName = normalizeAiPetCallName(settings.aiPetUserCallName);
  const [petNameDraft, setPetNameDraft] = useState(savedPetName);
  const [userCallNameDraft, setUserCallNameDraft] = useState(savedUserCallName);
  const [namingPet, setNamingPet] = useState(false);
  const [triedPetNames, setTriedPetNames] = useState<string[]>([]);
  const mountedRef = useRef(true);
  const dropdownRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    const onDismissTransients = () => {
      setModelDropdownOpen(false);
      setEditingConfig(null);
      setConfirmDeleteInModal(false);
    };
    window.addEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    return () => window.removeEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
  }, []);

  useEffect(() => {
    if (!modelDropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setModelDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setModelDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [modelDropdownOpen]);

  useEffect(() => {
    if (!editingConfig) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || modelDropdownOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (testingId !== editingConfig.id) {
          setEditingConfig(null);
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [editingConfig, modelDropdownOpen, testingId]);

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

  const openCreateEditor = () => {
    const defaultPlatform = resolveAiPlatform('gemini', remotePlatforms);
    setModelDropdownOpen(false);
    setShowAiKey(false);
    setAdvancedOpen(false);
    setConfirmDeleteInModal(false);
    setEditorError(null);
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
    setModelDropdownOpen(false);
    setShowAiKey(false);
    setAdvancedOpen(cfg.platform === 'custom');
    setConfirmDeleteInModal(false);
    setEditorError(null);
    setEditingConfig({ ...cfg });
  };

  const handleSelectPlatformInEditor = (platformId: AiPlatformId) => {
    if (!editingConfig) return;
    const resolved = resolveAiPlatform(platformId, remotePlatforms);
    if (platformId === 'custom') {
      setAdvancedOpen(true);
    }
    setEditingConfig({
      ...editingConfig,
      platform: resolved.id,
      baseUrl: resolved.defaultUrl,
      model: resolved.models[0] ?? '',
      supportsVision: undefined,
    });
  };

  const validateDraft = (draft: AiConfigItem): AiConfigItem | null => {
    const finalName =
      draft.name.trim() ||
      getPlatformDisplayName(draft.platform, settings.lang) ||
      t.aiConfigUnnamed;
    const finalKey = draft.apiKey.trim();
    const resolved = resolveAiPlatform(draft.platform, remotePlatforms);
    const finalBaseUrl = draft.baseUrl.trim() || resolved.defaultUrl;
    const finalModel = draft.model.trim() || resolved.models[0] || '';

    const duplicateName = configs.some(
      (c) => c.id !== draft.id && c.name.trim().toLowerCase() === finalName.toLowerCase()
    );
    if (duplicateName) {
      setEditorError(t.aiConfigDuplicateName);
      onStatusMsg({ type: 'err', text: t.aiConfigDuplicateName });
      return null;
    }

    if (finalKey) {
      const duplicateKey = configs.some(
        (c) => c.id !== draft.id && c.apiKey.trim() === finalKey
      );
      if (duplicateKey) {
        setEditorError(t.aiConfigDuplicateKey);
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
    const active = nextConfigs.find((c) => c.id === nextActiveId) ?? nextConfigs[0];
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

  const handleTestEditor = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!editingConfig) return;
    setEditorError(null);
    const validated = validateDraft(editingConfig);
    if (!validated) return;

    setTestingId(validated.id);
    const res = await testAiConnection(validated, 15_000, { probeVision: true });
    if (!mountedRef.current) return;
    setTestingId(null);

    if (res.ok) {
      const { supportsVision: prevSupportsVision, ...validatedRest } = validated;
      const savedConfig: AiConfigItem = {
        ...validatedRest,
        ...(typeof res.supportsVision === 'boolean'
          ? { supportsVision: res.supportsVision }
          : typeof prevSupportsVision === 'boolean'
          ? { supportsVision: prevSupportsVision }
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
      setEditorError(null);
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
    const errText = mapTestError(res);
    setEditorError(errText);
    onStatusMsg({ type: 'err', text: errText });
  };

  const handleTestSavedConfig = async (cfg: AiConfigItem) => {
    setTestingId(cfg.id);
    const res = await testAiConnection(cfg, 15_000, { probeVision: true });
    if (!mountedRef.current) return;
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
    setModelDropdownOpen(false);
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
    setConfirmDeleteInModal(false);
  };

  const petEnabled = settings.aiPetEnabled !== false;
  const petRoaming = settings.aiPetRoamPaused !== true;
  const petColor = normalizeAiPetColor(settings.aiPetColor);
  const petSize = clampAiPetSize(settings.aiPetSize);
  const previewOrbSize = petSize;
  const canResetPet =
    petEnabled &&
    (petSize !== AI_PET_DEFAULT_SIZE ||
      petColor !== AI_PET_DEFAULT_COLOR ||
      savedPetName !== '' ||
      savedUserCallName !== '');

  const greetingText = (() => {
    if (!petEnabled) return t.aiPetHiddenPreview;
    const u = userCallNameDraft.trim() || t.aiPetDefaultUserPronoun;
    const n = petNameDraft.trim();
    return n
      ? t.aiPetPreviewGreetingNamed.replace('{user}', u).replace('{name}', n)
      : t.aiPetPreviewGreetingAnon.replace('{user}', u);
  })();

  const { primaryBtnClass, secondaryBtnClass, destructiveSubtleBtnClass, destructiveSolidBtnClass } =
    getSettingsButtonClasses(isDark);
  const fieldClass = getSettingsFieldClass(isDark);

  const surfaceCardClass = isDark
    ? 'rounded-[18px] bg-white/[0.055] shadow-[0_1px_2px_rgba(0,0,0,0.18)] ring-1 ring-inset ring-white/[0.09]'
    : 'rounded-[18px] bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] ring-1 ring-inset ring-black/[0.045]';

  const pillPrimaryClass = isDark
    ? 'inline-flex h-[34px] items-center justify-center gap-1.5 rounded-full bg-[#0a84ff] px-4.5 text-[12.5px] font-medium text-white shadow-[0_2px_8px_rgba(10,132,255,0.32),inset_0_0.5px_0_rgba(255,255,255,0.32)] transition-[transform,background-color] duration-100 hover:bg-[#409cff] active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer'
    : 'inline-flex h-[34px] items-center justify-center gap-1.5 rounded-full bg-[#007aff] px-4.5 text-[12.5px] font-medium text-white shadow-[0_2px_8px_rgba(0,100,220,0.24),inset_0_1px_0_rgba(255,255,255,0.3)] transition-[transform,background-color] duration-100 hover:bg-[#0a84ff] active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer';

  const pillSecondaryClass = isDark
    ? 'inline-flex h-[34px] items-center justify-center gap-1.5 rounded-full bg-white/[0.11] px-4 text-[12.5px] font-medium text-white/92 shadow-[inset_0_0.5px_0_rgba(255,255,255,0.14)] transition-[transform,background-color] duration-100 hover:bg-white/[0.17] active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer'
    : 'inline-flex h-[34px] items-center justify-center gap-1.5 rounded-full bg-black/[0.05] px-4 text-[12.5px] font-medium text-[#1c1c1e] transition-[transform,background-color] duration-100 hover:bg-black/[0.09] active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer';

  const mutedTextClass = isDark ? 'text-white/50' : 'text-[#8e8e93]';
  const accentTextClass = isDark
    ? 'text-[#0a84ff] hover:text-[#409cff]'
    : 'text-[#007aff] hover:text-[#0040dd]';

  const isEditingExisting = Boolean(
    editingConfig && configs.some((c) => c.id === editingConfig.id)
  );
  const editorPlatform = editingConfig
    ? resolveAiPlatform(editingConfig.platform, remotePlatforms)
    : null;
  const editorIsCustomLocal =
    editingConfig?.platform === 'custom' &&
    isLocalAiEndpoint(buildChatCompletionsUrl(editingConfig.baseUrl));
  const showAdvancedFields = Boolean(
    editingConfig && (advancedOpen || editingConfig.platform === 'custom')
  );

  return (
    <div className="min-w-0 space-y-5">
      <section
        className={`relative flex flex-col items-center justify-center rounded-[18px] px-5 py-6 transition-colors ${
          isDark
            ? 'bg-white/[0.055] shadow-[0_1px_3px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/[0.09]'
            : 'bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] ring-1 ring-inset ring-black/[0.045]'
        }`}
      >
        <div className="absolute right-3.5 top-3.5 flex items-center gap-2">
          <span className={`text-[11.5px] ${mutedTextClass}`}>{t.aiPetEnableLabel}</span>
          <LiquidSwitch
            checked={petEnabled}
            onChange={(enabled) => updateSettings({ aiPetEnabled: enabled })}
            ariaLabel={t.aiPetEnableLabel}
            dark={isDark}
          />
        </div>

        {canResetPet && (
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
            className={`absolute left-3.5 top-3.5 text-[11.5px] font-medium transition-colors cursor-pointer ${accentTextClass}`}
          >
            {t.aiPetSizeReset}
          </button>
        )}

        <div
          className={`mt-4 mb-3 max-w-[90%] truncate rounded-full px-3 py-1 text-[12px] font-medium ${
            isDark
              ? 'bg-[#3a3a3c]/95 text-white/92 ring-1 ring-inset ring-white/[0.1]'
              : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.08] shadow-sm'
          }`}
        >
          {greetingText}
        </div>

        <div className="flex h-[148px] items-center justify-center">
          <AiPetPreviewOrb color={petColor} size={previewOrbSize} enabled={petEnabled} />
        </div>

        <div className={`mt-2 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11.5px] ${mutedTextClass}`}>
          <span>{petEnabled ? (petRoaming ? t.aiPetStatusRoaming : t.aiPetStatusParked) : t.aiPetStatusHidden}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{petSize} px</span>
          {petEnabled && (
            <>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => updateSettings({ aiPetRoamPaused: petRoaming })}
                className={`font-medium transition-colors cursor-pointer ${accentTextClass}`}
              >
                {petRoaming ? t.aiPetActionPause : t.aiPetActionResume}
              </button>
            </>
          )}
        </div>
      </section>

      <div
        className={`grid grid-cols-1 gap-3.5 md:grid-cols-2 transition-opacity ${
          petEnabled ? '' : 'pointer-events-none opacity-50'
        }`}
      >
        <section className={`${surfaceCardClass} space-y-3 p-4`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className={`text-[12px] font-semibold ${mutedTextClass}`}>{t.aiPetSectionNaming}</h3>
            <button
              type="button"
              disabled={namingPet || !petEnabled}
              onClick={() => void handleAutoNamePet()}
              title={t.aiPetAutoNameBtn}
              className={`inline-flex items-center gap-1 text-[11.5px] font-medium transition-colors cursor-pointer disabled:cursor-wait disabled:opacity-60 ${accentTextClass}`}
            >
              {namingPet ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              <span>{namingPet ? t.aiPetAutoNameLoading : t.aiPetAutoNameBtn}</span>
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label
                htmlFor="tabos-ai-pet-name"
                className={`text-[11.5px] ${mutedTextClass}`}
              >
                {t.aiPetNameLabel}
              </label>
              {petNameDraft.length > 0 && (
                <span className={`text-[10.5px] tabular-nums ${mutedTextClass}`}>
                  {Array.from(petNameDraft).length}/{AI_PET_NAME_MAX_LENGTH}
                </span>
              )}
            </div>
            <input
              id="tabos-ai-pet-name"
              type="text"
              value={petNameDraft}
              onChange={(e) => setPetNameDraft(sanitizeDraftName(e.target.value))}
              onBlur={commitPetName}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitPetName();
                  e.currentTarget.blur();
                }
              }}
              placeholder={t.aiPetNamePlaceholder}
              className={`${fieldClass} h-[36px] w-full rounded-[11px] px-3`}
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label
                htmlFor="tabos-ai-pet-user-call-name"
                className={`text-[11.5px] ${mutedTextClass}`}
              >
                {t.aiPetUserCallNameLabel}
              </label>
              {userCallNameDraft.length > 0 && (
                <span className={`text-[10.5px] tabular-nums ${mutedTextClass}`}>
                  {Array.from(userCallNameDraft).length}/{AI_PET_NAME_MAX_LENGTH}
                </span>
              )}
            </div>
            <input
              id="tabos-ai-pet-user-call-name"
              type="text"
              value={userCallNameDraft}
              onChange={(e) => setUserCallNameDraft(sanitizeDraftName(e.target.value))}
              onBlur={commitUserCallName}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitUserCallName();
                  e.currentTarget.blur();
                }
              }}
              placeholder={t.aiPetUserCallNamePlaceholder}
              className={`${fieldClass} h-[36px] w-full rounded-[11px] px-3`}
            />
          </div>
        </section>

        <section className={`${surfaceCardClass} flex flex-col justify-between space-y-3.5 p-4`}>
          <h3 className={`text-[12px] font-semibold ${mutedTextClass}`}>{t.aiPetSectionAppearance}</h3>

          <div className="space-y-2">
            <div className={`text-[11.5px] ${mutedTextClass}`}>{t.aiPetColorLabel}</div>
            <ColorSwatches
              colors={AI_PET_PRESET_COLORS}
              value={petColor}
              onChange={(aiPetColor) =>
                updateSettings({
                  aiPetColor: normalizeAiPetColor(aiPetColor),
                })
              }
              dark={isDark}
            />
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-[11.5px]">
              <span className={mutedTextClass}>{t.aiPetSizeLabel}</span>
              <span
                className={`font-medium tabular-nums ${
                  isDark ? 'text-white/82' : 'text-[#1c1c1e]'
                }`}
              >
                {petSize} px
              </span>
            </div>
            <LiquidSlider
              min={AI_PET_MIN_SIZE}
              max={AI_PET_MAX_SIZE}
              step={2}
              value={petSize}
              onChange={(aiPetSize) =>
                updateSettings({ aiPetSize: clampAiPetSize(aiPetSize) })
              }
              ariaLabel={t.aiPetSizeLabel}
              className="w-full"
              dark={isDark}
            />
          </div>
        </section>
      </div>

      <section className={`${surfaceCardClass} divide-y ${isDark ? 'divide-white/[0.08]' : 'divide-black/[0.06]'}`}>
        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <div className="min-w-0">
            <div className={`text-[13px] font-medium ${isDark ? 'text-white/90' : 'text-[#1c1c1e]'}`}>
              {t.aiCalendarAutoApproveLabel}
            </div>
            <div className={`mt-0.5 text-[11.5px] ${mutedTextClass}`}>
              {t.aiCalendarAutoApproveDesc}
            </div>
          </div>
          <LiquidSwitch
            checked={Boolean(settings.calendarAiAutoApproveSafe)}
            onChange={(enabled) => updateSettings({ calendarAiAutoApproveSafe: enabled })}
            ariaLabel={t.aiCalendarAutoApproveLabel}
            dark={isDark}
          />
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <div className="min-w-0">
            <div className={`text-[13px] font-medium ${isDark ? 'text-white/90' : 'text-[#1c1c1e]'}`}>
              {t.aiTodoAutoApproveLabel}
            </div>
            <div className={`mt-0.5 text-[11.5px] ${mutedTextClass}`}>
              {t.aiTodoAutoApproveDesc}
            </div>
          </div>
          <LiquidSwitch
            checked={Boolean(settings.todoAiAutoApproveSafe)}
            onChange={(enabled) => updateSettings({ todoAiAutoApproveSafe: enabled })}
            ariaLabel={t.aiTodoAutoApproveLabel}
            dark={isDark}
          />
        </div>
      </section>

      <section className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <h3
            className={`text-[12px] font-semibold ${
              isDark ? 'text-white/82' : 'text-[#1c1c1e]/86'
            }`}
          >
            {t.settingsSectionAiConnection}
          </h3>
          <span className={`text-[11px] ${mutedTextClass}`}>
            {configs.length > 0 ? t.aiConfigCountSummary.replace('{count}', String(configs.length)) : t.aiConfigNoneSummary}
          </span>
        </div>

        <div className={`${surfaceCardClass} p-3.5`}>
          {activeConfig ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <div ref={dropdownRef} className="relative min-w-[200px] flex-1">
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={modelDropdownOpen}
                  onClick={() => setModelDropdownOpen((prev) => !prev)}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-[14px] px-3 py-2.5 text-left transition-[transform,background-color] duration-100 active:scale-[0.99] cursor-pointer ${
                    isDark
                      ? 'bg-white/[0.065] ring-1 ring-inset ring-white/[0.11] hover:bg-white/[0.1]'
                      : 'bg-black/[0.032] ring-1 ring-inset ring-black/[0.06] hover:bg-black/[0.055]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <AiPlatformLogo platform={activeConfig.platform} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`truncate text-[12.5px] font-semibold ${
                            isDark ? 'text-white/92' : 'text-[#1c1c1e]'
                          }`}
                        >
                          {activeConfig.name}
                        </span>
                        {activeConfig.supportsVision === true && (
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                              isDark
                                ? 'bg-white/[0.1] text-white/75'
                                : 'bg-black/[0.055] text-[#48484a]'
                            }`}
                          >
{t.aiVisionBadge}
                          </span>
                        )}
                      </div>
                      <div className={`truncate text-[11px] ${mutedTextClass}`}>
                        {getPlatformDisplayName(activeConfig.platform, settings.lang)} ·{' '}
                        {activeConfig.model}
                      </div>
                    </div>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 transition-transform ${mutedTextClass} ${
                      modelDropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {modelDropdownOpen && (
                  <div
                    role="listbox"
                    className={`absolute bottom-[calc(100%+6px)] left-0 right-0 z-20 overflow-hidden rounded-[12px] py-1 shadow-2xl ${
                      isDark
                        ? 'bg-[#2c2c2e] ring-1 ring-white/[0.14]'
                        : 'bg-white ring-1 ring-black/[0.09]'
                    }`}
                  >
                    <div className="max-h-[220px] overflow-y-auto">
                      {configs.map((cfg) => {
                        const isAct = cfg.id === activeConfig.id;
                        return (
                          <button
                            key={cfg.id}
                            type="button"
                            role="option"
                            aria-selected={isAct}
                            onClick={() => handleActivateConfig(cfg.id)}
                            className={`flex w-full items-center justify-between gap-2.5 px-3 py-2 text-left transition-colors cursor-pointer ${
                              isAct
                                ? isDark
                                  ? 'bg-[#0a84ff]/16'
                                  : 'bg-[#007aff]/[0.08]'
                                : isDark
                                ? 'hover:bg-white/[0.06]'
                                : 'hover:bg-black/[0.04]'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <AiPlatformLogo platform={cfg.platform} size="sm" />
                              <div className="min-w-0">
                                <div
                                  className={`truncate text-[12.5px] font-medium ${
                                    isDark ? 'text-white/92' : 'text-[#1c1c1e]'
                                  }`}
                                >
                                  {cfg.name}
                                </div>
                                <div className={`truncate text-[11px] ${mutedTextClass}`}>
                                  {cfg.model}
                                </div>
                              </div>
                            </div>
                            {isAct && (
                              <Check
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  isDark ? 'text-[#0a84ff]' : 'text-[#007aff]'
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <div
                      className={`my-1 h-px ${
                        isDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={openCreateEditor}
                      className={`flex w-full items-center gap-2 px-3 py-2 text-[12px] font-medium transition-colors cursor-pointer ${
                        isDark
                          ? 'text-[#0a84ff] hover:bg-[#0a84ff]/12'
                          : 'text-[#007aff] hover:bg-[#007aff]/[0.07]'
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t.aiConfigAdd}…</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={testingId === activeConfig.id}
                  onClick={() => void handleTestSavedConfig(activeConfig)}
                  className={`${pillSecondaryClass} h-[38px]`}
                >
                  {testingId === activeConfig.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Zap className="h-3.5 w-3.5" />
                  )}
                  <span>{t.aiConfigTestOne}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEditEditor(activeConfig)}
                  className={`${pillSecondaryClass} h-[38px]`}
                >
{t.aiConfigEditBtn}
                </button>
                <button
                  type="button"
                  onClick={openCreateEditor}
                  className={`${pillPrimaryClass} h-[38px] px-4`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.aiConfigAddBtn}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 py-1">
              <div className={`text-[12.5px] ${mutedTextClass}`}>{t.aiConfigsEmpty}</div>
              <button
                type="button"
                onClick={openCreateEditor}
                className={primaryBtnClass}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.aiConfigAdd}</span>
              </button>
            </div>
          )}
        </div>

        <p className={`px-1 pt-0.5 text-[11.5px] leading-relaxed ${mutedTextClass}`}>
          {t.aiApiKeySecurityNote}
        </p>
      </section>

      {editingConfig &&
        editorPlatform &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tabos-ai-editor-title"
            className="fixed inset-0 z-[10050] flex items-center justify-center bg-black/28 p-5 backdrop-blur-[10px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && testingId !== editingConfig.id) {
                setEditingConfig(null);
              }
            }}
          >
            <form
              onSubmit={(e) => void handleTestEditor(e)}
              className={`w-full max-w-[580px] rounded-[26px] p-6 sm:p-7 backdrop-blur-2xl backdrop-saturate-180 space-y-5 ${
                isDark
                  ? 'bg-[#242426]/92 text-white shadow-[0_32px_80px_rgba(0,0,0,0.58),0_0_0_0.5px_rgba(255,255,255,0.16),inset_0_1px_0_rgba(255,255,255,0.14)]'
                  : 'bg-white/90 text-[#1c1c1e] shadow-[0_32px_84px_rgba(15,23,42,0.22),0_0_0_0.5px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.95)]'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2
                    id="tabos-ai-editor-title"
                    className="text-[18px] font-semibold tracking-[-0.02em] leading-tight"
                  >
                    {isEditingExisting ? t.aiConfigEdit : t.aiConfigAdd}
                  </h2>
                  <p className={`mt-1 text-[12px] ${mutedTextClass}`}>
                    {t.aiConfigDrawerSubtitle}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={testingId === editingConfig.id}
                  onClick={() => setEditingConfig(null)}
                  aria-label={t.aiConfigCancel}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-[transform,background-color] duration-100 active:scale-[0.94] cursor-pointer disabled:opacity-45 ${
                    isDark
                      ? 'bg-white/[0.1] text-white/78 hover:bg-white/[0.18]'
                      : 'bg-black/[0.06] text-[#6c6c70] hover:bg-black/[0.1]'
                  }`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2">
                <div className={`text-[12px] font-medium tracking-[0.01em] ${mutedTextClass}`}>
                  {t.aiProviderPresets}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {BUILTIN_AI_PLATFORMS.map((platform) => {
                    const selected = editingConfig.platform === platform.id;
                    const label =
                      settings.lang === 'en' ? platform.labelEn : platform.labelZh;
                    return (
                      <button
                        key={platform.id}
                        type="button"
                        onClick={() => handleSelectPlatformInEditor(platform.id)}
                        className={`flex h-[38px] items-center justify-center gap-1.5 rounded-[12px] px-2.5 text-[12px] font-medium transition-[transform,background-color,box-shadow] duration-100 active:scale-[0.96] cursor-pointer ${
                          selected
                            ? isDark
                              ? 'bg-[#0a84ff]/20 text-[#64d2ff] shadow-[0_0_0_1.5px_rgba(10,132,255,0.65),inset_0_0.5px_0_rgba(255,255,255,0.16)]'
                              : 'bg-[#007aff]/[0.1] text-[#007aff] shadow-[0_0_0_1.5px_rgba(0,100,220,0.45),inset_0_1px_0_rgba(255,255,255,0.75)]'
                            : isDark
                            ? 'bg-white/[0.06] text-white/82 hover:bg-white/[0.11]'
                            : 'bg-black/[0.04] text-[#3a3a3c] hover:bg-black/[0.075]'
                        }`}
                      >
                        <AiPlatformLogo platform={platform.id} size="sm" />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="tabos-ai-api-key"
                      className={`text-[12px] font-medium ${mutedTextClass}`}
                    >
                      {t.aiApiKeyLabel}
                    </label>
                    {editorIsCustomLocal && (
                      <span className={`text-[11px] ${mutedTextClass}`}>
                        {t.aiApiKeyLocalOptional}
                      </span>
                    )}
                  </div>
                  <div className="relative flex items-center">
                    <input
                      id="tabos-ai-api-key"
                      type={showAiKey ? 'text' : 'password'}
                      value={editingConfig.apiKey}
                      onChange={(e) =>
                        setEditingConfig({ ...editingConfig, apiKey: e.target.value })
                      }
                      placeholder={t.aiApiKeyPlaceholder}
                      autoComplete="off"
                      className={`${fieldClass} h-[40px] w-full rounded-[12px] px-3.5 pr-10 text-[13px]`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowAiKey((v) => !v)}
                      aria-label={showAiKey ? t.aiHideKey : t.aiShowKey}
                      className={`absolute right-2 flex h-7 w-7 items-center justify-center rounded-[8px] transition-colors cursor-pointer ${
                        isDark
                          ? 'text-white/50 hover:bg-white/[0.08] hover:text-white/88'
                          : 'text-[#8e8e93] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                      }`}
                    >
                      {showAiKey ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="tabos-ai-model"
                    className={`block text-[12px] font-medium ${mutedTextClass}`}
                  >
                    {t.aiModelLabel}
                  </label>
                  <ModelComboBox
                    id="tabos-ai-model"
                    value={editingConfig.model}
                    presets={editorPlatform.models}
                    placeholder={t.aiModelPlaceholder}
                    isDark={isDark}
                    onChange={(model) =>
                      setEditingConfig({
                        ...editingConfig,
                        model,
                        supportsVision: undefined,
                      })
                    }
                  />
                </div>

                <div
                  className={`overflow-hidden rounded-[14px] ${
                    isDark
                      ? 'bg-white/[0.045] ring-1 ring-inset ring-white/[0.08]'
                      : 'bg-black/[0.03] ring-1 ring-inset ring-black/[0.055]'
                  }`}
                >
                  <button
                    type="button"
                    disabled={editingConfig.platform === 'custom'}
                    onClick={() => setAdvancedOpen((prev) => !prev)}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-[12px] font-medium transition-colors hover:bg-black/[0.02] cursor-pointer disabled:cursor-default disabled:hover:bg-transparent"
                  >
                    <span className={mutedTextClass}>{t.aiAdvancedOptionsLabel}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${mutedTextClass} ${
                        showAdvancedFields ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showAdvancedFields && (
                    <div
                      className={`grid grid-cols-1 gap-3 border-t px-3.5 py-3 sm:grid-cols-2 ${
                        isDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
                      }`}
                    >
                      <div className="space-y-1">
                        <label
                          htmlFor="tabos-ai-cfg-name"
                          className={`block text-[11.5px] ${mutedTextClass}`}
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
                          className={`${fieldClass} h-[36px] w-full rounded-[10px] px-3`}
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="tabos-ai-base-url"
                          className={`block text-[11.5px] ${mutedTextClass}`}
                        >
                          {t.aiBaseUrlLabel}
                        </label>
                        <input
                          id="tabos-ai-base-url"
                          type="url"
                          value={editingConfig.baseUrl}
                          onChange={(e) =>
                            setEditingConfig({
                              ...editingConfig,
                              baseUrl: e.target.value,
                              supportsVision: undefined,
                            })
                          }
                          placeholder={editorPlatform.defaultUrl || t.aiBaseUrlPlaceholder}
                          className={`${fieldClass} h-[36px] w-full rounded-[10px] px-3`}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {editorError && (
                <div
                  role="alert"
                  className={`rounded-[12px] px-3.5 py-2.5 text-[12px] leading-snug ${
                    isDark
                      ? 'bg-[#ff453a]/16 text-[#ff6961] ring-1 ring-inset ring-[#ff453a]/28'
                      : 'bg-[#ff3b30]/[0.08] text-[#d70015] ring-1 ring-inset ring-[#ff3b30]/22'
                  }`}
                >
                  {editorError}
                </div>
              )}

              <div
                className={`flex items-center justify-between gap-3 border-t pt-4 ${
                  isDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  {isEditingExisting ? (
                    confirmDeleteInModal ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleDeleteConfig(editingConfig.id)}
                          className={`${destructiveSolidBtnClass} h-[34px] rounded-full px-4`}
                        >
                          {t.aiConfirmDeleteBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteInModal(false)}
                          className={`${pillSecondaryClass} h-[34px] px-3.5 text-[12.5px]`}
                        >
                          {t.aiConfigCancel}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteInModal(true)}
                        className={`${destructiveSubtleBtnClass} h-[34px] rounded-full px-4`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t.aiConfigDelete}</span>
                      </button>
                    )
                  ) : (
                    <span className={`text-[11.5px] ${mutedTextClass}`}>{t.aiKeyLocalOnlyHint}</span>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={testingId === editingConfig.id}
                    onClick={() => setEditingConfig(null)}
                    className={pillSecondaryClass}
                  >
                    {t.aiConfigCancel}
                  </button>
                  <button
                    type="submit"
                    disabled={testingId === editingConfig.id}
                    className={pillPrimaryClass}
                  >
                    {testingId === editingConfig.id && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    <span>
                      {testingId === editingConfig.id ? t.aiTesting : t.aiTestAndSave}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};
