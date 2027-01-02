import styles from "./FilesPage.module.css";
import type { StorageSummary } from "./filesApi";

/** Sizes as Backblaze counts them: 1 GB is a billion bytes. */
function formatStorage(bytes: number): string {
  return bytes >= 1e8
    ? `${(bytes / 1e9).toFixed(2)} GB`
    : `${(bytes / 1e6).toFixed(1)} MB`;
}

function usageLevel({ usedBytes, limits }: StorageSummary) {
  if (usedBytes >= limits.stopBytes) {
    return {
      level: "stopped",
      message:
        "Uploads have stopped, because storage is full. Delete files to let respondents upload again.",
    };
  }
  if (usedBytes >= limits.criticalBytes) {
    return {
      level: "critical",
      message: `Storage is almost full. Uploads stop at ${formatStorage(limits.stopBytes)}.`,
    };
  }
  if (usedBytes >= limits.warningBytes) {
    return {
      level: "warning",
      message: "Storage is filling up. Check for files you no longer need.",
    };
  }
  return { level: "normal", message: null };
}

interface StorageUsageProps {
  summary: StorageSummary;
  onShowForm: (formId: string) => void;
}

/** Storage used in total and by form, with the warnings. */
export default function StorageUsage({
  summary,
  onShowForm,
}: StorageUsageProps) {
  const { usedBytes, fileCount, failedCleanups, forms, limits } = summary;
  const { level, message } = usageLevel(summary);

  return (
    <section
      className={styles.usage}
      data-level={level}
      aria-labelledby="storage-heading"
    >
      <h2 id="storage-heading" className={styles.heading}>
        Storage
      </h2>
      <p className={styles.total}>
        <strong>{formatStorage(usedBytes)}</strong> of{" "}
        {formatStorage(limits.stopBytes)} used by {fileCount}{" "}
        {fileCount === 1 ? "file" : "files"}
      </p>
      <meter
        className={styles.meter}
        aria-label="Storage used"
        min={0}
        max={limits.stopBytes}
        low={limits.warningBytes}
        high={limits.criticalBytes}
        optimum={0}
        value={usedBytes}
      />
      {message && (
        <p className={styles.warning} role="alert">
          {message}
        </p>
      )}
      {failedCleanups > 0 && (
        <p className={styles.warning}>
          {failedCleanups === 1
            ? "1 file could not be deleted yet."
            : `${String(failedCleanups)} files could not be deleted yet.`}{" "}
          Clean-up tries again every hour.
        </p>
      )}
      {forms.length > 0 && (
        <ul className={styles.forms}>
          {forms.map((form) => (
            <li key={form.formId}>
              <button
                type="button"
                className={styles.link}
                onClick={() => {
                  onShowForm(form.formId);
                }}
              >
                {form.title ?? "Deleted form"}
              </button>
              <span>
                {formatStorage(form.usedBytes)}, {form.fileCount}{" "}
                {form.fileCount === 1 ? "file" : "files"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
