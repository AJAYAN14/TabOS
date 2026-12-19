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
];

/** 离线基准汇率（以 USD = 1 为参考），断网或接口超时时作为回退。 */
const FALLBACK_USD_RATES: Record<string, number> = {
  USD: 1,
  CNY: 7.25,
  EUR: 0.92,
  JPY: 153.5,
  HKD: 7.78,
  GBP: 0.79,
  KRW: 1385,
};

interface CachedRates {
  base: string;
  rates: Record<string, number>;
  fetchedAt: number;
  isOfflineFallback: boolean;
}

const RATE_TTL_MS = 12 * 60 * 60 * 1000;
const memoryCache = new Map<string, CachedRates>();

export function getFallbackRates(base: string): Record<string, number> {
  const basePerUsd = FALLBACK_USD_RATES[base] ?? 1;
  const result: Record<string, number> = {};
  for (const [code, usdRate] of Object.entries(FALLBACK_USD_RATES)) {
    result[code] = usdRate / basePerUsd;
  }
  return result;
}

export async function fetchCurrencyRates(base = 'USD'): Promise<CachedRates> {
  const upperBase = base.toUpperCase();
  const cached = memoryCache.get(upperBase);
  if (cached && !cached.isOfflineFallback && Date.now() - cached.fetchedAt < RATE_TTL_MS) {
    return cached;
  }

  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(upperBase)}`);
    if (!res.ok) throw new Error('HTTP error');
    const json = (await res.json()) as { result?: string; rates?: Record<string, number> };
    if (json?.result === 'success' && json.rates && typeof json.rates === 'object') {
      const entry: CachedRates = {
        base: upperBase,
        rates: json.rates,
        fetchedAt: Date.now(),
        isOfflineFallback: false,
      };
      memoryCache.set(upperBase, entry);
      return entry;
    }
  } catch {
    // 断网或请求受限时静默降级到离线基准表
  }

  const fallback: CachedRates = {
    base: upperBase,
    rates: getFallbackRates(upperBase),
    fetchedAt: Date.now(),
    isOfflineFallback: true,
  };
  memoryCache.set(upperBase, fallback);
  return fallback;
}
