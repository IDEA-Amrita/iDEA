CREATE TABLE "form_uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"form_id" uuid NOT NULL,
	"response_id" uuid,
	"field_id" text NOT NULL,
	"session_hash" text NOT NULL,
	"session_ended_at" timestamp with time zone,
	"replaces" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"object_key" text NOT NULL,
	"object_version_id" text,
	"original_filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"uploaded_at" timestamp with time zone,
	"retention" jsonb,
	"keep_until" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"cleanup_attempts" integer DEFAULT 0 NOT NULL,
	"cleanup_error" text,
	CONSTRAINT "form_uploads_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "form_uploads_status_valid" CHECK ("form_uploads"."status" in ('pending', 'uploaded', 'attached', 'failed', 'expired', 'deleted')),
	CONSTRAINT "form_uploads_field_id_not_empty" CHECK (length(btrim("form_uploads"."field_id")) > 0),
	CONSTRAINT "form_uploads_filename_length" CHECK (length("form_uploads"."original_filename") between 1 and 255),
	CONSTRAINT "form_uploads_size_positive" CHECK ("form_uploads"."size_bytes" > 0),
	CONSTRAINT "form_uploads_verified_has_version" CHECK ("form_uploads"."status" not in ('uploaded', 'attached') or "form_uploads"."object_version_id" is not null),
	CONSTRAINT "form_uploads_attached_has_response" CHECK ("form_uploads"."status" <> 'attached' or "form_uploads"."response_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "form_uploads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "form_uploads_session_hash_idx" ON "form_uploads" USING btree ("session_hash");--> statement-breakpoint
CREATE INDEX "form_uploads_form_id_created_at_idx" ON "form_uploads" USING btree ("form_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "form_uploads_response_id_idx" ON "form_uploads" USING btree ("response_id");--> statement-breakpoint
CREATE INDEX "form_uploads_cleanup_idx" ON "form_uploads" USING btree ("expires_at") WHERE "form_uploads"."status" <> 'deleted';--> statement-breakpoint
CREATE VIEW "public"."form_upload_usage" WITH (security_invoker = true) AS (select form_id, count(*) as file_count, sum(size_bytes)::bigint as used_bytes from public.form_uploads where status in ('pending', 'uploaded', 'attached', 'expired') group by form_id);--> statement-breakpoint
CREATE POLICY "admins can read form uploads" ON "form_uploads" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_admin()));