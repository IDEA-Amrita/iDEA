# Storage Guide

How files from forms are stored, checked, downloaded and deleted. Owner: Navikesh.

The requests, replies and error codes of an upload are in the [submission and upload contract](./contracts/submission.md). Public pictures, such as event posters, are not stored here but in Supabase Storage.

---

## 1. How It Works

1. The form page asks `create-upload-url` for a link. The server checks the file and holds space for it.
2. The browser sends the file straight to a private Backblaze B2 bucket.
3. The page calls `verify-upload`. The server compares the stored file with what was declared, and deletes it if they differ.
4. When the form is submitted, its files are attached to the response and get a deletion date.
5. Admins download files through short-lived links. Clean-up deletes them after their date.

| Path                            | Contents                                                                               |
| ------------------------------- | -------------------------------------------------------------------------------------- |
| `db/schema/uploads.ts`          | `form_uploads`, one row per file, and `form_upload_usage`, the space used by each form |
| `supabase/functions/_shared/`   | Replies and error codes, database access, Backblaze access                             |
| `src/features/uploads/`         | The upload box for the form page                                                       |
| `src/features/files/`           | The Files page for admins                                                              |
| `supabase/tests/0006` to `0008` | Database tests                                                                         |
| `scripts/test-uploads.js`       | Test of the whole path, including the Edge Functions                                   |

**Storage path:** `forms/<form ID>/<upload ID>`. It holds random IDs only. The upload session ID is left out because it proves who owns a file, and the path is visible in links and in Backblaze.

**Session ID:** the table stores only its SHA-256 hash, so reading the table is not enough to use someone's files.

---

## 2. Backblaze Bucket

> Not created yet. It waits for access to the club's Backblaze account.

| Setting         | Value                                                                                                          |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| Account region  | EU Central is the closest to India. It cannot be changed after the account is created                          |
| Bucket          | One private bucket, for form files only                                                                        |
| Encryption      | Default encryption (SSE-B2) on                                                                                 |
| Lifecycle       | Keep only the last version of the file                                                                         |
| Caps & Alerts   | Every daily cap at $0, or the smallest amount accepted. Record the amount here                                 |
| CORS origins    | `https://idea-club.pages.dev`, `https://*.idea-club.pages.dev`, `http://localhost:5173`                        |
| CORS methods    | `PUT`, `GET`, `HEAD`                                                                                           |
| CORS headers    | `content-type`                                                                                                 |
| Application key | Restricted to this bucket, with `listFiles`, `readFiles`, `writeFiles`, `deleteFiles` and `listAllBucketNames` |

A key that is restricted to one bucket cannot change the CORS rule. Use a separate key for that and delete it afterwards.

**Check on the first real upload,** because Backblaze's documentation does not say:

- [ ] A file of another size than declared is refused. The size is part of the signed link. If Backblaze ignores it, `verify-upload` still deletes the file.
- [ ] `HEAD` returns the version ID in `x-amz-version-id`. Without it, no file can be verified.
- [ ] A download link opens the exact version, even after the file was sent again.

---

## 3. Secrets

Set these as Edge Function secrets in Supabase. For local work, put them in `supabase/functions/.env`, which Git ignores.

| Name                 | Value                                                           |
| -------------------- | --------------------------------------------------------------- |
| `B2_ENDPOINT`        | The bucket's S3 endpoint, such as `s3.<region>.backblazeb2.com` |
| `B2_BUCKET`          | The bucket's name                                               |
| `B2_KEY_ID`          | The ID of the application key                                   |
| `B2_APPLICATION_KEY` | The application key. Backblaze shows it once                    |
| `CLEANUP_SECRET`     | A long random text that only the schedule knows                 |

Each hosted project also needs two secrets in its database vault, so that the schedule can call `cleanup-uploads`. Until they exist, the schedule does nothing. Run this once in the SQL editor:

```sql
select vault.create_secret('https://<project>.supabase.co', 'project_url');
select vault.create_secret('<the same CLEANUP_SECRET>', 'cleanup_secret');
```

---

## 4. Limits and Deletion Dates

| Limit               | Value                                                                          |
| ------------------- | ------------------------------------------------------------------------------ |
| File size and count | 5 MB and 1 file per question, unless the question sets its own                 |
| Uploads per session | 50, including replacements                                                     |
| Upload link         | 10 minutes                                                                     |
| Download link       | 5 minutes                                                                      |
| Total storage       | Warnings at 7 GB and 8 GB. New uploads stop at 9 GB; everything else continues |

The storage limits are in the database function `storage_limits()`. A file counts from the moment its link is given until it fails or is deleted.

