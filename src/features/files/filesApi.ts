import { getSupabaseClient } from "../../lib/supabase";
import { callFunction } from "../uploads/callFunction";
import { downloadName } from "./downloadName";

export const FILE_STATUSES = {
  attached: "Stored",
  uploaded: "Not submitted",
  pending: "Uploading",
  expired: "Waiting to be deleted",
  failed: "Rejected",
  deleted: "Deleted",
} as const;

export type FileStatus = keyof typeof FILE_STATUSES;

export interface StorageSummary {
  readonly limits: {
    readonly warningBytes: number;
    readonly criticalBytes: number;
    readonly stopBytes: number;
  };
  readonly usedBytes: number;
  readonly fileCount: number;
  /** Files that Backblaze has not managed to delete yet. */
  readonly failedCleanups: number;
  readonly forms: readonly {
    readonly formId: string;
    /** Null when the form was deleted. */
    readonly title: string | null;
    readonly fileCount: number;
    readonly usedBytes: number;
  }[];
}

export interface FormFile {
  readonly id: string;
  readonly formId: string;
  readonly formTitle: string | null;
  readonly responseId: string | null;
  readonly question: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly status: FileStatus;
  readonly createdAt: string;
  /** Null while the file has no deletion date. */
  readonly expiresAt: string | null;
  readonly deletedAt: string | null;
  readonly cleanupError: string | null;
}

export interface FileFilters {
  readonly search: string;
  readonly formId: string;
  readonly status: string;
  readonly mimeType: string;
  /** Days in India, as YYYY-MM-DD. Both are included. */
  readonly from: string;
  readonly to: string;
}

export const PAGE_SIZE = 25;

const startOfDay = (day: string) => new Date(`${day}T00:00:00+05:30`);
const endOfDay = (day: string) =>
  new Date(startOfDay(day).getTime() + 24 * 60 * 60 * 1000);

async function callDatabase<T>(
  name: string,
  values: Record<string, unknown> = {},
): Promise<T> {
  const { data, error } = await getSupabaseClient().rpc(name, values);
  if (error) throw new Error(error.message);
  return data as T;
}

export function getStorageSummary() {
  return callDatabase<StorageSummary>("get_storage_summary");
}

/** One page of files, newest first. Pages are counted from 0. */
export function listFiles(filters: FileFilters, page: number) {
  return callDatabase<{ total: number; files: readonly FormFile[] }>(
    "list_form_uploads",
    {
      p_search: filters.search || null,
      p_form_id: filters.formId || null,
      p_status: filters.status || null,
      p_mime_type: filters.mimeType || null,
      p_sent_from: filters.from ? startOfDay(filters.from).toISOString() : null,
      p_sent_before: filters.to ? endOfDay(filters.to).toISOString() : null,
      p_limit: PAGE_SIZE,
      p_offset: page * PAGE_SIZE,
    },
  );
}

/** Keeps files until the end of a day. Returns how many dates moved later. */
export function keepFilesLonger(ids: readonly string[], day: string) {
  return callDatabase<number>("extend_upload_retention", {
    p_upload_ids: ids,
    p_keep_until: endOfDay(day).toISOString(),
  });
}

/** Deletes files. Any that fail are tried again by the hourly clean-up. */
export async function deleteFiles(ids: readonly string[]) {
  const reply = await callFunction<{ deleted: number; failed: number }>(
    "delete-upload",
    { uploadIds: ids },
  );
  if (!reply.ok) throw new Error(reply.error);
  return reply;
}

/**
 * Saves a file to this computer. It is never opened in the browser, because
 * it comes from a stranger.
 */
export async function downloadFile(file: FormFile): Promise<void> {
  const reply = await callFunction<{ files: readonly { url: string }[] }>(
    "create-download-urls",
    { uploadIds: [file.id] },
  );
  if (!reply.ok) throw new Error(reply.error);
  const link = reply.files[0];
  if (!link) throw new Error("This file can no longer be downloaded.");

  const response = await fetch(link.url);
  if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
  const content = await response.blob();

  const url = URL.createObjectURL(
    new Blob([content], { type: "application/octet-stream" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = downloadName(
    [file.formTitle ?? "", file.responseId?.slice(0, 8) ?? ""],
    file,
  );
  anchor.click();
  URL.revokeObjectURL(url);
}
