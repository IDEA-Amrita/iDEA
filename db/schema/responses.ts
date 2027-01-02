import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole } from "drizzle-orm/supabase";
import { forms, formVersions } from "./forms";

/**
 * One row per submitted form. See docs/contracts/responses.md.
 *
 * Admins can read the rows, and only database functions write them.
 */
export const formResponses = pgTable(
  "form_responses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    formId: uuid("form_id")
      .notNull()
      .references(() => forms.id, { onDelete: "cascade" }),
    /** The version that was answered. */
    formVersion: integer("form_version").notNull(),
    /** Made by the form page, so that sending twice stores one response. */
    submissionId: uuid("submission_id").notNull(),
    /** The short code shown to the respondent. */
    reference: text("reference").notNull().unique(),
    /** Visible answers only, by question ID. */
    answers: jsonb("answers").$type<Record<string, unknown>>().notNull(),
    /** No foreign key: saving a form deletes and re-creates its statuses. */
    statusId: text("status_id"),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    submittedAt: timestamp("submitted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // No cascade: a version that has responses cannot be deleted on its own.
    foreignKey({
      name: "form_responses_form_version_fkey",
      columns: [table.formId, table.formVersion],
      foreignColumns: [formVersions.formId, formVersions.version],
    }),
    unique("form_responses_form_id_submission_id_unique").on(
      table.formId,
      table.submissionId,
    ),
    check(
      "form_responses_reference_not_empty",
      sql`length(btrim(${table.reference})) > 0`,
    ),
    check(
      "form_responses_answers_is_object",
      sql`jsonb_typeof(${table.answers}) = 'object'`,
    ),
    // `nullsFirst` matches a plain "order by submitted_at desc".
    index("form_responses_form_id_submitted_at_idx").on(
      table.formId,
      table.submittedAt.desc().nullsFirst(),
      table.id,
    ),
    pgPolicy("admins can read form responses", {
      for: "select",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
  ],
);

export type FormResponseRow = typeof formResponses.$inferSelect;
export type NewFormResponseRow = typeof formResponses.$inferInsert;
