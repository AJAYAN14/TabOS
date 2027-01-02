import type {
  AiQuotaAccountConfig,
  AiQuotaAuthMode,
  AiQuotaCacheMap,
  AiQuotaPercentageDisplay,
  AiQuotaProviderId,
  AiQuotaSettings,
  AiQuotaSnapshot,
  AiQuotaStatus,
} from '../types';

export type AiQuotaProviderCategory = 'browser' | 'coding-plan' | 'api-balance' | 'custom';

export interface AiQuotaProviderMeta {
  id: AiQuotaProviderId;
  name: string;
  shortName: string;
  icon?: string;
  category: AiQuotaProviderCategory;
  color: string;
  supportedAuthModes: AiQuotaAuthMode[];
  defaultAuthMode: AiQuotaAuthMode;
  hostOrigins: string[];
  needsCookiesPermission?: boolean;
  consoleUrl: string;
  keyLabel?: string;
  keyHint?: string;
  extraField?: 'workspaceId' | 'region' | 'customConfigJson';
  extraLabel?: string;
  extraHint?: string;
  description: string;
}

export const AI_QUOTA_CACHE_KEY = 'tabos_ai_quota_cache_v1';
export const AI_QUOTA_DEFAULT_INTERVAL_MINUTES = 5;
export const AI_QUOTA_MIN_INTERVAL_MINUTES = 1;
export const AI_QUOTA_MAX_INTERVAL_MINUTES = 1440;

