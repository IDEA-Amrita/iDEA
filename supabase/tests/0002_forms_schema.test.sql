begin;

select plan(58);

-- ---------------------------------------------------------------------------
-- 1. Schema and RLS baseline across all 8 forms tables
-- ---------------------------------------------------------------------------
select has_table('public', 'forms', 'forms table exists');
select has_table('public', 'form_items', 'form_items table exists');
select has_table('public', 'form_item_options', 'form_item_options table exists');
select has_table('public', 'form_logic_rules', 'form_logic_rules table exists');
select has_table('public', 'form_response_statuses', 'form_response_statuses table exists');
select has_table('public', 'form_versions', 'form_versions table exists');
select has_table('public', 'form_previous_slugs', 'form_previous_slugs table exists');
select has_table('public', 'form_templates', 'form_templates table exists');

select ok(
  (select relrowsecurity from pg_class where oid = 'public.forms'::regclass),
  'RLS is enabled on public.forms'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.form_items'::regclass),
  'RLS is enabled on public.form_items'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.form_item_options'::regclass),
  'RLS is enabled on public.form_item_options'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.form_logic_rules'::regclass),
  'RLS is enabled on public.form_logic_rules'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.form_response_statuses'::regclass),
  'RLS is enabled on public.form_response_statuses'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.form_versions'::regclass),
  'RLS is enabled on public.form_versions'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.form_previous_slugs'::regclass),
  'RLS is enabled on public.form_previous_slugs'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.form_templates'::regclass),
  'RLS is enabled on public.form_templates'
);

-- ---------------------------------------------------------------------------
-- 2. Seed test accounts and sample forms (rolled back at end of test)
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
  updated_at
)
values
  (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'forms-admin@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  ),
  (
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'forms-member@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  );

-- Seed 4 forms: public published, unlisted published, draft, published-without-version
insert into public.forms (id, slug, title, status, visibility, published_version)
values
  (
    '10000000-0000-0000-0000-000000000001',
    'recruitment-2027',
    'Recruitment 2027',
    'published',
    'public',
    1
  ),
  (
    '10000000-0000-0000-0000-000000000002',
    'invite-only-survey',
    'Invite Only Survey',
    'published',
    'unlisted',
    1
  ),
  (
    '10000000-0000-0000-0000-000000000003',
    'draft-form',
    'Internal Draft',
    'draft',
    'public',
    null
  ),
  (
    '10000000-0000-0000-0000-000000000004',
    'scheduled-no-version',
    'Scheduled Without Snapshot',
    'scheduled',
    'public',
    null
  );

insert into public.form_items (form_id, item_id, type, key, label, required, exclude_from_saved_progress, sort_order, config)
values (
  '10000000-0000-0000-0000-000000000001',
  'item-track',
  'select',
  'track',
  'Preferred Track',
  true,
  false,
  0,
  '{}'::jsonb
);

insert into public.form_item_options (form_id, item_id, option_id, label, sort_order)
values (
  '10000000-0000-0000-0000-000000000001',
  'item-track',
  'opt-web',
  'Web Engineering',
  0
);

insert into public.form_logic_rules (form_id, rule_id, sort_order, enabled, condition, action)
values (
  '10000000-0000-0000-0000-000000000001',
  'rule-1',
  0,
  true,
  '{"match":"all","checks":[{"field":"item-track","operator":"equals","value":"opt-web"}]}'::jsonb,
  '{"type":"show","target":"item-github"}'::jsonb
);

insert into public.form_response_statuses (form_id, status_id, label, color, sort_order, is_default)
values (
  '10000000-0000-0000-0000-000000000001',
  'submitted',
  'Submitted',
  '#6b5cfa',
  0,
  true
);

insert into public.form_versions (form_id, version, snapshot)
values (
  '10000000-0000-0000-0000-000000000001',
  1,
  '{"title":"Recruitment 2027","items":[]}'::jsonb
);

insert into public.form_previous_slugs (slug, form_id)
values ('old-recruitment', '10000000-0000-0000-0000-000000000001');

insert into public.form_templates (id, name, category, definition)
values (
  '20000000-0000-0000-0000-000000000001',
  'Standard Event Registration',
  'events',
  '{"title":"Event Registration","items":[]}'::jsonb
);

-- ---------------------------------------------------------------------------
-- 3. Anonymous (anon) access rules
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{}', true);

select results_eq(
  'select slug from public.forms order by slug',
  array['recruitment-2027'],
  'anon sees only public, non-draft forms that have a published version'
);

select throws_ok(
  'select settings from public.forms',
  '42501',
  null,
  'anon cannot read internal settings column on public.forms'
);

select throws_ok(
  'select created_by from public.forms',
  '42501',
  null,
  'anon cannot read internal created_by column on public.forms'
);

select throws_ok(
  $$insert into public.forms (slug, title) values ('anon-form', 'Anon Form')$$,
  '42501',
  null,
  'anon cannot insert forms'
);

select throws_ok(
  $$update public.forms set title = 'Hacked' where slug = 'recruitment-2027'$$,
  '42501',
  null,
  'anon cannot update forms'
);

select throws_ok(
  $$delete from public.forms where slug = 'recruitment-2027'$$,
  '42501',
  null,
  'anon cannot delete forms'
);

select throws_ok(
  'select count(*) from public.form_items',
  '42501',
  null,
  'anon cannot read form_items'
);
select throws_ok(
  'select count(*) from public.form_item_options',
  '42501',
  null,
  'anon cannot read form_item_options'
);
select throws_ok(
  'select count(*) from public.form_logic_rules',
  '42501',
  null,
  'anon cannot read form_logic_rules'
);
select throws_ok(
  'select count(*) from public.form_response_statuses',
  '42501',
  null,
  'anon cannot read form_response_statuses'
);
select throws_ok(
  'select count(*) from public.form_versions',
  '42501',
  null,
  'anon cannot read form_versions directly'
);
select throws_ok(
  'select count(*) from public.form_previous_slugs',
  '42501',
  null,
  'anon cannot read form_previous_slugs directly'
);
select throws_ok(
  'select count(*) from public.form_templates',
  '42501',
  null,
  'anon cannot read form_templates'
);

-- ---------------------------------------------------------------------------
-- 4. Non-admin authenticated access rules
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}',
  true
);

