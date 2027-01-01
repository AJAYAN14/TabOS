import { describe, expect, it, vi } from 'vitest';
import {
  AI_PROVIDER_PRESETS,
  buildGeminiGenerateContentUrl,
  buildGeminiRequestBody,
  formatOpenAiMessages,
  generateAiPetSelfName,
  isGeminiNativeConfig,
  isLikelyVisionUnsupportedError,
  parseGeminiUsage,
  streamChatCompletion,
} from '../ai';
import {
  BUILTIN_AI_PLATFORMS,
  inferAiPlatformFromBaseUrl,
  resolveAiPlatform,
} from '../aiPlatformConfig';
import { AI_ASSISTANT_TOOLS } from '../../engine/ai-tools/toolSchemas';
import { createDefaultState, normalizeAiSettings } from '../../store/slices/persistence';
import { hydrateCloudStateForLocal, serializeStateForCloud } from '../../services/sync/stateCodec';

describe('AI 平台注册表与 Gemini 原生协议', () => {
  it('内置平台列表包含 9 家官方平台及 custom，不包含 SiliconFlow/Ollama', () => {
    const ids = BUILTIN_AI_PLATFORMS.map((p) => p.id);
    expect(ids).toEqual([
      'deepseek',
      'doubao',
      'glm',
      'kimi',
      'mimo',
      'qwen',
      'claude',
      'openai',
      'gemini',
      'custom',
    ]);
    expect(AI_PROVIDER_PRESETS.map((p) => p.id)).toEqual(ids);
  });

  it('resolveAiPlatform 优先使用云端下发字段并在缺失时回退内置值', () => {
    const merged = resolveAiPlatform('gemini', {
      gemini: {
        platform_id: 'gemini',
        default_url: 'https://proxy.example.com/v1beta',
        models: ['gemini-3.5-flash'],
      },
    });
    expect(merged.defaultUrl).toBe('https://proxy.example.com/v1beta');
    expect(merged.models).toEqual(['gemini-3.5-flash']);

    const fallback = resolveAiPlatform('gemini', {
      gemini: {
        platform_id: 'gemini',
        default_url: '   ',
        models: [],
      },
    });
    expect(fallback.defaultUrl).toBe('https://generativelanguage.googleapis.com/v1beta');
    expect(fallback.models.length).toBeGreaterThan(0);
  });

  it('buildGeminiGenerateContentUrl 正确拼接流式/非流式地址并去除 models/ 前缀', () => {
    expect(
      buildGeminiGenerateContentUrl(
        'https://generativelanguage.googleapis.com/v1beta/',
        'models/gemini-3.1-pro-preview',
        'AIza-test-key',
        false
      )
    ).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-pro-preview:generateContent'
    );

    expect(
      buildGeminiGenerateContentUrl(
        'https://generativelanguage.googleapis.com/v1beta',
        'gemini-3.8-flash',
        'AIza-test-key',
        true
      )
    ).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse'
    );
  });

  it('isGeminiNativeConfig 准确识别原生 Gemini 与 OpenAI 兼容端点', () => {
    expect(
      isGeminiNativeConfig({
        platform: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      })
    ).toBe(true);
    expect(
      isGeminiNativeConfig({
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      })
    ).toBe(true);
    expect(
      isGeminiNativeConfig({
        platform: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      })
    ).toBe(false);
    expect(inferAiPlatformFromBaseUrl('https://api.deepseek.com/v1')).toBe('deepseek');
  });

  it('buildGeminiRequestBody 与 parseGeminiUsage 完整转换消息、工具和 token 统计', () => {
    const body = buildGeminiRequestBody({
      model: 'gemini-3.1-pro-preview',
      temperature: 0.3,
      messages: [
        { role: 'system', content: '你是 TabOS 助手' },
        { role: 'user', content: '查一下今天的待办' },
        {
          role: 'assistant',
          content: null,
          tool_calls: [
            {
              id: 'call_1',
              type: 'function',
              function: { name: 'query_todos', arguments: '{"includeCompleted":false}' },
            },
          ],
        },
        {
          role: 'tool',
          tool_call_id: 'call_1',
          content: '{"todos":[]}',
        },
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: 'query_todos',
            description: '查询待办',
            parameters: {
              type: 'object',
              additionalProperties: false,
              properties: { includeCompleted: { type: 'boolean' } },
            },
          },
        },
      ],
    });

    expect(body.systemInstruction).toEqual({
      parts: [{ text: '你是 TabOS 助手' }],
    });
    expect(
      (body.generationConfig as { thinkingConfig?: { thinkingLevel?: string } }).thinkingConfig
    ).toEqual({ thinkingLevel: 'low' });

    const contents = body.contents as Array<{ role: string; parts: Array<Record<string, unknown>> }>;
    expect(contents).toHaveLength(3);
    expect(contents[0].role).toBe('user');
    expect(contents[1].role).toBe('model');
    expect(contents[1].parts[0].functionCall).toEqual({
      name: 'query_todos',
      args: { includeCompleted: false },
    });
    expect(contents[2].role).toBe('user');
    expect(contents[2].parts[0].functionResponse).toEqual({
      name: 'query_todos',
      response: { todos: [] },
    });

    const tools = body.tools as Array<{
      functionDeclarations: Array<{ parameters: Record<string, unknown> }>;
    }>;
    expect(tools[0].functionDeclarations[0].parameters.additionalProperties).toBeUndefined();

    expect(
      parseGeminiUsage({
        promptTokenCount: 120,
        candidatesTokenCount: 30,
        cachedContentTokenCount: 60,
      })
    ).toEqual({
      promptTokens: 120,
      completionTokens: 30,
      cachedTokens: 60,
    });
  });

  it('buildGeminiRequestBody 将全量 AI_ASSISTANT_TOOLS 规范化为合法的 Gemini OpenAPI Schema', () => {
    const allowedTypes = new Set(['STRING', 'NUMBER', 'INTEGER', 'BOOLEAN', 'ARRAY', 'OBJECT']);
    const body = buildGeminiRequestBody({
      model: 'gemini-3.5-flash-lite',
      messages: [{ role: 'user', content: '改签航班' }],
      tools: AI_ASSISTANT_TOOLS,
    });

    const declarations = (
      body.tools as Array<{
        functionDeclarations: Array<{ name: string; parameters: Record<string, unknown> }>;
      }>
    )[0].functionDeclarations;
    expect(declarations.length).toBe(AI_ASSISTANT_TOOLS.length);

    const assertSchemaNode = (node: Record<string, unknown>, path: string) => {
      expect(node.additionalProperties, `${path}.additionalProperties`).toBeUndefined();
      expect(node.$schema, `${path}.$schema`).toBeUndefined();
      expect(node.default, `${path}.default`).toBeUndefined();
      if ('type' in node) {
        expect(typeof node.type, `${path}.type`).toBe('string');
        expect(allowedTypes.has(node.type as string), `${path}.type=${String(node.type)}`).toBe(
          true
        );
      }
      if ('enum' in node) {
        expect(node.type, `${path}.enum 仅限 STRING`).toBe('STRING');
        expect(Array.isArray(node.enum), `${path}.enum`).toBe(true);
        for (const item of node.enum as unknown[]) {
          expect(typeof item, `${path}.enum item=${String(item)}`).toBe('string');
        }
      }
      if (node.properties && typeof node.properties === 'object') {
        for (const [k, v] of Object.entries(node.properties as Record<string, Record<string, unknown>>)) {
          assertSchemaNode(v, `${path}.properties.${k}`);
        }
      }
      if (node.items && typeof node.items === 'object') {
        assertSchemaNode(node.items as Record<string, unknown>, `${path}.items`);
      }
    };

    for (const decl of declarations) {
      assertSchemaNode(decl.parameters, decl.name);
    }

    const updateCal = declarations.find((d) => d.name === 'update_calendar_event');
    const props = updateCal?.parameters.properties as Record<string, Record<string, unknown>>;
    expect(props.alertMinutes).toMatchObject({ type: 'NUMBER', nullable: true });
    expect(props.startTime).toMatchObject({ type: 'STRING', nullable: true });

    const focusCalc = declarations.find((d) => d.name === 'focus_calculator');
    const focusProps = focusCalc?.parameters.properties as Record<string, Record<string, unknown>>;
    expect(focusProps.activeTool.type).toBe('STRING');
    expect(focusProps.activeTool.nullable).toBe(true);
    expect((focusProps.activeTool.enum as unknown[]).includes(null)).toBe(false);
    expect(focusProps.radixBase.type).toBe('NUMBER');
    expect(focusProps.radixBase.enum).toBeUndefined();
    expect(String(focusProps.radixBase.description)).toContain('2 / 8 / 10 / 16');

    const updateCalPrefs = declarations.find((d) => d.name === 'update_calendar_prefs');
    const calPrefsProps = updateCalPrefs?.parameters.properties as Record<
      string,
      Record<string, unknown>
    >;
    if (calPrefsProps?.weekStartsOn) {
      expect(calPrefsProps.weekStartsOn.type).toBe('NUMBER');
      expect(calPrefsProps.weekStartsOn.enum).toBeUndefined();
    }
  });

  it('streamChatCompletion 解析 Gemini SSE 文本、functionCall 与 usageMetadata', async () => {
    const sseBody = [
      'data: {"candidates":[{"content":{"parts":[{"text":"你好，"}]}}]}',
      'data: {"candidates":[{"content":{"parts":[{"text":"已查询。"},{"functionCall":{"name":"query_todos","args":{"limit":5}}}]}}],"usageMetadata":{"promptTokenCount":50,"candidatesTokenCount":12,"cachedContentTokenCount":20}}',
      '',
    ].join('\n');

    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toContain(':streamGenerateContent?alt=sse');
      expect(url).not.toContain('key=');
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers.Authorization).toBeUndefined();
      expect(headers['x-goog-api-key']).toBe('AIza-stream-key');
      return new Response(sseBody, {
        status: 200,
        headers: { 'content-type': 'text/event-stream; charset=utf-8' },
      });
    });

    const deltas: string[] = [];
    vi.stubGlobal('fetch', mockFetch);
    try {
      const res = await streamChatCompletion({
        ai: {
          platform: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
          apiKey: 'AIza-stream-key',
          model: 'gemini-3.8-flash',
        },
        messages: [{ role: 'user', content: 'hi' }],
        onDelta: (delta) => deltas.push(delta),
      });

      expect(res.ok).toBe(true);
      expect(res.text).toBe('你好，已查询。');
      expect(deltas).toEqual(['你好，', '已查询。']);
      expect(res.toolCalls).toHaveLength(1);
      expect(res.toolCalls[0].function.name).toBe('query_todos');
      expect(res.toolCalls[0].function.arguments).toBe('{"limit":5}');
      expect(res.usage).toEqual({
        promptTokens: 50,
        completionTokens: 12,
        cachedTokens: 20,
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('多配置归一化与云同步密钥脱敏', () => {
  it('normalizeAiSettings 平滑迁移旧版单一配置为 configs 列表', () => {
    const migrated = normalizeAiSettings({
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-old-ds',
      model: 'deepseek-v4-flash',
    });

    expect(migrated.platform).toBe('deepseek');
    expect(migrated.activeConfigId).toBe('default_active_id');
    expect(migrated.configs).toHaveLength(1);
    expect(migrated.configs?.[0]).toMatchObject({
      id: 'default_active_id',
      platform: 'deepseek',
      apiKey: 'sk-old-ds',
      model: 'deepseek-v4-flash',
    });
  });

  it('stateCodec 上传时剔除全部 configs[*].apiKey，还原时按 id 回填本地密钥', () => {
    const base = createDefaultState();
    base.settings.ai = normalizeAiSettings({
      activeConfigId: 'cfg-gemini',
      configs: [
        {
          id: 'cfg-gemini',
          name: 'Gemini 主力',
          platform: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
          apiKey: 'AIza-secret-1',
          model: 'gemini-3.1-pro-preview',
        },
        {
          id: 'cfg-ds',
          name: 'DeepSeek 备用',
          platform: 'deepseek',
          baseUrl: 'https://api.deepseek.com/v1',
          apiKey: 'sk-secret-2',
          model: 'deepseek-v4-pro',
        },
      ],
    });

    const cloud = serializeStateForCloud(base);
    expect(cloud.settings.ai?.apiKey).toBe('');
    expect(cloud.settings.ai?.configs?.every((c) => c.apiKey === '')).toBe(true);

    const hydrated = hydrateCloudStateForLocal(cloud, base);
    expect(hydrated?.settings.ai?.apiKey).toBe('AIza-secret-1');
    expect(hydrated?.settings.ai?.configs?.find((c) => c.id === 'cfg-gemini')?.apiKey).toBe(
      'AIza-secret-1'
    );
    expect(hydrated?.settings.ai?.configs?.find((c) => c.id === 'cfg-ds')?.apiKey).toBe(
      'sk-secret-2'
    );
  });

  it('将带图片的消息转换为 Gemini inlineData 与 OpenAI image_url 格式', () => {
    const sampleImg = { mimeType: 'image/png', dataBase64: 'YWJj' };
    const geminiBody = buildGeminiRequestBody({
      model: 'gemini-3.8-flash',
      messages: [{ role: 'user', content: '看看这张图', images: [sampleImg] }],
    });
    const geminiContents = geminiBody.contents as Array<{
      role: string;
      parts: Array<Record<string, unknown>>;
    }>;
    expect(geminiContents[0].parts).toEqual([
      { text: '看看这张图' },
      { inlineData: { mimeType: 'image/png', data: 'YWJj' } },
    ]);

    const openAiMessages = formatOpenAiMessages([
      { role: 'user', content: '看看这张图', images: [sampleImg] },
      { role: 'assistant', content: '好的' },
    ]);
    expect(openAiMessages[0]).toEqual({
      role: 'user',
      content: [
        { type: 'text', text: '看看这张图' },
        { type: 'image_url', image_url: { url: 'data:image/png;base64,YWJj' } },
      ],
    });
    expect(openAiMessages[1]).toEqual({ role: 'assistant', content: '好的' });

    expect(
      isLikelyVisionUnsupportedError({
        ok: false,
        error: 'api_error',
        statusCode: 400,
        detail: 'image_url is not supported by this model',
      })
    ).toBe(true);
  });

  it('回传 Gemini functionCall 时保留 thoughtSignature，OpenAI 格式则自动剥离', () => {
    const geminiBody = buildGeminiRequestBody({
      model: 'gemini-3.5-flash-lite',
      messages: [
        { role: 'user', content: '查天气' },
        {
          role: 'assistant',
          content: null,
          tool_calls: [
            {
              id: 'tc_1',
              type: 'function',
              thoughtSignature: 'sig_abc123',
              function: { name: 'query_weather', arguments: '{}' },
            },
          ],
        },
        { role: 'tool', tool_call_id: 'tc_1', content: '{"temp":20}' },
      ],
    });
    const contents = geminiBody.contents as Array<{
      role: string;
      parts: Array<Record<string, unknown>>;
    }>;
    expect(contents[1].parts[0]).toEqual({
      thoughtSignature: 'sig_abc123',
      functionCall: { name: 'query_weather', args: {} },
    });

    const openAiMessages = formatOpenAiMessages([
      {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'tc_1',
            type: 'function',
            thoughtSignature: 'sig_abc123',
            function: { name: 'query_weather', arguments: '{}' },
          },
        ],
      },
    ]);
    expect(openAiMessages[0].tool_calls).toEqual([
      {
        id: 'tc_1',
        type: 'function',
        function: { name: 'query_weather', arguments: '{}' },
      },
    ]);
  });

  it('generateAiPetSelfName 正确注入人设上下文、防重复列表并清洗返回名字', async () => {
    const mockFetch = vi.fn(async (_url: string, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '我叫「赤豆豆」。\n希望你会喜欢' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });

    vi.stubGlobal('fetch', mockFetch);
    try {
      const res = await generateAiPetSelfName({
        ai: {
          platform: 'openai',
          baseUrl: 'https://api.openai.com/v1',
          apiKey: 'sk-test-name',
          model: 'gpt-6-astra',
        },
        color: '#ff3b30',
        userCallName: '阿明',
        avoidNames: ['红豆', '团子'],
        lang: 'zh-CN',
      });

      expect(res).toEqual({ ok: true, name: '赤豆豆' });
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const capturedBody = JSON.parse(String(mockFetch.mock.calls[0]?.[1]?.body ?? '{}')) as {
        temperature?: number;
        max_tokens?: number;
        messages?: Array<{ role: string; content: string }>;
      };
      expect(capturedBody.temperature).toBe(0.95);
      expect(capturedBody.max_tokens).toBe(64);
      const userPrompt = capturedBody.messages?.find((m) => m.role === 'user')?.content ?? '';
      expect(userPrompt).toContain('纯红色');
      expect(userPrompt).toContain('阿明');
      expect(userPrompt).toContain('红豆、团子');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('streamChatCompletion 解析并透传 DeepSeek 思考模式的 reasoning_content', async () => {
    const sseBody = [
      'data: {"choices":[{"delta":{"reasoning_content":"先查询"}}]}',
      'data: {"choices":[{"delta":{"reasoning_content":"书签列表。","tool_calls":[{"index":0,"id":"call_1","function":{"name":"query_bookmarks","arguments":"{\\"q\\":\\"gemini\\"}"}}]}}]}',
      'data: [DONE]',
      '',
    ].join('\n');

    const mockFetch = vi.fn(async () => {
      return new Response(sseBody, {
        status: 200,
        headers: { 'content-type': 'text/event-stream; charset=utf-8' },
      });
    });

    vi.stubGlobal('fetch', mockFetch);
    try {
      const res = await streamChatCompletion({
        ai: {
          platform: 'deepseek',
          baseUrl: 'https://api.deepseek.com/v1',
          apiKey: 'sk-ds-test',
          model: 'deepseek-v4-flash',
        },
        messages: [{ role: 'user', content: 'Gemini的网址' }],
      });

      expect(res.ok).toBe(true);
      expect(res.reasoningContent).toBe('先查询书签列表。');
      expect(res.toolCalls).toHaveLength(1);
      expect(res.toolCalls[0].function.name).toBe('query_bookmarks');

      const formatted = formatOpenAiMessages([
        {
          role: 'assistant',
          content: res.text || null,
          tool_calls: res.toolCalls,
          reasoning_content: res.reasoningContent,
        },
      ]);
      expect(formatted[0].reasoning_content).toBe('先查询书签列表。');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
