import { describe, expect, it } from 'vitest';
import type { AiQuotaAccountConfig } from '../../types';
import {
  AI_QUOTA_PROVIDERS,
  clampQuotaPercent,
  formatResetCountdown,
  getDisplayPercent,
  normalizeAiQuotaSettings,
  normalizeQuotaStatus,
} from '../aiQuota';
import {
  extractJsonPath,
  parseAntigravityCodeAssist,
  parseAntigravityCredential,
  parseAntigravityLegacyModels,
  parseAntigravityQuotaSummary,
  parseClaudeUsage,
  parseCodexUsage,
  parseCopilotUsage,
  parseCursorUsage,
  parseCustomUsage,
  parseDeepSeekUsage,
  parseGlmUsage,
  parseKimiCodeUsage,
  parseMiniMaxUsage,
  parseOpenRouterUsage,
} from '../../platform/aiQuotaProviders';

const makeAcc = (providerId: AiQuotaAccountConfig['providerId']): AiQuotaAccountConfig => ({
  id: `test-${providerId}`,
  providerId,
  name: providerId,
  authMode: 'api-key',
  enabled: true,
  order: 0,
  createdAt: 1700000000000,
});

describe('aiQuota 引擎与元数据', () => {
  it('注册了全部 27+ 个平台且 ID 唯一', () => {
    const ids = new Set(AI_QUOTA_PROVIDERS.map((p) => p.id));
    expect(ids.size).toBe(AI_QUOTA_PROVIDERS.length);
    expect(AI_QUOTA_PROVIDERS.length).toBeGreaterThanOrEqual(27);
  });

  it('百分比与状态归一化正确', () => {
    expect(clampQuotaPercent(120)).toBe(100);
    expect(clampQuotaPercent(-5)).toBe(0);
    expect(getDisplayPercent(35, 'used')).toBe(35);
    expect(getDisplayPercent(35, 'remaining')).toBe(65);
    expect(normalizeQuotaStatus(50)).toBe('ok');
    expect(normalizeQuotaStatus(80)).toBe('warning');
    expect(normalizeQuotaStatus(95)).toBe('exceeded');
    expect(normalizeQuotaStatus(10, true)).toBe('exceeded');
  });

  it('重置倒计时格式化正确', () => {
    const now = 1_700_000_000_000;
    expect(formatResetCountdown(new Date(now + 2 * 3600_000 + 15 * 60_000).toISOString(), now)).toBe(
      '2小时15分后重置'
    );
    expect(formatResetCountdown(new Date(now + 3 * 86400_000).toISOString(), now)).toBe('3天后重置');
    expect(formatResetCountdown(new Date(now - 1000).toISOString(), now)).toBe('即将重置');
  });

  it('设置规范化能正确拦截非法值', () => {
    const normalized = normalizeAiQuotaSettings({
      refreshMode: 'manual',
      refreshIntervalMinutes: 99999,
      percentageDisplay: 'remaining',
      accounts: [
        { id: 'a1', providerId: 'claude', name: 'Claude', enabled: true, order: 1 },
        { id: 'bad', providerId: 'non-existent', name: 'Bad' },
      ],
    });
    expect(normalized.refreshMode).toBe('manual');
    expect(normalized.refreshIntervalMinutes).toBe(1440);
    expect(normalized.percentageDisplay).toBe('remaining');
    expect(normalized.accounts).toHaveLength(1);
    expect(normalized.accounts[0].authMode).toBe('browser');
  });
});

