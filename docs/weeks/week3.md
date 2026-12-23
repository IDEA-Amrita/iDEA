# Week 3 · CRM & Events

|           |                                                                                                                                                                 |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Focus** | Responses CRM, events, registration, team and content modules                                                                                                   |
| **Demo**  | Responses filtered, reviewed and bulk-updated; event created in the CRM and registration completed; team and content modules managed in the CRM; end-to-end run |

---

## Prerequisites

- Week 2 exit criteria met
- Responses table and submission function merged
- Shared image upload available
- Production Supabase project available

---

## Tasks

### Nithin — Builder Extensions & Short Links

| Day | Task                                                                                                                                              | Files                                                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Logic editor: conditions, AND/OR groups, visibility, section jumps, finish; reference and cycle validation                                        | `src/features/forms/builder/LogicEditor.tsx`                                                                                                  |
| 2   | Templates; duplication excluding responses and files                                                                                              | `src/features/forms/builder/*`, `db/schema/forms.ts`                                                                                          |
| 3   | Form QR code; short links table, `resolve_short_link`, atomic daily click counter; tests                                                          | `src/features/forms/builder/*`, `db/schema/links.ts`, `supabase/migrations/*_resolve_short_link.sql`, `supabase/tests/*_short_links.test.sql` |
| 4   | Repositories table: GitHub fields, admin-edited details, technologies, tags, start date, project lead, picture; sync history table; RLS and tests | `db/schema/repositories.ts`, `supabase/tests/*_repositories.test.sql`                                                                         |
| 5   | End-to-end run; logic editor and template tests                                                                                                   | `src/features/forms/builder/*.test.tsx`                                                                                                       |

### Shivaditya — Events

| Day | Task                                                                                                                                                                          | Files                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1   | Events table: slug, details, venue or meeting link, Asia/Kolkata start and end times, schedule, poster, gallery, linked form, cancelled state; RLS, date validation and tests | `db/schema/events.ts`, `supabase/tests/*_events.test.sql` |
| 2   | `/admin/events`: create, edit, duplicate, cancel and delete; poster upload; registration form selection                                                                       | `src/features/events/admin/*`                             |
| 3   | `/events`, `/events/:slug`: upcoming, past and cancelled events                                                                                                               | `src/features/events/*`                                   |
| 4   | Registration through event forms; success page with registration reference                                                                                                    | `src/features/events/*`, `src/features/forms/public/*`    |
| 5   | End-to-end run; component tests                                                                                                                                               | `src/features/events/*.test.tsx`                          |

### Navikesh — Responses CRM

| Day | Task                                                                                                                   | Files                                                                     |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1   | Response queries: server-side search, filters, sorting, pagination                                                     | `supabase/migrations/*_response_queries.sql`                              |
| 2   | Response table: dynamic columns, search, filters, pagination                                                           | `src/features/responses/*`                                                |
| 3   | Statuses, tags, bulk updates, notes, response detail; deletion with attachment cleanup and confirmation by exact count | `src/features/responses/*`, `supabase/migrations/*_response_workflow.sql` |
| 4   | Form analytics: totals, trend, option distributions, numeric summaries                                                 | `src/features/responses/analytics/*`                                      |
| 5   | End-to-end run; performance test at `5,000` responses                                                                  | `supabase/tests/*_response_workflow.test.sql`                             |

### Hariharasudhan — Achievements & Production

| Day | Task                                                                        | Files                                                                 |
| --- | --------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| 1   | Achievements table with picture; RLS and SQL tests                          | `db/schema/achievements.ts`, `supabase/tests/*_achievements.test.sql` |
| 2   | Achievements administration; `/achievements` with year and category filters | `src/features/achievements/*`                                         |
| 3   | Production project: Auth settings, secrets, schedules                       | —                                                                     |
| 4   | RLS test matrix across all tables                                           | `supabase/tests/*_rls_matrix.test.sql`                                |
| 5   | End-to-end run coordination                                                 | —                                                                     |

### Meera — Team & Alumni

| Day | Task                                                                                    | Files                                                                  |
| --- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 1   | Team and alumni table: name, role, year, photo, links, display order; RLS and SQL tests | `db/schema/team.ts`, `supabase/tests/*_team.test.sql`                  |
| 2   | Existing team and alumni imported; Team section and `/alumni` read from the database    | `supabase/migrations/*_team_import.sql`, `src/features/team/*`         |
| 3   | `/admin/team`: add, edit, reorder and remove members; photo upload                      | `src/features/team/admin/*`                                            |
| 4   | Yearly handover: current team moved to Alumni under their year in one action            | `src/features/team/admin/*`, `supabase/migrations/*_team_handover.sql` |
| 5   | End-to-end run; component tests                                                         | `src/features/team/*.test.tsx`                                         |

---

## End-to-End Run (Day 5)

1. Form with conditional questions and file field created and published
2. Public submission with attachment
3. Live form changed and published; earlier responses still readable
4. Responses reviewed, annotated and bulk-updated; attachment downloaded
5. Event created with a poster; registration completed; event cancelled
6. Team member added with a photo; previous team moved to Alumni
7. Announcements, resources and achievements checked on the public site

---

## Exit Criteria

- [ ] Logic editor rejects missing references and cycles
- [ ] Response table responsive at `5,000` responses; bulk updates atomic
- [ ] Events and posters created, edited and cancelled in the CRM without a deployment; cancelled events close registration
- [ ] Team and alumni managed in the CRM; existing entries imported and public pages unchanged in appearance
- [ ] Only visible, active content shown publicly
- [ ] RLS test matrix passing for all tables
