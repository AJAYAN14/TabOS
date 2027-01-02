import type {
  AiQuotaAccountConfig,
  AiQuotaBalance,
  AiQuotaSnapshot,
  AiQuotaWindow,
} from '../types';
import {
  clampQuotaPercent,
  getAiQuotaProviderMeta,
  normalizeQuotaStatus,
} from '../engine/aiQuota';

const REQUEST_TIMEOUT_MS = 10_000;

type JsonObject = Record<string, unknown>;

export interface AntigravityTokenCacheEntry {
  accessToken: string;
  expiresAt: number;
}

export interface AiQuotaFetchDeps {
  getCookie?: (url: string, name: string) => Promise<string | null>;
  getCachedClaudeOrgId?: () => Promise<string | null>;
  setCachedClaudeOrgId?: (orgId: string | null) => Promise<void>;
  getCachedAntigravityToken?: (refreshToken: string) => Promise<AntigravityTokenCacheEntry | null>;
  setCachedAntigravityToken?: (
    refreshToken: string,
    entry: AntigravityTokenCacheEntry | null
  ) => Promise<void>;
}

const isObj = (v: unknown): v is JsonObject =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);

const asObj = (v: unknown): JsonObject | null => (isObj(v) ? v : null);

const asArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const readStr = (v: unknown): string | null =>
  typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;

const readNum = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const cleaned = v.trim().replace(/%$/, '');
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

const readBool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

const firstStr = (...values: unknown[]): string | null => {
  for (const v of values) {
    const s = readStr(v);
    if (s) return s;
  }
  return null;
};

const toIso = (ms: number): string | null => {
  const d = new Date(ms);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
};

const epochToIso = (v: unknown): string | null => {
  const n = readNum(v);
  if (n !== null && n > 0) {
    return toIso(n > 10_000_000_000 ? n : n * 1000);
  }
  const s = readStr(v);
  if (!s) return null;
  const parsed = new Date(s);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
};

const pctFromUsedLimit = (used: number | null, limit: number | null): number | null => {
  if (used === null || limit === null || limit <= 0) return null;
  return clampQuotaPercent((used / limit) * 100);
};

const ratioOrPct = (v: unknown): number | null => {
  const n = readNum(v);
  if (n === null) return null;
  return clampQuotaPercent(n > 0 && n <= 1 ? n * 100 : n);
};

