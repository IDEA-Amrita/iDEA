# Responses Contract

Defines what the responses table must hold for the responses page, exports and uploads. Background: [specification](../specification.md) §5 and §6.

| Part                                           | Owner      |
| ---------------------------------------------- | ---------- |
| `form_responses`, `submit_form_response`       | Shivaditya |
| `form_response_notes`, responses page, exports | Navikesh   |
| `form_uploads`, `attach_form_uploads`          | Navikesh   |

Later changes need review from both.

---

## 1. `form_responses`

| Column          | Type          | Rule                                                                                              |
| --------------- | ------------- | ------------------------------------------------------------------------------------------------- |
| `id`            | `uuid`        | Primary key                                                                                       |
| `form_id`       | `uuid`        | References `forms`; deleted with the form                                                         |
| `form_version`  | `integer`     | The version that was answered. Together with `form_id`, references `form_versions`                |
| `submission_id` | `uuid`        | Unique per form                                                                                   |
| `reference`     | `text`        | Unique                                                                                            |
| `answers`       | `jsonb`       | An object, by question ID, in the formats of the [submission contract](./submission.md) section 2 |
| `status_id`     | `text`        | A status of the form, or null. No foreign key, because saving a form re-creates its statuses      |
| `tags`          | `text[]`      | Empty by default                                                                                  |
| `submitted_at`  | `timestamptz` | Server time                                                                                       |
| `updated_at`    | `timestamptz` | Changes with the status or the tags                                                               |

- **Index** on `form_id`, `submitted_at` (newest first) and `id`, for pages in a stable order. Other indexes are added with the queries that need them.
- **Access:** admins can read. Nobody writes directly: responses are stored by `submit_form_response`, and changed or deleted by functions that also write the audit log.
- **Form version:** when a question was forgotten, everyone fills in the form again. One person can then have two responses, so the responses page shows the version of each one.

---

## 2. `form_response_notes`

| Column         | Type          | Rule                                         |
| -------------- | ------------- | -------------------------------------------- |
| `id`           | `uuid`        | Primary key                                  |
| `response_id`  | `uuid`        | References `form_responses`; deleted with it |
| `author_id`    | `uuid`        | The admin; null if the account is deleted    |
| `author_email` | `text`        | Kept after the account is deleted            |
| `body`         | `text`        | 1 to 5,000 characters                        |
| `created_at`   | `timestamptz` | Server time                                  |

Only admins can read notes. Respondents never see them.

---

## 3. Attaching files

`submit_form_response` calls this function in its own transaction, before it stores the response:

```sql
v_attached := public.attach_form_uploads(
  v_response_id,        -- the ID the new response will get
  p_form_id,
  p_form_version,
  p_upload_session_id,  -- or null
  p_uploads             -- [{ "fieldId", "uploadId" }]
);
if not (v_attached ->> 'ok')::boolean then
  return v_attached;
end if;
```

- It attaches every file or none. A refusal is a complete `INVALID_ANSWERS` reply, ready to send back.
- Call it even when there are no files, because it also ends the upload session.
- It checks the form, question, session, state, expiry and the file limit of the answered version. It does not check whether the form is open.

---

## 4. When the table exists

1. **Deleting a response** must expire its files, so that clean-up removes them. `form_uploads.response_id` has no foreign key, because the record of a file outlives the response. A trigger on `form_responses` does this instead, like `trg_forms_expire_uploads` does for forms.
2. **`FORM_FULL`** is added to `create-upload-url`: all stored responses count towards the capacity.
