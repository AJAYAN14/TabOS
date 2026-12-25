import { deleteImageFromDB, loadAuxData, saveAuxData } from './storage';
import type { AiProposedAction } from '../engine/aiTools';

export const AI_SESSIONS_STORAGE_KEY = 'tabos_ai_sessions_v1';
export const AI_DRAFT_STORAGE_KEY = 'tabos_ai_draft_v1';
export const MAX_AI_SESSIONS = 10;
export const MAX_MESSAGES_PER_SESSION = 40;

export interface AiMessageAttachmentMeta {
  id: string;
  kind: 'image' | 'text';
  name: string;
  mimeType: string;
  mediaKey?: string;
}

export interface AiUiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  attachments?: AiMessageAttachmentMeta[];
  actions?: AiProposedAction[];
  error?: string;
}

export interface AiChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: AiUiMessage[];
}

export function createAiSessionId(): string {
  return `aisess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createAiMessageId(): string {
  return `aimsg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function deriveSessionTitle(messages: AiUiMessage[], fallback = '新对话'): string {
  const firstUser = messages.find((m) => m.role === 'user' && m.content.trim());
  if (!firstUser) return fallback;
  const raw = firstUser.content.trim();
  const hasImage = /\[图片:[^\]]*\]/.test(raw);
  const hasFile = /\[文件:[^\]]*\]/.test(raw);
  const cleaned = raw
    .replace(/\[(?:图片|文件):[^\]]*\]/g, '')
    .trim()
    .replace(/\s+/g, ' ');
  if (cleaned) {
    return cleaned.length > 26 ? `${cleaned.slice(0, 26)}…` : cleaned;
  }
  if (hasImage && hasFile) return '附件对话';
  if (hasImage) return '图片对话';
  if (hasFile) return '文件对话';
  return fallback;
}

function sanitizeSessions(raw: unknown): AiChatSession[] {
  if (!Array.isArray(raw)) return [];
  const valid: AiChatSession[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const sess = item as Partial<AiChatSession>;
    if (typeof sess.id !== 'string' || !Array.isArray(sess.messages) || sess.messages.length === 0) {
      continue;
    }
    valid.push({
      id: sess.id,
      title: typeof sess.title === 'string' && sess.title.trim() ? sess.title : '新对话',
      createdAt: typeof sess.createdAt === 'number' ? sess.createdAt : Date.now(),
      updatedAt: typeof sess.updatedAt === 'number' ? sess.updatedAt : Date.now(),
      messages: sess.messages.slice(-MAX_MESSAGES_PER_SESSION),
    });
  }
  return valid.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_AI_SESSIONS);
}

export async function loadAiSessions(): Promise<AiChatSession[]> {
  const raw = await loadAuxData<unknown>(AI_SESSIONS_STORAGE_KEY);
  return sanitizeSessions(raw);
}

function collectSessionMediaKeys(sessions: AiChatSession[]): Set<string> {
  const keys = new Set<string>();
  for (const sess of sessions) {
    for (const msg of sess.messages) {
      if (!Array.isArray(msg.attachments)) continue;
      for (const att of msg.attachments) {
        if (att.mediaKey) {
          keys.add(att.mediaKey);
        }
      }
    }
  }
  return keys;
}

async function cleanupRemovedMediaKeys(
  previousSessions: AiChatSession[],
  nextSessions: AiChatSession[]
): Promise<void> {
  const prevKeys = collectSessionMediaKeys(previousSessions);
  if (prevKeys.size === 0) return;
  const nextKeys = collectSessionMediaKeys(nextSessions);
  const toDelete: string[] = [];
  prevKeys.forEach((key) => {
    if (!nextKeys.has(key)) {
      toDelete.push(key);
    }
  });
  if (toDelete.length > 0) {
    await Promise.all(toDelete.map((key) => deleteImageFromDB(key)));
  }
}

export async function upsertAiSession(session: AiChatSession): Promise<AiChatSession[]> {
  if (session.messages.length === 0) {
    return loadAiSessions();
  }
  const existing = await loadAiSessions();
  const prev = existing.find((s) => s.id === session.id);
  const incomingTitle = session.title?.trim();
  const fallbackTitle = deriveSessionTitle(session.messages, incomingTitle || '新对话');
  const nextTitle =
    incomingTitle && incomingTitle !== '新对话'
      ? incomingTitle
      : prev?.title?.trim() || fallbackTitle;
  const normalized: AiChatSession = {
    ...session,
    title: nextTitle,
    updatedAt: Date.now(),
    messages: session.messages.slice(-MAX_MESSAGES_PER_SESSION),
  };
  const next = [normalized, ...existing.filter((s) => s.id !== normalized.id)]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_AI_SESSIONS);
  await saveAuxData(AI_SESSIONS_STORAGE_KEY, next);
  await cleanupRemovedMediaKeys(existing, next);
  return next;
}

export async function renameAiSession(
  sessionId: string,
  title: string
): Promise<AiChatSession[]> {
  const cleaned = title.trim();
  const existing = await loadAiSessions();
  if (!cleaned) return existing;
  let changed = false;
  const next = existing.map((s) => {
    if (s.id !== sessionId) return s;
    changed = true;
    return { ...s, title: cleaned };
  });
  if (changed) {
    await saveAuxData(AI_SESSIONS_STORAGE_KEY, next);
  }
  return next;
}

export async function deleteAiSession(sessionId: string): Promise<AiChatSession[]> {
  const existing = await loadAiSessions();
  const next = existing.filter((s) => s.id !== sessionId);
  await saveAuxData(AI_SESSIONS_STORAGE_KEY, next);
  await cleanupRemovedMediaKeys(existing, next);
  return next;
}

export async function clearAiSessions(): Promise<AiChatSession[]> {
  const existing = await loadAiSessions();
  await saveAuxData(AI_SESSIONS_STORAGE_KEY, []);
  await cleanupRemovedMediaKeys(existing, []);
  return [];
}

export async function loadAiDraft(): Promise<string> {
  const raw = await loadAuxData<unknown>(AI_DRAFT_STORAGE_KEY);
  return typeof raw === 'string' ? raw : '';
}

export async function saveAiDraft(draft: string): Promise<void> {
  await saveAuxData(AI_DRAFT_STORAGE_KEY, draft);
}