const fmtUsd = (amount: number): string =>
  `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtMoney = (amount: number, currency?: string): string => {
  const num = amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const cur = (currency ?? '').toUpperCase();
  if (cur === 'CNY' || cur === 'RMB') return `¥${num}`;
  if (cur === 'USD') return `$${num}`;
  return cur ? `${num} ${cur}` : num;
};

function makeSnapshot(
  account: AiQuotaAccountConfig,
  partial: {
    plan?: string;
    summary?: string;
    windows?: AiQuotaWindow[];
    balances?: AiQuotaBalance[];
    models?: AiQuotaWindow[];
    rateLimited?: boolean;
  }
): AiQuotaSnapshot {
  const windows = partial.windows ?? [];
  const balances = partial.balances ?? [];
  const maxPct = windows.length > 0 ? Math.max(...windows.map((w) => w.percentage)) : 0;
  return {
    accountId: account.id,
    providerId: account.providerId,
    status: normalizeQuotaStatus(maxPct, partial.rateLimited),
    plan: partial.plan,
    summary: partial.summary,
    windows,
    balances,
    models: partial.models?.length ? partial.models : undefined,
    updatedAt: Date.now(),
  };
}

function makeErrorSnapshot(
  account: AiQuotaAccountConfig,
  status: 'auth-required' | 'error',
  error: string
): AiQuotaSnapshot {
  return {
    accountId: account.id,
    providerId: account.providerId,
    status,
    windows: [],
    balances: [],
    error,
    updatedAt: Date.now(),
  };
}

interface HttpJsonResult {
  ok: boolean;
  status: number;
  challenged: boolean;
  data: JsonObject | null;
  raw?: unknown;
}

async function fetchJson(
  url: string,
  init: RequestInit = {},
  includeCredentials = false
): Promise<HttpJsonResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      credentials: includeCredentials ? 'include' : 'omit',
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.headers ?? {}),
      },
      signal: controller.signal,
    });
    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    const challenged =
      res.headers.get('cf-mitigated') !== null ||
      (!res.ok && contentType.includes('text/html'));
    if (!res.ok) {
      return { ok: false, status: res.status, challenged, data: null };
    }
    const raw: unknown = await res.json();
    return {
      ok: true,
      status: res.status,
      challenged: false,
      data: asObj(raw) ?? { value: raw },
      raw,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(
  url: string,
  init: RequestInit = {},
  includeCredentials = false
): Promise<{ ok: boolean; status: number; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      credentials: includeCredentials ? 'include' : 'omit',
      ...init,
      signal: controller.signal,
    });
    const text = res.ok ? await res.text() : '';
    return { ok: res.ok, status: res.status, text };
  } finally {
    clearTimeout(timer);
  }
}

/* ==================== 纯解析器（可独立单测） ==================== */

export function parseClaudeUsage(account: AiQuotaAccountConfig, raw: JsonObject): AiQuotaSnapshot | null {
  const windows: AiQuotaWindow[] = [];
  const fiveHour = asObj(raw.five_hour);
  if (fiveHour && readNum(fiveHour.utilization) !== null) {
    windows.push({
      id: 'session',
      label: '5小时窗口',
      percentage: clampQuotaPercent(readNum(fiveHour.utilization) ?? 0),
      resetsAt: readStr(fiveHour.resets_at),
    });
  }
  const sevenDay = asObj(raw.seven_day);
  if (sevenDay && readNum(sevenDay.utilization) !== null) {
    windows.push({
      id: 'weekly',
      label: '每周窗口',
      percentage: clampQuotaPercent(readNum(sevenDay.utilization) ?? 0),
      resetsAt: readStr(sevenDay.resets_at),
    });
  }

  const models: AiQuotaWindow[] = [];
  const scopedPairs: Array<[string, string]> = [
    ['seven_day_sonnet', 'Sonnet · 7天'],
    ['seven_day_opus', 'Opus · 7天'],
    ['seven_day_oauth_apps', 'OAuth · 7天'],
  ];
  for (const [key, label] of scopedPairs) {
    const entry = asObj(raw[key]);
    const util = entry ? readNum(entry.utilization) : null;
    if (entry && util !== null) {
      models.push({
        id: `claude:${key}`,
        label,
        percentage: clampQuotaPercent(util),
        resetsAt: readStr(entry.resets_at),
      });
    }
  }
  asArr(raw.limits).forEach((item, idx) => {
    const obj = asObj(item);
    const model = asObj(asObj(obj?.scope)?.model);
    const displayName = readStr(model?.display_name);
    const pct = readNum(obj?.percent);
    if (!obj || !displayName || pct === null) return;
    const tag = obj.group === 'session' ? '5小时' : '7天';
    models.push({
      id: `claude:limit:${idx}`,
      label: `${displayName} · ${tag}`,
      percentage: clampQuotaPercent(pct),
      resetsAt: readStr(obj.resets_at),
    });
  });

  if (windows.length === 0 && models.length === 0) return null;
  return makeSnapshot(account, { plan: 'Claude 订阅', windows, models });
}

export function parseCodexUsage(account: AiQuotaAccountConfig, raw: JsonObject): AiQuotaSnapshot | null {
  const rate = asObj(raw.rate_limit);
  if (!rate) return null;

  const parseWin = (slot: unknown, id: string, defaultLabel: string): AiQuotaWindow | null => {
    const w = asObj(slot);
    if (!w) return null;
    const pct = readNum(w.used_percent);
    if (pct === null) return null;
    const resetAt = readNum(w.reset_at);
    const resetAfter = readNum(w.reset_after_seconds);
    const resetsAt =
      resetAt !== null
        ? toIso(resetAt * 1000)
        : resetAfter !== null
        ? toIso(Date.now() + resetAfter * 1000)
        : null;
    const sec = readNum(w.limit_window_seconds);
    let label = defaultLabel;
    if (sec && sec > 0) {
      const hours = Math.max(1, Math.round(sec / 3600));
      label = hours >= 48 ? `${Math.round(hours / 24)}天窗口` : `${hours}小时窗口`;
    }
    return { id, label, percentage: clampQuotaPercent(pct), resetsAt };
  };

  const windows: AiQuotaWindow[] = [];
  const primary = parseWin(rate.primary_window, 'session', '5小时窗口');
  const secondary = parseWin(rate.secondary_window, 'weekly', '每周窗口');
  if (primary) windows.push(primary);
  if (secondary) windows.push(secondary);

  const models: AiQuotaWindow[] = [];
  const add = raw.additional_rate_limits;
  if (Array.isArray(add)) {
    add.forEach((entry, idx) => {
      const obj = asObj(entry);
      const rl = asObj(obj?.rate_limit);
      if (!obj || !rl) return;
      const name = firstStr(obj.limit_name, obj.metered_feature) ?? `附加限额 ${idx + 1}`;
      const p = parseWin(rl.primary_window, `add:${idx}:p`, `${name} · 5h`);
      const s = parseWin(rl.secondary_window, `add:${idx}:s`, `${name} · 7d`);
      if (p) models.push({ ...p, label: `${name} · ${p.label}` });
      if (s) models.push({ ...s, label: `${name} · ${s.label}` });
    });
  }

  if (windows.length === 0 && models.length === 0) return null;
  const resetCredits = readNum(asObj(raw.rate_limit_reset_credits)?.available_count);
  return makeSnapshot(account, {
    plan: 'Codex 订阅',
    windows,
    models,
    summary: resetCredits !== null ? `可用重置次数：${resetCredits}` : undefined,
  });
}

export function parseCursorUsage(account: AiQuotaAccountConfig, raw: JsonObject): AiQuotaSnapshot | null {
  const plan = readStr(raw.membershipType) ?? 'Cursor';
  if (readBool(raw.isUnlimited) === true) {
    return makeSnapshot(account, { plan, summary: '无限制套餐', windows: [] });
  }
  const resetsAt = readStr(raw.billingCycleEnd);
  const ind = asObj(raw.individualUsage);
  const team = asObj(raw.teamUsage);
  const candidates: Array<[string, string, unknown]> = [
    ['plan', '账单周期套餐', ind?.plan],
    ['overall', '个人上限', ind?.overall],
    ['team-pool', '团队共享池', team?.pooled],
    ['on-demand', '按需消费', ind?.onDemand],
  ];
  const windows: AiQuotaWindow[] = [];
  for (const [id, label, candidate] of candidates) {
    const u = asObj(candidate);
    if (!u || readBool(u.enabled) === false) continue;
    const used = readNum(u.used);
    const limit = readNum(u.limit);
    const pct =
      readNum(u.totalPercentUsed) ??
      readNum(u.autoPercentUsed) ??
      readNum(u.apiPercentUsed) ??
      pctFromUsedLimit(used, limit);
    if (pct === null && used === null) continue;
    const countLabel =
      used !== null
        ? limit !== null && limit > 0
          ? `${fmtUsd(used / 100)} / ${fmtUsd(limit / 100)}`
          : fmtUsd(used / 100)
        : undefined;
    windows.push({
      id,
      label,
      percentage: clampQuotaPercent(pct ?? 0),
      resetsAt,
      countLabel,
    });
  }
  if (windows.length === 0) return null;
  return makeSnapshot(account, { plan, windows });
}

export function parseMiniMaxUsage(account: AiQuotaAccountConfig, raw: JsonObject): AiQuotaSnapshot | null {
  const payload = asObj(raw.data) ?? raw;
  const rows = asArr(payload.model_remains).map(asObj).filter((x): x is JsonObject => Boolean(x));
  const windows: AiQuotaWindow[] = [];
  const models: AiQuotaWindow[] = [];

  rows.forEach((row, idx) => {
    const name = readStr(row.model_name) ?? `模型 ${idx + 1}`;
    if (name.toLowerCase() === 'video') return;
    const buildPeriod = (period: 'interval' | 'weekly'): AiQuotaWindow | null => {
      const prefix = period === 'interval' ? 'current_interval' : 'current_weekly';
      const total = readNum(row[`${prefix}_total_count`]);
      const usedCount = readNum(row[`${prefix}_used_count`]);
      const remaining = readNum(row[`${prefix}_remains_count`] ?? row[`${prefix}_usage_count`]);
      const remPct = ratioOrPct(row[`${prefix}_remaining_percent`]);
      const usedPct = ratioOrPct(row[`${prefix}_used_percent`]);
      const used =
        usedCount !== null
          ? usedCount
          : total !== null && total > 0 && remaining !== null
          ? Math.max(0, total - remaining)
          : null;
      const pct =
        pctFromUsedLimit(used, total) ??
        usedPct ??
        (remPct !== null ? clampQuotaPercent(100 - remPct) : null);
      if (pct === null) return null;
      const resetField = period === 'interval' ? 'end_time' : 'weekly_end_time';
      const remainsSec = readNum(row[period === 'interval' ? 'remains_time' : 'weekly_remains_time']);
      const resetsAt =
        epochToIso(row[resetField]) ??
        (remainsSec !== null && remainsSec > 0 ? toIso(Date.now() + remainsSec * 1000) : null);
      return {
        id: `minimax:${idx}:${period}`,
        label: period === 'interval' ? `${name} · 滚动窗口` : `${name} · 每周窗口`,
        percentage: clampQuotaPercent(pct),
        resetsAt,
        ...(used !== null ? { used } : {}),
        ...(total !== null && total > 0 ? { limit: total } : {}),
      };
    };

    const s = buildPeriod('interval');
    const w = buildPeriod('weekly');
    if (s) {
      if (windows.length === 0) windows.push({ ...s, label: '滚动窗口' });
      else models.push(s);
    }
    if (w) {
      if (windows.length < 2) windows.push({ ...w, label: '每周窗口' });
      else models.push(w);
    }
  });

  if (windows.length === 0) return null;
  const plan =
    firstStr(
      payload.current_subscribe_title,
      payload.plan_name,
      payload.combo_title,
      payload.current_plan_title
    ) ?? 'Token Plan';
  return makeSnapshot(account, { plan, windows, models });
}

export function parseKimiCodeUsage(account: AiQuotaAccountConfig, raw: JsonObject): AiQuotaSnapshot | null {
  const windows: AiQuotaWindow[] = [];

  // 兼容网页版 GetUsages（usages 数组）与 API Key 版（usage + limits）
  const usagesArr = asArr(raw.usages).map(asObj).filter((x): x is JsonObject => Boolean(x));
  const feature = usagesArr.find((u) => u.scope === 'FEATURE_CODING') ?? usagesArr[0];
  if (feature) {
    const limits = asArr(feature.limits).map(asObj).filter((x): x is JsonObject => Boolean(x));
    const firstLimit = limits[0] ? asObj(limits[0].detail) : null;
    if (firstLimit) {
      const used = readNum(firstLimit.used);
      const limit = readNum(firstLimit.limit);
      const pct = pctFromUsedLimit(used, limit);
      if (pct !== null) {
        windows.push({
          id: 'session',
          label: '5小时窗口',
          percentage: pct,
          resetsAt: firstStr(firstLimit.resetTime, firstLimit.resetAt, firstLimit.reset_time),
          used: used ?? undefined,
          limit: limit ?? undefined,
        });
      }
    }
    const detail = asObj(feature.detail);
    if (detail) {
      const used = readNum(detail.used);
      const limit = readNum(detail.limit);
      const pct = pctFromUsedLimit(used, limit);
      if (pct !== null) {
        windows.push({
          id: 'weekly',
          label: '每周窗口',
          percentage: pct,
          resetsAt: firstStr(detail.resetTime, detail.resetAt, detail.reset_time),
          used: used ?? undefined,
          limit: limit ?? undefined,
        });
      }
    }
  } else {
    const usage = asObj(raw.usage);
    if (usage) {
      const used = readNum(usage.used);
      const limit = readNum(usage.limit);
      const pct = pctFromUsedLimit(used, limit);
      if (pct !== null) {
        windows.push({
          id: 'weekly',
          label: '周期额度',
          percentage: pct,
          resetsAt: readStr(usage.resetTime),
          used: used ?? undefined,
          limit: limit ?? undefined,
        });
      }
    }
    asArr(raw.limits).forEach((entry, idx) => {
      const obj = asObj(entry);
      const detail = asObj(obj?.detail);
      if (!detail) return;
      const limit = readNum(detail.limit);
      const remaining = readNum(detail.remaining);
      const used =
        limit !== null && remaining !== null ? Math.max(0, limit - remaining) : readNum(detail.used);
      const pct = pctFromUsedLimit(used, limit);
      if (pct !== null) {
        windows.unshift({
          id: `rate:${idx}`,
          label: '滚动限额',
          percentage: pct,
          resetsAt: readStr(detail.resetTime),
          used: used ?? undefined,
          limit: limit ?? undefined,
        });
      }
    });
  }

  if (windows.length === 0) return null;
  return makeSnapshot(account, { plan: 'Kimi Coding', windows });
}

export function parseDeepSeekUsage(account: AiQuotaAccountConfig, raw: JsonObject): AiQuotaSnapshot | null {
  const infos = asArr(raw.balance_infos).map(asObj).filter((x): x is JsonObject => Boolean(x));
  if (infos.length === 0) return null;
  const balances: AiQuotaBalance[] = [];
  for (const info of infos) {
    const currency = readStr(info.currency) ?? 'CNY';
    const total = readNum(info.total_balance);
    const granted = readNum(info.granted_balance);
    const topped = readNum(info.topped_up_balance);
    if (total !== null) {
      const parts: string[] = [];
      if (topped !== null) parts.push(`充值 ${fmtMoney(topped, currency)}`);
      if (granted !== null) parts.push(`赠送 ${fmtMoney(granted, currency)}`);
      balances.push({
        label: `总余额 (${currency})`,
        amount: fmtMoney(total, currency),
        currency,
        detail: parts.join(' · ') || undefined,
      });
    }
  }
  if (balances.length === 0) return null;
  return makeSnapshot(account, {
    plan: 'DeepSeek API',
    balances,
    summary: balances[0].amount,
  });
}

export function parseOpenRouterUsage(
  account: AiQuotaAccountConfig,
  keyData: JsonObject | null,
  creditsData: JsonObject | null
): AiQuotaSnapshot | null {
  const key = asObj(keyData?.data) ?? keyData;
  const credits = asObj(creditsData?.data) ?? creditsData;
  const windows: AiQuotaWindow[] = [];
  const balances: AiQuotaBalance[] = [];

  if (key) {
    const limit = readNum(key.limit);
    const usage = readNum(key.usage);
    const remaining = readNum(key.limit_remaining);
    if (limit !== null && limit > 0 && usage !== null) {
      windows.push({
        id: 'key-limit',
        label: 'Key 额度上限',
        percentage: clampQuotaPercent((usage / limit) * 100),
        resetsAt: null,
        countLabel: `${fmtUsd(usage)} / ${fmtUsd(limit)}`,
      });
    }
    if (remaining !== null) {
      balances.push({ label: 'Key 剩余额度', amount: fmtUsd(remaining), currency: 'USD' });
    } else if (usage !== null) {
      balances.push({ label: 'Key 累计消费', amount: fmtUsd(usage), currency: 'USD' });
    }
  }

  if (credits) {
    const total = readNum(credits.total_credits);
    const used = readNum(credits.total_usage) ?? 0;
    if (total !== null && total > 0) {
      const rem = Math.max(0, total - used);
      balances.unshift({
        label: '账户 Credits 余额',
        amount: fmtUsd(rem),
        currency: 'USD',
        detail: `已用 ${fmtUsd(used)} / 总计 ${fmtUsd(total)}`,
      });
      if (windows.length === 0) {
        windows.push({
          id: 'credits',
          label: 'Credits 消耗',
          percentage: clampQuotaPercent((used / total) * 100),
          resetsAt: null,
          countLabel: `${fmtUsd(used)} / ${fmtUsd(total)}`,
        });
      }
    }
  }

  if (windows.length === 0 && balances.length === 0) return null;
  return makeSnapshot(account, {
    plan: readStr(key?.label) ?? 'OpenRouter',
    windows,
    balances,
    summary: balances[0]?.amount,
  });
}

export function parseGlmUsage(account: AiQuotaAccountConfig, raw: JsonObject): AiQuotaSnapshot | null {
  const payload = asObj(raw.data);
  if (!payload) return null;
  const limits = asArr(payload.limits).map(asObj).filter((x): x is JsonObject => Boolean(x));
  const windows: AiQuotaWindow[] = [];

  limits.forEach((entry, idx) => {
    const total = readNum(entry.usage);
    const remaining = readNum(entry.remaining);
    const current = readNum(entry.currentValue);
    const used =
      total !== null && total > 0 && remaining !== null
        ? Math.max(total - remaining, current ?? 0)
        : current;
    const pct =
      total !== null && total > 0 && used !== null
        ? clampQuotaPercent((used / total) * 100)
        : readNum(entry.percentage);
    if (pct === null) return;
    const type = readStr(entry.type) ?? 'QUOTA';
    const label =
      type === 'TIME_LIMIT'
        ? 'MCP 限额'
        : idx === 0
        ? '滚动窗口'
        : idx === 1
        ? '每周窗口'
        : `限额 ${idx + 1}`;
    windows.push({
      id: `glm:${idx}`,
      label,
      percentage: clampQuotaPercent(pct),
      resetsAt: epochToIso(entry.nextResetTime),
      used: used ?? undefined,
      limit: total && total > 0 ? total : undefined,
    });
  });

  if (windows.length === 0) return null;
  const plan =
    firstStr(payload.planName, payload.plan, payload.packageName, payload.level) ?? 'GLM Coding';
  return makeSnapshot(account, { plan, windows });
}

export function parseCopilotUsage(account: AiQuotaAccountConfig, raw: JsonObject): AiQuotaSnapshot | null {
  const snaps = asObj(raw.quota_snapshots);
  if (!snaps) return null;
  const resetsAt = epochToIso(raw.quota_reset_date);
  const windows: AiQuotaWindow[] = [];
  const mapping: Array<[string, string]> = [
    ['premium_interactions', '高级模型请求'],
    ['chat', '对话额度'],
    ['completions', '代码补全'],
  ];
  for (const [key, label] of mapping) {
    const s = asObj(snaps[key]);
    if (!s) continue;
    if (readBool(s.unlimited) === true) {
      windows.push({ id: key, label, percentage: 0, resetsAt, countLabel: '无限制' });
      continue;
    }
    const ent = readNum(s.entitlement);
    const rem = readNum(s.remaining);
    const pctRem = readNum(s.percent_remaining);
    const pctUsed =
      pctRem !== null
        ? clampQuotaPercent(100 - pctRem)
        : ent !== null && ent > 0 && rem !== null
        ? clampQuotaPercent(((ent - rem) / ent) * 100)
        : null;
    if (pctUsed === null) continue;
    windows.push({
      id: key,
      label,
      percentage: pctUsed,
      resetsAt,
      used: ent !== null && rem !== null ? Math.max(0, ent - rem) : undefined,
      limit: ent ?? undefined,
    });
  }
  if (windows.length === 0) return null;
  return makeSnapshot(account, {
    plan: readStr(raw.copilot_plan) ?? 'Copilot',
    windows,
  });
}

export function extractJsonPath(root: unknown, path: string): unknown {
  const trimmed = path.trim().replace(/^\$\.?/, '');
  if (!trimmed) return root;
  const segments = trimmed.split('.').filter(Boolean);
  let curr: unknown = root;
  for (const seg of segments) {
    if (curr === null || curr === undefined) return undefined;
    const arrMatch = /^([^[\]]+)\[(\d+)\]$/.exec(seg);
    if (arrMatch) {
      const obj = asObj(curr);
      if (!obj) return undefined;
      const arr = asArr(obj[arrMatch[1]]);
      curr = arr[Number(arrMatch[2])];
    } else if (/^\d+$/.test(seg) && Array.isArray(curr)) {
      curr = curr[Number(seg)];
    } else {
      const obj = asObj(curr);
      if (!obj) return undefined;
      curr = obj[seg];
    }
  }
  return curr;
}

export function parseCustomUsage(
  account: AiQuotaAccountConfig,
  raw: unknown,
  cfg: JsonObject
): AiQuotaSnapshot | null {
  const divisor = readNum(cfg.unit_divisor) ?? 1;
  const safeDivisor = divisor > 0 ? divisor : 1;
  const currency = readStr(cfg.currency) ?? undefined;
  const windows: AiQuotaWindow[] = [];
  const balances: AiQuotaBalance[] = [];

  asArr(cfg.windows).forEach((entry, idx) => {
    const w = asObj(entry);
    if (!w) return;
    const used = readNum(extractJsonPath(raw, readStr(w.used_path) ?? ''));
    const limit = readNum(extractJsonPath(raw, readStr(w.limit_path) ?? ''));
    const resetVal = w.reset_path ? extractJsonPath(raw, readStr(w.reset_path) ?? '') : null;
    const pct = pctFromUsedLimit(used, limit);
    if (pct === null) return;
    windows.push({
      id: `custom:w:${idx}`,
      label: readStr(w.label) ?? `窗口 ${idx + 1}`,
      percentage: pct,
      resetsAt: epochToIso(resetVal),
      used: used !== null ? used / safeDivisor : undefined,
      limit: limit !== null ? limit / safeDivisor : undefined,
    });
  });

  asArr(cfg.balances).forEach((entry, idx) => {
    const b = asObj(entry);
    if (!b) return;
    const val = readNum(extractJsonPath(raw, readStr(b.path) ?? ''));
    if (val === null) return;
    const sub = b.subtract_path ? readNum(extractJsonPath(raw, readStr(b.subtract_path) ?? '')) : null;
    const finalVal = (sub !== null ? val - sub : val) / safeDivisor;
    const fmt = readStr(b.format);
    const formatted =
      fmt === 'int'
        ? String(Math.round(finalVal))
        : fmt === 'raw'
        ? String(finalVal)
        : fmtMoney(finalVal, currency);
    balances.push({
      label: readStr(b.label) ?? `余额 ${idx + 1}`,
      amount: formatted,
      currency,
    });
  });

  if (windows.length === 0 && balances.length === 0) return null;
  return makeSnapshot(account, {
    plan: readStr(cfg.plan) ?? '自定义接口',
    windows,
    balances,
    summary: balances[0]?.amount,
  });
}

const ANTIGRAVITY_DAILY_BASE = 'https://daily-cloudcode-pa.googleapis.com';
const ANTIGRAVITY_CLOUD_BASE = 'https://cloudcode-pa.googleapis.com';
const ANTIGRAVITY_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ANTIGRAVITY_OAUTH_CLIENT_ID =
  '1071006060591-tmhssin2h21lcre235vtolojh4g403ep.apps.googleusercontent.com';
const ANTIGRAVITY_OAUTH_SECRET_PART1 = 'GOCSPX-';
const ANTIGRAVITY_OAUTH_SECRET_PART2 = 'K58FWR486LdLJ1mLB8sXC4z6qDAf';
const ANTIGRAVITY_EXPIRY_BUFFER_MS = 60_000;

const ANTIGRAVITY_BUCKET_SPECS: ReadonlyArray<{
  bucketId: string;
  id: string;
  label: string;
}> = [
  { bucketId: 'gemini-5h', id: 'gemini-session', label: 'Gemini · 5小时' },
  { bucketId: 'gemini-weekly', id: 'gemini-weekly', label: 'Gemini · 每周' },
  { bucketId: '3p-5h', id: 'claude-session', label: 'Claude · 5小时' },
  { bucketId: '3p-weekly', id: 'claude-weekly', label: 'Claude · 每周' },
];

const ANTIGRAVITY_MODEL_BLACKLIST = new Set<string>([
  'MODEL_CHAT_20706',
  'MODEL_CHAT_23310',
  'MODEL_GOOGLE_GEMINI_2_5_FLASH',
  'MODEL_GOOGLE_GEMINI_2_5_FLASH_THINKING',
  'MODEL_GOOGLE_GEMINI_2_5_FLASH_LITE',
  'MODEL_GOOGLE_GEMINI_2_5_PRO',
  'MODEL_PLACEHOLDER_M19',
  'MODEL_PLACEHOLDER_M9',
  'MODEL_PLACEHOLDER_M12',
]);

export interface AntigravityCredential {
  accessToken: string;
  refreshToken: string;
  expiryMs: number | null;
}

function decodeBase64Utf8(encoded: string): string | null {
  const cleaned = encoded.trim().replace(/\s+/g, '');
  if (!cleaned) return null;
  let normalized = cleaned.replace(/-/g, '+').replace(/_/g, '/');
  const rem = normalized.length % 4;
  if (rem > 0) {
    normalized += '='.repeat(4 - rem);
  }
  try {
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return null;
  }
}

function parseAntigravityExpiryMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value > 10_000_000_000 ? value : value * 1000;
  }
  const str = readStr(value);
  if (!str) return null;
  const num = Number(str);
  if (Number.isFinite(num) && num > 0) {
    return num > 10_000_000_000 ? num : num * 1000;
  }
  const parsed = Date.parse(str);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseAntigravityBareToken(raw: string): AntigravityCredential | null {
  let token = raw.trim();
  if (/^bearer\s+/i.test(token)) {
    token = token.replace(/^bearer\s+/i, '').trim();
  }
  if (!token) return null;
  if (token.startsWith('1//')) {
    return { accessToken: '', refreshToken: token, expiryMs: null };
  }
  return { accessToken: token, refreshToken: '', expiryMs: null };
}

function parseAntigravityCredentialFromJson(value: unknown): AntigravityCredential | null {
  const obj = asObj(value);
  if (!obj) return null;
  const source = asObj(obj.token) ?? obj;
  const accessToken =
    firstStr(
      source.access_token,
      source.accessToken,
      source.token,
      source.id_token,
      source.idToken,
      source.bearerToken,
      source.auth_token,
      source.authToken
    ) ?? '';
  const refreshToken = firstStr(source.refresh_token, source.refreshToken) ?? '';
  if (!accessToken && !refreshToken) {
    for (const nestedKey of ['tokens', 'oauth', 'oauth2', 'credentials', 'auth']) {
      if (nestedKey in obj) {
        const nested = parseAntigravityCredentialFromJson(obj[nestedKey]);
        if (nested) return nested;
      }
    }
    return null;
  }
  const expiryMs =
    parseAntigravityExpiryMs(source.expiry) ??
    parseAntigravityExpiryMs(source.expiry_date) ??
    parseAntigravityExpiryMs(source.expires_at) ??
    parseAntigravityExpiryMs(source.expiresAt);
  return { accessToken, refreshToken, expiryMs };
}

export function parseAntigravityCredential(raw: string): AntigravityCredential | null {
  let text = raw.replace(/^\ufeff/, '').trim();
  if (!text) return null;

  if (text.startsWith('go-keyring-base64:')) {
    const decoded = decodeBase64Utf8(text.slice('go-keyring-base64:'.length));
    if (!decoded) return null;
    text = decoded.replace(/^\ufeff/, '').trim();
    if (!text) return null;
  }

  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(text);
      return parseAntigravityCredentialFromJson(parsed);
    } catch {
      return null;
    }
  }

  if (text.startsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(text);
      return typeof parsed === 'string' ? parseAntigravityBareToken(parsed) : null;
    } catch {
      return null;
    }
  }

  return parseAntigravityBareToken(text);
}

function normalizeAntigravityPlan(raw: string): string {
  const lower = raw.toLowerCase();
  for (const tier of ['Ultra', 'Pro', 'Free']) {
    if (lower.includes(tier.toLowerCase())) return tier;
  }
  return raw;
}

export function parseAntigravityCodeAssist(raw: JsonObject): {
  plan: string;
  project: string;
  rejects: boolean;
} {
  let plan = '';
  for (const tierKey of ['paidTier', 'currentTier']) {
    const tier = asObj(raw[tierKey]);
    const name = tier ? readStr(tier.name) : null;
    if (name) {
      plan = normalizeAntigravityPlan(name);
      break;
    }
  }

  let project = '';
  const rawProject = raw.cloudaicompanionProject;
  if (typeof rawProject === 'string') {
    project = rawProject.trim();
  } else {
    const projObj = asObj(rawProject);
    if (projObj) {
      project = firstStr(projObj.id, projObj.projectId, projObj.project_id) ?? '';
    }
  }

  if (asObj(raw.currentTier) || project) {
    return { plan, project, rejects: false };
  }

  const rejects = asArr(raw.ineligibleTiers).some(
    (item) => readStr(asObj(item)?.reasonCode) === 'GOOGLE_TOS_NOT_SUPPORTED_BY_CLIENT'
  );
  return { plan, project, rejects };
}

function clampAntigravityFraction(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function readAntigravityBucketFraction(bucket: JsonObject): number | null {
  const direct = readNum(bucket.remainingFraction);
  if (direct !== null) return clampAntigravityFraction(direct);

  const remObj = asObj(bucket.remaining);
  if (remObj) {
    const nested = readNum(remObj.remainingFraction);
    if (nested !== null) return clampAntigravityFraction(nested);
    if (readStr(remObj.case) === 'remainingFraction') {
      const val = readNum(remObj.value);
      if (val !== null) return clampAntigravityFraction(val);
    }
    return null;
  }

  const bare = readNum(bucket.remaining);
  return bare !== null ? clampAntigravityFraction(bare) : null;
}

function makeAntigravityFractionWindow(
  id: string,
  label: string,
  remaining: number,
  resetTime: unknown
): AiQuotaWindow {
  const percentage = clampQuotaPercent(Math.round((1 - clampAntigravityFraction(remaining)) * 100));
  return {
    id,
    label,
    percentage,
    resetsAt: epochToIso(resetTime),
  };
}

export function parseAntigravityQuotaSummary(raw: JsonObject): {
  windows: AiQuotaWindow[];
  allFull: boolean;
} {
  let payload: JsonObject = raw;
  for (const key of ['response', 'summary']) {
    const nested = asObj(raw[key]);
    if (nested) {
      payload = nested;
      break;
    }
  }
  const groups = Array.isArray(payload.groups) ? payload.groups : asArr(raw.groups);

  const specByBucketId = new Set(ANTIGRAVITY_BUCKET_SPECS.map((s) => s.bucketId));
  const found = new Map<string, { remaining: number; resetTime: unknown }>();
  let allFull = true;

  for (const groupItem of groups) {
    const group = asObj(groupItem);
    if (!group) continue;
    for (const bucketItem of asArr(group.buckets)) {
      const bucket = asObj(bucketItem);
      if (!bucket) continue;
      const bucketId = firstStr(bucket.bucketId, bucket.id);
      if (!bucketId || !specByBucketId.has(bucketId) || found.has(bucketId)) continue;
      const fraction = readAntigravityBucketFraction(bucket);
      if (fraction === null) continue;
      found.set(bucketId, { remaining: fraction, resetTime: bucket.resetTime });
      if (fraction < 0.999) {
        allFull = false;
      }
    }
  }

  const windows: AiQuotaWindow[] = [];
  for (const spec of ANTIGRAVITY_BUCKET_SPECS) {
    const entry = found.get(spec.bucketId);
    if (!entry) continue;
    windows.push(makeAntigravityFractionWindow(spec.id, spec.label, entry.remaining, entry.resetTime));
  }

  return { windows, allFull: found.size > 0 && allFull };
}

export function parseAntigravityLegacyModels(
  raw: JsonObject,
  source: 'models' | 'buckets'
): AiQuotaWindow[] {
  interface ModelQuotaItem {
    label: string;
    modelId: string;
    remaining: number;
    resetTime: unknown;
  }

  const items: ModelQuotaItem[] = [];
  if (source === 'models') {
    const models = asObj(raw.models);
    if (!models) return [];
    for (const [key, val] of Object.entries(models)) {
      const model = asObj(val);
      if (!model || readBool(model.isInternal) === true) continue;
      const label = firstStr(model.displayName, model.label);
      if (!label) continue;
      const quotaInfo = asObj(model.quotaInfo);
      const fraction = quotaInfo ? readNum(quotaInfo.remainingFraction) : null;
      if (fraction === null) continue;
      items.push({
        label,
        modelId: readStr(model.model) ?? key,
        remaining: clampAntigravityFraction(fraction),
        resetTime: quotaInfo?.resetTime,
      });
    }
  } else {
    for (const bucketItem of asArr(raw.buckets)) {
      const bucket = asObj(bucketItem);
      if (!bucket) continue;
      const modelId = readStr(bucket.modelId);
      const fraction = readNum(bucket.remainingFraction);
      if (!modelId || fraction === null) continue;
      items.push({
        label: modelId,
        modelId,
        remaining: clampAntigravityFraction(fraction),
        resetTime: bucket.resetTime,
      });
    }
  }

  let geminiBest: ModelQuotaItem | null = null;
  let claudeBest: ModelQuotaItem | null = null;
  for (const item of items) {
    if (ANTIGRAVITY_MODEL_BLACKLIST.has(item.modelId)) continue;
    if (item.label.toLowerCase().includes('gemini')) {
      if (!geminiBest || item.remaining < geminiBest.remaining) geminiBest = item;
    } else {
      if (!claudeBest || item.remaining < claudeBest.remaining) claudeBest = item;
    }
  }

  const windows: AiQuotaWindow[] = [];
  if (geminiBest) {
    windows.push(
      makeAntigravityFractionWindow(
        'gemini-session',
        'Gemini · 5小时',
        geminiBest.remaining,
        geminiBest.resetTime
      )
    );
  }
  if (claudeBest) {
    windows.push(
      makeAntigravityFractionWindow(
        'claude-session',
        'Claude · 5小时',
        claudeBest.remaining,
        claudeBest.resetTime
      )
    );
  }
  return windows;
}

async function refreshAntigravityAccessToken(
  refreshToken: string
): Promise<
  | { kind: 'ok'; entry: AntigravityTokenCacheEntry }
  | { kind: 'rejected' }
  | { kind: 'unavailable' }
> {
  const form = new URLSearchParams({
    client_id: ANTIGRAVITY_OAUTH_CLIENT_ID,
    client_secret: ANTIGRAVITY_OAUTH_SECRET_PART1 + ANTIGRAVITY_OAUTH_SECRET_PART2,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });
  const res = await fetchJson(ANTIGRAVITY_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  }).catch(() => null);
  if (!res) return { kind: 'unavailable' };
  if (!res.ok) {
    if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
      return { kind: 'rejected' };
    }
    return { kind: 'unavailable' };
  }
  const accessToken = readStr(res.data?.access_token);
  if (!accessToken) return { kind: 'unavailable' };
  const rawExpiresIn = readNum(res.data?.expires_in);
  const expiresInSec = rawExpiresIn !== null && rawExpiresIn > 0 ? rawExpiresIn : 3600;
  return {
    kind: 'ok',
    entry: {
      accessToken,
      expiresAt: Date.now() + expiresInSec * 1000,
    },
  };
}

type AntigravityFetchOutcome =
  | { kind: 'ok'; snapshot: AiQuotaSnapshot }
  | { kind: 'auth' }
  | { kind: 'not-onboard' }
  | { kind: 'unavailable' };

async function tryFetchAntigravityWithToken(
  account: AiQuotaAccountConfig,
  token: string
): Promise<AntigravityFetchOutcome> {
  const post = (base: string, path: string, body: JsonObject = {}) =>
    fetchJson(`${base}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }).catch(() => null);

  let codeAssist = { plan: '', project: '', rejects: false };
  let codeAssistOk = false;
  const caRes = await post(ANTIGRAVITY_CLOUD_BASE, '/v1internal:loadCodeAssist', {});
  if (caRes && !caRes.ok && (caRes.status === 401 || caRes.status === 403)) {
    return { kind: 'auth' };
  }
  if (caRes?.ok && caRes.data) {
    codeAssist = parseAntigravityCodeAssist(caRes.data);
    codeAssistOk = true;
    if (codeAssist.rejects) {
      return { kind: 'not-onboard' };
    }
  }

  const summaryRes = await post(ANTIGRAVITY_DAILY_BASE, '/v1internal:retrieveUserQuotaSummary', {});
  if (summaryRes && !summaryRes.ok && (summaryRes.status === 401 || summaryRes.status === 403)) {
    return { kind: 'auth' };
  }
  if (summaryRes?.ok && summaryRes.data) {
    const parsed = parseAntigravityQuotaSummary(summaryRes.data);
    if (parsed.windows.length > 0) {
      if (!codeAssistOk && parsed.allFull && !codeAssist.project) {
        return { kind: 'not-onboard' };
      }
      return {
        kind: 'ok',
        snapshot: makeSnapshot(account, {
          plan: codeAssist.plan || 'Antigravity',
          windows: parsed.windows,
        }),
      };
    }
  }

  const modelsRes = await post(ANTIGRAVITY_CLOUD_BASE, '/v1internal:fetchAvailableModels', {});
  if (modelsRes && !modelsRes.ok && (modelsRes.status === 401 || modelsRes.status === 403)) {
    return { kind: 'auth' };
  }
  if (modelsRes?.ok && modelsRes.data) {
    const windows = parseAntigravityLegacyModels(modelsRes.data, 'models');
    if (windows.length > 0) {
      return {
        kind: 'ok',
        snapshot: makeSnapshot(account, {
          plan: codeAssist.plan || 'Antigravity',
          windows,
        }),
      };
    }
  }

  const quotaBody: JsonObject = codeAssist.project ? { project: codeAssist.project } : {};
  const quotaRes = await post(ANTIGRAVITY_CLOUD_BASE, '/v1internal:retrieveUserQuota', quotaBody);
  if (quotaRes && !quotaRes.ok && (quotaRes.status === 401 || quotaRes.status === 403)) {
    return { kind: 'auth' };
  }
  if (quotaRes?.ok && quotaRes.data) {
    const windows = parseAntigravityLegacyModels(quotaRes.data, 'buckets');
    if (windows.length > 0) {
      return {
        kind: 'ok',
        snapshot: makeSnapshot(account, {
          plan: codeAssist.plan || 'Antigravity',
          windows,
        }),
      };
    }
  }

  return { kind: 'unavailable' };
}

