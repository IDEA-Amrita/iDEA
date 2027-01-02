begin;

select plan(57);

-- ---------------------------------------------------------------------------
-- 1. Table and function access
-- ---------------------------------------------------------------------------
select has_table('public', 'form_uploads', 'form_uploads table exists');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.form_uploads'::regclass),
  'RLS is enabled on public.form_uploads'
);
select ok(
  not has_table_privilege('anon', 'public.form_uploads', 'SELECT'),
  'anon has no access to form_uploads'
);
select ok(
  not has_table_privilege('anon', 'public.form_upload_usage', 'SELECT'),
  'anon has no access to form_upload_usage'
);
select is_empty(
  $$
    select r.role || ' ' || p.privilege
    from (values ('authenticated'), ('service_role')) as r(role)
    cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) as p(privilege)
    where has_table_privilege(r.role, 'public.form_uploads', p.privilege)
  $$,
  'no API role can write to form_uploads directly'
);
select is_empty(
  $$
    select r.role || ' ' || f.signature
    from (values ('anon'), ('authenticated')) as r(role)
    cross join (values
      ('public.upload_session_hash(uuid)'),
      ('public.reserve_form_upload(uuid, text, text, text, bigint, integer, uuid, uuid)'),
      ('public.get_form_upload(uuid, uuid)'),
      ('public.complete_form_upload(uuid, uuid, text)'),
      ('public.fail_form_upload(uuid, uuid)')
    ) as f(signature)
    where has_function_privilege(r.role, f.signature, 'EXECUTE')
  $$,
  'only the server can call the upload functions'
);

-- ---------------------------------------------------------------------------
-- 2. Test accounts and a helper that reserves with short arguments
-- ---------------------------------------------------------------------------
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    'aaaaaaaa-0006-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'uploads-admin@example.test', '', now(),
    '{"provider":"email","providers":["email"],"role":"admin"}', '{}', now(), now()
  ),
  (
    'aaaaaaaa-0006-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'uploads-member@example.test', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()
  );

create function pg_temp.reserve(
  p_session uuid default null,
  p_replaces uuid default null,
  p_max_files integer default 1,
  p_size bigint default 1000,
  p_field text default 'resume',
  p_form uuid default 'f0000000-0006-4000-8000-000000000001'
)
returns jsonb
language sql
as $$
  select public.reserve_form_upload(
    p_form, p_field, 'Resume.pdf', 'application/pdf', p_size, p_max_files, p_session, p_replaces
  );
$$;

create temporary table replies (name text primary key, reply jsonb);

create function pg_temp.upload(p_name text) returns uuid language sql as $$
  select (reply ->> 'uploadId')::uuid from replies where name = p_name;
$$;
create function pg_temp.session(p_name text) returns uuid language sql as $$
  select (reply ->> 'uploadSessionId')::uuid from replies where name = p_name;
$$;
create function pg_temp.status(p_name text) returns text language sql as $$
  select status from public.form_uploads where id = pg_temp.upload(p_name);
$$;

-- ---------------------------------------------------------------------------
-- 3. Reserving space
-- ---------------------------------------------------------------------------
insert into replies values ('a', pg_temp.reserve());

select is((select reply ->> 'ok' from replies where name = 'a'), 'true', 'the first file is approved');
select isnt(pg_temp.session('a'), null, 'the first file creates a session');
select is(pg_temp.status('a'), 'pending', 'an approved file starts as pending');
select is(
  (select expires_at - created_at from public.form_uploads where id = pg_temp.upload('a')),
  interval '1 hour',
  'a pending file expires after 1 hour'
);
select is(
  (select count(*) from public.form_uploads as u where u::text like '%' || pg_temp.session('a')::text || '%'),
  0::bigint,
  'the session ID is not stored anywhere in the row'
);
select is(
  (select object_key from public.form_uploads where id = pg_temp.upload('a')),
  'forms/f0000000-0006-4000-8000-000000000001/' || pg_temp.upload('a')::text,
  'the storage path holds random IDs only'
);

select is(
  pg_temp.reserve(pg_temp.session('a')) ->> 'error', 'TOO_MANY_FILES',
  'a file still uploading counts towards the limit'
);
select is(
  pg_temp.reserve(pg_temp.session('a'), p_field => 'portfolio') ->> 'ok', 'true',
  'another question has its own limit'
);
select is(
  pg_temp.reserve(gen_random_uuid()) ->> 'error', 'UPLOAD_SESSION_ENDED',
  'an unknown session is refused'
);
select is(
  pg_temp.reserve(pg_temp.session('a'), p_form => 'f0000000-0006-4000-8000-000000000002') ->> 'error',
  'UPLOAD_SESSION_ENDED',
  'a session cannot be used for another form'
);

