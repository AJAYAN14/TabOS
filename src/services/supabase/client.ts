import { createClient, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js';
import {
  isExtensionStorageAvailable,
  loadAuxData,
  removeAuxData,
  saveAuxData,
} from '../../platform/storage';
import type { SupabaseRuntimeConfig } from './types';

const KEEPALIVE_MAX_BODY_BYTES = 60_000;
export const SUPABASE_AUTH_STORAGE_KEY = 'tabos_supabase_auth_v1';
let unloadKeepaliveUntilMs = 0;

export function armSupabaseUnloadKeepalive(durationMs = 1500): void {
  unloadKeepaliveUntilMs = Math.max(unloadKeepaliveUntilMs, Date.now() + Math.max(0, durationMs));
}

function measureFetchBodyBytes(body: BodyInit | null | undefined): number {
  if (body == null) return 0;
  if (typeof body === 'string') {
    return typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(body).length
      : body.length * 2;
  }
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    return body.size;
  }
  if (body instanceof ArrayBuffer) {
    return body.byteLength;
  }
  if (ArrayBuffer.isView(body)) {
    return body.byteLength;
  }
  if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) {
    const str = body.toString();
    return typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(str).length
      : str.length * 2;
  }
  return Number.POSITIVE_INFINITY;
}

function createSafeSupabaseFetch(): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const shouldUseKeepalive =
      Date.now() < unloadKeepaliveUntilMs &&
      !init?.keepalive &&
      measureFetchBodyBytes(init?.body) <= KEEPALIVE_MAX_BODY_BYTES;

    if (!shouldUseKeepalive) {
      return globalThis.fetch(input, init);
    }

    try {
      return await globalThis.fetch(input, { ...init, keepalive: true });
    } catch (err) {
      if (err instanceof TypeError) {
        return globalThis.fetch(input, init);
      }
      throw err;
    }
  };
}

function readEnvString(key: keyof ImportMetaEnv): string {
  const value = import.meta.env[key];
  return typeof value === 'string' ? value.trim() : '';
}

export function getSupabaseConfig(): SupabaseRuntimeConfig {
  const url = readEnvString('VITE_SUPABASE_URL');
  const anonKey = readEnvString('VITE_SUPABASE_ANON_KEY');
  const turnstileSiteKey = readEnvString('VITE_TURNSTILE_SITE_KEY');
  const authWebUrl = readEnvString('VITE_AUTH_WEB_URL');
  const isValidUrl = /^https:\/\/[a-zA-Z0-9.-]+(:\d+)?(\/.*)?$/.test(url) ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/.test(url);

  return {
    url,
    anonKey,
    turnstileSiteKey,
    authWebUrl,
    configured: Boolean(isValidUrl && anonKey.length >= 20),
  };
}

function createAuthStorageAdapter(): SupportedStorage {
  if (isExtensionStorageAvailable()) {
    return {
      getItem: async (key: string) => {
        const value = await loadAuxData<string>(key);
        return typeof value === 'string' ? value : null;
      },
      setItem: async (key: string, value: string) => {
        await saveAuxData(key, value);
      },
      removeItem: async (key: string) => {
        await removeAuxData(key);
      },
    };
  }

  return {
    getItem: (key: string) => {
      try {
        return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
      } catch {
        return null;
      }
    },
    setItem: (key: string, value: string) => {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(key, value);
        }
      } catch {
        // ignore quota errors
      }
    },
    removeItem: (key: string) => {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem(key);
        }
      } catch {
        // ignore storage errors
      }
    },
  };
}

let cachedClient: SupabaseClient | null | undefined;

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient !== undefined) {
    return cachedClient;
  }

  const config = getSupabaseConfig();
  if (!config.configured) {
    cachedClient = null;
    return null;
  }

  cachedClient = createClient(config.url, config.anonKey, {
    auth: {
      storage: createAuthStorageAdapter(),
      storageKey: SUPABASE_AUTH_STORAGE_KEY,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
    global: {
      fetch: createSafeSupabaseFetch(),
    },
    realtime: {
      params: {
        eventsPerSecond: 4,
      },
    },
  });

  return cachedClient;
}
