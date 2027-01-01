import { loadAuxData, saveAuxData } from './storage';
import { fetchWithTimeout } from './fetchUtils';

export interface CurrencyOption {
  code: string;
  nameZh: string;
  nameEn: string;
  symbol: string;
}

export const SUPPORTED_CURRENCIES: CurrencyOption[] = [
  { code: 'CNY', nameZh: '人民币', nameEn: 'CNY', symbol: '¥' },
  { code: 'USD', nameZh: '美元', nameEn: 'USD', symbol: '$' },
  { code: 'EUR', nameZh: '欧元', nameEn: 'EUR', symbol: '€' },
  { code: 'JPY', nameZh: '日元', nameEn: 'JPY', symbol: '¥' },
  { code: 'HKD', nameZh: '港币', nameEn: 'HKD', symbol: 'HK$' },
  { code: 'GBP', nameZh: '英镑', nameEn: 'GBP', symbol: '£' },
  { code: 'KRW', nameZh: '韩元', nameEn: 'KRW', symbol: '₩' },
  { code: 'TWD', nameZh: '新台币', nameEn: 'TWD', symbol: 'NT$' },
  { code: 'SGD', nameZh: '新加坡元', nameEn: 'SGD', symbol: 'S$' },
  { code: 'AUD', nameZh: '澳元', nameEn: 'AUD', symbol: 'A$' },
  { code: 'CAD', nameZh: '加元', nameEn: 'CAD', symbol: 'C$' },
  { code: 'CHF', nameZh: '瑞士法郎', nameEn: 'CHF', symbol: 'CHF' },
  { code: 'THB', nameZh: '泰铢', nameEn: 'THB', symbol: '฿' },
  { code: 'MOP', nameZh: '澳门元', nameEn: 'MOP', symbol: 'MOP$' },
  { code: 'NZD', nameZh: '新西兰元', nameEn: 'NZD', symbol: 'NZ$' },
  { code: 'RUB', nameZh: '卢布', nameEn: 'RUB', symbol: '₽' },
];

/** 离线基准汇率（以 USD = 1 为参考），断网且无历史缓存时作为兜底。 */
const FALLBACK_USD_RATES: Record<string, number> = {
  USD: 1,
  CNY: 7.25,
  EUR: 0.92,
  JPY: 153.5,
  HKD: 7.78,
  GBP: 0.79,
  KRW: 1385,
  TWD: 32.3,
  SGD: 1.34,
  AUD: 1.53,
  CAD: 1.39,
  CHF: 0.88,
  THB: 34.6,
  MOP: 8.01,
  NZD: 1.68,
  RUB: 97.5,
};

export interface CachedRates {
  base: string;
  rates: Record<string, number>;
  fetchedAt: number;
  timeLastUpdateUtc?: string;
  isOfflineFallback: boolean;
  isPersistedCache?: boolean;
}

const RATE_TTL_MS = 12 * 60 * 60 * 1000;
const CURRENCY_CACHE_KEY = 'tabos_currency_rates_v1';
const memoryCache = new Map<string, CachedRates>();

function isValidCachedRates(value: unknown): value is CachedRates {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<CachedRates>;
  return (
    typeof candidate.base === 'string' &&
    typeof candidate.fetchedAt === 'number' &&
    candidate.rates !== null &&
    typeof candidate.rates === 'object'
  );
}

async function readPersistedMap(): Promise<Record<string, CachedRates>> {
  const data = await loadAuxData<Record<string, CachedRates>>(CURRENCY_CACHE_KEY);
  if (!data || typeof data !== 'object') return {};
  return data;
}

async function writePersistedEntry(base: string, entry: CachedRates): Promise<void> {
  const map = await readPersistedMap();
  map[base] = entry;
  await saveAuxData(CURRENCY_CACHE_KEY, map);
}

