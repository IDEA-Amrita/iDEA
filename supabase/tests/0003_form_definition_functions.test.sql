begin;

select plan(57);

-- ---------------------------------------------------------------------------
-- 1. Function execute privilege baseline
-- ---------------------------------------------------------------------------
select ok(
  not has_function_privilege('anon', 'public.get_form_definition(uuid)', 'EXECUTE'),
  'anon cannot execute get_form_definition'
);
select ok(
  not has_function_privilege('anon', 'public.save_form_definition(uuid, integer, jsonb)', 'EXECUTE'),
  'anon cannot execute save_form_definition'
);
select ok(
  not has_function_privilege('anon', 'public.publish_form(uuid)', 'EXECUTE'),
  'anon cannot execute publish_form'
);
select ok(
  has_function_privilege('anon', 'public.get_public_form_definition(text, integer)', 'EXECUTE'),
  'anon can execute get_public_form_definition'
);
select ok(
  has_function_privilege('authenticated', 'public.get_form_definition(uuid)', 'EXECUTE'),
  'authenticated has execute privilege on get_form_definition (guarded by is_admin)'
);
select ok(
  has_function_privilege('authenticated', 'public.save_form_definition(uuid, integer, jsonb)', 'EXECUTE'),
  'authenticated has execute privilege on save_form_definition (guarded by is_admin)'
);
select ok(
  has_function_privilege('authenticated', 'public.publish_form(uuid)', 'EXECUTE'),
  'authenticated has execute privilege on publish_form (guarded by is_admin)'
);

-- ---------------------------------------------------------------------------
-- 2. Seed test accounts and initial draft form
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
    'cccccccc-cccc-cccc-cccc-cccccccccccc',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'rpc-admin@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  ),
  (
    'dddddddd-dddd-dddd-dddd-dddddddddddd',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'rpc-member@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  );

insert into public.forms (id, slug, title, description)
values (
  '30000000-0000-0000-0000-000000000001',
  'recruitment-2027',
  'Recruitment 2027',
  'Initial draft description'
);

-- ---------------------------------------------------------------------------
-- 3. Non-admin authenticated callers are rejected by admin RPCs
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-dddd-dddd-dddd-dddddddddddd","role":"authenticated"}',
  true
);

select throws_ok(
  $$select public.get_form_definition('30000000-0000-0000-0000-000000000001')$$,
  '42501',
  null,
  'non-admin cannot call get_form_definition'
);

select throws_ok(
  $$select public.save_form_definition('30000000-0000-0000-0000-000000000001', 1, '{"title":"Tampered"}'::jsonb)$$,
  '42501',
  null,
  'non-admin cannot call save_form_definition'
);

select throws_ok(
  $$select public.publish_form('30000000-0000-0000-0000-000000000001')$$,
  '42501',
  null,
  'non-admin cannot call publish_form'
);

-- ---------------------------------------------------------------------------
-- 4. Draft form is invisible to public RPC before publishing
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{}', true);

select is(
  public.get_public_form_definition('recruitment-2027'),
  null,
  'draft form returns null from get_public_form_definition'
);

-- ---------------------------------------------------------------------------
-- 5. Admin saves full draft definition, verifies ordering & stale revisions
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"cccccccc-cccc-cccc-cccc-cccccccccccc","role":"authenticated"}',
  true
);

select is(
  public.get_form_definition('30000000-0000-0000-0000-999999999999'),
  null,
  'get_form_definition returns null for unknown form ID'
);

select throws_ok(
  $$select public.save_form_definition('30000000-0000-0000-0000-999999999999', 1, '{"title":"Missing"}'::jsonb)$$,
  'P0002',
  null,
  'save_form_definition raises P0002 for unknown form ID'
);

select throws_ok(
  $$select public.save_form_definition(
    '30000000-0000-0000-0000-000000000001',
    1,
    '{
      "items": [
        {
          "id": "item-track",
          "key": "track",
          "type": "select",
          "order": 0,
          "label": "Track",
          "required": true,
          "excludeFromSavedProgress": false,
          "options": [
            { "id": "other:bad", "label": "Invalid Option ID", "order": 0 }
          ],
          "config": {}
        }
      ]
    }'::jsonb
  )$$,
  '22023',
  null,
  'save_form_definition rejects option IDs starting with other:'
);

