-- Access to form_responses and what happens when a response is changed or
-- deleted. See docs/contracts/responses.md.

-- Admins can read the table. Nobody writes to it directly: every change goes
-- through a database function.
revoke all on table public.form_responses from public, anon, authenticated, service_role;
grant select on table public.form_responses to authenticated, service_role;

-- Keep updated_at accurate when an admin changes the status or the tags.
create function public.set_form_response_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.set_form_response_updated_at() from public, anon, authenticated;

create trigger trg_form_responses_updated_at
before update on public.form_responses
for each row
execute function public.set_form_response_updated_at();

-- Deleting a response gives up its files, but keeps their records, so that
-- clean-up can still find them.
create function public.expire_deleted_response_uploads()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.form_uploads as u
  set
    status = 'expired',
    expires_at = pg_catalog.now()
  where u.response_id = old.id
    and u.status = 'attached';

  return null;
end;
$$;

revoke all on function public.expire_deleted_response_uploads() from public, anon, authenticated;

create trigger trg_form_responses_expire_uploads
after delete on public.form_responses
for each row
execute function public.expire_deleted_response_uploads();
