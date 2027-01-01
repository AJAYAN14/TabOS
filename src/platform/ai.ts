import type { AiPlatformId, AiSettings } from '../types';
import { getT } from '../i18n';
import {
  BUILTIN_AI_PLATFORMS,
  inferAiPlatformFromBaseUrl,
  isAiPlatformId,
} from './aiPlatformConfig';
import { isExtensionEnv, isSafeHttpLikeUrl, requestHostOriginPermission } from './browser';

export interface AiProviderPreset {
  id: AiPlatformId;
  label: string;
  baseUrl: string;
  model: string;
  requiresKey: boolean;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = BUILTIN_AI_PLATFORMS.map((p) => ({
  id: p.id,
  label: p.labelZh,
  baseUrl: p.defaultUrl,
  model: p.models[0] ?? '',
  requiresKey: true,
}));

export type AiErrorCode =
  | 'missing_config'
  | 'invalid_url'
  | 'permission_denied'
  | 'unauthorized'
  | 'rate_limited'
  | 'network_or_cors'
  | 'api_error'
  | 'empty_response'
  | 'aborted';

export interface AiToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface AiToolCall {
  id: string;
  type: 'function';
  thoughtSignature?: string;
  function: {
    name: string;
    arguments: string;
  };
}

export interface AiImageAttachment {
  mimeType: string;
  dataBase64: string;
}

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  images?: AiImageAttachment[];
  tool_calls?: AiToolCall[];
  tool_call_id?: string;
  name?: string;
  reasoning_content?: string;
}

export interface AiTokenUsage {
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
}

export interface AiChatCompletionResult {
  ok: boolean;
  text: string;
  toolCalls: AiToolCall[];
  reasoningContent?: string;
  usage?: AiTokenUsage;
  error?: AiErrorCode;
  detail?: string;
  statusCode?: number;
}

interface RawToolCallDelta {
  index?: number;
  id?: string;
  type?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
}

interface RawUsagePayload {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_cache_hit_tokens?: number;
  cache_read_input_tokens?: number;
  prompt_tokens_details?: {
    cached_tokens?: number;
  };
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }> | null;
      reasoning_content?: string | null;
      tool_calls?: Array<{
        id?: string;
        type?: string;
        function?: {
          name?: string;
          arguments?: string;
        };
      }>;
    };
    delta?: {
      content?: string | Array<{ type?: string; text?: string }> | null;
      reasoning_content?: string | null;
      tool_calls?: RawToolCallDelta[];
    };
  }>;
  usage?: RawUsagePayload;
  error?: {
    message?: string;
  };
}

export function resolveEffectiveAiPlatform(ai?: Partial<AiSettings> | null): AiPlatformId {
  const baseUrl = (ai?.baseUrl ?? '').trim().toLowerCase();
  if (isAiPlatformId(ai?.platform)) {
    if (ai.platform === 'gemini' && baseUrl.includes('/openai')) {
      return 'custom';
    }
    return ai.platform;
  }
  return inferAiPlatformFromBaseUrl(ai?.baseUrl);
}

export function isGeminiNativeConfig(ai?: Partial<AiSettings> | null): boolean {
  return resolveEffectiveAiPlatform(ai) === 'gemini';
}

export function buildChatCompletionsUrl(baseUrl: string): string {
  const cleaned = baseUrl.trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  if (/\/chat\/completions$/i.test(cleaned)) {
    return cleaned;
  }
  return `${cleaned}/chat/completions`;
}

export function buildGeminiGenerateContentUrl(
  baseUrl: string,
  model: string,
  _apiKey: string,
  stream = false
): string {
  const cleanedBase = (baseUrl.trim() || 'https://generativelanguage.googleapis.com/v1beta').replace(
    /\/+$/,
    ''
  );
  const cleanModel = model.trim().replace(/^models\//i, '');
  if (!cleanModel) return '';
  const action = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
  return `${cleanedBase}/models/${encodeURIComponent(cleanModel)}:${action}`;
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

export type MissingAiConfigItem = 'baseUrl' | 'invalidUrl' | 'model' | 'apiKey';

export function getMissingAiConfigItems(ai?: Partial<AiSettings> | null): MissingAiConfigItem[] {
  const missing: MissingAiConfigItem[] = [];
  const gemini = isGeminiNativeConfig(ai);
  const rawBaseUrl = ai?.baseUrl?.trim() ?? '';
  const model = ai?.model?.trim() ?? '';
  const hasKey = Boolean(ai?.apiKey?.trim());

  const endpoint = gemini
    ? buildGeminiGenerateContentUrl(
        rawBaseUrl || 'https://generativelanguage.googleapis.com/v1beta',
        model || 'gemini-3.1-pro-preview',
        '',
        false
      )
    : buildChatCompletionsUrl(rawBaseUrl);

  if (!rawBaseUrl && !gemini) {
    missing.push('baseUrl');
  } else if (!endpoint || !isSafeHttpLikeUrl(endpoint)) {
    missing.push('invalidUrl');
  }

  if (!model) {
    missing.push('model');
  }

  if (
    (gemini || !endpoint || (isSafeHttpLikeUrl(endpoint) && !isLocalAiEndpoint(endpoint))) &&
    !hasKey
  ) {
    missing.push('apiKey');
  }

  return missing;
}

export function hasUsableAiConfig(ai?: Partial<AiSettings> | null): boolean {
  return getMissingAiConfigItems(ai).length === 0;
}

function extractTextPiece(
  raw: string | Array<{ type?: string; text?: string }> | null | undefined
): string {
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw)) {
    return raw.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('');
  }
  return '';
}