select results_eq(
  'select slug from public.forms order by slug',
  array['recruitment-2027'],
  'non-admin authenticated user sees only public live forms'
);

select is((select count(*) from public.form_items), 0::bigint, 'non-admin sees zero form_items');
select is((select count(*) from public.form_item_options), 0::bigint, 'non-admin sees zero form_item_options');
select is((select count(*) from public.form_logic_rules), 0::bigint, 'non-admin sees zero form_logic_rules');
select is((select count(*) from public.form_response_statuses), 0::bigint, 'non-admin sees zero form_response_statuses');
select is((select count(*) from public.form_versions), 0::bigint, 'non-admin sees zero form_versions');
select is((select count(*) from public.form_previous_slugs), 0::bigint, 'non-admin sees zero form_previous_slugs');
select is((select count(*) from public.form_templates), 0::bigint, 'non-admin sees zero form_templates');

select throws_ok(
  $$insert into public.forms (slug, title) values ('member-form', 'Member Form')$$,
  '42501',
  null,
  'non-admin cannot insert forms'
);

with updated as (
  update public.forms set title = 'Tampered' where slug = 'recruitment-2027' returning id
)
select is((select count(*) from updated), 0::bigint, 'non-admin cannot update forms');

with deleted as (
  delete from public.forms where slug = 'recruitment-2027' returning id
)
select is((select count(*) from deleted), 0::bigint, 'non-admin cannot delete forms');

select throws_ok(
  $$insert into public.form_templates (name, definition) values ('Bad', '{}'::jsonb)$$,
  '42501',
  null,
  'non-admin cannot insert form_templates'
);

-- ---------------------------------------------------------------------------
-- 5. Admin access, triggers, immutability, and data integrity constraints
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}',
  true
);

select is(
  (select count(*) from public.forms),
  4::bigint,
  'admin can read all forms regardless of status or visibility'
);

insert into public.forms (id, slug, title)
values ('10000000-0000-0000-0000-000000000099', 'hackathon-2027', 'Hackathon 2027');

select is(
  (select created_by from public.forms where id = '10000000-0000-0000-0000-000000000099'),
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
  'inserting a form populates created_by from auth.uid()'
);

