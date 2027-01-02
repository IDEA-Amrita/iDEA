/**
 * Deletes files for an admin, before their date. See docs/storage.md,
 * section 5.
 */

import { callerDatabase, isRefused, unwrap } from "../_shared/database.ts";
import { deleteFiles, type ExpiredFile } from "../_shared/deleteFiles.ts";
import { fail, readUploadIds, serveJson } from "../_shared/http.ts";
import { connectStorage } from "../_shared/storage.ts";

serveJson(async (body, request) => {
  const uploadIds = readUploadIds(body);
  if (!uploadIds) return fail("INVALID_REQUEST");

  const storage = connectStorage();
  // The database checks that the caller is an admin, and records the deletion
  // in the audit log under their name.
  const expired = await callerDatabase(request).rpc("expire_form_uploads", {
    p_upload_ids: uploadIds,
  });
  if (isRefused(expired)) return fail("NOT_ALLOWED");
  const files = unwrap(expired) as ExpiredFile[];
  return { ok: true, ...(await deleteFiles(storage, files)) };
});
