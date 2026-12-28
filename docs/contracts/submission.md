# Submission and Upload Contract

Defines what the form page, the Edge Functions and the database send to each other when a form is submitted. Background: [specification](../specification.md) §3 and §4.

| Part                                                    | Owner      |
| ------------------------------------------------------- | ---------- |
| Form page, `submit-form`, `submit_form_response`        | Shivaditya |
| `create-upload-url`, `verify-upload`, upload attachment | Navikesh   |

Later changes need review from both. Answer formats (section 2) also need review from Nithin.

---

## 1. Overview

```mermaid
sequenceDiagram
  participant P as Form page
  participant U as Upload functions
  participant B as Backblaze B2
  participant S as submit-form
  participant D as Postgres
  P->>U: create-upload-url
  U-->>P: Upload ID, session ID and signed URL
  P->>B: File
  P->>U: verify-upload
  U-->>P: File accepted
  P->>S: Answers, form version and upload IDs
  S->>D: submit_form_response
  D-->>S: Reference
  S-->>P: Reference
```

- All requests are `POST` with a JSON body.
- A successful reply has `"ok": true`. A failed reply has `"ok": false` and an `error` code from section 6.
- The page shows its own message for each code. Codes never change once in use.
- Unknown extra fields in a request are ignored. A page that receives an unknown code treats it as `SERVER_ERROR`.
- All times are the server's, in UTC. The respondent's clock is never used.
- Requests are accepted from the site's own addresses only (CORS). Answers, tokens and session IDs are never logged.

---

## 2. Answers

`answers` is an object with one entry per answered question, using the question ID as the key.

| Field type                           | Value                                               | Example                         |
| ------------------------------------ | --------------------------------------------------- | ------------------------------- |
| `text`, `textarea`, `email`, `phone` | Text                                                | `"Ravi"`                        |
| `number`, `rating`                   | Number                                              | `4`                             |
| `checkbox`                           | `true` or `false`                                   | `true`                          |
| `date`                               | `YYYY-MM-DD`                                        | `"2027-01-15"`                  |
| `time`                               | `HH:MM`, 24-hour                                    | `"14:30"`                       |
| `select`, `radio`                    | Option ID, or an "Other" answer                     | `"opt_cse"`                     |
| `multiselect`                        | List of option IDs, with at most one "Other" answer | `["opt_cse", "other:Robotics"]` |
| `file`                               | List of upload IDs                                  | `["7d0c…"]`                     |

### 2.1 Rules for values

- **No answer:** the question is left out, or its value is `null`, blank text or an empty list. For a checkbox, `false` also counts as no answer, so a required checkbox must be ticked. `0` is an answer.
- **Limits** such as minimum length or number of choices apply only to questions that are answered.
- **Text** has spaces removed from both ends and invisible control characters removed before it is checked and stored. Line breaks are allowed only in `textarea`.
- **Text length** is limited to 500 characters, or 5,000 for `textarea`, when the question sets no limit.
- **Patterns** must match the whole value.
- **Phone numbers** have 7 to 15 digits, with an optional `+`, spaces, hyphens and brackets.
- **Numbers** are sent as numbers, not text. Ratings are whole numbers.
- **Dates** must exist, so `2027-02-30` is rejected.
- **Lists** cannot contain the same value twice.

### 2.2 "Other" answers

- Stored in the same question's answer as `other:` followed by the typed text, such as `"other:Robotics"`. Option IDs never start with `other:`.
- Accepted only when the question has `allowOther`.
- The text must be 1 to 200 characters. It is kept as typed, even if it matches the label of an option.
- In logic rules it counts as an answer that matches none of the options.

### 2.3 Hidden and skipped questions

- Rules are evaluated in form order. A hidden or skipped question counts as unanswered in every later rule, even if it was answered earlier.
- Its answer is removed without being checked, and its files are not attached.
- A check on a question that does not exist counts as unanswered. An action whose target does not exist does nothing.
- A submission with no answers is accepted if no visible question is required.

---

## 3. Uploading a file

### 3.1 `create-upload-url`

```json
{
  "formId": "…",
  "formVersion": 3,
  "fieldId": "resume",
  "fileName": "Resume.pdf",
  "mimeType": "application/pdf",
  "sizeBytes": 284113,
  "uploadSessionId": null,
  "replacesUploadId": null,
  "turnstileToken": "…"
}
```

| Field              | Rule                                                                                                                          |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `uploadSessionId`  | `null` for the first file. The reply contains a new session ID, which is sent with every later upload and with the submission |
| `turnstileToken`   | Required when `uploadSessionId` is `null`; otherwise `null`                                                                   |
| `replacesUploadId` | The upload this file replaces, which must be in the same session and question; otherwise `null`                               |

