import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../../components/Button";
import { DEFAULT_UPLOAD_DEFAULTS } from "../forms/shared/types";
import { fileTypeNames, formatBytes } from "../uploads/fileRules.ts";
import FileDialog from "./FileDialog";
import styles from "./FilesPage.module.css";
import {
  deleteFiles,
  downloadFile,
  FILE_STATUSES,
  getStorageSummary,
  keepFilesLonger,
  listFiles,
  PAGE_SIZE,
  type FileFilters,
  type FormFile,
  type StorageSummary,
} from "./filesApi";
import StorageUsage from "./StorageUsage";

const NO_FILTERS: FileFilters = {
  search: "",
  formId: "",
  status: "",
  mimeType: "",
  from: "",
  to: "",
};

const MIME_TYPES = [
  ...DEFAULT_UPLOAD_DEFAULTS.allowedMimeTypes,
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/zip",
];

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});
const formatDate = (time: string) => dateFormat.format(new Date(time));

/** A day in India, as YYYY-MM-DD, counted from today. */
function dayFromToday(days: number): string {
  const time = Date.now() + days * 24 * 60 * 60 * 1000;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    time,
  );
}

const countFiles = (count: number) =>
  count === 1 ? "1 file" : `${String(count)} files`;

function deletionText(file: FormFile): string {
  if (file.deletedAt) return `Deleted ${formatDate(file.deletedAt)}`;
  if (file.status === "expired" || file.status === "failed") {
    return file.cleanupError ? "Failed, trying again" : "At the next clean-up";
  }
  return file.expiresAt ? formatDate(file.expiresAt) : "No date yet";
}

interface FilterFieldProps {
  label: string;
  children: ReactNode;
}

function FilterField({ label, children }: FilterFieldProps) {
  return (
    <label className={styles.filter}>
      <span>{label}</span>
      {children}
    </label>
  );
}

