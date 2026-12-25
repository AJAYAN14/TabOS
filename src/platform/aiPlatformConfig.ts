import type { AiPlatformConfig, AiPlatformId } from '../types';
import { getSupabaseClient } from '../services/supabase/client';
import { loadAuxData, saveAuxData } from './storage';

export type AiPlatformGroup = 'cn' | 'global' | 'custom';

export interface AiPlatformMeta {
  id: AiPlatformId;
  labelZh: string;
  labelEn: string;
  group: AiPlatformGroup;
  defaultUrl: string;
  models: string[];
  accentColor: string;
}

export const AI_PLATFORM_CONFIGS_CACHE_KEY = 'tabos_ai_platform_configs_cache_v1';

export const BUILTIN_AI_PLATFORMS: readonly AiPlatformMeta[] = [
  {
    id: 'deepseek',
    labelZh: 'DeepSeek',
    labelEn: 'DeepSeek',
    group: 'cn',
    defaultUrl: 'https://api.deepseek.com/v1',
    models: ['deepseek-v4-pro', 'deepseek-v4-flash'],
    accentColor: '#4D6BFE',
  },
  {
    id: 'doubao',
    labelZh: '豆包',
    labelEn: 'Doubao',
    group: 'cn',
    defaultUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    models: [
      'doubao-seed-evolving',
      'doubao-seed-2-1-pro-260915',
      'doubao-seed-2-1-lite-260915',
      'doubao-seed-2-1-turbo-260628',
    ],
    accentColor: '#3370FF',
  },
  {
    id: 'glm',
    labelZh: 'GLM',
    labelEn: 'GLM',
    group: 'cn',
    defaultUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: ['glm-5.3', 'glm-5.3-flash', 'glm-5.2', 'glm-5.1', 'glm-4.7-flash'],
    accentColor: '#1E6FFF',
  },
  {
    id: 'kimi',
    labelZh: 'Kimi',
    labelEn: 'Kimi',
    group: 'cn',
    defaultUrl: 'https://api.moonshot.cn/v1',
    models: ['kimi-k3', 'kimi-k2.7-code', 'kimi-k2.7-code-highspeed', 'kimi-k2.6'],
    accentColor: '#161823',
  },
  {
    id: 'mimo',
    labelZh: 'Mimo',
    labelEn: 'Mimo',
    group: 'cn',
    defaultUrl: 'https://api.xiaomimimo.com/v1',
    models: ['mimo-v2.6-pro', 'mimo-v2.6-flash', 'mimo-v2.6-pro-ultraspeed'],
    accentColor: '#FF6900',
  },
  {
    id: 'qwen',
    labelZh: '通义千问',
    labelEn: 'Qwen',
    group: 'cn',
    defaultUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen3.8-max', 'qwen3.8-flash', 'qwen3.7-max', 'qwen-turbo'],
    accentColor: '#615CED',
  },
  {
    id: 'claude',
    labelZh: 'Claude',
    labelEn: 'Claude',
    group: 'global',
    defaultUrl: 'https://api.anthropic.com/v1',
    models: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5', 'claude-fable-5-1'],
    accentColor: '#D97757',
  },
  {
    id: 'openai',
    labelZh: 'OpenAI',
    labelEn: 'OpenAI',
    group: 'global',
    defaultUrl: 'https://api.openai.com/v1',
    models: ['gpt-6-astra', 'gpt-6.1-sol', 'gpt-6-luna', 'chat-latest'],
    accentColor: '#10A37F',
  },
  {
    id: 'gemini',
    labelZh: 'Gemini',
    labelEn: 'Gemini',
    group: 'global',
    defaultUrl: 'https://generativelanguage.googleapis.com/v1beta',
    models: [
      'gemini-4-argon',
      'gemini-3.8-flash',
      'gemini-3.6-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-3.1-pro-preview',
    ],
    accentColor: '#4285F4',
  },
  {
    id: 'custom',
    labelZh: '自定义',
    labelEn: 'Custom',
    group: 'custom',
    defaultUrl: '',
    models: [
      'MiniMax-Text-01',
      'abab6.5s-chat',
      'step-2-16k',
      'step-1v-8k',
      'yi-lightning',
      'yi-large',
      'deepseek-ai/DeepSeek-V3',
      'deepseek-ai/DeepSeek-R1',
      'llama-3.3-70b-instruct',
      'mistral-large-2411',
    ],
    accentColor: '#8B5CF6',
  },
];

const VALID_PLATFORM_IDS = new Set<AiPlatformId>(BUILTIN_AI_PLATFORMS.map((p) => p.id));

export function isAiPlatformId(value: unknown): value is AiPlatformId {
  return typeof value === 'string' && VALID_PLATFORM_IDS.has(value as AiPlatformId);
}

