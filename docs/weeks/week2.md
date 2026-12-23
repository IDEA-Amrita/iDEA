# Week 2 · Forms

|           |                                                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Focus** | Form builder, renderer, submission, attachments, server-side validation                                                                           |
| **Demo**  | Multi-page conditional form with file field built, published and submitted; live form changed through Publish; invalid direct submission rejected |

---

## Prerequisites

- Week 1 exit criteria met
- Form, logic, submission and upload contracts merged
- Admin shell and shared components available

---

## Tasks

### Nithin — Builder

| Day | Task                                                                                                                                                                                                                                                       | Files                                                      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 1   | Builder page: field palette, canvas, field cards, duplicate, delete, reorder                                                                                                                                                                               | `src/features/forms/builder/*`, `src/routes/admin/forms/*` |
| 2   | Field editor: label, help text, required, options, limits, pattern, upload settings                                                                                                                                                                        | `src/features/forms/builder/FieldEditor.tsx`               |
| 3   | Form settings: slug, status, visibility, schedule, capacity, multiple responses (off by default), success message, redirect, data collection notice, upload defaults, file retention (30, 60 or 90 days after close, fixed date, manual), storage estimate | `src/features/forms/builder/FormSettingsModal.tsx`         |
| 4   | Debounced autosave to the draft; overlapping saves and conflicts; preview; **Publish changes** creating a new version                                                                                                                                      | `src/features/forms/builder/*`                             |
| 5   | Builder-renderer compatibility tests per field type and logic rule (with Shivaditya)                                                                                                                                                                       | `src/features/forms/**/*.test.ts`                          |

### Shivaditya — Renderer & Submission

| Day | Task                                                                                                                                                                                                                                                         | Files                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| 1   | Renderer: text, email, phone, number, textarea, select, radio, multiselect, checkbox, date, time, rating                                                                                                                                                     | `src/features/forms/renderer/*`                                                              |
| 2   | Responses table with form version; `submit_form_response`: publication, window, capacity, published version, upload ownership; callable only by the submission function                                                                                      | `db/schema/responses.ts`, `supabase/migrations/*_submit_form_response.sql`                   |
| 3   | Sections, page breaks, navigation, progress; saved progress, cleared on submission or after 7 days, excluding questions marked "Don't save in browser"; `submit-form`: size limits, types, options and required visible fields checked with the shared rules | `src/features/forms/renderer/*`, `supabase/functions/submit-form/index.ts`                   |
| 4   | `/forms`, `/forms/:slug`, unavailable and already-responded states; open sessions continue on the version they started; previous slugs lead to the same form                                                                                                 | `src/features/forms/public/*`                                                                |
| 5   | Tests per submission rule, including older versions and direct database calls; `100` concurrent submissions to `50` places                                                                                                                                   | `supabase/tests/*_submit_form_response.test.sql`, `supabase/functions/submit-form/*.test.ts` |

### Navikesh — Uploads & File Manager

| Day | Task                                                                                                                                    | Files                                                                                       |
| --- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1   | Upload field: selection, client checks including file count, presigned upload, progress, retry, removal                                 | `src/features/uploads/FileUploadField.tsx`                                                  |
| 2   | Attachment step for `submit_form_response`; retention of 90 days after form close by default, moved later when the deadline is extended | `supabase/migrations/*_upload_attachment.sql`                                               |
| 3   | `create-download-urls`: batched signed URLs for authorised, unexpired objects                                                           | `supabase/functions/create-download-urls/index.ts`                                          |
| 4   | `cleanup-uploads`: expired and abandoned objects, all versions; schedule                                                                | `supabase/functions/cleanup-uploads/index.ts`, `supabase/migrations/*_upload_schedules.sql` |
| 5   | `/admin/files`: usage by form, thresholds, search, filters, retention extension, deletion                                               | `src/features/files/*`, `supabase/functions/delete-upload/index.ts`                         |

### Hariharasudhan — Operations & Resources

| Day | Task                                                                                                                | Files                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1   | Keep-alive and encrypted backup workflows; Vercel configuration removed; canonical and preview image URLs corrected | `.github/workflows/keepalive.yml`, `.github/workflows/backup.yml`, `vercel.json`, `vite.config.ts` |
| 2   | Resources table; RLS and SQL tests                                                                                  | `db/schema/resources.ts`, `supabase/tests/*_resources.test.sql`                                    |
| 3   | Resources administration                                                                                            | `src/features/resources/admin/*`                                                                   |
| 4   | `/resources`: search, category and tag filters, featured entries; component tests                                   | `src/features/resources/*`                                                                         |
| 5   | Public picture bucket: public read, admin write, type and size limits; shared image upload with compression; tests  | `supabase/migrations/*_public_pictures.sql`, `src/components/admin/ImageUpload.tsx`                |

### Meera — Announcements

| Day | Task                                                      | Files                                                   |
| --- | --------------------------------------------------------- | ------------------------------------------------------- |
| 1   | Announcements list                                        | `src/features/announcements/admin/*`                    |
| 2   | Announcement editor: preview, link validation             | `src/features/announcements/admin/*`                    |
| 3   | Public banner: scope, schedule, priority                  | `src/features/announcements/*`                          |
| 4   | Per-visitor dismissal                                     | `src/features/announcements/*`                          |
| 5   | Banner integrated into the public layout; component tests | `src/routes/*`, `src/features/announcements/*.test.tsx` |

---

## Handoffs

| Day | Parties                            | Item                                 |
| --- | ---------------------------------- | ------------------------------------ |
| 2   | Shivaditya → Navikesh              | Responses table, submission function |
| 3   | Navikesh → Shivaditya              | Upload field                         |
| 5   | Hariharasudhan → Shivaditya, Meera | Shared image upload                  |

---

## Exit Criteria

- [ ] Multi-page conditional form built, previewed, published and submitted
- [ ] Edits to a live form stay private until published; respondents who have already opened the form finish on their version
- [ ] Hidden questions excluded from required validation in browser and submission function
- [ ] Invalid direct submissions rejected with agreed error codes
- [ ] Exactly `50` of `100` concurrent submissions accepted for a `50`-place form
- [ ] Attachment uploaded, linked and downloadable by admins only
- [ ] Expired and abandoned uploads deleted with all versions; extended deadlines extend retention; quota ceiling enforced
- [ ] Pictures uploaded by admins only and visible on public pages
- [ ] Keep-alive and backup workflows passing