export const AI_QUOTA_PROVIDERS: readonly AiQuotaProviderMeta[] = [
  {
    id: 'claude',
    name: 'Claude',
    shortName: 'CL',
    icon: './static/images/bookmarks/claude.svg',
    category: 'browser',
    color: '#d97757',
    supportedAuthModes: ['browser'],
    defaultAuthMode: 'browser',
    hostOrigins: ['https://claude.ai/*'],
    needsCookiesPermission: true,
    consoleUrl: 'https://claude.ai/settings/usage',
    description: '复用浏览器登录态查询 5 小时、每周与分模型用量窗口',
  },
  {
    id: 'codex',
    name: 'ChatGPT / Codex',
    shortName: 'CX',
    icon: './static/images/bookmarks/chatgpt.webp',
    category: 'browser',
    color: '#10a37f',
    supportedAuthModes: ['browser'],
    defaultAuthMode: 'browser',
    hostOrigins: ['https://chatgpt.com/*', 'https://chat.openai.com/*'],
    consoleUrl: 'https://chatgpt.com/codex/settings/usage',
    description: '复用 ChatGPT 登录态查询 Codex 5 小时与每周窗口额度',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    shortName: 'CR',
    category: 'browser',
    color: '#2563eb',
    supportedAuthModes: ['browser'],
    defaultAuthMode: 'browser',
    hostOrigins: ['https://cursor.com/*'],
    consoleUrl: 'https://cursor.com/dashboard',
    description: '复用浏览器登录态查询当前账单周期套餐与按需消费',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    shortName: 'GM',
    icon: './static/images/bookmarks/gemini.webp',
    category: 'browser',
    color: '#4285f4',
    supportedAuthModes: ['browser'],
    defaultAuthMode: 'browser',
    hostOrigins: ['https://gemini.google.com/*'],
    consoleUrl: 'https://gemini.google.com/app',
    description: '复用 Google 登录态自动探测多账号 5 小时与每周额度',
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    shortName: 'AG',
    icon: './static/svg/antigravity.svg',
    category: 'coding-plan',
    color: '#6366f1',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: [
      'https://cloudcode-pa.googleapis.com/*',
      'https://daily-cloudcode-pa.googleapis.com/*',
      'https://oauth2.googleapis.com/*',
    ],
    consoleUrl: 'https://antigravity.google',
    keyLabel: 'Antigravity OAuth 凭据',
    keyHint: '粘贴 oauth_creds.json / antigravity-oauth-token 内容，或点击下方导入文件',
    description: '导入本机登录凭据查询 Gemini 与 Claude 的 5 小时及每周额度，含 refresh_token 时自动续期',
  },
  {
    id: 'minimax',
    name: 'MiniMax Token Plan',
    shortName: 'MM',
    icon: './static/images/bookmarks/minimax.svg',
    category: 'coding-plan',
    color: '#f43f5e',
    supportedAuthModes: ['browser', 'api-key'],
    defaultAuthMode: 'browser',
    hostOrigins: [
      'https://platform.minimax.io/*',
      'https://platform.minimaxi.com/*',
      'https://www.minimax.io/*',
      'https://www.minimax.cn/*',
    ],
    consoleUrl: 'https://platform.minimaxi.com/user-center/payment/token-plan',
    keyLabel: 'Token Plan API Key',
    keyHint: 'eyJ... 或 sk-...',
    description: '支持浏览器登录态与 API Key，查询滚动周期与每周剩余额度',
  },
  {
    id: 'kimi-code',
    name: 'Kimi Coding Plan',
    shortName: 'KC',
    icon: './static/images/bookmarks/kimi.svg',
    category: 'coding-plan',
    color: '#0ea5e9',
    supportedAuthModes: ['browser', 'api-key'],
    defaultAuthMode: 'browser',
    hostOrigins: ['https://www.kimi.com/*', 'https://api.kimi.com/*'],
    needsCookiesPermission: true,
    consoleUrl: 'https://www.kimi.com/code/console',
    keyLabel: 'Coding Plan Key',
    keyHint: 'sk-kimi-...',
    description: '支持浏览器登录态或 Coding Plan Key 查询 5 小时与每周额度',
  },
  {
    id: 'mimo',
    name: '小米 MiMo Token Plan',
    shortName: 'MI',
    icon: './static/images/bookmarks/mimo.svg',
    category: 'coding-plan',
    color: '#ff6900',
    supportedAuthModes: ['browser'],
    defaultAuthMode: 'browser',
    hostOrigins: ['https://platform.xiaomimimo.com/*'],
    consoleUrl: 'https://platform.xiaomimimo.com/console/plan-manage',
    description: '复用浏览器登录态查询套餐积分、余额与月度 Token 统计',
  },
  {
    id: 'qwen',
    name: 'Qwen Cloud / 千问',
    shortName: 'QW',
    icon: './static/images/bookmarks/qwen.svg',
    category: 'coding-plan',
    color: '#6366f1',
    supportedAuthModes: ['browser', 'cookie'],
    defaultAuthMode: 'browser',
    hostOrigins: [
      'https://home.qwencloud.com/*',
      'https://cs-data.qwencloud.com/*',
      'https://platform-home.qianwenai.com/*',
      'https://cs-data.qianwenai.com/*',
    ],
    consoleUrl: 'https://platform-home.qianwenai.com',
    keyLabel: '控制台 Cookie',
    keyHint: 'login_aliyunid_ticket=...',
    description: '支持浏览器登录态或控制台 Cookie 查询 5 小时与每周配额',
  },
  {
    id: 'glm',
    name: 'GLM / Z.ai Coding Plan',
    shortName: 'GL',
    icon: './static/images/bookmarks/zhipuai.webp',
    category: 'coding-plan',
    color: '#14b8a6',
    supportedAuthModes: ['api-key', 'browser'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://api.z.ai/*', 'https://open.bigmodel.cn/*', 'https://z.ai/*'],
    consoleUrl: 'https://open.bigmodel.cn/usercenter/proj-mgmt/apikeys',
    keyLabel: 'API Key',
    keyHint: '智谱或 Z.ai API Key',
    description: '支持国际版 Z.ai 与国内版智谱开放平台，查询滚动与每周限额',
  },
  {
    id: 'opencode',
    name: 'OpenCode Go',
    shortName: 'OC',
    category: 'coding-plan',
    color: '#18181b',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://opencode.ai/*'],
    consoleUrl: 'https://opencode.ai',
    keyLabel: 'API Key',
    keyHint: 'sk-...',
    description: '查询 OpenCode Go 5 小时、每周、月度用量与工作区预算余额',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek API',
    shortName: 'DS',
    icon: './static/images/bookmarks/deepseek.svg',
    category: 'api-balance',
    color: '#4d6bfe',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://api.deepseek.com/*'],
    consoleUrl: 'https://platform.deepseek.com/usage',
    keyLabel: 'API Key',
    keyHint: 'sk-...',
    description: '查询 DeepSeek 开放平台总余额、赠送余额与充值余额',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    shortName: 'OR',
    category: 'api-balance',
    color: '#7c3aed',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://openrouter.ai/*'],
    consoleUrl: 'https://openrouter.ai/settings/credits',
    keyLabel: 'API Key',
    keyHint: 'sk-or-...',
    description: '查询当前 Key 消费限额、日/月用量与账户总 Credits 余额',
  },
  {
    id: 'kimi',
    name: 'Kimi 开放平台',
    shortName: 'KM',
    icon: './static/images/bookmarks/kimi.svg',
    category: 'api-balance',
    color: '#0284c7',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://api.moonshot.cn/*'],
    consoleUrl: 'https://platform.moonshot.cn/console/account',
    keyLabel: 'API Key',
    keyHint: 'sk-...',
    description: '查询 Moonshot / Kimi 开放平台可用余额、代金券与现金余额',
  },
  {
    id: 'copilot',
    name: 'GitHub Copilot',
    shortName: 'CP',
    icon: './static/images/bookmarks/github.webp',
    category: 'coding-plan',
    color: '#24292f',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://api.github.com/*'],
    consoleUrl: 'https://github.com/settings/copilot',
    keyLabel: 'GitHub Token',
    keyHint: 'ghu_... 或 gho_...',
    description: '查询 Premium、对话与代码补全剩余配额及重置日期',
  },
  {
    id: 'openai-api',
    name: 'OpenAI API',
    shortName: 'OA',
    icon: './static/images/bookmarks/chatgpt.webp',
    category: 'api-balance',
    color: '#059669',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://api.openai.com/*'],
    consoleUrl: 'https://platform.openai.com/settings/organization/billing/overview',
    keyLabel: 'Admin API Key',
    keyHint: 'sk-admin-...',
    description: '使用组织 Admin Key 汇总近 30 天 OpenAI API 消费金额',
  },
  {
    id: 'alibaba-coding',
    name: '阿里云 Coding Plan',
    shortName: 'AL',
    icon: './static/images/bookmarks/aliyun.svg',
    category: 'coding-plan',
    color: '#ff6a00',
    supportedAuthModes: ['api-key', 'cookie'],
    defaultAuthMode: 'api-key',
    hostOrigins: [
      'https://bailian.console.aliyun.com/*',
      'https://modelstudio.console.alibabacloud.com/*',
    ],
    consoleUrl: 'https://bailian.console.aliyun.com',
    keyLabel: 'API Key / 控制台 Cookie',
    keyHint: 'sk-sp-... 或控制台 Cookie',
    description: '查询阿里云百炼 / ModelStudio 5 小时、每周与月度配额',
  },
  {
    id: 'devin',
    name: 'Devin / Windsurf',
    shortName: 'DW',
    category: 'coding-plan',
    color: '#06b6d4',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://server.codeium.com/*'],
    consoleUrl: 'https://windsurf.com/subscription/usage',
    keyLabel: 'Devin / Windsurf API Key',
    keyHint: 'sk-ws-... 或 API Key',
    description: '查询每日与每周剩余额度及超额余额',
  },
  {
    id: 'grok',
    name: 'Grok CLI',
    shortName: 'GK',
    icon: './static/images/bookmarks/grok.svg',
    category: 'coding-plan',
    color: '#111827',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://cli-chat-proxy.grok.com/*'],
    consoleUrl: 'https://grok.com',
    keyLabel: 'OAuth Access Token',
    keyHint: 'Grok CLI 访问令牌',
    description: '查询 Grok CLI 当前订阅周期的 Credits 使用率',
  },
  {
    id: 'chutes',
    name: 'Chutes',
    shortName: 'CH',
    category: 'coding-plan',
    color: '#8b5cf6',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://api.chutes.ai/*'],
    consoleUrl: 'https://chutes.ai',
    keyLabel: 'API Key',
    keyHint: 'cpk_...',
    description: '查询 Chutes 4 小时与月度调用额度',
  },
  {
    id: 'clinepass',
    name: 'Cline Pass',
    shortName: 'CN',
    category: 'coding-plan',
    color: '#ec4899',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://api.cline.bot/*'],
    consoleUrl: 'https://cline.bot',
    keyLabel: 'API Key',
    keyHint: 'Cline Pass API Key',
    description: '查询 Cline Pass 5 小时、每周与月度额度窗口',
  },
  {
    id: 'factory',
    name: 'Factory Droid',
    shortName: 'FD',
    category: 'coding-plan',
    color: '#f59e0b',
    supportedAuthModes: ['api-key', 'cookie'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://api.factory.ai/*', 'https://app.factory.ai/*'],
    consoleUrl: 'https://app.factory.ai',
    keyLabel: 'API Key / Cookie',
    keyHint: 'fk-... 或会话 Cookie',
    description: '查询 Factory Droid 组织订阅 5 小时、每周与月度额度',
  },
  {
    id: 'warp',
    name: 'Warp',
    shortName: 'WP',
    category: 'coding-plan',
    color: '#00c2ff',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://app.warp.dev/*'],
    consoleUrl: 'https://www.warp.dev',
    keyLabel: 'API Key / Token',
    keyHint: 'Warp 访问令牌',
    description: '查询 Warp 月度请求额度、刷新时间与赠送额度',
  },
  {
    id: 'devpass',
    name: 'DevPass',
    shortName: 'DP',
    category: 'coding-plan',
    color: '#3b82f6',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://api.llmgateway.io/*'],
    consoleUrl: 'https://llmgateway.io',
    keyLabel: 'API Key',
    keyHint: 'LLM Gateway DevPass Key',
    description: '查询 DevPass 周期额度与每周高级模型额度',
  },
  {
    id: 'codebuff',
    name: 'Codebuff',
    shortName: 'CB',
    category: 'coding-plan',
    color: '#22c55e',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://www.codebuff.com/*'],
    consoleUrl: 'https://www.codebuff.com',
    keyLabel: 'API Token',
    keyHint: 'Codebuff Token',
    description: '查询 Codebuff 积分余额、周期额度与每周速率限制',
  },
  {
    id: 'synthetic',
    name: 'Synthetic',
    shortName: 'SY',
    category: 'coding-plan',
    color: '#a855f7',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://api.synthetic.new/*'],
    consoleUrl: 'https://synthetic.new',
    keyLabel: 'API Key',
    keyHint: 'syn_...',
    description: '查询 Synthetic 每周与滚动窗口额度',
  },
  {
    id: 'opendesign',
    name: 'OpenDesign',
    shortName: 'OD',
    category: 'coding-plan',
    color: '#f97316',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://amr-api.open-design.ai/*'],
    consoleUrl: 'https://open-design.ai/help/billing/',
    keyLabel: 'Control Key',
    keyHint: 'vela_ctrl_...',
    extraField: 'workspaceId',
    extraLabel: '工作区 ID（可选）',
    extraHint: '留空自动探测默认工作区',
    description: '使用 Control Key 查询 Design / Coding Plan 窗口与钱包余额',
  },
  {
    id: 'ibmbob',
    name: 'IBM Bob',
    shortName: 'IB',
    category: 'api-balance',
    color: '#0f62fe',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://api.us-east.bob.ibm.com/*'],
    consoleUrl: 'https://bob.ibm.com',
    keyLabel: 'API Key',
    keyHint: 'IBM Bob API Key',
    extraField: 'region',
    extraLabel: '区域域名（可选）',
    extraHint: '默认 us-east.bob.ibm.com',
    description: '按团队汇总 IBM Bob 月度 Bobcoins 预算与消耗',
  },
  {
    id: 'commandcode',
    name: 'Command Code',
    shortName: 'CC',
    category: 'coding-plan',
    color: '#10b981',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: ['https://api.commandcode.ai/*'],
    consoleUrl: 'https://commandcode.ai/docs/resources/usage-limits',
    keyLabel: 'API Key',
    keyHint: 'Command Code API Key',
    description: '查询账号套餐、5 小时与每周窗口用量及积分余额',
  },
  {
    id: 'custom',
    name: '自定义接口',
    shortName: 'CU',
    category: 'custom',
    color: '#64748b',
    supportedAuthModes: ['api-key'],
    defaultAuthMode: 'api-key',
    hostOrigins: [],
    consoleUrl: '',
    keyLabel: '访问令牌（可选）',
    keyHint: 'Bearer Token 或留空',
    extraField: 'customConfigJson',
    extraLabel: '自定义 JSON 配置',
    extraHint: '{"url":"https://api.example.com/v1/credits","balances":[{"label":"余额","path":"data.balance"}]}',
    description: '通过自定义 JSON 配置与字段路径接入任意第三方余额/额度接口',
  },
] as const;

export const AI_QUOTA_PROVIDER_MAP: Record<AiQuotaProviderId, AiQuotaProviderMeta> =
  AI_QUOTA_PROVIDERS.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<AiQuotaProviderId, AiQuotaProviderMeta>);

export function isAiQuotaProviderId(value: unknown): value is AiQuotaProviderId {
  return typeof value === 'string' && value in AI_QUOTA_PROVIDER_MAP;
}

export function getAiQuotaProviderMeta(id: AiQuotaProviderId): AiQuotaProviderMeta {
  return AI_QUOTA_PROVIDER_MAP[id] ?? AI_QUOTA_PROVIDER_MAP.custom;
}

export function createDefaultAiQuotaSettings(): AiQuotaSettings {
  return {
    refreshMode: 'auto',
    refreshIntervalMinutes: AI_QUOTA_DEFAULT_INTERVAL_MINUTES,
    percentageDisplay: 'used',
    accounts: [],
  };
}

export function normalizeAiQuotaSettings(raw: unknown): AiQuotaSettings {
  const defaults = createDefaultAiQuotaSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  const src = raw as Partial<AiQuotaSettings>;

  const refreshMode = src.refreshMode === 'manual' ? 'manual' : 'auto';
  const rawInterval =
    typeof src.refreshIntervalMinutes === 'number' && Number.isFinite(src.refreshIntervalMinutes)
      ? Math.round(src.refreshIntervalMinutes)
      : AI_QUOTA_DEFAULT_INTERVAL_MINUTES;
  const refreshIntervalMinutes = Math.max(
    AI_QUOTA_MIN_INTERVAL_MINUTES,
    Math.min(AI_QUOTA_MAX_INTERVAL_MINUTES, rawInterval)
  );
  const percentageDisplay: AiQuotaPercentageDisplay =
    src.percentageDisplay === 'remaining' ? 'remaining' : 'used';

  const accounts: AiQuotaAccountConfig[] = [];
  const seen = new Set<string>();
  if (Array.isArray(src.accounts)) {
    src.accounts.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      const item = entry as Partial<AiQuotaAccountConfig>;
      if (!isAiQuotaProviderId(item.providerId)) return;
      const id =
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim()
          : `aiq_${item.providerId}_${idx}`;
      if (seen.has(id)) return;
      seen.add(id);

      const meta = getAiQuotaProviderMeta(item.providerId);
      const authMode: AiQuotaAuthMode =
        item.authMode && meta.supportedAuthModes.includes(item.authMode)
          ? item.authMode
          : meta.defaultAuthMode;

      accounts.push({
        id,
        providerId: item.providerId,
        name:
          typeof item.name === 'string' && item.name.trim()
            ? item.name.trim()
            : meta.name,
        authMode,
        ...(typeof item.apiKey === 'string' && item.apiKey.trim()
          ? { apiKey: item.apiKey.trim() }
          : {}),
        ...(typeof item.cookie === 'string' && item.cookie.trim()
          ? { cookie: item.cookie.trim() }
          : {}),
        ...(item.extra && typeof item.extra === 'object'
          ? {
              extra: {
                ...(typeof item.extra.workspaceId === 'string' && item.extra.workspaceId.trim()
                  ? { workspaceId: item.extra.workspaceId.trim() }
                  : {}),
                ...(typeof item.extra.region === 'string' && item.extra.region.trim()
                  ? { region: item.extra.region.trim() }
                  : {}),
                ...(typeof item.extra.customConfigJson === 'string' &&
                item.extra.customConfigJson.trim()
                  ? { customConfigJson: item.extra.customConfigJson.trim() }
                  : {}),
              },
            }
          : {}),
        enabled: item.enabled !== false,
        pinned: Boolean(item.pinned),
        order: typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : idx,
        createdAt:
          typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
            ? item.createdAt
            : Date.now(),
        ...(typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
          ? { updatedAt: item.updatedAt }
          : {}),
      });
    });
  }

  accounts.sort((a, b) => a.order - b.order);

  return {
    refreshMode,
    refreshIntervalMinutes,
    percentageDisplay,
    accounts,
  };
}

