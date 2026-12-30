begin;

select plan(22);

-- ---------------------------------------------------------------------------
-- Setup admin user and two test forms
-- ---------------------------------------------------------------------------
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  '99999999-9999-9999-9999-999999999999',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'edge-admin@example.test', '', now(),
  '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
  '{}'::jsonb, now(), now()
);

insert into public.forms (id, slug, title)
values
  ('50000000-0000-0000-0000-000000000001', 'alpha-v1', 'Alpha v1'),
  ('50000000-0000-0000-0000-000000000002', 'beta-form', 'Beta Form'),
  ('50000000-0000-0000-0000-000000000003', 'scheduled-form', 'Scheduled Form');

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}',
  true
);

-- ---------------------------------------------------------------------------
-- 1. Invalid argument validation on save_form_definition
-- ---------------------------------------------------------------------------
select throws_ok(
  $$select public.save_form_definition('50000000-0000-0000-0000-000000000001', 0, '{}'::jsonb)$$,
  '22023',
  null,
  'save_form_definition rejects expectedRevision <= 0'
);

select throws_ok(
  $$select public.save_form_definition('50000000-0000-0000-0000-000000000001', 1, '[]'::jsonb)$$,
  '22023',
  null,
  'save_form_definition rejects non-object payload'
);

select throws_ok(
  $$select public.save_form_definition('50000000-0000-0000-0000-000000000001', 1, '{"items":"not-an-array"}'::jsonb)$$,
  '22023',
  null,
  'save_form_definition rejects non-array items'
);

-- ---------------------------------------------------------------------------
-- 2. Mid-save rollback atomicity (failed item #2 rolls back revision & item #1)
-- ---------------------------------------------------------------------------
select throws_ok(
  $$select public.save_form_definition(
    '50000000-0000-0000-0000-000000000001',
    1,
    '{
      "title": "Should Roll Back",
      "items": [
        { "id": "q-1", "key": "k1", "type": "text", "order": 0, "label": "Valid Item", "required": true, "excludeFromSavedProgress": false, "config": {} },
        { "id": "q-2", "key": "k1", "type": "text", "order": 1, "label": "Duplicate Key Item", "required": false, "excludeFromSavedProgress": false, "config": {} }
      ]
    }'::jsonb
  )$$,
  '23505',
  null,
  'duplicate item key fails atomically with 23505'
);

select is(
  (select revision from public.forms where id = '50000000-0000-0000-0000-000000000001'),
  1,
  'failed save rolls back revision increment'
);

select is(
  (select count(*) from public.form_items where form_id = '50000000-0000-0000-0000-000000000001'),
  0::bigint,
  'failed save rolls back item #1 insert completely'
);

-- ---------------------------------------------------------------------------
-- 3. Multi-version chain (v1 -> v2 -> v3) + stable ID preservation on reorder/rename
-- ---------------------------------------------------------------------------
select is(
  (
    public.save_form_definition(
      '50000000-0000-0000-0000-000000000001',
      1,
      '{
        "title": "Alpha v1",
        "items": [
          {
            "id": "q-track",
            "key": "track",
            "type": "select",
            "order": 0,
            "label": "Track",
            "required": true,
            "excludeFromSavedProgress": false,
            "options": [{ "id": "opt-web", "label": "Web", "order": 0 }],
            "config": {}
          },
          {
            "id": "q-name",
            "key": "name",
            "type": "text",
            "order": 1,
            "label": "Name",
            "required": true,
            "excludeFromSavedProgress": false,
            "config": {}
          }
        ]
      }'::jsonb
    ) ->> 'ok'
  )::boolean,
  true,
  'save v1 draft succeeds'
);

select is(
  (public.publish_form('50000000-0000-0000-0000-000000000001') ->> 'version')::integer,
  1,
  'publish v1 succeeds'
);

-- Reorder items (q-name -> 0, q-track -> 1), rename option label keeping opt-web, rename slug alpha-v1 -> alpha-v2
select is(
  (
    public.save_form_definition(
      '50000000-0000-0000-0000-000000000001',
      3,
      '{
        "title": "Alpha v2",
        "settings": { "slug": "alpha-v2" },
        "items": [
          {
            "id": "q-name",
            "key": "name",
            "type": "text",
            "order": 0,
            "label": "Full Name",
            "required": true,
            "excludeFromSavedProgress": false,
            "config": {}
          },
          {
            "id": "q-track",
            "key": "track",
            "type": "select",
            "order": 1,
            "label": "Track",
            "required": true,
            "excludeFromSavedProgress": false,
            "options": [{ "id": "opt-web", "label": "Web Engineering", "order": 0 }],
            "config": {}
          }
        ]
      }'::jsonb
    ) ->> 'ok'
  )::boolean,
  true,
  'reordering items and renaming option label preserves stable IDs'
);

