-- TabOS 独立 AI 服务商配置表（只读公开元数据，不含任何用户密钥）

create table if not exists public.tabos_ai_platform_configs (
  platform_id text primary key,
  default_url text not null default '',
  models text[] not null default '{}',
  sort_order integer not null default 0,
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.tabos_ai_platform_configs enable row level security;

grant select on table public.tabos_ai_platform_configs to anon, authenticated;

drop policy if exists "tabos_ai_platform_configs_read_all" on public.tabos_ai_platform_configs;
create policy "tabos_ai_platform_configs_read_all"
  on public.tabos_ai_platform_configs
  for select
  to anon, authenticated
  using (true);

insert into public.tabos_ai_platform_configs (platform_id, default_url, models, sort_order)
values
  ('deepseek', 'https://api.deepseek.com/v1', array['deepseek-v4-pro', 'deepseek-v4-flash'], 10),
  ('doubao', 'https://ark.cn-beijing.volces.com/api/v3', array['doubao-seed-evolving', 'doubao-seed-2-1-pro-260915', 'doubao-seed-2-1-lite-260915', 'doubao-seed-2-1-turbo-260628'], 20),
  ('glm', 'https://open.bigmodel.cn/api/paas/v4', array['glm-5.3', 'glm-5.3-flash', 'glm-5.2', 'glm-5.1', 'glm-4.7-flash'], 30),
  ('kimi', 'https://api.moonshot.cn/v1', array['kimi-k3', 'kimi-k2.7-code', 'kimi-k2.7-code-highspeed', 'kimi-k2.6'], 40),
  ('mimo', 'https://api.xiaomimimo.com/v1', array['mimo-v2.6-pro', 'mimo-v2.6-flash', 'mimo-v2.6-pro-ultraspeed'], 50),
  ('qwen', 'https://dashscope.aliyuncs.com/compatible-mode/v1', array['qwen3.8-max', 'qwen3.8-flash', 'qwen3.7-max', 'qwen-turbo'], 60),
  ('claude', 'https://api.anthropic.com/v1', array['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5', 'claude-fable-5-1'], 70),
  ('openai', 'https://api.openai.com/v1', array['gpt-6-astra', 'gpt-6.1-sol', 'gpt-6-luna', 'chat-latest'], 80),
  ('gemini', 'https://generativelanguage.googleapis.com/v1beta', array['gemini-4-argon', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'], 90)
on conflict (platform_id) do update
set
  default_url = excluded.default_url,
  models = excluded.models,
  sort_order = excluded.sort_order,
  updated_at = timezone('utc', now());
