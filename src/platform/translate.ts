import type { AiSettings, TranslateLangCode, TranslateTargetLang } from '../types';
import { isExtensionEnv, isSafeHttpLikeUrl, requestHostOriginPermission } from './browser';

export interface AiProviderPreset {
  id: string;
  label: string;
  baseUrl: string;
  model: string;
  requiresKey: boolean;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    requiresKey: true,
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    requiresKey: true,
  },
  {
    id: 'siliconflow',
    label: 'SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-7B-Instruct',
    requiresKey: true,
  },
  {
    id: 'qwen',
    label: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    requiresKey: true,
  },
  {
    id: 'ollama',
    label: 'Ollama 本地',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
    requiresKey: false,
  },
];

export interface TranslateLanguageOption {
  code: TranslateLangCode;
  labelZh: string;
  labelEn: string;
  promptName: string;
  shortLabel: string;
}

export const TRANSLATE_LANGUAGES: TranslateLanguageOption[] = [
  { code: 'auto', labelZh: '自动检测', labelEn: 'Auto', promptName: 'the source language', shortLabel: '自动' },
  { code: 'zh-CN', labelZh: '简体中文', labelEn: 'Simplified Chinese', promptName: 'Simplified Chinese (zh-CN)', shortLabel: '中' },
  { code: 'zh-TW', labelZh: '繁体中文', labelEn: 'Traditional Chinese', promptName: 'Traditional Chinese (zh-TW)', shortLabel: '繁' },
  { code: 'en', labelZh: '英语', labelEn: 'English', promptName: 'English', shortLabel: 'EN' },
  { code: 'ja', labelZh: '日语', labelEn: 'Japanese', promptName: 'Japanese', shortLabel: '日' },
  { code: 'ko', labelZh: '韩语', labelEn: 'Korean', promptName: 'Korean', shortLabel: '韩' },
  { code: 'fr', labelZh: '法语', labelEn: 'French', promptName: 'French', shortLabel: 'FR' },
  { code: 'de', labelZh: '德语', labelEn: 'German', promptName: 'German', shortLabel: 'DE' },
  { code: 'es', labelZh: '西班牙语', labelEn: 'Spanish', promptName: 'Spanish', shortLabel: 'ES' },
  { code: 'ru', labelZh: '俄语', labelEn: 'Russian', promptName: 'Russian', shortLabel: 'RU' },
];

export function getTranslateLanguageOption(code?: TranslateLangCode): TranslateLanguageOption {
  return TRANSLATE_LANGUAGES.find((item) => item.code === code) ?? TRANSLATE_LANGUAGES[0];
}

export type TranslateErrorCode =
  | 'missing_config'
  | 'invalid_url'
  | 'permission_denied'
  | 'unauthorized'
  | 'rate_limited'
  | 'network_or_cors'
  | 'api_error'
  | 'empty_response'
  | 'aborted';

export interface TranslateResult {
  ok: boolean;
  text: string;
  error?: TranslateErrorCode;
  detail?: string;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
    };
  }>;
  error?: {
    message?: string;
  };
}

export function buildChatCompletionsUrl(baseUrl: string): string {
  const cleaned = baseUrl.trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  if (/\/chat\/completions$/i.test(cleaned)) {
    return cleaned;
  }
  return `${cleaned}/chat/completions`;
}

export function isLocalAiEndpoint(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1'
    );
  } catch {
    return false;
  }
}

export function hasUsableAiConfig(ai?: Partial<AiSettings> | null): boolean {
  const endpoint = buildChatCompletionsUrl(ai?.baseUrl ?? '');
  const model = ai?.model?.trim() ?? '';
  if (!endpoint || !isSafeHttpLikeUrl(endpoint) || !model) return false;
  if (isLocalAiEndpoint(endpoint)) return true;
  return Boolean(ai?.apiKey?.trim());
}

function extractMessageContent(data: ChatCompletionResponse): string {
  const raw = data.choices?.[0]?.message?.content;
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw)) {
    return raw
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }
  return '';
}

async function requestChatCompletion(params: {
  ai: Partial<AiSettings> | undefined;
  messages: Array<{ role: 'system' | 'user'; content: string }>;
  maxTokens?: number;
  signal?: AbortSignal;
  requestPermissionIfNeeded?: boolean;
}): Promise<TranslateResult> {
  const endpoint = buildChatCompletionsUrl(params.ai?.baseUrl ?? '');
  const apiKey = params.ai?.apiKey?.trim() ?? '';
  const model = params.ai?.model?.trim() ?? '';

  if (!endpoint || !model) {
    return { ok: false, text: '', error: 'missing_config' };
  }
  if (!isSafeHttpLikeUrl(endpoint)) {
    return { ok: false, text: '', error: 'invalid_url' };
  }
  if (!isLocalAiEndpoint(endpoint) && !apiKey) {
    return { ok: false, text: '', error: 'missing_config' };
  }

  if (params.requestPermissionIfNeeded !== false && isExtensionEnv()) {
    const granted = await requestHostOriginPermission(endpoint);
    if (!granted) {
      return { ok: false, text: '', error: 'permission_denied' };
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: params.signal,
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: params.messages,
        ...(params.maxTokens ? { max_tokens: params.maxTokens } : {}),
      }),
    });

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errBody = (await res.json()) as ChatCompletionResponse;
        if (errBody.error?.message) {
          detail = errBody.error.message;
        }
      } catch {
        // 忽略非 JSON 错误体
      }
      if (res.status === 401 || res.status === 403) {
        return { ok: false, text: '', error: 'unauthorized', detail };
      }
      if (res.status === 429) {
        return { ok: false, text: '', error: 'rate_limited', detail };
      }
      return { ok: false, text: '', error: 'api_error', detail };
    }

    const payload = (await res.json()) as ChatCompletionResponse;
    const content = extractMessageContent(payload);
    if (!content) {
      return { ok: false, text: '', error: 'empty_response' };
    }
    return { ok: true, text: content };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, text: '', error: 'aborted' };
    }
    return { ok: false, text: '', error: 'network_or_cors' };
  }
}

export async function translateWithAi(params: {
  text: string;
  sourceLang: TranslateLangCode;
  targetLang: TranslateTargetLang;
  ai?: Partial<AiSettings>;
  signal?: AbortSignal;
}): Promise<TranslateResult> {
  const input = params.text.trim();
  if (!input) {
    return { ok: true, text: '' };
  }

  const target = getTranslateLanguageOption(params.targetLang);
  const sourceInstruction =
    params.sourceLang === 'auto'
      ? `Detect the source language and translate the user's text into ${target.promptName}.`
      : `Translate the user's text from ${getTranslateLanguageOption(params.sourceLang).promptName} into ${target.promptName}.`;

  return requestChatCompletion({
    ai: params.ai,
    signal: params.signal,
    messages: [
      {
        role: 'system',
        content: `You are a precise, natural translator. ${sourceInstruction} Output ONLY the translated text without explanations, notes, or surrounding quotes. Preserve original line breaks and formatting.`,
      },
      {
        role: 'user',
        content: input,
      },
    ],
  });
}

export async function testAiConnection(ai?: Partial<AiSettings>): Promise<TranslateResult> {
  return requestChatCompletion({
    ai,
    maxTokens: 16,
    messages: [
      {
        role: 'system',
        content: 'Reply with OK only.',
      },
      {
        role: 'user',
        content: 'Ping',
      },
    ],
  });
}