The function checks that the form is open and not full, that the field is a file question in that version, and the file's type, size and count. It then reserves storage in one transaction, so that simultaneous requests cannot exceed the storage limit.

- Limits come from the file question in that version. A missing limit uses the default in `types.ts`.
- `fileName` is 1 to 255 characters. It is only used for display and downloads, never in the storage path.
- An empty file is rejected.

```json
{
  "ok": true,
  "uploadId": "7d0c…",
  "uploadSessionId": "c1f2…",
  "uploadUrl": "https://…",
  "headers": { "Content-Type": "application/pdf" },
  "expiresAt": "2027-01-15T09:10:00Z"
}
```

The page sends the file to `uploadUrl` with `PUT` and exactly the given `headers`. The URL works for 10 minutes.

The session ID is a random UUID created by the server. It proves that the files belong to this respondent, so it is shared with nobody else. The page keeps it with the saved progress.

- A session belongs to one form and one submission. It ends when the response is stored, or 24 hours after its last upload.
- A session can start at most 50 uploads, including replacements.

**Replacing a file:** the old file stops counting towards the limit immediately, but expires only when the new one is verified. If the new upload fails, the old file can still be submitted.

### 3.2 `verify-upload`

```json
{ "uploadId": "7d0c…", "uploadSessionId": "c1f2…" }
```

The function checks the size, type and version of the stored file. A file that does not match is deleted.

```json
{
  "ok": true,
  "uploadId": "7d0c…",
  "fileName": "Resume.pdf",
  "sizeBytes": 284113
}
```

- Only a verified upload ID can be used in `answers`.
- Verifying the same upload again gives the same reply.
- Verification works even if the form has closed in the meantime. The submission itself is still rejected.
- The verified version of the file is recorded. Using the same URL again does not change it.
- The type checked is the one stored with the file. Contents are not scanned, so admins always receive files as downloads and never opened in the page.

### 3.3 Upload states

| State      | Meaning                                                              | Next                              |
| ---------- | -------------------------------------------------------------------- | --------------------------------- |
| `pending`  | Storage reserved, file not verified                                  | `uploaded`, `failed` or `expired` |
| `uploaded` | Verified, not submitted                                              | `attached` or `expired`           |
| `attached` | Belongs to a stored response                                         | `expired`                         |
| `failed`   | Did not match what was declared                                      | `deleted`                         |
| `expired`  | Replaced, abandoned, past its retention, or its response was deleted | `deleted`                         |
| `deleted`  | Removed from B2; the record is kept                                  | —                                 |

A `pending` upload expires after 1 hour, and an `uploaded` one after 24 hours without a submission. A file removed by the respondent is left out of `answers` and expires the same way.

Clean-up locks each upload and checks its state again before deleting it, so a file being submitted at that moment is never removed. Reserved storage is released when an upload fails or is deleted.

---

## 4. Submitting

### 4.1 `submit-form`

```json
{
  "submissionId": "0b9e…",
  "formId": "…",
  "formVersion": 3,
  "answers": {
    "name": "Ravi",
    "department": "other:Robotics",
    "resume": ["7d0c…"]
  },
  "uploadSessionId": "c1f2…",
  "turnstileToken": "…"
}
```

| Field             | Rule                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------- |
| `submissionId`    | UUID created by the page once per submission, kept with the saved progress and reused on every retry |
| `formVersion`     | The version the respondent opened. Older published versions are accepted while the form is open      |
| `uploadSessionId` | `null` if no file was uploaded                                                                       |
| `turnstileToken`  | A new token for every attempt, including retries                                                     |

```json
{ "ok": true, "reference": "K7M4-Q2XP", "submittedAt": "2027-01-15T09:12:41Z" }
```

`reference` is a random, unique code shown on the success page. It avoids characters that look alike and does not give access to the response.

**Retries:** if a response with the same `submissionId` is already stored for the form, the original reply is returned with `"repeated": true` and nothing new is saved. This also applies if the form has since closed or filled up. Answers changed after the first attempt are not saved, and the page says so.

**Places** are not held while someone fills in the form. The last place goes to the first submission that is stored.

### 4.2 Checks in `submit-form`

Performed in this order. The first failure ends the request, except that all invalid answers are reported together.

1. Request size, up to 256 KB, and shape
2. Rate limit
3. Turnstile token. If Turnstile cannot be reached, the request fails with `SERVER_ERROR`
4. A response with the same `submissionId`: return the original reply and stop
5. The form version exists, and the form is open and not full. This is an early check, so that nobody corrects answers for a closed form
6. Every key in `answers` is a question in that version
7. Logic rules, evaluated again on the server. Answers to hidden and skipped questions are removed
8. Required visible questions, answer formats, options, limits and patterns

