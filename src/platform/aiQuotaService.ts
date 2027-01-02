import type {
  AiQuotaAccountConfig,
  AiQuotaCacheMap,
  AiQuotaProviderId,
  AiQuotaSnapshot,
} from '../types';
import {
  AI_QUOTA_CACHE_KEY,
  getAiQuotaProviderMeta,
} from '../engine/aiQuota';
import {
  AI_QUOTA_HISTORY_KEY,
  createEmptyAiQuotaHistory,
  normalizeAiQuotaHistory,
  recordQuotaSnapshotSample,
  type AiQuotaHistoryStore,
} from '../engine/aiQuotaHistory';
import {
  fetchAiQuotaForAccount,
  type AiQuotaFetchDeps,
  type AntigravityTokenCacheEntry,
} from './aiQuotaProviders';
import { isExtensionStorageAvailable } from './storage';

const LOCAL_EVENT_NAME = 'tabos:ai-quota-cache-updated';
const LOCAL_HISTORY_EVENT_NAME = 'tabos:ai-quota-history-updated';
const CLAUDE_ORG_CACHE_KEY = 'tabos_ai_quota_claude_org_v1';
const ANTIGRAVITY_TOKEN_CACHE_KEY = 'tabos_ai_quota_ag_token_v1';
const memoryAntigravityTokens = new Map<string, AntigravityTokenCacheEntry>();

function antigravityTokenFingerprint(refreshToken: string): string {
  const trimmed = refreshToken.trim();
  const prefix = trimmed.slice(0, 8);
  const suffix = trimmed.length > 8 ? trimmed.slice(-8) : '';
  return `${prefix}_${trimmed.length}_${suffix}`;
}

function buildDirectFetchDeps(): AiQuotaFetchDeps {
  return {
    getCookie: async (url: string, name: string): Promise<string | null> => {
      try {
        if (typeof chrome === 'undefined' || !chrome.cookies?.get) return null;
        const cookie = await chrome.cookies.get({ url, name });
        return cookie?.value ?? null;
      } catch {
        return null;
      }
    },
    getCachedClaudeOrgId: async (): Promise<string | null> => {
      try {
        if (isExtensionStorageAvailable()) {
          const data = await chrome.storage.local.get(CLAUDE_ORG_CACHE_KEY);
          const val = data?.[CLAUDE_ORG_CACHE_KEY];
          return typeof val === 'string' && val.trim() ? val.trim() : null;
        }
      } catch {
        // 忽略读取异常
      }
      return null;
    },
    setCachedClaudeOrgId: async (orgId: string | null): Promise<void> => {
      try {
        if (!isExtensionStorageAvailable()) return;
        if (!orgId) {
          await chrome.storage.local.remove(CLAUDE_ORG_CACHE_KEY);
        } else {
          await chrome.storage.local.set({ [CLAUDE_ORG_CACHE_KEY]: orgId });
        }
      } catch {
        // 忽略写入异常
      }
    },
    getCachedAntigravityToken: async (
      refreshToken: string
    ): Promise<AntigravityTokenCacheEntry | null> => {
      const fp = antigravityTokenFingerprint(refreshToken);
      try {
        if (isExtensionStorageAvailable()) {
          const data = await chrome.storage.local.get(ANTIGRAVITY_TOKEN_CACHE_KEY);
          const map = data?.[ANTIGRAVITY_TOKEN_CACHE_KEY];
          if (map && typeof map === 'object') {
            const entry = (map as Record<string, unknown>)[fp];
            if (
              entry &&
              typeof entry === 'object' &&
              typeof (entry as AntigravityTokenCacheEntry).accessToken === 'string' &&
              typeof (entry as AntigravityTokenCacheEntry).expiresAt === 'number'
            ) {
              return entry as AntigravityTokenCacheEntry;
            }
          }
          return null;
        }
      } catch {
        // 忽略读取异常
      }
      return memoryAntigravityTokens.get(fp) ?? null;
    },
    setCachedAntigravityToken: async (
      refreshToken: string,
      entry: AntigravityTokenCacheEntry | null
    ): Promise<void> => {
      const fp = antigravityTokenFingerprint(refreshToken);
      try {
        if (isExtensionStorageAvailable()) {
          const data = await chrome.storage.local.get(ANTIGRAVITY_TOKEN_CACHE_KEY);
          const current =
            data?.[ANTIGRAVITY_TOKEN_CACHE_KEY] &&
            typeof data[ANTIGRAVITY_TOKEN_CACHE_KEY] === 'object'
              ? { ...(data[ANTIGRAVITY_TOKEN_CACHE_KEY] as Record<string, AntigravityTokenCacheEntry>) }
              : {};
          if (!entry) {
            delete current[fp];
          } else {
            current[fp] = entry;
          }
          await chrome.storage.local.set({ [ANTIGRAVITY_TOKEN_CACHE_KEY]: current });
          return;
        }
      } catch {
        // 忽略写入异常
      }
      if (!entry) {
        memoryAntigravityTokens.delete(fp);
      } else {
        memoryAntigravityTokens.set(fp, entry);
      }
    },
  };
}

