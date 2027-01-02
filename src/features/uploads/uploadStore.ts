import type { FileFieldItem } from "../forms/shared/types";
import { callFunction, type FunctionReply } from "./callFunction";
import { checkFile, fileLimits, mimeTypeOf } from "./fileRules.ts";
import { putFile } from "./putFile";
import { canRetry } from "./uploadMessages";

/** One file in an upload box. */
export interface UploadEntry {
  readonly key: string;
  readonly questionId: string;
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly status: "uploading" | "checking" | "done" | "failed";
  /** From 0 to 1, while uploading. */
  readonly progress: number;
  readonly uploadId: string | null;
  /** An error code, when the status is "failed". */
  readonly error: string | null;
  readonly canRetry: boolean;
}

/**
 * What to keep with the saved progress, so that a refresh does not lose files.
 * `sessionId` proves who owns them: never show it, log it or put it in a URL.
 */
export interface SavedUploads {
  readonly sessionId: string | null;
  readonly files: readonly {
    readonly questionId: string;
    readonly uploadId: string;
    readonly fileName: string;
    readonly sizeBytes: number;
  }[];
  /** Uploads the next file of the same question takes the place of. */
  readonly givenUp: readonly {
    readonly questionId: string;
    readonly uploadId: string;
  }[];
}

export interface UploadsState {
  readonly entries: readonly UploadEntry[];
  readonly saved: SavedUploads;
}

/** Whether a file takes one of the places of its question. */
export function usesPlace({ status, canRetry }: UploadEntry): boolean {
  return status !== "failed" || canRetry;
}

interface UploadLink {
  readonly uploadId: string;
  readonly uploadSessionId: string;
  readonly uploadUrl: string;
  readonly headers: Readonly<Record<string, string>>;
}

/** What is needed to send a file again. Lost on a refresh. */
interface Source {
  readonly question: FileFieldItem;
  readonly file: File;
}

