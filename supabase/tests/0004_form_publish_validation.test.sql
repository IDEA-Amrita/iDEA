begin;

select plan(33);

-- ---------------------------------------------------------------------------
-- 1. Privilege checks for new functions & draft_settings column
-- ---------------------------------------------------------------------------
select ok(
  not has_function_privilege('anon', 'public.close_form(uuid)', 'EXECUTE'),
  'anon cannot execute close_form'
);
select ok(
  not has_function_privilege('authenticated', 'public.validate_form_for_publish(public.forms)', 'EXECUTE'),
  'authenticated cannot directly execute internal validate_form_for_publish helper'
);
select ok(
  not has_function_privilege('authenticated', 'public.validate_logic_check_for_publish(uuid, text, jsonb)', 'EXECUTE'),
  'authenticated cannot directly execute internal validate_logic_check_for_publish helper'
);

-- Seed accounts and forms
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'val-admin@example.test', '', now(),
    '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
    '{}'::jsonb, now(), now()
  ),
  (
    'ffffffff-ffff-ffff-ffff-ffffffffffff',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'val-member@example.test', '', now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb, now(), now()
  );

insert into public.forms (id, slug, title)
values
  ('40000000-0000-0000-0000-000000000001', 'validation-demo', 'Validation Demo'),
  ('40000000-0000-0000-0000-000000000002', 'taken-slug', 'Existing Form');

-- anon cannot read draft_settings column
set local role anon;
select set_config('request.jwt.claims', '{}', true);

select throws_ok(
  'select draft_settings from public.forms',
  '42501',
  null,
  'anon cannot read draft_settings column on public.forms'
);

-- non-admin cannot call close_form
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"ffffffff-ffff-ffff-ffff-ffffffffffff","role":"authenticated"}',
  true
);

select throws_ok(
  $$select public.close_form('40000000-0000-0000-0000-000000000001')$$,
  '42501',
  null,
  'non-admin cannot call close_form'
);

-- Switch to admin for validation & isolation tests
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee","role":"authenticated"}',
  true
);

-- ---------------------------------------------------------------------------
-- 2. Empty form & choice field with no options cannot be published
-- ---------------------------------------------------------------------------
select is(
  (public.publish_form('40000000-0000-0000-0000-000000000001') ->> 'ok')::boolean,
  false,
  'publish_form rejects form with zero questions'
);

select ok(
  exists (
    select 1
    from jsonb_array_elements(public.publish_form('40000000-0000-0000-0000-000000000001') -> 'issues') as i
    where i ->> 'code' = 'NO_QUESTIONS'
  ),
  'empty form reports NO_QUESTIONS issue'
);

select is(
  (select count(*) from public.form_versions where form_id = '40000000-0000-0000-0000-000000000001'),
  0::bigint,
  'failed publish does not create a form_versions row'
);

-- Required dropdown with 0 options + broken field limits collected together
select is(
  (
    public.save_form_definition(
      '40000000-0000-0000-0000-000000000001',
      1,
      '{
        "settings": {
          "status": "scheduled",
          "opensAt": null,
          "capacity": 0,
          "slug": "taken-slug"
        },
        "items": [
          {
            "id": "q-drop",
            "key": "drop",
            "type": "select",
            "order": 0,
            "label": "Empty Dropdown",
            "required": true,
            "excludeFromSavedProgress": false,
            "options": [],
            "config": {}
          },
          {
            "id": "q-rating",
            "key": "rating",
            "type": "rating",
            "order": 1,
            "label": "Broken Rating",
            "required": false,
            "excludeFromSavedProgress": false,
            "config": { "min": 5, "max": 5 }
          },
          {
            "id": "q-file",
            "key": "resume",
            "type": "file",
            "order": 2,
            "label": "Broken File",
            "required": false,
            "excludeFromSavedProgress": false,
            "config": { "allowedMimeTypes": [], "maxFileSizeBytes": 0, "maxFiles": 0 }
          }
        ]
      }'::jsonb
    ) ->> 'ok'
  )::boolean,
  true,
  'autosave allows saving in-progress draft without mutating live columns'
);

