-- Fixes two production issues discovered during PR #72 review:
--   1. Draft settings isolation: `save_form_definition` now writes all edited
--      settings (capacity, opensAt, closesAt, status, visibility, slug, title,
--      description, etc.) into `forms.draft_settings` instead of mutating live
--      columns on `public.forms`. Live columns change only on `publish_form`
--      (or intentionally via `close_form`).
--   2. Server-side publish validation: `publish_form` validates the complete
--      draft (settings, items, choice options, field limits, logic rule
--      references, operators, forward-only jumps, and circular show cycles)
--      before creating a `form_versions` snapshot or updating live columns.

-- ---------------------------------------------------------------------------
-- Internal helper: validate a single LogicRule Check against draft items/options
-- ---------------------------------------------------------------------------
create or replace function public.validate_logic_check_for_publish(
  p_form_id uuid,
  p_rule_id text,
  p_check jsonb
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_issues jsonb := '[]'::jsonb;
  v_field_id text;
  v_operator text;
  v_field_type text;
  v_allowed_ops text[];
  v_val jsonb;
  v_val_text text;
begin
  if p_check is null or pg_catalog.jsonb_typeof(p_check) <> 'object' then
    return pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'code', 'RULE_INVALID_CONDITION',
        'ruleId', p_rule_id,
        'message', 'Logic rule check must be a JSON object'
      )
    );
  end if;

  v_field_id := p_check ->> 'field';
  v_operator := p_check ->> 'operator';

  if v_field_id is null or pg_catalog.length(pg_catalog.btrim(v_field_id)) = 0 then
    return pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'code', 'RULE_MISSING_FIELD',
        'ruleId', p_rule_id,
        'message', 'Logic rule check is missing a field reference'
      )
    );
  end if;

  select fi.type
  into v_field_type
  from public.form_items as fi
  where fi.form_id = p_form_id
    and fi.item_id = v_field_id
    and fi.type not in ('section', 'page_break');

  if not found then
    return pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'code', 'RULE_MISSING_FIELD',
        'ruleId', p_rule_id,
        'message', 'Logic rule references a deleted or non-question field: ' || v_field_id
      )
    );
  end if;

  -- Mirror OPERATORS_BY_FIELD_TYPE from src/features/forms/shared/logic.ts.
  if v_field_type in ('select', 'radio') then
    v_allowed_ops := array['equals', 'not_equals', 'is_answered', 'is_empty'];
  elsif v_field_type = 'multiselect' then
    v_allowed_ops := array['contains', 'is_answered', 'is_empty'];
  elsif v_field_type in ('number', 'rating') then
    v_allowed_ops := array['equals', 'greater_than', 'less_than', 'is_answered', 'is_empty'];
  else
    v_allowed_ops := array['is_answered', 'is_empty'];
  end if;

  if v_operator is null or not (v_operator = any(v_allowed_ops)) then
    return pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'code', 'RULE_INVALID_OPERATOR',
        'ruleId', p_rule_id,
        'message', 'Operator "' || coalesce(v_operator, '') || '" is not valid for ' || v_field_type || ' field "' || v_field_id || '"'
      )
    );
  end if;

  if v_operator in ('is_empty', 'is_answered') then
    return v_issues;
  end if;

  v_val := p_check -> 'value';

  if v_field_type in ('select', 'radio', 'multiselect') then
    if v_val is null or pg_catalog.jsonb_typeof(v_val) <> 'string' then
      v_issues := v_issues || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'code', 'RULE_MISSING_OPTION',
          'ruleId', p_rule_id,
          'message', 'Choice logic check on "' || v_field_id || '" must reference a valid option ID'
        )
      );
      return v_issues;
    end if;

    v_val_text := p_check ->> 'value';
    if not exists (
      select 1
      from public.form_item_options as o
      where o.form_id = p_form_id
        and o.item_id = v_field_id
        and o.option_id = v_val_text
    ) then
      v_issues := v_issues || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'code', 'RULE_MISSING_OPTION',
          'ruleId', p_rule_id,
          'message', 'Logic rule references a deleted or unknown option "' || v_val_text || '" on field "' || v_field_id || '"'
        )
      );
    end if;
  elsif v_field_type in ('number', 'rating') then
    if v_val is null or pg_catalog.jsonb_typeof(v_val) <> 'number' then
      v_issues := v_issues || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'code', 'RULE_INVALID_VALUE',
          'ruleId', p_rule_id,
          'message', 'Numeric comparison on "' || v_field_id || '" requires a numeric value'
        )
      );
    end if;
  end if;

  return v_issues;
end;
$$;

revoke all on function public.validate_logic_check_for_publish(uuid, text, jsonb) from public;
revoke all on function public.validate_logic_check_for_publish(uuid, text, jsonb) from anon;
revoke all on function public.validate_logic_check_for_publish(uuid, text, jsonb) from authenticated;

-- ---------------------------------------------------------------------------
-- Internal helper: validate a full draft form before publishing
-- ---------------------------------------------------------------------------
create or replace function public.validate_form_for_publish(p_form public.forms)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_issues jsonb := '[]'::jsonb;
  v_draft jsonb := coalesce(p_form.draft_settings, '{}'::jsonb);
  v_title text;
  v_slug text;
  v_status text;
  v_visibility text;
  v_opens_at_raw text;
  v_closes_at_raw text;
  v_opens_at timestamp with time zone;
  v_closes_at timestamp with time zone;
  v_window_parse_ok boolean := true;
  v_capacity_raw text;
  v_capacity integer;
  v_question_count integer;
  v_item public.form_items%rowtype;
  v_option_count integer;
  v_allow_other boolean;
  v_min_num numeric;
  v_max_num numeric;
  v_step_num numeric;
  v_min_int integer;
  v_max_int integer;
  v_min_str text;
  v_max_str text;
  v_rule public.form_logic_rules%rowtype;
  v_match text;
  v_entry jsonb;
  v_sub jsonb;
  v_action_type text;
  v_target_id text;
  v_after_id text;
  v_to_id text;
  v_after_order integer;
  v_to_order integer;
  v_has_cycle boolean;
