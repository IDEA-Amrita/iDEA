import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { anonRole, authenticatedRole, authUsers } from "drizzle-orm/supabase";

/**
 * Core form definitions. Holds metadata, lifecycle status, public/unlisted
 * visibility, schedule/capacity bounds, JSONB settings, optimistic-concurrency
 * revision counter, and latest published version pointer.
 *
 * Public visitors can list only published/scheduled/closed forms with
 * `visibility = 'public'` and a published version; unlisted forms and full
 * published snapshots are served via `get_public_form_definition(slug)`.
 */
export const forms = pgTable(
  "forms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    description: text("description"),
    status: text("status").notNull().default("draft"),
    visibility: text("visibility").notNull().default("public"),
    opensAt: timestamp("opens_at", { withTimezone: true }),
    closesAt: timestamp("closes_at", { withTimezone: true }),
    capacity: integer("capacity"),
    settings: jsonb("settings")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    draftSettings: jsonb("draft_settings")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    revision: integer("revision").notNull().default(1),
    publishedVersion: integer("published_version"),
    hasUnpublishedChanges: boolean("has_unpublished_changes")
      .notNull()
      .default(false),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    updatedBy: uuid("updated_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "forms_slug_format",
      sql`${table.slug} ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and length(${table.slug}) <= 100`,
    ),
    check("forms_title_not_empty", sql`length(btrim(${table.title})) > 0`),
    check(
      "forms_status_valid",
      sql`${table.status} in ('draft', 'scheduled', 'published', 'closed')`,
    ),
    check(
      "forms_visibility_valid",
      sql`${table.visibility} in ('public', 'unlisted')`,
    ),
    check(
      "forms_window_valid",
      sql`${table.opensAt} is null or ${table.closesAt} is null or ${table.closesAt} > ${table.opensAt}`,
    ),
    check(
      "forms_capacity_positive",
      sql`${table.capacity} is null or ${table.capacity} > 0`,
    ),
    check(
      "forms_settings_is_object",
      sql`jsonb_typeof(${table.settings}) = 'object'`,
    ),
    check(
      "forms_draft_settings_is_object",
      sql`jsonb_typeof(${table.draftSettings}) = 'object'`,
    ),
    check("forms_revision_positive", sql`${table.revision} >= 1`),
    check(
      "forms_published_version_positive",
      sql`${table.publishedVersion} is null or ${table.publishedVersion} >= 1`,
    ),
    index("forms_public_directory_idx").on(
      table.status,
      table.visibility,
      table.updatedAt.desc(),
    ),
    index("forms_created_by_idx").on(table.createdBy),
    index("forms_updated_by_idx").on(table.updatedBy),
    pgPolicy("anon can list public live forms", {
      for: "select",
      to: anonRole,
      using: sql`${table.visibility} = 'public' and ${table.status} <> 'draft' and ${table.publishedVersion} is not null`,
    }),
    pgPolicy("authenticated can list public live forms and admins read all", {
      for: "select",
      to: authenticatedRole,
      using: sql`(${table.visibility} = 'public' and ${table.status} <> 'draft' and ${table.publishedVersion} is not null) or (select public.is_admin())`,
    }),
    pgPolicy("admins can insert forms", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can update forms", {
      for: "update",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can delete forms", {
      for: "delete",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
  ],
);

/**
 * Draft form fields and layout items (sections and page breaks).
 * Admin-only: public visitors never read draft items directly; they read
 * immutable published snapshots in `form_versions` via RPC.
 */