describe('aiQuota 平台响应解析器', () => {
  it('解析 Claude 5h/7d 与分模型用量', () => {
    const snap = parseClaudeUsage(makeAcc('claude'), {
      five_hour: { utilization: 42.5, resets_at: '2027-01-02T15:00:00Z' },
      seven_day: { utilization: 18, resets_at: '2027-01-08T00:00:00Z' },
      seven_day_sonnet: { utilization: 30, resets_at: '2027-01-08T00:00:00Z' },
    });
    expect(snap?.status).toBe('ok');
    expect(snap?.windows).toHaveLength(2);
    expect(snap?.windows[0].percentage).toBe(42.5);
    expect(snap?.models).toHaveLength(1);
  });

  it('解析 Codex primary/secondary 窗口', () => {
    const snap = parseCodexUsage(makeAcc('codex'), {
      rate_limit: {
        primary_window: { used_percent: 82, limit_window_seconds: 18000, reset_after_seconds: 3600 },
        secondary_window: { used_percent: 40, limit_window_seconds: 604800, reset_at: 1800000000 },
      },
    });
    expect(snap?.status).toBe('warning');
    expect(snap?.windows).toHaveLength(2);
    expect(snap?.windows[0].label).toBe('5小时窗口');
    expect(snap?.windows[1].label).toBe('7天窗口');
  });

  it('解析 Cursor 账单周期用量', () => {
    const snap = parseCursorUsage(makeAcc('cursor'), {
      membershipType: 'pro',
      billingCycleEnd: '2027-02-01T00:00:00Z',
      individualUsage: {
        plan: { enabled: true, used: 720, limit: 2000 },
      },
    });
    expect(snap?.windows[0].percentage).toBe(36);
    expect(snap?.windows[0].countLabel).toBe('$7.20 / $20.00');
  });

  it('解析 MiniMax、Kimi Coding、DeepSeek、OpenRouter、GLM、Copilot 与 Custom', () => {
    const mm = parseMiniMaxUsage(makeAcc('minimax'), {
      data: {
        current_subscribe_title: 'Coding Pro',
        model_remains: [
          {
            model_name: 'MiniMax-M1',
            current_interval_remaining_percent: 70,
            current_weekly_remaining_percent: 85,
          },
        ],
      },
    });
    expect(mm?.windows[0].percentage).toBe(30);
    expect(mm?.windows[1].percentage).toBe(15);

    const kc = parseKimiCodeUsage(makeAcc('kimi-code'), {
      usages: [
        {
          scope: 'FEATURE_CODING',
          detail: { used: 40, limit: 100, resetTime: '2027-01-08T00:00:00Z' },
          limits: [{ detail: { used: 10, limit: 20, resetTime: '2027-01-02T16:00:00Z' } }],
        },
      ],
    });
    expect(kc?.windows).toHaveLength(2);
    expect(kc?.windows[0].percentage).toBe(50);

    const ds = parseDeepSeekUsage(makeAcc('deepseek'), {
      balance_infos: [
        { currency: 'CNY', total_balance: '48.60', granted_balance: '10.00', topped_up_balance: '38.60' },
      ],
    });
    expect(ds?.balances[0].amount).toBe('¥48.60');

    const or = parseOpenRouterUsage(
      makeAcc('openrouter'),
      { data: { label: 'Main Key', limit: 20, usage: 5, limit_remaining: 15 } },
      { data: { total_credits: 50, total_usage: 12.5 } }
    );
    expect(or?.balances[0].amount).toBe('$37.50');
    expect(or?.windows[0].percentage).toBe(25);

    const glm = parseGlmUsage(makeAcc('glm'), {
      data: {
        planName: 'GLM Pro',
        limits: [{ type: 'TOKENS_LIMIT', usage: 1000, remaining: 250, nextResetTime: 1800000000 }],
      },
    });
    expect(glm?.windows[0].percentage).toBe(75);
    expect(glm?.status).toBe('warning');

    const cp = parseCopilotUsage(makeAcc('copilot'), {
      copilot_plan: 'individual',
      quota_reset_date: '2027-02-01',
      quota_snapshots: {
        premium_interactions: { entitlement: 300, remaining: 150, percent_remaining: 50 },
      },
    });
    expect(cp?.windows[0].percentage).toBe(50);

    expect(extractJsonPath({ a: { items: [{ val: 42 }] } }, 'a.items[0].val')).toBe(42);
    const custom = parseCustomUsage(
      makeAcc('custom'),
      { data: { bal: 1200, used: 30, limit: 100 } },
      {
        currency: 'USD',
        unit_divisor: 100,
        balances: [{ label: '余额', path: 'data.bal', format: 'money' }],
        windows: [{ label: '用量', used_path: 'data.used', limit_path: 'data.limit' }],
      }
    );
    expect(custom?.balances[0].amount).toBe('$12.00');
    expect(custom?.windows[0].percentage).toBe(30);
  });
});

