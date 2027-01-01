-- TabOS 版本发布与更新检测表（公开只读，仅暴露已发布版本）

create table if not exists public.tabos_app_releases (
  version text primary key check (version ~ '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$'),
  channel text not null default 'stable' check (channel in ('stable', 'beta')),
  title text not null default '',
  release_notes text not null default '',
  download_url text not null default 'https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip',
  release_page_url text not null default 'https://github.com/AJAYAN14/TabOS/releases/latest',
  min_supported_version text not null default '' check (
    min_supported_version = '' or min_supported_version ~ '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$'
  ),
  is_mandatory boolean not null default false,
  is_published boolean not null default false,
  published_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_tabos_app_releases_channel_published
  on public.tabos_app_releases (channel, is_published, published_at desc);

alter table public.tabos_app_releases enable row level security;

grant select on table public.tabos_app_releases to anon, authenticated;

drop policy if exists "tabos_app_releases_read_published" on public.tabos_app_releases;
create policy "tabos_app_releases_read_published"
  on public.tabos_app_releases
  for select
  to anon, authenticated
  using (is_published = true);

drop trigger if exists trg_tabos_app_releases_updated_at on public.tabos_app_releases;
create trigger trg_tabos_app_releases_updated_at
  before update on public.tabos_app_releases
  for each row
  execute function public.tabos_touch_updated_at();

insert into public.tabos_app_releases (
  version,
  channel,
  title,
  release_notes,
  download_url,
  release_page_url,
  is_mandatory,
  is_published,
  published_at
)
values (
  '1.2.0',
  'stable',
  'TabOS v1.2.0',
  '当前稳定版本，包含云同步、节日彩蛋与多项体验优化。',
  'https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip',
  'https://github.com/AJAYAN14/TabOS/releases/latest',
  false,
  true,
  timezone('utc', now())
)
on conflict (version) do update
set
  title = excluded.title,
  release_notes = excluded.release_notes,
  download_url = excluded.download_url,
  release_page_url = excluded.release_page_url,
  is_mandatory = excluded.is_mandatory,
  is_published = excluded.is_published,
  updated_at = timezone('utc', now());
