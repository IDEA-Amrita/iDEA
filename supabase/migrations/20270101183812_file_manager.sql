-- What the Files page (/admin/files) reads and changes. Admins only.

-- ---------------------------------------------------------------------------
-- Storage used
-- ---------------------------------------------------------------------------
create function public.get_storage_summary()
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required to read storage usage'
      using errcode = '42501';
  end if;

  return (
    with usage as (
      select
        u.form_id,
        f.title,
        u.file_count,
        u.used_bytes
      from public.form_upload_usage as u
      left join public.forms as f on f.id = u.form_id
    )
    select pg_catalog.jsonb_build_object(
      'limits', public.storage_limits(),
      'usedBytes', coalesce(sum(usage.used_bytes), 0),
      'fileCount', coalesce(sum(usage.file_count), 0),
      'failedCleanups', (
        select count(*)
        from public.form_uploads as u
        where u.status in ('expired', 'failed')
          and u.cleanup_attempts > 0
      ),
      'forms', coalesce(
        pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'formId', usage.form_id,
            'title', usage.title,
            'fileCount', usage.file_count,
            'usedBytes', usage.used_bytes
          )
          order by usage.used_bytes desc, usage.form_id
        ),
        '[]'::jsonb
      )
    )
    from usage
  );
end;
$$;

comment on function public.get_storage_summary() is
  'Storage used in total and by form, with the warning limits. A deleted form has no title.';

-- ---------------------------------------------------------------------------
-- The list of files
-- ---------------------------------------------------------------------------
create function public.list_form_uploads(
  p_search text default null,
  p_form_id uuid default null,
  p_status text default null,
  p_mime_type text default null,
  p_sent_from timestamp with time zone default null,
  p_sent_before timestamp with time zone default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_search constant text := '%' || pg_catalog.regexp_replace(
    pg_catalog.btrim(coalesce(p_search, '')), '([\\%_])', '\\\1', 'g'
  ) || '%';
begin
  if not public.is_admin() then
    raise exception 'Admin access required to list files'
      using errcode = '42501';
  end if;

  return (
    with files as (
      select
        u.id,
        u.form_id,
        f.title as form_title,
        u.response_id,
        coalesce(i.label, u.field_id) as question,
        u.original_filename,
        u.mime_type,
        u.size_bytes,
        u.created_at,
        u.expires_at,
        u.deleted_at,
        u.cleanup_error,
        -- A file past its date is already out of reach, even before the next
        -- clean-up.
        case
          when u.status in ('pending', 'uploaded', 'attached')
            and u.expires_at <= pg_catalog.now()
          then 'expired'
          else u.status
        end as status
      from public.form_uploads as u
      left join public.forms as f on f.id = u.form_id
      left join public.form_items as i
        on i.form_id = u.form_id
        and i.item_id = u.field_id
    ),
    matches as (
      select files.*
      from files
      where (
          files.original_filename ilike v_search
          or files.form_title ilike v_search
          or files.question ilike v_search
          or files.response_id::text ilike v_search
        )
        and (p_form_id is null or files.form_id = p_form_id)
        and (p_status is null or files.status = p_status)
        and (p_mime_type is null or files.mime_type = p_mime_type)
        and (p_sent_from is null or files.created_at >= p_sent_from)
        and (p_sent_before is null or files.created_at < p_sent_before)
    )
    select pg_catalog.jsonb_build_object(
      'total', (select count(*) from matches),
      'files', coalesce(
        (
          select pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'id', page.id,
              'formId', page.form_id,
              'formTitle', page.form_title,
              'responseId', page.response_id,
              'question', page.question,
              'fileName', page.original_filename,
              'mimeType', page.mime_type,
              'sizeBytes', page.size_bytes,
              'status', page.status,
              'createdAt', page.created_at,
              'expiresAt', page.expires_at,
              'deletedAt', page.deleted_at,
              'cleanupError', page.cleanup_error
            )
            order by page.created_at desc, page.id
          )
          from (
            select matches.*
            from matches
            order by matches.created_at desc, matches.id
            limit least(greatest(p_limit, 1), 100)
            offset greatest(p_offset, 0)
          ) as page
        ),
        '[]'::jsonb
      )
    )
  );
