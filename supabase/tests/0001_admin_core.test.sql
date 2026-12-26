begin;

select plan(38);

-- ---------------------------------------------------------------------------
-- 1. Schema, RLS, and function privilege baseline
-- ---------------------------------------------------------------------------
select has_table('public', 'audit_logs', 'audit_logs table exists');
select has_table('public', 'site_settings', 'site_settings table exists');

select ok(
  (select relrowsecurity from pg_class where oid = 'public.audit_logs'::regclass),
  'RLS is enabled on public.audit_logs'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.site_settings'::regclass),
  'RLS is enabled on public.site_settings'
);

select ok(
  not has_function_privilege('anon', 'public.is_admin()', 'EXECUTE'),
  'anon cannot execute public.is_admin()'
);
select ok(
  has_function_privilege('authenticated', 'public.is_admin()', 'EXECUTE'),
  'authenticated can execute public.is_admin()'
);
select ok(
  not has_function_privilege('anon', 'public.log_audit_event(text, text, text, text, jsonb)', 'EXECUTE'),
  'anon cannot execute public.log_audit_event()'
);
select ok(
  has_function_privilege('authenticated', 'public.log_audit_event(text, text, text, text, jsonb)', 'EXECUTE'),
  'authenticated can execute public.log_audit_event()'
);

-- ---------------------------------------------------------------------------
-- 2. Seed test accounts in auth.users (rolled back at end of test)
-- ---------------------------------------------------------------------------
insert into auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  banned_until,
  deleted_at
)
values
  (
    '11111111-1111-1111-1111-111111111111',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'admin@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
    '{}'::jsonb,
    now(),
    now(),
    null,
    null
  ),
  (
    '22222222-2222-2222-2222-222222222222',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'member@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now(),
    null,
    null
  ),
  (
    '33333333-3333-3333-3333-333333333333',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'spoof@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"role":"admin"}'::jsonb,
    now(),
    now(),
    null,
    null
  ),
  (
    '44444444-4444-4444-4444-444444444444',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'banned-admin@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
    '{}'::jsonb,
    now(),
    now(),
    now() + interval '1 day',
    null
  ),
  (
    '55555555-5555-5555-5555-555555555555',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'deleted-admin@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
    '{}'::jsonb,
    now(),
    now(),
    null,
    now()
  ),
  (
    '66666666-6666-6666-6666-666666666666',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'revoked-admin@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now(),
    null,
    null
  );

-- Seed one public and one private site setting as postgres.
insert into public.site_settings (key, value, description, is_public)
values
  ('club.timezone', '"Asia/Kolkata"'::jsonb, 'Club default timezone', true),
  ('uploads.default_retention_days', '90'::jsonb, 'Default upload retention', false);

-- ---------------------------------------------------------------------------
-- 3. is_admin() live account verification
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{}', true);

select throws_ok(
  'select public.is_admin()',
  '42501',
  null,
  'anon receives permission denied calling public.is_admin()'
);

reset role;
set local role authenticated;

-- No sub claim
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select is(public.is_admin(), false, 'authenticated with no sub is not admin');

-- Provisioned active admin
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);
select is(public.is_admin(), true, 'provisioned active admin returns true');

-- Normal authenticated user
select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);
select is(public.is_admin(), false, 'normal user returns false');

