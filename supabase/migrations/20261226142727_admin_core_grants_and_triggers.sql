-- Explicit table grants (auto_expose_new_tables is disabled in supabase/config.jsonc).
-- audit_logs is append-only: no UPDATE or DELETE grants for API roles.
revoke all on table public.audit_logs from public, anon, authenticated;
grant select, insert on table public.audit_logs to authenticated;
grant select, insert on table public.audit_logs to service_role;

-- site_settings is readable publicly only for rows with is_public = true (via RLS),
-- and writable only by provisioned admins (via RLS) or service_role.
revoke all on table public.site_settings from public, anon, authenticated;
grant select on table public.site_settings to anon;
grant select, insert, update, delete on table public.site_settings to authenticated;
grant select, insert, update, delete on table public.site_settings to service_role;

-- Structured audit logging helper for admin actions and backend jobs.
-- Automatically resolves actor_id and actor_email from auth.users.
create or replace function public.log_audit_event(
  p_action text,
  p_entity_type text,
  p_entity_id text default null,
  p_summary text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_actor_id uuid;
  v_actor_email text;
  v_log_id uuid;
begin
  v_caller_role := coalesce(
    nullif(pg_catalog.current_setting('role', true), 'none'),
    session_user
  );

  if v_caller_role not in ('postgres', 'service_role') and not public.is_admin() then
    raise exception 'Admin access required to record audit events'
      using errcode = '42501';
  end if;

  if p_action is null or pg_catalog.length(pg_catalog.btrim(p_action)) = 0 then
    raise exception 'Audit log action must be non-empty'
      using errcode = '22023';
  end if;

  if p_entity_type is null or pg_catalog.length(pg_catalog.btrim(p_entity_type)) = 0 then
    raise exception 'Audit log entity_type must be non-empty'
      using errcode = '22023';
  end if;

  if p_metadata is null or pg_catalog.jsonb_typeof(p_metadata) <> 'object' then
    raise exception 'Audit log metadata must be a JSON object'
      using errcode = '22023';
  end if;

  v_actor_id := auth.uid();
  if v_actor_id is not null then
    select u.email
    into v_actor_email
    from auth.users as u
    where u.id = v_actor_id;
  end if;

  insert into public.audit_logs (
    actor_id,
    actor_email,
    action,
    entity_type,
    entity_id,
    summary,
    metadata
  )
  values (
    v_actor_id,
    v_actor_email,
    pg_catalog.btrim(p_action),
    pg_catalog.btrim(p_entity_type),
    p_entity_id,
    p_summary,
    p_metadata
  )
  returning id into v_log_id;

  return v_log_id;
end;
$$;

comment on function public.log_audit_event(text, text, text, text, jsonb) is
  'Appends an audit log entry after validating that the caller is an active admin or service_role.';

revoke all on function public.log_audit_event(text, text, text, text, jsonb) from public;
revoke all on function public.log_audit_event(text, text, text, text, jsonb) from anon;
grant execute on function public.log_audit_event(text, text, text, text, jsonb) to authenticated;
grant execute on function public.log_audit_event(text, text, text, text, jsonb) to service_role;

-- Keep site_settings.updated_at and updated_by accurate automatically.
create or replace function public.set_site_settings_audit_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  if tg_op = 'INSERT' then
    new.updated_by := coalesce(new.updated_by, auth.uid());
  else
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  end if;
  return new;
end;
$$;

revoke all on function public.set_site_settings_audit_fields() from public;
revoke all on function public.set_site_settings_audit_fields() from anon;
revoke all on function public.set_site_settings_audit_fields() from authenticated;

create trigger trg_site_settings_audit_fields
before insert or update on public.site_settings
for each row
execute function public.set_site_settings_audit_fields();

-- Record every site_settings mutation in audit_logs automatically.
create or replace function public.audit_site_settings_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_actor_email text;
  v_action text;
  v_key text;
  v_metadata jsonb;
begin
  v_actor_id := auth.uid();
  if v_actor_id is not null then
    select u.email
    into v_actor_email
    from auth.users as u
    where u.id = v_actor_id;
  end if;

  if tg_op = 'INSERT' then
    v_action := 'settings.created';
    v_key := new.key;
    v_metadata := pg_catalog.jsonb_build_object('is_public', new.is_public);
  elsif tg_op = 'UPDATE' then
    v_action := 'settings.updated';
    v_key := new.key;
    v_metadata := pg_catalog.jsonb_build_object(
      'is_public', new.is_public,
      'previous_is_public', old.is_public
    );
  else
    v_action := 'settings.deleted';
    v_key := old.key;
    v_metadata := pg_catalog.jsonb_build_object('previous_is_public', old.is_public);
  end if;

  insert into public.audit_logs (
    actor_id,
    actor_email,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_actor_id,
    v_actor_email,
    v_action,
    'site_setting',
    v_key,
    v_metadata
  );

  return null;
end;
$$;

revoke all on function public.audit_site_settings_change() from public;
revoke all on function public.audit_site_settings_change() from anon;
revoke all on function public.audit_site_settings_change() from authenticated;

create trigger trg_audit_site_settings_change
after insert or update or delete on public.site_settings
for each row
execute function public.audit_site_settings_change();