begin
  -- 1. Resolve effective draft settings overlaid on live columns
  v_title := case
    when v_draft ? 'title' then v_draft ->> 'title'
    else p_form.title
  end;

  v_slug := case
    when v_draft ? 'slug' then pg_catalog.lower(pg_catalog.btrim(coalesce(v_draft ->> 'slug', '')))
    else p_form.slug
  end;

  v_status := case
    when v_draft ? 'status' then v_draft ->> 'status'
    else p_form.status
  end;

  v_visibility := case
    when v_draft ? 'visibility' then v_draft ->> 'visibility'
    else p_form.visibility
  end;

  if v_title is null or pg_catalog.length(pg_catalog.btrim(v_title)) = 0 then
    v_issues := v_issues || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'code', 'EMPTY_TITLE',
        'message', 'Form title must not be empty'
      )
    );
  end if;

  if v_slug is null
    or not (v_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and pg_catalog.length(v_slug) <= 100)
  then
    v_issues := v_issues || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'code', 'INVALID_SLUG',
        'message', 'Form slug must be lowercase letters, numbers, and hyphens (max 100 characters)'
      )
    );
  elsif v_slug <> p_form.slug then
    if exists (
      select 1
      from public.forms as f
      where f.slug = v_slug
        and f.id <> p_form.id
    ) or exists (
      select 1
      from public.form_previous_slugs as ps
      where ps.slug = v_slug
        and ps.form_id <> p_form.id
    ) then
      v_issues := v_issues || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'code', 'SLUG_CONFLICT',
          'message', 'Slug "' || v_slug || '" is already used by another form'
        )
      );
    end if;
  end if;

  if v_status is null or v_status not in ('draft', 'scheduled', 'published', 'closed') then
    v_issues := v_issues || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'code', 'INVALID_STATUS',
        'message', 'Form status must be draft, scheduled, published, or closed'
      )
    );
  end if;

  if v_visibility is null or v_visibility not in ('public', 'unlisted') then
    v_issues := v_issues || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'code', 'INVALID_VISIBILITY',
        'message', 'Form visibility must be public or unlisted'
      )
    );
  end if;

  -- Schedule window validation
  begin
    if v_draft ? 'opensAt' then
      v_opens_at_raw := nullif(pg_catalog.btrim(coalesce(v_draft ->> 'opensAt', '')), '');
      v_opens_at := case when v_opens_at_raw is not null then v_opens_at_raw::timestamp with time zone else null end;
    else
      v_opens_at := p_form.opens_at;
    end if;

    if v_draft ? 'closesAt' then
      v_closes_at_raw := nullif(pg_catalog.btrim(coalesce(v_draft ->> 'closesAt', '')), '');
      v_closes_at := case when v_closes_at_raw is not null then v_closes_at_raw::timestamp with time zone else null end;
    else
      v_closes_at := p_form.closes_at;
    end if;
  exception when others then
    v_window_parse_ok := false;
    v_issues := v_issues || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'code', 'INVALID_WINDOW',
        'message', 'Opening or closing time is not a valid timestamp'
      )
    );
  end;

  if v_window_parse_ok then
    if v_status = 'scheduled' and v_opens_at is null then
      v_issues := v_issues || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'code', 'SCHEDULED_MISSING_OPEN_TIME',
          'message', 'Scheduled forms must have an opening time'
        )
      );
    end if;

    if v_opens_at is not null and v_closes_at is not null and v_closes_at <= v_opens_at then
      v_issues := v_issues || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'code', 'INVALID_WINDOW',
          'message', 'Closing time must be after opening time'
        )
      );
    end if;
  end if;

  -- Capacity validation
  begin
    if v_draft ? 'capacity' then
      v_capacity_raw := nullif(pg_catalog.btrim(coalesce(v_draft ->> 'capacity', '')), '');
      v_capacity := case when v_capacity_raw is not null then v_capacity_raw::integer else null end;
    else
      v_capacity := p_form.capacity;
    end if;

    if v_capacity is not null and v_capacity <= 0 then
      v_issues := v_issues || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'code', 'INVALID_CAPACITY',
          'message', 'Form capacity must be a positive whole number'
        )
      );
    end if;
  exception when others then
    v_issues := v_issues || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'code', 'INVALID_CAPACITY',
        'message', 'Form capacity must be a positive whole number'
      )
    );
  end;

  -- 2. At least one question item required
  select count(*)
  into v_question_count
  from public.form_items as fi
  where fi.form_id = p_form.id
    and fi.type not in ('section', 'page_break');

  if v_question_count = 0 then
    v_issues := v_issues || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'code', 'NO_QUESTIONS',
        'message', 'Form must contain at least one question before publishing'
      )
    );
  end if;

  -- 3. Per-item validation
  for v_item in
    select fi.*
    from public.form_items as fi
    where fi.form_id = p_form.id
    order by fi.sort_order asc, fi.item_id asc
  loop
    if v_item.type in ('select', 'radio', 'multiselect') then
      select count(*)
      into v_option_count
      from public.form_item_options as o
      where o.form_id = p_form.id
        and o.item_id = v_item.item_id;

      if v_option_count = 0 then
        v_issues := v_issues || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'code', 'CHOICE_NO_OPTIONS',
            'itemId', v_item.item_id,
            'message', 'Choice field "' || v_item.label || '" must have at least one option'
          )
        );
      end if;

      if exists (
        select 1
        from public.form_item_options as o
        where o.form_id = p_form.id
          and o.item_id = v_item.item_id
          and o.option_id like 'other:%'
      ) then
        v_issues := v_issues || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'code', 'INVALID_OPTION_ID',
            'itemId', v_item.item_id,
            'message', 'Option IDs on "' || v_item.label || '" must not start with other:'
          )
        );
      end if;

      if v_item.type = 'multiselect' then
        begin
          v_min_int := nullif(v_item.config ->> 'minSelections', '')::integer;
          v_max_int := nullif(v_item.config ->> 'maxSelections', '')::integer;
          v_allow_other := coalesce((v_item.config ->> 'allowOther')::boolean, false);

          if (v_min_int is not null and v_min_int < 0)
            or (v_max_int is not null and v_max_int < 1)
            or (v_min_int is not null and v_max_int is not null and v_min_int > v_max_int)
            or (v_min_int is not null and v_option_count > 0 and v_min_int > v_option_count + case when v_allow_other then 1 else 0 end)
          then
            v_issues := v_issues || pg_catalog.jsonb_build_array(
              pg_catalog.jsonb_build_object(
                'code', 'INVALID_MULTISELECT_LIMITS',
                'itemId', v_item.item_id,
                'message', 'Invalid selection limits on "' || v_item.label || '"'
              )
            );
          end if;
        exception when others then
          v_issues := v_issues || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'code', 'INVALID_MULTISELECT_LIMITS',
              'itemId', v_item.item_id,
              'message', 'Invalid selection limits on "' || v_item.label || '"'
            )
          );
        end;
      end if;

    elsif v_item.type in ('text', 'textarea') then
      begin
        v_min_int := nullif(v_item.config ->> 'minLength', '')::integer;
        v_max_int := nullif(v_item.config ->> 'maxLength', '')::integer;
        if (v_min_int is not null and v_min_int < 0)
          or (v_max_int is not null and v_max_int < 1)
          or (v_min_int is not null and v_max_int is not null and v_min_int > v_max_int)
        then
          v_issues := v_issues || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'code', 'INVALID_TEXT_LIMITS',
              'itemId', v_item.item_id,
              'message', 'Invalid text length limits on "' || v_item.label || '"'
            )
          );
        end if;
      exception when others then
        v_issues := v_issues || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'code', 'INVALID_TEXT_LIMITS',
            'itemId', v_item.item_id,
            'message', 'Invalid text length limits on "' || v_item.label || '"'
          )
        );
      end;

    elsif v_item.type = 'number' then
      begin
        v_min_num := nullif(v_item.config ->> 'min', '')::numeric;
        v_max_num := nullif(v_item.config ->> 'max', '')::numeric;
        v_step_num := nullif(v_item.config ->> 'step', '')::numeric;
        if (v_min_num is not null and v_max_num is not null and v_min_num > v_max_num)
          or (v_step_num is not null and v_step_num <= 0)
        then
          v_issues := v_issues || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'code', 'INVALID_NUMBER_LIMITS',
              'itemId', v_item.item_id,
              'message', 'Invalid numeric bounds or step on "' || v_item.label || '"'
            )
          );
        end if;
      exception when others then
        v_issues := v_issues || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'code', 'INVALID_NUMBER_LIMITS',
            'itemId', v_item.item_id,
            'message', 'Invalid numeric bounds or step on "' || v_item.label || '"'
          )
        );
      end;

    elsif v_item.type = 'rating' then
      begin
        v_min_int := nullif(v_item.config ->> 'min', '')::integer;
        v_max_int := nullif(v_item.config ->> 'max', '')::integer;
        if v_min_int is null or v_max_int is null or v_min_int < 0 or v_min_int >= v_max_int then
          v_issues := v_issues || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'code', 'INVALID_RATING_LIMITS',
              'itemId', v_item.item_id,
              'message', 'Rating field "' || v_item.label || '" must have integer min < max'
            )
          );
        end if;
      exception when others then
        v_issues := v_issues || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'code', 'INVALID_RATING_LIMITS',
            'itemId', v_item.item_id,
            'message', 'Rating field "' || v_item.label || '" must have integer min < max'
          )
        );
      end;

    elsif v_item.type = 'date' then
      v_min_str := nullif(v_item.config ->> 'minDate', '');
      v_max_str := nullif(v_item.config ->> 'maxDate', '');
      if v_min_str is not null and v_max_str is not null and v_min_str > v_max_str then
        v_issues := v_issues || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'code', 'INVALID_DATE_LIMITS',
            'itemId', v_item.item_id,
            'message', 'Invalid date range on "' || v_item.label || '"'
          )
        );
      end if;

    elsif v_item.type = 'time' then
      v_min_str := nullif(v_item.config ->> 'minTime', '');
      v_max_str := nullif(v_item.config ->> 'maxTime', '');
      if v_min_str is not null and v_max_str is not null and v_min_str > v_max_str then
        v_issues := v_issues || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'code', 'INVALID_TIME_LIMITS',
            'itemId', v_item.item_id,
            'message', 'Invalid time range on "' || v_item.label || '"'
          )
        );
      end if;

    elsif v_item.type = 'file' then
      begin
        v_min_int := nullif(v_item.config ->> 'maxFileSizeBytes', '')::integer;
        v_max_int := nullif(v_item.config ->> 'maxFiles', '')::integer;
        if pg_catalog.jsonb_typeof(v_item.config -> 'allowedMimeTypes') <> 'array'
          or pg_catalog.jsonb_array_length(v_item.config -> 'allowedMimeTypes') = 0
          or v_min_int is null or v_min_int <= 0
          or v_max_int is null or v_max_int < 1
        then
          v_issues := v_issues || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'code', 'INVALID_FILE_CONFIG',
              'itemId', v_item.item_id,
              'message', 'File field "' || v_item.label || '" must configure allowedMimeTypes, positive maxFileSizeBytes, and maxFiles >= 1'
            )
          );
        end if;
      exception when others then
        v_issues := v_issues || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'code', 'INVALID_FILE_CONFIG',
            'itemId', v_item.item_id,
            'message', 'File field "' || v_item.label || '" has invalid upload settings'
          )
        );
      end;
    end if;
  end loop;

  -- 4. Enabled logic rules validation
  for v_rule in
    select r.*
    from public.form_logic_rules as r
    where r.form_id = p_form.id
      and r.enabled = true
    order by r.sort_order asc, r.rule_id asc
  loop
    -- Validate condition (`when`)
    v_match := v_rule.condition ->> 'match';
    if v_match is null
      or v_match not in ('all', 'any')
      or pg_catalog.jsonb_typeof(v_rule.condition -> 'checks') <> 'array'
      or pg_catalog.jsonb_array_length(v_rule.condition -> 'checks') = 0
    then
      v_issues := v_issues || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'code', 'RULE_INVALID_CONDITION',
          'ruleId', v_rule.rule_id,
          'message', 'Logic rule "' || v_rule.rule_id || '" must have match ("all"|"any") and a non-empty checks array'
        )
      );
    else
      for v_entry in
        select value from pg_catalog.jsonb_array_elements(v_rule.condition -> 'checks')
      loop
        if pg_catalog.jsonb_typeof(v_entry) = 'object' and v_entry ? 'checks' then
          -- Nested CheckGroup (max 1 level)
          if (v_entry ->> 'match') not in ('all', 'any')
            or pg_catalog.jsonb_typeof(v_entry -> 'checks') <> 'array'
            or pg_catalog.jsonb_array_length(v_entry -> 'checks') = 0
          then
            v_issues := v_issues || pg_catalog.jsonb_build_array(
              pg_catalog.jsonb_build_object(
                'code', 'RULE_INVALID_CONDITION',
                'ruleId', v_rule.rule_id,
                'message', 'Nested check group in rule "' || v_rule.rule_id || '" must have valid match and non-empty checks'
              )
            );
          else
            for v_sub in
              select value from pg_catalog.jsonb_array_elements(v_entry -> 'checks')
            loop
              if pg_catalog.jsonb_typeof(v_sub) = 'object' and v_sub ? 'checks' then
                v_issues := v_issues || pg_catalog.jsonb_build_array(
                  pg_catalog.jsonb_build_object(
                    'code', 'RULE_NESTING_TOO_DEEP',
                    'ruleId', v_rule.rule_id,
                    'message', 'Check groups inside rule "' || v_rule.rule_id || '" cannot be nested more than one level deep'
                  )
                );
              else
                v_issues := v_issues || public.validate_logic_check_for_publish(p_form.id, v_rule.rule_id, v_sub);
              end if;
            end loop;
          end if;
        else
          v_issues := v_issues || public.validate_logic_check_for_publish(p_form.id, v_rule.rule_id, v_entry);
        end if;
      end loop;
    end if;

    -- Validate action
    v_action_type := v_rule.action ->> 'type';
    if v_action_type = 'show' then
      v_target_id := v_rule.action ->> 'target';
      if v_target_id is null or not exists (
        select 1
        from public.form_items as fi
        where fi.form_id = p_form.id
          and fi.item_id = v_target_id
          and fi.type <> 'page_break'
      ) then
        v_issues := v_issues || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'code', 'RULE_MISSING_TARGET',
            'ruleId', v_rule.rule_id,
            'message', 'Show rule "' || v_rule.rule_id || '" targets a deleted or invalid item "' || coalesce(v_target_id, '') || '"'
          )
        );
      end if;

    elsif v_action_type = 'jump' then
      v_after_id := v_rule.action ->> 'after';
      v_to_id := v_rule.action ->> 'to';
      v_after_order := null;
      v_to_order := null;

      select fi.sort_order
      into v_after_order
      from public.form_items as fi
      where fi.form_id = p_form.id
        and fi.item_id = v_after_id
        and fi.type = 'section';

      select fi.sort_order
      into v_to_order
      from public.form_items as fi
      where fi.form_id = p_form.id
        and fi.item_id = v_to_id
        and fi.type = 'section';

      if v_after_order is null or v_to_order is null then
        v_issues := v_issues || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'code', 'RULE_MISSING_TARGET',
            'ruleId', v_rule.rule_id,
            'message', 'Jump rule "' || v_rule.rule_id || '" must reference existing section items for both after and to'
          )
        );
      elsif v_to_order <= v_after_order then
        v_issues := v_issues || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'code', 'RULE_INVALID_JUMP_ORDER',
            'ruleId', v_rule.rule_id,
            'message', 'Jump rule "' || v_rule.rule_id || '" must jump strictly forward to a later section'
          )
        );
      end if;

    elsif v_action_type = 'finish' then
      v_after_id := v_rule.action ->> 'after';
      if v_after_id is null or not exists (
        select 1
        from public.form_items as fi
        where fi.form_id = p_form.id
          and fi.item_id = v_after_id
          and fi.type = 'section'
      ) then
        v_issues := v_issues || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'code', 'RULE_MISSING_TARGET',
            'ruleId', v_rule.rule_id,
            'message', 'Finish rule "' || v_rule.rule_id || '" must reference an existing section item'
          )
        );
      end if;

    else
      v_issues := v_issues || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'code', 'RULE_INVALID_ACTION',
          'ruleId', v_rule.rule_id,
          'message', 'Logic rule "' || v_rule.rule_id || '" has an unsupported action type'
        )
      );
    end if;
  end loop;

  -- 5. Detect circular `show` dependencies (including self-references and section-contained questions)
  with recursive
    item_sections as (
      select
        fi.item_id,
        (
          select s.item_id
          from public.form_items as s
          where s.form_id = p_form.id
            and s.type = 'section'
            and s.sort_order < fi.sort_order
          order by s.sort_order desc, s.item_id desc
          limit 1
        ) as section_id
      from public.form_items as fi
      where fi.form_id = p_form.id
        and fi.type not in ('section', 'page_break')
    ),
    rule_checks as (
      select
        r.action ->> 'target' as target_id,
        case
          when pg_catalog.jsonb_typeof(c.elem) = 'object' and c.elem ? 'checks' then sub.elem ->> 'field'
          else c.elem ->> 'field'
        end as source_id
      from public.form_logic_rules as r
      cross join lateral pg_catalog.jsonb_array_elements(
        case
          when pg_catalog.jsonb_typeof(r.condition -> 'checks') = 'array' then r.condition -> 'checks'
          else '[]'::jsonb
        end
      ) as c(elem)
      left join lateral pg_catalog.jsonb_array_elements(
        case
          when pg_catalog.jsonb_typeof(c.elem) = 'object'
            and pg_catalog.jsonb_typeof(c.elem -> 'checks') = 'array'
          then c.elem -> 'checks'
          else '[]'::jsonb
        end
      ) as sub(elem) on (pg_catalog.jsonb_typeof(c.elem) = 'object' and c.elem ? 'checks')
      where r.form_id = p_form.id
        and r.enabled = true
        and r.action ->> 'type' = 'show'
        and r.action ->> 'target' is not null
    ),
    edges as (
      -- Direct question -> target edges
      select distinct rc.source_id as src, rc.target_id as dst
      from rule_checks as rc
      where rc.source_id is not null and rc.target_id is not null
      union
      -- Section -> contained question edges (showing a section controls its questions)
      select distinct isec.section_id as src, isec.item_id as dst
      from item_sections as isec
      where isec.section_id is not null
    ),
    walk(start_node, current_node, visited, found_cycle) as (
      select e.src, e.dst, array[e.src], (e.src = e.dst)
      from edges as e
      union all
      select
        w.start_node,
        e.dst,
        w.visited || w.current_node,
        (e.dst = w.start_node)
      from walk as w
      join edges as e on e.src = w.current_node
      where not w.found_cycle
        and not (w.current_node = any(w.visited))
    )
  select exists (select 1 from walk where found_cycle)
  into v_has_cycle;

  if v_has_cycle then
    v_issues := v_issues || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'code', 'RULE_CIRCULAR_SHOW',
        'message', 'Show logic rules contain a circular dependency cycle'
      )
    );
  end if;

  return v_issues;
