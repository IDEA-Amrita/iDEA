begin;

select plan(33);

-- ---------------------------------------------------------------------------
-- 1. Who can call it
-- ---------------------------------------------------------------------------
select is_empty(
  $$
    select r.role || ' ' || f.signature
    from (values ('anon'), ('authenticated')) as r(role)
    cross join (values
      ('public.submit_form_response(uuid, uuid, integer, jsonb, jsonb, uuid)'),
      ('public.new_response_reference()')
    ) as f(signature)
    where has_function_privilege(r.role, f.signature, 'EXECUTE')
  $$,
  'visitors and admins cannot call the function themselves'
);

-- ---------------------------------------------------------------------------
-- 2. Forms in every state, and helpers
-- ---------------------------------------------------------------------------
create temporary table test_forms (
  name text primary key,
  id uuid not null default gen_random_uuid()
);
insert into test_forms (name)
values
  ('open'), ('draft'), ('closed'), ('ended'), ('ends-later'), ('opens-later'),
  ('scheduled-open'), ('scheduled-no-date'), ('two-places'), ('files');

insert into public.forms (id, slug, title, status, opens_at, closes_at, capacity, published_version)
select
  f.id, 'submit-' || f.name, f.name, s.status, s.opens_at, s.closes_at, s.capacity, 2
from test_forms as f
join (values
  ('open', 'published', null::timestamptz, null::timestamptz, null::integer),
  ('draft', 'draft', null, null, null),
  ('closed', 'closed', null, null, null),
  ('ended', 'published', null, now(), null),
  ('ends-later', 'published', null, now() + interval '1 second', null),
  ('opens-later', 'published', now() + interval '1 day', null, null),
  ('scheduled-open', 'scheduled', now(), null, null),
  ('scheduled-no-date', 'scheduled', null, null, null),
  ('two-places', 'published', null, null, 2),
  ('files', 'published', null, null, null)
) as s(name, status, opens_at, closes_at, capacity) using (name);

insert into public.form_versions (form_id, version, snapshot)
select
  f.id, v.version,
  '{"items": [{"id": "resume", "type": "file", "config": {"maxFiles": 1}}]}'
from test_forms as f
cross join (values (1), (2)) as v(version);

create function pg_temp.submit(
  p_form text,
  p_submission uuid default gen_random_uuid(),
  p_version integer default 2,
  p_answers jsonb default '{"full_name": "Ravi"}',
  p_uploads jsonb default '[]',
  p_session uuid default null
)
returns jsonb
language sql
as $$
  select public.submit_form_response(
    p_submission,
    coalesce((select id from test_forms where name = p_form), gen_random_uuid()),
    p_version, p_answers, p_uploads, p_session
  );
$$;

create function pg_temp.saved(p_form text) returns bigint language sql as $$
  select count(*) from public.form_responses
  where form_id = (select id from test_forms where name = p_form);
$$;

create temporary table replies (name text primary key, reply jsonb);
grant all on test_forms, replies to service_role;

-- ---------------------------------------------------------------------------
-- 3. Saving
-- ---------------------------------------------------------------------------
set local role service_role;
insert into replies values ('first', pg_temp.submit('open', '50000000-0010-4000-8000-000000000001', 1));
reset role;

select is(
  (select reply - 'reference' from replies where name = 'first'),
  jsonb_build_object('ok', true, 'submittedAt', now()),
  'the server saves a response'
);
select matches(
  (select reply ->> 'reference' from replies where name = 'first'),
  '^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$',
  'the reference is easy to read out'
);
select results_eq(
  $$
    select r.form_version, r.submission_id, r.answers, r.status_id, r.submitted_at
    from public.form_responses as r
    where r.reference = (select reply ->> 'reference' from replies where name = 'first')
  $$,
  $$
    values (
      1, '50000000-0010-4000-8000-000000000001'::uuid,
      '{"full_name": "Ravi"}'::jsonb, null::text, now()
    )
  $$,
  'the row holds the answers and the older version that was answered'
);

insert into public.form_response_statuses (form_id, status_id, label, sort_order, is_default)
select id, s.status_id, s.label, s.sort_order, s.is_default
from test_forms
cross join (values ('s1', 'Submitted', 0, true), ('s2', 'Shortlisted', 1, false))
  as s(status_id, label, sort_order, is_default)
where name = 'open';
insert into replies values ('with status', pg_temp.submit('open'));
select is(
  (
    select status_id from public.form_responses
    where reference = (select reply ->> 'reference' from replies where name = 'with status')
  ),
  's1',
  'a response starts with the default status of the form'
);

-- ---------------------------------------------------------------------------
-- 4. The same submission again
-- ---------------------------------------------------------------------------
insert into replies values (
  'again',
  pg_temp.submit('open', '50000000-0010-4000-8000-000000000001', 1, '{"full_name": "Changed"}')
);
select is(
  (select reply from replies where name = 'again'),
  (select reply || '{"repeated": true}' from replies where name = 'first'),
  'sending again gives the same reference'
);
select is(pg_temp.saved('open'), 2::bigint, 'sending again saves nothing');
select is(
  (
    select answers ->> 'full_name' from public.form_responses
    where submission_id = '50000000-0010-4000-8000-000000000001'
  ),
  'Ravi',
  'the first answers are kept'
);
update public.forms set status = 'closed' where slug = 'submit-open';
select is(
  pg_temp.submit('open', '50000000-0010-4000-8000-000000000001', 1) ->> 'repeated',
  'true',
  'sending again works after the form has closed'
);
update public.forms set status = 'published' where slug = 'submit-open';

