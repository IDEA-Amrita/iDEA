-- Explicit table grants (auto_expose_new_tables is disabled in supabase/config.jsonc).
--
-- Public visitors (anon) can list only public, live forms via column-scoped
-- SELECT on public.forms (internal draft/audit columns stay unexposed).
-- Unlisted forms and full published snapshots are served via RPCs on Day 3.
revoke all on table public.forms from public, anon, authenticated;
grant select (
  id,
  slug,
  title,
  description,
  status,
  visibility,
  opens_at,
  closes_at,
  capacity,
  published_version,
  created_at,
  updated_at
) on table public.forms to anon;
grant select, insert, update, delete on table public.forms to authenticated;
grant select, insert, update, delete on table public.forms to service_role;

-- Draft items, options, logic rules, response statuses, and templates are admin-only.
revoke all on table public.form_items from public, anon, authenticated;
grant select, insert, update, delete on table public.form_items to authenticated;
grant select, insert, update, delete on table public.form_items to service_role;

revoke all on table public.form_item_options from public, anon, authenticated;
grant select, insert, update, delete on table public.form_item_options to authenticated;
grant select, insert, update, delete on table public.form_item_options to service_role;

revoke all on table public.form_logic_rules from public, anon, authenticated;
grant select, insert, update, delete on table public.form_logic_rules to authenticated;
grant select, insert, update, delete on table public.form_logic_rules to service_role;

revoke all on table public.form_response_statuses from public, anon, authenticated;
grant select, insert, update, delete on table public.form_response_statuses to authenticated;
grant select, insert, update, delete on table public.form_response_statuses to service_role;

-- Published versions are immutable: no UPDATE or DELETE grants for API roles.
-- Deleting a parent form still cascades cleanly at the database level.
revoke all on table public.form_versions from public, anon, authenticated;
grant select, insert on table public.form_versions to authenticated;
grant select, insert on table public.form_versions to service_role;

-- Previous slugs are managed by admins and resolved publicly only via RPC.
revoke all on table public.form_previous_slugs from public, anon, authenticated;
grant select, insert, delete on table public.form_previous_slugs to authenticated;
grant select, insert, delete on table public.form_previous_slugs to service_role;

revoke all on table public.form_templates from public, anon, authenticated;
grant select, insert, update, delete on table public.form_templates to authenticated;
grant select, insert, update, delete on table public.form_templates to service_role;

-- Keep created_by, updated_by, and updated_at accurate on forms and form_templates.
create or replace function public.set_forms_audit_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
    new.updated_by := coalesce(new.updated_by, auth.uid());
  else
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  end if;
  return new;
end;
$$;

revoke all on function public.set_forms_audit_fields() from public;
revoke all on function public.set_forms_audit_fields() from anon;
revoke all on function public.set_forms_audit_fields() from authenticated;

create trigger trg_forms_audit_fields
before insert or update on public.forms
for each row
execute function public.set_forms_audit_fields();

create trigger trg_form_templates_audit_fields
before insert or update on public.form_templates
for each row
execute function public.set_forms_audit_fields();

-- Populate published_by automatically when inserting a published version.
create or replace function public.set_form_version_published_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.published_by := coalesce(new.published_by, auth.uid());
  return new;
end;
$$;

revoke all on function public.set_form_version_published_by() from public;
revoke all on function public.set_form_version_published_by() from anon;
revoke all on function public.set_form_version_published_by() from authenticated;

create trigger trg_form_versions_published_by
before insert on public.form_versions
for each row
execute function public.set_form_version_published_by();