const STREAM_INCLUDE_USAGE_HOSTS = new Set([
  'api.openai.com',
  'api.deepseek.com',
  'api.moonshot.cn',
  'dashscope.aliyuncs.com',
  'api.xiaomimimo.com',
]);

export function supportsStreamIncludeUsage(endpoint: string): boolean {
  try {
    const hostname = new URL(endpoint).hostname.toLowerCase();
    return STREAM_INCLUDE_USAGE_HOSTS.has(hostname);
  } catch {
    return false;
  }
}

export function parseTokenUsage(raw: RawUsagePayload | undefined): AiTokenUsage | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const promptTokens =
    typeof raw.prompt_tokens === 'number' && Number.isFinite(raw.prompt_tokens)
      ? Math.max(0, Math.round(raw.prompt_tokens))
      : 0;
  const completionTokens =
    typeof raw.completion_tokens === 'number' && Number.isFinite(raw.completion_tokens)
      ? Math.max(0, Math.round(raw.completion_tokens))
      : 0;
  const rawCached =
    raw.prompt_tokens_details?.cached_tokens ??
    raw.prompt_cache_hit_tokens ??
    raw.cache_read_input_tokens ??
    0;
  const cachedTokens =
    typeof rawCached === 'number' && Number.isFinite(rawCached)
      ? Math.max(0, Math.min(promptTokens || rawCached, Math.round(rawCached)))
      : 0;

  if (promptTokens === 0 && completionTokens === 0 && cachedTokens === 0) {
    return undefined;
  }
  return { promptTokens, completionTokens, cachedTokens };
}

function normalizeToolCalls(
  rawList:
    | Array<{
        id?: string;
        type?: string;
        function?: { name?: string; arguments?: string };
      }>
    | undefined
): AiToolCall[] {
  if (!Array.isArray(rawList)) return [];
  const out: AiToolCall[] = [];
  for (let i = 0; i < rawList.length; i += 1) {
    const item = rawList[i];
    const name = item?.function?.name?.trim();
    if (!name) continue;
    out.push({
      id: item?.id?.trim() || `call_${Date.now()}_${i}`,
      type: 'function',
      function: {
        name,
        arguments: typeof item?.function?.arguments === 'string' ? item.function.arguments : '{}',
      },
    });
  }
  return out;
}

interface GeminiPart {
  text?: string;
  thoughtSignature?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
  functionCall?: {
    name?: string;
    args?: Record<string, unknown>;
  };
  functionResponse?: {
    name: string;
    response: Record<string, unknown>;
  };
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  cachedContentTokenCount?: number;
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[];
    };
  }>;
  usageMetadata?: GeminiUsageMetadata;
  error?: {
    message?: string;
    code?: number;
    status?: string;
  };
}

export function parseGeminiUsage(
  raw: GeminiUsageMetadata | undefined
): AiTokenUsage | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const promptTokens =
    typeof raw.promptTokenCount === 'number' && Number.isFinite(raw.promptTokenCount)
      ? Math.max(0, Math.round(raw.promptTokenCount))
      : 0;
  const completionTokens =
    typeof raw.candidatesTokenCount === 'number' && Number.isFinite(raw.candidatesTokenCount)
      ? Math.max(0, Math.round(raw.candidatesTokenCount))
      : 0;
  const rawCached = raw.cachedContentTokenCount ?? 0;
  const cachedTokens =
    typeof rawCached === 'number' && Number.isFinite(rawCached)
      ? Math.max(0, Math.min(promptTokens || rawCached, Math.round(rawCached)))
      : 0;

  if (promptTokens === 0 && completionTokens === 0 && cachedTokens === 0) {
    return undefined;
  }
  return { promptTokens, completionTokens, cachedTokens };
}

const GEMINI_SCHEMA_TYPES = new Set([
  'STRING',
  'NUMBER',
  'INTEGER',
  'BOOLEAN',
  'ARRAY',
  'OBJECT',
]);

function normalizeGeminiSchemaNode(schema: unknown): Record<string, unknown> {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return {};
  }
  const input = schema as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  let nullable = input.nullable === true;
  let resolvedType: string | undefined;

  if (typeof input.type === 'string') {
    const upper = input.type.toUpperCase();
    if (upper === 'NULL') {
      nullable = true;
    } else if (GEMINI_SCHEMA_TYPES.has(upper)) {
      resolvedType = upper;
    }
  } else if (Array.isArray(input.type)) {
    const rawTypes = input.type
      .filter((t): t is string => typeof t === 'string')
      .map((t) => t.toUpperCase());
    if (rawTypes.includes('NULL')) {
      nullable = true;
    }
    const firstValid = rawTypes.find((t) => t !== 'NULL' && GEMINI_SCHEMA_TYPES.has(t));
    if (firstValid) {
      resolvedType = firstValid;
    }
  }

  let description = typeof input.description === 'string' ? input.description : undefined;

  for (const [key, value] of Object.entries(input)) {
    if (
      key === 'additionalProperties' ||
      key === '$schema' ||
      key === 'default' ||
      key === 'type' ||
      key === 'nullable' ||
      key === 'description' ||
      key === 'enum'
    ) {
      continue;
    }
    if (key === 'properties' && value && typeof value === 'object' && !Array.isArray(value)) {
      const nextProps: Record<string, unknown> = {};
      for (const [propName, propSchema] of Object.entries(value as Record<string, unknown>)) {
        nextProps[propName] = normalizeGeminiSchemaNode(propSchema);
      }
      out.properties = nextProps;
      continue;
    }
    if (key === 'items') {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        out.items = normalizeGeminiSchemaNode(value);
      }
      continue;
    }
    out[key] = value;
  }

  if (Array.isArray(input.enum)) {
    const hasNull = input.enum.some((v) => v === null);
    if (hasNull) {
      nullable = true;
    }
    const nonNullValues = input.enum.filter((v) => v !== null);
    const allStrings =
      nonNullValues.length > 0 && nonNullValues.every((v) => typeof v === 'string');
    if (allStrings && (!resolvedType || resolvedType === 'STRING')) {
      resolvedType = 'STRING';
      out.enum = nonNullValues;
    } else if (nonNullValues.length > 0) {
      const hint = `（可选值：${nonNullValues.map(String).join(' / ')}）`;
      description = description ? `${description}${hint}` : hint;
    }
  }

  if (resolvedType) {
    out.type = resolvedType;
  }
  if (nullable) {
    out.nullable = true;
  }
  if (description !== undefined) {
    out.description = description;
  }

  return out;
}

