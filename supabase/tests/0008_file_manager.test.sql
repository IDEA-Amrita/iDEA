begin;

select plan(47);

-- ---------------------------------------------------------------------------
-- 1. Function access
-- ---------------------------------------------------------------------------
select is_empty(
  $$
    select r.role || ' ' || f.signature
    from (values ('anon'), ('authenticated')) as r(role)
    cross join (values
      ('public.start_upload_cleanup(integer)'),
      ('public.finish_upload_cleanup(uuid[], jsonb)'),
      ('public.request_upload_cleanup()')
    ) as f(signature)
    where has_function_privilege(r.role, f.signature, 'EXECUTE')
  $$,
  'visitors and signed-in users cannot run the clean-up'
);
select is_empty(
  $$
    select f.signature
    from (values
      ('public.get_storage_summary()'),
      ('public.list_form_uploads(text, uuid, text, text, timestamptz, timestamptz, integer, integer)'),
      ('public.extend_upload_retention(uuid[], timestamptz)'),
      ('public.expire_form_uploads(uuid[])')
    ) as f(signature)
    where has_function_privilege('anon', f.signature, 'EXECUTE')
  $$,
  'visitors cannot call the Files page functions'
);

-- ---------------------------------------------------------------------------
-- 2. Accounts, forms and files
-- ---------------------------------------------------------------------------
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    'aaaaaaaa-0008-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'files-admin@example.test', '', now(),
    '{"provider":"email","providers":["email"],"role":"admin"}', '{}', now(), now()
  ),
  (
    'aaaaaaaa-0008-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'files-member@example.test', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()
  );

insert into public.forms (id, slug, title)
values
  ('f0000000-0008-4000-8000-000000000001', 'files-recruitment', 'Recruitment 100%'),
  ('f0000000-0008-4000-8000-000000000002', 'files-hackathon', 'Hackathon');
insert into public.form_items (form_id, item_id, type, key, label, sort_order)
values ('f0000000-0008-4000-8000-000000000001', 'q1', 'file', 'resume', 'Your resume', 0);

create function pg_temp.id(p_number integer) returns uuid language sql immutable as $$
  select ('00000000-0008-4000-8000-' || lpad(p_number::text, 12, '0'))::uuid;
$$;

insert into public.form_uploads (
  id, form_id, field_id, session_hash, object_key, original_filename, mime_type, size_bytes,
  status, object_version_id, response_id, created_at, expires_at
)
select
  pg_temp.id(f.number), f.form_id::uuid, 'q1', 'hash-' || f.number, 'forms/test/' || f.number,
  f.file_name, f.mime_type, f.size, f.status,
  case when f.status in ('uploaded', 'attached') then 'v1' end,
  case when f.status = 'attached' then pg_temp.id(100 + f.number) end,
  now() - f.age, now() + f.expires_in
from (values
  (1, 'f0000000-0008-4000-8000-000000000001', 'Ravi.pdf', 'application/pdf', 1000, 'attached', interval '1 day', interval '5 days'),
  (2, 'f0000000-0008-4000-8000-000000000001', 'photo_1.png', 'image/png', 200, 'attached', interval '2 days', null),
  (3, 'f0000000-0008-4000-8000-000000000001', 'old.pdf', 'application/pdf', 30, 'attached', interval '90 days', interval '-1 day'),
  (4, 'f0000000-0008-4000-8000-000000000002', 'never-checked.pdf', 'application/pdf', 4, 'pending', interval '2 hours', interval '-1 hour'),
  (5, 'f0000000-0008-4000-8000-000000000002', 'never-sent.pdf', 'application/pdf', 5, 'uploaded', interval '25 hours', interval '-1 hour'),
  (6, 'f0000000-0008-4000-8000-000000000002', 'wrong.pdf', 'application/pdf', 6, 'failed', interval '3 hours', interval '-3 hours'),
  (7, 'f0000000-0008-4000-8000-000000000002', 'being-sent.pdf', 'application/pdf', 7, 'uploaded', interval '1 hour', interval '23 hours'),
  (8, 'f0000000-0008-4000-8000-000000000009', 'form-gone.pdf', 'application/pdf', 8, 'deleted', interval '9 days', interval '-8 days')
) as f(number, form_id, file_name, mime_type, size, status, age, expires_in);

create function pg_temp.status(p_number integer) returns text language sql as $$
  select status from public.form_uploads where id = pg_temp.id(p_number);
$$;
-- The file numbers in a list of files, in order.
create function pg_temp.numbers(p_list jsonb) returns text language sql as $$
  select string_agg(ltrim(right(f.value ->> 'id', 12), '0'), ',' order by f.ordinality)
  from jsonb_array_elements(p_list) with ordinality as f;
$$;

