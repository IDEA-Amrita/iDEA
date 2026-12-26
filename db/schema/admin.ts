import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { anonRole, authenticatedRole, authUsers } from "drizzle-orm/supabase";

/**
 * Append-only audit log for administrative actions (form publish/close/delete,
 * response deletions, status changes, exports, file deletions and retention
 * changes, and site settings updates). Respondent answers are never recorded.
 */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    actorEmail: text("actor_email"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    summary: text("summary"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "audit_logs_action_not_empty",
      sql`length(btrim(${table.action})) > 0`,
    ),
    check(
      "audit_logs_entity_type_not_empty",
      sql`length(btrim(${table.entityType})) > 0`,
    ),
    check(
      "audit_logs_metadata_is_object",
      sql`jsonb_typeof(${table.metadata}) = 'object'`,
    ),
    index("audit_logs_created_at_idx").on(table.createdAt.desc()),
    index("audit_logs_entity_idx").on(table.entityType, table.entityId),
    index("audit_logs_action_created_at_idx").on(
      table.action,
      table.createdAt.desc(),
    ),
    index("audit_logs_actor_id_idx").on(table.actorId, table.createdAt.desc()),
    pgPolicy("admins can read audit logs", {
      for: "select",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can insert audit logs", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`(select public.is_admin()) and (${table.actorId} is null or ${table.actorId} = (select auth.uid()))`,
    }),
  ],
);

/**
 * Key-value site configuration. Entries are private (admin-only) by default
 * and exposed to public visitors only when `is_public` is explicitly true.
 * Secrets must never be stored in this table.
 */
export const siteSettings = pgTable(
  "site_settings",
  {
    key: text("key").primaryKey(),
    value: jsonb("value").$type<unknown>().notNull(),
    description: text("description"),
    isPublic: boolean("is_public").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedBy: uuid("updated_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    check(
      "site_settings_key_format",
      sql`${table.key} ~ '^[a-z][a-z0-9_.-]{0,63}$'`,
    ),
    index("site_settings_updated_by_idx").on(table.updatedBy),
    pgPolicy("anon can read public site settings", {
      for: "select",
      to: anonRole,
      using: sql`${table.isPublic}`,
    }),
    pgPolicy("authenticated can read public settings and admins read all", {
      for: "select",
      to: authenticatedRole,
      using: sql`${table.isPublic} or (select public.is_admin())`,
    }),
    pgPolicy("admins can insert site settings", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can update site settings", {
      for: "update",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
      withCheck: sql`(select public.is_admin())`,
    }),
    pgPolicy("admins can delete site settings", {
      for: "delete",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
  ],
);

export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;
export type SiteSetting = typeof siteSettings.$inferSelect;
export type NewSiteSetting = typeof siteSettings.$inferInsert;