function sanitizeSchemaForGemini(schema: unknown): Record<string, unknown> {
  return normalizeGeminiSchemaNode(schema);
}

function safeParseJsonObject(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed };
  } catch {
    return { raw };
  }
}

export function buildGeminiRequestBody(params: {
  model: string;
  messages: AiChatMessage[];
  tools?: AiToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  disableThinking?: boolean;
}): Record<string, unknown> {
  const systemTexts: string[] = [];
  const contents: GeminiContent[] = [];
  const toolCallIdToName = new Map<string, string>();

  const pushContent = (role: 'user' | 'model', parts: GeminiPart[]) => {
    if (parts.length === 0) return;
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts.push(...parts);
    } else {
      contents.push({ role, parts });
    }
  };

  for (const msg of params.messages) {
    if (msg.role === 'system') {
      if (msg.content && msg.content.trim()) {
        systemTexts.push(msg.content.trim());
      }
      continue;
    }

    if (msg.role === 'user') {
      const parts: GeminiPart[] = [];
      if (msg.content != null && msg.content !== '') {
        parts.push({ text: msg.content });
      }
      if (Array.isArray(msg.images)) {
        for (const img of msg.images) {
          if (img.dataBase64) {
            parts.push({
              inlineData: {
                mimeType: img.mimeType || 'image/png',
                data: img.dataBase64,
              },
            });
          }
        }
      }
      pushContent('user', parts);
      continue;
    }

    if (msg.role === 'assistant') {
      const parts: GeminiPart[] = [];
      if (msg.content && msg.content.length > 0) {
        parts.push({ text: msg.content });
      }
      if (Array.isArray(msg.tool_calls)) {
        for (const tc of msg.tool_calls) {
          const fnName = tc.function?.name?.trim();
          if (!fnName) continue;
          if (tc.id) {
            toolCallIdToName.set(tc.id, fnName);
          }
          parts.push({
            ...(tc.thoughtSignature ? { thoughtSignature: tc.thoughtSignature } : {}),
            functionCall: {
              name: fnName,
              args: safeParseJsonObject(tc.function.arguments),
            },
          });
        }
      }
      pushContent('model', parts);
      continue;
    }

    if (msg.role === 'tool') {
      const fnName =
        msg.name?.trim() ||
        (msg.tool_call_id ? toolCallIdToName.get(msg.tool_call_id) : undefined) ||
        'tool_result';
      const parsed = safeParseJsonObject(msg.content ?? '{}');
      pushContent('user', [
        {
          functionResponse: {
            name: fnName,
            response: parsed,
          },
        },
      ]);
    }
  }

  if (contents.length === 0) {
    contents.push({ role: 'user', parts: [{ text: 'Hello' }] });
  }

  const generationConfig: Record<string, unknown> = {
    temperature: params.temperature ?? 0.7,
    topP: 0.95,
  };
  if (params.maxTokens) {
    generationConfig.maxOutputTokens = params.maxTokens;
  }
  const cleanModel = params.model.trim().toLowerCase().replace(/^models\//, '');
  if (
    !params.disableThinking &&
    (cleanModel.includes('gemini-3') || cleanModel.includes('gemini-4')) &&
    (!params.maxTokens || params.maxTokens > 64)
  ) {
    generationConfig.thinkingConfig = { thinkingLevel: 'low' };
  }

  const body: Record<string, unknown> = {
    contents,
    generationConfig,
  };

  if (systemTexts.length > 0) {
    body.systemInstruction = {
      parts: [{ text: systemTexts.join('\n\n') }],
    };
  }

  if (params.tools && params.tools.length > 0) {
    body.tools = [
      {
        functionDeclarations: params.tools.map((t) => ({
          name: t.function.name,
          description: t.function.description,
          parameters: sanitizeSchemaForGemini(t.function.parameters),
        })),
      },
    ];
  }

  return body;
}

function extractGeminiResponsePayload(payload: GeminiGenerateContentResponse): {
  text: string;
  toolCalls: AiToolCall[];
  usage?: AiTokenUsage;
} {
  const parts = payload.candidates?.[0]?.content?.parts ?? [];
  let text = '';
  const toolCalls: AiToolCall[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (typeof part.text === 'string') {
      text += part.text;
    }
    if (part.functionCall?.name?.trim()) {
      toolCalls.push({
        id: `gemini_call_${Date.now()}_${i}`,
        type: 'function',
        ...(typeof part.thoughtSignature === 'string' && part.thoughtSignature
          ? { thoughtSignature: part.thoughtSignature }
          : {}),
        function: {
          name: part.functionCall.name.trim(),
          arguments: JSON.stringify(part.functionCall.args ?? {}),
        },
      });
    }
  }
  return {
    text,
    toolCalls,
    usage: parseGeminiUsage(payload.usageMetadata),
  };
}

