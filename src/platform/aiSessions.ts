import { loadAuxData, saveAuxData } from './storage';
import type { AiProposedAction } from '../engine/aiTools';

export const AI_SESSIONS_STORAGE_KEY = 'tabos_ai_sessions_v1';
export const MAX_AI_SESSIONS = 10;
export const MAX_MESSAGES_PER_SESSION = 40;

export interface AiUiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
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
  const cleaned = firstUser.content.trim().replace(/\s+/g, ' ');
  return cleaned.length > 26 ? `${cleaned.slice(0, 26)}…` : cleaned;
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

export async function upsertAiSession(session: AiChatSession): Promise<AiChatSession[]> {
  if (session.messages.length === 0) {
    return loadAiSessions();
  }
  const existing = await loadAiSessions();
  const normalized: AiChatSession = {
    ...session,
    title: deriveSessionTitle(session.messages, session.title),
    updatedAt: Date.now(),
    messages: session.messages.slice(-MAX_MESSAGES_PER_SESSION),
  };
  const next = [normalized, ...existing.filter((s) => s.id !== normalized.id)]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_AI_SESSIONS);
  await saveAuxData(AI_SESSIONS_STORAGE_KEY, next);
  return next;
}

export async function deleteAiSession(sessionId: string): Promise<AiChatSession[]> {
  const existing = await loadAiSessions();
  const next = existing.filter((s) => s.id !== sessionId);
  await saveAuxData(AI_SESSIONS_STORAGE_KEY, next);
  return next;
}

export async function clearAiSessions(): Promise<AiChatSession[]> {
  await saveAuxData(AI_SESSIONS_STORAGE_KEY, []);
  return [];
}
