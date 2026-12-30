import type { AiSettings } from '../../types';
import {
  isLikelyToolUnsupportedError,
  streamChatCompletion,
  type AiChatMessage,
  type AiImageAttachment,
  type AiTokenUsage,
} from '../../platform/ai';
import type {
  AiHolidayCacheUpdateEvent,
  AiProposedAction,
  AiRssUpdateEvent,
  AiWeatherUpdateEvent,
  AiWorkspaceSnapshot,
  AssistantTurnResult,
} from './types';
import {
  AI_ASSISTANT_TOOLS,
  buildAssistantStaticSystemPrompt,
  MUTATING_TOOL_NAMES,
  READ_ONLY_TOOL_NAMES,
} from './toolSchemas';
import { buildAssistantContextSnapshot, selectStableHistoryWindow } from './contextBuilder';
import { extractFallbackActionsFromText, parseToolCallToProposedAction } from './actionParser';
import { executeReadOnlyToolAsync } from './readOnlyTools';
import { makeActionId, stripEmojiFromText } from './shared';
import { fetchSiteMetadata, isDomainLikeTitle } from '../../platform/browser';
import { searchWeatherCities } from '../../platform/weather';
import { formatWeatherCoord, pickWeatherCredentials } from './weatherHelpers';
import { loadImageFromDB } from '../../platform/storage';

async function enrichBookmarkProposedActions(
  actions: AiProposedAction[]
): Promise<AiProposedAction[]> {
  const hasBookmark = actions.some(
    (a) =>
      a.kind === 'add_bookmark' &&
      (!a.payload.icon || isDomainLikeTitle(a.payload.title, a.payload.url))
  );
  if (!hasBookmark) return actions;

  return Promise.all(
    actions.map(async (act): Promise<AiProposedAction> => {
      if (act.kind !== 'add_bookmark') return act;
      const needsTitle = isDomainLikeTitle(act.payload.title, act.payload.url);
      const needsIcon = !act.payload.icon;
      if (!needsTitle && !needsIcon) return act;
      try {
        const meta = await fetchSiteMetadata(act.payload.url, {
          requestPermissionIfNeeded: false,
          timeoutMs: 4000,
        });
        const cleanMetaTitle = meta.title ? stripEmojiFromText(meta.title) : '';
        const nextTitle =
          needsTitle && cleanMetaTitle && !isDomainLikeTitle(cleanMetaTitle, act.payload.url)
            ? cleanMetaTitle
            : act.payload.title;
        const nextIcon = needsIcon && meta.icon ? meta.icon : act.payload.icon;
        return {
          ...act,
          payload: {
            ...act.payload,
            title: nextTitle,
            ...(nextIcon ? { icon: nextIcon } : {}),
            ...(meta.needsPermission && isDomainLikeTitle(nextTitle, act.payload.url)
              ? { needsSitePermission: true }
              : { needsSitePermission: undefined }),
          },
        };
      } catch {
        return act;
      }
    })
  );
}

async function enrichWeatherCityProposedActions(
  actions: AiProposedAction[],
  snapshot: AiWorkspaceSnapshot
): Promise<AiProposedAction[]> {
  const needsLookup = actions.some(
    (a) => a.kind === 'add_weather_city' && !a.payload.locationId
  );
  if (!needsLookup) return actions;

  const creds = pickWeatherCredentials(snapshot.weatherWidgets ?? []);
  const savedCities = snapshot.weatherCities ?? [];

  return Promise.all(
    actions.map(async (act): Promise<AiProposedAction> => {
      if (act.kind !== 'add_weather_city' || act.payload.locationId) return act;
      if (!creds.apiHost || !creds.apiKey) {
        return {
          ...act,
          payload: {
            ...act.payload,
            lookupStatus: 'missing_config',
            errorMessage:
              snapshot.lang === 'en'
                ? 'Configure QWeather API Host & Key in Weather widget settings first.'
                : '请先在天气小组件设置中配置和风天气接口地址与密钥',
          },
        };
      }
      try {
        const list = await searchWeatherCities(act.payload.query, creds);
        const first = list[0];
        if (!first) {
          return {
            ...act,
            payload: {
              ...act.payload,
              lookupStatus: 'not_found',
              errorMessage:
                snapshot.lang === 'en'
                  ? `City "${act.payload.query}" not found.`
                  : `未检索到城市「${act.payload.query}」`,
            },
          };
        }
        const alreadySaved = savedCities.some((c) => c.locationId === first.id);
        return {
          ...act,
          payload: {
            ...act.payload,
            locationId: first.id,
            name: first.name || first.adm2 || first.adm1 || act.payload.query,
            adm1: first.adm1,
            adm2: first.adm2,
            coord: formatWeatherCoord(first.lon, first.lat),
            alreadySaved,
            lookupStatus: 'resolved',
            errorMessage: undefined,
          },
        };
      } catch (err) {
        return {
          ...act,
          payload: {
            ...act.payload,
            lookupStatus: 'error',
            errorMessage: err instanceof Error ? err.message : String(err),
          },
        };
      }
    })
  );
}