-- User with {"role":"admin"} in raw_user_meta_data (self-escalation attempt)
select set_config(
  'request.jwt.claims',
  '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);
select is(
  public.is_admin(),
  false,
  'user_metadata.role = admin does not grant admin access'
);

-- Banned admin
select set_config(
  'request.jwt.claims',
  '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}',
  true
);
select is(public.is_admin(), false, 'banned admin returns false');

-- Soft-deleted admin
select set_config(
  'request.jwt.claims',
  '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}',
  true
);
select is(public.is_admin(), false, 'soft-deleted admin returns false');

-- Revoked admin whose stale JWT still asserts app_metadata.role = admin
select set_config(
  'request.jwt.claims',
  '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated","app_metadata":{"role":"admin"}}',
  true
);
select is(
  public.is_admin(),
  false,
  'revoked admin with stale admin JWT claim returns false'
);

-- ---------------------------------------------------------------------------
-- 4. site_settings RLS, grants, and audit triggers
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{}', true);

select results_eq(
  'select key from public.site_settings order by key',
  array['club.timezone'],
  'anon can read only public site_settings'
);

select throws_ok(
  $$insert into public.site_settings (key, value, is_public) values ('anon.setting', 'true'::jsonb, true)$$,
  '42501',
  null,
  'anon cannot insert site_settings'
);

select throws_ok(
  $$update public.site_settings set value = '"UTC"'::jsonb where key = 'club.timezone'$$,
  '42501',
  null,
  'anon cannot update site_settings'
);

select throws_ok(
  $$delete from public.site_settings where key = 'club.timezone'$$,
  '42501',
  null,
  'anon cannot delete site_settings'
);

-- Authenticated non-admin
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

select results_eq(
  'select key from public.site_settings order by key',
  array['club.timezone'],
  'non-admin authenticated user can read only public site_settings'
);

select throws_ok(
  $$insert into public.site_settings (key, value, is_public) values ('member.setting', 'true'::jsonb, false)$$,
  '42501',
  null,
  'non-admin authenticated user cannot insert site_settings'
);

with updated as (
  update public.site_settings
  set value = '"UTC"'::jsonb
  where key = 'club.timezone'
  returning key
)
select is(
  (select count(*) from updated),
  0::bigint,
  'non-admin authenticated user cannot update site_settings'
);

with deleted as (
  delete from public.site_settings
  where key = 'club.timezone'
  returning key
)
select is(
  (select count(*) from deleted),
  0::bigint,
  'non-admin authenticated user cannot delete site_settings'
);

-- Authenticated admin
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select results_eq(
  'select key from public.site_settings order by key',
  array['club.timezone', 'uploads.default_retention_days'],
  'admin can read both public and private site_settings'
);

insert into public.site_settings (key, value, description, is_public)
values ('github.org', '"IDEA-Amrita"'::jsonb, 'Club GitHub org', false);

select is(
  (select updated_by from public.site_settings where key = 'github.org'),
  '11111111-1111-1111-1111-111111111111'::uuid,
  'inserting a site setting sets updated_by to the current admin'
);

update public.site_settings
set is_public = true
where key = 'github.org';

delete from public.site_settings
where key = 'github.org';

select results_eq(
  $$select action from public.audit_logs where entity_type = 'site_setting' and entity_id = 'github.org' order by action$$,
  array['settings.created', 'settings.deleted', 'settings.updated'],
  'site_settings insert/update/delete automatically write audit_logs entries'
);

-- ---------------------------------------------------------------------------
-- 5. audit_logs RLS, append-only immutability, and log_audit_event()
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{}', true);

select throws_ok(
  'select count(*) from public.audit_logs',
  '42501',
  null,
  'anon cannot read audit_logs'
);

select throws_ok(
  $$insert into public.audit_logs (action, entity_type) values ('anon.action', 'test')$$,
  '42501',
  null,
  'anon cannot insert audit_logs'
);

-- Authenticated non-admin
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

select is(
  (select count(*) from public.audit_logs),
  0::bigint,
  'non-admin authenticated user sees zero audit_logs rows'
);

select throws_ok(
  $$insert into public.audit_logs (action, entity_type) values ('member.action', 'test')$$,
  '42501',
  null,
  'non-admin authenticated user cannot insert audit_logs'
);

select throws_ok(
  $$select public.log_audit_event('member.action', 'test')$$,
  '42501',
  null,
  'non-admin authenticated user cannot call public.log_audit_event()'
);

-- Authenticated admin
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select lives_ok(
  $$select public.log_audit_event('form.published', 'form', 'form-1', 'Published v1', '{"version":1}'::jsonb)$$,
  'admin can record an audit event via public.log_audit_event()'
);

select is(
  (
    select actor_email
    from public.audit_logs
    where action = 'form.published' and entity_id = 'form-1'
    limit 1
  ),
  'admin@example.test',
  'public.log_audit_event() populates actor_email from auth.users'
);

select throws_ok(
  $$insert into public.audit_logs (actor_id, action, entity_type) values ('22222222-2222-2222-2222-222222222222', 'spoof.actor', 'test')$$,
  '42501',
  null,
  'admin cannot spoof another user as actor_id on direct insert'
);

select throws_ok(
  $$update public.audit_logs set summary = 'tampered'$$,
  '42501',
  null,
  'audit_logs is append-only: admin cannot UPDATE rows'
);

select throws_ok(
  $$delete from public.audit_logs$$,
  '42501',
  null,
  'audit_logs is append-only: admin cannot DELETE rows'
);

-- service_role system audit logging
reset role;
set local role service_role;
select set_config('request.jwt.claims', '{}', true);

select lives_ok(
  $$select public.log_audit_event('cleanup.completed', 'file', null, 'Cleaned expired files', '{"deleted":3}'::jsonb)$$,
  'service_role can record system audit events via public.log_audit_event()'
);

select * from finish();

rollback;