export function isAiQuotaExtensionEnv(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.runtime?.id) &&
    Boolean(chrome.runtime?.sendMessage)
  );
}

export async function loadAiQuotaCache(): Promise<AiQuotaCacheMap> {
  try {
    if (isExtensionStorageAvailable()) {
      const data = await chrome.storage.local.get(AI_QUOTA_CACHE_KEY);
      const raw = data?.[AI_QUOTA_CACHE_KEY];
      return raw && typeof raw === 'object' ? (raw as AiQuotaCacheMap) : {};
    }
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(AI_QUOTA_CACHE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return parsed as AiQuotaCacheMap;
        }
      }
    }
  } catch {
    // 忽略缓存读取异常，回退为空对象
  }
  return {};
}

export async function saveAiQuotaCache(cache: AiQuotaCacheMap): Promise<void> {
  try {
    if (isExtensionStorageAvailable()) {
      await chrome.storage.local.set({ [AI_QUOTA_CACHE_KEY]: cache });
      return;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AI_QUOTA_CACHE_KEY, JSON.stringify(cache));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(LOCAL_EVENT_NAME, { detail: cache }));
      }
    }
  } catch {
    // 忽略写入异常
  }
}

export async function loadAiQuotaHistory(): Promise<AiQuotaHistoryStore> {
  try {
    if (isExtensionStorageAvailable()) {
      const data = await chrome.storage.local.get(AI_QUOTA_HISTORY_KEY);
      return normalizeAiQuotaHistory(data?.[AI_QUOTA_HISTORY_KEY]);
    }
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(AI_QUOTA_HISTORY_KEY);
      if (raw) {
        return normalizeAiQuotaHistory(JSON.parse(raw));
      }
    }
  } catch {
    // 忽略读取异常，回退为空历史
  }
  return createEmptyAiQuotaHistory();
}

export async function saveAiQuotaHistory(history: AiQuotaHistoryStore): Promise<void> {
  try {
    if (isExtensionStorageAvailable()) {
      await chrome.storage.local.set({ [AI_QUOTA_HISTORY_KEY]: history });
      return;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AI_QUOTA_HISTORY_KEY, JSON.stringify(history));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(LOCAL_HISTORY_EVENT_NAME, { detail: history }));
      }
    }
  } catch {
    // 忽略写入异常
  }
}

export function subscribeAiQuotaHistory(
  listener: (history: AiQuotaHistoryStore) => void
): () => void {
  const cleanups: Array<() => void> = [];

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged?.addListener) {
    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string
    ) => {
      if (areaName !== 'local' || !changes[AI_QUOTA_HISTORY_KEY]) return;
      listener(normalizeAiQuotaHistory(changes[AI_QUOTA_HISTORY_KEY].newValue));
    };
    chrome.storage.onChanged.addListener(onChanged);
    cleanups.push(() => chrome.storage.onChanged.removeListener(onChanged));
  }

  if (typeof window !== 'undefined') {
    const onLocal = (e: Event) => {
      const detail = (e as CustomEvent<AiQuotaHistoryStore>).detail;
      if (detail && typeof detail === 'object') {
        listener(normalizeAiQuotaHistory(detail));
      }
    };
    window.addEventListener(LOCAL_HISTORY_EVENT_NAME, onLocal);
    cleanups.push(() => window.removeEventListener(LOCAL_HISTORY_EVENT_NAME, onLocal));
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}

