CREATE TABLE "form_item_options" (
	"form_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"option_id" text NOT NULL,
	"label" text NOT NULL,
	"sort_order" integer NOT NULL,
	CONSTRAINT "form_item_options_pkey" PRIMARY KEY("form_id","item_id","option_id"),
	CONSTRAINT "form_item_options_option_id_not_empty" CHECK (length(btrim("form_item_options"."option_id")) > 0),
	CONSTRAINT "form_item_options_label_not_empty" CHECK (length(btrim("form_item_options"."label")) > 0),
	CONSTRAINT "form_item_options_sort_order_non_negative" CHECK ("form_item_options"."sort_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "form_item_options" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "form_items" (
	"form_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"type" text NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"help_text" text,
	"required" boolean DEFAULT false NOT NULL,
	"exclude_from_saved_progress" boolean DEFAULT false NOT NULL,
	"sort_order" integer NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "form_items_pkey" PRIMARY KEY("form_id","item_id"),
	CONSTRAINT "form_items_form_id_key_unique" UNIQUE("form_id","key"),
	CONSTRAINT "form_items_item_id_not_empty" CHECK (length(btrim("form_items"."item_id")) > 0),
	CONSTRAINT "form_items_type_valid" CHECK ("form_items"."type" in ('text', 'email', 'phone', 'number', 'textarea', 'select', 'radio', 'multiselect', 'checkbox', 'date', 'time', 'rating', 'file', 'section', 'page_break')),
	CONSTRAINT "form_items_key_not_empty" CHECK (length(btrim("form_items"."key")) > 0),
	CONSTRAINT "form_items_label_not_empty" CHECK (length(btrim("form_items"."label")) > 0),
	CONSTRAINT "form_items_sort_order_non_negative" CHECK ("form_items"."sort_order" >= 0),
	CONSTRAINT "form_items_config_is_object" CHECK (jsonb_typeof("form_items"."config") = 'object')
);
--> statement-breakpoint
ALTER TABLE "form_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "form_logic_rules" (
	"form_id" uuid NOT NULL,
	"rule_id" text NOT NULL,
	"sort_order" integer NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"condition" jsonb NOT NULL,
	"action" jsonb NOT NULL,
	CONSTRAINT "form_logic_rules_pkey" PRIMARY KEY("form_id","rule_id"),
	CONSTRAINT "form_logic_rules_rule_id_not_empty" CHECK (length(btrim("form_logic_rules"."rule_id")) > 0),
	CONSTRAINT "form_logic_rules_sort_order_non_negative" CHECK ("form_logic_rules"."sort_order" >= 0),
	CONSTRAINT "form_logic_rules_condition_is_object" CHECK (jsonb_typeof("form_logic_rules"."condition") = 'object'),
	CONSTRAINT "form_logic_rules_action_is_object" CHECK (jsonb_typeof("form_logic_rules"."action") = 'object')
);
--> statement-breakpoint
ALTER TABLE "form_logic_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "form_previous_slugs" (
	"slug" text PRIMARY KEY NOT NULL,
	"form_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "form_previous_slugs_slug_format" CHECK ("form_previous_slugs"."slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and length("form_previous_slugs"."slug") <= 100)
);
--> statement-breakpoint
ALTER TABLE "form_previous_slugs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "form_response_statuses" (
	"form_id" uuid NOT NULL,
	"status_id" text NOT NULL,
	"label" text NOT NULL,
	"color" text DEFAULT '#6b5cfa' NOT NULL,
	"sort_order" integer NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	CONSTRAINT "form_response_statuses_pkey" PRIMARY KEY("form_id","status_id"),
	CONSTRAINT "form_response_statuses_form_id_label_unique" UNIQUE("form_id","label"),
	CONSTRAINT "form_response_statuses_status_id_not_empty" CHECK (length(btrim("form_response_statuses"."status_id")) > 0),
	CONSTRAINT "form_response_statuses_label_not_empty" CHECK (length(btrim("form_response_statuses"."label")) > 0),
	CONSTRAINT "form_response_statuses_color_not_empty" CHECK (length(btrim("form_response_statuses"."color")) > 0),
	CONSTRAINT "form_response_statuses_sort_order_non_negative" CHECK ("form_response_statuses"."sort_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "form_response_statuses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "form_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"category" text,
	"definition" jsonb NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "form_templates_name_not_empty" CHECK (length(btrim("form_templates"."name")) > 0),
	CONSTRAINT "form_templates_definition_is_object" CHECK (jsonb_typeof("form_templates"."definition") = 'object')
);
--> statement-breakpoint
ALTER TABLE "form_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "form_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"form_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_by" uuid,
	CONSTRAINT "form_versions_form_id_version_unique" UNIQUE("form_id","version"),
	CONSTRAINT "form_versions_version_positive" CHECK ("form_versions"."version" >= 1),
	CONSTRAINT "form_versions_snapshot_is_object" CHECK (jsonb_typeof("form_versions"."snapshot") = 'object')
);
--> statement-breakpoint
ALTER TABLE "form_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"visibility" text DEFAULT 'public' NOT NULL,
	"opens_at" timestamp with time zone,
	"closes_at" timestamp with time zone,
	"capacity" integer,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"published_version" integer,
	"has_unpublished_changes" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "forms_slug_unique" UNIQUE("slug"),
	CONSTRAINT "forms_slug_format" CHECK ("forms"."slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and length("forms"."slug") <= 100),
	CONSTRAINT "forms_title_not_empty" CHECK (length(btrim("forms"."title")) > 0),
	CONSTRAINT "forms_status_valid" CHECK ("forms"."status" in ('draft', 'scheduled', 'published', 'closed')),
	CONSTRAINT "forms_visibility_valid" CHECK ("forms"."visibility" in ('public', 'unlisted')),
	CONSTRAINT "forms_window_valid" CHECK ("forms"."opens_at" is null or "forms"."closes_at" is null or "forms"."closes_at" > "forms"."opens_at"),
	CONSTRAINT "forms_capacity_positive" CHECK ("forms"."capacity" is null or "forms"."capacity" > 0),
	CONSTRAINT "forms_settings_is_object" CHECK (jsonb_typeof("forms"."settings") = 'object'),
	CONSTRAINT "forms_revision_positive" CHECK ("forms"."revision" >= 1),
	CONSTRAINT "forms_published_version_positive" CHECK ("forms"."published_version" is null or "forms"."published_version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "forms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "form_item_options" ADD CONSTRAINT "form_item_options_item_fk" FOREIGN KEY ("form_id","item_id") REFERENCES "public"."form_items"("form_id","item_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_items" ADD CONSTRAINT "form_items_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_logic_rules" ADD CONSTRAINT "form_logic_rules_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_previous_slugs" ADD CONSTRAINT "form_previous_slugs_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_response_statuses" ADD CONSTRAINT "form_response_statuses_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_templates" ADD CONSTRAINT "form_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_templates" ADD CONSTRAINT "form_templates_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_versions" ADD CONSTRAINT "form_versions_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_versions" ADD CONSTRAINT "form_versions_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forms" ADD CONSTRAINT "forms_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forms" ADD CONSTRAINT "forms_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "form_item_options_sort_order_idx" ON "form_item_options" USING btree ("form_id","item_id","sort_order");--> statement-breakpoint
CREATE INDEX "form_items_form_id_sort_order_idx" ON "form_items" USING btree ("form_id","sort_order");--> statement-breakpoint
CREATE INDEX "form_logic_rules_form_id_sort_order_idx" ON "form_logic_rules" USING btree ("form_id","sort_order");--> statement-breakpoint
CREATE INDEX "form_previous_slugs_form_id_idx" ON "form_previous_slugs" USING btree ("form_id");--> statement-breakpoint
CREATE UNIQUE INDEX "form_response_statuses_one_default_uidx" ON "form_response_statuses" USING btree ("form_id") WHERE "form_response_statuses"."is_default" = true;--> statement-breakpoint
CREATE INDEX "form_response_statuses_form_id_sort_order_idx" ON "form_response_statuses" USING btree ("form_id","sort_order");--> statement-breakpoint
CREATE INDEX "form_templates_category_idx" ON "form_templates" USING btree ("category");--> statement-breakpoint
CREATE INDEX "form_templates_created_by_idx" ON "form_templates" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "form_templates_updated_by_idx" ON "form_templates" USING btree ("updated_by");--> statement-breakpoint
CREATE INDEX "form_versions_published_by_idx" ON "form_versions" USING btree ("published_by");--> statement-breakpoint
CREATE INDEX "forms_public_directory_idx" ON "forms" USING btree ("status","visibility","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "forms_created_by_idx" ON "forms" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "forms_updated_by_idx" ON "forms" USING btree ("updated_by");--> statement-breakpoint
CREATE POLICY "admins can read form item options" ON "form_item_options" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can insert form item options" ON "form_item_options" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can update form item options" ON "form_item_options" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((select public.is_admin())) WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can delete form item options" ON "form_item_options" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can read form items" ON "form_items" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can insert form items" ON "form_items" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can update form items" ON "form_items" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((select public.is_admin())) WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can delete form items" ON "form_items" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can read form logic rules" ON "form_logic_rules" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can insert form logic rules" ON "form_logic_rules" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can update form logic rules" ON "form_logic_rules" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((select public.is_admin())) WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can delete form logic rules" ON "form_logic_rules" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can read previous slugs" ON "form_previous_slugs" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can insert previous slugs" ON "form_previous_slugs" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can delete previous slugs" ON "form_previous_slugs" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can read form response statuses" ON "form_response_statuses" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can insert form response statuses" ON "form_response_statuses" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can update form response statuses" ON "form_response_statuses" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((select public.is_admin())) WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can delete form response statuses" ON "form_response_statuses" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can read form templates" ON "form_templates" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can insert form templates" ON "form_templates" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can update form templates" ON "form_templates" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((select public.is_admin())) WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can delete form templates" ON "form_templates" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can read form versions" ON "form_versions" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can insert form versions" ON "form_versions" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((select public.is_admin()) and ("form_versions"."published_by" is null or "form_versions"."published_by" = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "anon can list public live forms" ON "forms" AS PERMISSIVE FOR SELECT TO "anon" USING ("forms"."visibility" = 'public' and "forms"."status" <> 'draft' and "forms"."published_version" is not null);--> statement-breakpoint
CREATE POLICY "authenticated can list public live forms and admins read all" ON "forms" AS PERMISSIVE FOR SELECT TO "authenticated" USING (("forms"."visibility" = 'public' and "forms"."status" <> 'draft' and "forms"."published_version" is not null) or (select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can insert forms" ON "forms" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can update forms" ON "forms" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((select public.is_admin())) WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can delete forms" ON "forms" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((select public.is_admin()));