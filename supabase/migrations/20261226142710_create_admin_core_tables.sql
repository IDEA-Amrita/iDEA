CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"actor_email" text,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"summary" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_logs_action_not_empty" CHECK (length(btrim("audit_logs"."action")) > 0),
	CONSTRAINT "audit_logs_entity_type_not_empty" CHECK (length(btrim("audit_logs"."entity_type")) > 0),
	CONSTRAINT "audit_logs_metadata_is_object" CHECK (jsonb_typeof("audit_logs"."metadata") = 'object')
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "site_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"description" text,
	"is_public" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "site_settings_key_format" CHECK ("site_settings"."key" ~ '^[a-z][a-z0-9_.-]{0,63}$')
);
--> statement-breakpoint
ALTER TABLE "site_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs" USING btree ("action","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_logs_actor_id_idx" ON "audit_logs" USING btree ("actor_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "site_settings_updated_by_idx" ON "site_settings" USING btree ("updated_by");--> statement-breakpoint
CREATE POLICY "admins can read audit logs" ON "audit_logs" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can insert audit logs" ON "audit_logs" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((select public.is_admin()) and ("audit_logs"."actor_id" is null or "audit_logs"."actor_id" = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "anon can read public site settings" ON "site_settings" AS PERMISSIVE FOR SELECT TO "anon" USING ("site_settings"."is_public");--> statement-breakpoint
CREATE POLICY "authenticated can read public settings and admins read all" ON "site_settings" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("site_settings"."is_public" or (select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can insert site settings" ON "site_settings" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can update site settings" ON "site_settings" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((select public.is_admin())) WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can delete site settings" ON "site_settings" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((select public.is_admin()));