/** Holds the uploads of one form while it is being filled in. */
export function createUploadStore(
  formId: string,
  formVersion: number,
  saved: SavedUploads | null,
) {
  let sessionId = saved?.sessionId ?? null;
  let givenUp = saved?.givenUp ?? [];
  let entries: readonly UploadEntry[] = (saved?.files ?? []).map((file) => ({
    ...file,
    key: file.uploadId,
    status: "done",
    progress: 1,
    error: null,
    canRetry: false,
  }));

  const sources = new Map<string, Source>();
  const running = new Map<string, AbortController>();
  const listeners = new Set<() => void>();
  let queue: Promise<unknown> = Promise.resolve();
  let state = toState();

  function toState(): UploadsState {
    const isKept = ({ key, status }: UploadEntry) =>
      status === "done" && !sources.get(key)?.question.excludeFromSavedProgress;
    const withId = entries.flatMap((entry) =>
      entry.uploadId ? [{ ...entry, uploadId: entry.uploadId }] : [],
    );
    return {
      entries,
      saved: {
        sessionId,
        files: withId
          .filter(isKept)
          .map(({ questionId, uploadId, fileName, sizeBytes }) => ({
            questionId,
            uploadId,
            fileName,
            sizeBytes,
          })),
        // The server still counts an upload that a refresh would lose.
        givenUp: [
          ...givenUp,
          ...withId
            .filter((entry) => !isKept(entry))
            .map(({ questionId, uploadId }) => ({ questionId, uploadId })),
        ],
      },
    };
  }

  function emit() {
    state = toState();
    for (const listener of listeners) listener();
  }

  function update(key: string, changes: Partial<UploadEntry>) {
    entries = entries.map((entry) =>
      entry.key === key ? { ...entry, ...changes } : entry,
    );
    emit();
  }

  function failEntry(
    key: string,
    error: string,
    changes: Partial<UploadEntry> = {},
  ) {
    update(key, {
      ...changes,
      status: "failed",
      error,
      canRetry: canRetry(error) && sources.has(key),
    });
  }

  function giveUp(questionId: string, uploadId: string | null) {
    if (uploadId) givenUp = [...givenUp, { questionId, uploadId }];
  }

  function takeGivenUp(questionId: string): string | null {
    const taken = givenUp.find((upload) => upload.questionId === questionId);
    givenUp = givenUp.filter((upload) => upload !== taken);
    return taken?.uploadId ?? null;
  }

  /** The session is over, so none of its files can be submitted any more. */
  function endSession() {
    sessionId = null;
    givenUp = [];
    for (const { key, status } of entries) {
      if (status === "done") {
        failEntry(key, "UPLOAD_EXPIRED", { uploadId: null });
      }
    }
  }

  async function requestLink(
    { question, file }: Source,
    replaces: string | null,
  ): Promise<FunctionReply<UploadLink>> {
    const request = (replacesUploadId: string | null) =>
      callFunction<UploadLink>("create-upload-url", {
        formId,
        formVersion,
        fieldId: question.id,
        fileName: file.name,
        mimeType: mimeTypeOf(file),
        sizeBytes: file.size,
        uploadSessionId: sessionId,
        replacesUploadId,
        turnstileToken: null,
      });

    let reply = await request(replaces);
    if (
      replaces &&
      !reply.ok &&
      (reply.error === "UPLOAD_EXPIRED" || reply.error === "UPLOAD_NOT_FOUND")
    ) {
      reply = await request(null);
    }
    if (!reply.ok && reply.error === "UPLOAD_SESSION_ENDED" && sessionId) {
      endSession();
      reply = await request(null);
    }
    if (reply.ok) sessionId = reply.uploadSessionId;
    else if (replaces && sessionId) giveUp(question.id, replaces);
    return reply;
  }

  /** The files must share one session, so links are requested one by one. */
  function queueLink(source: Source, wasRemoved: () => boolean) {
    const link = queue.then(() =>
      wasRemoved()
        ? null
        : requestLink(source, takeGivenUp(source.question.id)),
    );
    queue = link;
    return link;
  }

  async function verify(uploadId: string, uploadSessionId: string) {
    const request = () =>
      callFunction("verify-upload", { uploadId, uploadSessionId });
    const reply = await request();
    // Checking again is safe, and quicker than sending the file again.
    return reply.ok || reply.error !== "SERVER_ERROR" ? reply : request();
  }

  async function run(key: string, source: Source) {
    const controller = new AbortController();
    const wasRemoved = () => controller.signal.aborted;
    running.set(key, controller);
    update(key, {
      status: "uploading",
      progress: 0,
      uploadId: null,
      error: null,
      canRetry: false,
    });

    const link = await queueLink(source, wasRemoved);
    if (!link) return;
    if (!link.ok) {
      failEntry(key, link.error);
      return;
    }
    if (wasRemoved()) {
      giveUp(source.question.id, link.uploadId);
      emit();
      return;
    }

    update(key, { uploadId: link.uploadId });
    const arrived = await putFile(
      link,
      source.file,
      controller.signal,
      (progress) => {
        update(key, { progress });
      },
    );
    if (wasRemoved()) return;
    if (!arrived) {
      failEntry(key, "UPLOAD_INTERRUPTED");
      return;
    }

    update(key, { status: "checking", progress: 1 });
    const checked = await verify(link.uploadId, link.uploadSessionId);
    if (wasRemoved()) return;
    if (checked.ok) update(key, { status: "done" });
    else failEntry(key, checked.error);
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    getState: () => state,

    /** Checks each file and uploads the ones that pass. */
    add: (question: FileFieldItem, files: readonly File[]) => {
      const limits = fileLimits(question.config);
      for (const file of files) {
        const used = entries.filter(
          (entry) => entry.questionId === question.id && usesPlace(entry),
        ).length;
        const problem =
          checkFile(
            { mimeType: mimeTypeOf(file), sizeBytes: file.size },
            limits,
          ) ?? (used >= limits.maxFiles ? "TOO_MANY_FILES" : null);
        const key = crypto.randomUUID();
        entries = [
          ...entries,
          {
            key,
            questionId: question.id,
            fileName: file.name,
            sizeBytes: file.size,
            status: problem ? "failed" : "uploading",
            progress: 0,
            uploadId: null,
            error: problem,
            canRetry: false,
          },
        ];
        emit();
        if (problem) continue;
        const source = { question, file };
        sources.set(key, source);
        void run(key, source);
      }
    },

    retry: (key: string) => {
      const source = sources.get(key);
      const entry = entries.find((candidate) => candidate.key === key);
      if (!source || entry?.status !== "failed") return;
      giveUp(entry.questionId, entry.uploadId);
      void run(key, source);
    },

    remove: (key: string) => {
      const entry = entries.find((candidate) => candidate.key === key);
      if (!entry) return;
      running.get(key)?.abort();
      running.delete(key);
      sources.delete(key);
      giveUp(entry.questionId, entry.uploadId);
      entries = entries.filter((candidate) => candidate !== entry);
      emit();
    },

    /** Marks files that `submit-form` refused: the `uploads` of its reply. */
    refuse: (uploadIds: readonly string[]) => {
      for (const { key, uploadId } of entries) {
        if (uploadId && uploadIds.includes(uploadId)) {
          failEntry(key, "UPLOAD_EXPIRED");
        }
      }
    },
  };
}

export type UploadStore = ReturnType<typeof createUploadStore>;
