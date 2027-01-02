begin;

select plan(45);

-- ---------------------------------------------------------------------------
-- 1. Nothing outside the database can attach files
-- ---------------------------------------------------------------------------
select is_empty(
  $$
    select r.role || ' ' || f.signature
    from (values ('anon'), ('authenticated'), ('service_role')) as r(role)
    cross join (values
      ('public.attach_form_uploads(uuid, uuid, integer, uuid, jsonb)'),
      ('public.upload_expiry(jsonb, timestamptz, timestamptz)'),
      ('public.update_form_upload_expiry()'),
      ('public.expire_deleted_form_uploads()')
    ) as f(signature)
    where has_function_privilege(r.role, f.signature, 'EXECUTE')
  $$,
  'no API role can call the attachment functions'
);

-- ---------------------------------------------------------------------------
-- 2. A published form and helpers
-- ---------------------------------------------------------------------------
insert into public.forms (id, slug, title, status, closes_at, published_version)
values
  ('f0000000-0007-4000-8000-000000000001', 'attach-test', 'Attach test', 'published', now() + interval '10 days', 2),
  ('f0000000-0007-4000-8000-000000000002', 'attach-open', 'No closing time', 'published', null, 1),
  ('f0000000-0007-4000-8000-000000000003', 'attach-manual', 'Deleted by hand', 'published', null, 1),
  ('f0000000-0007-4000-8000-000000000004', 'attach-fixed', 'Fixed date', 'published', null, 1);

update public.forms
set settings = '{"fileRetention": {"mode": "after_close", "days": 30}}'
where slug = 'attach-open';
update public.forms set settings = '{"fileRetention": {"mode": "manual"}}' where slug = 'attach-manual';
update public.forms
set settings = jsonb_build_object(
  'fileRetention', jsonb_build_object('mode', 'fixed_date', 'expiresAt', now() + interval '5 days')
)
where slug = 'attach-fixed';

insert into public.form_versions (form_id, version, snapshot)
select
  f.id,
  v.version,
  jsonb_build_object('items', jsonb_build_array(
    jsonb_build_object('id', 'name', 'type', 'text', 'config', '{}'::jsonb),
    jsonb_build_object('id', 'resume', 'type', 'file', 'config', jsonb_build_object('maxFiles', v.max_files))
  ))
from public.forms as f
cross join (values (1, 1), (2, 2)) as v(version, max_files)
where f.slug like 'attach-%';

create temporary table files (name text primary key, form_id uuid, field_id text, upload_id uuid, session_id uuid);

-- Uploads and checks one file.
create function pg_temp.send(
  p_name text,
  p_form uuid default 'f0000000-0007-4000-8000-000000000001',
  p_with text default null,
  p_field text default 'resume',
  p_check boolean default true
)
returns void
language plpgsql
as $$
declare
  v_reply jsonb;
begin
  v_reply := public.reserve_form_upload(
    p_form, p_field, p_name || '.pdf', 'application/pdf', 1000, 10,
    (select session_id from files where name = p_with), null
  );
  insert into files values (
    p_name, p_form, p_field,
    (v_reply ->> 'uploadId')::uuid, (v_reply ->> 'uploadSessionId')::uuid
  );
  if p_check then
    perform public.complete_form_upload(
      (v_reply ->> 'uploadId')::uuid, (v_reply ->> 'uploadSessionId')::uuid, 'v1'
    );
  end if;
end;
$$;

-- Submits files, using the session of the first one.
create function pg_temp.submit(p_names text[], p_version integer default 1, p_form uuid default null, p_session uuid default null)
returns jsonb
language sql
as $$
  select public.attach_form_uploads(
    gen_random_uuid(),
    coalesce(p_form, (select form_id from files where name = p_names[1])),
    p_version,
    coalesce(p_session, (select session_id from files where name = p_names[1])),
    (select jsonb_agg(jsonb_build_object('fieldId', field_id, 'uploadId', upload_id)) from files where name = any (p_names))
  );
$$;

create function pg_temp.row_of(p_name text) returns public.form_uploads language sql as $$
  select u from public.form_uploads as u join files as f on f.upload_id = u.id where f.name = p_name;
$$;

-- ---------------------------------------------------------------------------
-- 3. Files that may not be attached
-- ---------------------------------------------------------------------------
select pg_temp.send('mine');
select pg_temp.send('theirs');

