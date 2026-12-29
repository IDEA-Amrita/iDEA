begin;

select plan(30);

-- ---------------------------------------------------------
-- 1. Schema and security baseline
-- ---------------------------------------------------------

-- Test 1
select has_table(
  'public',
  'announcements',
  'announcements table exists'
);

-- Test 2
select ok(
  (
    select relrowsecurity
    from pg_class
    where oid = 'public.announcements'::regclass
  ),
  'RLS is enabled on announcements'
);

-- Test 3
select ok(
  has_table_privilege(
    'anon',
    'public.announcements',
    'SELECT'
  ),
  'anon has SELECT permission'
);

-- Test 4
select ok(
  not has_table_privilege(
    'anon',
    'public.announcements',
    'INSERT'
  ),
  'anon does not have INSERT permission'
);


-- ---------------------------------------------------------
-- 2. Seed test accounts
-- ---------------------------------------------------------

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
  '11111111-1111-1111-1111-111111111111',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'announcement-admin@example.test',
  '',
  now(),
  '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
),
(
  '22222222-2222-2222-2222-222222222222',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'announcement-member@example.test',
  '',
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
),
(
  '33333333-3333-3333-3333-333333333333',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'announcement-spoof@example.test',
  '',
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"role":"admin"}'::jsonb,
  now(),
  now()
);


-- ---------------------------------------------------------
-- 3. Seed sample announcements
-- ---------------------------------------------------------

insert into public.announcements (
  title,
  message,
  starts_at,
  expires_at,
  enabled,
  priority
)
values
(
  'TAP Active',
  'Currently active announcement',
  now() - interval '1 day',
  now() + interval '7 days',
  true,
  5
),
(
  'TAP Scheduled',
  'Future announcement',
  now() + interval '2 days',
  now() + interval '5 days',
  true,
  3
),
(
  'TAP Expired',
  'Expired announcement',
  now() - interval '10 days',
  now() - interval '1 day',
  true,
  2
),
(
  'TAP Disabled',
  'Draft announcement',
  now() - interval '1 day',
  null,
  false,
  1
),
(
  'TAP No Expiry',
  'Announcement without an expiry date',
  now() - interval '1 day',
  null,
  true,
  4
),
(
  'TAP Starts Now',
  'Announcement starting now',
  now(),
  now() + interval '1 day',
  true,
  1
),
(
  'TAP Expires Now',
  'Announcement expiring now',
  now() - interval '1 day',
  now(),
  true,
  1
);


-- ---------------------------------------------------------
-- 4. Database constraint tests
-- ---------------------------------------------------------

-- Test 5: Empty title
select throws_ok(
  $$insert into public.announcements (title, message)
    values ('', 'Invalid announcement')$$,
  '23514',
  null,
  'empty titles are rejected'
);

-- Test 6: Empty message
select throws_ok(
  $$insert into public.announcements (title, message)
    values ('Invalid announcement', '   ')$$,
  '23514',
  null,
  'blank messages are rejected'
);

-- Test 7: Invalid schedule
select throws_ok(
  $$insert into public.announcements
    (title, message, starts_at, expires_at)
    values (
      'Invalid schedule',
      'Test',
      now(),
      now() - interval '1 day'
    )$$,
  '23514',
  null,
  'expiry before start is rejected'
);

-- Test 8: Negative priority
select throws_ok(
  $$insert into public.announcements
    (title, message, priority)
    values ('Invalid priority', 'Test', -1)$$,
  '23514',
  null,
  'negative priority is rejected'
);

-- Test 9: Empty scope
select throws_ok(
  $$insert into public.announcements
    (title, message, scope)
    values ('Empty scope', 'Test', ARRAY[]::text[])$$,
  '23514',
  null,
  'empty page scope is rejected'
);

-- Test 10: Invalid scope
select throws_ok(
  $$insert into public.announcements
    (title, message, scope)
    values ('Invalid scope', 'Test', ARRAY['unknown'])$$,
  '23514',
  null,
  'unknown page scope is rejected'
);

-- Test 11: Unsafe link
select throws_ok(
  $$insert into public.announcements
    (title, message, cta_label, link)
    values (
      'Unsafe link',
      'Test',
      'Click here',
      'javascript:alert(1)'
    )$$,
  '23514',
  null,
  'javascript links are rejected'
);

-- Test 12: Incomplete CTA
select throws_ok(
  $$insert into public.announcements
    (title, message, cta_label)
    values ('Incomplete CTA', 'Test', 'Apply now')$$,
  '23514',
  null,
  'CTA label without a link is rejected'
);


-- ---------------------------------------------------------
-- 5. Anonymous visitor permissions
-- ---------------------------------------------------------

set local role anon;

select set_config(
  'request.jwt.claims',
  '{}',
  true
);