-- Valid full save (revision 1 -> 2)
with saved as (
  select public.save_form_definition(
    '30000000-0000-0000-0000-000000000001',
    1,
    '{
      "title": "Recruitment 2027",
      "description": "Join iDEA Club",
      "settings": {
        "slug": "recruitment-2027",
        "status": "draft",
        "visibility": "public",
        "capacity": 50,
        "allowMultipleResponses": false,
        "successMessage": "Application received!",
        "dataCollectionNotice": "We keep resumes for 90 days.",
        "fileRetention": { "mode": "after_close", "days": 90 }
      },
      "items": [
        {
          "id": "item-github",
          "key": "github",
          "type": "text",
          "order": 1,
          "label": "GitHub URL",
          "helpText": "Optional unless Web track",
          "required": true,
          "excludeFromSavedProgress": true,
          "config": { "placeholder": "https://github.com/..." }
        },
        {
          "id": "item-track",
          "key": "track",
          "type": "select",
          "order": 0,
          "label": "Preferred Track",
          "required": true,
          "excludeFromSavedProgress": false,
          "options": [
            { "id": "opt-ai", "label": "AI / ML", "order": 1 },
            { "id": "opt-web", "label": "Web Engineering", "order": 0 }
          ],
          "config": { "allowOther": false }
        }
      ],
      "logicRules": [
        {
          "id": "rule-disabled",
          "order": 1,
          "enabled": false,
          "when": { "match": "all", "checks": [{ "field": "item-track", "operator": "equals", "value": "opt-ai" }] },
          "action": { "type": "show", "target": "item-github" }
        },
        {
          "id": "rule-web",
          "order": 0,
          "enabled": true,
          "when": { "match": "all", "checks": [{ "field": "item-track", "operator": "equals", "value": "opt-web" }] },
          "action": { "type": "show", "target": "item-github" }
        }
      ],
      "responseStatuses": [
        { "id": "shortlisted", "label": "Shortlisted", "color": "#059669", "order": 1, "isDefault": false },
        { "id": "submitted", "label": "Submitted", "color": "#6b5cfa", "order": 0, "isDefault": true }
      ]
    }'::jsonb
  ) as res
)
select is(
  (select (res ->> 'ok')::boolean from saved),
  true,
  'save_form_definition succeeds with matching revision'
);

select is(
  (select revision from public.forms where id = '30000000-0000-0000-0000-000000000001'),
  2,
  'save_form_definition increments revision from 1 to 2'
);