export function subscribeAiQuotaCache(
  listener: (cache: AiQuotaCacheMap) => void
): () => void {
  const cleanups: Array<() => void> = [];

  if (
    typeof chrome !== 'undefined' &&
    chrome.storage?.onChanged?.addListener
  ) {
    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string
    ) => {
      if (areaName !== 'local' || !changes[AI_QUOTA_CACHE_KEY]) return;
      const next = changes[AI_QUOTA_CACHE_KEY].newValue;
      listener(next && typeof next === 'object' ? (next as AiQuotaCacheMap) : {});
    };
    chrome.storage.onChanged.addListener(onChanged);
    cleanups.push(() => chrome.storage.onChanged.removeListener(onChanged));
  }

  if (typeof window !== 'undefined') {
    const onLocal = (e: Event) => {
      const detail = (e as CustomEvent<AiQuotaCacheMap>).detail;
      if (detail && typeof detail === 'object') {
        listener(detail);
      }
    };
    window.addEventListener(LOCAL_EVENT_NAME, onLocal);
    cleanups.push(() => window.removeEventListener(LOCAL_EVENT_NAME, onLocal));
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}

function resolveOriginsForAccount(account: AiQuotaAccountConfig): string[] {
  const meta = getAiQuotaProviderMeta(account.providerId);
  if (account.providerId === 'custom' && account.extra?.customConfigJson) {
    try {
      const parsed = JSON.parse(account.extra.customConfigJson) as { url?: string };
      if (typeof parsed.url === 'string' && parsed.url.trim()) {
        const u = new URL(
          /^https?:\/\//i.test(parsed.url.trim())
            ? parsed.url.trim()
            : `https://${parsed.url.trim()}`
        );
        return [`${u.origin}/*`];
      }
    } catch {
      return [];
    }
  }
  if (account.providerId === 'ibmbob' && account.extra?.region?.trim()) {
    const rawHost = account.extra.region.trim().replace(/^https?:\/\//i, '');
    const host = rawHost.startsWith('api.') ? rawHost : `api.${rawHost}`;
    return [`https://${host}/*`];
  }
  return [...meta.hostOrigins];
}

export async function checkAiQuotaAccountPermission(
  account: AiQuotaAccountConfig
): Promise<boolean> {
  if (!isAiQuotaExtensionEnv() || !chrome.permissions?.contains) {
    return true;
  }
  const meta = getAiQuotaProviderMeta(account.providerId);
  const origins = resolveOriginsForAccount(account);
  const permissions: chrome.runtime.ManifestPermissions[] =
    account.authMode === 'browser' && meta.needsCookiesPermission ? ['cookies'] : [];

  if (origins.length === 0 && permissions.length === 0) return true;

  return new Promise<boolean>((resolve) => {
    chrome.permissions.contains(
      {
        ...(origins.length > 0 ? { origins } : {}),
        ...(permissions.length > 0 ? { permissions } : {}),
      },
      (granted) => resolve(Boolean(granted))
    );
  });
}

export async function requestAiQuotaAccountPermission(
  account: AiQuotaAccountConfig
): Promise<boolean> {
  if (!isAiQuotaExtensionEnv() || !chrome.permissions?.request) {
    return true;
  }
  const meta = getAiQuotaProviderMeta(account.providerId);
  const origins = resolveOriginsForAccount(account);
  const permissions: chrome.runtime.ManifestPermissions[] =
    account.authMode === 'browser' && meta.needsCookiesPermission ? ['cookies'] : [];

  if (origins.length === 0 && permissions.length === 0) return true;

  return new Promise<boolean>((resolve) => {
    chrome.permissions.request(
      {
        ...(origins.length > 0 ? { origins } : {}),
        ...(permissions.length > 0 ? { permissions } : {}),
      },
      (granted) => resolve(Boolean(granted))
    );
  });
}

export async function requestAiQuotaProviderPermissions(
  providerIds: AiQuotaProviderId[]
): Promise<boolean> {
  if (!isAiQuotaExtensionEnv() || !chrome.permissions?.request) {
    return true;
  }
  const origins = new Set<string>();
  const permissions = new Set<chrome.runtime.ManifestPermissions>();
  for (const id of providerIds) {
    const meta = getAiQuotaProviderMeta(id);
    meta.hostOrigins.forEach((o) => origins.add(o));
    if (meta.needsCookiesPermission) permissions.add('cookies');
  }
  if (origins.size === 0 && permissions.size === 0) return true;
  return new Promise<boolean>((resolve) => {
    chrome.permissions.request(
      {
        ...(origins.size > 0 ? { origins: [...origins] } : {}),
        ...(permissions.size > 0 ? { permissions: [...permissions] } : {}),
      },
      (granted) => resolve(Boolean(granted))
    );
  });
}

export async function requestAiQuotaAccountsPermissions(
  accounts: AiQuotaAccountConfig[]
): Promise<boolean> {
  if (!isAiQuotaExtensionEnv() || !chrome.permissions?.request) {
    return true;
  }
  const origins = new Set<string>();
  const permissions = new Set<chrome.runtime.ManifestPermissions>();
  for (const account of accounts) {
    if (!account.enabled) continue;
    const meta = getAiQuotaProviderMeta(account.providerId);
    resolveOriginsForAccount(account).forEach((o) => origins.add(o));
    if (account.authMode === 'browser' && meta.needsCookiesPermission) {
      permissions.add('cookies');
    }
  }
  if (origins.size === 0 && permissions.size === 0) return true;
  return new Promise<boolean>((resolve) => {
    chrome.permissions.request(
      {
        ...(origins.size > 0 ? { origins: [...origins] } : {}),
        ...(permissions.size > 0 ? { permissions: [...permissions] } : {}),
      },
      (granted) => resolve(Boolean(granted))
    );
  });
}

export async function syncAiQuotaBackgroundAlarm(): Promise<void> {
  if (!isAiQuotaExtensionEnv()) return;
  try {
    await chrome.runtime.sendMessage({ action: 'sync_ai_quota_alarm' });
  } catch {
    // 忽略后台未就绪时的通信错误
  }
}

export async function refreshAllAiQuotas(
  accounts: AiQuotaAccountConfig[]
): Promise<AiQuotaCacheMap> {
  const isExt = isAiQuotaExtensionEnv();
  const deps = buildDirectFetchDeps();
  const current = await loadAiQuotaCache();
  let history = await loadAiQuotaHistory();
  const next: AiQuotaCacheMap = { ...current };
  const enabled = accounts.filter((a) => a.enabled);

  let writeChain: Promise<void> = Promise.resolve();
  const publish = (accountId: string, snap: AiQuotaSnapshot) => {
    writeChain = writeChain
      .catch(() => undefined)
      .then(async () => {
        next[accountId] = snap;
        history = recordQuotaSnapshotSample(history, snap);
        await saveAiQuotaCache({ ...next });
        await saveAiQuotaHistory(history);
      });
    return writeChain;
  };

  await Promise.allSettled(
    enabled.map(async (account) => {
      if (!isExt && account.authMode === 'browser') {
        await publish(account.id, {
          accountId: account.id,
          providerId: account.providerId,
          status: 'auth-required',
          windows: [],
          balances: [],
          error: '复用浏览器登录态需在 Chrome 扩展环境下使用',
          updatedAt: Date.now(),
        });
        return;
      }
      const snap = await fetchAiQuotaForAccount(account, deps);
      await publish(account.id, snap);
    })
  );
  await writeChain;
  return next;
}

export async function refreshSingleAiQuota(
  account: AiQuotaAccountConfig
): Promise<AiQuotaSnapshot | null> {
  const isExt = isAiQuotaExtensionEnv();
  const snap: AiQuotaSnapshot =
    !isExt && account.authMode === 'browser'
      ? {
          accountId: account.id,
          providerId: account.providerId,
          status: 'auth-required',
          windows: [],
          balances: [],
          error: '复用浏览器登录态需在 Chrome 扩展环境下使用',
          updatedAt: Date.now(),
        }
      : await fetchAiQuotaForAccount(account, buildDirectFetchDeps());
  const current = await loadAiQuotaCache();
  const history = recordQuotaSnapshotSample(await loadAiQuotaHistory(), snap);
  await saveAiQuotaCache({ ...current, [account.id]: snap });
  await saveAiQuotaHistory(history);
  return snap;
}
