import type { LucideIcon } from 'lucide-react';
import type { AiProposedAction } from '../../../engine/aiTools';
import type { AiQuickPromptCategory } from '../../../engine/aiQuickPrompts';
import type { AiPlatformId } from '../../../types';

export const ACTION_STATUS_LABELS: Record<AiProposedAction['status'], string> = {
  pending: '待用户确认',
  confirmed: '用户已确认写入',
  cancelled: '用户已取消',
  reverted: '用户已撤销',
  failed: '执行失败',
};

export const DEFAULT_GUEST_AVATAR_URL = './static/images/avatars/preset_avatar_01.webp';
export const USER_CHAT_AVATAR_BASE_CLASS = '-mt-[1px] h-[44px] w-[44px] shrink-0 rounded-full';

export const AI_PLATFORM_ICON_SRC: Partial<Record<AiPlatformId, string>> = {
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

export interface MsgContextMenuState {
  msgId: string;
  x: number;
  y: number;
  canCopy: boolean;
  canRegenerate: boolean;
}

export interface ComposerContextMenuState {
  x: number;
  y: number;
  selStart: number;
  selEnd: number;
  hasSelection: boolean;
  hasText: boolean;
}

export interface ModelMenuAnchorState {
  left: number;
  bottom: number;
}

export interface QuickPromptItem {
  id: string;
  category: AiQuickPromptCategory;
  prompt: string;
  tag: string;
  icon: LucideIcon;
  tone: string;
}

export function getActionPayloadSummary(action: AiProposedAction): string {
  const payload = action.payload as unknown as Record<string, unknown>;
  const raw =
    payload.title ?? payload.name ?? payload.text ?? payload.targetTitle ?? '';
  const summary = typeof raw === 'string' ? raw.trim() : '';
  return summary ? `${action.kind}（${summary}）` : action.kind;
}

export function formatMessageContentForHistory(msg: {
  role: 'user' | 'assistant';
  content: string;
  actions?: AiProposedAction[];
}): string {
  if (msg.role !== 'assistant' || !Array.isArray(msg.actions) || msg.actions.length === 0) {
    return msg.content;
  }
  const items = msg.actions.map(
    (act) => `${getActionPayloadSummary(act)} - ${ACTION_STATUS_LABELS[act.status] ?? act.status}`
  );
  return [msg.content, `[本轮操作卡片状态：${items.join('；')}]`].filter(Boolean).join('\n');
}

export function stripUserAttachmentPlaceholders(raw: string): string {
  return raw.replace(/\[(?:图片|文件):[^\]]*\]/g, '').trim();
}