-- ---------------------------------------------------------------------------
-- 5. The form, its version and its times
-- ---------------------------------------------------------------------------
select is(pg_temp.submit('unknown'), '{"ok": false, "error": "FORM_NOT_FOUND"}', 'a deleted form is refused');
select is(pg_temp.submit('draft'), '{"ok": false, "error": "FORM_NOT_FOUND"}', 'a draft is refused');
select is(
  pg_temp.submit('open', p_version => 99),
  '{"ok": false, "error": "VERSION_NOT_FOUND"}',
  'a version that was never published is refused'
);
select is(pg_temp.submit('closed'), '{"ok": false, "error": "FORM_CLOSED"}', 'a closed form is refused');
select is(
  pg_temp.submit('ended'),
  '{"ok": false, "error": "FORM_CLOSED"}',
  'a form is closed from its closing time on'
);
select is(pg_temp.submit('ends-later') ->> 'ok', 'true', 'a form is open until its closing time');
select is(
  pg_temp.submit('opens-later'),
  jsonb_build_object('ok', false, 'error', 'FORM_NOT_OPEN', 'opensAt', now() + interval '1 day'),
  'a form that opens later says when'
);
select is(
  pg_temp.submit('scheduled-open') ->> 'ok',
  'true',
  'a scheduled form is open from its opening time on'
);
select is(
  pg_temp.submit('scheduled-no-date'),
  '{"ok": false, "error": "FORM_NOT_OPEN", "opensAt": null}',
  'a scheduled form without a date is not open'
);
select is(
  (
    select count(*) from public.form_responses as r
    join test_forms as f on f.id = r.form_id
    where f.name in ('draft', 'closed', 'ended', 'opens-later', 'scheduled-no-date')
  ),
  0::bigint,
  'nothing is saved for a form that is not open'
);

-- ---------------------------------------------------------------------------
-- 6. Places
-- ---------------------------------------------------------------------------
select is(
  pg_temp.submit('two-places', '50000000-0010-4000-8000-000000000002') ->> 'ok',
  'true',
  'the first place is given'
);
select is(pg_temp.submit('two-places') ->> 'ok', 'true', 'the last place is given');
select is(pg_temp.submit('two-places'), '{"ok": false, "error": "FORM_FULL"}', 'a full form is refused');
select is(
  pg_temp.submit('two-places', '50000000-0010-4000-8000-000000000002') ->> 'repeated',
  'true',
  'someone who has a place can send again when the form is full'
);
update public.forms set capacity = 1 where slug = 'submit-two-places';
select is(
  pg_temp.submit('two-places') ->> 'error',
  'FORM_FULL',
  'a form stays full when its places are reduced'
);
update public.forms set capacity = 2 where slug = 'submit-two-places';
delete from public.form_responses where submission_id = '50000000-0010-4000-8000-000000000002';
select is(pg_temp.submit('two-places') ->> 'ok', 'true', 'deleting a response frees its place');

-- ---------------------------------------------------------------------------
-- 7. Files
-- ---------------------------------------------------------------------------
create temporary table file as
select (reply ->> 'uploadId')::uuid as id, (reply ->> 'uploadSessionId')::uuid as session_id
from (
  select public.reserve_form_upload(
    (select id from test_forms where name = 'files'),
    'resume', 'Resume.pdf', 'application/pdf', 1000, 1, null, null
  ) as reply
) as reserved;

create function pg_temp.submit_file() returns jsonb language sql as $$
  select pg_temp.submit(
    'files',
    p_answers => jsonb_build_object('resume', jsonb_build_array(f.id)),
    p_uploads => jsonb_build_array(jsonb_build_object('fieldId', 'resume', 'uploadId', f.id)),
    p_session => f.session_id
  )
  from file as f;
$$;

select is(
  pg_temp.submit_file() -> 'fields',
  '{"resume": "UPLOAD_INVALID"}',
  'a file that was not checked is refused'
);
select is(pg_temp.saved('files'), 0::bigint, 'the answers are not saved without the file');

select public.complete_form_upload(id, session_id, 'v1') from file;
select is(pg_temp.submit_file() ->> 'ok', 'true', 'a checked file is accepted');
select results_eq(
  $$ select u.status, u.response_id from public.form_uploads as u join file using (id) $$,
  $$
    select 'attached', r.id from public.form_responses as r
    join test_forms as f on f.id = r.form_id where f.name = 'files'
  $$,
  'the file belongs to the saved response'
);

-- ---------------------------------------------------------------------------
-- 8. References
-- ---------------------------------------------------------------------------
select is(
  (select count(distinct public.new_response_reference()) from generate_series(1, 2000)),
  2000::bigint,
  'references are random'
);

create temporary sequence reference_calls;
grant all on sequence reference_calls to public;
create or replace function public.new_response_reference()
returns text
language plpgsql
as $$
begin
  return case when nextval('pg_temp.reference_calls') = 3 then 'NEXT-FREE' else 'USED-CODE' end;
end;
$$;
select is(pg_temp.submit('open') ->> 'reference', 'USED-CODE', 'a free reference is used');
select is(pg_temp.submit('open') ->> 'reference', 'NEXT-FREE', 'a taken reference is replaced by another');
select is(
  (select count(*) from public.form_responses where reference in ('USED-CODE', 'NEXT-FREE')),
  2::bigint,
  'both responses are saved'
);

select * from finish();
rollback;