-- ---------------------------------------------------------------------------
-- 4. Checking a file
-- ---------------------------------------------------------------------------
select is(
  public.get_form_upload(pg_temp.upload('a'), gen_random_uuid()) ->> 'error', 'UPLOAD_NOT_FOUND',
  'an upload cannot be read with another session'
);
select is(
  public.complete_form_upload(pg_temp.upload('a'), gen_random_uuid(), 'v1') ->> 'error', 'UPLOAD_NOT_FOUND',
  'an upload cannot be completed with another session'
);
select is(
  public.complete_form_upload(pg_temp.upload('a'), pg_temp.session('a'), 'v1') ->> 'ok', 'true',
  'a checked file is accepted'
);
select is(pg_temp.status('a'), 'uploaded', 'a checked file becomes uploaded');
select is(
  (select expires_at - uploaded_at from public.form_uploads where id = pg_temp.upload('a')),
  interval '24 hours',
  'an uploaded file expires after 24 hours'
);
select is(
  public.complete_form_upload(pg_temp.upload('a'), pg_temp.session('a'), 'v2') - 'status',
  public.complete_form_upload(pg_temp.upload('a'), pg_temp.session('a'), 'v3') - 'status',
  'checking again gives the same reply'
);
select is(
  (select object_version_id from public.form_uploads where id = pg_temp.upload('a')), 'v1',
  'the first checked version is kept'
);

-- ---------------------------------------------------------------------------
-- 5. Replacing a file
-- ---------------------------------------------------------------------------
insert into replies values ('b', pg_temp.reserve(pg_temp.session('a'), pg_temp.upload('a')));
select is((select reply ->> 'ok' from replies where name = 'b'), 'true', 'a replacement is approved at the limit');
select is(pg_temp.status('a'), 'uploaded', 'the old file stays until the new one is checked');
select is(
  pg_temp.reserve(pg_temp.session('a')) ->> 'error', 'TOO_MANY_FILES',
  'a replacement counts once, not twice'
);

-- The connection drops, so the replacement is itself replaced.
insert into replies values ('c', pg_temp.reserve(pg_temp.session('a'), pg_temp.upload('b')));
select is((select reply ->> 'ok' from replies where name = 'c'), 'true', 'an interrupted upload can be replaced');

select is(
  public.complete_form_upload(pg_temp.upload('c'), pg_temp.session('a'), 'v1') ->> 'ok', 'true',
  'the last replacement is accepted'
);
select is(
  array[pg_temp.status('a'), pg_temp.status('b'), pg_temp.status('c')],
  array['expired', 'expired', 'uploaded'],
  'every file it replaced expires'
);
select is(
  pg_temp.reserve(pg_temp.session('a')) ->> 'error', 'TOO_MANY_FILES',
  'replaced files do not free another place'
);
select is(
  pg_temp.reserve(pg_temp.session('a'), pg_temp.upload('a')) ->> 'error', 'UPLOAD_EXPIRED',
  'an expired file cannot be replaced'
);
select is(
  pg_temp.reserve(pg_temp.session('a'), pg_temp.upload('c'), p_field => 'portfolio') ->> 'error',
  'UPLOAD_NOT_FOUND',
  'a file cannot replace one from another question'
);
select is(
  public.get_form_upload(pg_temp.upload('a'), pg_temp.session('a')) ->> 'error', 'UPLOAD_EXPIRED',
  'an expired upload cannot be checked'
);

-- ---------------------------------------------------------------------------
-- 6. A file that is not what was declared
-- ---------------------------------------------------------------------------
insert into replies values ('d', pg_temp.reserve());
select public.fail_form_upload(pg_temp.upload('d'), gen_random_uuid());
select is(pg_temp.status('d'), 'pending', 'another session cannot fail an upload');
select public.fail_form_upload(pg_temp.upload('d'), pg_temp.session('d'));
select is(pg_temp.status('d'), 'failed', 'a wrong file is marked as failed');
select is(
  public.complete_form_upload(pg_temp.upload('d'), pg_temp.session('d'), 'v1') ->> 'error', 'FILE_MISMATCH',
  'a failed upload cannot be completed later'
);
select is(
  pg_temp.reserve(pg_temp.session('d')) ->> 'ok', 'true',
  'a failed upload does not count towards the limit'
);