### 4.3 Checks in `submit_form_response`

`submit-form` is the only caller. Everything happens in one transaction with the form row locked, so two people cannot take the last place.

| Argument              | Type      | Content                                                                   |
| --------------------- | --------- | ------------------------------------------------------------------------- |
| `p_submission_id`     | `uuid`    | From the request                                                          |
| `p_form_id`           | `uuid`    | From the request                                                          |
| `p_form_version`      | `integer` | From the request                                                          |
| `p_answers`           | `jsonb`   | Answers after section 4.2                                                 |
| `p_uploads`           | `jsonb`   | List of `{ "fieldId", "uploadId" }` taken from the remaining file answers |
| `p_upload_session_id` | `uuid`    | From the request, or `null`                                               |

1. A response with the same `submissionId`: return its reference and stop
2. The form exists, is not a draft, and has that published version
3. The form is open: its status is `published` or `scheduled`, its opening time, if any, has passed, and its closing time, if any, has not. A `scheduled` form without an opening time is not open
4. The number of stored responses is below the capacity, if there is one
5. Every upload is attached as described in section 5
6. The response is stored with the form's default status, or without a status if there is no default

- Status, opening and closing times and capacity are the ones in force now, not those of the version being answered.
- The time that counts is when the database handles the submission. There is no extra time after closing.
- All stored responses count towards the capacity, whatever their status. Deleting a response frees its place.
- If the capacity is lowered below the number of responses, the form is full and existing responses are kept.

The function returns the same values as `submit-form`.

---

## 5. Attaching uploads

Each upload in `p_uploads` must:

- belong to the same form, field and upload session
- be in the `uploaded` state and not expired
- be within the field's file limit

The upload then becomes `attached`, with its `response_id` and its expiry set from the form's current retention setting. If the form has no closing time, the expiry is set when the form closes.

If any upload fails, nothing is saved and the reply is `INVALID_ANSWERS`. The other uploads stay `uploaded`, so only the failed files need to be uploaded again.

---

## 6. Error codes

### 6.1 Request errors

| Code                | HTTP | Meaning                                                                 | Used by                            |
| ------------------- | ---- | ----------------------------------------------------------------------- | ---------------------------------- |
| `INVALID_REQUEST`   | 400  | Missing or wrongly shaped data, or an unknown question                  | All                                |
| `BOT_CHECK_FAILED`  | 403  | Turnstile token missing, used or rejected                               | `submit-form`, `create-upload-url` |
| `FORM_NOT_FOUND`    | 404  | No such form, it was deleted, or it is a draft                          | `submit-form`, `create-upload-url` |
| `VERSION_NOT_FOUND` | 409  | The form has no such published version                                  | `submit-form`, `create-upload-url` |
| `FORM_NOT_OPEN`     | 409  | Opens later; includes `opensAt`, or `null` if there is no date          | `submit-form`, `create-upload-url` |
| `FORM_CLOSED`       | 409  | Closed, or past its closing time                                        | `submit-form`, `create-upload-url` |
| `FORM_FULL`         | 409  | No places left                                                          | `submit-form`, `create-upload-url` |
| `REQUEST_TOO_LARGE` | 413  | Body over the size limit                                                | All                                |
| `INVALID_ANSWERS`   | 422  | One or more answers rejected; see section 6.3                           | `submit-form`                      |
| `RATE_LIMITED`      | 429  | Too many requests; includes `retryAfterSeconds`                         | All                                |
| `SERVER_ERROR`      | 500  | Unexpected failure, or B2 or Turnstile cannot be reached. Safe to retry | All                                |

### 6.2 Upload errors

| Code                    | HTTP | Meaning                                                                             | Used by                              |
| ----------------------- | ---- | ----------------------------------------------------------------------------------- | ------------------------------------ |
| `UPLOAD_NOT_FOUND`      | 404  | No such upload in this session                                                      | `create-upload-url`, `verify-upload` |
| `FILE_NOT_RECEIVED`     | 409  | The file has not reached B2; upload it again                                        | `verify-upload`                      |
| `TOO_MANY_FILES`        | 409  | The field's file limit, or the session's upload limit, is reached                   | `create-upload-url`                  |
| `UPLOAD_EXPIRED`        | 409  | The upload has expired; upload the file again                                       | `create-upload-url`, `verify-upload` |
| `UPLOAD_SESSION_ENDED`  | 409  | The session has ended; start again with `uploadSessionId` as `null` and a new token | `create-upload-url`, `verify-upload` |
| `FILE_EMPTY`            | 422  | The file has no content                                                             | `create-upload-url`                  |
| `FILE_TOO_LARGE`        | 422  | Over the field's size limit                                                         | `create-upload-url`                  |
| `FILE_TYPE_NOT_ALLOWED` | 422  | Type not accepted by the field                                                      | `create-upload-url`                  |
| `FILE_MISMATCH`         | 422  | The stored file differs from what was declared, and was deleted                     | `verify-upload`                      |
| `STORAGE_FULL`          | 507  | No storage left for new files                                                       | `create-upload-url`                  |