end;
$$;

revoke all on function public.validate_form_for_publish(public.forms) from public;
revoke all on function public.validate_form_for_publish(public.forms) from anon;
revoke all on function public.validate_form_for_publish(public.forms) from authenticated;

-- ---------------------------------------------------------------------------
-- 1. Updated public.get_form_definition (overlays draft_settings on live row)
-- ---------------------------------------------------------------------------
create or replace function public.get_form_definition(p_form_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_form public.forms%rowtype;
  v_draft jsonb;
  v_merged_extra jsonb;
  v_items jsonb;
  v_logic_rules jsonb;
  v_response_statuses jsonb;
  v_settings jsonb;
  v_title text;
  v_description text;
begin
  v_caller_role := coalesce(
    nullif(pg_catalog.current_setting('role', true), 'none'),
    session_user
  );

  if v_caller_role not in ('postgres', 'service_role') and not public.is_admin() then
    raise exception 'Admin access required to read form definition'
      using errcode = '42501';
  end if;

  if p_form_id is null then
    return null;
  end if;

  select f.*
  into v_form
  from public.forms as f
  where f.id = p_form_id;

  if not found then
    return null;
  end if;

  v_draft := coalesce(v_form.draft_settings, '{}'::jsonb);
  v_merged_extra := coalesce(v_form.settings, '{}'::jsonb) || v_draft;

  v_title := case
    when v_draft ? 'title' then v_draft ->> 'title'
    else v_form.title
  end;

  v_description := case
    when v_draft ? 'description' then v_draft ->> 'description'
    else v_form.description
  end;

  select coalesce(
    pg_catalog.jsonb_agg(
      (
        pg_catalog.jsonb_build_object(
          'id', fi.item_id,
          'key', fi.key,
          'type', fi.type,
          'order', fi.sort_order,
          'label', fi.label,
          'config', fi.config
        )
        || case
          when fi.help_text is not null then
            pg_catalog.jsonb_build_object('helpText', fi.help_text)
          else '{}'::jsonb
        end
        || case
          when fi.type not in ('section', 'page_break') then
            pg_catalog.jsonb_build_object(
              'required', fi.required,
              'excludeFromSavedProgress', fi.exclude_from_saved_progress
            )
          else '{}'::jsonb
        end
        || case
          when fi.type in ('select', 'radio', 'multiselect') then
            pg_catalog.jsonb_build_object(
              'options',
              coalesce(
                (
                  select pg_catalog.jsonb_agg(
                    pg_catalog.jsonb_build_object(
                      'id', o.option_id,
                      'label', o.label,
                      'order', o.sort_order
                    )
                    order by o.sort_order asc, o.option_id asc
                  )
                  from public.form_item_options as o
                  where o.form_id = fi.form_id
                    and o.item_id = fi.item_id
                ),
                '[]'::jsonb
              )
            )
          else '{}'::jsonb
        end
      )
      order by fi.sort_order asc, fi.item_id asc
    ),
    '[]'::jsonb
  )
  into v_items
  from public.form_items as fi
  where fi.form_id = v_form.id;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', r.rule_id,
        'order', r.sort_order,
        'enabled', r.enabled,
        'when', r.condition,
        'action', r.action
      )
      order by r.sort_order asc, r.rule_id asc
    ),
    '[]'::jsonb
  )
  into v_logic_rules
  from public.form_logic_rules as r
  where r.form_id = v_form.id;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', s.status_id,
        'label', s.label,
        'color', s.color,
        'order', s.sort_order,
        'isDefault', s.is_default
      )
      order by s.sort_order asc, s.status_id asc
    ),
    '[]'::jsonb
  )
  into v_response_statuses
  from public.form_response_statuses as s
  where s.form_id = v_form.id;

  v_settings := pg_catalog.jsonb_build_object(
    'slug', case when v_draft ? 'slug' then v_draft ->> 'slug' else v_form.slug end,
    'status', case when v_draft ? 'status' then v_draft ->> 'status' else v_form.status end,
    'visibility', case when v_draft ? 'visibility' then v_draft ->> 'visibility' else v_form.visibility end,
    'opensAt', case when v_draft ? 'opensAt' then v_draft -> 'opensAt' else pg_catalog.to_jsonb(v_form.opens_at) end,
    'closesAt', case when v_draft ? 'closesAt' then v_draft -> 'closesAt' else pg_catalog.to_jsonb(v_form.closes_at) end,
    'capacity', case when v_draft ? 'capacity' then v_draft -> 'capacity' else pg_catalog.to_jsonb(v_form.capacity) end,
    'allowMultipleResponses', coalesce((v_merged_extra ->> 'allowMultipleResponses')::boolean, false),
    'successMessage', coalesce(v_merged_extra ->> 'successMessage', 'Thank you for your response.'),
    'redirectUrl', v_merged_extra ->> 'redirectUrl',
    'dataCollectionNotice', v_merged_extra ->> 'dataCollectionNotice',
    'uploadDefaults', coalesce(
      v_merged_extra -> 'uploadDefaults',
      '{"allowedMimeTypes":["application/pdf","image/jpeg","image/png","image/webp"],"maxFileSizeBytes":5242880,"maxFilesPerField":1}'::jsonb
    ),
    'fileRetention', coalesce(
      v_merged_extra -> 'fileRetention',
      '{"mode":"after_close","days":90}'::jsonb
    )
  );

  return pg_catalog.jsonb_build_object(
    'id', v_form.id,
    'title', v_title,
    'description', v_description,
    'revision', v_form.revision,
    'publishedVersion', v_form.published_version,
    'hasUnpublishedChanges', v_form.has_unpublished_changes,
    'settings', v_settings,
    'items', v_items,
    'logicRules', v_logic_rules,
    'responseStatuses', v_response_statuses,
    'createdAt', v_form.created_at,
    'updatedAt', v_form.updated_at
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Updated public.save_form_definition (writes draft_settings ONLY — zero live mutation)
-- ---------------------------------------------------------------------------
create or replace function public.save_form_definition(
  p_form_id uuid,
  p_expected_revision integer,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_form public.forms%rowtype;
  v_settings_in jsonb;
  v_next_draft jsonb;
  v_new_revision integer;
  v_updated_at timestamp with time zone;
  v_item jsonb;
  v_item_idx integer;
  v_item_id text;
  v_option jsonb;
  v_option_idx integer;
  v_option_id text;
  v_rule jsonb;
  v_rule_idx integer;
  v_status_row jsonb;
  v_status_idx integer;
begin
  v_caller_role := coalesce(
    nullif(pg_catalog.current_setting('role', true), 'none'),
    session_user
  );

  if v_caller_role not in ('postgres', 'service_role') and not public.is_admin() then
    raise exception 'Admin access required to save form definition'
      using errcode = '42501';
  end if;

  if p_form_id is null
    or p_expected_revision is null
    or p_expected_revision < 1
    or p_payload is null
    or pg_catalog.jsonb_typeof(p_payload) <> 'object'
  then
    raise exception 'Invalid save_form_definition arguments'
      using errcode = '22023';
  end if;

  -- Lock the form row to serialize concurrent edits cleanly.
  select f.*
  into v_form
  from public.forms as f
  where f.id = p_form_id
  for update;

  if not found then
    raise exception 'Form not found'
      using errcode = 'P0002';
  end if;

  -- Reject stale revisions without mutating any table.
  if v_form.revision <> p_expected_revision then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'error', 'STALE_REVISION',
      'currentRevision', v_form.revision
    );
  end if;

  v_settings_in := coalesce(p_payload -> 'settings', '{}'::jsonb);
  if pg_catalog.jsonb_typeof(v_settings_in) <> 'object' then
    raise exception 'Form settings must be a JSON object'
      using errcode = '22023';
  end if;

  -- Merge all incoming draft metadata/settings strictly into draft_settings.
  -- Live columns (slug, status, visibility, opens_at, closes_at, capacity,
  -- title, description, settings) remain untouched until publish_form runs.
  v_next_draft := coalesce(v_form.draft_settings, '{}'::jsonb) || v_settings_in;

  if p_payload ? 'title' then
    v_next_draft := v_next_draft || pg_catalog.jsonb_build_object('title', p_payload -> 'title');
  end if;

  if p_payload ? 'description' then
    v_next_draft := v_next_draft || pg_catalog.jsonb_build_object('description', p_payload -> 'description');
  end if;

  if v_settings_in ? 'slug' and pg_catalog.jsonb_typeof(v_settings_in -> 'slug') = 'string' then
    v_next_draft := v_next_draft || pg_catalog.jsonb_build_object(
      'slug',
      pg_catalog.lower(pg_catalog.btrim(v_settings_in ->> 'slug'))
    );
  end if;

  update public.forms
  set
    draft_settings = v_next_draft,
    revision = v_form.revision + 1,
    has_unpublished_changes = (v_form.published_version is not null)
  where id = p_form_id
  returning revision, updated_at
  into v_new_revision, v_updated_at;

  -- Sync draft items and choice options atomically, preserving stable IDs.
  if p_payload ? 'items' then
    if pg_catalog.jsonb_typeof(p_payload -> 'items') <> 'array' then
      raise exception 'Form items must be a JSON array'
        using errcode = '22023';
    end if;

    delete from public.form_items
    where form_id = p_form_id;

    v_item_idx := 0;
    for v_item in
      select value from pg_catalog.jsonb_array_elements(p_payload -> 'items')
    loop
      if pg_catalog.jsonb_typeof(v_item) <> 'object' then
        raise exception 'Each form item must be a JSON object'
          using errcode = '22023';
      end if;

      v_item_id := v_item ->> 'id';
      insert into public.form_items (
        form_id,
        item_id,
        type,
        key,
        label,
        help_text,
        required,
        exclude_from_saved_progress,
        sort_order,
        config
      )
      values (
        p_form_id,
        v_item_id,
        v_item ->> 'type',
        v_item ->> 'key',
        v_item ->> 'label',
        v_item ->> 'helpText',
        coalesce((v_item ->> 'required')::boolean, false),
        coalesce((v_item ->> 'excludeFromSavedProgress')::boolean, false),
        coalesce((v_item ->> 'order')::integer, v_item_idx),
        coalesce(v_item -> 'config', '{}'::jsonb)
      );

      if v_item ? 'options' then
        if pg_catalog.jsonb_typeof(v_item -> 'options') <> 'array' then
          raise exception 'Item options must be a JSON array'
            using errcode = '22023';
        end if;

        v_option_idx := 0;
        for v_option in
          select value from pg_catalog.jsonb_array_elements(v_item -> 'options')
        loop
          if pg_catalog.jsonb_typeof(v_option) <> 'object' then
            raise exception 'Each item option must be a JSON object'
              using errcode = '22023';
          end if;

          v_option_id := v_option ->> 'id';
          if v_option_id is not null and v_option_id like 'other:%' then
            raise exception 'Option ID must not start with other:'
              using errcode = '22023';
          end if;

          insert into public.form_item_options (
            form_id,
            item_id,
            option_id,
            label,
            sort_order
          )
          values (
            p_form_id,
            v_item_id,
            v_option_id,
            v_option ->> 'label',
            coalesce((v_option ->> 'order')::integer, v_option_idx)
          );

          v_option_idx := v_option_idx + 1;
        end loop;
      end if;

      v_item_idx := v_item_idx + 1;
    end loop;
  end if;

  -- Sync draft logic rules atomically.
  if p_payload ? 'logicRules' then
    if pg_catalog.jsonb_typeof(p_payload -> 'logicRules') <> 'array' then
      raise exception 'Form logicRules must be a JSON array'
        using errcode = '22023';
    end if;

    delete from public.form_logic_rules
    where form_id = p_form_id;

    v_rule_idx := 0;
    for v_rule in
      select value from pg_catalog.jsonb_array_elements(p_payload -> 'logicRules')
    loop
      if pg_catalog.jsonb_typeof(v_rule) <> 'object' then
        raise exception 'Each logic rule must be a JSON object'
          using errcode = '22023';
      end if;

      insert into public.form_logic_rules (
        form_id,
        rule_id,
        sort_order,
        enabled,
        condition,
        action
      )
      values (
        p_form_id,
        v_rule ->> 'id',
        coalesce((v_rule ->> 'order')::integer, v_rule_idx),
        coalesce((v_rule ->> 'enabled')::boolean, true),
        v_rule -> 'when',
        v_rule -> 'action'
      );

      v_rule_idx := v_rule_idx + 1;
    end loop;
  end if;

  -- Sync custom CRM response statuses atomically.
  if p_payload ? 'responseStatuses' then
    if pg_catalog.jsonb_typeof(p_payload -> 'responseStatuses') <> 'array' then
      raise exception 'Form responseStatuses must be a JSON array'
        using errcode = '22023';
    end if;

    delete from public.form_response_statuses
    where form_id = p_form_id;

    v_status_idx := 0;
    for v_status_row in
      select value from pg_catalog.jsonb_array_elements(p_payload -> 'responseStatuses')
    loop
      if pg_catalog.jsonb_typeof(v_status_row) <> 'object' then
        raise exception 'Each response status must be a JSON object'
          using errcode = '22023';
      end if;

      insert into public.form_response_statuses (
        form_id,
        status_id,
        label,
        color,
        sort_order,
        is_default
      )
      values (
        p_form_id,
        v_status_row ->> 'id',
        v_status_row ->> 'label',
        coalesce(nullif(v_status_row ->> 'color', ''), '#6b5cfa'),
        coalesce((v_status_row ->> 'order')::integer, v_status_idx),
        coalesce((v_status_row ->> 'isDefault')::boolean, false)
      );

      v_status_idx := v_status_idx + 1;
    end loop;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'revision', v_new_revision,
    'updatedAt', v_updated_at
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Updated public.publish_form (validates draft, promotes draft_settings -> live)
-- ---------------------------------------------------------------------------
create or replace function public.publish_form(p_form_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_form public.forms%rowtype;
  v_issues jsonb;
  v_draft jsonb;
  v_title text;
  v_description text;
  v_new_slug text;
  v_new_status text;
  v_next_status text;
  v_new_visibility text;
  v_opens_at timestamp with time zone;
  v_closes_at timestamp with time zone;
  v_capacity integer;
  v_live_settings jsonb;
  v_items jsonb;
  v_logic_rules jsonb;
  v_snapshot jsonb;
  v_new_version integer;
  v_new_revision integer;
  v_published_at timestamp with time zone;
begin
  v_caller_role := coalesce(
    nullif(pg_catalog.current_setting('role', true), 'none'),
    session_user
  );

  if v_caller_role not in ('postgres', 'service_role') and not public.is_admin() then
    raise exception 'Admin access required to publish form'
      using errcode = '42501';
  end if;

  if p_form_id is null then
    raise exception 'Form ID is required'
      using errcode = '22023';
  end if;

  select f.*
  into v_form
  from public.forms as f
  where f.id = p_form_id
  for update;

  if not found then
    raise exception 'Form not found'
      using errcode = 'P0002';
  end if;

  -- Validate complete draft before touching live columns or creating a version.
  v_issues := public.validate_form_for_publish(v_form);
  if pg_catalog.jsonb_array_length(v_issues) > 0 then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'error', 'INVALID_FORM',
      'issues', v_issues
    );
  end if;

  v_draft := coalesce(v_form.draft_settings, '{}'::jsonb);

  v_title := case
    when v_draft ? 'title' then v_draft ->> 'title'
    else v_form.title
  end;

  v_description := case
    when v_draft ? 'description' then v_draft ->> 'description'
    else v_form.description
  end;

  v_new_slug := case
    when v_draft ? 'slug' then pg_catalog.lower(pg_catalog.btrim(v_draft ->> 'slug'))
    else v_form.slug
  end;

  v_new_status := case
    when v_draft ? 'status' then v_draft ->> 'status'
    else v_form.status
  end;

  v_next_status := case
    when v_new_status = 'draft' then 'published'
    else v_new_status
  end;

  v_new_visibility := case
    when v_draft ? 'visibility' then v_draft ->> 'visibility'
    else v_form.visibility
  end;

  v_opens_at := case
    when v_draft ? 'opensAt' then nullif(pg_catalog.btrim(coalesce(v_draft ->> 'opensAt', '')), '')::timestamp with time zone
    else v_form.opens_at
  end;

  v_closes_at := case
    when v_draft ? 'closesAt' then nullif(pg_catalog.btrim(coalesce(v_draft ->> 'closesAt', '')), '')::timestamp with time zone
    else v_form.closes_at
  end;

  v_capacity := case
    when v_draft ? 'capacity' then nullif(pg_catalog.btrim(coalesce(v_draft ->> 'capacity', '')), '')::integer
    else v_form.capacity
  end;

  v_live_settings := coalesce(v_form.settings, '{}'::jsonb) || (
    v_draft
      - 'title'
      - 'description'
      - 'slug'
      - 'status'
      - 'visibility'
      - 'opensAt'
      - 'closesAt'
      - 'capacity'
  );

  -- Record old slug in form_previous_slugs only when renaming an already-published form.
  if v_new_slug <> v_form.slug then
    delete from public.form_previous_slugs
    where slug = v_new_slug
      and form_id = p_form_id;

    if v_form.published_version is not null then
      insert into public.form_previous_slugs (slug, form_id)
      values (v_form.slug, p_form_id)
      on conflict (slug) do nothing;
    end if;
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      (
        pg_catalog.jsonb_build_object(
          'id', fi.item_id,
          'key', fi.key,
          'type', fi.type,
          'order', fi.sort_order,
          'label', fi.label,
          'config', fi.config
        )
        || case
          when fi.help_text is not null then
            pg_catalog.jsonb_build_object('helpText', fi.help_text)
          else '{}'::jsonb
        end
        || case
          when fi.type not in ('section', 'page_break') then
            pg_catalog.jsonb_build_object(
              'required', fi.required,
              'excludeFromSavedProgress', fi.exclude_from_saved_progress
            )
          else '{}'::jsonb
        end
        || case
          when fi.type in ('select', 'radio', 'multiselect') then
            pg_catalog.jsonb_build_object(
              'options',
              coalesce(
                (
                  select pg_catalog.jsonb_agg(
                    pg_catalog.jsonb_build_object(
                      'id', o.option_id,
                      'label', o.label,
                      'order', o.sort_order
                    )
                    order by o.sort_order asc, o.option_id asc
                  )
                  from public.form_item_options as o
                  where o.form_id = fi.form_id
                    and o.item_id = fi.item_id
                ),
                '[]'::jsonb
              )
            )
          else '{}'::jsonb
        end
      )
      order by fi.sort_order asc, fi.item_id asc
    ),
    '[]'::jsonb
  )
  into v_items
  from public.form_items as fi
  where fi.form_id = v_form.id;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', r.rule_id,
        'when', r.condition,
        'action', r.action
      )
      order by r.sort_order asc, r.rule_id asc
    ),
    '[]'::jsonb
  )
  into v_logic_rules
  from public.form_logic_rules as r
  where r.form_id = v_form.id
    and r.enabled = true;

  v_snapshot := pg_catalog.jsonb_build_object(
    'title', v_title,
    'description', v_description,
    'allowMultipleResponses', coalesce((v_live_settings ->> 'allowMultipleResponses')::boolean, false),
    'successMessage', coalesce(v_live_settings ->> 'successMessage', 'Thank you for your response.'),
    'redirectUrl', v_live_settings ->> 'redirectUrl',
    'dataCollectionNotice', v_live_settings ->> 'dataCollectionNotice',
    'items', v_items,
    'logicRules', v_logic_rules
  );

  v_new_version := coalesce(v_form.published_version, 0) + 1;

  insert into public.form_versions (
    form_id,
    version,
    snapshot,
    published_by
  )
  values (
    p_form_id,
    v_new_version,
    v_snapshot,
    auth.uid()
  )
  returning published_at
  into v_published_at;

  update public.forms
  set
    slug = v_new_slug,
    title = v_title,
    description = v_description,
    status = v_next_status,
    visibility = v_new_visibility,
    opens_at = v_opens_at,
    closes_at = v_closes_at,
    capacity = v_capacity,
    settings = v_live_settings,
    draft_settings = '{}'::jsonb,
    published_version = v_new_version,
    has_unpublished_changes = false,
    revision = v_form.revision + 1
  where id = p_form_id
  returning revision
  into v_new_revision;

  perform public.log_audit_event(
    'form.published',
    'form',
    p_form_id::text,
    'Published version ' || v_new_version::text,
    pg_catalog.jsonb_build_object(
      'slug', v_new_slug,
      'version', v_new_version,
      'revision', v_new_revision
    )
  );

  if v_form.status <> 'closed' and v_next_status = 'closed' then
    perform public.log_audit_event(
      'form.closed',
      'form',
      p_form_id::text,
      'Closed form ' || v_title,
      pg_catalog.jsonb_build_object(
        'slug', v_new_slug,
        'revision', v_new_revision
      )
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'formId', p_form_id,
    'version', v_new_version,
    'revision', v_new_revision,
    'publishedAt', v_published_at
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. New public.close_form (Admin / service_role — immediate close without publishing draft)
-- ---------------------------------------------------------------------------
create or replace function public.close_form(p_form_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_form public.forms%rowtype;
  v_new_revision integer;
  v_updated_at timestamp with time zone;
begin
  v_caller_role := coalesce(
    nullif(pg_catalog.current_setting('role', true), 'none'),
    session_user
  );

  if v_caller_role not in ('postgres', 'service_role') and not public.is_admin() then
    raise exception 'Admin access required to close form'
      using errcode = '42501';
  end if;

  if p_form_id is null then
    raise exception 'Form ID is required'
      using errcode = '22023';
  end if;

  select f.*
  into v_form
  from public.forms as f
  where f.id = p_form_id
  for update;

  if not found then
    raise exception 'Form not found'
      using errcode = 'P0002';
  end if;

  if v_form.status = 'closed' then
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'formId', p_form_id,
      'status', 'closed',
      'revision', v_form.revision,
      'updatedAt', v_form.updated_at
    );
  end if;

  update public.forms
  set
    status = 'closed',
    draft_settings = coalesce(v_form.draft_settings, '{}'::jsonb) || '{"status":"closed"}'::jsonb,
    revision = v_form.revision + 1
  where id = p_form_id
  returning revision, updated_at
  into v_new_revision, v_updated_at;

  perform public.log_audit_event(
    'form.closed',
    'form',
    p_form_id::text,
    'Closed form ' || v_form.title,
    pg_catalog.jsonb_build_object(
      'slug', v_form.slug,
      'revision', v_new_revision
    )
  );

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'formId', p_form_id,
    'status', 'closed',
    'revision', v_new_revision,
    'updatedAt', v_updated_at
  );
end;
$$;

comment on function public.close_form(uuid) is
  'Immediately closes a form for new submissions without publishing unfinished draft edits, and records a form.closed audit event.';

revoke all on function public.close_form(uuid) from public;
revoke all on function public.close_form(uuid) from anon;
grant execute on function public.close_form(uuid) to authenticated;
grant execute on function public.close_form(uuid) to service_role;
