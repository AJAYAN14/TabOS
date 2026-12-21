import type { AiSettings } from '../types';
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
  function: {
    name: string;
    arguments: string;
  };
}

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: AiToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface AiChatCompletionResult {
  ok: boolean;
  text: string;
  toolCalls: AiToolCall[];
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

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }> | null;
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
      tool_calls?: RawToolCallDelta[];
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

function extractTextPiece(
  raw: string | Array<{ type?: string; text?: string }> | null | undefined
): string {
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw)) {
    return raw.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('');
  }
  return '';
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

async function prepareAiRequest(params: {
  ai?: Partial<AiSettings>;
  requestPermissionIfNeeded?: boolean;
}): Promise<
  | { ok: true; endpoint: string; model: string; headers: Record<string, string> }
  | { ok: false; error: AiErrorCode }
> {
  const endpoint = buildChatCompletionsUrl(params.ai?.baseUrl ?? '');
  const apiKey = params.ai?.apiKey?.trim() ?? '';
  const model = params.ai?.model?.trim() ?? '';

  if (!endpoint || !model) {
    return { ok: false, error: 'missing_config' };
  }
  if (!isSafeHttpLikeUrl(endpoint)) {
    return { ok: false, error: 'invalid_url' };
  }
  if (!isLocalAiEndpoint(endpoint) && !apiKey) {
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
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  return { ok: true, endpoint, model, headers };
}

async function mapHttpErrorResponse(res: Response): Promise<AiChatCompletionResult> {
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

  if (res.status === 401 || res.status === 403) {
    return { ok: false, text: '', toolCalls: [], error: 'unauthorized', detail, statusCode: res.status };
  }
  if (res.status === 429) {
    return { ok: false, text: '', toolCalls: [], error: 'rate_limited', detail, statusCode: res.status };
  }
  return { ok: false, text: '', toolCalls: [], error: 'api_error', detail, statusCode: res.status };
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
    requestPermissionIfNeeded: params.requestPermissionIfNeeded,
  });
  if (!prep.ok) {
    return { ok: false, text: '', toolCalls: [], error: prep.error };
  }

  try {
    const body: Record<string, unknown> = {
      model: prep.model,
      temperature: params.temperature ?? 0.2,
      messages: params.messages,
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
      return mapHttpErrorResponse(res);
    }

    const payload = (await res.json()) as ChatCompletionResponse;
    const msg = payload.choices?.[0]?.message;
    const text = extractTextPiece(msg?.content).trim();
    const toolCalls = normalizeToolCalls(msg?.tool_calls);

    if (!text && toolCalls.length === 0) {
      return { ok: false, text: '', toolCalls: [], error: 'empty_response' };
    }
    return { ok: true, text, toolCalls };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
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
    requestPermissionIfNeeded: params.requestPermissionIfNeeded,
  });
  if (!prep.ok) {
    return { ok: false, text: '', toolCalls: [], error: prep.error };
  }

  try {
    const body: Record<string, unknown> = {
      model: prep.model,
      temperature: params.temperature ?? 0.3,
      stream: true,
      messages: params.messages,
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
      return mapHttpErrorResponse(res);
    }

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('text/event-stream') && !res.body) {
      const payload = (await res.json()) as ChatCompletionResponse;
      const msg = payload.choices?.[0]?.message;
      const text = extractTextPiece(msg?.content).trim();
      const toolCalls = normalizeToolCalls(msg?.tool_calls);
      if (text) params.onDelta?.(text, text);
      if (!text && toolCalls.length === 0) {
        return { ok: false, text: '', toolCalls: [], error: 'empty_response' };
      }
      return { ok: true, text, toolCalls };
    }

    if (contentType.includes('application/json')) {
      const payload = (await res.json()) as ChatCompletionResponse;
      const msg = payload.choices?.[0]?.message;
      const text = extractTextPiece(msg?.content).trim();
      const toolCalls = normalizeToolCalls(msg?.tool_calls);
      if (text) params.onDelta?.(text, text);
      if (!text && toolCalls.length === 0) {
        return { ok: false, text: '', toolCalls: [], error: 'empty_response' };
      }
      return { ok: true, text, toolCalls };
    }

    const reader = res.body?.getReader();
    if (!reader) {
      return { ok: false, text: '', toolCalls: [], error: 'empty_response' };
    }

    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let fullText = '';
    const toolCallMap = new Map<number, { id: string; name: string; arguments: string }>();

    const consumeLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line || !line.startsWith('data:')) return;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') return;

      try {
        const parsed = JSON.parse(dataStr) as ChatCompletionResponse;
        const choice = parsed.choices?.[0];
        if (!choice) return;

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

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        consumeLine(line);
      }
    }

    if (buffer.trim()) {
      consumeLine(buffer);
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
    if (!trimmed && toolCalls.length === 0) {
      return { ok: false, text: '', toolCalls: [], error: 'empty_response' };
    }
    return { ok: true, text: trimmed, toolCalls };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, text: '', toolCalls: [], error: 'aborted' };
    }
    return { ok: false, text: '', toolCalls: [], error: 'network_or_cors' };
  }
}

export async function testAiConnection(
  ai?: Partial<AiSettings>
): Promise<{ ok: boolean; text: string; error?: AiErrorCode; detail?: string }> {
  const res = await requestChatCompletion({
    ai,
    maxTokens: 16,
    messages: [
      { role: 'system', content: 'Reply with OK only.' },
      { role: 'user', content: 'Ping' },
    ],
  });
  return {
    ok: res.ok,
    text: res.text,
    error: res.error,
    detail: res.detail,
  };
}
