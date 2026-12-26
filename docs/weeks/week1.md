# Week 1 · Foundations

|           |                                                                                                             |
| --------- | ----------------------------------------------------------------------------------------------------------- |
| **Focus** | Routing, authentication, database core, form contracts, upload path                                         |
| **Demo**  | Admin authentication; non-admin rejection; stale-revision rejection on form save; verified presigned upload |

---

## Prerequisites

- Node (`.nvmrc`), npm and Docker; the Supabase CLI is installed by `npm ci`
- Access to `IDEA-Amrita/iDEA`; `platform` created from the current `main`
- Supabase development project, B2 account, access to the existing Cloudflare Pages project and Turnstile, read-only GitHub token owned by the club account
- Cloudflare Web Analytics enabled on the live site
- [Specification](../specification.md) sections: Nithin §3 · Shivaditya §3, §7 · Navikesh §4–6 · Hariharasudhan §14–18 · Meera §6.5, §8, §13

---

## Tasks

### Nithin — Form Schema & Definition Functions

| Day | Task                                                                                                                                                      | Files                                                                                 |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 1   | Shared form types: field types, configuration, options, settings, per-question "Don't save in browser" option                                             | `src/features/forms/shared/types.ts`                                                  |
| 2   | Form tables: forms, items, options, logic rules, templates, response statuses, published versions, previous slugs                                         | `db/schema/forms.ts`                                                                  |
| 3   | Form contract merged; `get_form_definition`, `get_public_form_definition`, `save_form_definition` with revision checks; `publish_form` creating a version | `supabase/migrations/*_form_definition_functions.sql`                                 |
| 4   | Definition serialiser; SQL tests for saves, conflicts, versions and unpublished edits                                                                     | `src/features/forms/shared/serialize.ts`, `supabase/tests/*_form_definition.test.sql` |
| 5   | Demo; review fixes                                                                                                                                        | —                                                                                     |

### Shivaditya — Database Setup & Logic Engine

| Day | Task                                                                                                                                       | Files                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| 1   | Supabase CLI and Drizzle setup: pinned versions, schema folder, migrations generated and applied to a local database, setup steps recorded | `supabase/config.jsonc`, `drizzle.config.ts`, `db/schema/*`, `docs/database.md` |
| 2   | Logic rule format: conditions, operators, AND/OR groups, actions                                                                           | `src/features/forms/shared/logic.ts`                                            |
| 3   | Form contract and submission/upload contract merged, including server-side submission checks                                               | `docs/contracts/submission.md`                                                  |
| 4   | Logic evaluation engine; unit tests per operator, nested group, hidden required field and branch                                           | `src/features/forms/shared/logic.ts`, `src/features/forms/shared/logic.test.ts` |
| 5   | Shared rules module imported and run from an Edge Function; review fixes                                                                   | `supabase/functions/submit-form/index.ts`                                       |

### Navikesh — Upload Path

| Day | Task                                                                                                               | Files                                           |
| --- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| 1   | Private bucket, CORS, $0 daily caps, lifecycle rule; configuration recorded                                        | `docs/storage.md`                               |
| 2   | `form_uploads` table, reservation fields, quota view                                                               | `db/schema/uploads.ts`                          |
| 3   | `create-upload-url`: form, field, type, size and file-count validation; quota reservation; short-lived PUT signing | `supabase/functions/create-upload-url/index.ts` |
| 4   | `verify-upload`: version, size and metadata checks; verification or deletion                                       | `supabase/functions/verify-upload/index.ts`     |
| 5   | End-to-end upload test; SQL tests for reservations and quota                                                       | `supabase/tests/*_form_uploads.test.sql`        |

### Hariharasudhan — Platform

| Day | Task                                                                                                                                                                              | Files                                                                                              |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1   | CI workflow; bundle budgets split into public and admin; Supabase client                                                                                                          | `.github/workflows/ci.yml`, `scripts/check-bundle.js`, `src/lib/supabase.ts`                       |
| 2   | `is_admin()` reading the current account record, audit log, site settings; RLS, grants and tests                                                                                  | `db/schema/admin.ts`, `supabase/migrations/*_is_admin.sql`, `supabase/tests/*_admin_core.test.sql` |
| 3   | React Router: landing page at `/`, `/alumni` moved from the current custom routing, `/about` and `/team`, not-found page; public layout; smooth scrolling limited to public pages | `src/routes/*`, `src/App.tsx`                                                                      |
| 4   | `/login`, auth provider, admin guard; SWR configuration                                                                                                                           | `src/features/auth/*`, `src/routes/AdminGuard.tsx`                                                 |
| 5   | Admin shell; shared components: sidebar, table, toast, confirmation dialog, states                                                                                                | `src/components/admin/*`                                                                           |

### Meera — Announcements Data

| Day | Task                                                                 | Files                                     |
| --- | -------------------------------------------------------------------- | ----------------------------------------- |
| 1   | Local environment; announcement data model and page scopes           | —                                         |
| 2   | Announcements table: title, message, link, schedule, scope, priority | `db/schema/announcements.ts`              |
| 3   | RLS: public read of active announcements; admin write                | `db/schema/announcements.ts`              |
| 4   | SQL tests for schedule and state visibility                          | `supabase/tests/*_announcements.test.sql` |
| 5   | Banner component with sample data                                    | `src/features/announcements/*`            |

---

## Handoffs

| Day | Parties              | Item                           |
| --- | -------------------- | ------------------------------ |
| 1   | Shivaditya → all     | Supabase and Drizzle setup     |
| 2   | Hariharasudhan → all | `is_admin()`                   |
| 3   | Nithin, Shivaditya   | Form types, logic rule format  |
| 3   | Shivaditya, Navikesh | Submission and upload contract |
| 4   | Hariharasudhan → all | Routing, admin authentication  |
| 5   | Hariharasudhan → all | Admin shell, shared components |

---

## Exit Criteria

- [ ] Landing page unchanged at `/`; `/alumni` working; not-found page for unknown routes
- [ ] Database rebuilds from Drizzle-generated and custom migrations
- [ ] Admin access to `/admin`; non-admin rejected; RLS verified in SQL tests
- [ ] Stale revision rejected by `save_form_definition`; unpublished edits not returned publicly
- [ ] Shared rules module runs in the browser and in an Edge Function
- [ ] Logic engine tested for all operators, nested groups and hidden required fields
- [ ] Presigned upload verified; oversized object rejected and deleted
- [ ] Database checks, `npm run check` and CI passing
