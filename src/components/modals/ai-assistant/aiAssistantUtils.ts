import type { AiProposedAction } from '../../../engine/aiTools';
import type { AiQuickPromptItem } from '../../../engine/aiQuickPrompts';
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

export type QuickPromptItem = AiQuickPromptItem;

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

export interface FileBadgeGradient {
  start: string;
  end: string;
}

export const DEFAULT_FILE_BADGE_GRADIENT: FileBadgeGradient = {
  start: '#636366',
  end: '#8E8E93',
};

export const FILE_BADGE_GRADIENTS: Record<string, FileBadgeGradient> = {
  json: { start: '#FF9500', end: '#FFCC00' },
  md: { start: '#007AFF', end: '#5AC8FA' },
  txt: { start: '#636366', end: '#8E8E93' },
  csv: { start: '#28B84B', end: '#34C759' },
  log: { start: '#FF3B30', end: '#FF6961' },
  xml: { start: '#FF6B35', end: '#FF9F0A' },
  yaml: { start: '#5856D6', end: '#AF52DE' },
  yml: { start: '#5856D6', end: '#8E6CEF' },
};

export function getFileExtensionKey(name: string): string {
  const dotIdx = name.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === name.length - 1) return '';
  return name.slice(dotIdx + 1).toLowerCase();
}

export function getFileBadgeLabel(name: string): string {
  const ext = getFileExtensionKey(name);
  if (!ext) return 'FILE';
  return ext.slice(0, 4).toUpperCase();
}

export function getFileBadgeGradient(name: string): FileBadgeGradient {
  const ext = getFileExtensionKey(name);
  return FILE_BADGE_GRADIENTS[ext] ?? DEFAULT_FILE_BADGE_GRADIENT;
}

export function middleTruncateFileName(
  name: string,
  maxStart = 16,
  maxEnd = 11
): string {
  if (name.length <= maxStart + maxEnd + 1) return name;
  return `${name.slice(0, maxStart)}…${name.slice(-maxEnd)}`;
}

export function formatAttachmentSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}
