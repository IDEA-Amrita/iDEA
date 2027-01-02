begin;

select plan(21);

-- ---------------------------------------------------------------------------
-- 1. Access
-- ---------------------------------------------------------------------------
select ok(
  (select relrowsecurity from pg_class where oid = 'public.form_responses'::regclass),
  'RLS is enabled on public.form_responses'
);
select ok(
  not has_table_privilege('anon', 'public.form_responses', 'SELECT'),
  'anon has no access to form_responses'
);
select is_empty(
  $$
    select r.role || ' ' || p.privilege
    from (values ('anon'), ('authenticated'), ('service_role')) as r(role)
    cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) as p(privilege)
    where has_table_privilege(r.role, 'public.form_responses', p.privilege)
  $$,
  'no API role can write to form_responses directly'
);
select is_empty(
  $$
    select r.role || ' ' || f.signature
    from (values ('anon'), ('authenticated')) as r(role)
    cross join (values
      ('public.set_form_response_updated_at()'),
      ('public.expire_deleted_response_uploads()')
    ) as f(signature)
    where has_function_privilege(r.role, f.signature, 'EXECUTE')
  $$,
  'the trigger functions cannot be called'
);

-- ---------------------------------------------------------------------------
-- 2. Two accounts, two forms and a helper that stores a response
-- ---------------------------------------------------------------------------
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    'aaaaaaaa-0009-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'responses-admin@example.test', '', now(),
    '{"provider":"email","providers":["email"],"role":"admin"}', '{}', now(), now()
  ),
  (
    'aaaaaaaa-0009-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'responses-member@example.test', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()
  );

insert into public.forms (id, slug, title)
values
  ('f0000000-0009-4000-8000-000000000001', 'responses-hackathon', 'Hackathon'),
  ('f0000000-0009-4000-8000-000000000002', 'responses-feedback', 'Feedback');

insert into public.form_versions (form_id, version, snapshot)
values
  ('f0000000-0009-4000-8000-000000000001', 1, '{}'),
  ('f0000000-0009-4000-8000-000000000001', 2, '{}'),
  ('f0000000-0009-4000-8000-000000000002', 1, '{}');

create function pg_temp.store(
  p_reference text,
  p_submission uuid default gen_random_uuid(),
  p_version integer default 1,
  p_answers jsonb default '{"full_name": "Ravi"}',
  p_form uuid default 'f0000000-0009-4000-8000-000000000001'
)
returns uuid
language sql
as $$
  insert into public.form_responses (form_id, form_version, submission_id, reference, answers)
  values (p_form, p_version, p_submission, p_reference, p_answers)
  returning id;
$$;

-- ---------------------------------------------------------------------------
-- 3. What the table accepts
-- ---------------------------------------------------------------------------
select lives_ok(
  $$ select pg_temp.store('REF-1', '50000000-0009-4000-8000-000000000001') $$,
  'a response is stored'
);
select results_eq(
  $$ select status_id, tags from public.form_responses where reference = 'REF-1' $$,
  $$ values (null::text, '{}'::text[]) $$,
  'a new response has no status and no tags'
);
select throws_ok(
  $$ select pg_temp.store('REF-2', '50000000-0009-4000-8000-000000000001') $$,
  '23505', null,
  'the same submission cannot be stored twice for a form'
);
select lives_ok(
  $$
    select pg_temp.store(
      'REF-3', '50000000-0009-4000-8000-000000000001',
      p_form => 'f0000000-0009-4000-8000-000000000002'
    )
  $$,
  'another form can use the same submission ID'
);
select throws_ok(
  $$ select pg_temp.store('REF-1') $$,
  '23505', null,
  'a reference is never used twice'
);
select throws_ok(
  $$ select pg_temp.store(' ') $$,
  '23514', null,
  'a reference cannot be empty'
);
select throws_ok(
  $$ select pg_temp.store('REF-4', p_answers => '["Ravi"]') $$,
  '23514', null,
  'answers must be an object'
);
select throws_ok(
  $$ select pg_temp.store('REF-5', p_version => 3) $$,
  '23503', null,
  'the answered version must exist'
);
select throws_ok(
  $$ delete from public.form_versions
     where form_id = 'f0000000-0009-4000-8000-000000000001' and version = 1 $$,
  '23503', null,
  'a version with responses cannot be deleted'
);

-- ---------------------------------------------------------------------------
-- 4. Who can read
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0009-4000-8000-000000000002","role":"authenticated","app_metadata":{"provider":"email"}}';
select is((select count(*) from public.form_responses), 0::bigint, 'a member reads no responses');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0009-4000-8000-000000000001","role":"authenticated","app_metadata":{"role":"admin"}}';
select is((select count(*) from public.form_responses), 2::bigint, 'an admin reads every response');
select throws_ok(
  $$ update public.form_responses set answers = '{}' $$,
  '42501', null,
  'an admin cannot change answers directly'
);
reset role;

-- ---------------------------------------------------------------------------
-- 5. Changing and deleting
-- ---------------------------------------------------------------------------
update public.form_responses
set updated_at = '2020-01-01', tags = '{hardware}'
where reference = 'REF-1';
select is(
  (select updated_at from public.form_responses where reference = 'REF-1'),
  now(),
  'a change updates updated_at'
);

insert into public.form_uploads (
  form_id, response_id, field_id, session_hash, object_key, object_version_id,
  original_filename, mime_type, size_bytes, status
)
select
  r.form_id, r.id, 'resume', 'hash', 'responses-test/' || r.reference, 'v1',
  'Resume.pdf', 'application/pdf', 1000, 'attached'
from public.form_responses as r;

delete from public.form_responses where reference = 'REF-1';
select results_eq(
  $$
    select object_key, status, expires_at from public.form_uploads
    where object_key like 'responses-test/%' order by object_key
  $$,
  $$
    values
      ('responses-test/REF-1', 'expired', now()),
      ('responses-test/REF-3', 'attached', null::timestamptz)
  $$,
  'deleting a response expires only its own files and keeps their records'
);

select pg_temp.store('REF-6', p_version => 2);
select lives_ok(
  $$ delete from public.forms where id = 'f0000000-0009-4000-8000-000000000001' $$,
  'a form with responses can be deleted'
);
select results_eq(
  $$ select reference from public.form_responses where reference like 'REF-%' $$,
  $$ values ('REF-3') $$,
  'deleting a form deletes only its own responses'
);

-- ---------------------------------------------------------------------------
-- 6. Newest first uses the index
-- ---------------------------------------------------------------------------
set local enable_seqscan = off;
set local enable_sort = off;
set local enable_bitmapscan = off;
create function pg_temp.newest_first_plan() returns text language plpgsql as $$
declare
  v_plan json;
begin
  execute $q$
    explain (format json)
    select * from public.form_responses
    where form_id = 'f0000000-0009-4000-8000-000000000002'
    order by submitted_at desc, id limit 50
  $q$ into v_plan;
  return v_plan::text;
end;
$$;
select ok(
  pg_temp.newest_first_plan() like '%form_responses_form_id_submitted_at_idx%'
    and pg_temp.newest_first_plan() not like '%Sort"%',
  'pages of responses, newest first, are read in index order'
);

select * from finish();
rollback;
