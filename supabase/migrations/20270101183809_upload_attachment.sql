-- Ties files to a stored response, and keeps their deletion dates in step with
-- the form. See docs/contracts/submission.md, section 5.

-- ---------------------------------------------------------------------------
-- When a file may be deleted
-- ---------------------------------------------------------------------------
create function public.upload_expiry(
  p_retention jsonb,
  p_closes_at timestamp with time zone,
  p_keep_until timestamp with time zone
)
returns timestamp with time zone
language sql
stable
set search_path = ''
as $$
  select case p_retention ->> 'mode'
    when 'manual' then null
    when 'fixed_date' then
      greatest((p_retention ->> 'expiresAt')::timestamp with time zone, p_keep_until)
    else
      case
        when p_closes_at is not null then
          greatest(
            p_closes_at + pg_catalog.make_interval(days => coalesce((p_retention ->> 'days')::integer, 90)),
            p_keep_until
          )
      end
  end;
$$;

comment on function public.upload_expiry(jsonb, timestamp with time zone, timestamp with time zone) is
  'The deletion date for a file, or null when it has none yet: the form has no closing time, or its files are deleted by hand.';

-- ---------------------------------------------------------------------------
-- The attachment step of submit_form_response
-- ---------------------------------------------------------------------------
-- Call this inside the transaction that stores the response. It changes
-- nothing unless every file is accepted. On failure, return its result to
-- submit-form and do not store the response.
create function public.attach_form_uploads(
  p_response_id uuid,
  p_form_id uuid,
  p_form_version integer,
  p_upload_session_id uuid,
  p_uploads jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now constant timestamp with time zone := pg_catalog.now();
  v_hash constant text := public.upload_session_hash(p_upload_session_id);
  v_retention jsonb;
  v_expires_at timestamp with time zone;
  v_file record;
  v_error text;
  v_fields jsonb := '{}'::jsonb;
  v_failed jsonb := '[]'::jsonb;
begin
  -- Clean-up skips rows that are locked, so a file cannot be deleted while it
  -- is being submitted.
  perform 1
  from public.form_uploads as u
  where u.session_hash = v_hash
  order by u.id
  for update;

  for v_file in
    select
      requested.field_id,
      requested.upload_id,
      u.status,
      u.expires_at,
      u.session_ended_at
    from (
      select
        item.value ->> 'fieldId' as field_id,
        item.value ->> 'uploadId' as upload_id
      from pg_catalog.jsonb_array_elements(coalesce(p_uploads, '[]'::jsonb)) as item
    ) as requested
    left join public.form_uploads as u
      on u.id::text = pg_catalog.lower(requested.upload_id)
      and u.session_hash = v_hash
      and u.form_id = p_form_id
      and u.field_id = requested.field_id
  loop
    v_error := case
      when v_file.status is null or v_file.session_ended_at is not null then 'UPLOAD_INVALID'
      when v_file.status in ('expired', 'deleted') then 'UPLOAD_EXPIRED'
      when v_file.status <> 'uploaded' then 'UPLOAD_INVALID'
      when v_file.expires_at <= v_now then 'UPLOAD_EXPIRED'
    end;

    if v_error is not null then
      v_fields := v_fields || pg_catalog.jsonb_build_object(v_file.field_id, v_error);
      v_failed := v_failed || pg_catalog.to_jsonb(v_file.upload_id);
    end if;
  end loop;

  -- The limit of the version the respondent opened. A question that is not in
  -- that version accepts no files.
  for v_file in
    select
      requested.field_id,
      requested.files,
      (
        select coalesce((question.value -> 'config' ->> 'maxFiles')::integer, 1)
        from public.form_versions as v
        cross join lateral pg_catalog.jsonb_array_elements(v.snapshot -> 'items') as question
        where v.form_id = p_form_id
          and v.version = p_form_version
          and question.value ->> 'id' = requested.field_id
          and question.value ->> 'type' = 'file'
      ) as max_files
    from (
      select item.value ->> 'fieldId' as field_id, count(*) as files
      from pg_catalog.jsonb_array_elements(coalesce(p_uploads, '[]'::jsonb)) as item
      group by 1
    ) as requested
  loop
    if v_file.files > coalesce(v_file.max_files, 0) and not v_fields ? v_file.field_id then
      v_fields := v_fields || pg_catalog.jsonb_build_object(v_file.field_id, 'TOO_MANY');
    end if;
  end loop;

  if v_fields <> '{}'::jsonb then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'error', 'INVALID_ANSWERS',
      'fields', v_fields
    ) || case
      when v_failed <> '[]'::jsonb then pg_catalog.jsonb_build_object('uploads', v_failed)
      else '{}'::jsonb
    end;
  end if;

  select
    settings.retention,
    public.upload_expiry(settings.retention, f.closes_at, null)
  into v_retention, v_expires_at
  from public.forms as f
  cross join lateral (
    select coalesce(
      f.settings -> 'fileRetention',
      '{"mode": "after_close", "days": 90}'::jsonb
    ) as retention
  ) as settings
  where f.id = p_form_id;

  update public.form_uploads as u
  set
    status = 'attached',
    response_id = p_response_id,
    retention = v_retention,
    -- A fixed date that has already passed would delete the file at once. Keep
    -- it without a date instead, until an admin decides.
    expires_at = case when v_expires_at > v_now then v_expires_at end
  where u.session_hash = v_hash
    and u.id::text in (
      select pg_catalog.lower(item.value ->> 'uploadId')
      from pg_catalog.jsonb_array_elements(coalesce(p_uploads, '[]'::jsonb)) as item
    );

  -- A session belongs to one response. Files left out of it expire on their own.
  update public.form_uploads as u
  set session_ended_at = v_now
  where u.session_hash = v_hash;

  return '{"ok": true}'::jsonb;