export function clampQuotaPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.max(0, Math.min(100, value)) * 10) / 10;
}

export function normalizeQuotaStatus(maxPercent: number, rateLimited = false): AiQuotaStatus {
  if (rateLimited || maxPercent >= 92) return 'exceeded';
  if (maxPercent >= 75) return 'warning';
  return 'ok';
}

export function getDisplayPercent(
  usedPercent: number,
  displayMode: AiQuotaPercentageDisplay = 'used'
): number {
  const clamped = clampQuotaPercent(usedPercent);
  return displayMode === 'remaining'
    ? clampQuotaPercent(100 - clamped)
    : clamped;
}

export function formatResetCountdown(resetsAt: string | null, nowMs = Date.now()): string {
  if (!resetsAt) return '';
  const target = new Date(resetsAt).getTime();
  if (!Number.isFinite(target)) return '';
  const diffSec = Math.floor((target - nowMs) / 1000);
  if (diffSec <= 0) return '即将重置';
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  if (days > 0) {
    return hours > 0 ? `${days}天${hours}小时后重置` : `${days}天后重置`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours}小时${minutes}分后重置` : `${hours}小时后重置`;
  }
  return `${Math.max(1, minutes)}分钟后重置`;
}

export function formatQuotaUpdatedAgo(updatedAt?: number, nowMs = Date.now()): string {
  if (!updatedAt || !Number.isFinite(updatedAt)) return '未刷新';
  const diffSec = Math.max(0, Math.floor((nowMs - updatedAt) / 1000));
  if (diffSec < 30) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  return `${Math.floor(diffSec / 86400)} 天前`;
}

export function getSnapshotPrimaryPercent(snapshot?: AiQuotaSnapshot | null): number | null {
  if (!snapshot || snapshot.windows.length === 0) return null;
  return Math.max(...snapshot.windows.map((w) => w.percentage));
}

export function sortAccountsForWidget(
  accounts: AiQuotaAccountConfig[],
  cache: AiQuotaCacheMap,
  pinnedOverride?: string[]
): AiQuotaAccountConfig[] {
  const pinnedSet = new Set(pinnedOverride ?? []);
  return [...accounts]
    .filter((a) => a.enabled)
    .sort((a, b) => {
      const aPinned = pinnedSet.has(a.id) || Boolean(a.pinned);
      const bPinned = pinnedSet.has(b.id) || Boolean(b.pinned);
      if (aPinned !== bPinned) return aPinned ? -1 : 1;
      const aPct = getSnapshotPrimaryPercent(cache[a.id]) ?? -1;
      const bPct = getSnapshotPrimaryPercent(cache[b.id]) ?? -1;
      if (aPct !== bPct && (aPct >= 75 || bPct >= 75)) return bPct - aPct;
      return a.order - b.order;
    });
}

export function createPreviewAiQuotaData(nowMs = Date.now()): {
  accounts: AiQuotaAccountConfig[];
  cache: AiQuotaCacheMap;
} {
  const in3h = new Date(nowMs + 3 * 3600 * 1000 + 25 * 60 * 1000).toISOString();
  const in4d = new Date(nowMs + 4 * 86400 * 1000 + 6 * 3600 * 1000).toISOString();
  const in12d = new Date(nowMs + 12 * 86400 * 1000).toISOString();

  const accounts: AiQuotaAccountConfig[] = [
    {
      id: 'preview-claude',
      providerId: 'claude',
      name: 'Claude Pro',
      authMode: 'browser',
      enabled: true,
      pinned: true,
      order: 0,
      createdAt: nowMs,
    },
    {
      id: 'preview-codex',
      providerId: 'codex',
      name: 'ChatGPT / Codex',
      authMode: 'browser',
      enabled: true,
      order: 1,
      createdAt: nowMs,
    },
    {
      id: 'preview-cursor',
      providerId: 'cursor',
      name: 'Cursor Pro',
      authMode: 'browser',
      enabled: true,
      order: 2,
      createdAt: nowMs,
    },
    {
      id: 'preview-deepseek',
      providerId: 'deepseek',
      name: 'DeepSeek API',
      authMode: 'api-key',
      enabled: true,
      order: 3,
      createdAt: nowMs,
    },
  ];

  const cache: AiQuotaCacheMap = {
    'preview-claude': {
      accountId: 'preview-claude',
      providerId: 'claude',
      status: 'ok',
      plan: 'Pro',
      windows: [
        { id: 'session', label: '5小时窗口', percentage: 42, resetsAt: in3h },
        { id: 'weekly', label: '每周窗口', percentage: 28, resetsAt: in4d },
      ],
      balances: [],
      updatedAt: nowMs - 120_000,
    },
    'preview-codex': {
      accountId: 'preview-codex',
      providerId: 'codex',
      status: 'warning',
      plan: 'Plus',
      windows: [
        { id: 'session', label: '5小时窗口', percentage: 78, resetsAt: in3h },
        { id: 'weekly', label: '每周窗口', percentage: 51, resetsAt: in4d },
      ],
      balances: [],
      updatedAt: nowMs - 120_000,
    },
    'preview-cursor': {
      accountId: 'preview-cursor',
      providerId: 'cursor',
      status: 'ok',
      plan: 'Pro',
      windows: [
        {
          id: 'plan',
          label: '账单周期',
          percentage: 36,
          resetsAt: in12d,
          countLabel: '$7.20 / $20.00',
        },
      ],
      balances: [],
      updatedAt: nowMs - 120_000,
    },
    'preview-deepseek': {
      accountId: 'preview-deepseek',
      providerId: 'deepseek',
      status: 'ok',
      plan: 'API 余额',
      windows: [],
      balances: [{ label: '总余额', amount: '48.60', currency: 'CNY' }],
      summary: '¥48.60 CNY',
      updatedAt: nowMs - 120_000,
    },
  };

  return { accounts, cache };
}

export function maskSecret(secret?: string): string {
  if (!secret) return '';
  const trimmed = secret.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}