with res as (
  select public.publish_form('40000000-0000-0000-0000-000000000001') as body
)
select is(
  (select body ->> 'error' from res),
  'INVALID_FORM',
  'publish_form returns INVALID_FORM for invalid draft'
);

with codes as (
  select array_agg(distinct (i ->> 'code') order by (i ->> 'code')) as arr
  from jsonb_array_elements(public.publish_form('40000000-0000-0000-0000-000000000001') -> 'issues') as i
)
select is(
  (select arr from codes),
  array[
    'CHOICE_NO_OPTIONS',
    'INVALID_CAPACITY',
    'INVALID_FILE_CONFIG',
    'INVALID_RATING_LIMITS',
    'SCHEDULED_MISSING_OPEN_TIME',
    'SLUG_CONFLICT'
  ],
  'publish_form collects all settings and item issues together in one call'
);

-- ---------------------------------------------------------------------------
-- 3. Broken logic rules: deleted question, deleted option, invalid operator,
--    nesting too deep, backward jump, and circular show cycle
-- ---------------------------------------------------------------------------
select is(
  (
    public.save_form_definition(
      '40000000-0000-0000-0000-000000000001',
      2,
      '{
        "settings": {
          "slug": "validation-demo",
          "status": "published",
          "opensAt": "2027-01-01T00:00:00Z",
          "closesAt": "2027-02-01T00:00:00Z",
          "capacity": 50
        },
        "items": [
          { "id": "sec-1", "key": "sec_1", "type": "section", "order": 0, "label": "Section 1", "config": {} },
          {
            "id": "q-track",
            "key": "track",
            "type": "select",
            "order": 1,
            "label": "Track",
            "required": true,
            "excludeFromSavedProgress": false,
            "options": [{ "id": "opt-web", "label": "Web", "order": 0 }],
            "config": {}
          },
          {
            "id": "q-a",
            "key": "q_a",
            "type": "text",
            "order": 2,
            "label": "Question A",
            "required": false,
            "excludeFromSavedProgress": false,
            "config": {}
          },
          {
            "id": "q-b",
            "key": "q_b",
            "type": "text",
            "order": 3,
            "label": "Question B",
            "required": false,
            "excludeFromSavedProgress": false,
            "config": {}
          },
          { "id": "sec-2", "key": "sec_2", "type": "section", "order": 4, "label": "Section 2", "config": {} }
        ],
        "logicRules": [
          {
            "id": "r-deleted-field",
            "order": 0,
            "enabled": true,
            "when": { "match": "all", "checks": [{ "field": "q-deleted", "operator": "is_answered" }] },
            "action": { "type": "show", "target": "q-a" }
          },
          {
            "id": "r-deleted-option",
            "order": 1,
            "enabled": true,
            "when": { "match": "all", "checks": [{ "field": "q-track", "operator": "equals", "value": "opt-gone" }] },
            "action": { "type": "show", "target": "q-a" }
          },
          {
            "id": "r-bad-op",
            "order": 2,
            "enabled": true,
            "when": { "match": "all", "checks": [{ "field": "q-a", "operator": "greater_than", "value": 3 }] },
            "action": { "type": "show", "target": "q-b" }
          },
          {
            "id": "r-too-deep",
            "order": 3,
            "enabled": true,
            "when": {
              "match": "all",
              "checks": [
                {
                  "match": "any",
                  "checks": [
                    { "match": "all", "checks": [{ "field": "q-a", "operator": "is_answered" }] }
                  ]
                }
              ]
            },
            "action": { "type": "show", "target": "q-b" }
          },
          {
            "id": "r-bad-target",
            "order": 4,
            "enabled": true,
            "when": { "match": "all", "checks": [{ "field": "q-track", "operator": "is_answered" }] },
            "action": { "type": "show", "target": "q-nonexistent" }
          },
          {
            "id": "r-backward-jump",
            "order": 5,
            "enabled": true,
            "when": { "match": "all", "checks": [{ "field": "q-track", "operator": "equals", "value": "opt-web" }] },
            "action": { "type": "jump", "after": "sec-2", "to": "sec-1" }
          },
          {
            "id": "r-cycle-1",
            "order": 6,
            "enabled": true,
            "when": { "match": "all", "checks": [{ "field": "q-a", "operator": "is_answered" }] },
            "action": { "type": "show", "target": "q-b" }
          },
          {
            "id": "r-cycle-2",
            "order": 7,
            "enabled": true,
            "when": { "match": "all", "checks": [{ "field": "q-b", "operator": "is_answered" }] },
            "action": { "type": "show", "target": "q-a" }
          }
        ]
      }'::jsonb
    ) ->> 'ok'
  )::boolean,
  true,
  'admin saves draft with broken logic rules'
);

