import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { anonRole, authenticatedRole } from "drizzle-orm/supabase";

/**
 * Scheduled website announcements.
 * Public visitors can read only active announcements.
 * Administrators can manage all announcements.
 */
export const announcements = pgTable(
  "announcements",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    title: text("title").notNull(),

    message: text("message").notNull(),

    ctaLabel: text("cta_label"),

    link: text("link"),

    startsAt: timestamp("starts_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),

    expiresAt: timestamp("expires_at", {
      withTimezone: true,
    }),

    scope: text("scope")
      .array()
      .notNull()
      .default(sql`ARRAY['all']::text[]`),

    priority: integer("priority").notNull().default(0),

    enabled: boolean("enabled").notNull().default(false),

    dismissible: boolean("dismissible").notNull().default(true),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // Database constraints

    check(
      "announcements_title_not_empty",
      sql`length(btrim(${table.title})) > 0`,
    ),

    check(
      "announcements_message_not_empty",
      sql`length(btrim(${table.message})) > 0`,
    ),

    check(
      "announcements_window_valid",
      sql`${table.expiresAt} is null
          or ${table.expiresAt} > ${table.startsAt}`,
    ),

    check("announcements_priority_non_negative", sql`${table.priority} >= 0`),

    check(
      "announcements_scope_not_empty",
      sql`cardinality(${table.scope}) > 0`,
    ),

    check(
      "announcements_scope_valid",
      sql`array_position(${table.scope}, null) is null
          and (
            ${table.scope} = ARRAY['all']::text[]
            or ${table.scope} <@ ARRAY[
              'home', 'about', 'team', 'alumni',
              'events', 'projects', 'resources'
            ]::text[]
          )`,
    ),

    check(
      "announcements_cta_valid",
      sql`(
            ${table.ctaLabel} is null
            and ${table.link} is null
          ) or (
            ${table.ctaLabel} is not null
            and length(btrim(${table.ctaLabel})) > 0
            and ${table.link} is not null
            and ${table.link} ~* '^https?://[^[:space:]]+$'
          )`,
    ),

    // Index

    index("announcements_visibility_idx").on(
      table.enabled,
      table.priority.desc(),
      table.startsAt,
    ),

    // Row-level security policies

    pgPolicy("anon can read active announcements", {
      for: "select",
      to: anonRole,
      using: sql`
        ${table.enabled} = true
        and ${table.startsAt} <= now()
        and (
          ${table.expiresAt} is null
          or ${table.expiresAt} > now()
        )
      `,
    }),

    pgPolicy(
      "authenticated can read active announcements and admins read all",
      {
        for: "select",
        to: authenticatedRole,
        using: sql`
          (
            ${table.enabled} = true
            and ${table.startsAt} <= now()
            and (
              ${table.expiresAt} is null
              or ${table.expiresAt} > now()
            )
          )
          or (select public.is_admin())
        `,
      },
    ),

    pgPolicy("admins can insert announcements", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`(select public.is_admin())`,
    }),

    pgPolicy("admins can update announcements", {
      for: "update",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
      withCheck: sql`(select public.is_admin())`,
    }),

    pgPolicy("admins can delete announcements", {
      for: "delete",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
  ],
);

export type AnnouncementRow = typeof announcements.$inferSelect;

export type NewAnnouncementRow = typeof announcements.$inferInsert;