select is(
  (select updated_by from public.forms where id = '10000000-0000-0000-0000-000000000099'),
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
  'inserting a form populates updated_by from auth.uid()'
);

-- Immutable form_versions checks
insert into public.form_versions (form_id, version, snapshot)
values ('10000000-0000-0000-0000-000000000099', 1, '{"title":"Hackathon 2027"}'::jsonb);

select is(
  (select published_by from public.form_versions where form_id = '10000000-0000-0000-0000-000000000099' and version = 1),
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
  'inserting a form_version populates published_by from auth.uid()'
);

select throws_ok(
  $$insert into public.form_versions (form_id, version, snapshot, published_by) values ('10000000-0000-0000-0000-000000000099', 2, '{}'::jsonb, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')$$,
  '42501',
  null,
  'admin cannot spoof another user as published_by on form_versions'
);

select throws_ok(
  $$update public.form_versions set snapshot = '{"tampered":true}'::jsonb where form_id = '10000000-0000-0000-0000-000000000099'$$,
  '42501',
  null,
  'form_versions is immutable: admin cannot UPDATE rows'
);

select throws_ok(
  $$delete from public.form_versions where form_id = '10000000-0000-0000-0000-000000000099'$$,
  '42501',
  null,
  'form_versions is immutable: admin cannot DELETE rows directly'
);

-- Constraint enforcement checks
select throws_ok(
  $$insert into public.forms (slug, title) values ('Invalid Slug!', 'Bad Slug')$$,
  '23514',
  null,
  'invalid slug format is rejected by check constraint'
);

select throws_ok(
  $$insert into public.forms (slug, title, opens_at, closes_at) values ('bad-window', 'Bad Window', '2027-02-01T10:00:00Z', '2027-01-01T10:00:00Z')$$,
  '23514',
  null,
  'closes_at <= opens_at is rejected by check constraint'
);

select throws_ok(
  $$insert into public.form_items (form_id, item_id, type, key, label, sort_order) values ('10000000-0000-0000-0000-000000000099', 'bad-item', 'invalid_type', 'k1', 'Label', 0)$$,
  '23514',
  null,
  'invalid item type is rejected by check constraint'
);

select throws_ok(
  $$insert into public.form_items (form_id, item_id, type, key, label, sort_order) values ('10000000-0000-0000-0000-000000000001', 'item-dup-key', 'text', 'track', 'Duplicate Key', 1)$$,
  '23505',
  null,
  'duplicate (form_id, key) is rejected by unique constraint'
);

-- Partial unique index on form_response_statuses (at most one default per form)
select lives_ok(
  $$insert into public.form_response_statuses (form_id, status_id, label, sort_order, is_default) values ('10000000-0000-0000-0000-000000000001', 'shortlisted', 'Shortlisted', 1, false), ('10000000-0000-0000-0000-000000000001', 'rejected', 'Rejected', 2, false)$$,
  'multiple non-default response statuses are allowed for the same form'
);

select throws_ok(
  $$insert into public.form_response_statuses (form_id, status_id, label, sort_order, is_default) values ('10000000-0000-0000-0000-000000000001', 'accepted', 'Accepted', 3, true)$$,
  '23505',
  null,
  'second default response status for the same form is rejected'
);

-- Cascading delete on forms cleans up child tables including form_versions
delete from public.forms where id = '10000000-0000-0000-0000-000000000001';

select is(
  (select count(*) from public.form_items where form_id = '10000000-0000-0000-0000-000000000001'),
  0::bigint,
  'deleting a form cascades to form_items'
);
select is(
  (select count(*) from public.form_item_options where form_id = '10000000-0000-0000-0000-000000000001'),
  0::bigint,
  'deleting a form cascades to form_item_options'
);
select is(
  (select count(*) from public.form_versions where form_id = '10000000-0000-0000-0000-000000000001'),
  0::bigint,
  'deleting a form cascades to form_versions'
);
select is(
  (select count(*) from public.form_previous_slugs where form_id = '10000000-0000-0000-0000-000000000001'),
  0::bigint,
  'deleting a form cascades to form_previous_slugs'
);

select * from finish();

rollback;
