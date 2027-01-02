/**
 * Approves one file, holds space for it and returns a link to send it to.
 * See docs/contracts/submission.md, section 3.1.
 *
 * Turnstile and rate limits come in Phase 2, so `turnstileToken` is ignored.
 */

import {
  checkFile,
  fileLimits,
} from "../../../src/features/uploads/fileRules.ts";
import type { FileFieldConfig } from "../../../src/features/forms/shared/types.ts";
import { serverDatabase, unwrap } from "../_shared/database.ts";
import {
  fail,
  isObject,
  isUuid,
  serveJson,
  type ErrorCode,
  type Failure,
  type JsonObject,
} from "../_shared/http.ts";
import { connectStorage } from "../_shared/storage.ts";

interface UploadRequest {
  formId: string;
  formVersion: number;
  fieldId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadSessionId: string | null;
  replacesUploadId: string | null;
}

interface FormRow {
  status: string;
  opens_at: string | null;
  closes_at: string | null;
  published_version: number | null;
}

type Reservation =
  | {
      ok: true;
      uploadId: string;
      uploadSessionId: string;
      objectKey: string;
    }
  | { ok: false; error: ErrorCode };

function isText(value: unknown, maxLength: number): value is string {
  return (
    typeof value === "string" && value.length > 0 && value.length <= maxLength
  );
}

function readRequest(body: JsonObject): UploadRequest | null {
  const { formId, formVersion, fieldId, fileName, mimeType, sizeBytes } = body;
  const uploadSessionId = body.uploadSessionId ?? null;
  const replacesUploadId = body.replacesUploadId ?? null;
  const valid =
    isUuid(formId) &&
    Number.isInteger(formVersion) &&
    Number(formVersion) > 0 &&
    Number(formVersion) < 2 ** 31 &&
    isText(fieldId, 200) &&
    // Postgres cannot store the zero character.
    isText(fileName, 255) &&
    !fileName.includes("\0") &&
    isText(mimeType, 200) &&
    Number.isSafeInteger(sizeBytes) &&
    Number(sizeBytes) >= 0 &&
    (uploadSessionId === null || isUuid(uploadSessionId)) &&
    (replacesUploadId === null || isUuid(replacesUploadId));
  return valid
    ? ({
        formId,
        formVersion,
        fieldId,
        fileName,
        mimeType,
        sizeBytes,
        uploadSessionId,
        replacesUploadId,
      } as UploadRequest)
    : null;
}

/** Whether the form takes uploads at this moment. */
function checkOpen(form: FormRow): Failure | null {
  const now = Date.now();
  if (form.status === "closed") return fail("FORM_CLOSED");
  if (form.closes_at && Date.parse(form.closes_at) <= now) {
    return fail("FORM_CLOSED");
  }
  const waiting = form.opens_at
    ? Date.parse(form.opens_at) > now
    : form.status === "scheduled";
  return waiting ? fail("FORM_NOT_OPEN", { opensAt: form.opens_at }) : null;
}

/** The limits of a file question, or null if the version has no such one. */
function findLimits(snapshot: unknown, fieldId: string) {
  const items = isObject(snapshot) ? snapshot.items : null;
  const question = Array.isArray(items)
    ? items.find((item) => isObject(item) && item.id === fieldId)
    : null;
  return isObject(question) && question.type === "file"
    ? fileLimits((question.config ?? {}) as Partial<FileFieldConfig>)
    : null;
}

serveJson(async (body) => {
  const upload = readRequest(body);
  if (!upload) return fail("INVALID_REQUEST");

  const database = serverDatabase();
  const [formResult, versionResult] = await Promise.all([
    database
      .from("forms")
      .select("status, opens_at, closes_at, published_version")
      .eq("id", upload.formId),
    database
      .from("form_versions")
      .select("snapshot")
      .eq("form_id", upload.formId)
      .eq("version", upload.formVersion),
  ]);

  const form = unwrap(formResult)[0] as FormRow | undefined;
  if (!form || form.status === "draft" || form.published_version === null) {
    return fail("FORM_NOT_FOUND");
  }
  const version = unwrap(versionResult)[0];
  if (!version) return fail("VERSION_NOT_FOUND");

  const closed = checkOpen(form);
  if (closed) return closed;

  // The limits of the version the respondent opened, even if a newer one is
  // live.
  const limits = findLimits(version.snapshot, upload.fieldId);
  if (!limits) return fail("INVALID_REQUEST");
  const problem = checkFile(upload, limits);
  if (problem) return fail(problem);

  const storage = connectStorage();
  const reservation = unwrap(
    await database.rpc("reserve_form_upload", {
      p_form_id: upload.formId,
      p_field_id: upload.fieldId,
      p_file_name: upload.fileName,
      p_mime_type: upload.mimeType,
      p_size_bytes: upload.sizeBytes,
      p_max_files: limits.maxFiles,
      p_upload_session_id: upload.uploadSessionId,
      p_replaces_upload_id: upload.replacesUploadId,
    }),
  ) as Reservation;
  if (!reservation.ok) return fail(reservation.error);

  const { uploadUrl, expiresAt } = await storage.uploadUrl(
    reservation.objectKey,
    upload.mimeType,
    upload.sizeBytes,
  );
  return {
    ok: true,
    uploadId: reservation.uploadId,
    uploadSessionId: reservation.uploadSessionId,
    uploadUrl,
    headers: { "Content-Type": upload.mimeType },
    expiresAt,
  };
});
