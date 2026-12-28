import { loadAuxData, removeAuxData, saveAuxData } from '../storage';
import type { MailProvider, MailTokenRecord } from './types';

export const MAIL_TOKEN_KEY_PREFIX = 'tabos_mail_token_';

export const MAIL_TOKEN_KEYS: Record<MailProvider, string> = {
  gmail: 'tabos_mail_token_gmail_v1',
  outlook: 'tabos_mail_token_outlook_v1',
};

const tokenListeners = new Set<(provider?: MailProvider) => void>();

function notifyTokenChange(provider?: MailProvider): void {
  tokenListeners.forEach((listener) => listener(provider));
}

export function subscribeMailTokenChange(
  listener: (provider?: MailProvider) => void
): () => void {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

function isValidTokenRecord(raw: unknown, provider: MailProvider): raw is MailTokenRecord {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<MailTokenRecord>;
  return (
    candidate.provider === provider &&
    typeof candidate.accessToken === 'string' &&
    candidate.accessToken.trim().length > 0 &&
    typeof candidate.expiresAt === 'number' &&
    Number.isFinite(candidate.expiresAt)
  );
}

export async function loadMailToken(provider: MailProvider): Promise<MailTokenRecord | null> {
  const raw = await loadAuxData<unknown>(MAIL_TOKEN_KEYS[provider]);
  if (!isValidTokenRecord(raw, provider)) return null;
  return raw;
}

export async function saveMailToken(record: MailTokenRecord): Promise<void> {
  await saveAuxData<MailTokenRecord>(MAIL_TOKEN_KEYS[record.provider], {
    ...record,
    updatedAt: record.updatedAt || Date.now(),
  });
  notifyTokenChange(record.provider);
}

export async function removeMailToken(provider: MailProvider): Promise<void> {
  await removeAuxData(MAIL_TOKEN_KEYS[provider]);
  notifyTokenChange(provider);
}

export async function clearAllMailTokens(): Promise<void> {
  await Promise.all([
    removeAuxData(MAIL_TOKEN_KEYS.gmail),
    removeAuxData(MAIL_TOKEN_KEYS.outlook),
  ]);
  notifyTokenChange();
}

export function isMailTokenExpired(record: MailTokenRecord | null, bufferMs = 60_000): boolean {
  if (!record) return true;
  return Date.now() >= record.expiresAt - bufferMs;
}
