-- Automatic clean-up of form files. Every hour the database calls the
-- cleanup-uploads function, which deletes the files from Backblaze.
-- Setup steps for a hosted project are in docs/storage.md.

-- ---------------------------------------------------------------------------
-- The two steps of cleanup-uploads
-- ---------------------------------------------------------------------------
create function public.start_upload_cleanup(p_limit integer default 200)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Every file past its date: kept too long, never checked or never submitted.
  -- Rows locked by a submission are skipped, and the lock checks the date and
  -- state of the others once more.
  update public.form_uploads as u
  set status = 'expired'
  where u.id in (
    select due.id
    from public.form_uploads as due
    where due.status in ('pending', 'uploaded', 'attached')
      and due.expires_at <= pg_catalog.now()
    for update skip locked
  );

  -- Files that failed before come last, so they never hold up the others. Newer
  -- files wait: until their upload link runs out, they could be sent again after
  -- they were deleted, and nothing would ever remove that copy.
  return (
    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('id', batch.id, 'objectKey', batch.object_key)
      ),
      '[]'::jsonb
    )
    from (
      select u.id, u.object_key
      from public.form_uploads as u
      where u.status in ('expired', 'failed')
        and u.created_at <= pg_catalog.now() - interval '1 hour'
      order by u.cleanup_attempts, u.expires_at
      limit p_limit
    ) as batch
  );
end;
$$;

comment on function public.start_upload_cleanup(integer) is
  'Marks files past their date as expired and returns the next ones to delete from Backblaze. Called by cleanup-uploads.';

create function public.finish_upload_cleanup(p_deleted uuid[], p_failed jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A newer file stays expired, so that clean-up deletes it once more later.
  update public.form_uploads as u
  set
    status = 'deleted',
    deleted_at = pg_catalog.now(),
    cleanup_error = null
  where u.id = any (p_deleted)
    and u.status in ('expired', 'failed')
    and u.created_at <= pg_catalog.now() - interval '1 hour';

  update public.form_uploads as u
  set
    cleanup_attempts = u.cleanup_attempts + 1,
    cleanup_error = pg_catalog.left(p_failed ->> u.id::text, 500)
  where p_failed ? u.id::text
    and u.status in ('expired', 'failed');
end;
$$;

comment on function public.finish_upload_cleanup(uuid[], jsonb) is
  'Records which files Backblaze confirmed as deleted, and the error of each one that failed (upload ID to message).';

revoke all on function public.start_upload_cleanup(integer) from public, anon, authenticated;
grant execute on function public.start_upload_cleanup(integer) to service_role;

revoke all on function public.finish_upload_cleanup(uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.finish_upload_cleanup(uuid[], jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- The schedule
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create function public.request_upload_cleanup()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select s.decrypted_secret into v_url
  from vault.decrypted_secrets as s
  where s.name = 'project_url';

  select s.decrypted_secret into v_secret
  from vault.decrypted_secrets as s
  where s.name = 'cleanup_secret';

  if v_url is null or v_secret is null then
    raise warning 'Upload clean-up is not set up: add project_url and cleanup_secret to the vault';
    return;
  end if;

  perform net.http_post(
    url := v_url || '/functions/v1/cleanup-uploads',
    body := '{}'::jsonb,
    headers := pg_catalog.jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cleanup-secret', v_secret
    ),
    timeout_milliseconds := 60000
  );
end;
$$;

comment on function public.request_upload_cleanup() is
  'Calls the cleanup-uploads function with the secret kept in the vault. Run by the schedule only.';

revoke all on function public.request_upload_cleanup() from public, anon, authenticated, service_role;

select cron.schedule('cleanup-uploads', '17 * * * *', 'select public.request_upload_cleanup()');