select is(
  pg_temp.submit(array['theirs'], p_session => (select session_id from files where name = 'mine')),
  jsonb_build_object(
    'ok', false, 'error', 'INVALID_ANSWERS',
    'fields', '{"resume": "UPLOAD_INVALID"}'::jsonb,
    'uploads', jsonb_build_array((select upload_id from files where name = 'theirs'))
  ),
  'someone else''s file is refused'
);
select is(
  pg_temp.submit(array['mine'], p_form => 'f0000000-0007-4000-8000-000000000002') #>> '{fields,resume}',
  'UPLOAD_INVALID', 'a file sent to another form is refused'
);
select is(
  public.attach_form_uploads(
    gen_random_uuid(), 'f0000000-0007-4000-8000-000000000001', 1,
    (select session_id from files where name = 'mine'),
    jsonb_build_array(jsonb_build_object('fieldId', 'name', 'uploadId', (select upload_id from files where name = 'mine')))
  ) #>> '{fields,name}',
  'UPLOAD_INVALID', 'a file sent to another question is refused'
);
select is(
  public.attach_form_uploads(
    gen_random_uuid(), 'f0000000-0007-4000-8000-000000000001', 1, null,
    jsonb_build_array(jsonb_build_object('fieldId', 'resume', 'uploadId', (select upload_id from files where name = 'mine')))
  ) #>> '{fields,resume}',
  'UPLOAD_INVALID', 'a file without a session is refused'
);
select is(
  public.attach_form_uploads(
    gen_random_uuid(), 'f0000000-0007-4000-8000-000000000001', 1,
    (select session_id from files where name = 'mine'),
    '[{"fieldId": "resume", "uploadId": "not-an-id"}]'
  ) #>> '{fields,resume}',
  'UPLOAD_INVALID', 'a made-up upload ID is refused without an error'
);

select pg_temp.send('unchecked', p_check => false);
select is(
  pg_temp.submit(array['unchecked']) #>> '{fields,resume}', 'UPLOAD_INVALID',
  'a file that was never checked is refused'
);

select pg_temp.send('late');
update public.form_uploads set expires_at = now() where id = (pg_temp.row_of('late')).id;
select is(
  pg_temp.submit(array['late']) #>> '{fields,resume}', 'UPLOAD_EXPIRED',
  'an expired file is refused, even before clean-up runs'
);

-- ---------------------------------------------------------------------------
-- 4. All or nothing, and the limit of the version that was opened
-- ---------------------------------------------------------------------------
select pg_temp.send('one');
select pg_temp.send('two', p_with => 'one');

select is(
  pg_temp.submit(array['one', 'two'], p_version => 1),
  '{"ok": false, "error": "INVALID_ANSWERS", "fields": {"resume": "TOO_MANY"}}'::jsonb,
  'two files are refused for the version that allows one'
);
select is((pg_temp.row_of('one')).status, 'uploaded', 'nothing is attached after a refusal');

select pg_temp.send('three', p_with => 'one', p_check => false);
select is(
  pg_temp.submit(array['one', 'three'], p_version => 2) ->> 'uploads',
  jsonb_build_array((select upload_id from files where name = 'three'))::text,
  'only the file that failed is reported'
);
select is((pg_temp.row_of('one')).status, 'uploaded', 'one bad file means no file is attached');

select is(
  pg_temp.submit(array['one', 'two'], p_version => 2), '{"ok": true}'::jsonb,
  'two files are accepted for the version that allows two'
);
select is((pg_temp.row_of('one')).status, 'attached', 'an accepted file becomes attached');
select is(
  (pg_temp.row_of('one')).response_id, (pg_temp.row_of('two')).response_id,
  'both files belong to the same response'
);

-- ---------------------------------------------------------------------------
-- 5. The session ends with the response
-- ---------------------------------------------------------------------------
select is(
  pg_temp.submit(array['one'], p_version => 2) #>> '{fields,resume}', 'UPLOAD_INVALID',
  'a file cannot be attached to a second response'
);
select is(
  public.reserve_form_upload(
    'f0000000-0007-4000-8000-000000000001', 'resume', 'x.pdf', 'application/pdf', 1, 10,
    (select session_id from files where name = 'one'), null
  ) ->> 'error',
  'UPLOAD_SESSION_ENDED', 'no more files can be added after submitting'
);
select is(
  public.complete_form_upload(
    (select upload_id from files where name = 'three'), (select session_id from files where name = 'three'), 'v1'
  ) ->> 'error',
  'UPLOAD_SESSION_ENDED', 'a file left behind cannot be completed after submitting'
);

select pg_temp.send('unused');
select is(
  public.attach_form_uploads(
    gen_random_uuid(), 'f0000000-0007-4000-8000-000000000001', 1,
    (select session_id from files where name = 'unused'), '[]'
  ),
  '{"ok": true}'::jsonb, 'a response without files is accepted'
);
select is((pg_temp.row_of('unused')).status, 'uploaded', 'a removed file is not attached');
select isnt((pg_temp.row_of('unused')).expires_at, null, 'a removed file still expires on its own');
select is(
  public.attach_form_uploads(gen_random_uuid(), 'f0000000-0007-4000-8000-000000000001', 1, null, null),
  '{"ok": true}'::jsonb, 'a response without a session is accepted'
);

