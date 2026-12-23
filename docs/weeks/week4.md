# Week 4 · Completion & Launch

|           |                                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **Focus** | Remaining modules, security verification, production launch                                                                                |
| **Demo**  | GitHub sync; ZIP export; Turnstile and rate limits; calendar export; short link redirect; link previews; acceptance criteria on production |

---

## Prerequisites

- Week 3 exit criteria and end-to-end run passed
- Production project configured; GitHub, Turnstile and B2 secrets set
- Short links table and `resolve_short_link` merged

---

## Tasks

### Nithin — Projects, Contribute & Short Links

| Day | Task                                                                                                                                                                                       | Files                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| 1   | `github-sync`: paginated fetch, new repositories hidden until enabled by an admin, upsert by repository ID, admin edits preserved, run records, retries; hourly schedule and admin trigger | `supabase/functions/github-sync/index.ts`, `supabase/migrations/*_github_sync_schedule.sql` |
| 2   | `/projects`: cards, details modal, search, filters, sorting                                                                                                                                | `src/features/projects/*`                                                                   |
| 3   | `/admin/projects`: description, technologies, tags, start date, project lead, visibility, featured state, sync status                                                                      | `src/features/projects/admin/*`                                                             |
| 4   | Contribute section actions connected to native forms; `/admin/links`: create, edit, expiry, QR code, click summaries                                                                       | `src/pages/sections/contribute/*`, `src/features/links/*`                                   |
| 5   | Acceptance run                                                                                                                                                                             | —                                                                                           |

### Shivaditya — Submission Protection & Link Previews

| Day | Task                                                                                                   | Files                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| 1   | Turnstile requested on form submission and before the first file upload; tokens verified on the server | `src/features/forms/renderer/*`, `supabase/functions/submit-form/index.ts`, `supabase/functions/create-upload-url/index.ts` |
| 2   | Rate limits stored in Postgres with hashed IP addresses; tests for floods and shared campus networks   | `db/schema/rate-limits.ts`, `supabase/migrations/*_rate_limits.sql`, `supabase/tests/*_rate_limits.test.sql`                |
| 3   | `/go/:slug` Pages Function: `302` redirect; link previews for events and forms                         | `functions/go/[slug].ts`, `functions/events/[slug].ts`, `functions/forms/[slug].ts`, `public/_routes.json`                  |
| 4   | Public forms, events and registration tested on phone and desktop; fixes                               | `src/features/forms/**/*.test.tsx`, `src/features/events/*.test.tsx`                                                        |
| 5   | Security pass; acceptance run                                                                          | —                                                                                                                           |

### Navikesh — Exports, Dashboard & Settings

| Day | Task                                                                                   | Files                                                                   |
| --- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 1   | CSV export: formula-injection protection, attachment paths                             | `src/features/responses/export/csv.ts`                                  |
| 2   | ZIP export: batched signed URLs, bounded concurrency, progress, cancellation, manifest | `src/features/responses/export/zip.ts`                                  |
| 3   | `/admin` dashboard; `storage-usage` reconciliation                                     | `src/features/dashboard/*`, `supabase/functions/storage-usage/index.ts` |
| 4   | `/admin/audit-logs` and `/admin/settings`; export tests at `5,000` responses           | `src/routes/admin/*`, `src/features/responses/export/*.test.ts`         |
| 5   | Security pass; acceptance run                                                          | —                                                                       |

### Hariharasudhan — Calendar & Launch

| Day | Task                                                                                                                                                         | Files                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| 1   | Bundle secret scan; dependency audit; backup restore into the development project                                                                            | —                                                 |
| 2   | Add to Calendar menu on event pages: Google Calendar links, `.ics` downloads; `/calendar.ics` feed: escaping, CRLF, stable UIDs, cancellations; import tests | `src/lib/calendar/*`, `functions/calendar.ics.ts` |
| 3   | Production project: migrations, schedules and secrets verified                                                                                               | —                                                 |
| 4   | Security pass                                                                                                                                                | —                                                 |
| 5   | `platform` merged into `main`; post-deployment checks                                                                                                        | —                                                 |

### Meera — Website Analytics

| Day | Task                                                                                      | Files                                                    |
| --- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 1–2 | `website-analytics` Edge Function: Cloudflare aggregates                                  | `supabase/functions/website-analytics/index.ts`          |
| 3   | `/admin/analytics`: website and application metrics                                       | `src/features/analytics/*`                               |
| 4   | Component tests; accessibility and responsive review of announcements, team and analytics | `src/features/{announcements,team,analytics}/*.test.tsx` |
| 5   | Security pass; acceptance run                                                             | —                                                        |

---

## Security Pass (Days 4–5)

Each member reviews a module owned by another member:

- Direct table and function calls as anonymous and non-admin roles
- Attempts to assign the admin role from a normal account
- Malformed, oversized and out-of-window inputs
- No secrets, signed URLs or private answers in logs or the bundle

---

## Exit Criteria

- [ ] GitHub sync covers all pages; private repositories excluded; only repositories enabled by an admin shown; admin edits preserved
- [ ] Short links return `302`; disabled, expired and unknown links return an unavailable response
- [ ] CSV and ZIP exports match selected responses; missing files listed in the manifest
- [ ] Calendar files import correctly; `/calendar.ics` served as `text/calendar`; cancelled events updated in the feed
- [ ] Event and form links show their own previews
- [ ] Contribute section connected to native forms
- [ ] No privileged secrets in the bundle; backup restore successful
- [ ] Submissions and uploads without a valid Turnstile token rejected; rate limits verified against shared-network traffic
- [ ] AC-1 to AC-19 passing on production, except AC-15 (Phase 2)
