CREATE TABLE "form_responses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"form_id" uuid NOT NULL,
	"form_version" integer NOT NULL,
	"submission_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"answers" jsonb NOT NULL,
	"status_id" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "form_responses_reference_unique" UNIQUE("reference"),
	CONSTRAINT "form_responses_form_id_submission_id_unique" UNIQUE("form_id","submission_id"),
	CONSTRAINT "form_responses_reference_not_empty" CHECK (length(btrim("form_responses"."reference")) > 0),
	CONSTRAINT "form_responses_answers_is_object" CHECK (jsonb_typeof("form_responses"."answers") = 'object')
);
--> statement-breakpoint
ALTER TABLE "form_responses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "form_responses" ADD CONSTRAINT "form_responses_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_responses" ADD CONSTRAINT "form_responses_form_version_fkey" FOREIGN KEY ("form_id","form_version") REFERENCES "public"."form_versions"("form_id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "form_responses_form_id_submitted_at_idx" ON "form_responses" USING btree ("form_id","submitted_at" DESC NULLS FIRST,"id");--> statement-breakpoint
CREATE POLICY "admins can read form responses" ON "form_responses" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_admin()));