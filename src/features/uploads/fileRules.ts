import {
  DEFAULT_UPLOAD_DEFAULTS,
  type FileFieldConfig,
} from "../forms/shared/types.ts";

/**
 * The rules for a single file. The upload box uses them to show mistakes at
 * once, and `create-upload-url` uses them again because a browser can lie.
 * Imports need the .ts extension, as in `features/forms/shared`.
 */

export type FileProblem =
  "FILE_EMPTY" | "FILE_TOO_LARGE" | "FILE_TYPE_NOT_ALLOWED";

interface FileType {
  readonly mimeType: string;
  readonly label: string;
  readonly extensions: readonly string[];
}

const FILE_TYPES: readonly FileType[] = [
  { mimeType: "application/pdf", label: "PDF", extensions: ["pdf"] },
  { mimeType: "image/jpeg", label: "JPG", extensions: ["jpg", "jpeg"] },
  { mimeType: "image/png", label: "PNG", extensions: ["png"] },
  { mimeType: "image/webp", label: "WEBP", extensions: ["webp"] },
  {
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    label: "DOCX",
    extensions: ["docx"],
  },
  {
    mimeType:
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    label: "PPTX",
    extensions: ["pptx"],
  },
  {
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    label: "XLSX",
    extensions: ["xlsx"],
  },
  { mimeType: "application/zip", label: "ZIP", extensions: ["zip"] },
];

/** A question's limits. Any that are missing use the site's defaults. */
export function fileLimits(config: Partial<FileFieldConfig>): FileFieldConfig {
  return {
    allowedMimeTypes:
      config.allowedMimeTypes ?? DEFAULT_UPLOAD_DEFAULTS.allowedMimeTypes,
    maxFileSizeBytes:
      config.maxFileSizeBytes ?? DEFAULT_UPLOAD_DEFAULTS.maxFileSizeBytes,
    maxFiles: config.maxFiles ?? DEFAULT_UPLOAD_DEFAULTS.maxFilesPerField,
  };
}

export function checkFile(
  file: { readonly mimeType: string; readonly sizeBytes: number },
  limits: FileFieldConfig,
): FileProblem | null {
  if (!limits.allowedMimeTypes.includes(file.mimeType)) {
    return "FILE_TYPE_NOT_ALLOWED";
  }
  if (file.sizeBytes === 0) return "FILE_EMPTY";
  if (file.sizeBytes > limits.maxFileSizeBytes) return "FILE_TOO_LARGE";
  return null;
}

/**
 * A file's type from its extension, because some computers report none, or
 * their own name for ZIP files.
 */
export function mimeTypeOf(file: {
  readonly name: string;
  readonly type: string;
}): string {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return (
    FILE_TYPES.find(({ extensions }) => extensions.includes(extension))
      ?.mimeType ?? file.type
  );
}

/** Short names for people, such as "PDF, JPG or PNG". */
export function fileTypeNames(mimeTypes: readonly string[]): string {
  const names = mimeTypes.map(
    (mimeType) =>
      FILE_TYPES.find((type) => type.mimeType === mimeType)?.label ?? mimeType,
  );
  const last = names.pop() ?? "";
  return names.length > 0 ? `${names.join(", ")} or ${last}` : last;
}

/** The extensions of a type, without the dot. Empty for an unknown type. */
export function extensionsOf(mimeType: string): readonly string[] {
  return (
    FILE_TYPES.find((type) => type.mimeType === mimeType)?.extensions ?? []
  );
}

/** The `accept` attribute of a file input. */
export function acceptedFiles(mimeTypes: readonly string[]): string {
  return mimeTypes
    .flatMap((mimeType) => [
      mimeType,
      ...extensionsOf(mimeType).map((extension) => `.${extension}`),
    ])
    .join(",");
}

/** A size such as "284 KB" or "5 MB". Limits are set in whole binary MB. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1023.5 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${String(Number(value.toFixed(value < 10 ? 1 : 0)))} ${units[unit] ?? ""}`;
}