select public.fail_form_upload(pg_temp.upload('c'), pg_temp.session('a'));
select is(pg_temp.status('c'), 'uploaded', 'a checked file cannot be marked as failed');

-- ---------------------------------------------------------------------------
-- 7. Limits over time: URL life, session life, 50 uploads
-- ---------------------------------------------------------------------------
insert into replies values ('e', pg_temp.reserve());
update public.form_uploads set created_at = now() - interval '11 minutes' where id = pg_temp.upload('e');
select is(
  pg_temp.reserve(pg_temp.session('e')) ->> 'ok', 'true',
  'an upload whose URL ran out does not block the question'
);
update public.form_uploads set expires_at = now() where id = pg_temp.upload('e');
select is(
  public.complete_form_upload(pg_temp.upload('e'), pg_temp.session('e'), 'v1') ->> 'error', 'UPLOAD_EXPIRED',
  'a file past its hour cannot be completed'
);

insert into replies values ('f', pg_temp.reserve());
update public.form_uploads
set created_at = now() - interval '24 hours'
where id = pg_temp.upload('f');
select is(
  pg_temp.reserve(pg_temp.session('f'), p_max_files => 5) ->> 'error', 'UPLOAD_SESSION_ENDED',
  'a session ends 24 hours after its last upload'
);

insert into replies values ('g', pg_temp.reserve(p_max_files => 100));
select is(
  (select count(*) from generate_series(2, 50) where pg_temp.reserve(pg_temp.session('g'), p_max_files => 100) ->> 'ok' = 'true'),
  49::bigint,
  'a session can start 50 uploads'
);
select is(
  pg_temp.reserve(pg_temp.session('g'), p_max_files => 100) ->> 'error', 'TOO_MANY_FILES',
  'the 51st upload of a session is refused'
);

-- ---------------------------------------------------------------------------
-- 8. The storage limit
-- ---------------------------------------------------------------------------
delete from public.form_uploads;
select is((public.storage_limits() ->> 'stopBytes')::bigint, 9000000000, 'uploads stop at 9 GB');

insert into replies values ('h', pg_temp.reserve(p_size => 8999999000));
select is(pg_temp.reserve(p_size => 1001) ->> 'error', 'STORAGE_FULL', 'a file still uploading holds its space');
insert into replies values ('i', pg_temp.reserve(p_size => 1000));
select is((select reply ->> 'ok' from replies where name = 'i'), 'true', 'a file that fits exactly is approved');
select is(pg_temp.reserve(p_size => 1) ->> 'error', 'STORAGE_FULL', 'nothing fits once 9 GB is reached');

select is(
  (select used_bytes from public.form_upload_usage), 9000000000,
  'usage adds up every file of a form'
);
update public.form_uploads set status = 'expired' where id = pg_temp.upload('h');
select is((select used_bytes from public.form_upload_usage), 9000000000, 'an expired file uses space until it is deleted');
update public.form_uploads set status = 'deleted' where id = pg_temp.upload('h');
select is((select used_bytes from public.form_upload_usage), 1000::bigint, 'a deleted file frees its space');
select public.fail_form_upload(pg_temp.upload('i'), pg_temp.session('i'));
select is((select count(*) from public.form_upload_usage), 0::bigint, 'a failed file frees its space');

-- ---------------------------------------------------------------------------
-- 9. Reading the table as a visitor, a member and an admin
-- ---------------------------------------------------------------------------
set local role anon;
select throws_ok('select * from public.form_uploads', '42501', null, 'anon cannot read uploads');
select throws_ok('select * from public.form_upload_usage', '42501', null, 'anon cannot read usage');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0006-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*) from public.form_uploads), 0::bigint, 'a normal user sees no uploads');
select is((select count(*) from public.form_upload_usage), 0::bigint, 'a normal user sees no usage');

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0006-4000-8000-000000000001","role":"authenticated"}', true);
select is((select count(*) from public.form_uploads), 2::bigint, 'an admin sees every upload');
select throws_ok(
  $$update public.form_uploads set status = 'deleted'$$, '42501', null,
  'an admin cannot change uploads directly'
);

select * from finish();
rollback;