function accumulateUsage(
  total: AiTokenUsage | undefined,
  next: AiTokenUsage | undefined
): AiTokenUsage | undefined {
  if (!next) return total;
  if (!total) return { ...next };
  return {
    promptTokens: total.promptTokens + next.promptTokens,
    completionTokens: total.completionTokens + next.completionTokens,
    cachedTokens: total.cachedTokens + next.cachedTokens,
  };
}

/**
 * 执行一次完整的 AI 助手交互轮次：
 * 1. 将静态系统规则与动态工作区快照分离，并按固定批次裁剪历史窗口，保持前缀稳定以命中服务端缓存。
 * 2. 优先采用原生 tools 流式调用；若服务端不支持 tools 则自动降级为结构化 JSON 协议重试。
 * 3. 若模型返回只读查询工具，则本地执行并自动回传给模型继续流式总结（最多 2 轮查询）。
 * 4. 若模型返回写入/状态变更意图，则解析为待确认动作卡片返回给界面。
 */
export async function runAiAssistantTurn(params: {
  ai?: Partial<AiSettings>;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  currentImages?: AiImageAttachment[];
  currentTextAttachmentsBlock?: string;
  snapshot: AiWorkspaceSnapshot;
  signal?: AbortSignal;
  onStreamText?: (fullText: string) => void;
  onStatusHint?: (hint: string) => void;
  onWeatherUpdated?: (event: AiWeatherUpdateEvent) => void;
  onRssUpdated?: (event: AiRssUpdateEvent) => void;
  onHolidaysUpdated?: (event: AiHolidayCacheUpdateEvent) => void;
}): Promise<AssistantTurnResult> {
  const now = new Date();
  let useFallback = false;
  let workingSnapshot: AiWorkspaceSnapshot = params.snapshot;
  const stableHistory = selectStableHistoryWindow(params.history);
  const assistantHistory = stableHistory
    .filter((m) => m.role === 'assistant')
    .map((m) => m.content);
  const latestUserEntry = [...stableHistory].reverse().find((m) => m.role === 'user');
  const hasAttachments =
    (Array.isArray(params.currentImages) && params.currentImages.length > 0) ||
    Boolean(params.currentTextAttachmentsBlock?.trim());
  const contextSnapshot = buildAssistantContextSnapshot(workingSnapshot, now, {
    assistantHistory,
    userQuery: latestUserEntry?.content,
    hasAttachments,
    cooldownTurns: 3,
    maxSessionMentions: 2,
  });

  const applyRssUpdate = (event: AiRssUpdateEvent) => {
    params.onRssUpdated?.(event);
    if (workingSnapshot.rssWidgets) {
      workingSnapshot = {
        ...workingSnapshot,
        rssWidgets: workingSnapshot.rssWidgets.map((r) =>
          r.refId === event.ref.refId
            ? { ...r, data: { ...r.data, cachedItems: event.items, updatedAt: event.updatedAt } }
            : r
        ),
      };
    }
  };

  const applyHolidaysUpdate = (event: AiHolidayCacheUpdateEvent) => {
    params.onHolidaysUpdated?.(event);
    const prevPrefs = workingSnapshot.calendarPrefs ?? {
      showHolidays: true,
      showReminders: true,
    };
    workingSnapshot = {
      ...workingSnapshot,
      calendarPrefs: {
        ...prevPrefs,
        cachedCnHolidays: {
          ...(prevPrefs.cachedCnHolidays ?? {}),
          [String(event.year)]: event.cache,
        },
      },
    };
  };

  const applyWeatherUpdate = (event: AiWeatherUpdateEvent) => {
    params.onWeatherUpdated?.(event);
    if (event.kind === 'widget' && workingSnapshot.weatherWidgets) {
      workingSnapshot = {
        ...workingSnapshot,
        weatherWidgets: workingSnapshot.weatherWidgets.map((w) =>
          w === event.widget ? { ...w, cached: event.snapshot } : w
        ),
      };
    } else if (event.kind === 'saved_city' && workingSnapshot.weatherCities) {
      workingSnapshot = {
        ...workingSnapshot,
        weatherCities: workingSnapshot.weatherCities.map((c) =>
          c.locationId === event.locationId
            ? { ...c, cached: event.snapshot, coord: event.snapshot.coord ?? c.coord }
            : c
        ),
      };
    }
  };

  const buildMessages = (fallbackMode: boolean): AiChatMessage[] => {
    const historyMessages = stableHistory.map<AiChatMessage>((m) => ({
      role: m.role,
      content: m.content,
    }));

    const lastIdx = historyMessages.length - 1;
    const attachmentText = params.currentTextAttachmentsBlock?.trim() ?? '';
    const hasCurrentImages = Array.isArray(params.currentImages) && params.currentImages.length > 0;
    if (lastIdx >= 0 && historyMessages[lastIdx].role === 'user') {
      const latestText = historyMessages[lastIdx].content ?? '';
      const combined = [contextSnapshot, attachmentText, latestText].filter(Boolean).join('\n\n');
      historyMessages[lastIdx] = {
        role: 'user',
        content: combined,
        ...(hasCurrentImages ? { images: params.currentImages } : {}),
      };
    } else {
      const combined = [contextSnapshot, attachmentText].filter(Boolean).join('\n\n');
      historyMessages.push({
        role: 'user',
        content: combined,
        ...(hasCurrentImages ? { images: params.currentImages } : {}),
      });
    }

    return [
      {
        role: 'system',
        content: buildAssistantStaticSystemPrompt({ jsonFallbackMode: fallbackMode }),
      },
      ...historyMessages,
    ];
  };

  let messages = buildMessages(false);
  let collectedActions: AiProposedAction[] = [];
  let finalText = '';
  let totalUsage: AiTokenUsage | undefined;

  for (let round = 0; round < 5; round += 1) {
    const res = await streamChatCompletion({
      ai: params.ai,
      messages,
      tools: useFallback ? undefined : AI_ASSISTANT_TOOLS,
      signal: params.signal,
      onDelta: (_delta, full) => {
        params.onStreamText?.(full);
      },
    });
    totalUsage = accumulateUsage(totalUsage, res.usage);

    if (!res.ok) {
      if (!useFallback && round === 0 && isLikelyToolUnsupportedError(res)) {
        useFallback = true;
        messages = buildMessages(true);
        params.onStreamText?.('');
        continue;
      }
      return {
        ok: false,
        text: finalText,
        actions: collectedActions,
        usedFallbackMode: useFallback,
        usage: totalUsage,
        error: res.error,
        detail: res.detail,
      };
    }

    if (useFallback) {
      const extracted = extractFallbackActionsFromText(res.text);
      finalText = extracted.cleanText;
      for (const tc of extracted.toolCalls) {
        const parsed = parseToolCallToProposedAction(tc, params.snapshot, now);
        if (parsed) collectedActions.push(parsed);
      }
      params.onStreamText?.(finalText);
      break;
    }

    const readOnlyCalls = res.toolCalls.filter((tc) => READ_ONLY_TOOL_NAMES.has(tc.function.name));
    const mutatingCalls = res.toolCalls.filter((tc) => MUTATING_TOOL_NAMES.has(tc.function.name));

    for (const tc of mutatingCalls) {
      const parsed = parseToolCallToProposedAction(tc, params.snapshot, now);
      if (parsed) collectedActions.push(parsed);
    }

    if (readOnlyCalls.length > 0 && round < 4) {
      const hasWeatherOnly = readOnlyCalls.every((tc) => tc.function.name === 'query_weather');
      params.onStatusHint?.(
        hasWeatherOnly
          ? params.snapshot.lang === 'en'
            ? 'Checking weather…'
            : '正在查询天气…'
          : params.snapshot.lang === 'en'
          ? 'Checking your records…'
          : '正在查询你的记录…'
      );
      messages.push({
        role: 'assistant',
        content: res.text || null,
        tool_calls: readOnlyCalls,
        ...(res.reasoningContent !== undefined ? { reasoning_content: res.reasoningContent } : {}),
      });
      const injectedImages: AiImageAttachment[] = [];
      for (const rc of readOnlyCalls) {
        const toolResult = await executeReadOnlyToolAsync(
          rc,
          workingSnapshot,
          now,
          applyWeatherUpdate,
          applyRssUpdate,
          applyHolidaysUpdate
        );
        if (rc.function.name === 'read_note_attachment') {
          try {
            const parsed = JSON.parse(toolResult) as {
              ok?: boolean;
              kind?: string;
              noteId?: string;
              attachment?: { id?: string; mimeType?: string };
            };
            if (parsed.ok && parsed.kind === 'image' && parsed.attachment?.id) {
              const dataUrl = await loadImageFromDB(parsed.attachment.id);
              const match = dataUrl?.match(/^data:([^;]+);base64,(.+)$/);
              if (match) {
                injectedImages.push({ mimeType: match[1], dataBase64: match[2] });
              }
            }
          } catch {
            // 忽略解析异常
          }
        }
        if (rc.function.name === 'query_browser_bookmarks') {
          try {
            const parsed = JSON.parse(toolResult) as { reason?: string };
            if (
              parsed.reason === 'permission_required' &&
              !collectedActions.some(
                (a) =>
                  a.kind === 'request_browser_permission' &&
                  a.payload.permission === 'bookmarks'
              )
            ) {
              collectedActions.push({
                id: makeActionId('act_perm'),
                kind: 'request_browser_permission',
                status: 'pending',
                payload: {
                  permission: 'bookmarks',
                  label:
                    params.snapshot.lang === 'en'
                      ? 'Allow Browser Bookmarks Access'
                      : '读取浏览器收藏夹',
                  description:
                    params.snapshot.lang === 'en'
                      ? 'Grant read-only access to Chrome bookmarks so the assistant can immediately continue.'
                      : '授权后可只读读取 Chrome 收藏夹，AI 将立即自动继续刚才的请求。',
                },
              });
            }
          } catch {
            // 忽略非法 JSON
          }
        }
        if (rc.function.name === 'query_browser_history') {
          try {
            const parsed = JSON.parse(toolResult) as { reason?: string };
            if (
              parsed.reason === 'permission_required' &&
              !collectedActions.some(
                (a) =>
                  a.kind === 'request_browser_permission' &&
                  a.payload.permission === 'history'
              )
            ) {
              collectedActions.push({
                id: makeActionId('act_perm'),
                kind: 'request_browser_permission',
                status: 'pending',
                payload: {
                  permission: 'history',
                  label:
                    params.snapshot.lang === 'en'
                      ? 'Allow Browser History Access'
                      : '读取浏览器访问历史',
                  description:
                    params.snapshot.lang === 'en'
                      ? 'Grant read-only access to Chrome browsing history so the assistant can immediately continue.'
                      : '授权后可只读检索 Chrome 访问历史，AI 将立即自动继续刚才的请求。',
                },
              });
            }
          } catch {
            // 忽略非法 JSON
          }
        }
        if (rc.function.name === 'query_system_status') {
          try {
            const parsed = JSON.parse(toolResult) as { cpuMemoryPermissionRequired?: boolean };
            if (
              parsed.cpuMemoryPermissionRequired &&
              !collectedActions.some(
                (a) =>
                  a.kind === 'request_browser_permission' &&
                  (a.payload.permission === 'system.cpu' ||
                    a.payload.permissions?.includes('system.cpu'))
              )
            ) {
              collectedActions.push({
                id: makeActionId('act_perm'),
                kind: 'request_browser_permission',
                status: 'pending',
                payload: {
                  permission: 'system.cpu',
                  permissions: ['system.cpu', 'system.memory'],
                  label:
                    params.snapshot.lang === 'en'
                      ? 'Allow CPU & Memory Access'
                      : '读取处理器与内存信息',
                  description:
                    params.snapshot.lang === 'en'
                      ? 'Grant read-only access to CPU and memory usage so the assistant can immediately continue.'
                      : '授权后可只读读取 CPU 使用率与内存占用，AI 将立即自动继续刚才的查询。',
                },
              });
            }
          } catch {
            // 忽略非法 JSON
          }
        }
        messages.push({
          role: 'tool',
          tool_call_id: rc.id,
          name: rc.function.name,
          content: toolResult,
        });
      }
      if (injectedImages.length > 0) {
        messages.push({
          role: 'user',
          content: '以下是刚刚读取到的备忘录图片附件，请结合你的工具结果进行分析回答。',
          images: injectedImages,
        });
      }
      params.onStreamText?.('');
      continue;
    }

    finalText = res.text;
    break;
  }

  if (collectedActions.some((a) => a.kind === 'add_bookmark')) {
    collectedActions = await enrichBookmarkProposedActions(collectedActions);
  }

  if (collectedActions.some((a) => a.kind === 'add_weather_city')) {
    collectedActions = await enrichWeatherCityProposedActions(collectedActions, workingSnapshot);
  }

  if (!finalText && collectedActions.length > 0) {
    finalText =
      params.snapshot.lang === 'en'
        ? '📋 I have prepared the following action(s). Please review and confirm:'
        : '📋 已为你整理好以下操作，确认后即可写入：';
    params.onStreamText?.(finalText);
  }

  return {
    ok: true,
    text: finalText,
    actions: collectedActions,
    usedFallbackMode: useFallback,
    usage: totalUsage,
  };
}