async function prepareAiRequest(params: {
  ai?: Partial<AiSettings>;
  stream?: boolean;
  requestPermissionIfNeeded?: boolean;
}): Promise<
  | {
      ok: true;
      isGemini: boolean;
      endpoint: string;
      model: string;
      headers: Record<string, string>;
    }
  | { ok: false; error: AiErrorCode }
> {
  const isGemini = isGeminiNativeConfig(params.ai);
  const apiKey = params.ai?.apiKey?.trim() ?? '';
  const model = params.ai?.model?.trim() ?? '';
  const endpoint = isGemini
    ? buildGeminiGenerateContentUrl(
        params.ai?.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta',
        model,
        apiKey,
        Boolean(params.stream)
      )
    : buildChatCompletionsUrl(params.ai?.baseUrl ?? '');

  if (!endpoint || !model) {
    return { ok: false, error: 'missing_config' };
  }
  if (!isSafeHttpLikeUrl(endpoint)) {
    return { ok: false, error: 'invalid_url' };
  }
  if (!isLocalAiEndpoint(endpoint)) {
    try {
      if (new URL(endpoint).protocol !== 'https:') {
        return { ok: false, error: 'invalid_url' };
      }
    } catch {
      return { ok: false, error: 'invalid_url' };
    }
  }
  if ((isGemini || !isLocalAiEndpoint(endpoint)) && !apiKey) {
    return { ok: false, error: 'missing_config' };
  }

  if (params.requestPermissionIfNeeded !== false && isExtensionEnv()) {
    const granted = await requestHostOriginPermission(endpoint);
    if (!granted) {
      return { ok: false, error: 'permission_denied' };
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (isGemini) {
    headers['x-goog-api-key'] = apiKey;
  } else if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  return { ok: true, isGemini, endpoint, model, headers };
}

async function mapHttpErrorResponse(
  res: Response,
  isGemini = false
): Promise<AiChatCompletionResult> {
  let detail = `HTTP ${res.status}`;
  try {
    const text = await res.text();
    if (text) {
      try {
        const errBody = JSON.parse(text) as ChatCompletionResponse;
        if (errBody.error?.message) {
          detail = errBody.error.message;
        }
      } catch {
        detail = text.slice(0, 240);
      }
    }
  } catch {
    // 忽略响应体读取失败
  }

  if (isGemini && res.status === 404) {
    detail = `${getT().aiErrorGemini404}${detail ? ` ${detail}` : ''}`;
  }

  if (res.status === 401 || res.status === 403) {
    return {
      ok: false,
      text: '',
      toolCalls: [],
      error: 'unauthorized',
      detail,
      statusCode: res.status,
    };
  }
  if (res.status === 429) {
    return {
      ok: false,
      text: '',
      toolCalls: [],
      error: 'rate_limited',
      detail,
      statusCode: res.status,
    };
  }
  return {
    ok: false,
    text: '',
    toolCalls: [],
    error: 'api_error',
    detail,
    statusCode: res.status,
  };
}

/**
 * 判断服务端错误是否可能由不支持 tools / function calling 引起，便于调用方自动降级为 JSON 提示词模式。
 */
export function isLikelyToolUnsupportedError(res: AiChatCompletionResult): boolean {
  if (res.ok) return false;
  if (res.error !== 'api_error') return false;
  if (res.statusCode !== 400 && res.statusCode !== 404 && res.statusCode !== 422 && res.statusCode !== 501) {
    return false;
  }
  const msg = (res.detail ?? '').toLowerCase();
  if (!msg) return res.statusCode === 400 || res.statusCode === 422;
  return (
    msg.includes('tool') ||
    msg.includes('function') ||
    msg.includes('does not support') ||
    msg.includes('unsupported') ||
    msg.includes('not supported') ||
    msg.includes('unknown field') ||
    msg.includes('invalid parameter') ||
    res.statusCode === 422
  );
}

export function formatOpenAiMessages(messages: AiChatMessage[]): Array<Record<string, unknown>> {
  return messages.map((msg) => {
    const cleanToolCalls = Array.isArray(msg.tool_calls)
      ? msg.tool_calls.map(({ thoughtSignature: _sig, ...tc }) => tc)
      : undefined;
    if (msg.role === 'user' && Array.isArray(msg.images) && msg.images.length > 0) {
      const contentParts: Array<Record<string, unknown>> = [];
      if (msg.content != null && msg.content !== '') {
        contentParts.push({ type: 'text', text: msg.content });
      }
      for (const img of msg.images) {
        if (!img.dataBase64) continue;
        contentParts.push({
          type: 'image_url',
          image_url: {
            url: `data:${img.mimeType || 'image/png'};base64,${img.dataBase64}`,
          },
        });
      }
      return {
        role: 'user',
        content: contentParts,
      };
    }
    const { images: _images, ...rest } = msg;
    return {
      ...rest,
      ...(cleanToolCalls ? { tool_calls: cleanToolCalls } : {}),
    } as unknown as Record<string, unknown>;
  });
}

export async function requestChatCompletion(params: {
  ai?: Partial<AiSettings>;
  messages: AiChatMessage[];
  tools?: AiToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  requestPermissionIfNeeded?: boolean;
}): Promise<AiChatCompletionResult> {
  const prep = await prepareAiRequest({
    ai: params.ai,
    stream: false,
    requestPermissionIfNeeded: params.requestPermissionIfNeeded,
  });
  if (!prep.ok) {
    return { ok: false, text: '', toolCalls: [], error: prep.error };
  }

  try {
    if (prep.isGemini) {
      const body = buildGeminiRequestBody({
        model: prep.model,
        messages: params.messages,
        tools: params.tools,
        temperature: params.temperature ?? 0.2,
        maxTokens: params.maxTokens,
      });

      const res = await fetch(prep.endpoint, {
        method: 'POST',
        headers: prep.headers,
        signal: params.signal,
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        return mapHttpErrorResponse(res, true);
      }

      const payload = (await res.json()) as GeminiGenerateContentResponse;
      const { text, toolCalls, usage } = extractGeminiResponsePayload(payload);
      const trimmed = text.trim();

      if (!trimmed && toolCalls.length === 0) {
        return { ok: false, text: '', toolCalls: [], usage, error: 'empty_response' };
      }
      return { ok: true, text: trimmed, toolCalls, usage };
    }

    const body: Record<string, unknown> = {
      model: prep.model,
      temperature: params.temperature ?? 0.2,
      messages: formatOpenAiMessages(params.messages),
    };
    if (params.maxTokens) body.max_tokens = params.maxTokens;
    if (params.tools && params.tools.length > 0) {
      body.tools = params.tools;
      body.tool_choice = 'auto';
    }

    const res = await fetch(prep.endpoint, {
      method: 'POST',
      headers: prep.headers,
      signal: params.signal,
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      return mapHttpErrorResponse(res, false);
    }

    const payload = (await res.json()) as ChatCompletionResponse;
    const msg = payload.choices?.[0]?.message;
    const text = extractTextPiece(msg?.content).trim();
    const reasoningContent =
      typeof msg?.reasoning_content === 'string' ? msg.reasoning_content : undefined;
    const toolCalls = normalizeToolCalls(msg?.tool_calls);
    const usage = parseTokenUsage(payload.usage);

    if (!text && toolCalls.length === 0) {
      return {
        ok: false,
        text: '',
        toolCalls: [],
        reasoningContent,
        usage,
        error: 'empty_response',
      };
    }
    return { ok: true, text, toolCalls, reasoningContent, usage };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, text: '', toolCalls: [], error: 'aborted' };
    }
    return { ok: false, text: '', toolCalls: [], error: 'network_or_cors' };
  }
}

/**
 * 发起流式对话请求（SSE），同时兼容非流式 JSON 响应体，并增量组装 tool_calls。
 */
export async function streamChatCompletion(params: {
  ai?: Partial<AiSettings>;
  messages: AiChatMessage[];
  tools?: AiToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  onDelta?: (deltaText: string, fullText: string) => void;
  requestPermissionIfNeeded?: boolean;
}): Promise<AiChatCompletionResult> {
  const prep = await prepareAiRequest({
    ai: params.ai,
    stream: true,
    requestPermissionIfNeeded: params.requestPermissionIfNeeded,
  });
  if (!prep.ok) {
    return { ok: false, text: '', toolCalls: [], error: prep.error };
  }

  try {
    if (prep.isGemini) {
      const body = buildGeminiRequestBody({
        model: prep.model,
        messages: params.messages,
        tools: params.tools,
        temperature: params.temperature ?? 0.3,
        maxTokens: params.maxTokens,
      });

      const res = await fetch(prep.endpoint, {
        method: 'POST',
        headers: prep.headers,
        signal: params.signal,
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        return mapHttpErrorResponse(res, true);
      }

      const contentType = res.headers.get('content-type') ?? '';
      if (contentType.includes('application/json') || (!contentType.includes('text/event-stream') && !res.body)) {
        const payload = (await res.json()) as GeminiGenerateContentResponse;
        const { text, toolCalls, usage } = extractGeminiResponsePayload(payload);
        const trimmed = text.trim();
        if (trimmed) params.onDelta?.(trimmed, trimmed);
        if (!trimmed && toolCalls.length === 0) {
          return { ok: false, text: '', toolCalls: [], usage, error: 'empty_response' };
        }
        return { ok: true, text: trimmed, toolCalls, usage };
      }

      const reader = res.body?.getReader();
      if (!reader) {
        return { ok: false, text: '', toolCalls: [], error: 'empty_response' };
      }

      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let fullText = '';
      let streamErrorDetail: string | undefined;
      let usage: AiTokenUsage | undefined;
      const toolCalls: AiToolCall[] = [];

      const consumeGeminiData = (dataStr: string) => {
        if (!dataStr || dataStr === '[DONE]') return;
        try {
          const parsed = JSON.parse(dataStr) as GeminiGenerateContentResponse & {
            error?: { message?: string };
          };
          if (parsed.error?.message) {
            streamErrorDetail = parsed.error.message;
            return;
          }
          const extracted = extractGeminiResponsePayload(parsed);
          if (extracted.usage) {
            usage = extracted.usage;
          }
          if (extracted.text) {
            fullText += extracted.text;
            params.onDelta?.(extracted.text, fullText);
          }
          if (extracted.toolCalls.length > 0) {
            toolCalls.push(...extracted.toolCalls);
          }
        } catch {
          // 忽略非标准 SSE 心跳行或半截 JSON
        }
      };

      const consumeGeminiEvent = (block: string) => {
        const dataLines: string[] = [];
        for (const rawLine of block.split(/\r?\n/)) {
          const line = rawLine.trim();
          if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trim());
          }
        }
        if (dataLines.length === 0) return;
        if (dataLines.length === 1) {
          consumeGeminiData(dataLines[0]);
          return;
        }
        const joined = dataLines.join('\n');
        try {
          JSON.parse(joined);
          consumeGeminiData(joined);
        } catch {
          for (const d of dataLines) {
            consumeGeminiData(d);
          }
        }
      };

      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split(/\r?\n\r?\n/);
          buffer = blocks.pop() ?? '';
          for (const block of blocks) {
            consumeGeminiEvent(block);
          }
        }
        if (buffer.trim()) {
          consumeGeminiEvent(buffer);
        }
      } finally {
        reader.releaseLock();
      }

      if (streamErrorDetail && !fullText.trim() && toolCalls.length === 0) {
        return {
          ok: false,
          text: '',
          toolCalls: [],
          usage,
          error: 'api_error',
          detail: streamErrorDetail,
        };
      }

      const trimmed = fullText.trim();
      if (!trimmed && toolCalls.length === 0) {
        return { ok: false, text: '', toolCalls: [], usage, error: 'empty_response' };
      }
      return { ok: true, text: trimmed, toolCalls, usage };
    }

    const body: Record<string, unknown> = {
      model: prep.model,
      temperature: params.temperature ?? 0.3,
      stream: true,
      messages: formatOpenAiMessages(params.messages),
    };
    if (supportsStreamIncludeUsage(prep.endpoint)) {
      body.stream_options = { include_usage: true };
    }
    if (params.maxTokens) body.max_tokens = params.maxTokens;
    if (params.tools && params.tools.length > 0) {
      body.tools = params.tools;
      body.tool_choice = 'auto';
    }

    const res = await fetch(prep.endpoint, {
      method: 'POST',
      headers: prep.headers,
      signal: params.signal,
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      return mapHttpErrorResponse(res, false);
    }

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('text/event-stream') && !res.body) {
      const payload = (await res.json()) as ChatCompletionResponse;
      const msg = payload.choices?.[0]?.message;
      const text = extractTextPiece(msg?.content).trim();
      const reasoningContent =
        typeof msg?.reasoning_content === 'string' ? msg.reasoning_content : undefined;
      const toolCalls = normalizeToolCalls(msg?.tool_calls);
      const usage = parseTokenUsage(payload.usage);
      if (text) params.onDelta?.(text, text);
      if (!text && toolCalls.length === 0) {
        return {
          ok: false,
          text: '',
          toolCalls: [],
          reasoningContent,
          usage,
          error: 'empty_response',
        };
      }
      return { ok: true, text, toolCalls, reasoningContent, usage };
    }

    if (contentType.includes('application/json')) {
      const payload = (await res.json()) as ChatCompletionResponse;
      const msg = payload.choices?.[0]?.message;
      const text = extractTextPiece(msg?.content).trim();
      const reasoningContent =
        typeof msg?.reasoning_content === 'string' ? msg.reasoning_content : undefined;
      const toolCalls = normalizeToolCalls(msg?.tool_calls);
      const usage = parseTokenUsage(payload.usage);
      if (text) params.onDelta?.(text, text);
      if (!text && toolCalls.length === 0) {
        return {
          ok: false,
          text: '',
          toolCalls: [],
          reasoningContent,
          usage,
          error: 'empty_response',
        };
      }
      return { ok: true, text, toolCalls, reasoningContent, usage };
    }

    const reader = res.body?.getReader();
    if (!reader) {
      return { ok: false, text: '', toolCalls: [], error: 'empty_response' };
    }

    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let fullText = '';
    let reasoningContent = '';
    let hasReasoningContent = false;
    let streamErrorDetail: string | undefined;
    let usage: AiTokenUsage | undefined;
    const toolCallMap = new Map<number, { id: string; name: string; arguments: string }>();

    const consumeData = (dataStr: string) => {
      if (!dataStr || dataStr === '[DONE]') return;

      try {
        const parsed = JSON.parse(dataStr) as ChatCompletionResponse & {
          error?: { message?: string };
        };
        if (parsed.error?.message) {
          streamErrorDetail = parsed.error.message;
          return;
        }
        const parsedUsage = parseTokenUsage(parsed.usage);
        if (parsedUsage) {
          usage = parsedUsage;
        }
        const choice = parsed.choices?.[0];
        if (!choice) return;

        const deltaReasoning = choice.delta?.reasoning_content ?? choice.message?.reasoning_content;
        if (typeof deltaReasoning === 'string') {
          hasReasoningContent = true;
          reasoningContent += deltaReasoning;
        }

        const deltaContent = extractTextPiece(choice.delta?.content ?? choice.message?.content);
        if (deltaContent) {
          fullText += deltaContent;
          params.onDelta?.(deltaContent, fullText);
        }

        const deltaTools = choice.delta?.tool_calls;
        if (Array.isArray(deltaTools)) {
          for (let i = 0; i < deltaTools.length; i += 1) {
            const tc = deltaTools[i];
            const idx = typeof tc.index === 'number' ? tc.index : i;
            const prev = toolCallMap.get(idx) ?? {
              id: tc.id || `call_${Date.now()}_${idx}`,
              name: '',
              arguments: '',
            };
            if (tc.id) prev.id = tc.id;
            if (tc.function?.name) prev.name += tc.function.name;
            if (tc.function?.arguments) prev.arguments += tc.function.arguments;
            toolCallMap.set(idx, prev);
          }
        }
      } catch {
        // 忽略非标准 SSE 心跳行或半截 JSON
      }
    };

    const consumeEvent = (block: string) => {
      const dataLines: string[] = [];
      for (const rawLine of block.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length === 0) return;
      if (dataLines.length === 1) {
        consumeData(dataLines[0]);
        return;
      }
      const joined = dataLines.join('\n');
      try {
        JSON.parse(joined);
        consumeData(joined);
      } catch {
        for (const d of dataLines) {
          consumeData(d);
        }
      }
    };

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() ?? '';
        for (const block of blocks) {
          consumeEvent(block);
        }
      }

      if (buffer.trim()) {
        consumeEvent(buffer);
      }
    } finally {
      reader.releaseLock();
    }

    if (streamErrorDetail && !fullText.trim() && toolCallMap.size === 0) {
      return {
        ok: false,
        text: '',
        toolCalls: [],
        reasoningContent: hasReasoningContent ? reasoningContent : undefined,
        usage,
        error: 'api_error',
        detail: streamErrorDetail,
      };
    }

    const toolCalls: AiToolCall[] = Array.from(toolCallMap.entries())
      .sort(([a], [b]) => a - b)
      .filter(([, item]) => Boolean(item.name.trim()))
      .map(([, item]) => ({
        id: item.id,
        type: 'function',
        function: {
          name: item.name.trim(),
          arguments: item.arguments || '{}',
        },
      }));

    const trimmed = fullText.trim();
    const resolvedReasoning = hasReasoningContent ? reasoningContent : undefined;
    if (!trimmed && toolCalls.length === 0) {
      return {
        ok: false,
        text: '',
        toolCalls: [],
        reasoningContent: resolvedReasoning,
        usage,
        error: 'empty_response',
      };
    }
    return { ok: true, text: trimmed, toolCalls, reasoningContent: resolvedReasoning, usage };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, text: '', toolCalls: [], error: 'aborted' };
    }
    return { ok: false, text: '', toolCalls: [], error: 'network_or_cors' };
  }
}

