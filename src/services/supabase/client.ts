import { createClient, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js';
import { isExtensionStorageAvailable, loadAuxData, saveAuxData } from '../../platform/storage';
import type { SupabaseRuntimeConfig } from './types';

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
        try {
          await chrome.storage.local.remove(key);
        } catch {
          // ignore removal errors
        }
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
      storageKey: 'tabos_supabase_auth_v1',
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
    realtime: {
      params: {
        eventsPerSecond: 4,
      },
    },
  });

  return cachedClient;
}
