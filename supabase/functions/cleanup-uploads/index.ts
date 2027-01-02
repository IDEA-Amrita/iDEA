/**
 * Deletes expired and abandoned files from Backblaze. The database calls this
 * every hour. See docs/storage.md, section 6.
 */

import { serverDatabase, unwrap } from "../_shared/database.ts";
import { deleteFiles, type ExpiredFile } from "../_shared/deleteFiles.ts";
import { fail, serveJson } from "../_shared/http.ts";
import { connectStorage } from "../_shared/storage.ts";

async function digest(text: string): Promise<string> {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return new Uint8Array(hash).join();
}

/** Compares hashes, so the time taken says nothing about the secret. */
async function isSchedule(request: Request): Promise<boolean> {
  const secret = Deno.env.get("CLEANUP_SECRET");
  if (!secret) throw new Error("CLEANUP_SECRET is not set");
  const given = request.headers.get("x-cleanup-secret") ?? "";
  return (await digest(given)) === (await digest(secret));
}

serveJson(async (_body, request) => {
  if (!(await isSchedule(request))) return fail("NOT_ALLOWED");

  const storage = connectStorage();
  const files = unwrap(
    await serverDatabase().rpc("start_upload_cleanup"),
  ) as ExpiredFile[];
  return { ok: true, ...(await deleteFiles(storage, files)) };
});