// 16x16 solid white PNG used for lightweight multimodal vision capability probing.
const VISION_PROBE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGP4TyJgGNUwqmH4agAAr639H708R/EAAAAASUVORK5CYII=';

export function isLikelyVisionUnsupportedError(res: {
  ok: boolean;
  error?: AiErrorCode;
  statusCode?: number;
  detail?: string;
}): boolean {
  if (res.ok) return false;
  if (res.error !== 'api_error') return false;
  if (res.statusCode !== 400 && res.statusCode !== 404 && res.statusCode !== 415 && res.statusCode !== 422) {
    return false;
  }
  const msg = (res.detail ?? '').toLowerCase();
  if (!msg) return res.statusCode === 415;
  const mentionsVisionTarget =
    msg.includes('image') ||
    msg.includes('vision') ||
    msg.includes('multimodal') ||
    msg.includes('inline_data') ||
    msg.includes('inlinedata') ||
    msg.includes('image_url');
  if (!mentionsVisionTarget) return false;
  if (res.statusCode === 415) return true;
  return (
    msg.includes('not support') ||
    msg.includes('does not support') ||
    msg.includes('unsupported') ||
    msg.includes('cannot read') ||
    msg.includes('cannot process') ||
    msg.includes('invalid content type') ||
    msg.includes('invalid part') ||
    msg.includes('unknown field') ||
    msg.includes('invalid_argument') ||
    msg.includes('not allowed') ||
    msg.includes('only text') ||
    msg.includes('text only') ||
    msg.includes('text-only')
  );
}

