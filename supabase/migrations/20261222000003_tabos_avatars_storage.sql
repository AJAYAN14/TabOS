-- TabOS 用户自定义头像存储桶（使用 tabos_avatars 独立命名空间隔离）

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'tabos_avatars',
  'tabos_avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "tabos_avatars_select_public" on storage.objects;
create policy "tabos_avatars_select_public"
  on storage.objects
  for select
  using (bucket_id = 'tabos_avatars');

drop policy if exists "tabos_avatars_insert_own" on storage.objects;
create policy "tabos_avatars_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'tabos_avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "tabos_avatars_update_own" on storage.objects;
create policy "tabos_avatars_update_own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'tabos_avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'tabos_avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "tabos_avatars_delete_own" on storage.objects;
create policy "tabos_avatars_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'tabos_avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
