CREATE TABLE "announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"cta_label" text,
	"link" text,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"scope" text[] DEFAULT ARRAY['all']::text[] NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"dismissible" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "announcements_title_not_empty" CHECK (length(btrim("announcements"."title")) > 0),
	CONSTRAINT "announcements_message_not_empty" CHECK (length(btrim("announcements"."message")) > 0),
	CONSTRAINT "announcements_window_valid" CHECK ("announcements"."expires_at" is null
          or "announcements"."expires_at" > "announcements"."starts_at"),
	CONSTRAINT "announcements_priority_non_negative" CHECK ("announcements"."priority" >= 0),
	CONSTRAINT "announcements_scope_not_empty" CHECK (cardinality("announcements"."scope") > 0),
	CONSTRAINT "announcements_scope_valid" CHECK (array_position("announcements"."scope", null) is null
          and (
            "announcements"."scope" = ARRAY['all']::text[]
            or "announcements"."scope" <@ ARRAY[
              'home', 'about', 'team', 'alumni',
              'events', 'projects', 'resources'
            ]::text[]
          )),
	CONSTRAINT "announcements_cta_valid" CHECK ((
            "announcements"."cta_label" is null
            and "announcements"."link" is null
          ) or (
            "announcements"."cta_label" is not null
            and length(btrim("announcements"."cta_label")) > 0
            and "announcements"."link" is not null
            and "announcements"."link" ~* '^https?://[^[:space:]]+$'
          ))
);
--> statement-breakpoint
ALTER TABLE "announcements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "announcements_visibility_idx" ON "announcements" USING btree ("enabled","priority" DESC NULLS LAST,"starts_at");--> statement-breakpoint
CREATE POLICY "anon can read active announcements" ON "announcements" AS PERMISSIVE FOR SELECT TO "anon" USING (
        "announcements"."enabled" = true
        and "announcements"."starts_at" <= now()
        and (
          "announcements"."expires_at" is null
          or "announcements"."expires_at" > now()
        )
      );--> statement-breakpoint
CREATE POLICY "authenticated can read active announcements and admins read all" ON "announcements" AS PERMISSIVE FOR SELECT TO "authenticated" USING (
          (
            "announcements"."enabled" = true
            and "announcements"."starts_at" <= now()
            and (
              "announcements"."expires_at" is null
              or "announcements"."expires_at" > now()
            )
          )
          or (select public.is_admin())
        );--> statement-breakpoint
CREATE POLICY "admins can insert announcements" ON "announcements" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can update announcements" ON "announcements" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((select public.is_admin())) WITH CHECK ((select public.is_admin()));--> statement-breakpoint
CREATE POLICY "admins can delete announcements" ON "announcements" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((select public.is_admin()));