end;
$$;

comment on function public.attach_form_uploads(uuid, uuid, integer, uuid, jsonb) is
  'Attaches every file of a submission to its response, or none. For submit_form_response only.';

-- ---------------------------------------------------------------------------
-- Deletion dates follow the form
-- ---------------------------------------------------------------------------
-- Extending the deadline or closing the form can only move a date later.
-- Reopening a form without a closing time clears it.
create function public.update_form_upload_expiry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_closed_at constant timestamp with time zone := case
    when new.status = 'closed' then least(new.closes_at, pg_catalog.now())
    else new.closes_at
  end;
begin
  update public.form_uploads as u
  set expires_at = case
    when v_closed_at is null then null
    else greatest(u.expires_at, public.upload_expiry(u.retention, v_closed_at, u.keep_until))
  end
  where u.form_id = new.id
    and u.status = 'attached'
    and coalesce(u.retention ->> 'mode', 'after_close') = 'after_close';

  return null;
end;
$$;

create trigger trg_forms_update_upload_expiry
after update of status, closes_at on public.forms
for each row
when (
  (new.status is distinct from old.status or new.closes_at is distinct from old.closes_at)
  and not (new.status = 'closed' and old.status = 'closed')
)
execute function public.update_form_upload_expiry();

-- ---------------------------------------------------------------------------
-- Deleting a form gives up its files, but keeps their records
-- ---------------------------------------------------------------------------
create function public.expire_deleted_form_uploads()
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
  where u.form_id = old.id
    and u.status in ('pending', 'uploaded', 'attached');

  return null;
end;
$$;

create trigger trg_forms_expire_uploads
after delete on public.forms
for each row
execute function public.expire_deleted_form_uploads();

-- ---------------------------------------------------------------------------
-- None of these can be called from outside the database
-- ---------------------------------------------------------------------------
revoke all on function public.upload_expiry(jsonb, timestamp with time zone, timestamp with time zone) from public, anon, authenticated, service_role;
revoke all on function public.attach_form_uploads(uuid, uuid, integer, uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.update_form_upload_expiry() from public, anon, authenticated, service_role;
revoke all on function public.expire_deleted_form_uploads() from public, anon, authenticated, service_role;
