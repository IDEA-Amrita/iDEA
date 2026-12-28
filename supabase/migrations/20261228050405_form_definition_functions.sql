-- Form definition RPC functions:
--   1. public.get_form_definition(p_form_id uuid)
--   2. public.get_public_form_definition(p_slug text, p_version integer default null)
--   3. public.save_form_definition(p_form_id uuid, p_expected_revision integer, p_payload jsonb)
--   4. public.publish_form(p_form_id uuid)
--
-- All functions run as SECURITY DEFINER with `set search_path = ''`, verify
-- their callers explicitly, and revoke default PUBLIC execute privileges.

-- ---------------------------------------------------------------------------
-- 1. public.get_form_definition (Admin / service_role)
-- ---------------------------------------------------------------------------
create or replace function public.get_form_definition(p_form_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_form public.forms%rowtype;
  v_items jsonb;
  v_logic_rules jsonb;
  v_response_statuses jsonb;
  v_settings jsonb;
begin
  v_caller_role := coalesce(
    nullif(pg_catalog.current_setting('role', true), 'none'),
    session_user
  );

  if v_caller_role not in ('postgres', 'service_role') and not public.is_admin() then
    raise exception 'Admin access required to read form definition'
      using errcode = '42501';
  end if;

  if p_form_id is null then
    return null;
  end if;

  select f.*
  into v_form
  from public.forms as f
  where f.id = p_form_id;

  if not found then
    return null;
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      (
        pg_catalog.jsonb_build_object(
          'id', fi.item_id,
          'key', fi.key,
          'type', fi.type,
          'order', fi.sort_order,
          'label', fi.label,
          'config', fi.config
        )
        || case
          when fi.help_text is not null then
            pg_catalog.jsonb_build_object('helpText', fi.help_text)
          else '{}'::jsonb
        end
        || case
          when fi.type not in ('section', 'page_break') then
            pg_catalog.jsonb_build_object(
              'required', fi.required,
              'excludeFromSavedProgress', fi.exclude_from_saved_progress
            )
          else '{}'::jsonb
        end
        || case
          when fi.type in ('select', 'radio', 'multiselect') then
            pg_catalog.jsonb_build_object(
              'options',
              coalesce(
                (
                  select pg_catalog.jsonb_agg(
                    pg_catalog.jsonb_build_object(
                      'id', o.option_id,
                      'label', o.label,
                      'order', o.sort_order
                    )
                    order by o.sort_order asc, o.option_id asc
                  )
                  from public.form_item_options as o
                  where o.form_id = fi.form_id
                    and o.item_id = fi.item_id
                ),
                '[]'::jsonb
              )
            )
          else '{}'::jsonb
        end
      )
      order by fi.sort_order asc, fi.item_id asc
    ),
    '[]'::jsonb
  )
  into v_items
  from public.form_items as fi
  where fi.form_id = v_form.id;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', r.rule_id,
        'order', r.sort_order,
        'enabled', r.enabled,
        'when', r.condition,
        'action', r.action
      )
      order by r.sort_order asc, r.rule_id asc
    ),
    '[]'::jsonb
  )
  into v_logic_rules
  from public.form_logic_rules as r
  where r.form_id = v_form.id;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', s.status_id,
        'label', s.label,
        'color', s.color,
        'order', s.sort_order,
        'isDefault', s.is_default
      )
      order by s.sort_order asc, s.status_id asc
    ),
    '[]'::jsonb
  )
  into v_response_statuses
  from public.form_response_statuses as s
  where s.form_id = v_form.id;

  v_settings := pg_catalog.jsonb_build_object(
    'slug', v_form.slug,
    'status', v_form.status,
    'visibility', v_form.visibility,
    'opensAt', v_form.opens_at,
    'closesAt', v_form.closes_at,
    'capacity', v_form.capacity,
    'allowMultipleResponses', coalesce((v_form.settings ->> 'allowMultipleResponses')::boolean, false),
    'successMessage', coalesce(v_form.settings ->> 'successMessage', 'Thank you for your response.'),
    'redirectUrl', v_form.settings ->> 'redirectUrl',
    'dataCollectionNotice', v_form.settings ->> 'dataCollectionNotice',
    'uploadDefaults', coalesce(
      v_form.settings -> 'uploadDefaults',
      '{"allowedMimeTypes":["application/pdf","image/jpeg","image/png","image/webp"],"maxFileSizeBytes":5242880,"maxFilesPerField":1}'::jsonb
    ),
    'fileRetention', coalesce(
      v_form.settings -> 'fileRetention',
      '{"mode":"after_close","days":90}'::jsonb
    )
  );

  return pg_catalog.jsonb_build_object(
    'id', v_form.id,
    'title', v_form.title,
    'description', v_form.description,
    'revision', v_form.revision,
    'publishedVersion', v_form.published_version,
    'hasUnpublishedChanges', v_form.has_unpublished_changes,
    'settings', v_settings,
    'items', v_items,
    'logicRules', v_logic_rules,
    'responseStatuses', v_response_statuses,
    'createdAt', v_form.created_at,
    'updatedAt', v_form.updated_at
  );