with codes as (
  select array_agg(distinct (i ->> 'code') order by (i ->> 'code')) as arr
  from jsonb_array_elements(public.publish_form('40000000-0000-0000-0000-000000000001') -> 'issues') as i
)
select is(
  (select arr from codes),
  array[
    'RULE_CIRCULAR_SHOW',
    'RULE_INVALID_JUMP_ORDER',
    'RULE_INVALID_OPERATOR',
    'RULE_MISSING_FIELD',
    'RULE_MISSING_OPTION',
    'RULE_MISSING_TARGET',
    'RULE_NESTING_TOO_DEEP'
  ],
  'publish_form catches deleted field/option/target, bad operator, deep nesting, backward jump, and circular show cycle'
);

-- ---------------------------------------------------------------------------
-- 4. Valid form publishes cleanly (disabled broken rule ignored), and
--    subsequent autosaves + close_form do NOT leak unfinished draft edits
-- ---------------------------------------------------------------------------
select is(
  (
    public.save_form_definition(
      '40000000-0000-0000-0000-000000000001',
      3,
      '{
        "logicRules": [
          {
            "id": "r-valid-show",
            "order": 0,
            "enabled": true,
            "when": {
              "match": "all",
              "checks": [
                {
                  "match": "any",
                  "checks": [
                    { "field": "q-track", "operator": "equals", "value": "opt-web" }
                  ]
                }
              ]
            },
            "action": { "type": "show", "target": "q-a" }
          },
          {
            "id": "r-valid-jump",
            "order": 1,
            "enabled": true,
            "when": { "match": "all", "checks": [{ "field": "q-track", "operator": "equals", "value": "opt-web" }] },
            "action": { "type": "jump", "after": "sec-1", "to": "sec-2" }
          },
          {
            "id": "r-valid-finish",
            "order": 2,
            "enabled": true,
            "when": { "match": "all", "checks": [{ "field": "q-a", "operator": "is_answered" }] },
            "action": { "type": "finish", "after": "sec-2" }
          },
          {
            "id": "r-disabled-broken",
            "order": 3,
            "enabled": false,
            "when": { "match": "all", "checks": [{ "field": "q-deleted", "operator": "is_answered" }] },
            "action": { "type": "show", "target": "q-nonexistent" }
          }
        ]
      }'::jsonb
    ) ->> 'ok'
  )::boolean,
  true,
  'admin replaces broken rules with valid rules plus a disabled draft rule'
);

select is(
  (public.publish_form('40000000-0000-0000-0000-000000000001') ->> 'ok')::boolean,
  true,
  'valid form publishes successfully even when a disabled rule is incomplete'
);

select is(
  (select capacity from public.forms where id = '40000000-0000-0000-0000-000000000001'),
  50,
  'live capacity promoted to 50 on publish'
);

select is(
  (select opens_at from public.forms where id = '40000000-0000-0000-0000-000000000001'),
  '2027-01-01T00:00:00Z'::timestamptz,
  'live opens_at promoted on publish'
);

select is(
  (select closes_at from public.forms where id = '40000000-0000-0000-0000-000000000001'),
  '2027-02-01T00:00:00Z'::timestamptz,
  'live closes_at promoted on publish'
);

