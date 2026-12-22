-- 收敛仅由触发器内部调用的函数执行权限，禁止经 PostgREST RPC 直接调用
revoke all on function public.tabos_handle_new_user() from public, anon, authenticated;
revoke all on function public.tabos_touch_updated_at() from public, anon, authenticated;