-- Verify get_form_definition returns items, options, rules, and statuses in sort_order
select is(
  public.get_form_definition('30000000-0000-0000-0000-000000000001') #>> '{items,0,id}',
  'item-track',
  'get_form_definition returns items sorted by sort_order'
);
select is(
  public.get_form_definition('30000000-0000-0000-0000-000000000001') #>> '{items,0,options,0,id}',
  'opt-web',
  'get_form_definition returns options sorted by sort_order'
);
select is(
  (public.get_form_definition('30000000-0000-0000-0000-000000000001') #>> '{items,1,excludeFromSavedProgress}')::boolean,
  true,
  'get_form_definition preserves excludeFromSavedProgress flag'
);
select is(
  jsonb_array_length(public.get_form_definition('30000000-0000-0000-0000-000000000001') -> 'logicRules'),
  2,
  'get_form_definition includes both enabled and disabled draft logic rules'
);
select is(
  public.get_form_definition('30000000-0000-0000-0000-000000000001') #>> '{responseStatuses,0,id}',
  'submitted',
  'get_form_definition returns response statuses sorted by sort_order'
);

-- Stale revision check (expectedRevision = 1 when current = 2)
with conflict as (
  select public.save_form_definition(
    '30000000-0000-0000-0000-000000000001',
    1,
    '{"title": "Stale Overwrite Attempt"}'::jsonb
  ) as res
)
select is(
  (select res ->> 'error' from conflict),
  'STALE_REVISION',
  'stale revision returns STALE_REVISION error payload'
);

select is(
  (select public.save_form_definition('30000000-0000-0000-0000-000000000001', 1, '{"title":"Stale"}'::jsonb) ->> 'currentRevision')::integer,
  2,
  'stale revision reports currentRevision = 2'
);

select is(
  (select title from public.forms where id = '30000000-0000-0000-0000-000000000001'),
  'Recruitment 2027',
  'stale revision does not modify the form title'
);

-- ---------------------------------------------------------------------------
-- 6. Publish version 1 and verify public snapshot isolation + audit log
-- ---------------------------------------------------------------------------
with pub as (
  select public.publish_form('30000000-0000-0000-0000-000000000001') as res
)
select is(
  (select (res ->> 'version')::integer from pub),
  1,
  'publish_form creates version 1'
);

select is(
  (select status from public.forms where id = '30000000-0000-0000-0000-000000000001'),
  'published',
  'publish_form transitions draft form status to published'
);

select is(
  (select has_unpublished_changes from public.forms where id = '30000000-0000-0000-0000-000000000001'),
  false,
  'publish_form clears has_unpublished_changes'
);

select is(
  (select revision from public.forms where id = '30000000-0000-0000-0000-000000000001'),
  3,
  'publish_form increments revision to 3'
);

select is(
  (
    select count(*)
    from public.audit_logs
    where action = 'form.published'
      and entity_type = 'form'
      and entity_id = '30000000-0000-0000-0000-000000000001'
  ),
  1::bigint,
  'publish_form records a form.published audit log entry'
);

-- Check public view as anon
reset role;
set local role anon;
select set_config('request.jwt.claims', '{}', true);

select is(
  (public.get_public_form_definition('recruitment-2027') ->> 'version')::integer,
  1,
  'anon reads published version 1 via get_public_form_definition'
);

select is(
  jsonb_array_length(public.get_public_form_definition('recruitment-2027') -> 'logicRules'),
  1,
  'published snapshot includes only enabled logic rules'
);

select is(
  public.get_public_form_definition('recruitment-2027') #>> '{logicRules,0,id}',
  'rule-web',
  'published snapshot keeps the enabled logic rule in order'
);

select is(
  public.get_public_form_definition('recruitment-2027') ? 'revision',
  false,
  'public form definition does not expose internal revision'
);

select is(
  public.get_public_form_definition('recruitment-2027') ? 'responseStatuses',
  false,
  'public form definition does not expose admin responseStatuses'
);

select is(
  public.get_public_form_definition('recruitment-2027') ? 'fileRetention',
  false,
  'public form definition does not expose internal fileRetention'
);

-- ---------------------------------------------------------------------------
-- 7. Unpublished edits (including capacity, slug, status) stay private until publish
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"cccccccc-cccc-cccc-cccc-cccccccccccc","role":"authenticated"}',
  true
);

select is(
  (
    public.save_form_definition(
      '30000000-0000-0000-0000-000000000001',
      3,
      '{
        "title": "Recruitment 2027 (Updated Draft)",
        "settings": {
          "slug": "recruitment-2027-renamed",
          "capacity": 5
        }
      }'::jsonb
    ) ->> 'ok'
  )::boolean,
  true,
  'admin can save unpublished draft changes, capacity, and slug rename'
);

select is(
  (select has_unpublished_changes from public.forms where id = '30000000-0000-0000-0000-000000000001'),
  true,
  'saving after publish sets has_unpublished_changes to true'
);