-- Simulate autosave while typing "50" -> "5", changing dates, and setting status to closed
select is(
  (
    public.save_form_definition(
      '40000000-0000-0000-0000-000000000001',
      5,
      '{
        "title": "Half Typed Title",
        "settings": {
          "capacity": 5,
          "opensAt": "2028-01-01T00:00:00Z",
          "closesAt": "2028-01-02T00:00:00Z",
          "status": "closed",
          "visibility": "unlisted"
        }
      }'::jsonb
    ) ->> 'ok'
  )::boolean,
  true,
  'autosave succeeds after publish'
);

-- Verify public visitor sees ZERO effect from autosave
reset role;
set local role anon;
select set_config('request.jwt.claims', '{}', true);

select is(
  (public.get_public_form_definition('validation-demo') ->> 'capacity')::integer,
  50,
  'autosaving capacity = 5 does NOT affect live public capacity (stays 50)'
);
select is(
  public.get_public_form_definition('validation-demo') ->> 'status',
  'published',
  'autosaving status = closed does NOT close live form'
);
select is(
  (public.get_public_form_definition('validation-demo') ->> 'opensAt')::timestamptz,
  '2027-01-01T00:00:00Z'::timestamptz,
  'autosaving opensAt does NOT change live opening time'
);
select is(
  (public.get_public_form_definition('validation-demo') ->> 'closesAt')::timestamptz,
  '2027-02-01T00:00:00Z'::timestamptz,
  'autosaving closesAt does NOT change live closing time'
);
select is(
  (select title from public.forms where slug = 'validation-demo'),
  'Validation Demo',
  'public directory still sees published title, not half-typed draft title'
);

-- Admin intentionally closes the live form via close_form() WITHOUT publishing draft edits
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee","role":"authenticated"}',
  true
);

select is(
  public.close_form('40000000-0000-0000-0000-000000000001') ->> 'status',
  'closed',
  'close_form closes live form immediately'
);

-- Calling close_form again is idempotent (no duplicate audit row)
select is(
  public.close_form('40000000-0000-0000-0000-000000000001') ->> 'status',
  'closed',
  'calling close_form on an already-closed form is idempotent'
);

select is(
  (
    select count(*)
    from public.audit_logs
    where action = 'form.closed'
      and entity_type = 'form'
      and entity_id = '40000000-0000-0000-0000-000000000001'
  ),
  1::bigint,
  'idempotent close_form records exactly one form.closed audit event'
);

reset role;
set local role anon;
select set_config('request.jwt.claims', '{}', true);

select is(
  public.get_public_form_definition('validation-demo') ->> 'status',
  'closed',
  'live form is now closed after close_form()'
);
select is(
  (public.get_public_form_definition('validation-demo') ->> 'capacity')::integer,
  50,
  'close_form does not accidentally publish draft capacity = 5'
);
select is(
  public.get_public_form_definition('validation-demo') ->> 'title',
  'Validation Demo',
  'close_form does not accidentally publish draft title'
);

-- Admin can clear capacity back to null in draft and publish unlimited capacity
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee","role":"authenticated"}',
  true
);

select is(
  (
    public.save_form_definition(
      '40000000-0000-0000-0000-000000000001',
      7,
      '{
        "title": "Validation Demo v2",
        "settings": {
          "capacity": null,
          "status": "published",
          "visibility": "public"
        }
      }'::jsonb
    ) ->> 'ok'
  )::boolean,
  true,
  'admin can clear capacity to null in draft_settings'
);

select is(
  (public.publish_form('40000000-0000-0000-0000-000000000001') ->> 'version')::integer,
  2,
  'publishing cleared capacity creates version 2'
);

select is(
  (select capacity from public.forms where id = '40000000-0000-0000-0000-000000000001'),
  null,
  'clearing capacity to null in draft_settings promotes null (unlimited) to live column on publish'
);

select * from finish();

rollback;
