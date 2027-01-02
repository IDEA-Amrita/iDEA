import { serverDatabase, unwrap } from "./database.ts";
import type { FormStorage } from "./storage.ts";

const AT_ONCE = 5;

export interface ExpiredFile {
  id: string;
  objectKey: string;
}

/**
 * Deletes files that are already marked as expired, and records each result.
 * A file is only marked as deleted once Backblaze confirms it. The others stay
 * expired, and the next clean-up tries them again.
 */
export async function deleteFiles(
  storage: FormStorage,
  files: readonly ExpiredFile[],
): Promise<{ deleted: number; failed: number }> {
  const deleted: string[] = [];
  const failed: Record<string, string> = {};
  const queue = [...files];

  async function work() {
    for (let file = queue.shift(); file; file = queue.shift()) {
      try {
        await storage.deleteFile(file.objectKey);
        deleted.push(file.id);
      } catch (error) {
        failed[file.id] = error instanceof Error ? error.message : "Unknown";
      }
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work));

  const { error } = await serverDatabase().rpc("finish_upload_cleanup", {
    p_deleted: deleted,
    p_failed: failed,
  });
  if (error) throw new Error(`Database: ${error.message}`);
  return { deleted: deleted.length, failed: Object.keys(failed).length };
}