export async function testAiConnection(
  ai?: Partial<AiSettings>,
  timeoutMs = 15_000,
  options?: { probeVision?: boolean }
): Promise<{
  ok: boolean;
  text: string;
  supportsVision?: boolean;
  error?: AiErrorCode;
  detail?: string;
}> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const res = await requestChatCompletion({
      ai,
      maxTokens: 64,
      signal: controller.signal,
      messages: [
        { role: 'system', content: 'Reply with OK only.' },
        { role: 'user', content: 'Ping' },
      ],
    });
    if (timedOut) {
      return {
        ok: false,
        text: '',
        error: 'network_or_cors',
        detail: getT().aiErrorRequestTimeout.replace(
          '{seconds}',
          String(Math.round(timeoutMs / 1000))
        ),
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        text: res.text,
        error: res.error,
        detail: res.detail,
      };
    }

    let supportsVision: boolean | undefined;
    if (options?.probeVision) {
      try {
        const visionRes = await requestChatCompletion({
          ai,
          maxTokens: 64,
          signal: controller.signal,
          messages: [
            { role: 'system', content: 'Reply with OK only.' },
            {
              role: 'user',
              content: 'Ping',
              images: [{ mimeType: 'image/png', dataBase64: VISION_PROBE_PNG_BASE64 }],
            },
          ],
        });
        if (visionRes.ok) {
          supportsVision = true;
        } else if (isLikelyVisionUnsupportedError(visionRes)) {
          supportsVision = false;
        }
      } catch {
        supportsVision = undefined;
      }
    }

    return {
      ok: true,
      text: res.text,
      supportsVision,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function generateAiSessionTitle(params: {
  ai?: Partial<AiSettings>;
  userMessage: string;
  assistantReply: string;
  lang?: string;
  timeoutMs?: number;
}): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, params.timeoutMs ?? 8_000);

  const isEn = params.lang?.toLowerCase().startsWith('en');
  const systemPrompt = isEn
    ? 'Summarize the conversation into a concise title (3-6 words). Return ONLY the title, no quotes, no trailing punctuation, no explanations.'
    : '请根据以下对话内容总结一个简短标题（4到10个字）。只返回标题本身，不要引号、不要句号、不要任何解释。';

  const snippet = [
    `User: ${params.userMessage.trim().slice(0, 300)}`,
    `Assistant: ${params.assistantReply.trim().slice(0, 400)}`,
  ].join('\n');

  try {
    const res = await requestChatCompletion({
      ai: params.ai,
      temperature: 0.2,
      maxTokens: 24,
      signal: controller.signal,
      requestPermissionIfNeeded: false,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: snippet },
      ],
    });
    if (!res.ok) return null;
    const cleaned = res.text
      .split(/\r?\n/)[0]
      ?.trim()
      .replace(/^["'“”‘’《》【】「」]+|["'“”‘’《》【】「」。，,.!！?？：:;；]+$/g, '')
      .trim();
    if (!cleaned) return null;
    return cleaned.length > 22 ? `${cleaned.slice(0, 22)}…` : cleaned;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const AI_PET_SELF_NAME_MAX_LENGTH = 12;

const PET_COLOR_LABELS: Record<string, { zh: string; en: string }> = {
  '#ff3b30': { zh: '纯红色', en: 'bright red' },
  '#ff9500': { zh: '暖橙色', en: 'warm orange' },
  '#ffcc00': { zh: '明亮黄色', en: 'sunny yellow' },
  '#34c759': { zh: '清新生机绿', en: 'fresh green' },
  '#007aff': { zh: '晴空蓝色', en: 'sky blue' },
  '#af52de': { zh: '梦幻紫色', en: 'dreamy purple' },
};

function describePetColor(hex: string | undefined, isEn: boolean): string {
  const normalized = (hex ?? '#ff3b30').trim().toLowerCase();
  const preset = PET_COLOR_LABELS[normalized];
  if (preset) {
    return isEn ? `${preset.en} (${normalized})` : `${preset.zh}（${normalized}）`;
  }
  return normalized;
}

function cleanGeneratedPetName(raw: string): string {
  const firstLine = raw.split(/\r?\n/)[0] ?? '';
  const stripped = firstLine
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .replace(/^(?:名字[：:]|我叫|叫我|叫|name[:\s]+)\s*/i, '')
    .replace(/^["'“”‘’《》【】「」『』`*\s]+|["'“”‘’《》【】「」『』`*。，,.!！?？：:;；~～\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return '';
  return Array.from(stripped).slice(0, AI_PET_SELF_NAME_MAX_LENGTH).join('');
}

export async function generateAiPetSelfName(params: {
  ai?: Partial<AiSettings>;
  color?: string;
  userCallName?: string;
  avoidNames?: string[];
  lang?: string;
  timeoutMs?: number;
}): Promise<{
  ok: boolean;
  name: string;
  error?: AiErrorCode;
  detail?: string;
}> {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutMs = params.timeoutMs ?? 12_000;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const isEn = params.lang?.toLowerCase().startsWith('en') ?? false;
  const colorDesc = describePetColor(params.color, isEn);
  const userName = (params.userCallName ?? '').trim();
  const avoidList = Array.from(
    new Set((params.avoidNames ?? []).map((n) => n.trim()).filter(Boolean))
  ).slice(-12);

  const systemPrompt = isEn
    ? [
        'You are a round, bouncy desktop companion and AI assistant living on the user\'s browser new tab page.',
        'You keep the user company and help with calendars, todos, notes, and habits. Your personality is warm, lively, and a little playful.',
        '',
        'Pick a name for yourself.',
        '',
        'Rules:',
        '1. Keep it short (1 word, or at most 12 characters total), catchy, and easy to say.',
        '2. Give it personality—maybe inspired by your color, round shape, or vibe—and avoid generic names like "Assistant", "AI", "Helper", "Buddy", or "Bot".',
        '3. Return ONLY the name itself: no quotes, no punctuation, no explanation, no extra text.',
      ].join('\n')
    : [
        '你是住在用户浏览器新标签页里的一颗圆滚滚的桌面小宠物兼 AI 助手。',
        '平时你会陪用户聊天、提醒日程、整理待办、记录便签和打卡习惯，性格活泼、亲切、有点小机灵。',
        '',
        '现在请你自己给自己取一个名字。',
        '',
        '要求：',
        '1. 长度控制在 2～6 个字，好记、顺口、适合日常喊。',
        '2. 风格可以是可爱、灵动、带点个性，但尽量有记忆点，避免过于平庸的名字（如“小助手”“AI助手”“智能管家”“宝宝”“团子”“球球”）。',
        '3. 结合你的外观颜色或球形形象来起名会更有意思。',
        '4. 只返回名字本身：不要引号、不要标点、不要解释、不要换行、不要附加前后缀。',
      ].join('\n');

  const userLines = isEn
    ? [
        'About you right now:',
        `- Appearance color: ${colorDesc}`,
        `- What you call the user: ${userName || 'no nickname yet'}`,
        ...(avoidList.length > 0 ? [`- Avoid repeating these names: ${avoidList.join(', ')}`] : []),
        '',
        'Choose a name you really like for yourself.',
      ]
    : [
        '关于你现在的信息：',
        `- 你的外观颜色：${colorDesc}`,
        `- 你怎么称呼用户：${userName || '还没有特别称呼，平时叫「你」'}`,
        ...(avoidList.length > 0 ? [`- 避免和这些名字重复：${avoidList.join('、')}`] : []),
        '',
        '请立刻给自己取一个你喜欢的名字。',
      ];

  try {
    const res = await requestChatCompletion({
      ai: params.ai,
      temperature: 0.95,
      maxTokens: 64,
      signal: controller.signal,
      requestPermissionIfNeeded: true,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userLines.join('\n') },
      ],
    });
    if (timedOut) {
      return {
        ok: false,
        name: '',
        error: 'network_or_cors',
        detail: isEn
          ? `Request timed out (>${Math.round(timeoutMs / 1000)}s)`
          : `请求超时（>${Math.round(timeoutMs / 1000)}s）`,
      };
    }
    if (!res.ok) {
      return { ok: false, name: '', error: res.error, detail: res.detail };
    }
    const name = cleanGeneratedPetName(res.text);
    if (!name) {
      return { ok: false, name: '', error: 'empty_response' };
    }
    return { ok: true, name };
  } catch {
    return {
      ok: false,
      name: '',
      error: timedOut ? 'network_or_cors' : 'aborted',
    };
  } finally {
    clearTimeout(timer);
  }
}