-- ---------------------------------------------------------------------------
-- 3. The Files page is for admins
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0008-4000-8000-000000000002","role":"authenticated"}', true);

select throws_ok('select public.get_storage_summary()', '42501', null, 'a normal user cannot read storage usage');
select throws_ok('select public.list_form_uploads()', '42501', null, 'a normal user cannot list files');
select throws_ok(
  $$select public.extend_upload_retention(array['00000000-0008-4000-8000-000000000001']::uuid[], now() + interval '1 year')$$,
  '42501', null, 'a normal user cannot keep files longer'
);
select throws_ok(
  $$select public.expire_form_uploads(array['00000000-0008-4000-8000-000000000001']::uuid[])$$,
  '42501', null, 'a normal user cannot delete files'
);

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0008-4000-8000-000000000001","role":"authenticated"}', true);

-- ---------------------------------------------------------------------------
-- 4. Storage used
-- ---------------------------------------------------------------------------
select is((public.get_storage_summary() ->> 'usedBytes')::bigint, 1246::bigint, 'the total leaves out failed and deleted files');
select is((public.get_storage_summary() ->> 'fileCount')::integer, 6, 'the count leaves them out too');
select is(
  public.get_storage_summary() -> 'forms',
  '[
    {"formId": "f0000000-0008-4000-8000-000000000001", "title": "Recruitment 100%", "fileCount": 3, "usedBytes": 1230},
    {"formId": "f0000000-0008-4000-8000-000000000002", "title": "Hackathon", "fileCount": 3, "usedBytes": 16}
  ]'::jsonb,
  'usage is listed by form, largest first'
);
select is(
  public.get_storage_summary() -> 'limits',
  '{"warningBytes": 7000000000, "criticalBytes": 8000000000, "stopBytes": 9000000000}'::jsonb,
  'the limits come with the usage'
);

-- ---------------------------------------------------------------------------
-- 5. The list of files
-- ---------------------------------------------------------------------------
select is(pg_temp.numbers(public.list_form_uploads() -> 'files'), '7,4,6,1,5,2,8,3', 'files are listed newest first');
select is((public.list_form_uploads(p_limit => 2, p_offset => 2) ->> 'total')::integer, 8, 'the total covers every page');
select is(pg_temp.numbers(public.list_form_uploads(p_limit => 2, p_offset => 2) -> 'files'), '6,1', 'a page holds only its own files');
select is(
  (public.list_form_uploads(p_search => 'ravi') #> '{files,0}')
    - array['id', 'createdAt', 'expiresAt', 'responseId', 'formId'],
  '{
    "formTitle": "Recruitment 100%", "question": "Your resume", "fileName": "Ravi.pdf", "mimeType": "application/pdf",
    "sizeBytes": 1000, "status": "attached", "deletedAt": null, "cleanupError": null
  }'::jsonb,
  'each file comes with its form and question'
);
select is(pg_temp.numbers(public.list_form_uploads(p_search => 'HACK') -> 'files'), '7,4,6,5', 'search finds a form title');
select is(pg_temp.numbers(public.list_form_uploads(p_search => 'your resume') -> 'files'), '1,2,3', 'search finds a question');
select is(pg_temp.numbers(public.list_form_uploads(p_search => pg_temp.id(101)::text) -> 'files'), '1', 'search finds a response ID');
select is(pg_temp.numbers(public.list_form_uploads(p_search => '_') -> 'files'), '2', 'an underscore in a search is only an underscore');
select is(pg_temp.numbers(public.list_form_uploads(p_search => '100%') -> 'files'), '1,2,3', 'a percent sign is only a percent sign');
select is((public.list_form_uploads(p_search => 'nothing') ->> 'total')::integer, 0, 'a search can find nothing');
select is(
  pg_temp.numbers(public.list_form_uploads(p_status => 'expired') -> 'files'), '4,5,3',
  'a file past its date already shows as expired'
);
select is(pg_temp.numbers(public.list_form_uploads(p_status => 'attached') -> 'files'), '1,2', 'and no longer as attached');
select is(pg_temp.numbers(public.list_form_uploads(p_mime_type => 'image/png') -> 'files'), '2', 'files can be filtered by type');
select is(
  pg_temp.numbers(public.list_form_uploads(p_form_id => 'f0000000-0008-4000-8000-000000000001') -> 'files'), '1,2,3',
  'files can be filtered by form'
);
select is(
  pg_temp.numbers(public.list_form_uploads(p_sent_from => now() - interval '3 days', p_sent_before => now() - interval '20 hours') -> 'files'),
  '1,5,2', 'files can be filtered by date'
);