### 6.3 Answer errors

`INVALID_ANSWERS` includes one code per question, so the page can mark each one:

```json
{
  "ok": false,
  "error": "INVALID_ANSWERS",
  "fields": { "name": "REQUIRED", "resume": "UPLOAD_EXPIRED" },
  "uploads": ["7d0c…"]
}
```

`uploads` lists the files that failed, for questions with more than one file. It is left out when no file failed.

| Code                    | Meaning                                                                                                         |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- |
| `REQUIRED`              | Visible required question without an answer                                                                     |
| `WRONG_FORMAT`          | Wrong type of value, an invalid email, phone, date or time, too many decimals, or a pattern that does not match |
| `DOMAIN_NOT_ALLOWED`    | Email address outside the allowed domains                                                                       |
| `INVALID_OPTION`        | Not an option of the question, or "Other" where it is not allowed                                               |
| `TOO_SHORT`, `TOO_LONG` | Outside the text length limits, including the text of an "Other" answer                                         |
| `OUT_OF_RANGE`          | Number, rating, date or time outside its limits                                                                 |
| `TOO_FEW`, `TOO_MANY`   | Outside the number of choices or files allowed                                                                  |
| `UPLOAD_INVALID`        | Not verified, or belongs to another form, question or respondent                                                |
| `UPLOAD_EXPIRED`        | The file is no longer stored; upload it again                                                                   |

---

## 7. What the page does

The respondent's answers stay on the page and in saved progress until the server replies with `"ok": true`.

| Situation                                                               | Page behaviour                                                                                                                          |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Submit pressed more than once                                           | The button is disabled while a request is running                                                                                       |
| No reply within 30 seconds, a reply that is not JSON, or `SERVER_ERROR` | Say that it is not known whether the response was saved. Retry with the same `submissionId`, the same answers and a new Turnstile token |
| Page closed or reloaded before a reply                                  | The `submissionId` is kept in saved progress, so submitting again does not store the response twice                                     |
| `"repeated": true`                                                      | Show the success page, and say that the first version of the answers was saved                                                          |
| `INVALID_ANSWERS`                                                       | Go to the first page with an error and mark each question. The same `submissionId` is used again, as nothing was stored                 |
| `RATE_LIMITED`                                                          | Wait for `retryAfterSeconds`, then allow another attempt                                                                                |
| `BOT_CHECK_FAILED`                                                      | Get a new token and try once more, then show a message                                                                                  |
| `FORM_CLOSED`, `FORM_FULL`, `FORM_NOT_OPEN`, `FORM_NOT_FOUND`           | Show the matching message. Submitting is disabled                                                                                       |
| `VERSION_NOT_FOUND`, `INVALID_REQUEST`                                  | Ask the respondent to reload the page. Saved progress is kept                                                                           |
| Upload URL expired or upload interrupted                                | Request a new URL with `replacesUploadId` set to the interrupted upload                                                                 |
| File expired after the respondent returned                              | Keep the other answers and ask for the file again                                                                                       |
| Submit pressed while a file is uploading                                | Submitting is disabled until every upload is verified, failed or removed                                                                |
| "Submit another response"                                               | Start with a new `submissionId` and no upload session                                                                                   |

---

## 8. Database requirements

- `form_responses` has a unique `submission_id` per form and a unique `reference`, along with the form version. If a new `reference` is already taken, another one is created.
- `form_responses` stores the ID of its status without a cascading foreign key, because saving a form deletes and re-creates its rows in `form_response_statuses`.
- Deleting a form or a response must not delete its rows in `form_uploads`. The rows are marked `expired`, so that clean-up can still find and remove the files.
- `submit_form_response` can be executed only by the service role. The public has no direct access to `form_responses` or `form_uploads`.
- `submit-form` reads the published version from `form_versions` by form ID and version number, never from the draft tables.
- One response per person is checked in the browser only, when `allowMultipleResponses` is off. The server does not reject a second response from the same person.