end;
$$;

comment on function public.list_form_uploads(text, uuid, text, text, timestamp with time zone, timestamp with time zone, integer, integer) is
  'One page of files, newest first. Search covers the file name, form, question and response ID.';

-- ---------------------------------------------------------------------------
-- Changes an admin can make
-- ---------------------------------------------------------------------------
create function public.extend_upload_retention(
  p_upload_ids uuid[],
  p_keep_until timestamp with time zone
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_upload record;
  v_changed integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Admin access required to keep files longer'
      using errcode = '42501';
  end if;

  if p_keep_until is null or p_keep_until <= pg_catalog.now() then
    raise exception 'The new date must be in the future'
      using errcode = '22023';
  end if;

  -- Only files with a date, and never to an earlier one.
  for v_upload in
    update public.form_uploads as u
    set
      keep_until = p_keep_until,
      expires_at = p_keep_until
    where u.id = any (p_upload_ids)
      and u.status = 'attached'
      and u.expires_at < p_keep_until
    returning u.id, u.form_id, u.response_id
  loop
    v_changed := v_changed + 1;
    perform public.log_audit_event(
      'upload.retention_extended',
      'form_upload',
      v_upload.id::text,
      'Kept a file longer',
      pg_catalog.jsonb_build_object(
        'formId', v_upload.form_id,
        'responseId', v_upload.response_id,
        'keepUntil', p_keep_until
      )
    );
  end loop;

  return v_changed;
end;
$$;

comment on function public.extend_upload_retention(uuid[], timestamp with time zone) is
  'Moves the deletion date of attached files later, and records it in the audit log. Returns how many changed.';

-- Takes the files away from everyone at once. delete-upload then removes them
-- from Backblaze, and clean-up retries any that fail.
create function public.expire_form_uploads(p_upload_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_upload record;
begin
  if not public.is_admin() then
    raise exception 'Admin access required to delete files'
      using errcode = '42501';
  end if;

  for v_upload in
    update public.form_uploads as u
    set
      status = 'expired',
      expires_at = pg_catalog.now()
    where u.id = any (p_upload_ids)
      and u.status in ('pending', 'uploaded', 'attached')
    returning u.id, u.form_id, u.response_id
  loop
    perform public.log_audit_event(
      'upload.deleted',
      'form_upload',
      v_upload.id::text,
      'Deleted a file',
      pg_catalog.jsonb_build_object(
        'formId', v_upload.form_id,
        'responseId', v_upload.response_id
      )
    );
  end loop;

  return (
    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('id', u.id, 'objectKey', u.object_key)
      ),
      '[]'::jsonb
    )
    from public.form_uploads as u
    where u.id = any (p_upload_ids)
      and u.status in ('expired', 'failed')
  );
end;
$$;

comment on function public.expire_form_uploads(uuid[]) is
  'Marks files as expired for an admin, records it in the audit log and returns what to delete from Backblaze. Called by delete-upload.';

-- ---------------------------------------------------------------------------
-- Who can call what
-- ---------------------------------------------------------------------------
revoke all on function public.get_storage_summary() from public, anon;
grant execute on function public.get_storage_summary() to authenticated;

revoke all on function public.list_form_uploads(text, uuid, text, text, timestamp with time zone, timestamp with time zone, integer, integer) from public, anon;
grant execute on function public.list_form_uploads(text, uuid, text, text, timestamp with time zone, timestamp with time zone, integer, integer) to authenticated;

revoke all on function public.extend_upload_retention(uuid[], timestamp with time zone) from public, anon;
grant execute on function public.extend_upload_retention(uuid[], timestamp with time zone) to authenticated;

revoke all on function public.expire_form_uploads(uuid[]) from public, anon;
grant execute on function public.expire_form_uploads(uuid[]) to authenticated;
