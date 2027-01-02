import { useRef } from "react";
import { Button } from "../../components/Button";
import QuestionGroup from "../forms/renderer/QuestionGroup";
import type { FileFieldItem } from "../forms/shared/types";
import styles from "./FileUploadField.module.css";
import {
  acceptedFiles,
  fileLimits,
  fileTypeNames,
  formatBytes,
} from "./fileRules.ts";
import { useFormUploads } from "./formUploadsContext";
import { uploadMessage } from "./uploadMessages";
import { usesPlace, type UploadEntry } from "./uploadStore";

interface FileUploadFieldProps {
  question: FileFieldItem;
  error: string | undefined;
}

function statusText(entry: UploadEntry, question: FileFieldItem): string {
  switch (entry.status) {
    case "uploading":
      return "Uploading";
    case "checking":
      return "Checking the file";
    case "done":
      return `Uploaded, ${formatBytes(entry.sizeBytes)}`;
    case "failed":
      return uploadMessage(entry.error ?? "", question);
  }
}

/** A file question: choose files, see their progress, retry and remove. */
export default function FileUploadField({
  question,
  error,
}: FileUploadFieldProps) {
  const { entries, add, retry, remove } = useFormUploads();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const limits = fileLimits(question.config);
  const files = entries.filter(({ questionId }) => questionId === question.id);
  const isFull = files.filter(usesPlace).length >= limits.maxFiles;

  return (
    <QuestionGroup question={question} error={error}>
      {(id) => (
        <div ref={box} className={styles.box} tabIndex={-1}>
          <p id={`${id}-limits`} className={styles.limits}>
            {fileTypeNames(limits.allowedMimeTypes)}, up to{" "}
            {formatBytes(limits.maxFileSizeBytes)}
            {limits.maxFiles > 1 &&
              ` each. You can add ${String(limits.maxFiles)} files`}
            .
          </p>
          {files.length > 0 && (
            <ul className={styles.files}>
              {files.map((entry) => (
                <li
                  key={entry.key}
                  className={styles.file}
                  data-status={entry.status}
                >
                  <span className={styles.name}>{entry.fileName}</span>
                  <span className={styles.status}>
                    <span role="status">{statusText(entry, question)}</span>
                    {/* Screen readers get this from the progress bar. */}
                    {entry.status === "uploading" && (
                      <span aria-hidden="true">
                        {` ${String(Math.round(entry.progress * 100))}%`}
                      </span>
                    )}
                  </span>
                  {(entry.status === "uploading" ||
                    entry.status === "checking") && (
                    <progress
                      className={styles.progress}
                      value={entry.progress}
                      aria-label={`Upload of ${entry.fileName}`}
                    />
                  )}
                  <span className={styles.actions}>
                    {entry.canRetry && (
                      <button
                        type="button"
                        className={styles.action}
                        aria-label={`Try ${entry.fileName} again`}
                        onClick={() => {
                          retry(entry.key);
                        }}
                      >
                        Try again
                      </button>
                    )}
                    <button
                      type="button"
                      className={styles.action}
                      aria-label={`Remove ${entry.fileName}`}
                      onClick={() => {
                        remove(entry.key);
                        // The button that had the focus is gone.
                        box.current?.focus();
                      }}
                    >
                      Remove
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <input
            ref={input}
            type="file"
            hidden
            accept={acceptedFiles(limits.allowedMimeTypes)}
            multiple={limits.maxFiles > 1}
            onChange={(event) => {
              add(question, [...(event.target.files ?? [])]);
              // So that the same file can be chosen again.
              event.target.value = "";
            }}
          />
          {!isFull && (
            <Button
              type="button"

              aria-describedby={`${id}-limits`}
              onClick={() => {
                input.current?.click();
              }}
            >
              {files.length > 0 ? "Choose another file" : "Choose a file"}
            </Button>
          )}
        </div>
      )}
    </QuestionGroup>
  );
}