select is(
  (public.publish_form('50000000-0000-0000-0000-000000000001') ->> 'version')::integer,
  2,
  'publish v2 succeeds and retires alpha-v1 to form_previous_slugs'
);

-- Verify stable IDs preserved in DB and v3 publish
select is(
  (
    select option_id || ':' || label
    from public.form_item_options
    where form_id = '50000000-0000-0000-0000-000000000001'
      and item_id = 'q-track'
  ),
  'opt-web:Web Engineering',
  'option_id stayed opt-web while label updated to Web Engineering'
);

-- Beta form tries to steal Alpha's previous slug (alpha-v1) -> SLUG_CONFLICT
select is(
  (
    public.save_form_definition(
      '50000000-0000-0000-0000-000000000002',
      1,
      '{
        "settings": { "slug": "alpha-v1" },
        "items": [
          { "id": "b-1", "key": "b1", "type": "text", "order": 0, "label": "Q1", "required": true, "excludeFromSavedProgress": false, "config": {} }
        ]
      }'::jsonb
    ) ->> 'ok'
  )::boolean,
  true,
  'beta form draft saves attempted slug alpha-v1'
);

select ok(
  exists (
    select 1
    from jsonb_array_elements(public.publish_form('50000000-0000-0000-0000-000000000002') -> 'issues') as i
    where i ->> 'code' = 'SLUG_CONFLICT'
  ),
  'another form cannot claim a retired slug owned by form A in form_previous_slugs'
);

-- Alpha reclaims its OWN previous slug (alpha-v1) on v3 publish
select is(
  (
    public.save_form_definition(
      '50000000-0000-0000-0000-000000000001',
      5,
      '{
        "title": "Alpha v3",
        "settings": { "slug": "alpha-v1" }
      }'::jsonb
    ) ->> 'ok'
  )::boolean,
  true,
  'alpha draft prepares to reclaim its own previous slug alpha-v1'
);

select is(
  (public.publish_form('50000000-0000-0000-0000-000000000001') ->> 'version')::integer,
  3,
  'alpha publishes v3 reclaiming alpha-v1 cleanly'
);

-- Unpublished draft v4 edit after v3 stays isolated
select is(
  (
    public.save_form_definition(
      '50000000-0000-0000-0000-000000000001',
      7,
      '{"title": "Alpha v4 Draft Only"}'::jsonb
    ) ->> 'ok'
  )::boolean,
  true,
  'unpublished v4 draft saved after v3 publish'
);

-- Verify all 3 published versions independently readable as anon and v4 draft hidden
reset role;
set local role anon;
select set_config('request.jwt.claims', '{}', true);

select is(
  public.get_public_form_definition('alpha-v2', 1) ->> 'title',
  'Alpha v1',
  'v1 snapshot still accessible via retired slug alpha-v2'
);
select is(
  public.get_public_form_definition('alpha-v1', 2) ->> 'title',
  'Alpha v2',
  'v2 snapshot still accessible via reclaimed slug alpha-v1'
);
select is(
  public.get_public_form_definition('alpha-v1') ->> 'title',
  'Alpha v3',
  'default public lookup returns latest published v3 (not v4 draft)'
);

-- ---------------------------------------------------------------------------
-- 4. Scheduled form preserves status = 'scheduled' on publish
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}',
  true
);

select is(
  (
    public.save_form_definition(
      '50000000-0000-0000-0000-000000000003',
      1,
      '{
        "settings": {
          "status": "scheduled",
          "opensAt": "2027-06-01T09:00:00Z",
          "closesAt": "2027-06-10T18:00:00Z"
        },
        "items": [
          { "id": "s-1", "key": "s1", "type": "text", "order": 0, "label": "Name", "required": true, "excludeFromSavedProgress": false, "config": {} }
        ]
      }'::jsonb
    ) ->> 'ok'
  )::boolean,
  true,
  'scheduled form draft saved'
);

select is(
  (public.publish_form('50000000-0000-0000-0000-000000000003') ->> 'ok')::boolean,
  true,
  'scheduled form publishes cleanly when opensAt is set'
);

reset role;
set local role anon;
select set_config('request.jwt.claims', '{}', true);

select is(
  public.get_public_form_definition('scheduled-form') ->> 'status',
  'scheduled',
  'published scheduled form preserves status = scheduled publicly'
);

select * from finish();

rollback;
