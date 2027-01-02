/**
 * Checks that a file arrived and is what was declared. See
 * docs/contracts/submission.md, section 3.2.
 */

import { serverDatabase, unwrap } from "../_shared/database.ts";
import {
  fail,
  isUuid,
  serveJson,
  type ErrorCode,
  type Reply,
} from "../_shared/http.ts";
import { connectStorage } from "../_shared/storage.ts";

type Upload =
  | {
      ok: true;
      uploadId: string;
      status: "pending" | "uploaded";
      objectKey: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
    }
  | { ok: false; error: ErrorCode };

/** What the page gets. The storage path stays on the server. */
function toReply(upload: Upload): Reply {
  if (!upload.ok) return fail(upload.error);
  const { uploadId, fileName, sizeBytes } = upload;
  return { ok: true, uploadId, fileName, sizeBytes };
}

serveJson(async ({ uploadId, uploadSessionId }) => {
  if (!isUuid(uploadId) || !isUuid(uploadSessionId)) {
    return fail("INVALID_REQUEST");
  }

  const database = serverDatabase();
  const owner = {
    p_upload_id: uploadId,
    p_upload_session_id: uploadSessionId,
  };
  const upload = unwrap(await database.rpc("get_form_upload", owner)) as Upload;
  if (!upload.ok || upload.status === "uploaded") return toReply(upload);

  const storage = connectStorage();
  const file = await storage.find(upload.objectKey);
  if (!file) return fail("FILE_NOT_RECEIVED");

  if (
    file.sizeBytes !== upload.sizeBytes ||
    file.mimeType.toLowerCase() !== upload.mimeType.toLowerCase()
  ) {
    const { error } = await database.rpc("fail_form_upload", owner);
    if (error) throw new Error(`Database: ${error.message}`);
    try {
      await storage.deleteFile(upload.objectKey);
    } catch (error) {
      // Clean-up tries again later.
      console.error(error instanceof Error ? error.message : "Unknown error");
    }
    return fail("FILE_MISMATCH");
  }

  return toReply(
    unwrap(
      await database.rpc("complete_form_upload", {
        ...owner,
        p_object_version_id: file.versionId,
      }),
    ) as Upload,
  );
});