-- ---------------------------------------------------------------------------
-- 6. Deletion dates
-- ---------------------------------------------------------------------------
select is(
  (pg_temp.row_of('one')).expires_at, now() + interval '100 days',
  'files are kept for 90 days after the closing time by default'
);

update public.forms set closes_at = now() + interval '20 days' where slug = 'attach-test';
select is((pg_temp.row_of('one')).expires_at, now() + interval '110 days', 'a later closing time moves the date later');

update public.forms set closes_at = now() + interval '1 day' where slug = 'attach-test';
select is((pg_temp.row_of('one')).expires_at, now() + interval '110 days', 'an earlier closing time changes nothing');

update public.forms set status = 'closed' where slug = 'attach-test';
select is((pg_temp.row_of('one')).expires_at, now() + interval '110 days', 'closing early changes nothing');

update public.forms set status = 'published', closes_at = null where slug = 'attach-test';
select is((pg_temp.row_of('one')).expires_at, null, 'reopening without a closing time clears the date');

update public.forms set title = 'Renamed' where slug = 'attach-test';
select is((pg_temp.row_of('one')).expires_at, null, 'other changes leave the date alone');

-- No closing time
select pg_temp.send('open', 'f0000000-0007-4000-8000-000000000002');
select is(pg_temp.submit(array['open']), '{"ok": true}'::jsonb, 'a form without a closing time takes files');
select is((pg_temp.row_of('open')).expires_at, null, 'its files have no date while it is open');
select is((pg_temp.row_of('open')).retention ->> 'days', '30', 'the form''s setting is kept with the file');

update public.forms
set status = 'closed', settings = '{"fileRetention": {"mode": "after_close", "days": 90}}'
where slug = 'attach-open';
select is(
  (pg_temp.row_of('open')).expires_at, now() + interval '30 days',
  'closing by hand starts the countdown, with the setting from when the file was sent'
);

update public.form_uploads set keep_until = now() + interval '1 year' where id = (pg_temp.row_of('open')).id;
update public.forms set status = 'published' where slug = 'attach-open';
update public.forms set status = 'closed' where slug = 'attach-open';
select is(
  (pg_temp.row_of('open')).expires_at, now() + interval '1 year',
  'an admin''s later date survives reopening and closing'
);

-- Deleted by hand
select pg_temp.send('manual', 'f0000000-0007-4000-8000-000000000003');
select is(pg_temp.submit(array['manual']), '{"ok": true}'::jsonb, 'a form with manual deletion takes files');
update public.forms set status = 'closed' where slug = 'attach-manual';
select is((pg_temp.row_of('manual')).expires_at, null, 'its files never get a date');

-- Fixed date
select pg_temp.send('fixed', 'f0000000-0007-4000-8000-000000000004');
select is(pg_temp.submit(array['fixed']), '{"ok": true}'::jsonb, 'a form with a fixed date takes files');
select is((pg_temp.row_of('fixed')).expires_at, now() + interval '5 days', 'its files use that date');
update public.forms set status = 'closed' where slug = 'attach-fixed';
select is((pg_temp.row_of('fixed')).expires_at, now() + interval '5 days', 'closing the form does not change a fixed date');

update public.forms
set status = 'published', settings = '{"fileRetention": {"mode": "fixed_date", "expiresAt": "2020-01-01T00:00:00Z"}}'
where slug = 'attach-fixed';
select pg_temp.send('past', 'f0000000-0007-4000-8000-000000000004');
select is(pg_temp.submit(array['past']), '{"ok": true}'::jsonb, 'a fixed date in the past does not block submitting');
select is((pg_temp.row_of('past')).expires_at, null, 'and does not delete the new file at once');

-- ---------------------------------------------------------------------------
-- 7. Deleting a form
-- ---------------------------------------------------------------------------
delete from public.forms where slug = 'attach-test';
select is(
  (select count(*) from public.form_uploads where form_id = 'f0000000-0007-4000-8000-000000000001'),
  (select count(*) from files where form_id = 'f0000000-0007-4000-8000-000000000001'),
  'deleting a form keeps the record of every file'
);
select is(
  (select array_agg(distinct status) from public.form_uploads where form_id = 'f0000000-0007-4000-8000-000000000001'),
  array['expired'], 'and marks them all as expired'
);
select is(
  (select max(expires_at) from public.form_uploads where form_id = 'f0000000-0007-4000-8000-000000000001'),
  now(), 'so that the next clean-up removes them'
);
select is((pg_temp.row_of('open')).status, 'attached', 'files of other forms are untouched');

-- ---------------------------------------------------------------------------
-- 8. A failed submission leaves no trace
-- ---------------------------------------------------------------------------
select is(
  (select count(*) from public.form_uploads where status = 'attached' and response_id is null),
  0::bigint, 'every attached file has a response'
);

select * from finish();
rollback;
