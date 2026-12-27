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

- **"Other" answers** are stored in the same question's answer as `other:` followed by the typed text, such as `"other:Robotics"`. They are accepted only when the question has `allowOther`. The text must be 1 to 200 characters.
- **Option IDs** never start with `other:`.
- **No answer:** the question is left out, or its value is `null`, blank text or an empty list. For a checkbox, `false` also counts as no answer, so a required checkbox must be ticked.
- **Text** has spaces removed from both ends before it is checked and stored.
- **Lists** cannot contain the same value twice.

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
| `turnstileToken`   | Required for the first file; `null` once there is a session                                                                   |
| `replacesUploadId` | The upload this file replaces, so that it no longer counts towards the file limit; otherwise `null`                           |

The function checks that the form is open, that the field exists in that version, and the file's type, size and count. It then reserves storage.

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

The session ID is a random value created by the server. It proves that the files belong to this respondent, so it is never logged or shown.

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

Only a verified upload ID can be used in `answers`. Verifying the same upload again gives the same reply.

### 3.3 Upload states

| State      | Meaning                                   | Next                              |
| ---------- | ----------------------------------------- | --------------------------------- |
| `pending`  | Storage reserved, file not verified       | `uploaded`, `failed` or `expired` |
| `uploaded` | Verified, not submitted                   | `attached` or `expired`           |
| `attached` | Belongs to a stored response              | `expired`                         |
| `failed`   | Did not match what was declared           | `deleted`                         |
| `expired`  | Replaced, abandoned or past its retention | `deleted`                         |
| `deleted`  | Removed from B2; the record is kept       | —                                 |

A `pending` upload expires after 1 hour, and an `uploaded` one after 24 hours without a submission. A file removed by the respondent is left out of `answers` and expires the same way.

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

| Field             | Rule                                                                                            |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| `submissionId`    | UUID created by the page once per submission and reused on every retry                          |
| `formVersion`     | The version the respondent opened. Older published versions are accepted while the form is open |
| `uploadSessionId` | `null` if no file was uploaded                                                                  |
| `turnstileToken`  | A new token for every attempt, including retries                                                |

```json
{ "ok": true, "reference": "K7M4-Q2XP", "submittedAt": "2027-01-15T09:12:41Z" }
```

`reference` is a random, unique code shown on the success page. It does not give access to the response.

**Retries:** if a response with the same `submissionId` is already stored for the form, the original reply is returned and nothing new is saved. This also applies if the form has since closed or filled up.

### 4.2 Checks in `submit-form`

Performed in this order. The first failure ends the request, except that all invalid answers are reported together.

1. Request size, up to 256 KB, and shape
2. Rate limit
3. Turnstile token
4. The form version exists, and every key in `answers` is a question in it
5. Logic rules, evaluated again on the server. Answers to hidden and skipped questions are removed
6. Required visible questions, answer formats, options, limits and patterns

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
2. The version was published for this form
3. The form is published, or scheduled with its opening time passed
4. The closing time has not passed
5. The number of stored responses is below the capacity
6. Every upload is attached as described in section 5
7. The response is stored with the form's default status

Status, opening and closing times and capacity are the ones in force now, not those of the version being answered.

The function returns the same `ok`, `reference`, `submittedAt`, `error` and `fields` values as `submit-form`.

---

## 5. Attaching uploads

Each upload in `p_uploads` must:

- belong to the same form, field and upload session
- be in the `uploaded` state and not expired
- be within the field's file limit

The upload then becomes `attached`, with its `response_id` and expiry set. If any upload fails, nothing is saved.

---

## 6. Error codes

### 6.1 Request errors

| Code                | HTTP | Meaning                                                        | Used by                            |
| ------------------- | ---- | -------------------------------------------------------------- | ---------------------------------- |
| `INVALID_REQUEST`   | 400  | Missing or wrongly shaped data, or an unknown question         | All                                |
| `BOT_CHECK_FAILED`  | 403  | Turnstile token missing, used or rejected                      | `submit-form`, `create-upload-url` |
| `FORM_NOT_FOUND`    | 404  | No such form, or it is a draft                                 | `submit-form`, `create-upload-url` |
| `VERSION_NOT_FOUND` | 409  | The form has no such published version                         | `submit-form`, `create-upload-url` |
| `FORM_NOT_OPEN`     | 409  | Opens later                                                    | `submit-form`, `create-upload-url` |
| `FORM_CLOSED`       | 409  | Closed, or past its closing time                               | `submit-form`, `create-upload-url` |
| `FORM_FULL`         | 409  | No places left                                                 | `submit-form`, `create-upload-url` |
| `REQUEST_TOO_LARGE` | 413  | Body over the size limit                                       | All                                |
| `INVALID_ANSWERS`   | 422  | One or more answers rejected; see `fields`                     | `submit-form`                      |
| `RATE_LIMITED`      | 429  | Too many requests; includes `retryAfterSeconds`                | All                                |
| `SERVER_ERROR`      | 500  | Unexpected failure; safe to retry with the same `submissionId` | All                                |

### 6.2 Upload errors

| Code                    | HTTP | Meaning                                                         | Used by                              |
| ----------------------- | ---- | --------------------------------------------------------------- | ------------------------------------ |
| `UPLOAD_NOT_FOUND`      | 404  | No such upload in this session                                  | `create-upload-url`, `verify-upload` |
| `FILE_NOT_RECEIVED`     | 409  | The file has not reached B2; upload it again                    | `verify-upload`                      |
| `TOO_MANY_FILES`        | 409  | The field's file limit is reached                               | `create-upload-url`                  |
| `FILE_TOO_LARGE`        | 422  | Over the field's size limit                                     | `create-upload-url`                  |
| `FILE_TYPE_NOT_ALLOWED` | 422  | Type not accepted by the field                                  | `create-upload-url`                  |
| `FILE_MISMATCH`         | 422  | The stored file differs from what was declared, and was deleted | `verify-upload`                      |
| `STORAGE_FULL`          | 507  | No storage left for new files                                   | `create-upload-url`                  |

### 6.3 Answer errors

`INVALID_ANSWERS` includes one code per question, so the page can mark each one:

```json
{
  "ok": false,
  "error": "INVALID_ANSWERS",
  "fields": { "name": "REQUIRED", "resume": "UPLOAD_EXPIRED" }
}
```

| Code                    | Meaning                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------- |
| `REQUIRED`              | Visible required question without an answer                                           |
| `WRONG_FORMAT`          | Wrong type of value, an invalid email, date or time, or a pattern that does not match |
| `INVALID_OPTION`        | Not an option of the question, or "Other" where it is not allowed                     |
| `TOO_SHORT`, `TOO_LONG` | Outside the text length limits                                                        |
| `OUT_OF_RANGE`          | Number, rating, date or time outside its limits                                       |
| `TOO_FEW`, `TOO_MANY`   | Outside the number of choices or files allowed                                        |
| `UPLOAD_INVALID`        | Not verified, or belongs to another form, question or respondent                      |
| `UPLOAD_EXPIRED`        | The file is no longer stored; upload it again                                         |

---

## 7. Database requirements

- `form_responses` has a unique `submission_id` per form and a unique `reference`, along with the form version.
- `submit_form_response` can be executed only by the service role. The public has no direct access to `form_responses` or `form_uploads`.
- One response per person is checked in the browser only, when `allowMultipleResponses` is off. The server does not reject a second response from the same person.
