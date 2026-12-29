-- Explicit table grants.
-- Public visitors can read active announcements through RLS.
-- Only administrators can manage announcements through RLS.

revoke all on table public.announcements
from public, anon, authenticated;

grant select on table public.announcements
to anon;

grant select, insert, update, delete
on table public.announcements
to authenticated;

grant select, insert, update, delete
on table public.announcements
to service_role;


-- Automatically maintain the updated_at timestamp.

create or replace function public.set_announcements_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;


-- Prevent direct execution by public API roles.

revoke all on function
public.set_announcements_updated_at()
from public;

revoke all on function
public.set_announcements_updated_at()
from anon;

revoke all on function
public.set_announcements_updated_at()
from authenticated;


-- Execute the function before inserting or updating a row.

create trigger trg_announcements_updated_at
before insert or update on public.announcements
for each row
execute function public.set_announcements_updated_at();