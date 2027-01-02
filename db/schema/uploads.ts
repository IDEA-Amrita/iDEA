import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  pgView,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole } from "drizzle-orm/supabase";

/**
 * One row per file a respondent starts to upload. The file itself is in the
 * private Backblaze bucket. See docs/storage.md and
 * docs/contracts/submission.md, sections 3 and 5.
 *
 * `form_id` and `response_id` have no foreign key on purpose: these rows must
 * outlive the form and the response, so that clean-up can still find the files.
 * Admins can read the rows, and only database functions write them.
 */
export const formUploads = pgTable(
  "form_uploads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    formId: uuid("form_id").notNull(),
    responseId: uuid("response_id"),
    fieldId: text("field_id").notNull(),
    /** SHA-256 of the upload session ID. The ID itself is never stored. */
    sessionHash: text("session_hash").notNull(),
    /** Set on every row of a session once its response is stored. */
    sessionEndedAt: timestamp("session_ended_at", { withTimezone: true }),
    /** The uploads this one takes the place of once it is verified. */
    replaces: uuid("replaces")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    objectKey: text("object_key").notNull().unique(),
    objectVersionId: text("object_version_id"),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
    /** The form's retention setting when the response was stored. */
    retention: jsonb("retention").$type<Record<string, unknown>>(),
    /** An admin's "keep longer" date. Files never expire before it. */
    keepUntil: timestamp("keep_until", { withTimezone: true }),
    /** When clean-up may delete the file. Null while there is no date yet. */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    cleanupAttempts: integer("cleanup_attempts").notNull().default(0),
    cleanupError: text("cleanup_error"),
  },
  (table) => [
    check(
      "form_uploads_status_valid",
      sql`${table.status} in ('pending', 'uploaded', 'attached', 'failed', 'expired', 'deleted')`,
    ),
    check(
      "form_uploads_field_id_not_empty",
      sql`length(btrim(${table.fieldId})) > 0`,
    ),
    check(
      "form_uploads_filename_length",
      sql`length(${table.originalFilename}) between 1 and 255`,
    ),
    check("form_uploads_size_positive", sql`${table.sizeBytes} > 0`),
    check(
      "form_uploads_verified_has_version",
      sql`${table.status} not in ('uploaded', 'attached') or ${table.objectVersionId} is not null`,
    ),
    check(
      "form_uploads_attached_has_response",
      sql`${table.status} <> 'attached' or ${table.responseId} is not null`,
    ),
    index("form_uploads_session_hash_idx").on(table.sessionHash),
    index("form_uploads_form_id_created_at_idx").on(
      table.formId,
      table.createdAt.desc(),
    ),
    index("form_uploads_response_id_idx").on(table.responseId),
    index("form_uploads_cleanup_idx")
      .on(table.expiresAt)
      .where(sql`${table.status} <> 'deleted'`),
    pgPolicy("admins can read form uploads", {
      for: "select",
      to: authenticatedRole,
      using: sql`(select public.is_admin())`,
    }),
  ],
);

/**
 * Space used by each form. A file counts from the moment its upload is
 * approved until it fails or is deleted.
 */
export const formUploadUsage = pgView("form_upload_usage", {
  formId: uuid("form_id").notNull(),
  fileCount: bigint("file_count", { mode: "number" }).notNull(),
  usedBytes: bigint("used_bytes", { mode: "number" }).notNull(),
})
  .with({ securityInvoker: true })
  .as(
    sql`select form_id, count(*) as file_count, sum(size_bytes)::bigint as used_bytes from public.form_uploads where status in ('pending', 'uploaded', 'attached', 'expired') group by form_id`,
  );

export type FormUploadRow = typeof formUploads.$inferSelect;
export type NewFormUploadRow = typeof formUploads.$inferInsert;
