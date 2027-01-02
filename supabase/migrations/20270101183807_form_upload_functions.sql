-- Access to form_uploads, and the steps behind create-upload-url and
-- verify-upload. See docs/contracts/submission.md, section 3.

-- Admins can read the table. Nobody writes to it directly: every change goes
-- through a function below.
revoke all on table public.form_uploads from public, anon, authenticated, service_role;
grant select on table public.form_uploads to authenticated, service_role;

revoke all on table public.form_upload_usage from public, anon, authenticated, service_role;
grant select on table public.form_upload_usage to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Shared values
-- ---------------------------------------------------------------------------
create function public.storage_limits()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select '{"warningBytes": 7000000000, "criticalBytes": 8000000000, "stopBytes": 9000000000}'::jsonb;
$$;

comment on function public.storage_limits() is
  'Storage used, in bytes, at which admins are warned and new uploads stop. Backblaze gives 10 GB free.';

create function public.upload_session_hash(p_upload_session_id uuid)
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.encode(pg_catalog.sha256(pg_catalog.uuid_send(p_upload_session_id)), 'hex');
$$;

comment on function public.upload_session_hash(uuid) is
  'The stored form of an upload session ID. The ID proves who owns a file, so the table only holds this hash.';

-- ---------------------------------------------------------------------------
-- create-upload-url: hold space for one file
-- ---------------------------------------------------------------------------
-- The Edge Function has already checked the form, the question and the file.
-- This checks what depends on other uploads, one request at a time.
create function public.reserve_form_upload(
  p_form_id uuid,
  p_field_id text,
  p_file_name text,
  p_mime_type text,
  p_size_bytes bigint,
  p_max_files integer,
  p_upload_session_id uuid,
  p_replaces_upload_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_session_uploads constant integer := 50;
  c_url_lifetime constant interval := interval '10 minutes';
  v_now constant timestamp with time zone := pg_catalog.now();
  v_id constant uuid := pg_catalog.gen_random_uuid();
  v_session_id constant uuid := coalesce(p_upload_session_id, pg_catalog.gen_random_uuid());
  v_hash constant text := public.upload_session_hash(v_session_id);
  v_object_key constant text := 'forms/' || p_form_id::text || '/' || v_id::text;
  v_session_uploads integer;
  v_session_ended boolean;
  v_last_upload timestamp with time zone;
  v_replaced public.form_uploads%rowtype;
  v_replaces uuid[] := '{}'::uuid[];
  v_files integer;
  v_used_bytes bigint;
begin
  -- Held until this transaction ends, so two people cannot both take the last
  -- of the space and one person cannot pass the file limit.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('public.form_uploads', 0)
  );

  if p_upload_session_id is not null then
    select
      count(*),
      pg_catalog.bool_or(u.session_ended_at is not null),
      max(greatest(u.created_at, u.uploaded_at))
    into v_session_uploads, v_session_ended, v_last_upload
    from public.form_uploads as u
    where u.session_hash = v_hash
      and u.form_id = p_form_id;

    if v_session_uploads = 0
      or v_session_ended
      or v_last_upload <= v_now - interval '24 hours'
    then
      return '{"ok": false, "error": "UPLOAD_SESSION_ENDED"}'::jsonb;
    end if;

    if v_session_uploads >= c_max_session_uploads then
      return '{"ok": false, "error": "TOO_MANY_FILES"}'::jsonb;
    end if;
  end if;

  if p_replaces_upload_id is not null then
    select u.*
    into v_replaced
    from public.form_uploads as u
    where u.id = p_replaces_upload_id
      and u.session_hash = v_hash
      and u.form_id = p_form_id
      and u.field_id = p_field_id;

    if not found then
      return '{"ok": false, "error": "UPLOAD_NOT_FOUND"}'::jsonb;
    end if;

    if v_replaced.status in ('expired', 'deleted')
      or (v_replaced.status <> 'failed' and v_replaced.expires_at <= v_now)
    then
      return '{"ok": false, "error": "UPLOAD_EXPIRED"}'::jsonb;
    end if;

    v_replaces := v_replaced.replaces || v_replaced.id;
  end if;

  -- Files that still count towards the question's limit. An upload whose URL
  -- ran out no longer counts, so a lost connection cannot block the question.
  with live as (
    select u.id, u.replaces
    from public.form_uploads as u
    where u.session_hash = v_hash
      and u.form_id = p_form_id
      and u.field_id = p_field_id
      and u.expires_at > v_now
      and (
        u.status = 'uploaded'
        or (u.status = 'pending' and u.created_at > v_now - c_url_lifetime)
      )
  )
  select count(*)
  into v_files
  from live
  where live.id <> all (v_replaces)
    and not exists (
      select 1
      from live as newer
      where live.id = any (newer.replaces)
    );

  if v_files >= p_max_files then
    return '{"ok": false, "error": "TOO_MANY_FILES"}'::jsonb;
  end if;

  select coalesce(sum(usage.used_bytes), 0)
  into v_used_bytes
  from public.form_upload_usage as usage;

  if v_used_bytes + p_size_bytes > (public.storage_limits() ->> 'stopBytes')::bigint then
    return '{"ok": false, "error": "STORAGE_FULL"}'::jsonb;
  end if;

  insert into public.form_uploads (
    id,
    form_id,
    field_id,
    session_hash,
    replaces,
    object_key,
    original_filename,
    mime_type,
    size_bytes,
    expires_at
  )
  values (
    v_id,
    p_form_id,
    p_field_id,
    v_hash,
    v_replaces,
    v_object_key,
    p_file_name,
    p_mime_type,
    p_size_bytes,
    v_now + interval '1 hour'
  );

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'uploadId', v_id,
    'uploadSessionId', v_session_id,
    'objectKey', v_object_key
  );