/* ==================== 27+ 平台统一请求调度器 ==================== */

export async function fetchAiQuotaForAccount(
  account: AiQuotaAccountConfig,
  deps: AiQuotaFetchDeps = {}
): Promise<AiQuotaSnapshot> {
  const key = account.apiKey?.trim() ?? '';
  const cookieStr = account.cookie?.trim() ?? '';

  try {
    switch (account.providerId) {
      case 'antigravity': {
        if (!key) {
          return makeErrorSnapshot(account, 'auth-required', '请导入或粘贴 Antigravity OAuth 凭据');
        }
        const creds = parseAntigravityCredential(key);
        if (!creds) {
          return makeErrorSnapshot(account, 'error', 'Antigravity 凭据格式无法解析，请重新导入');
        }

        const nowMs = Date.now();
        const candidates: string[] = [];
        if (
          creds.accessToken &&
          (creds.expiryMs === null || creds.expiryMs > nowMs + ANTIGRAVITY_EXPIRY_BUFFER_MS)
        ) {
          candidates.push(creds.accessToken);
        }
        if (creds.refreshToken && deps.getCachedAntigravityToken) {
          const cached = await deps.getCachedAntigravityToken(creds.refreshToken);
          if (
            cached &&
            cached.accessToken &&
            cached.expiresAt > nowMs + ANTIGRAVITY_EXPIRY_BUFFER_MS &&
            !candidates.includes(cached.accessToken)
          ) {
            candidates.push(cached.accessToken);
          }
        }

        let sawAuthFailure = candidates.length === 0;
        let lastUnavailable: 'not-onboard' | 'unavailable' | null = null;
        for (const token of candidates) {
          const outcome = await tryFetchAntigravityWithToken(account, token);
          if (outcome.kind === 'ok') return outcome.snapshot;
          if (outcome.kind === 'auth') {
            sawAuthFailure = true;
          } else {
            lastUnavailable = outcome.kind;
          }
        }

        if (sawAuthFailure && creds.refreshToken) {
          const refreshed = await refreshAntigravityAccessToken(creds.refreshToken);
          if (refreshed.kind === 'rejected') {
            await deps.setCachedAntigravityToken?.(creds.refreshToken, null);
            return makeErrorSnapshot(
              account,
              'auth-required',
              'Antigravity 登录态已失效，请重新导入凭据'
            );
          }
          if (refreshed.kind === 'unavailable') {
            return makeErrorSnapshot(account, 'error', '刷新 Antigravity 令牌失败，请稍后重试');
          }
          await deps.setCachedAntigravityToken?.(creds.refreshToken, refreshed.entry);
          const retryOutcome = await tryFetchAntigravityWithToken(
            account,
            refreshed.entry.accessToken
          );
          if (retryOutcome.kind === 'ok') return retryOutcome.snapshot;
          if (retryOutcome.kind === 'auth') {
            await deps.setCachedAntigravityToken?.(creds.refreshToken, null);
            return makeErrorSnapshot(
              account,
              'auth-required',
              'Antigravity 登录态已失效，请重新导入凭据'
            );
          }
          lastUnavailable = retryOutcome.kind;
        }

        if (lastUnavailable === 'not-onboard') {
          return makeErrorSnapshot(
            account,
            'auth-required',
            '该账号暂未开通 Antigravity 或凭据不匹配'
          );
        }
        if (sawAuthFailure) {
          return makeErrorSnapshot(
            account,
            'auth-required',
            'Antigravity 登录态已失效，请重新导入凭据'
          );
        }
        return makeErrorSnapshot(account, 'error', '暂未获取到 Antigravity 额度数据');
      }

      case 'claude': {
        let orgId = (await deps.getCachedClaudeOrgId?.()) ?? null;
        if (!orgId && deps.getCookie) {
          const rawCookie = await deps.getCookie('https://claude.ai', 'lastActiveOrg');
          if (rawCookie) {
            orgId = decodeURIComponent(rawCookie);
            await deps.setCachedClaudeOrgId?.(orgId);
          }
        }
        if (!orgId) {
          const orgRes = await fetchJson('https://claude.ai/api/organizations', {}, true);
          if (!orgRes.ok) {
            return makeErrorSnapshot(
              account,
              orgRes.status === 401 || orgRes.status === 403 ? 'auth-required' : 'error',
              orgRes.challenged ? '触发安全验证，请先在浏览器打开 claude.ai' : `请先登录 claude.ai (${orgRes.status})`
            );
          }
          const orgs = asArr(orgRes.raw).map(asObj).filter((x): x is JsonObject => Boolean(x));
          const chosen =
            orgs.find((o) => asArr(o.capabilities).includes('chat')) ?? orgs[0];
          orgId = readStr(chosen?.uuid);
          if (orgId) await deps.setCachedClaudeOrgId?.(orgId);
        }
        if (!orgId) {
          return makeErrorSnapshot(account, 'auth-required', '未检测到 Claude 登录会话');
        }
        const res = await fetchJson(
          `https://claude.ai/api/organizations/${encodeURIComponent(orgId)}/usage`,
          {},
          true
        );
        if (!res.ok || !res.data) {
          if ((res.status === 401 || res.status === 403) && !res.challenged) {
            await deps.setCachedClaudeOrgId?.(null);
          }
          return makeErrorSnapshot(
            account,
            res.status === 401 || res.status === 403 ? 'auth-required' : 'error',
            res.challenged ? '需在浏览器刷新 claude.ai 页面通过校验' : `Claude 接口返回 ${res.status}`
          );
        }
        return parseClaudeUsage(account, res.data) ?? makeErrorSnapshot(account, 'error', '未解析到额度数据');
      }

      case 'codex': {
        const sessionRes = await fetchJson('https://chatgpt.com/api/auth/session', {}, true);
        const token = readStr(sessionRes.data?.accessToken);
        if (!sessionRes.ok || !token) {
          return makeErrorSnapshot(account, 'auth-required', '请先在浏览器登录 chatgpt.com');
        }
        const userObj = asObj(sessionRes.data?.user);
        const accountId = firstStr(
          sessionRes.data?.account_id,
          sessionRes.data?.accountId,
          userObj?.account_id
        );
        const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
        if (accountId) headers['ChatGPT-Account-Id'] = accountId;
        const res = await fetchJson('https://chatgpt.com/backend-api/wham/usage', { headers }, true);
        if (!res.ok || !res.data) {
          return makeErrorSnapshot(
            account,
            res.status === 401 || res.status === 403 ? 'auth-required' : 'error',
            `Codex 用量接口返回 ${res.status}`
          );
        }
        return parseCodexUsage(account, res.data) ?? makeErrorSnapshot(account, 'error', '未解析到 Codex 额度');
      }

      case 'cursor': {
        const res = await fetchJson('https://cursor.com/api/usage-summary', {}, true);
        if (!res.ok || !res.data) {
          return makeErrorSnapshot(
            account,
            res.status === 401 || res.status === 403 ? 'auth-required' : 'error',
            '请先在浏览器登录 cursor.com'
          );
        }
        return parseCursorUsage(account, res.data) ?? makeErrorSnapshot(account, 'error', '未解析到 Cursor 账单数据');
      }

      case 'gemini': {
        const pageRes = await fetchText('https://gemini.google.com/app', {}, true);
        if (!pageRes.ok) {
          return makeErrorSnapshot(account, 'auth-required', '请先在浏览器登录 gemini.google.com');
        }
        const tokenMatch = /"SNlM0e":"((?:[^"\\]|\\.)*)"/.exec(pageRes.text);
        if (!tokenMatch) {
          return makeErrorSnapshot(account, 'auth-required', '未提取到 Gemini 会话令牌，请先登录');
        }
        const snlm0e = JSON.parse(`"${tokenMatch[1]}"`) as string;
        const emailMatch = /"oPEP7c":"((?:[^"\\]|\\.)*)"/.exec(pageRes.text);
        const email = emailMatch ? (JSON.parse(`"${emailMatch[1]}"`) as string) : undefined;
        const rpcRes = await fetchText(
          'https://gemini.google.com/_/BardChatUi/data/batchexecute?rpcids=jSf9Qc&source-path=/usage',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
            body: new URLSearchParams({
              'f.req': JSON.stringify([[['jSf9Qc', '[]', null, 'generic']]]),
              at: snlm0e,
            }).toString(),
          },
          true
        );
        if (!rpcRes.ok) {
          return makeErrorSnapshot(account, 'error', `Gemini RPC 返回 ${rpcRes.status}`);
        }
        const start = rpcRes.text.indexOf('[');
        const windows: AiQuotaWindow[] = [];
        if (start !== -1) {
          try {
            const firstLine = rpcRes.text.slice(start).split('\n')[0];
            const outer = JSON.parse(firstLine) as unknown[];
            const env = asArr(outer).find((x) => Array.isArray(x) && x[1] === 'jSf9Qc');
            const payloadStr = Array.isArray(env) ? readStr(env[2]) : null;
            const rows = payloadStr ? asArr((JSON.parse(payloadStr) as unknown[])[1]) : [];
            for (const row of rows) {
              if (!Array.isArray(row)) continue;
              const ratio = readNum(row[1]);
              const kind = row[2] === 1 ? 'session' : row[2] === 2 ? 'weekly' : null;
              if (ratio === null || !kind) continue;
              const resetEpoch = asArr(asArr(row[3])[0])[0];
              windows.push({
                id: kind,
                label: kind === 'session' ? '5小时窗口' : '每周窗口',
                percentage: clampQuotaPercent(ratio * 100),
                resetsAt: epochToIso(resetEpoch),
              });
            }
          } catch {
            // 解析失败回落到下方统一报错
          }
        }
        if (windows.length === 0) {
          return makeErrorSnapshot(account, 'error', '未获取到 Gemini 额度窗口');
        }
        return makeSnapshot(account, { plan: 'Gemini', summary: email, windows });
      }

      case 'minimax': {
        const endpoints =
          account.authMode === 'api-key'
            ? [
                'https://www.minimax.io/v1/token_plan/remains',
                'https://www.minimax.cn/v1/token_plan/remains',
              ]
            : [
                'https://platform.minimax.io/backend/account/token_plan/remains_percent',
                'https://platform.minimaxi.com/backend/account/token_plan/remains_percent',
              ];
        if (account.authMode === 'api-key' && !key) {
          return makeErrorSnapshot(account, 'auth-required', '请填写 MiniMax API Key');
        }
        for (const ep of endpoints) {
          const res = await fetchJson(
            ep,
            account.authMode === 'api-key'
              ? { headers: { Authorization: `Bearer ${key}` } }
              : {},
            account.authMode === 'browser'
          ).catch(() => null);
          if (res?.ok && res.data) {
            const snap = parseMiniMaxUsage(account, res.data);
            if (snap) return snap;
          }
        }
        return makeErrorSnapshot(
          account,
          'auth-required',
          account.authMode === 'api-key'
            ? 'MiniMax API Key 无效或未开通 Token Plan'
            : '请先在浏览器登录 MiniMax 控制台'
        );
      }

      case 'kimi-code': {
        if (account.authMode === 'api-key') {
          if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 Kimi Coding Key');
          const res = await fetchJson('https://api.kimi.com/coding/v1/usages', {
            headers: { Authorization: `Bearer ${key}` },
          });
          if (!res.ok || !res.data) {
            return makeErrorSnapshot(
              account,
              res.status === 401 || res.status === 403 ? 'auth-required' : 'error',
              `Kimi Coding 返回 ${res.status}`
            );
          }
          return parseKimiCodeUsage(account, res.data) ?? makeErrorSnapshot(account, 'error', '未解析到额度');
        }
        const token = deps.getCookie ? await deps.getCookie('https://www.kimi.com', 'kimi-auth') : null;
        if (!token) {
          return makeErrorSnapshot(account, 'auth-required', '请先登录 kimi.com 并授予 Cookie 权限');
        }
        const res = await fetchJson(
          'https://www.kimi.com/apiv2/kimi.gateway.billing.v1.BillingService/GetUsages',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
              'Connect-Protocol-Version': '1',
              'X-Msh-Platform': 'web',
            },
            body: JSON.stringify({ scope: ['FEATURE_CODING'] }),
          },
          true
        );
        if (!res.ok || !res.data) {
          return makeErrorSnapshot(account, 'auth-required', `Kimi 登录态查询失败 (${res.status})`);
        }
        return parseKimiCodeUsage(account, res.data) ?? makeErrorSnapshot(account, 'error', '未解析到 Kimi Coding 用量');
      }

      case 'mimo': {
        const hdr = { 'X-Timezone': 'UTC' };
        const [bal, det, use] = await Promise.all([
          fetchJson('https://platform.xiaomimimo.com/api/v1/balance', { headers: hdr }, true),
          fetchJson('https://platform.xiaomimimo.com/api/v1/tokenPlan/detail', { headers: hdr }, true),
          fetchJson('https://platform.xiaomimimo.com/api/v1/tokenPlan/usage', { headers: hdr }, true),
        ]);
        if (!bal.ok || !bal.data || readNum(bal.data.code) !== 0) {
          return makeErrorSnapshot(account, 'auth-required', '请先登录 platform.xiaomimimo.com');
        }
        const balData = asObj(bal.data.data);
        const balances: AiQuotaBalance[] = [];
        if (balData && readStr(balData.balance)) {
          balances.push({
            label: '账户余额',
            amount: `${readStr(balData.balance)} ${readStr(balData.currency) ?? 'CNY'}`,
            currency: readStr(balData.currency) ?? undefined,
          });
        }
        const plan = asObj(det.data?.data);
        const monthUsage = asObj(asObj(use.data?.data)?.monthUsage);
        const firstItem = asArr(monthUsage?.items).map(asObj).find(Boolean) ?? null;
        const used = firstItem ? readNum(firstItem.used) : null;
        const limit = firstItem ? readNum(firstItem.limit) : null;
        const pct = readNum(monthUsage?.percent) ?? pctFromUsedLimit(used, limit);
        const windows: AiQuotaWindow[] =
          pct !== null
            ? [
                {
                  id: 'monthly',
                  label: '月度套餐',
                  percentage: clampQuotaPercent(pct),
                  resetsAt: readStr(plan?.currentPeriodEnd),
                  used: used ?? undefined,
                  limit: limit ?? undefined,
                },
              ]
            : [];
        return makeSnapshot(account, {
          plan: readStr(plan?.planCode) ?? 'MiMo Token Plan',
          windows,
          balances,
          summary: balances[0]?.amount,
        });
      }

      case 'qwen': {
        const regions = [
          {
            console: 'https://platform-home.qianwenai.com',
            gateway: 'https://cs-data.qianwenai.com/data/api.json',
            action: 'BroadScopeAspnGateway',
            region: 'cn-beijing',
            consoleSite: 'QIANWENAI',
          },
          {
            console: 'https://home.qwencloud.com',
            gateway: 'https://cs-data.qwencloud.com/data/api.json',
            action: 'IntlBroadScopeAspnGateway',
            region: 'ap-southeast-1',
            consoleSite: 'QWENCLOUD',
          },
        ];
        const cookieHeader = cookieStr ? { Cookie: cookieStr } : undefined;
        for (const r of regions) {
          const infoRes = await fetchJson(
            `${r.console}/tool/user/info.json`,
            cookieHeader ? { headers: cookieHeader } : {},
            account.authMode === 'browser'
          ).catch(() => null);
          const secToken = readStr(asObj(infoRes?.data?.data)?.secToken);
          if (!secToken) continue;
          const api = 'zeldaHttp.apikeyMgr./tokenplan/personal/api/v2/usage';
          const body = new URLSearchParams({
            product: 'sfm_bailian',
            action: r.action,
            sec_token: secToken,
            region: r.region,
            params: JSON.stringify({
              Api: api,
              Data: {
                cornerstoneParam: {
                  domain: new URL(r.console).hostname,
                  consoleSite: r.consoleSite,
                  console: 'ONE_CONSOLE',
                  xsp_lang: 'zh-CN',
                  protocol: 'V2',
                  productCode: 'p_efm',
                },
              },
            }),
          });
          const usageRes = await fetchJson(
            `${r.gateway}?product=sfm_bailian&action=${r.action}&api=${encodeURIComponent(api)}`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                ...(cookieHeader ?? {}),
              },
              body: body.toString(),
            },
            account.authMode === 'browser'
          ).catch(() => null);
          const payload = asObj(usageRes?.data?.data);
          if (!payload) continue;
          const windows: AiQuotaWindow[] = [];
          const p5 = ratioOrPct(payload.per5HourPercentage);
          const p7 = ratioOrPct(payload.per1WeekPercentage);
          if (p5 !== null) {
            windows.push({
              id: 'session',
              label: '5小时窗口',
              percentage: p5,
              resetsAt: epochToIso(payload.per5HourResetTime),
            });
          }
          if (p7 !== null) {
            windows.push({
              id: 'weekly',
              label: '每周窗口',
              percentage: p7,
              resetsAt: epochToIso(payload.per1WeekResetTime),
            });
          }
          if (windows.length > 0) {
            return makeSnapshot(account, { plan: 'Qwen Token Plan', windows });
          }
        }
        return makeErrorSnapshot(account, 'auth-required', '请先登录千问 / Qwen Cloud 控制台');
      }

      case 'glm': {
        const endpoints = [
          'https://api.z.ai/api/monitor/usage/quota/limit',
          'https://open.bigmodel.cn/api/monitor/usage/quota/limit',
        ];
        const auths = key ? [`Bearer ${key}`, key] : [''];
        for (const ep of endpoints) {
          for (const auth of auths) {
            const res = await fetchJson(
              ep,
              auth ? { headers: { Authorization: auth } } : {},
              account.authMode === 'browser'
            ).catch(() => null);
            if (res?.ok && res.data) {
              const snap = parseGlmUsage(account, res.data);
              if (snap) return snap;
            }
          }
        }
        return makeErrorSnapshot(account, 'auth-required', 'GLM / Z.ai 鉴权失败，请检查 API Key 或登录态');
      }

      case 'opencode': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 OpenCode API Key');
        const init: RequestInit = { headers: { Authorization: `Bearer ${key}` } };
        const [go, billing] = await Promise.all([
          fetchJson('https://opencode.ai/zen/go/v1/usage', init).catch(() => null),
          fetchJson('https://opencode.ai/console/api/billing/status', init).catch(() => null),
        ]);
        const usage = asObj(go?.data?.usage);
        const windows: AiQuotaWindow[] = [];
        const addMeter = (slot: unknown, id: string, label: string) => {
          const m = asObj(slot);
          if (!m) return;
          const pct = readStr(m.status) === 'rate-limited' ? 100 : readNum(m.percent);
          if (pct === null) return;
          windows.push({
            id,
            label,
            percentage: clampQuotaPercent(pct),
            resetsAt: epochToIso(m.resetsAt),
          });
        };
        addMeter(usage?.rolling, 'session', '5小时窗口');
        addMeter(usage?.weekly, 'weekly', '每周窗口');
        addMeter(usage?.monthly, 'monthly', '月度窗口');
        const micro = readNum(billing?.data?.balanceMicroCents);
        const balances: AiQuotaBalance[] =
          micro !== null
            ? [{ label: '账户余额', amount: fmtUsd(micro / 100_000_000), currency: 'USD' }]
            : [];
        if (windows.length === 0 && balances.length === 0) {
          return makeErrorSnapshot(account, 'auth-required', 'OpenCode API Key 无效或无用量数据');
        }
        return makeSnapshot(account, {
          plan: 'OpenCode Go',
          windows,
          balances,
          summary: balances[0]?.amount,
        });
      }

      case 'deepseek': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 DeepSeek API Key');
        const res = await fetchJson('https://api.deepseek.com/user/balance', {
          headers: { Authorization: `Bearer ${key}` },
        });
        if (!res.ok || !res.data) {
          return makeErrorSnapshot(
            account,
            res.status === 401 || res.status === 403 ? 'auth-required' : 'error',
            `DeepSeek 返回 ${res.status}`
          );
        }
        return parseDeepSeekUsage(account, res.data) ?? makeErrorSnapshot(account, 'error', '未解析到余额信息');
      }

      case 'openrouter': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 OpenRouter API Key');
        const init: RequestInit = { headers: { Authorization: `Bearer ${key}` } };
        const [kRes, cRes] = await Promise.all([
          fetchJson('https://openrouter.ai/api/v1/key', init).catch(() => null),
          fetchJson('https://openrouter.ai/api/v1/credits', init).catch(() => null),
        ]);
        if (!kRes?.ok && !cRes?.ok) {
          return makeErrorSnapshot(account, 'auth-required', 'OpenRouter API Key 无效');
        }
        return (
          parseOpenRouterUsage(account, kRes?.data ?? null, cRes?.data ?? null) ??
          makeErrorSnapshot(account, 'error', '未解析到 OpenRouter 数据')
        );
      }

      case 'kimi': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 Moonshot / Kimi API Key');
        const res = await fetchJson('https://api.moonshot.cn/v1/users/me/balance', {
          headers: { Authorization: `Bearer ${key}` },
        });
        const data = asObj(res.data?.data);
        if (!res.ok || !data) {
          return makeErrorSnapshot(account, 'auth-required', `Kimi API 返回 ${res.status}`);
        }
        const avail = readNum(data.available_balance) ?? 0;
        const cash = readNum(data.cash_balance) ?? 0;
        const voucher = readNum(data.voucher_balance) ?? 0;
        return makeSnapshot(account, {
          plan: 'Moonshot API',
          balances: [
            {
              label: '可用余额',
              amount: fmtMoney(avail, 'CNY'),
              currency: 'CNY',
              detail: `现金 ${fmtMoney(cash, 'CNY')} · 代金券 ${fmtMoney(voucher, 'CNY')}`,
            },
          ],
          summary: fmtMoney(avail, 'CNY'),
        });
      }

      case 'copilot': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 GitHub Token');
        const res = await fetchJson('https://api.github.com/copilot_internal/user', {
          headers: {
            Authorization: `token ${key}`,
            'X-GitHub-Api-Version': '2025-04-01',
          },
        });
        if (!res.ok || !res.data) {
          return makeErrorSnapshot(account, 'auth-required', `GitHub Copilot 返回 ${res.status}`);
        }
        return parseCopilotUsage(account, res.data) ?? makeErrorSnapshot(account, 'error', '未解析到 Copilot 配额');
      }

      case 'openai-api': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 OpenAI Admin Key');
        const startTime = Math.floor((Date.now() - 30 * 86400 * 1000) / 1000);
        const res = await fetchJson(
          `https://api.openai.com/v1/organization/costs?start_time=${startTime}&limit=30`,
          { headers: { Authorization: `Bearer ${key}` } }
        );
        if (!res.ok || !res.data) {
          return makeErrorSnapshot(account, 'auth-required', `OpenAI Costs 返回 ${res.status}`);
        }
        let total = 0;
        let currency = 'USD';
        for (const bucket of asArr(res.data.data)) {
          for (const item of asArr(asObj(bucket)?.results)) {
            const amt = asObj(asObj(item)?.amount);
            const val = readNum(amt?.value);
            if (val !== null) total += val;
            const cur = readStr(amt?.currency);
            if (cur) currency = cur.toUpperCase();
          }
        }
        return makeSnapshot(account, {
          plan: 'OpenAI 组织账单',
          balances: [{ label: '近 30 天消费', amount: fmtMoney(total, currency), currency }],
          summary: `近 30 天 ${fmtMoney(total, currency)}`,
        });
      }

      case 'alibaba-coding': {
        if (!key && !cookieStr) {
          return makeErrorSnapshot(account, 'auth-required', '请填写阿里云 API Key 或控制台 Cookie');
        }
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (key) headers.Authorization = `Bearer ${key}`;
        if (cookieStr) headers.Cookie = cookieStr;
        const bases = [
          'https://bailian.console.aliyun.com/data/api.json',
          'https://modelstudio.console.alibabacloud.com/data/api.json',
        ];
        for (const ep of bases) {
          const res = await fetchJson(ep, { method: 'POST', headers, body: '{}' }).catch(() => null);
          const data = asObj(res?.data?.data);
          if (!res?.ok || !data) continue;
          const windows: AiQuotaWindow[] = [];
          const p5 = ratioOrPct(data.per5HourPercentage ?? data.fiveHourUsedPercent);
          const p7 = ratioOrPct(data.per1WeekPercentage ?? data.weeklyUsedPercent);
          const pm = ratioOrPct(data.per1MonthPercentage ?? data.monthlyUsedPercent);
          if (p5 !== null) windows.push({ id: 'session', label: '5小时窗口', percentage: p5, resetsAt: epochToIso(data.per5HourResetTime) });
          if (p7 !== null) windows.push({ id: 'weekly', label: '每周窗口', percentage: p7, resetsAt: epochToIso(data.per1WeekResetTime) });
          if (pm !== null) windows.push({ id: 'monthly', label: '月度窗口', percentage: pm, resetsAt: epochToIso(data.per1MonthResetTime) });
          if (windows.length > 0) {
            return makeSnapshot(account, { plan: '阿里云 Coding Plan', windows });
          }
        }
        return makeErrorSnapshot(account, 'auth-required', '阿里云 Coding Plan 鉴权失败或未开通');
      }

      case 'devin': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 Devin / Windsurf API Key');
        const res = await fetchJson(
          'https://server.codeium.com/exa.seat_management_pb.SeatManagementService/GetUserStatus',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Connect-Protocol-Version': '1',
            },
            body: JSON.stringify({ metadata: { apiKey: key } }),
          }
        );
        const status = asObj(asObj(res.data?.userStatus)?.planStatus);
        const info = asObj(asObj(res.data?.userStatus)?.planInfo);
        if (!res.ok || !status) {
          return makeErrorSnapshot(account, 'auth-required', `Devin/Windsurf 返回 ${res.status}`);
        }
        const windows: AiQuotaWindow[] = [];
        const dRem = readNum(status.dailyQuotaRemainingPercent);
        const wRem = readNum(status.weeklyQuotaRemainingPercent);
        if (dRem !== null && readBool(info?.hideDailyQuota) !== true) {
          windows.push({
            id: 'daily',
            label: '每日额度',
            percentage: clampQuotaPercent(100 - dRem),
            resetsAt: epochToIso(status.dailyQuotaResetAtUnix),
          });
        }
        if (wRem !== null) {
          windows.push({
            id: 'weekly',
            label: '每周额度',
            percentage: clampQuotaPercent(100 - wRem),
            resetsAt: epochToIso(status.weeklyQuotaResetAtUnix),
          });
        }
        const overageMicros = readNum(status.overageBalanceMicros);
        const balances: AiQuotaBalance[] =
          overageMicros !== null
            ? [{ label: '超额余额', amount: fmtUsd(overageMicros / 1_000_000), currency: 'USD' }]
            : [];
        return makeSnapshot(account, {
          plan: readStr(info?.planName) ?? 'Devin / Windsurf',
          windows,
          balances,
          summary: balances[0]?.amount,
        });
      }

      case 'grok': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 Grok CLI Token');
        const res = await fetchJson('https://cli-chat-proxy.grok.com/v1/billing?format=credits', {
          headers: {
            Authorization: `Bearer ${key}`,
            'X-XAI-Token-Auth': 'xai-grok-cli',
          },
        });
        if (!res.ok || !res.data) {
          return makeErrorSnapshot(account, 'auth-required', `Grok CLI 返回 ${res.status}`);
        }
        const pct = readNum(res.data.creditUsagePercent);
        const period = asObj(res.data.currentPeriod);
        if (pct === null) return makeErrorSnapshot(account, 'error', '未解析到 Grok 额度');
        return makeSnapshot(account, {
          plan: readStr(period?.type) ?? 'Grok CLI',
          windows: [
            {
              id: 'period',
              label: '订阅周期',
              percentage: clampQuotaPercent(pct),
              resetsAt: epochToIso(period?.end),
            },
          ],
        });
      }

      case 'chutes': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 Chutes API Key');
        const headers = { Authorization: `Bearer ${key}` };
        const me = await fetchJson('https://api.chutes.ai/users/me', { headers });
        const userId = firstStr(me.data?.user_id, me.data?.id);
        const usageRes = await fetchJson(
          userId
            ? `https://api.chutes.ai/users/me/quota_usage/${encodeURIComponent(userId)}`
            : 'https://api.chutes.ai/users/me/quota_usage/me',
          { headers }
        );
        if (!usageRes.ok || !usageRes.data) {
          return makeErrorSnapshot(account, 'auth-required', `Chutes 返回 ${usageRes.status}`);
        }
        const used = readNum(usageRes.data.used);
        const quota = readNum(usageRes.data.quota);
        const pct = pctFromUsedLimit(used, quota) ?? readNum(usageRes.data.percent) ?? 0;
        return makeSnapshot(account, {
          plan: 'Chutes',
          windows: [
            {
              id: 'quota',
              label: '周期额度',
              percentage: clampQuotaPercent(pct),
              resetsAt: epochToIso(usageRes.data.resets_at),
              used: used ?? undefined,
              limit: quota ?? undefined,
            },
          ],
        });
      }

      case 'clinepass': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 Cline Pass API Key');
        const res = await fetchJson('https://api.cline.bot/api/v1/usage/limits', {
          headers: { Authorization: `Bearer ${key}` },
        });
        const limits = asArr(asObj(res.data?.data)?.limits ?? res.data?.limits)
          .map(asObj)
          .filter((x): x is JsonObject => Boolean(x));
        if (!res.ok || limits.length === 0) {
          return makeErrorSnapshot(account, 'auth-required', `Cline Pass 返回 ${res.status}`);
        }
        const windows: AiQuotaWindow[] = limits
          .map((item, idx) => {
            const pct = readNum(item.percentUsed);
            if (pct === null) return null;
            return {
              id: `cline:${idx}`,
              label: readStr(item.type) ?? `窗口 ${idx + 1}`,
              percentage: clampQuotaPercent(pct),
              resetsAt: epochToIso(item.resetsAt),
            };
          })
          .filter((x): x is AiQuotaWindow => Boolean(x));
        return makeSnapshot(account, { plan: 'Cline Pass', windows });
      }

      case 'factory': {
        if (!key && !cookieStr) {
          return makeErrorSnapshot(account, 'auth-required', '请填写 Factory API Key 或 Cookie');
        }
        const headers: Record<string, string> = {};
        if (key) headers.Authorization = `Bearer ${key}`;
        if (cookieStr) headers.Cookie = cookieStr;
        const res = await fetchJson(
          'https://app.factory.ai/api/organization/subscription/usage?useCache=true',
          { headers }
        );
        if (!res.ok || !res.data) {
          return makeErrorSnapshot(account, 'auth-required', `Factory Droid 返回 ${res.status}`);
        }
        const windows: AiQuotaWindow[] = [];
        const std = asObj(asObj(res.data.usage)?.standard) ?? asObj(res.data.standard);
        if (std) {
          const used = readNum(std.userTokens ?? std.orgTotalTokensUsed);
          const limit = readNum(std.totalAllowance);
          const pct = pctFromUsedLimit(used, limit) ?? readNum(std.usedRatio);
          if (pct !== null) {
            windows.push({
              id: 'standard',
              label: '订阅额度',
              percentage: clampQuotaPercent(pct <= 1 ? pct * 100 : pct),
              resetsAt: epochToIso(res.data.endDate),
              used: used ?? undefined,
              limit: limit ?? undefined,
            });
          }
        }
        return windows.length > 0
          ? makeSnapshot(account, { plan: 'Factory Droid', windows })
          : makeErrorSnapshot(account, 'error', '未解析到 Factory 订阅用量');
      }

      case 'warp': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 Warp 访问令牌');
        const query =
          'query { user { __typename ... on UserOutput { user { requestLimitInfo { isUnlimited nextRefreshTime requestLimit requestsUsedSinceLastRefresh } bonusGrants { requestCreditsGranted requestCreditsRemaining expiration } } } } }';
        const res = await fetchJson('https://app.warp.dev/graphql/v2?op=GetRequestLimitInfo', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ query }),
        });
        const user = asObj(asObj(asObj(res.data?.data)?.user)?.user);
        const info = asObj(user?.requestLimitInfo);
        if (!res.ok || !info) {
          return makeErrorSnapshot(account, 'auth-required', `Warp 查询失败 (${res.status})`);
        }
        const used = readNum(info.requestsUsedSinceLastRefresh) ?? 0;
        const limit = readNum(info.requestLimit) ?? 0;
        const windows: AiQuotaWindow[] =
          readBool(info.isUnlimited) === true
            ? [{ id: 'monthly', label: '月度请求', percentage: 0, resetsAt: epochToIso(info.nextRefreshTime), countLabel: '无限制' }]
            : [
                {
                  id: 'monthly',
                  label: '月度请求',
                  percentage: pctFromUsedLimit(used, limit) ?? 0,
                  resetsAt: epochToIso(info.nextRefreshTime),
                  used,
                  limit,
                },
              ];
        return makeSnapshot(account, { plan: 'Warp', windows });
      }

      case 'devpass': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 DevPass API Key');
        const res = await fetchJson('https://api.llmgateway.io/v1/usage', {
          headers: { Authorization: `Bearer ${key}` },
        });
        const data = asObj(res.data?.data) ?? res.data;
        if (!res.ok || !data) {
          return makeErrorSnapshot(account, 'auth-required', `DevPass 返回 ${res.status}`);
        }
        const windows: AiQuotaWindow[] = [];
        const cUsed = readNum(data.devPlanCreditsUsed ?? data.usage);
        const cLimit = readNum(data.devPlanCreditsLimit ?? data.limit);
        const pUsed = readNum(data.devPlanPremiumCreditsUsed);
        const pLimit = readNum(data.devPlanPremiumWeeklyLimit);
        const pct1 = pctFromUsedLimit(cUsed, cLimit);
        const pct2 = pctFromUsedLimit(pUsed, pLimit);
        if (pct1 !== null) {
          windows.push({ id: 'cycle', label: '周期额度', percentage: pct1, resetsAt: null, used: cUsed ?? undefined, limit: cLimit ?? undefined });
        }
        if (pct2 !== null) {
          windows.push({ id: 'weekly', label: '每周高级额度', percentage: pct2, resetsAt: epochToIso(data.devPlanPremiumWeekResetsAt), used: pUsed ?? undefined, limit: pLimit ?? undefined });
        }
        return windows.length > 0
          ? makeSnapshot(account, { plan: readStr(data.devPlan) ?? 'DevPass', windows })
          : makeErrorSnapshot(account, 'error', '未解析到 DevPass 额度');
      }

      case 'codebuff': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 Codebuff API Token');
        const res = await fetchJson('https://www.codebuff.com/api/v1/me', {
          headers: { Authorization: `Bearer ${key}` },
        });
        if (!res.ok || !res.data) {
          return makeErrorSnapshot(account, 'auth-required', `Codebuff 返回 ${res.status}`);
        }
        const windows: AiQuotaWindow[] = [];
        const balances: AiQuotaBalance[] = [];
        const used = readNum(res.data.usage ?? res.data.used);
        const quota = readNum(res.data.quota ?? res.data.limit);
        const rem = readNum(res.data.remainingBalance ?? res.data.remaining);
        const pct = pctFromUsedLimit(used, quota);
        if (pct !== null) {
          windows.push({
            id: 'quota',
            label: '订阅周期',
            percentage: pct,
            resetsAt: epochToIso(res.data.next_quota_reset),
            used: used ?? undefined,
            limit: quota ?? undefined,
          });
        }
        const rl = asObj(res.data.rateLimit);
        if (rl) {
          const wu = readNum(rl.weeklyUsed ?? rl.used);
          const wl = readNum(rl.weeklyLimit ?? rl.limit);
          const wp = pctFromUsedLimit(wu, wl);
          if (wp !== null) {
            windows.push({
              id: 'weekly',
              label: '每周速率',
              percentage: wp,
              resetsAt: epochToIso(rl.weeklyResetsAt),
              used: wu ?? undefined,
              limit: wl ?? undefined,
            });
          }
        }
        if (rem !== null) {
          balances.push({ label: '剩余积分', amount: String(Math.round(rem)) });
        }
        return makeSnapshot(account, {
          plan: firstStr(asObj(res.data.subscription)?.displayName, asObj(res.data.subscription)?.tier) ?? 'Codebuff',
          windows,
          balances,
          summary: balances[0]?.amount,
        });
      }

      case 'synthetic': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 Synthetic API Key');
        const res = await fetchJson('https://api.synthetic.new/v2/quotas', {
          headers: { Authorization: `Bearer ${key}` },
        });
        if (!res.ok || !res.data) {
          return makeErrorSnapshot(account, 'auth-required', `Synthetic 返回 ${res.status}`);
        }
        const windows: AiQuotaWindow[] = [];
        const addQuotaObj = (obj: JsonObject | null, id: string, fallbackLabel: string) => {
          if (!obj) return;
          const used = readNum(obj.used ?? obj.usage ?? obj.requests);
          const limit = readNum(obj.limit ?? obj.max ?? obj.total);
          const pct =
            readNum(obj.percentUsed ?? obj.usedPercent ?? obj.usagePercent ?? obj.percent) ??
            pctFromUsedLimit(used, limit);
          if (pct === null) return;
          windows.push({
            id,
            label: firstStr(obj.label, obj.title, obj.name, obj.period) ?? fallbackLabel,
            percentage: clampQuotaPercent(pct),
            resetsAt: epochToIso(obj.resetsAt ?? obj.resetAt ?? obj.renewsAt ?? obj.periodEnd),
            used: used ?? undefined,
            limit: limit ?? undefined,
          });
        };
        const list = asArr(res.data.quotas ?? res.data.limits ?? res.data.windows);
        if (list.length > 0) {
          list.forEach((item, idx) => addQuotaObj(asObj(item), `syn:${idx}`, `窗口 ${idx + 1}`));
        } else {
          addQuotaObj(asObj(res.data.subscription) ?? res.data, 'weekly', '每周额度');
        }
        return windows.length > 0
          ? makeSnapshot(account, { plan: readStr(res.data.plan) ?? 'Synthetic', windows })
          : makeErrorSnapshot(account, 'error', '未解析到 Synthetic 配额');
      }

      case 'opendesign': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 OpenDesign Control Key');
        const headers = { Authorization: `Bearer ${key}` };
        const wsId = account.extra?.workspaceId?.trim();
        const url = wsId
          ? `https://amr-api.open-design.ai/api/v1/workspaces/${encodeURIComponent(wsId)}/billing/summary`
          : 'https://amr-api.open-design.ai/api/v1/billing/summary';
        const res = await fetchJson(url, { headers });
        if (!res.ok || !res.data) {
          return makeErrorSnapshot(account, 'auth-required', `OpenDesign 返回 ${res.status}`);
        }
        const plan = asObj(res.data.codingPlan);
        const windows: AiQuotaWindow[] = asArr(plan?.windows)
          .map((item, idx): AiQuotaWindow | null => {
            const w = asObj(item);
            if (!w) return null;
            const used = readNum(w.usedCredits);
            const limit = readNum(w.limitCredits);
            const pct = pctFromUsedLimit(used, limit);
            if (pct === null) return null;
            const dur = readNum(w.durationSeconds) ?? 0;
            const label = dur >= 86400 * 2 ? `${Math.round(dur / 86400)}天窗口` : dur >= 3600 ? `${Math.round(dur / 3600)}小时窗口` : `窗口 ${idx + 1}`;
            return {
              id: `od:${idx}`,
              label,
              percentage: pct,
              resetsAt: epochToIso(w.resetsAt),
              ...(used !== null ? { used } : {}),
              ...(limit !== null ? { limit } : {}),
            };
          })
          .filter((x): x is AiQuotaWindow => x !== null);
        const balUsd = readNum(res.data.balanceUsd);
        const balances: AiQuotaBalance[] =
          balUsd !== null ? [{ label: '钱包余额', amount: fmtUsd(balUsd), currency: 'USD' }] : [];
        return makeSnapshot(account, {
          plan: readStr(plan?.tier ?? res.data.membershipTier) ?? 'OpenDesign',
          windows,
          balances,
          summary: balances[0]?.amount,
        });
      }

      case 'ibmbob': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 IBM Bob API Key');
        const regionHost = (account.extra?.region?.trim() || 'api.us-east.bob.ibm.com').replace(
          /^https?:\/\//i,
          ''
        );
        const safeHost = regionHost.startsWith('api.') ? regionHost : `api.${regionHost}`;
        const res = await fetchJson(`https://${safeHost}/admin/v1/me`, {
          headers: { Authorization: `Bearer ${key}` },
        });
        if (!res.ok || !res.data) {
          return makeErrorSnapshot(account, 'auth-required', `IBM Bob 返回 ${res.status}`);
        }
        const used = readNum(res.data.usedBobcoins ?? res.data.used);
        const budget = readNum(res.data.monthlyBudget ?? res.data.budget);
        const pct = pctFromUsedLimit(used, budget);
        return makeSnapshot(account, {
          plan: 'IBM Bob',
          windows:
            pct !== null
              ? [{ id: 'monthly', label: '月度 Bobcoins', percentage: pct, resetsAt: null, used: used ?? undefined, limit: budget ?? undefined }]
              : [],
          balances:
            budget !== null
              ? [{ label: '月度预算', amount: `${used ?? 0} / ${budget} Bobcoins` }]
              : [],
        });
      }

      case 'commandcode': {
        if (!key) return makeErrorSnapshot(account, 'auth-required', '请填写 Command Code API Key');
        const res = await fetchJson('https://api.commandcode.ai/v1/usage', {
          headers: { Authorization: `Bearer ${key}` },
        });
        const data = asObj(res.data?.data) ?? res.data;
        if (!res.ok || !data) {
          return makeErrorSnapshot(account, 'auth-required', `Command Code 返回 ${res.status}`);
        }
        const wl = asObj(data.windowLimits);
        const windows: AiQuotaWindow[] = [];
        const addWin = (slot: unknown, id: string, label: string) => {
          const w = asObj(slot);
          if (!w) return;
          const used = readNum(w.used);
          const cap = readNum(w.cap);
          const pct = readBool(w.exceeded) ? 100 : pctFromUsedLimit(used, cap);
          if (pct === null) return;
          windows.push({
            id,
            label,
            percentage: pct,
            resetsAt: epochToIso(w.resetAt),
            used: used ?? undefined,
            limit: cap ?? undefined,
          });
        };
        addWin(wl?.fiveHour, 'session', '5小时窗口');
        addWin(wl?.weekly, 'weekly', '每周窗口');
        const credits = asObj(data.credits);
        const monthlyCredits = readNum(credits?.monthlyCredits);
        const balances: AiQuotaBalance[] =
          monthlyCredits !== null
            ? [{ label: '月度积分', amount: String(monthlyCredits) }]
            : [];
        return makeSnapshot(account, {
          plan: firstStr(data.planId, credits?.planId) ?? 'Command Code',
          windows,
          balances,
          summary: balances[0]?.amount,
        });
      }

      case 'custom': {
        const rawJson = account.extra?.customConfigJson?.trim();
        if (!rawJson) {
          return makeErrorSnapshot(account, 'auth-required', '请填写自定义 JSON 配置');
        }
        let cfg: JsonObject | null = null;
        try {
          cfg = asObj(JSON.parse(rawJson));
        } catch {
          return makeErrorSnapshot(account, 'error', '自定义配置不是合法的 JSON');
        }
        const url = readStr(cfg?.url);
        if (!cfg || !url) {
          return makeErrorSnapshot(account, 'error', '自定义配置缺少 url 字段');
        }
        const targetUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
        const method = (readStr(cfg.method) ?? 'GET').toUpperCase();
        const headers: Record<string, string> = {};
        const extraHeaders = asObj(cfg.headers);
        if (extraHeaders) {
          for (const [hk, hv] of Object.entries(extraHeaders)) {
            if (typeof hv === 'string') headers[hk] = hv;
          }
        }
        const token = key || readStr(cfg.token) || '';
        if (token && !headers.Authorization) {
          const authType = readStr(cfg.auth)?.toLowerCase();
          headers.Authorization = authType === 'raw' ? token : `Bearer ${token}`;
        }
        const res = await fetchJson(targetUrl, { method, headers });
        if (!res.ok) {
          return makeErrorSnapshot(
            account,
            res.status === 401 || res.status === 403 ? 'auth-required' : 'error',
            `自定义接口返回 ${res.status}`
          );
        }
        return (
          parseCustomUsage(account, res.raw ?? res.data, cfg) ??
          makeErrorSnapshot(account, 'error', '未按配置的 JSON 路径提取到数据')
        );
      }

      default: {
        const meta = getAiQuotaProviderMeta(account.providerId);
        return makeErrorSnapshot(account, 'error', `暂不支持的平台：${meta.name}`);
      }
    }
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? '请求超时（10秒）'
        : err instanceof Error
        ? err.message
        : '网络请求失败';
    return makeErrorSnapshot(account, 'error', msg);
  }
}
