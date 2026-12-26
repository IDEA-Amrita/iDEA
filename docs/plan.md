# iDEA Platform — Delivery Plan

> Database-backed club platform with a private admin CRM, built on free-tier services.

|                   |                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| **Status**        | Draft                                                                                                   |
| **Specification** | [specification.md](./specification.md)                                                                  |
| **Architecture**  | [architecture.md](./architecture.md)                                                                    |
| **Team guide**    | [team-guide.md](./team-guide.md)                                                                        |
| **Repository**    | [IDEA-Amrita/iDEA](https://github.com/IDEA-Amrita/iDEA)                                                 |
| **Team**          | 5 developers                                                                                            |
| **Schedule**      | 4 weeks, followed by Phase 2 (dates to be confirmed)                                                    |
| **Stack**         | React 19 · TypeScript · Vite · CSS Modules · SWR · Supabase · Drizzle · Backblaze B2 · Cloudflare Pages |

---

## 1. Scope

| Area            | Deliverables                                                                                                                                                                                                                                                                                                                                                    |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Public site** | Existing landing page and `/alumni`; `/about` and `/team` opening the matching landing sections; `/projects`, `/forms`, `/events`, `/resources`, `/achievements`; announcement banners; `/go/:slug` short links; `/calendar.ics` feed; link previews for events and forms                                                                                       |
| **Forms**       | Native builder and renderer; conditional logic; multi-page forms; saved progress for respondents, with a per-question option to exclude sensitive answers; templates; private drafts with versioned publishing; file uploads; single or multiple responses per form (single by default, checked per browser); server-side validation; Turnstile and rate limits |
| **Admin CRM**   | Forms, responses, statuses, notes, tags, bulk actions, CSV and ZIP exports, file manager, events, team and alumni, projects, short links, content modules, analytics, audit log, settings, dashboard; one admin role with equal access                                                                                                                          |
| **Platform**    | Admin authentication, RLS on all tables, B2 attachment storage with retention and quota, Supabase Storage for public pictures, scheduled jobs, backups, keep-alive                                                                                                                                                                                              |

**Deferred:** registration QR passes and QR check-in ([specification](./specification.md) §7.4–7.5).

**Out of scope:** public accounts, email automation, live updates (Supabase Realtime), dedicated backend server.

### Phase 2

Starts after launch.

| Item             | Scope                                                                                                                                                                     | Owner                                 |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| **Interviews**   | Interview slots booked by shortlisted applicants through a shared link, without double booking; interviewer scores on common criteria; applicants sorted by average score | Shivaditya (slots), Navikesh (scores) |
| **Certificates** | Integration with the separately developed certificate product; public verification at `/verify` ([specification](./specification.md) §12), if not covered by that product | Meera                                 |

### Required Before Week 1

- Access to the existing Supabase setup, and a separate Supabase project for development
- Access to Cloudflare Pages and Turnstile
- Backblaze B2 account owned by the club

---

## 2. Ownership

Each member owns their modules end to end: migrations, RLS, functions, interfaces and tests. Changes to another member's paths require that member's review.

### Nithin — Form Builder, Projects & Short Links

- **Scope:** form tables, definition functions, revision control, drafts and published versions, builder, logic editor, templates, duplication, form QR code, repositories table, GitHub sync, projects catalogue and administration, Contribute section forms, short links and their administration.
- **Paths:** `src/features/forms/builder/*`, `src/features/forms/shared/types.ts` (shared with Shivaditya), `src/features/projects/*`, `src/features/links/*`, `supabase/functions/github-sync/*`
- **Handoffs:** form contract (Week 1, Shivaditya); published forms for Contribute and events (Week 3); short link lookup (Week 3, Shivaditya).

### Shivaditya — Public Forms, Events & Database Setup

- **Scope:** Supabase CLI and Drizzle setup, shared form rules module (logic and field validation), form renderer, saved progress, responses table, submission function, Turnstile and rate limits, `/forms`, events table, administration and public pages, event registration, edge redirects, link previews.
- **Paths:** `src/features/forms/renderer/*`, `src/features/forms/public/*`, `src/features/forms/shared/logic.ts`, `src/features/events/*`, `drizzle.config.ts`, `supabase/config.jsonc`, `supabase/functions/submit-form/*`, `functions/go/*`, `functions/events/*`, `functions/forms/*`
- **Handoffs:** database setup (Week 1, Day 1, all); logic rule format (Week 1, Nithin); responses table and submission function (Week 2, Navikesh); events table and pages (Week 3, Hariharasudhan).

### Navikesh — Storage & Responses CRM

- **Scope:** B2 configuration, upload reservation and verification, retention, cleanup, quota, upload field, file manager, response table, statuses, notes, tags, bulk actions, response deletion, form analytics, CSV and ZIP exports, dashboard, audit log and settings pages.
- **Paths:** `src/features/uploads/*`, `src/features/files/*`, `src/features/responses/*`, `src/features/dashboard/*`, `supabase/functions/{create-upload-url,verify-upload,create-download-urls,delete-upload,cleanup-uploads,storage-usage}/*`
- **Handoffs:** upload flow (Week 1, Shivaditya); upload field (Week 2, Shivaditya).

### Hariharasudhan — Platform, Resources & Achievements

- **Scope:** routing, admin authentication and guard, admin shell, shared admin components, `is_admin()`, audit log and site settings tables, public picture storage and shared image upload, CI, bundle budgets, Cloudflare Pages configuration, keep-alive, backups, resources, achievements, calendar links and feed, RLS test matrix, production deployment.
- **Paths:** `src/routes/*`, `src/features/auth/*`, `src/components/admin/*`, `src/lib/supabase.ts`, `src/features/resources/*`, `src/features/achievements/*`, `src/lib/calendar/*`, `functions/calendar.ics.ts`, `public/_routes.json`, `.github/workflows/*`, `scripts/check-bundle.js`, `vite.config.ts`
- **Handoffs:** `is_admin()` (Week 1, Day 2, all); routing and authentication (Week 1, Day 4, all); admin shell and shared components (Week 1, Day 5, all); shared image upload (Week 2, Day 5, Shivaditya and Meera).

### Meera — Announcements, Team & Analytics

- **Scope:** announcements, site banner, team and alumni administration, website analytics.
- **Paths:** `src/features/announcements/*`, `src/features/team/*`, `src/features/analytics/*`, `supabase/functions/website-analytics/*`
- **Deliverables:** site banner (Week 2); team and alumni administration (Week 3).

---

## 3. Schedule

|                    | Week 1 · Foundations                                                   | Week 2 · Forms                                                                | Week 3 · CRM & Events                                                                | Week 4 · Completion & Launch                                                                  |
| ------------------ | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| **Nithin**         | Form schema, definition functions, revision checks, published versions | Builder, settings, autosave, preview, publishing                              | Logic editor, templates, duplication, form QR, short links table, repositories table | GitHub sync, `/projects`, `/admin/projects`, Contribute forms, `/admin/links`                 |
| **Shivaditya**     | Supabase and Drizzle setup, logic format and engine, submission rules  | Renderer, multi-page, saved progress, `/forms`, submission function           | Events table, `/admin/events`, events pages, registration, success page              | Turnstile, rate limits, `/go/:slug`, link previews, public form and event testing             |
| **Navikesh**       | B2 bucket, `form_uploads`, upload signing and verification             | Upload field, download URLs, cleanup, quota, `/admin/files`                   | Response table, statuses, notes, tags, bulk actions, deletion, form analytics        | CSV and ZIP exports, storage reconciliation, `/admin` dashboard, audit log and settings pages |
| **Hariharasudhan** | CI, bundle budgets, `is_admin()`, routing, authentication, admin shell | Keep-alive, backups, hosting configuration, resources, public picture storage | Achievements, RLS test matrix, production project                                    | Calendar links and feed, secret scan, backup restore, production launch                       |
| **Meera**          | Announcements table and RLS                                            | Announcements admin, site banner                                              | Team and alumni tables, `/admin/team`, public pages connected                        | Website analytics                                                                             |

### Weekly Demos

| Week  | Demo                                                                                                                                              |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1** | Admin authentication; non-admin rejection; form definition save with stale-revision rejection; verified presigned upload                          |
| **2** | Multi-page conditional form with file field built, published and submitted; live form changed through Publish; invalid direct submission rejected |
| **3** | Responses filtered, reviewed and bulk-updated; event created in the CRM and registration completed; team and content modules managed in the CRM   |
| **4** | GitHub sync; ZIP export; calendar export; short-link redirect; link previews; base platform on production                                         |

Weekly plans: [Week 1](./weeks/week1.md) · [Week 2](./weeks/week2.md) · [Week 3](./weeks/week3.md) · [Week 4](./weeks/week4.md)

---

## 4. Dependencies

```mermaid
flowchart LR
  subgraph W1["Week 1"]
    PLAT["Routing, authentication,<br/>admin shell"]
    FORM["Form schema<br/>& contracts"]
    LOGIC["Logic engine"]
    B2["B2 upload path"]
  end
  subgraph W2["Week 2"]
    BUILD["Builder"]
    SUB["Renderer &<br/>submission"]
    UP["Upload field<br/>& cleanup"]
  end
  subgraph W3["Week 3"]
    CRM["Responses CRM"]
    EVT["Events &<br/>registration"]
  end
  subgraph W4["Week 4"]
    EXP["Exports"]
    PROJ["Projects &<br/>Contribute forms"]
    LAUNCH["Security pass<br/>& launch"]
  end
  PLAT --> BUILD & SUB & UP
  FORM --> BUILD & SUB
  LOGIC --> SUB
  B2 --> UP
  SUB --> UP --> CRM --> EXP --> LAUNCH
  SUB --> EVT --> LAUNCH
  BUILD --> PROJ --> LAUNCH
```

### Contracts

Merged by Week 1, Day 3. Later changes require review from all listed parties.

| Contract            | Parties                           | Defines                                                                                                            |
| ------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Form types          | Nithin, Shivaditya                | Field types, configuration, options, settings                                                                      |
| Logic rules         | Nithin, Shivaditya                | Conditions, operators, AND/OR groups, actions; one module used by the browser and the submission function          |
| Submission          | Shivaditya, Navikesh              | `submit-form` request and response, `submit_form_response` arguments, form version, error codes, upload attachment |
| Upload flow         | Shivaditya, Navikesh              | Request and response formats per step; upload states                                                               |
| Responses table     | Shivaditya, Navikesh              | CRM columns, status field, indexes                                                                                 |
| Admin platform      | Hariharasudhan, all               | `is_admin()`, admin page registration, shared components                                                           |
| Shared image upload | Hariharasudhan, Shivaditya, Meera | Component properties, size limits, stored path and public URL                                                      |

---

## 5. Definition of Done

- [ ] Responsive at phone and desktop widths; light and dark themes; loading, empty and error states
- [ ] RLS enabled; pgTAP tests cover anonymous, non-admin and admin access
- [ ] Server-side validation on every public write
- [ ] Tested at realistic volume
- [ ] Database rebuilds from migrations; `supabase test db`, `supabase db lint`, `supabase db advisors` and `npm run check` pass
- [ ] Shown in the weekly demo

---

## 6. Acceptance Criteria

| ID        | Criterion                                                                                                                                             | Owner                             | Verified |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | -------- |
| **AC-1**  | Landing page, branding and navigation unchanged; new pages responsive and accessible                                                                  | All                               | W3, W4   |
| **AC-2**  | Only provisioned admins access `/admin`; other roles rejected by RLS                                                                                  | Hariharasudhan                    | W1, W4   |
| **AC-3**  | Draft, scheduled, published, unlisted and closed forms behave as specified                                                                            | Nithin, Shivaditya                | W2       |
| **AC-4**  | Concurrent form edits detected; unpublished edits never public; existing responses readable after form changes                                        | Nithin                            | W2, W3   |
| **AC-5**  | Direct submissions cannot exceed capacity, omit required visible fields, use invalid options, exceed the form's file limits or attach foreign uploads | Shivaditya, Navikesh              | W2, W4   |
| **AC-6**  | `100` concurrent submissions to a `50`-place form accept exactly `50`                                                                                 | Shivaditya                        | W2       |
| **AC-7**  | Files upload directly to the private bucket, are verified, and are deleted with all versions on expiry; extending a form deadline extends expiry      | Navikesh                          | W2, W4   |
| **AC-8**  | Uploads stop at the 9 GB ceiling, including pending reservations                                                                                      | Navikesh                          | W2       |
| **AC-9**  | Response table responsive at `5,000` responses; bulk updates atomic                                                                                   | Navikesh                          | W3       |
| **AC-10** | CSV and ZIP exports contain correct rows, attachment paths and a missing-file manifest; CSV formula injection prevented                               | Navikesh                          | W4       |
| **AC-11** | GitHub sync covers all pages, excludes private repositories, shows only repositories enabled by an admin and preserves admin edits                    | Nithin                            | W4       |
| **AC-12** | Calendar links and `.ics` files use correct Asia/Kolkata times; `/calendar.ics` served as `text/calendar`                                             | Hariharasudhan                    | W4       |
| **AC-13** | Short links redirect at the edge; disabled, expired and unknown links return an unavailable response                                                  | Nithin, Shivaditya                | W4       |
| **AC-14** | Events, team, alumni, announcements, resources and achievements managed in the CRM, including pictures; only visible, active items public             | Shivaditya, Hariharasudhan, Meera | W3       |
| **AC-15** | Certificates verified by ID with minimal public details; revocation shown; enumeration prevented                                                      | Meera                             | Phase 2  |
| **AC-16** | No service-role, B2, GitHub or Cloudflare secret in the built bundle                                                                                  | Hariharasudhan                    | W4       |
| **AC-17** | Backup restored successfully into the development project                                                                                             | Hariharasudhan                    | W4       |
| **AC-18** | Shared event and form links show their own title, description and picture                                                                             | Shivaditya                        | W4       |
| **AC-19** | Automated submissions and uploads blocked; genuine respondents on a shared network not blocked                                                        | Shivaditya                        | W4       |

---

## 7. Risks

| Risk                                                                          | Severity   | Mitigation                                                                                                                                                                 |
| ----------------------------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Delayed form contracts**                                                    | **High**   | Scheduled first in Week 1; dependent work proceeds against agreed contracts and sample data                                                                                |
| **Delayed routing and authentication**                                        | **High**   | Due Week 1, Day 4; SQL and function work proceeds independently                                                                                                            |
| **Supabase Free limits** (7-day pause, no automatic backups, 500 MB database) | **High**   | Daily keep-alive, scheduled encrypted backups, files outside Postgres, database-side pagination                                                                            |
| **B2 charges**                                                                | **High**   | $0 daily caps, 9 GB ceiling, version-aware deletion, lifecycle rule                                                                                                        |
| **Submission abuse**                                                          | **High**   | Turnstile on submission and before the first upload, server-side validation, request size and per-form file limits, rate limits set high enough for shared campus networks |
| **Pages Functions quota** (100,000 requests per day)                          | **Medium** | `_routes.json` restricted to `/go/*`, `/events/*`, `/forms/*` and `/calendar.ics`; calendar feed cached                                                                    |
| **Bundle budget** (initial CSS and JavaScript close to current limits)        | **Medium** | Admin code lazy-loaded; budgets split on Week 1, Day 1                                                                                                                     |
| **Shared rules module in Edge Functions**                                     | **Medium** | Import from the Edge Function verified on Week 1, Day 5                                                                                                                    |
| **Drizzle Kit and Supabase CLI compatibility**                                | **Low**    | Drizzle Kit pinned to `0.31`, which generates migrations in the Supabase file format; version 1.0 uses a different layout and is not adopted during this project           |
| **GitHub rate limits**                                                        | **Medium** | Authenticated, paginated requests with backoff; no deletion after partial fetch                                                                                            |
| **Schedule slip**                                                             | **Medium** | Weekly demo checkpoint; deferral order: link previews, split ZIP archives, form templates, per-question charts, website analytics                                          |

---

## 8. Working Agreement

- **Branches:** `platform` created from `main` before Week 1; `feat/<module>-<change>` from `platform`. The existing `dev` branch is out of date and not used. Cloudflare Pages deploys `main` to the live site, so `platform` is merged into `main` only at launch. Full workflow in [team-guide.md](./team-guide.md).
- **Demos:** Cloudflare preview deployments with test data only.
- **Checks:** CI passing on every PR before it is merged.
- **Migrations:** tables and RLS policies defined in the Drizzle schema (`db/schema/`), with SQL generated by Drizzle Kit into `supabase/migrations/` and applied with the Supabase CLI; database functions, grants and schedules written as custom migrations. Generated after merging the latest `platform`; merged migrations never edited.
- **Data access:** RLS, policies, explicit grants and pgTAP tests in the same PR as each table; execute permission revoked by default on every function and granted per role; public writes only through database or Edge Functions; security-definer functions set `search_path = ''` and validate the caller.
- **Secrets:** Supabase and Cloudflare secret stores only; never in `VITE_` variables. Supabase publishable and secret keys only, not the legacy `anon` and `service_role` keys. GitHub token owned by the club account, with a renewal reminder. B2 account owned by the club; spending cap maintained by Navikesh.
- **Environments:** development against local or development projects; production changed only during deployment.