export const formItems = pgTable(
  "form_items",
  {
    formId: uuid("form_id")
      .notNull()
      .references(() => forms.id, { onDelete: "cascade" }),
    itemId: text("item_id").notNull(),
    type: text("type").notNull(),
    key: text("key").notNull(),
    label: text("label").notNull(),
    helpText: text("help_text"),
    required: boolean("required").notNull().default(false),
    excludeFromSavedProgress: boolean("exclude_from_saved_progress")
      .notNull()
      .default(false),
    sortOrder: integer("sort_order").notNull(),
    config: jsonb("config")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
  },
  (table) => [
    primaryKey({
      name: "form_items_pkey",
      columns: [table.formId, table.itemId],
    }),
    unique("form_items_form_id_key_unique").on(table.formId, table.key),
    check(
      "form_items_item_id_not_empty",
      sql`length(btrim(${table.itemId})) > 0`,
    ),
    check(
      "form_items_type_valid",
      sql`${table.type} in ('text', 'email', 'phone', 'number', 'textarea', 'select', 'radio', 'multiselect', 'checkbox', 'date', 'time', 'rating', 'file', 'section', 'page_break')`,
    ),
    check("form_items_key_not_empty", sql`length(btrim(${table.key})) > 0`),
    check("form_items_label_not_empty", sql`length(btrim(${table.label})) > 0`),
    check("form_items_sort_order_non_negative", sql`${table.sortOrder} >= 0`),
    check(
      "form_items_config_is_object",
      sql`jsonb_typeof(${table.config}) = 'object'`,
    ),
    index("form_items_form_id_sort_order_idx").on(
      table.formId,
      table.sortOrder,
    ),
    pgPolicy("admins can read form items", {
      for: "select",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can insert form items", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can update form items", {
      for: "update",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can delete form items", {
      for: "delete",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
  ],
);

/**
 * Selectable options for choice draft items (`select`, `radio`, `multiselect`).
 * Answers and logic rules reference `option_id` so labels can be edited safely.
 */
export const formItemOptions = pgTable(
  "form_item_options",
  {
    formId: uuid("form_id").notNull(),
    itemId: text("item_id").notNull(),
    optionId: text("option_id").notNull(),
    label: text("label").notNull(),
    sortOrder: integer("sort_order").notNull(),
  },
  (table) => [
    primaryKey({
      name: "form_item_options_pkey",
      columns: [table.formId, table.itemId, table.optionId],
    }),
    foreignKey({
      name: "form_item_options_item_fk",
      columns: [table.formId, table.itemId],
      foreignColumns: [formItems.formId, formItems.itemId],
    }).onDelete("cascade"),
    check(
      "form_item_options_option_id_not_empty",
      sql`length(btrim(${table.optionId})) > 0`,
    ),
    check(
      "form_item_options_label_not_empty",
      sql`length(btrim(${table.label})) > 0`,
    ),
    check(
      "form_item_options_sort_order_non_negative",
      sql`${table.sortOrder} >= 0`,
    ),
    index("form_item_options_sort_order_idx").on(
      table.formId,
      table.itemId,
      table.sortOrder,
    ),
    pgPolicy("admins can read form item options", {
      for: "select",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can insert form item options", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can update form item options", {
      for: "update",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can delete form item options", {
      for: "delete",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
  ],
);

/**
 * Ordered declarative conditional logic rules attached to a form draft.
 * `condition` and `action` store the `when` and `action` shapes from
 * `src/features/forms/shared/logic.ts`.
 */
export const formLogicRules = pgTable(
  "form_logic_rules",
  {
    formId: uuid("form_id")
      .notNull()
      .references(() => forms.id, { onDelete: "cascade" }),
    ruleId: text("rule_id").notNull(),
    sortOrder: integer("sort_order").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    condition: jsonb("condition").$type<Record<string, unknown>>().notNull(),
    action: jsonb("action").$type<Record<string, unknown>>().notNull(),
  },
  (table) => [
    primaryKey({
      name: "form_logic_rules_pkey",
      columns: [table.formId, table.ruleId],
    }),
    check(
      "form_logic_rules_rule_id_not_empty",
      sql`length(btrim(${table.ruleId})) > 0`,
    ),
    check(
      "form_logic_rules_sort_order_non_negative",
      sql`${table.sortOrder} >= 0`,
    ),
    check(
      "form_logic_rules_condition_is_object",
      sql`jsonb_typeof(${table.condition}) = 'object'`,
    ),
    check(
      "form_logic_rules_action_is_object",
      sql`jsonb_typeof(${table.action}) = 'object'`,
    ),
    index("form_logic_rules_form_id_sort_order_idx").on(
      table.formId,
      table.sortOrder,
    ),
    pgPolicy("admins can read form logic rules", {
      for: "select",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can insert form logic rules", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can update form logic rules", {
      for: "update",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can delete form logic rules", {
      for: "delete",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
  ],
);

/**
 * Form-specific CRM review statuses (e.g. Submitted, Shortlisted, Accepted).
 * At most one status per form may be marked `is_default = true`.
 */
export const formResponseStatuses = pgTable(
  "form_response_statuses",
  {
    formId: uuid("form_id")
      .notNull()
      .references(() => forms.id, { onDelete: "cascade" }),
    statusId: text("status_id").notNull(),
    label: text("label").notNull(),
    color: text("color").notNull().default("#6b5cfa"),
    sortOrder: integer("sort_order").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
  },
  (table) => [
    primaryKey({
      name: "form_response_statuses_pkey",
      columns: [table.formId, table.statusId],
    }),
    unique("form_response_statuses_form_id_label_unique").on(
      table.formId,
      table.label,
    ),
    uniqueIndex("form_response_statuses_one_default_uidx")
      .on(table.formId)
      .where(sql`${table.isDefault} = true`),
    check(
      "form_response_statuses_status_id_not_empty",
      sql`length(btrim(${table.statusId})) > 0`,
    ),
    check(
      "form_response_statuses_label_not_empty",
      sql`length(btrim(${table.label})) > 0`,
    ),
    check(
      "form_response_statuses_color_not_empty",
      sql`length(btrim(${table.color})) > 0`,
    ),
    check(
      "form_response_statuses_sort_order_non_negative",
      sql`${table.sortOrder} >= 0`,
    ),
    index("form_response_statuses_form_id_sort_order_idx").on(
      table.formId,
      table.sortOrder,
    ),
    pgPolicy("admins can read form response statuses", {
      for: "select",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can insert form response statuses", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can update form response statuses", {
      for: "update",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can delete form response statuses", {
      for: "delete",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
  ],
);

/**
 * Immutable published snapshots of form definitions.
 * Every response binds to a specific `(form_id, version)` so later draft edits
 * or publishes never corrupt historical responses or in-progress sessions.
 */
export const formVersions = pgTable(
  "form_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    formId: uuid("form_id")
      .notNull()
      .references(() => forms.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    publishedBy: uuid("published_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    unique("form_versions_form_id_version_unique").on(
      table.formId,
      table.version,
    ),
    check("form_versions_version_positive", sql`${table.version} >= 1`),
    check(
      "form_versions_snapshot_is_object",
      sql`jsonb_typeof(${table.snapshot}) = 'object'`,
    ),
    index("form_versions_published_by_idx").on(table.publishedBy),
    pgPolicy("admins can read form versions", {
      for: "select",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can insert form versions", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`(select public.is_admin()) and (${table.publishedBy} is null or ${table.publishedBy} = (select auth.uid()))`,
    }),
  ],
);

/**
 * Earlier slugs retained when a form is renamed so old shared links continue
 * resolving to the same form via `get_public_form_definition(slug)`.
 */
export const formPreviousSlugs = pgTable(
  "form_previous_slugs",
  {
    slug: text("slug").primaryKey(),
    formId: uuid("form_id")
      .notNull()
      .references(() => forms.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "form_previous_slugs_slug_format",
      sql`${table.slug} ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and length(${table.slug}) <= 100`,
    ),
    index("form_previous_slugs_form_id_idx").on(table.formId),
    pgPolicy("admins can read previous slugs", {
      for: "select",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can insert previous slugs", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can delete previous slugs", {
      for: "delete",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
  ],
);

/**
 * Reusable form templates (definition + default settings/items/rules/statuses).
 * Admin-only.
 */
export const formTemplates = pgTable(
  "form_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    description: text("description"),
    category: text("category"),
    definition: jsonb("definition").$type<Record<string, unknown>>().notNull(),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    updatedBy: uuid("updated_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "form_templates_name_not_empty",
      sql`length(btrim(${table.name})) > 0`,
    ),
    check(
      "form_templates_definition_is_object",
      sql`jsonb_typeof(${table.definition}) = 'object'`,
    ),
    index("form_templates_category_idx").on(table.category),
    index("form_templates_created_by_idx").on(table.createdBy),
    index("form_templates_updated_by_idx").on(table.updatedBy),
    pgPolicy("admins can read form templates", {
      for: "select",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can insert form templates", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can update form templates", {
      for: "update",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can delete form templates", {
      for: "delete",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
  ],
);

export type FormRow = typeof forms.$inferSelect;
export type NewFormRow = typeof forms.$inferInsert;
export type FormItemRow = typeof formItems.$inferSelect;
export type NewFormItemRow = typeof formItems.$inferInsert;
export type FormItemOptionRow = typeof formItemOptions.$inferSelect;
export type NewFormItemOptionRow = typeof formItemOptions.$inferInsert;
export type FormLogicRuleRow = typeof formLogicRules.$inferSelect;
export type NewFormLogicRuleRow = typeof formLogicRules.$inferInsert;
export type FormResponseStatusRow = typeof formResponseStatuses.$inferSelect;
export type NewFormResponseStatusRow = typeof formResponseStatuses.$inferInsert;
export type FormVersionRow = typeof formVersions.$inferSelect;
export type NewFormVersionRow = typeof formVersions.$inferInsert;
export type FormPreviousSlugRow = typeof formPreviousSlugs.$inferSelect;
export type NewFormPreviousSlugRow = typeof formPreviousSlugs.$inferInsert;
export type FormTemplateRow = typeof formTemplates.$inferSelect;
export type NewFormTemplateRow = typeof formTemplates.$inferInsert;