describe('Antigravity 凭据与额度解析器', () => {
  it('解析标准 JSON、嵌套 oauth、go-keyring-base64、Bearer 与裸 refresh_token', () => {
    const std = parseAntigravityCredential(
      JSON.stringify({
        access_token: 'ya29.abc',
        refresh_token: '1//xyz',
        expiry_date: 1800000000000,
      })
    );
    expect(std).toEqual({
      accessToken: 'ya29.abc',
      refreshToken: '1//xyz',
      expiryMs: 1800000000000,
    });

    const nested = parseAntigravityCredential(
      JSON.stringify({
        oauth: { accessToken: 'ya29.nested', refreshToken: '1//nested', expiry: '2027-01-02T12:00:00Z' },
      })
    );
    expect(nested?.accessToken).toBe('ya29.nested');
    expect(nested?.refreshToken).toBe('1//nested');
    expect(nested?.expiryMs).toBe(Date.parse('2027-01-02T12:00:00Z'));

    const keyringPayload = JSON.stringify({ access_token: 'ya29.kr', refresh_token: '1//kr' });
    const keyringEncoded = `go-keyring-base64:${btoa(keyringPayload)}`;
    const kr = parseAntigravityCredential(keyringEncoded);
    expect(kr?.accessToken).toBe('ya29.kr');
    expect(kr?.refreshToken).toBe('1//kr');

    const bearer = parseAntigravityCredential('Bearer ya29.bare');
    expect(bearer).toEqual({ accessToken: 'ya29.bare', refreshToken: '', expiryMs: null });

    const refreshOnly = parseAntigravityCredential('1//0g_refresh_only');
    expect(refreshOnly).toEqual({
      accessToken: '',
      refreshToken: '1//0g_refresh_only',
      expiryMs: null,
    });

    expect(parseAntigravityCredential('{invalid-json')).toBeNull();
    expect(parseAntigravityCredential(JSON.stringify({ foo: 'bar' }))).toBeNull();
    expect(parseAntigravityCredential('   ')).toBeNull();
  });

  it('解析 loadCodeAssist 套餐归一化、项目对象与客户端拒绝标记', () => {
    expect(
      parseAntigravityCodeAssist({
        paidTier: { name: 'Google AI Ultra Plan' },
        cloudaicompanionProject: { projectId: 'proj-123' },
      })
    ).toEqual({ plan: 'Ultra', project: 'proj-123', rejects: false });

    expect(
      parseAntigravityCodeAssist({
        currentTier: { name: 'standard-pro' },
        cloudaicompanionProject: 'proj-str',
      })
    ).toEqual({ plan: 'Pro', project: 'proj-str', rejects: false });

    expect(
      parseAntigravityCodeAssist({
        ineligibleTiers: [{ reasonCode: 'GOOGLE_TOS_NOT_SUPPORTED_BY_CLIENT' }],
      })
    ).toEqual({ plan: '', project: '', rejects: true });
  });

  it('解析 retrieveUserQuotaSummary 四窗口、嵌套 remaining.value 与 allFull 标记', () => {
    const parsed = parseAntigravityQuotaSummary({
      response: {
        groups: [
          {
            buckets: [
              { bucketId: 'gemini-5h', remainingFraction: 0.65, resetTime: '2027-01-02T15:00:00Z' },
              {
                id: 'gemini-weekly',
                remaining: { case: 'remainingFraction', value: 0.8 },
                resetTime: '2027-01-08T00:00:00Z',
              },
              { bucketId: '3p-5h', remaining: { remainingFraction: 0.25 } },
              { bucketId: '3p-weekly', remaining: 0.5 },
            ],
          },
        ],
      },
    });
    expect(parsed.allFull).toBe(false);
    expect(parsed.windows).toHaveLength(4);
    expect(parsed.windows[0]).toMatchObject({
      id: 'gemini-session',
      label: 'Gemini · 5小时',
      percentage: 35,
    });
    expect(parsed.windows[1]).toMatchObject({
      id: 'gemini-weekly',
      label: 'Gemini · 每周',
      percentage: 20,
    });
    expect(parsed.windows[2]).toMatchObject({
      id: 'claude-session',
      label: 'Claude · 5小时',
      percentage: 75,
    });
    expect(parsed.windows[3]).toMatchObject({
      id: 'claude-weekly',
      label: 'Claude · 每周',
      percentage: 50,
    });

    const full = parseAntigravityQuotaSummary({
      groups: [{ buckets: [{ bucketId: 'gemini-5h', remainingFraction: 1 }] }],
    });
    expect(full.allFull).toBe(true);
    expect(full.windows[0].percentage).toBe(0);
  });

  it('解析 models/buckets 降级数据并过滤黑名单后按族取最小剩余比例', () => {
    const fromModels = parseAntigravityLegacyModels(
      {
        models: {
          m1: {
            isInternal: true,
            displayName: 'Gemini Internal',
            quotaInfo: { remainingFraction: 0.01 },
          },
          m2: {
            model: 'MODEL_GOOGLE_GEMINI_2_5_FLASH',
            displayName: 'Gemini 2.5 Flash',
            quotaInfo: { remainingFraction: 0.05 },
          },
          m3: {
            model: 'gemini-3-pro',
            displayName: 'Gemini 3 Pro',
            quotaInfo: { remainingFraction: 0.6, resetTime: '2027-01-02T16:00:00Z' },
          },
          m4: {
            model: 'gemini-3-flash',
            displayName: 'Gemini 3 Flash',
            quotaInfo: { remainingFraction: 0.9 },
          },
          m5: {
            model: 'claude-sonnet-4',
            displayName: 'Claude Sonnet 4',
            quotaInfo: { remainingFraction: 0.4 },
          },
        },
      },
      'models'
    );
    expect(fromModels).toHaveLength(2);
    expect(fromModels[0]).toMatchObject({
      id: 'gemini-session',
      label: 'Gemini · 5小时',
      percentage: 40,
    });
    expect(fromModels[1]).toMatchObject({
      id: 'claude-session',
      label: 'Claude · 5小时',
      percentage: 60,
    });

    const fromBuckets = parseAntigravityLegacyModels(
      {
        buckets: [
          { modelId: 'MODEL_PLACEHOLDER_M9', remainingFraction: 0.0 },
          { modelId: 'gemini-exp', remainingFraction: 0.7 },
          { modelId: 'claude-opus', remainingFraction: 0.2 },
        ],
      },
      'buckets'
    );
    expect(fromBuckets).toHaveLength(2);
    expect(fromBuckets[0].percentage).toBe(30);
    expect(fromBuckets[1].percentage).toBe(80);
  });
});