export function getFallbackRates(base: string): Record<string, number> {
  const basePerUsd = FALLBACK_USD_RATES[base.toUpperCase()] ?? 1;
  const result: Record<string, number> = {};
  for (const [code, usdRate] of Object.entries(FALLBACK_USD_RATES)) {
    result[code] = usdRate / basePerUsd;
  }
  return result;
}

export function formatRateUpdateDate(
  entry: Pick<CachedRates, 'fetchedAt' | 'timeLastUpdateUtc' | 'isOfflineFallback'>,
  lang: string
): string {
  const isZh = lang === 'zh-CN' || lang === 'zh-TW';
  if (entry.isOfflineFallback) {
    return isZh ? '离线参考汇率 · 联网后自动更新' : 'Offline reference rates';
  }
  const sourceTime = entry.timeLastUpdateUtc ? Date.parse(entry.timeLastUpdateUtc) : entry.fetchedAt;
  const date = Number.isFinite(sourceTime) ? new Date(sourceTime) : new Date(entry.fetchedAt);
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  return isZh
    ? `汇率更新于 ${y}年${m}月${d}日（参考汇率）`
    : `Rates updated ${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const inFlightRequests = new Map<string, Promise<CachedRates>>();

export async function fetchCurrencyRates(base = 'USD', forceRefresh = false): Promise<CachedRates> {
  const upperBase = base.toUpperCase();
  const cachedMem = memoryCache.get(upperBase);
  if (
    !forceRefresh &&
    cachedMem &&
    !cachedMem.isOfflineFallback &&
    Date.now() - cachedMem.fetchedAt < RATE_TTL_MS
  ) {
    return cachedMem;
  }

  let persistedEntry: CachedRates | null = null;
  if (!forceRefresh) {
    const persistedMap = await readPersistedMap();
    const candidate = persistedMap[upperBase];
    if (isValidCachedRates(candidate) && !candidate.isOfflineFallback) {
      persistedEntry = candidate;
      if (Date.now() - candidate.fetchedAt < RATE_TTL_MS) {
        const freshCache: CachedRates = { ...candidate, isPersistedCache: true };
        memoryCache.set(upperBase, freshCache);
        return freshCache;
      }
    }
  } else {
    const persistedMap = await readPersistedMap();
    const candidate = persistedMap[upperBase];
    if (isValidCachedRates(candidate) && !candidate.isOfflineFallback) {
      persistedEntry = candidate;
    }
  }

  const existing = inFlightRequests.get(upperBase);
  if (existing) return existing;

  const task = (async (): Promise<CachedRates> => {
    try {
      const res = await fetchWithTimeout(
        `https://open.er-api.com/v6/latest/${encodeURIComponent(upperBase)}`,
        { credentials: 'omit' },
        10_000
      );
      if (!res.ok) throw new Error('HTTP error');
      const json = (await res.json()) as {
        result?: string;
        rates?: Record<string, number>;
        time_last_update_utc?: string;
      };
      if (json?.result === 'success' && json.rates && typeof json.rates === 'object') {
        const entry: CachedRates = {
          base: upperBase,
          rates: json.rates,
          fetchedAt: Date.now(),
          timeLastUpdateUtc: json.time_last_update_utc,
          isOfflineFallback: false,
          isPersistedCache: false,
        };
        memoryCache.set(upperBase, entry);
        void writePersistedEntry(upperBase, entry);
        return entry;
      }
    } catch {
      // 断网或请求受限时优先回退上次持久化成功缓存，其次降级到离线基准表
    }

    if (persistedEntry) {
      const staleEntry: CachedRates = { ...persistedEntry, isPersistedCache: true };
      memoryCache.set(upperBase, staleEntry);
      return staleEntry;
    }

    const fallback: CachedRates = {
      base: upperBase,
      rates: getFallbackRates(upperBase),
      fetchedAt: Date.now(),
      isOfflineFallback: true,
      isPersistedCache: false,
    };
    memoryCache.set(upperBase, fallback);
    return fallback;
  })();

  inFlightRequests.set(upperBase, task);
  try {
    return await task;
  } finally {
    inFlightRequests.delete(upperBase);
  }
}
