-- Core admin authorization helper.
-- Checks the live auth.users record (not just the JWT session claim) so revoked,
-- banned, or soft-deleted accounts lose admin access immediately.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users as u
    where u.id = (select auth.uid())
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= pg_catalog.now())
      and u.raw_app_meta_data ->> 'role' = 'admin'
  );
$$;

comment on function public.is_admin() is
  'Returns true only when the current authenticated account in auth.users is active (not deleted or banned) and provisioned with app_metadata.role = ''admin''.';

revoke all on function public.is_admin() from public;
revoke all on function public.is_admin() from anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_admin() to service_role;
