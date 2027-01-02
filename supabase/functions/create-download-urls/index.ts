/**
 * Gives an admin short-lived links to files. See docs/storage.md, section 5.
 * Only files that belong to a stored response can be downloaded.
 */

import { callerDatabase, isRefused, unwrap } from "../_shared/database.ts";
import { fail, readUploadIds, serveJson } from "../_shared/http.ts";
import { connectStorage } from "../_shared/storage.ts";

interface FileRow {
  id: string;
  object_key: string;
  object_version_id: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  status: string;
  expires_at: string | null;
}

serveJson(async (body, request) => {
  // Everything here runs with the caller's own access, never the server's.
  const database = callerDatabase(request);
  const admin = await database.rpc("is_admin");
  if (isRefused(admin) || admin.data === false) return fail("NOT_ALLOWED");
  unwrap(admin);

  const uploadIds = readUploadIds(body);
  if (!uploadIds) return fail("INVALID_REQUEST");

  const rows = unwrap(
    await database
      .from("form_uploads")
      .select(
        "id, object_key, object_version_id, original_filename, mime_type, size_bytes, status, expires_at",
      )
      .in("id", uploadIds),
  ) as FileRow[];

  const storage = connectStorage();
  const files = [];
  const skipped = [];
  for (const uploadId of uploadIds) {
    const row = rows.find(({ id }) => id === uploadId.toLowerCase());
    const expired = row?.expires_at && Date.parse(row.expires_at) <= Date.now();
    if (!row) {
      skipped.push({ uploadId, reason: "NOT_FOUND" });
    } else if (
      expired ||
      row.status === "expired" ||
      row.status === "deleted"
    ) {
      skipped.push({ uploadId, reason: "EXPIRED" });
    } else if (row.status !== "attached") {
      skipped.push({ uploadId, reason: "NOT_SUBMITTED" });
    } else {
      files.push({
        uploadId,
        fileName: row.original_filename,
        mimeType: row.mime_type,
        sizeBytes: row.size_bytes,
        ...(await storage.downloadUrl(row.object_key, row.object_version_id)),
      });
    }
  }
  return { ok: true, files, skipped };
});