end;
$$;

comment on function public.get_form_definition(uuid) is
  'Returns the full admin draft FormDefinition JSON for an authorised admin, or null if not found.';

revoke all on function public.get_form_definition(uuid) from public;
revoke all on function public.get_form_definition(uuid) from anon;
grant execute on function public.get_form_definition(uuid) to authenticated;
grant execute on function public.get_form_definition(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 2. public.get_public_form_definition (Public / anon / authenticated / service_role)
-- ---------------------------------------------------------------------------
create or replace function public.get_public_form_definition(
  p_slug text,
  p_version integer default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_slug text;
  v_form public.forms%rowtype;
  v_target_version integer;
  v_version_row public.form_versions%rowtype;
begin
  if p_slug is null or pg_catalog.length(pg_catalog.btrim(p_slug)) = 0 then
    return null;
  end if;

  v_slug := pg_catalog.lower(pg_catalog.btrim(p_slug));

  select f.*
  into v_form
  from public.forms as f
  where f.slug = v_slug;

  if not found then
    select f.*
    into v_form
    from public.form_previous_slugs as ps
    join public.forms as f on f.id = ps.form_id
    where ps.slug = v_slug;
  end if;

  if not found then
    return null;
  end if;

  -- Never expose draft forms or forms without a published version snapshot.
  if v_form.status = 'draft' or v_form.published_version is null then
    return null;
  end if;

  v_target_version := coalesce(p_version, v_form.published_version);
  if v_target_version < 1 then
    return null;
  end if;

  select fv.*
  into v_version_row
  from public.form_versions as fv
  where fv.form_id = v_form.id
    and fv.version = v_target_version;

  if not found then
    return null;
  end if;

  return pg_catalog.jsonb_build_object(
    'id', v_form.id,
    'slug', v_form.slug,
    'title', v_version_row.snapshot ->> 'title',
    'description', v_version_row.snapshot ->> 'description',
    'version', v_version_row.version,
    'status', v_form.status,
    'opensAt', v_form.opens_at,
    'closesAt', v_form.closes_at,
    'capacity', v_form.capacity,
    'allowMultipleResponses', coalesce((v_version_row.snapshot ->> 'allowMultipleResponses')::boolean, false),
    'successMessage', coalesce(v_version_row.snapshot ->> 'successMessage', 'Thank you for your response.'),
    'redirectUrl', v_version_row.snapshot ->> 'redirectUrl',
    'dataCollectionNotice', v_version_row.snapshot ->> 'dataCollectionNotice',
    'items', coalesce(v_version_row.snapshot -> 'items', '[]'::jsonb),
    'logicRules', coalesce(v_version_row.snapshot -> 'logicRules', '[]'::jsonb),
    'publishedAt', v_version_row.published_at
  );
end;
$$;

comment on function public.get_public_form_definition(text, integer) is
  'Returns a public-safe published form snapshot by current or previous slug (and optional pinned version), never exposing draft edits or admin metadata.';

revoke all on function public.get_public_form_definition(text, integer) from public;
grant execute on function public.get_public_form_definition(text, integer) to anon;
grant execute on function public.get_public_form_definition(text, integer) to authenticated;
grant execute on function public.get_public_form_definition(text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 3. public.save_form_definition (Admin / service_role, optimistic revision lock)
-- ---------------------------------------------------------------------------
create or replace function public.save_form_definition(
  p_form_id uuid,
  p_expected_revision integer,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_form public.forms%rowtype;
  v_settings_in jsonb;
  v_stored_settings jsonb;
  v_title text;
  v_description text;
  v_new_slug text;
  v_new_status text;
  v_new_visibility text;
  v_opens_at timestamp with time zone;
  v_closes_at timestamp with time zone;
  v_capacity integer;
  v_new_revision integer;
  v_updated_at timestamp with time zone;
  v_item jsonb;
  v_item_idx integer;
  v_item_id text;
  v_option jsonb;
  v_option_idx integer;
  v_option_id text;
  v_rule jsonb;
  v_rule_idx integer;
  v_status_row jsonb;
  v_status_idx integer;
begin
  v_caller_role := coalesce(
    nullif(pg_catalog.current_setting('role', true), 'none'),
    session_user
  );

  if v_caller_role not in ('postgres', 'service_role') and not public.is_admin() then
    raise exception 'Admin access required to save form definition'
      using errcode = '42501';
  end if;

  if p_form_id is null
    or p_expected_revision is null
    or p_expected_revision < 1
    or p_payload is null
    or pg_catalog.jsonb_typeof(p_payload) <> 'object'
  then
    raise exception 'Invalid save_form_definition arguments'
      using errcode = '22023';
  end if;

  -- Lock the form row to serialize concurrent edits cleanly.
  select f.*
  into v_form
  from public.forms as f
  where f.id = p_form_id
  for update;

  if not found then
    raise exception 'Form not found'
      using errcode = 'P0002';
  end if;

  -- Reject stale revisions without mutating any table.
  if v_form.revision <> p_expected_revision then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'error', 'STALE_REVISION',
      'currentRevision', v_form.revision
    );
  end if;

  v_settings_in := coalesce(p_payload -> 'settings', '{}'::jsonb);
  if pg_catalog.jsonb_typeof(v_settings_in) <> 'object' then
    raise exception 'Form settings must be a JSON object'
      using errcode = '22023';
  end if;

  v_title := coalesce(p_payload ->> 'title', v_form.title);
  v_description := case
    when p_payload ? 'description' then p_payload ->> 'description'
    else v_form.description
  end;

  v_new_slug := coalesce(
    nullif(pg_catalog.lower(pg_catalog.btrim(v_settings_in ->> 'slug')), ''),
    v_form.slug
  );
  v_new_status := coalesce(v_settings_in ->> 'status', v_form.status);
  v_new_visibility := coalesce(v_settings_in ->> 'visibility', v_form.visibility);

  v_opens_at := case
    when v_settings_in ? 'opensAt' then nullif(v_settings_in ->> 'opensAt', '')::timestamp with time zone
    else v_form.opens_at
  end;
  v_closes_at := case
    when v_settings_in ? 'closesAt' then nullif(v_settings_in ->> 'closesAt', '')::timestamp with time zone
    else v_form.closes_at
  end;
  v_capacity := case
    when v_settings_in ? 'capacity' then nullif(v_settings_in ->> 'capacity', '')::integer
    else v_form.capacity
  end;

  -- Keep top-level columns authoritative; store remaining settings in JSONB.
  v_stored_settings := v_form.settings || (
    v_settings_in - 'slug' - 'status' - 'visibility' - 'opensAt' - 'closesAt' - 'capacity'
  );

  -- Record previous slug on rename so old shared links keep resolving.
  if v_new_slug <> v_form.slug then
    if exists (
      select 1
      from public.form_previous_slugs as ps
      where ps.slug = v_new_slug
        and ps.form_id <> p_form_id
    ) then
      raise exception 'Slug is already reserved by another form'
        using errcode = '23505';
    end if;

    delete from public.form_previous_slugs
    where slug = v_new_slug
      and form_id = p_form_id;

    insert into public.form_previous_slugs (slug, form_id)
    values (v_form.slug, p_form_id)
    on conflict (slug) do nothing;
  end if;

  update public.forms
  set
    slug = v_new_slug,
    title = v_title,
    description = v_description,
    status = v_new_status,
    visibility = v_new_visibility,
    opens_at = v_opens_at,
    closes_at = v_closes_at,
    capacity = v_capacity,
    settings = v_stored_settings,
    revision = v_form.revision + 1,
    has_unpublished_changes = (v_form.published_version is not null)
  where id = p_form_id
  returning revision, updated_at
  into v_new_revision, v_updated_at;

  -- Sync draft items and choice options atomically, preserving stable IDs.
  if p_payload ? 'items' then
    if pg_catalog.jsonb_typeof(p_payload -> 'items') <> 'array' then
      raise exception 'Form items must be a JSON array'
        using errcode = '22023';
    end if;

    delete from public.form_items
    where form_id = p_form_id;

    v_item_idx := 0;
    for v_item in
      select value from pg_catalog.jsonb_array_elements(p_payload -> 'items')
    loop
      if pg_catalog.jsonb_typeof(v_item) <> 'object' then
        raise exception 'Each form item must be a JSON object'
          using errcode = '22023';
      end if;

      v_item_id := v_item ->> 'id';
      insert into public.form_items (
        form_id,
        item_id,
        type,
        key,
        label,
        help_text,
        required,
        exclude_from_saved_progress,
        sort_order,
        config
      )
      values (
        p_form_id,
        v_item_id,
        v_item ->> 'type',
        v_item ->> 'key',
        v_item ->> 'label',
        v_item ->> 'helpText',
        coalesce((v_item ->> 'required')::boolean, false),
        coalesce((v_item ->> 'excludeFromSavedProgress')::boolean, false),
        coalesce((v_item ->> 'order')::integer, v_item_idx),
        coalesce(v_item -> 'config', '{}'::jsonb)
      );

      if v_item ? 'options' then
        if pg_catalog.jsonb_typeof(v_item -> 'options') <> 'array' then
          raise exception 'Item options must be a JSON array'
            using errcode = '22023';
        end if;

        v_option_idx := 0;
        for v_option in
          select value from pg_catalog.jsonb_array_elements(v_item -> 'options')
        loop
          if pg_catalog.jsonb_typeof(v_option) <> 'object' then
            raise exception 'Each item option must be a JSON object'
              using errcode = '22023';
          end if;

          v_option_id := v_option ->> 'id';
          if v_option_id is not null and v_option_id like 'other:%' then
            raise exception 'Option ID must not start with other:'
              using errcode = '22023';
          end if;

          insert into public.form_item_options (
            form_id,
            item_id,
            option_id,
            label,
            sort_order
          )
          values (
            p_form_id,
            v_item_id,
            v_option_id,
            v_option ->> 'label',
            coalesce((v_option ->> 'order')::integer, v_option_idx)
          );

          v_option_idx := v_option_idx + 1;
        end loop;
      end if;

      v_item_idx := v_item_idx + 1;
    end loop;
  end if;

  -- Sync draft logic rules atomically.
  if p_payload ? 'logicRules' then
    if pg_catalog.jsonb_typeof(p_payload -> 'logicRules') <> 'array' then
      raise exception 'Form logicRules must be a JSON array'
        using errcode = '22023';
    end if;

    delete from public.form_logic_rules
    where form_id = p_form_id;

    v_rule_idx := 0;
    for v_rule in
      select value from pg_catalog.jsonb_array_elements(p_payload -> 'logicRules')
    loop
      if pg_catalog.jsonb_typeof(v_rule) <> 'object' then
        raise exception 'Each logic rule must be a JSON object'
          using errcode = '22023';
      end if;

      insert into public.form_logic_rules (
        form_id,
        rule_id,
        sort_order,
        enabled,
        condition,
        action
      )
      values (
        p_form_id,
        v_rule ->> 'id',
        coalesce((v_rule ->> 'order')::integer, v_rule_idx),
        coalesce((v_rule ->> 'enabled')::boolean, true),
        v_rule -> 'when',
        v_rule -> 'action'
      );

      v_rule_idx := v_rule_idx + 1;
    end loop;
  end if;

  -- Sync custom CRM response statuses atomically.
  if p_payload ? 'responseStatuses' then
    if pg_catalog.jsonb_typeof(p_payload -> 'responseStatuses') <> 'array' then
      raise exception 'Form responseStatuses must be a JSON array'
        using errcode = '22023';
    end if;

    delete from public.form_response_statuses
    where form_id = p_form_id;

    v_status_idx := 0;
    for v_status_row in
      select value from pg_catalog.jsonb_array_elements(p_payload -> 'responseStatuses')
    loop
      if pg_catalog.jsonb_typeof(v_status_row) <> 'object' then
        raise exception 'Each response status must be a JSON object'
          using errcode = '22023';
      end if;

      insert into public.form_response_statuses (
        form_id,
        status_id,
        label,
        color,
        sort_order,
        is_default
      )
      values (
        p_form_id,
        v_status_row ->> 'id',
        v_status_row ->> 'label',
        coalesce(nullif(v_status_row ->> 'color', ''), '#6b5cfa'),
        coalesce((v_status_row ->> 'order')::integer, v_status_idx),
        coalesce((v_status_row ->> 'isDefault')::boolean, false)
      );

      v_status_idx := v_status_idx + 1;
    end loop;
  end if;

  -- Audit form closure transitions.
  if v_form.status <> 'closed' and v_new_status = 'closed' then
    perform public.log_audit_event(
      'form.closed',
      'form',
      p_form_id::text,
      'Closed form ' || v_title,
      pg_catalog.jsonb_build_object(
        'slug', v_new_slug,
        'revision', v_new_revision
      )
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'revision', v_new_revision,
    'updatedAt', v_updated_at
  );
end;
$$;

comment on function public.save_form_definition(uuid, integer, jsonb) is
  'Atomically saves a draft form definition after verifying expected revision (optimistic concurrency), preserving stable IDs and previous slugs.';

revoke all on function public.save_form_definition(uuid, integer, jsonb) from public;
revoke all on function public.save_form_definition(uuid, integer, jsonb) from anon;
grant execute on function public.save_form_definition(uuid, integer, jsonb) to authenticated;
grant execute on function public.save_form_definition(uuid, integer, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 4. public.publish_form (Admin / service_role, immutable snapshot creation)
-- ---------------------------------------------------------------------------
create or replace function public.publish_form(p_form_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_form public.forms%rowtype;
  v_items jsonb;
  v_logic_rules jsonb;
  v_snapshot jsonb;
  v_new_version integer;
  v_next_status text;
  v_new_revision integer;
  v_published_at timestamp with time zone;
begin
  v_caller_role := coalesce(
    nullif(pg_catalog.current_setting('role', true), 'none'),
    session_user
  );

  if v_caller_role not in ('postgres', 'service_role') and not public.is_admin() then
    raise exception 'Admin access required to publish form'
      using errcode = '42501';
  end if;

  if p_form_id is null then
    raise exception 'Form ID is required'
      using errcode = '22023';
  end if;

  select f.*
  into v_form
  from public.forms as f
  where f.id = p_form_id
  for update;

  if not found then
    raise exception 'Form not found'
      using errcode = 'P0002';
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      (
        pg_catalog.jsonb_build_object(
          'id', fi.item_id,
          'key', fi.key,
          'type', fi.type,
          'order', fi.sort_order,
          'label', fi.label,
          'config', fi.config
        )
        || case
          when fi.help_text is not null then
            pg_catalog.jsonb_build_object('helpText', fi.help_text)
          else '{}'::jsonb
        end
        || case
          when fi.type not in ('section', 'page_break') then
            pg_catalog.jsonb_build_object(
              'required', fi.required,
              'excludeFromSavedProgress', fi.exclude_from_saved_progress
            )
          else '{}'::jsonb
        end
        || case
          when fi.type in ('select', 'radio', 'multiselect') then
            pg_catalog.jsonb_build_object(
              'options',
              coalesce(
                (
                  select pg_catalog.jsonb_agg(
                    pg_catalog.jsonb_build_object(
                      'id', o.option_id,
                      'label', o.label,
                      'order', o.sort_order
                    )
                    order by o.sort_order asc, o.option_id asc
                  )
                  from public.form_item_options as o
                  where o.form_id = fi.form_id
                    and o.item_id = fi.item_id
                ),
                '[]'::jsonb
              )
            )
          else '{}'::jsonb
        end
      )
      order by fi.sort_order asc, fi.item_id asc
    ),
    '[]'::jsonb
  )
  into v_items
  from public.form_items as fi
  where fi.form_id = v_form.id;

  -- Copy only enabled logic rules into the published snapshot as plain LogicRule objects.
  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', r.rule_id,
        'when', r.condition,
        'action', r.action
      )
      order by r.sort_order asc, r.rule_id asc
    ),
    '[]'::jsonb
  )
  into v_logic_rules
  from public.form_logic_rules as r
  where r.form_id = v_form.id
    and r.enabled = true;

  v_snapshot := pg_catalog.jsonb_build_object(
    'title', v_form.title,
    'description', v_form.description,
    'allowMultipleResponses', coalesce((v_form.settings ->> 'allowMultipleResponses')::boolean, false),
    'successMessage', coalesce(v_form.settings ->> 'successMessage', 'Thank you for your response.'),
    'redirectUrl', v_form.settings ->> 'redirectUrl',
    'dataCollectionNotice', v_form.settings ->> 'dataCollectionNotice',
    'items', v_items,
    'logicRules', v_logic_rules
  );

  v_new_version := coalesce(v_form.published_version, 0) + 1;
  v_next_status := case
    when v_form.status = 'draft' then 'published'
    else v_form.status
  end;

  insert into public.form_versions (
    form_id,
    version,
    snapshot,
    published_by
  )
  values (
    p_form_id,
    v_new_version,
    v_snapshot,
    auth.uid()
  )
  returning published_at
  into v_published_at;

  update public.forms
  set
    published_version = v_new_version,
    has_unpublished_changes = false,
    status = v_next_status,
    revision = v_form.revision + 1
  where id = p_form_id
  returning revision
  into v_new_revision;

  perform public.log_audit_event(
    'form.published',
    'form',
    p_form_id::text,
    'Published version ' || v_new_version::text,
    pg_catalog.jsonb_build_object(
      'slug', v_form.slug,
      'version', v_new_version,
      'revision', v_new_revision
    )
  );

  return pg_catalog.jsonb_build_object(
    'formId', p_form_id,
    'version', v_new_version,
    'revision', v_new_revision,
    'publishedAt', v_published_at
  );
end;
$$;

comment on function public.publish_form(uuid) is
  'Publishes the current draft of a form into a new immutable form_versions snapshot, updates forms metadata, and records an audit log entry.';

revoke all on function public.publish_form(uuid) from public;
revoke all on function public.publish_form(uuid) from anon;
grant execute on function public.publish_form(uuid) to authenticated;
grant execute on function public.publish_form(uuid) to service_role;
