-- TabOS 独立数据库初始化脚本（使用 tabos_ 前缀完全隔离）

create table if not exists public.tabos_user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  avatar_url text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.tabos_user_profiles enable row level security;

drop policy if exists "tabos_profiles_select_own" on public.tabos_user_profiles;
create policy "tabos_profiles_select_own"
  on public.tabos_user_profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "tabos_profiles_insert_own" on public.tabos_user_profiles;
create policy "tabos_profiles_insert_own"
  on public.tabos_user_profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "tabos_profiles_update_own" on public.tabos_user_profiles;
create policy "tabos_profiles_update_own"
  on public.tabos_user_profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "tabos_profiles_delete_own" on public.tabos_user_profiles;
create policy "tabos_profiles_delete_own"
  on public.tabos_user_profiles
  for delete
  to authenticated
  using ((select auth.uid()) = id);

create table if not exists public.tabos_user_states (
  user_id uuid primary key references auth.users(id) on delete cascade,
  schema_version integer not null default 6 check (schema_version >= 1 and schema_version <= 1000),
  state_json jsonb not null,
  revision bigint not null default 1 check (revision >= 1),
  device_id text not null default '' check (char_length(device_id) <= 128),
  checksum text not null default '' check (char_length(checksum) <= 128),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint tabos_user_states_json_object check (jsonb_typeof(state_json) = 'object'),
  constraint tabos_user_states_max_size check (pg_column_size(state_json) <= 2097152)
);

alter table public.tabos_user_states enable row level security;
alter table public.tabos_user_states replica identity full;

drop policy if exists "tabos_states_select_own" on public.tabos_user_states;
create policy "tabos_states_select_own"
  on public.tabos_user_states
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "tabos_states_insert_own" on public.tabos_user_states;
create policy "tabos_states_insert_own"
  on public.tabos_user_states
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "tabos_states_update_own" on public.tabos_user_states;
create policy "tabos_states_update_own"
  on public.tabos_user_states
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "tabos_states_delete_own" on public.tabos_user_states;
create policy "tabos_states_delete_own"
  on public.tabos_user_states
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.tabos_touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists trg_tabos_profiles_updated_at on public.tabos_user_profiles;
create trigger trg_tabos_profiles_updated_at
  before update on public.tabos_user_profiles
  for each row
  execute function public.tabos_touch_updated_at();

create or replace function public.tabos_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  raw_name text;
  raw_avatar text;
begin
  raw_name := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    split_part(coalesce(new.email, ''), '@', 1),
    ''
  );
  raw_avatar := coalesce(
    new.raw_user_meta_data ->> 'avatar_url',
    new.raw_user_meta_data ->> 'picture',
    ''
  );
  insert into public.tabos_user_profiles (id, display_name, avatar_url)
  values (new.id, left(raw_name, 80), left(raw_avatar, 500))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_tabos_auth_user_created on auth.users;
create trigger trg_tabos_auth_user_created
  after insert on auth.users
  for each row
  execute function public.tabos_handle_new_user();

-- 乐观锁原子写入 RPC：revision 一致时递增返回，否则返回 conflict=true 与最新云端快照
create or replace function public.tabos_upsert_user_state(
  p_state_json jsonb,
  p_schema_version integer,
  p_device_id text,
  p_checksum text,
  p_expected_revision bigint default null,
  p_force boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := timezone('utc', now());
  v_existing public.tabos_user_states%rowtype;
  v_saved public.tabos_user_states%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_state_json is null or jsonb_typeof(p_state_json) <> 'object' then
    raise exception 'Invalid state payload' using errcode = '22023';
  end if;

  if pg_column_size(p_state_json) > 2097152 then
    raise exception 'State payload exceeds 2MB limit' using errcode = '22001';
  end if;

  if p_expected_revision is null or p_expected_revision <= 0 then
    begin
      insert into public.tabos_user_states (
        user_id, schema_version, state_json, revision, device_id, checksum, updated_at
      )
      values (
        v_uid,
        greatest(1, least(coalesce(p_schema_version, 6), 1000)),
        p_state_json,
        1,
        left(coalesce(p_device_id, ''), 128),
        left(coalesce(p_checksum, ''), 128),
        v_now
      )
      returning * into v_saved;

      return jsonb_build_object(
        'conflict', false,
        'snapshot', jsonb_build_object(
          'user_id', v_saved.user_id,
          'schema_version', v_saved.schema_version,
          'state_json', v_saved.state_json,
          'revision', v_saved.revision,
          'device_id', v_saved.device_id,
          'checksum', v_saved.checksum,
          'updated_at', v_saved.updated_at
        )
      );
    exception when unique_violation then
      null;
    end;
  end if;

  select *
    into v_existing
    from public.tabos_user_states
   where user_id = v_uid
   for update;

  if not found then
    insert into public.tabos_user_states (
      user_id, schema_version, state_json, revision, device_id, checksum, updated_at
    )
    values (
      v_uid,
      greatest(1, least(coalesce(p_schema_version, 6), 1000)),
      p_state_json,
      1,
      left(coalesce(p_device_id, ''), 128),
      left(coalesce(p_checksum, ''), 128),
      v_now
    )
    returning * into v_saved;

    return jsonb_build_object(
      'conflict', false,
      'snapshot', jsonb_build_object(
        'user_id', v_saved.user_id,
        'schema_version', v_saved.schema_version,
        'state_json', v_saved.state_json,
        'revision', v_saved.revision,
        'device_id', v_saved.device_id,
        'checksum', v_saved.checksum,
        'updated_at', v_saved.updated_at
      )
    );
  end if;

  if not coalesce(p_force, false) and (p_expected_revision is null or v_existing.revision <> p_expected_revision) then
    return jsonb_build_object(
      'conflict', true,
      'snapshot', jsonb_build_object(
        'user_id', v_existing.user_id,
        'schema_version', v_existing.schema_version,
        'state_json', v_existing.state_json,
        'revision', v_existing.revision,
        'device_id', v_existing.device_id,
        'checksum', v_existing.checksum,
        'updated_at', v_existing.updated_at
      )
    );
  end if;

  update public.tabos_user_states
     set schema_version = greatest(1, least(coalesce(p_schema_version, v_existing.schema_version), 1000)),
         state_json = p_state_json,
         revision = v_existing.revision + 1,
         device_id = left(coalesce(p_device_id, ''), 128),
         checksum = left(coalesce(p_checksum, ''), 128),
         updated_at = v_now
   where user_id = v_uid
   returning * into v_saved;

  return jsonb_build_object(
    'conflict', false,
    'snapshot', jsonb_build_object(
      'user_id', v_saved.user_id,
      'schema_version', v_saved.schema_version,
      'state_json', v_saved.state_json,
      'revision', v_saved.revision,
      'device_id', v_saved.device_id,
      'checksum', v_saved.checksum,
      'updated_at', v_saved.updated_at
    )
  );
end;
$$;

revoke all on function public.tabos_upsert_user_state(jsonb, integer, text, text, bigint, boolean) from public, anon;
grant execute on function public.tabos_upsert_user_state(jsonb, integer, text, text, bigint, boolean) to authenticated;

do $$
begin
  if not exists (
    select 1
      from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'tabos_user_states'
  ) then
    alter publication supabase_realtime add table public.tabos_user_states;
  end if;
end;
$$;