-- ---------------------------------------------------------------------------
-- 6. Keeping a file longer
-- ---------------------------------------------------------------------------
select throws_ok(
  $$select public.extend_upload_retention(array['00000000-0008-4000-8000-000000000001']::uuid[], now() - interval '1 day')$$,
  '22023', null, 'a date in the past is refused'
);
select is(
  public.extend_upload_retention(array[pg_temp.id(1), pg_temp.id(2), pg_temp.id(7)], now() + interval '30 days'), 1,
  'only submitted files with a date are changed'
);
select is((select expires_at from public.form_uploads where id = pg_temp.id(1)), now() + interval '30 days', 'the date moves later');
select is(
  public.extend_upload_retention(array[pg_temp.id(1)], now() + interval '10 days'), 0,
  'the date never moves earlier'
);

-- ---------------------------------------------------------------------------
-- 7. Deleting a file
-- ---------------------------------------------------------------------------
select is(
  public.expire_form_uploads(array[pg_temp.id(2), pg_temp.id(8)]),
  jsonb_build_array(jsonb_build_object('id', pg_temp.id(2), 'objectKey', 'forms/test/2')),
  'only files that still exist are deleted'
);
select is(pg_temp.status(2), 'expired', 'a deleted file is out of reach at once');
select results_eq(
  $$
    select action, entity_id, actor_email, metadata ->> 'responseId'
    from public.audit_logs
    where entity_type = 'form_upload'
    order by action
  $$,
  $$values
    ('upload.deleted', '00000000-0008-4000-8000-000000000002', 'files-admin@example.test', '00000000-0008-4000-8000-000000000102'),
    ('upload.retention_extended', '00000000-0008-4000-8000-000000000001', 'files-admin@example.test', '00000000-0008-4000-8000-000000000101')
  $$,
  'both changes are in the audit log, under the admin''s name'
);
select ok(
  not exists (select 1 from public.audit_logs where entity_type = 'form_upload' and (audit_logs::text like '%Ravi%' or audit_logs::text like '%photo%')),
  'the audit log never holds a file name'
);

-- ---------------------------------------------------------------------------
-- 8. Clean-up
-- ---------------------------------------------------------------------------
set local role service_role;
select is(
  (
    select array_agg(f.value ->> 'objectKey' order by f.value ->> 'objectKey')
    from jsonb_array_elements(public.start_upload_cleanup()) as f
  ),
  array['forms/test/2', 'forms/test/3', 'forms/test/4', 'forms/test/5', 'forms/test/6'],
  'clean-up picks up expired, abandoned, failed and deleted-by-admin files'
);
select is(pg_temp.status(3), 'expired', 'a file past its date becomes expired');
select is(pg_temp.status(1), 'attached', 'a file that was kept longer stays');
select is(pg_temp.status(7), 'uploaded', 'a file still being submitted stays');

select public.finish_upload_cleanup(
  array[pg_temp.id(1), pg_temp.id(3), pg_temp.id(4), pg_temp.id(5)],
  jsonb_build_object(pg_temp.id(6)::text, 'Backblaze DELETE: HTTP 503')
);
select is(
  array[pg_temp.status(3), pg_temp.status(4), pg_temp.status(5)], array['deleted', 'deleted', 'deleted'],
  'confirmed files are marked as deleted'
);
select is(pg_temp.status(1), 'attached', 'a file that was not expired can never be marked as deleted');
select is(
  (select original_filename from public.form_uploads where id = pg_temp.id(3)), 'old.pdf',
  'the record of a deleted file is kept'
);
select is(
  (select row(status, cleanup_attempts, cleanup_error)::text from public.form_uploads where id = pg_temp.id(6)),
  '(failed,1,"Backblaze DELETE: HTTP 503")', 'a failed deletion is recorded'
);
select is(
  public.start_upload_cleanup(1) -> 0 ->> 'objectKey', 'forms/test/2',
  'files that failed before come last'
);

select public.finish_upload_cleanup(array[pg_temp.id(2), pg_temp.id(6)]);
select is(public.start_upload_cleanup(), '[]'::jsonb, 'a second run finds nothing to do');
select is(
  (select cleanup_error from public.form_uploads where id = pg_temp.id(6)), null,
  'the error is cleared once the file is gone'
);

-- A file whose upload link may still work
reset role;
update public.form_uploads
set status = 'expired', created_at = now() - interval '59 minutes'
where id = pg_temp.id(7);
set local role service_role;
select is(public.start_upload_cleanup(), '[]'::jsonb, 'a file under an hour old waits for a later run');
select public.finish_upload_cleanup(array[pg_temp.id(7)]);
select is(pg_temp.status(7), 'expired', 'deleting it early does not end its clean-up');

-- ---------------------------------------------------------------------------
-- 9. The schedule
-- ---------------------------------------------------------------------------
reset role;
select is(
  (select schedule from cron.job where jobname = 'cleanup-uploads'), '17 * * * *',
  'clean-up runs every hour'
);

select * from finish();
rollback;