export function getAiPlatformMeta(id?: string): AiPlatformMeta {
  if (id && isAiPlatformId(id)) {
    const found = BUILTIN_AI_PLATFORMS.find((p) => p.id === id);
    if (found) return found;
  }
  return BUILTIN_AI_PLATFORMS[0];
}

export function inferAiPlatformFromBaseUrl(baseUrl?: string): AiPlatformId {
  const url = (baseUrl ?? '').trim().toLowerCase();
  if (!url) return 'openai';
  if (url.includes('generativelanguage.googleapis.com')) {
    return url.includes('/openai') ? 'custom' : 'gemini';
  }
  if (url.includes('api.deepseek.com')) return 'deepseek';
  if (url.includes('ark.cn-beijing.volces.com')) return 'doubao';
  if (url.includes('open.bigmodel.cn')) return 'glm';
  if (url.includes('api.moonshot.cn')) return 'kimi';
  if (url.includes('api.xiaomimimo.com')) return 'mimo';
  if (url.includes('dashscope.aliyuncs.com')) return 'qwen';
  if (url.includes('api.anthropic.com')) return 'claude';
  if (url.includes('api.openai.com')) return 'openai';
  return 'custom';
}

export function resolveAiPlatform(
  id: AiPlatformId,
  remoteMap?: Record<string, AiPlatformConfig> | null
): AiPlatformMeta {
  const base = getAiPlatformMeta(id);
  const remote = remoteMap?.[id];
  if (!remote) return base;

  const remoteUrl = typeof remote.default_url === 'string' ? remote.default_url.trim() : '';
  const remoteModels = Array.isArray(remote.models)
    ? remote.models.map((m) => (typeof m === 'string' ? m.trim() : '')).filter(Boolean)
    : [];

  return {
    ...base,
    defaultUrl: remoteUrl || base.defaultUrl,
    models: remoteModels.length > 0 ? remoteModels : base.models,
  };
}

let memoryCache: Record<string, AiPlatformConfig> | null = null;
let inflightPromise: Promise<Record<string, AiPlatformConfig>> | null = null;

function sanitizeRemoteConfigs(raw: unknown): Record<string, AiPlatformConfig> {
  const map: Record<string, AiPlatformConfig> = {};
  if (!Array.isArray(raw)) return map;
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Partial<AiPlatformConfig>;
    const platformId = typeof record.platform_id === 'string' ? record.platform_id.trim() : '';
    if (!platformId) continue;
    const defaultUrl = typeof record.default_url === 'string' ? record.default_url.trim() : '';
    const models = Array.isArray(record.models)
      ? record.models.map((m) => (typeof m === 'string' ? m.trim() : '')).filter(Boolean)
      : [];
    map[platformId] = { platform_id: platformId, default_url: defaultUrl, models };
  }
  return map;
}

export async function loadCachedRemoteAiPlatforms(): Promise<Record<string, AiPlatformConfig>> {
  if (memoryCache && Object.keys(memoryCache).length > 0) {
    return memoryCache;
  }
  try {
    const cached = await loadAuxData<AiPlatformConfig[]>(AI_PLATFORM_CONFIGS_CACHE_KEY);
    const map = sanitizeRemoteConfigs(cached);
    if (Object.keys(map).length > 0) {
      memoryCache = map;
    }
    return map;
  } catch {
    return {};
  }
}

export async function fetchRemoteAiPlatforms(
  forceRefresh = false
): Promise<Record<string, AiPlatformConfig>> {
  if (!forceRefresh && memoryCache && Object.keys(memoryCache).length > 0) {
    return memoryCache;
  }
  if (inflightPromise) {
    return inflightPromise;
  }

  inflightPromise = (async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return memoryCache ?? (await loadCachedRemoteAiPlatforms());
    }

    try {
      const { data, error } = await supabase
        .from('tabos_ai_platform_configs')
        .select('platform_id, default_url, models')
        .order('sort_order', { ascending: true });

      if (error || !Array.isArray(data) || data.length === 0) {
        return memoryCache ?? (await loadCachedRemoteAiPlatforms());
      }

      const map = sanitizeRemoteConfigs(data);
      if (Object.keys(map).length > 0) {
        memoryCache = map;
        await saveAuxData(AI_PLATFORM_CONFIGS_CACHE_KEY, Object.values(map));
        return map;
      }
      return memoryCache ?? (await loadCachedRemoteAiPlatforms());
    } catch {
      return memoryCache ?? (await loadCachedRemoteAiPlatforms());
    } finally {
      inflightPromise = null;
    }
  })();

  return inflightPromise;
}

export function clearRemoteAiPlatformMemoryCache(): void {
  memoryCache = null;
  inflightPromise = null;
}