**When files are deleted**

| File                        | Deleted after                                                    |
| --------------------------- | ---------------------------------------------------------------- |
| Never checked               | 1 hour                                                           |
| Checked but never submitted | 24 hours                                                         |
| Submitted                   | 90 days after the form closes, unless the form sets another rule |
| Form deleted                | At the next clean-up                                             |

- A file keeps the rule that the form had when the response was sent.
- While the form is open without a closing time, its files have no date.
- A later closing time moves the date later. No change to the form moves it earlier.
- Reopening a form without a closing time clears the date.
- If a form's fixed deletion date has already passed, new files are kept without a date until an admin decides.
- The record of a file stays after the file is deleted.

---

## 5. Functions for Admins

Both check the caller against the current account record, and take up to 100 upload IDs. Anyone else gets `NOT_ALLOWED` (403).

```json
{ "uploadIds": ["7d0c…"] }
```

**`create-download-urls`** returns a link for each file. `reason` is `EXPIRED`, `NOT_FOUND` or `NOT_SUBMITTED`.

```json
{
  "ok": true,
  "files": [
    {
      "uploadId": "7d0c…",
      "fileName": "Resume.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 284113,
      "url": "https://…",
      "expiresAt": "2027-01-15T09:10:00Z"
    }
  ],
  "skipped": [{ "uploadId": "91ab…", "reason": "EXPIRED" }]
}
```

Never open these links in the page, because the files come from strangers. Use `downloadFile()` in `src/features/files/filesApi.ts`, which saves the file under a safe name.

**`delete-upload`** takes the files away at once, records it in the audit log and deletes them from Backblaze. Clean-up finishes any that fail, and any that are less than an hour old.

```json
{ "ok": true, "deleted": 2, "failed": 0 }
```

---

## 6. Clean-up

The database calls `cleanup-uploads` at 17 minutes past every hour. One job covers both expired and abandoned files.

1. Files past their date become `expired`. A file that is being submitted at that moment is locked, so it is skipped.
2. Every version of up to 200 files is deleted from Backblaze. Without a version ID, Backblaze only hides a file and it still uses space.
3. Files less than an hour old wait for a later run. Until its upload link runs out, a file could be sent again after it was deleted.
4. Only files that Backblaze confirms become `deleted`. The others are tried again the next hour, and the Files page shows how many there are.

---

## 7. Working Without Backblaze

`scripts/local-storage.js` stands in for the bucket on your computer. It checks links as strictly as Backblaze does, and keeps files in memory.

**Test the whole path.** Run this after changing any upload function, because the checks on GitHub do not start Edge Functions:

```sh
npm run db:start
node scripts/test-uploads.js
```

**Use the upload box in the browser.** Start the stand-in, put the lines it prints in `supabase/functions/.env`, then start the functions:

```sh
node scripts/local-storage.js
npx supabase functions serve
```

The links use the name `host.docker.internal`. If your browser cannot open it, add `127.0.0.1 host.docker.internal` to `/etc/hosts`.

---

## 8. Using the Upload Box

Put `FormUploadsProvider` around the whole form, so that uploads carry on when the respondent moves to another page. Inside it, a file question is one line in `Question.tsx`:

```tsx
case "file":
  return <FileUploadField question={question} error={props.error} />;
```

```tsx
<FormUploadsProvider
  formId={form.id}
  formVersion={form.version}
  saved={savedUploads} // from the saved progress, or null
  onSave={saveUploads} // keep with the saved progress
  onAnswer={onAnswer} // the same function the other questions use
>
  <FormRenderer … />
</FormUploadsProvider>
```

- `onSave` and `onAnswer` must keep the same identity between renders (`useCallback`).
- `savedUploads.sessionId` goes to `submit-form` as `uploadSessionId`. Never show it or log it.
- `useFormUploads().busy` is true while a file is being sent. Keep the submit button disabled until it is false.
- When `submit-form` refuses files, pass its `uploads` list to `useFormUploads().refuse()`.
- For "Submit another response", give the provider a new `key` and `saved={null}`.

---

## 9. Still to Connect

| What                                             | Waits for                                                   |
| ------------------------------------------------ | ----------------------------------------------------------- |
| Bucket, caps, CORS rule and key                  | The club's Backblaze account                                |
| The upload box in the form page                  | The public form page, section 8                             |
| Attaching files on submission, `FORM_FULL` check | `form_responses`. See [responses](./contracts/responses.md) |
| The Files page at `/admin/files`                 | Login, routing and the admin layout                         |
| Turnstile and rate limits                        | Phase 2. `turnstileToken` is ignored until then             |
