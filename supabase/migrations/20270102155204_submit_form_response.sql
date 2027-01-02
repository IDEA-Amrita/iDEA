-- Saves a submitted form. See docs/contracts/submission.md, section 4.3.

-- ---------------------------------------------------------------------------
-- The code shown to the respondent, such as K7M4-Q2XP
-- ---------------------------------------------------------------------------
create function public.new_response_reference()
returns text
language sql
volatile
set search_path = ''
as $$
  -- Without 0, 1, I and O, which are easy to mix up.
  select pg_catalog.string_agg(
    pg_catalog.substr(
      '23456789ABCDEFGHJKLMNPQRSTUVWXYZ',
      pg_catalog.floor(pg_catalog.random() * 32)::integer + 1,
      1
    ) || case when n = 4 then '-' else '' end,
    '' order by n
  )
  from pg_catalog.generate_series(1, 8) as n;
$$;

-- ---------------------------------------------------------------------------
-- Checks the form and saves the response
-- ---------------------------------------------------------------------------
-- submit-form has already checked the answers. This checks what can change
-- while other people submit.
create function public.submit_form_response(
  p_submission_id uuid,
  p_form_id uuid,
  p_form_version integer,
  p_answers jsonb,
  p_uploads jsonb,
  p_upload_session_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now constant timestamp with time zone := pg_catalog.now();
  v_id constant uuid := pg_catalog.gen_random_uuid();
  v_form public.forms%rowtype;
  v_saved public.form_responses%rowtype;
  v_taken integer;
  v_attached jsonb;
  v_status_id text;
begin
  -- 1. Lock the form. Anyone else submitting it waits here until this
  --    submission is finished, so two people cannot take the last place.
  select * into v_form
  from public.forms
  where id = p_form_id
  for update;

  -- 2. Sent before? Give the same reply again and save nothing.
  select * into v_saved
  from public.form_responses
  where form_id = p_form_id
    and submission_id = p_submission_id;

  if found then
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'reference', v_saved.reference,
      'submittedAt', v_saved.submitted_at,
      'repeated', true
    );
  end if;

  -- 3. The form and the version must be real. Older versions are accepted.
  if v_form.id is null or v_form.status = 'draft' then
    return '{"ok": false, "error": "FORM_NOT_FOUND"}'::jsonb;
  end if;

  if not exists (
    select 1
    from public.form_versions
    where form_id = p_form_id
      and version = p_form_version
  ) then
    return '{"ok": false, "error": "VERSION_NOT_FOUND"}'::jsonb;
  end if;

  -- 4. The form must be open now.
  if v_form.status = 'closed' or v_form.closes_at <= v_now then
    return '{"ok": false, "error": "FORM_CLOSED"}'::jsonb;
  end if;

  if v_form.opens_at > v_now
    or (v_form.status = 'scheduled' and v_form.opens_at is null)
  then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'error', 'FORM_NOT_OPEN',
      'opensAt', v_form.opens_at
    );
  end if;

  -- 5. There must be a place left. No capacity means no limit.
  if v_form.capacity is not null then
    select count(*) into v_taken
    from public.form_responses
    where form_id = p_form_id;

    if v_taken >= v_form.capacity then
      return '{"ok": false, "error": "FORM_FULL"}'::jsonb;
    end if;
  end if;

  -- 6. Attach the files. If one is refused, nothing is saved.
  v_attached := public.attach_form_uploads(
    v_id, p_form_id, p_form_version, p_upload_session_id, p_uploads
  );
  if not (v_attached ->> 'ok')::boolean then
    return v_attached;
  end if;

  -- 7. Save the response. If the reference is taken, try another one.
  select status_id into v_status_id
  from public.form_response_statuses
  where form_id = p_form_id
    and is_default;

  loop
    insert into public.form_responses (
      id, form_id, form_version, submission_id, reference, answers, status_id
    )
    values (
      v_id, p_form_id, p_form_version, p_submission_id,
      public.new_response_reference(), p_answers, v_status_id
    )
    on conflict (reference) do nothing
    returning * into v_saved;

    exit when found;
  end loop;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'reference', v_saved.reference,
    'submittedAt', v_saved.submitted_at
  );
end;
$$;

comment on function public.submit_form_response(uuid, uuid, integer, jsonb, jsonb, uuid) is
  'Checks that the form is open and has a place, then saves the response. For submit-form only.';

-- ---------------------------------------------------------------------------
-- Only the server can call it
-- ---------------------------------------------------------------------------
revoke all on function public.new_response_reference() from public, anon, authenticated, service_role;
revoke all on function public.submit_form_response(uuid, uuid, integer, jsonb, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.submit_form_response(uuid, uuid, integer, jsonb, jsonb, uuid) to service_role;