end;
$$;

comment on function public.reserve_form_upload(uuid, text, text, text, bigint, integer, uuid, uuid) is
  'Holds space for one file after checking the session, the file limit and the storage limit. Called by create-upload-url.';

-- ---------------------------------------------------------------------------
-- verify-upload: read, accept or refuse one file
-- ---------------------------------------------------------------------------
create function public.get_form_upload(p_upload_id uuid, p_upload_session_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_upload public.form_uploads%rowtype;
begin
  select u.*
  into v_upload
  from public.form_uploads as u
  where u.id = p_upload_id
    and u.session_hash = public.upload_session_hash(p_upload_session_id);

  if not found then
    return '{"ok": false, "error": "UPLOAD_NOT_FOUND"}'::jsonb;
  elsif v_upload.session_ended_at is not null then
    return '{"ok": false, "error": "UPLOAD_SESSION_ENDED"}'::jsonb;
  elsif v_upload.status = 'failed' then
    return '{"ok": false, "error": "FILE_MISMATCH"}'::jsonb;
  elsif v_upload.status in ('expired', 'deleted')
    or v_upload.expires_at <= pg_catalog.now()
  then
    return '{"ok": false, "error": "UPLOAD_EXPIRED"}'::jsonb;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'uploadId', v_upload.id,
    'status', v_upload.status,
    'objectKey', v_upload.object_key,
    'fileName', v_upload.original_filename,
    'mimeType', v_upload.mime_type,
    'sizeBytes', v_upload.size_bytes
  );
end;
$$;

comment on function public.get_form_upload(uuid, uuid) is
  'One upload, for whoever holds its session ID. Called by verify-upload.';

create function public.complete_form_upload(
  p_upload_id uuid,
  p_upload_session_id uuid,
  p_object_version_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now constant timestamp with time zone := pg_catalog.now();
  v_hash constant text := public.upload_session_hash(p_upload_session_id);
  v_result jsonb;
begin
  -- The whole session, always in the same order, so this never deadlocks with
  -- a submission or a second check.
  perform 1
  from public.form_uploads as u
  where u.session_hash = v_hash
  order by u.id
  for update;

  v_result := public.get_form_upload(p_upload_id, p_upload_session_id);
  if not (v_result ->> 'ok')::boolean or v_result ->> 'status' = 'uploaded' then
    return v_result;
  end if;

  update public.form_uploads as u
  set
    status = 'uploaded',
    object_version_id = p_object_version_id,
    uploaded_at = v_now,
    expires_at = v_now + interval '24 hours'
  where u.id = p_upload_id;

  -- The files this one replaces are only given up now that it has arrived.
  update public.form_uploads as u
  set
    status = 'expired',
    expires_at = v_now
  where u.session_hash = v_hash
    and u.status in ('pending', 'uploaded')
    and u.id in (
      select pg_catalog.unnest(n.replaces)
      from public.form_uploads as n
      where n.id = p_upload_id
    );

  return v_result || '{"status": "uploaded"}'::jsonb;
end;
$$;

comment on function public.complete_form_upload(uuid, uuid, text) is
  'Marks a checked file as uploaded, records its exact version and lets go of the files it replaces. Called by verify-upload.';

create function public.fail_form_upload(p_upload_id uuid, p_upload_session_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.form_uploads as u
  set
    status = 'failed',
    expires_at = pg_catalog.now()
  where u.id = p_upload_id
    and u.session_hash = public.upload_session_hash(p_upload_session_id)
    and u.status = 'pending';
$$;

comment on function public.fail_form_upload(uuid, uuid) is
  'Marks a file that is not what was declared as failed, which frees its space. Called by verify-upload.';

-- ---------------------------------------------------------------------------
-- Who can call what
-- ---------------------------------------------------------------------------
revoke all on function public.storage_limits() from public, anon, authenticated;
grant execute on function public.storage_limits() to authenticated, service_role;

revoke all on function public.upload_session_hash(uuid) from public, anon, authenticated, service_role;

revoke all on function public.reserve_form_upload(uuid, text, text, text, bigint, integer, uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_form_upload(uuid, text, text, text, bigint, integer, uuid, uuid) to service_role;

revoke all on function public.get_form_upload(uuid, uuid) from public, anon, authenticated;
grant execute on function public.get_form_upload(uuid, uuid) to service_role;

revoke all on function public.complete_form_upload(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.complete_form_upload(uuid, uuid, text) to service_role;

revoke all on function public.fail_form_upload(uuid, uuid) from public, anon, authenticated;
grant execute on function public.fail_form_upload(uuid, uuid) to service_role;