/** The admin page for uploaded files, `/admin/files`. */
export default function FilesPage() {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [reloads, setReloads] = useState(0);
  const [loaded, setLoaded] = useState<{
    request: string;
    error: boolean;
    summary?: StorageSummary;
    files: readonly FormFile[];
    total: number;
  }>({ request: "", error: false, files: [], total: 0 });
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [dialog, setDialog] = useState<"delete" | "keep" | null>(null);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState("");

  const request = JSON.stringify([filters, page, reloads]);
  const loading = loaded.request !== request;

  useEffect(() => {
    let current = true;
    Promise.all([getStorageSummary(), listFiles(filters, page)]).then(
      ([summary, { files, total }]) => {
        if (!current) return;
        setLoaded({ request, error: false, summary, files, total });
      },
      () => {
        if (!current) return;
        setLoaded((last) => ({ ...last, request, error: true }));
      },
    );
    return () => {
      current = false;
    };
  }, [filters, page, request]);

  const show = (changes: Partial<FileFilters>) => {
    setFilters((last) => ({ ...last, ...changes }));
    setPage(0);
    setSelected([]);
  };
  const goToPage = (next: number) => {
    setPage(next);
    setSelected([]);
  };

  /** Runs a change, says how it went, and loads the page again. */
  const change = async (action: () => Promise<string>) => {
    setDialog(null);
    setWorking(true);
    try {
      setNotice(await action());
      setSelected([]);
    } catch {
      setNotice("That did not work. Try again.");
    }
    setWorking(false);
    setReloads((count) => count + 1);
  };

  const { summary, files, total } = loaded;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const selectable = files.filter(({ status }) => status !== "deleted");
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Files</h1>
      {summary && (
        <StorageUsage
          summary={summary}
          onShowForm={(formId) => {
            setSearch("");
            show({ ...NO_FILTERS, formId });
          }}
        />
      )}

      <section aria-labelledby="files-heading" className={styles.list}>
        <h2 id="files-heading" className={styles.heading}>
          Uploaded files
        </h2>
        <div className={styles.filters}>
          <form
            role="search"
            className={styles.search}
            onSubmit={(event) => {
              event.preventDefault();
              show({ search: search.trim() });
            }}
          >
            <FilterField label="File name, form, question or response ID">
              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                }}
              />
            </FilterField>
            <Button type="submit">Search</Button>
          </form>
          <FilterField label="Form">
            <select
              value={filters.formId}
              onChange={(event) => {
                show({ formId: event.target.value });
              }}
            >
              <option value="">All forms</option>
              {summary?.forms.map(({ formId, title }) => (
                <option key={formId} value={formId}>
                  {title ?? "Deleted form"}
                </option>
              ))}
            </select>
          </FilterField>
          <FilterField label="State">
            <select
              value={filters.status}
              onChange={(event) => {
                show({ status: event.target.value });
              }}
            >
              <option value="">All states</option>
              {Object.entries(FILE_STATUSES).map(([status, label]) => (
                <option key={status} value={status}>
                  {label}
                </option>
              ))}
            </select>
          </FilterField>
          <FilterField label="Type">
            <select
              value={filters.mimeType}
              onChange={(event) => {
                show({ mimeType: event.target.value });
              }}
            >
              <option value="">All types</option>
              {MIME_TYPES.map((mimeType) => (
                <option key={mimeType} value={mimeType}>
                  {fileTypeNames([mimeType])}
                </option>
              ))}
            </select>
          </FilterField>
          <FilterField label="From">
            <input
              type="date"
              value={filters.from}
              onChange={(event) => {
                show({ from: event.target.value });
              }}
            />
          </FilterField>
          <FilterField label="To">
            <input
              type="date"
              value={filters.to}
              onChange={(event) => {
                show({ to: event.target.value });
              }}
            />
          </FilterField>
        </div>

        <div className={styles.toolbar}>
          <span>
            {selected.length > 0
              ? `${countFiles(selected.length)} selected`
              : countFiles(total)}
          </span>
          {selected.length > 0 && (
            <>
              <Button
                type="button"
                disabled={working}
                onClick={() => {
                  setDialog("keep");
                }}
              >
                Keep longer
              </Button>
              <Button
                type="button"
                disabled={working}
                onClick={() => {
                  setDialog("delete");
                }}
              >
                Delete
              </Button>
            </>
          )}
        </div>
        <p className={styles.notice} role="status">
          {notice}
        </p>

        {loaded.error ? (
          <div className={styles.message} role="alert">
            <p>The files could not be loaded.</p>
            <Button
              type="button"
              onClick={() => {
                setReloads((count) => count + 1);
              }}
            >
              Try again
            </Button>
          </div>
        ) : loading && files.length === 0 ? (
          <p className={styles.message}>Loading files…</p>
        ) : files.length === 0 ? (
          <p className={styles.message}>
            {filtered
              ? "No files match these filters."
              : "Files appear here when a respondent uploads one."}
          </p>
        ) : (
          <div className={styles.scroll} aria-busy={loading}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">
                    <input
                      type="checkbox"
                      aria-label="Select every file on this page"
                      checked={
                        selectable.length > 0 &&
                        selected.length === selectable.length
                      }
                      onChange={(event) => {
                        setSelected(
                          event.target.checked
                            ? selectable.map(({ id }) => id)
                            : [],
                        );
                      }}
                    />
                  </th>
                  <th scope="col">File</th>
                  <th scope="col">Form</th>
                  <th scope="col">State</th>
                  <th scope="col">Uploaded</th>
                  <th scope="col">Deletion date</th>
                  <th scope="col">
                    <span className={styles.screenReaderOnly}>Download</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {files.map((file) => (
                  <tr key={file.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${file.fileName}`}
                        disabled={file.status === "deleted"}
                        checked={selected.includes(file.id)}
                        onChange={(event) => {
                          setSelected((last) =>
                            event.target.checked
                              ? [...last, file.id]
                              : last.filter((id) => id !== file.id),
                          );
                        }}
                      />
                    </td>
                    <td>
                      <span className={styles.name}>{file.fileName}</span>
                      <span className={styles.detail}>
                        {fileTypeNames([file.mimeType])},{" "}
                        {formatBytes(file.sizeBytes)}
                      </span>
                    </td>
                    <td>
                      {file.formTitle ?? "Deleted form"}
                      <span className={styles.detail}>{file.question}</span>
                    </td>
                    <td>
                      <span className={styles.state} data-status={file.status}>
                        {FILE_STATUSES[file.status]}
                      </span>
                    </td>
                    <td>{formatDate(file.createdAt)}</td>
                    <td>{deletionText(file)}</td>
                    <td>
                      {file.status === "attached" && (
                        <button
                          type="button"
                          className={styles.link}
                          aria-label={`Download ${file.fileName}`}
                          onClick={() => {
                            setNotice("");
                            downloadFile(file).catch(() => {
                              setNotice(
                                `${file.fileName} could not be downloaded. Try again.`,
                              );
                            });
                          }}
                        >
                          Download
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 && (
          <nav className={styles.pages} aria-label="Pages of files">
            <Button
              type="button"
              disabled={page === 0}
              onClick={() => {
                goToPage(page - 1);
              }}
            >
              Previous
            </Button>
            <span>
              Page {page + 1} of {pages}
            </span>
            <Button
              type="button"
              disabled={page + 1 >= pages}
              onClick={() => {
                goToPage(page + 1);
              }}
            >
              Next
            </Button>
          </nav>
        )}
      </section>

      {dialog === "delete" && (
        <FileDialog
          title={`Delete ${countFiles(selected.length)}?`}
          confirmLabel="Delete"
          onClose={() => {
            setDialog(null);
          }}
          onConfirm={() => {
            void change(async () => {
              const { deleted, failed } = await deleteFiles(selected);
              return failed > 0
                ? `${countFiles(deleted)} deleted. ${countFiles(failed)} will be tried again at the next clean-up.`
                : `${countFiles(deleted)} deleted.`;
            });
          }}
        >
          <p>
            This cannot be undone. The responses stay, and still show that a
            file was there.
          </p>
        </FileDialog>
      )}
      {dialog === "keep" && (
        <FileDialog
          title={`Keep ${countFiles(selected.length)} longer?`}
          confirmLabel="Keep"
          onClose={() => {
            setDialog(null);
          }}
          onConfirm={(values) => {
            const day = values.get("day");
            if (typeof day !== "string") return;
            void change(async () => {
              const changed = await keepFilesLonger(selected, day);
              const others = selected.length - changed;
              const result = `${countFiles(changed)} kept until ${formatDate(day)}.`;
              return others > 0
                ? `${result} ${countFiles(others)} did not need it: no deletion date yet, or already a later one.`
                : result;
            });
          }}
        >
          <FilterField label="Keep until the end of">
            <input
              type="date"
              name="day"
              required
              min={dayFromToday(1)}
              defaultValue={dayFromToday(90)}
            />
          </FilterField>
        </FileDialog>
      )}
    </div>
  );
}