select is(
  (public.get_form_definition('30000000-0000-0000-0000-000000000001') #>> '{settings,capacity}')::integer,
  5,
  'admin get_form_definition reflects unsaved-to-live draft capacity = 5'
);

select ok(
  not exists (
    select 1
    from public.form_previous_slugs
    where slug = 'recruitment-2027'
      and form_id = '30000000-0000-0000-0000-000000000001'
  ),
  'renaming a slug in draft does not touch form_previous_slugs before publish'
);

-- Verify as anon that NOTHING changed live before Publish (capacity stays 50, slug stays recruitment-2027)
reset role;
set local role anon;
select set_config('request.jwt.claims', '{}', true);

select is(
  public.get_public_form_definition('recruitment-2027') ->> 'slug',
  'recruitment-2027',
  'live slug stays unchanged before publish'
);

select is(
  public.get_public_form_definition('recruitment-2027') ->> 'title',
  'Recruitment 2027',
  'unpublished draft title edit does not leak to public respondents'
);

select is(
  (public.get_public_form_definition('recruitment-2027') ->> 'capacity')::integer,
  50,
  'live capacity stays 50 before publish even after autosaving capacity = 5'
);

select is(
  public.get_public_form_definition('recruitment-2027-renamed'),
  null,
  'unpublished renamed slug is not reachable publicly before publish'
);

-- Publish version 2 and verify slug redirect, live capacity, latest (v2), and pinned (v1)
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"cccccccc-cccc-cccc-cccc-cccccccccccc","role":"authenticated"}',
  true
);

select is(
  (public.publish_form('30000000-0000-0000-0000-000000000001') ->> 'version')::integer,
  2,
  'second publish_form creates version 2 and promotes draft settings live'
);

select ok(
  exists (
    select 1
    from public.form_previous_slugs
    where slug = 'recruitment-2027'
      and form_id = '30000000-0000-0000-0000-000000000001'
  ),
  'publishing a renamed slug records the old slug in form_previous_slugs'
);

reset role;
set local role anon;
select set_config('request.jwt.claims', '{}', true);

select is(
  public.get_public_form_definition('recruitment-2027') ->> 'slug',
  'recruitment-2027-renamed',
  'old slug resolves via form_previous_slugs after publish and returns canonical slug'
);

select is(
  (public.get_public_form_definition('recruitment-2027-renamed') ->> 'capacity')::integer,
  5,
  'capacity = 5 goes live only after publish_form'
);

select is(
  public.get_public_form_definition('recruitment-2027-renamed') ->> 'title',
  'Recruitment 2027 (Updated Draft)',
  'latest public version reflects newly published v2 title'
);

select is(
  public.get_public_form_definition('recruitment-2027-renamed', 1) ->> 'title',
  'Recruitment 2027',
  'requesting pinned version 1 still returns frozen v1 snapshot'
);

select is(
  public.get_public_form_definition('recruitment-2027-renamed', 99),
  null,
  'requesting non-existent version returns null'
);

-- ---------------------------------------------------------------------------
-- 8. Unlisted visibility (promoted on publish) + explicit close_form audit
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"cccccccc-cccc-cccc-cccc-cccccccccccc","role":"authenticated"}',
  true
);

select is(
  (
    public.save_form_definition(
      '30000000-0000-0000-0000-000000000001',
      5,
      '{
        "title": "Unpublished Draft Title After Close",
        "settings": {
          "visibility": "unlisted"
        }
      }'::jsonb
    ) ->> 'ok'
  )::boolean,
  true,
  'admin can save unlisted visibility and a draft title edit'
);

select is(
  (public.publish_form('30000000-0000-0000-0000-000000000001') ->> 'ok')::boolean,
  true,
  'publishing promotes unlisted visibility live'
);

select is(
  (public.close_form('30000000-0000-0000-0000-000000000001') ->> 'status'),
  'closed',
  'close_form closes the form immediately'
);

select is(
  (
    select count(*)
    from public.audit_logs
    where action = 'form.closed'
      and entity_type = 'form'
      and entity_id = '30000000-0000-0000-0000-000000000001'
  ),
  1::bigint,
  'closing a form records a form.closed audit log entry'
);

reset role;
set local role anon;
select set_config('request.jwt.claims', '{}', true);

select is(
  (select count(*) from public.forms where slug = 'recruitment-2027-renamed'),
  0::bigint,
  'unlisted form is omitted from public forms directory query'
);

select is(
  public.get_public_form_definition('recruitment-2027-renamed') ->> 'status',
  'closed',
  'unlisted closed form remains reachable by direct slug with live closed status'
);

select is(
  public.get_public_form_definition('unknown-slug-404'),
  null,
  'unknown slug returns null from get_public_form_definition'
);

select * from finish();

rollback;