-- Test 13: Only active announcements are visible
select results_eq(
  $$select title
    from public.announcements
    where title like 'TAP %'
    order by title$$,
  array[
    'TAP Active',
    'TAP No Expiry',
    'TAP Starts Now'
  ],
  'anon can read only active announcements'
);

-- Test 14: Cannot insert
select throws_ok(
  $$insert into public.announcements (title, message)
    values ('Anonymous insert', 'Test')$$,
  '42501',
  null,
  'anon cannot insert announcements'
);

-- Test 15: Cannot update
select throws_ok(
  $$update public.announcements
    set title = 'Unauthorised update'
    where title = 'TAP Active'$$,
  '42501',
  null,
  'anon cannot update announcements'
);

-- Test 16: Cannot delete
select throws_ok(
  $$delete from public.announcements
    where title = 'TAP Active'$$,
  '42501',
  null,
  'anon cannot delete announcements'
);


-- ---------------------------------------------------------
-- 6. Scheduling boundary tests
-- ---------------------------------------------------------

-- Test 17
select is(
  (
    select count(*)
    from public.announcements
    where title = 'TAP Starts Now'
  ),
  1::bigint,
  'announcement becomes visible at its start time'
);

-- Test 18
select is(
  (
    select count(*)
    from public.announcements
    where title = 'TAP Expires Now'
  ),
  0::bigint,
  'announcement is hidden at its expiry time'
);

-- Test 19
select is(
  (
    select count(*)
    from public.announcements
    where title = 'TAP No Expiry'
  ),
  1::bigint,
  'active announcement without expiry remains visible'
);


-- ---------------------------------------------------------
-- 7. Authenticated non-admin permissions
-- ---------------------------------------------------------

reset role;

set local role authenticated;

select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

-- Test 20
select results_eq(
  $$select title
    from public.announcements
    where title like 'TAP %'
    order by title$$,
  array[
    'TAP Active',
    'TAP No Expiry',
    'TAP Starts Now'
  ],
  'non-admin can read only active announcements'
);

-- Test 21
select throws_ok(
  $$insert into public.announcements (title, message)
    values ('Member insert', 'Test')$$,
  '42501',
  null,
  'non-admin cannot insert announcements'
);

-- Test 22
with updated as (
  update public.announcements
  set title = 'Unauthorised update'
  where title = 'TAP Active'
  returning id
)
select is(
  (select count(*) from updated),
  0::bigint,
  'non-admin cannot update announcements'
);

-- Test 23
with deleted as (
  delete from public.announcements
  where title = 'TAP Active'
  returning id
)
select is(
  (select count(*) from deleted),
  0::bigint,
  'non-admin cannot delete announcements'
);


-- ---------------------------------------------------------
-- 8. Administrator permissions
-- ---------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

-- Test 24
select is(
  (
    select count(*)
    from public.announcements
    where title like 'TAP %'
  ),
  7::bigint,
  'admin can read all announcement states'
);

-- Test 25
select lives_ok(
  $$insert into public.announcements (title, message)
    values ('TAP Admin Created', 'Created by admin')$$,
  'admin can insert announcements'
);

-- Test 26
with updated as (
  update public.announcements
  set message = 'Updated by admin'
  where title = 'TAP Admin Created'
  returning id
)
select is(
  (select count(*) from updated),
  1::bigint,
  'admin can update announcements'
);

-- Test 27
with deleted as (
  delete from public.announcements
  where title = 'TAP Admin Created'
  returning id
)
select is(
  (select count(*) from deleted),
  1::bigint,
  'admin can delete announcements'
);


-- ---------------------------------------------------------
-- 9. Timestamp trigger tests
-- ---------------------------------------------------------

insert into public.announcements (
  title,
  message,
  updated_at
)
values (
  'TAP Timestamp',
  'Timestamp test',
  '2000-01-01T00:00:00Z'
);

-- Test 28
select is(
  (
    select updated_at
    from public.announcements
    where title = 'TAP Timestamp'
  ),
  now(),
  'insert trigger automatically sets updated_at'
);

update public.announcements
set
  message = 'Updated timestamp test',
  updated_at = '2000-01-01T00:00:00Z'
where title = 'TAP Timestamp';

-- Test 29
select is(
  (
    select updated_at
    from public.announcements
    where title = 'TAP Timestamp'
  ),
  now(),
  'update trigger automatically sets updated_at'
);


-- ---------------------------------------------------------
-- 10. Admin impersonation protection
-- ---------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);

-- Test 30
select throws_ok(
  $$insert into public.announcements (title, message)
    values ('Spoofed admin insert', 'Test')$$,
  '42501',
  null,
  'user metadata cannot be used to gain admin privileges'
);


-- ---------------------------------------------------------
-- 11. Finish and clean up
-- ---------------------------------------------------------

reset role;

select * from finish();

rollback;