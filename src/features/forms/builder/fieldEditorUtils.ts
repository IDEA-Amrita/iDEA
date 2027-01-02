import {
  isChoiceFieldItem,
  type FieldOption,
  type FormItem,
} from "../shared/types";
import { createStableId } from "./itemFactory";

export interface UploadFileTypeOption {
  readonly mimeType: string;
  readonly label: string;
  readonly description: string;
}

/**
 * Canonical file types supported by the upload pipeline (`fileRules.ts` and
 * `create-upload-url`). Kept in sync without modifying the uploads module.
 */
export const SUPPORTED_UPLOAD_FILE_TYPES: readonly UploadFileTypeOption[] = [
  { mimeType: "application/pdf", label: "PDF", description: ".pdf" },
  { mimeType: "image/jpeg", label: "JPG", description: ".jpg, .jpeg" },
  { mimeType: "image/png", label: "PNG", description: ".png" },
  { mimeType: "image/webp", label: "WEBP", description: ".webp" },
  {
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    label: "DOCX",
    description: ".docx",
  },
  {
    mimeType:
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    label: "PPTX",
    description: ".pptx",
  },
  {
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    label: "XLSX",
    description: ".xlsx",
  },
  { mimeType: "application/zip", label: "ZIP", description: ".zip" },
];

export const BYTES_PER_MB = 1024 * 1024;

export function bytesToMegabytes(bytes: number): number {
  if (!Number.isFinite(bytes) || bytes <= 0) return 0;
  return Number((bytes / BYTES_PER_MB).toFixed(2));
}

export function megabytesToBytes(megabytes: number): number {
  if (!Number.isFinite(megabytes) || megabytes <= 0) return 0;
  return Math.round(megabytes * BYTES_PER_MB);
}

/**
 * Returns a copy of `obj` with `key` set to `value`, or omitted entirely when
 * `value` is `undefined` (required for `exactOptionalPropertyTypes`).
 */
export function setOptionalProp<T extends object, K extends keyof T>(
  obj: T,
  key: K,
  value: T[K] | undefined,
): T {
  const copy = { ...obj };
  if (value === undefined) {
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete copy[key];
  } else {
    copy[key] = value;
  }
  return copy;
}

export function parseOptionalText(raw: string): string | undefined {
  return raw.length === 0 ? undefined : raw;
}

export function parseOptionalNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function parseOptionalInt(raw: string): number | undefined {
  const parsed = parseOptionalNumber(raw);
  if (parsed === undefined) return undefined;
  return Math.trunc(parsed);
}

export function parseAllowedDomains(
  raw: string,
): readonly string[] | undefined {
  const seen = new Set<string>();
  const domains: string[] = [];
  for (const part of raw.split(/[\n,]+/)) {
    const cleaned = part.trim().toLowerCase().replace(/^@+/, "");
    if (cleaned.length > 0 && !seen.has(cleaned)) {
      seen.add(cleaned);
      domains.push(cleaned);
    }
  }
  return domains.length > 0 ? domains : undefined;
}

export function formatAllowedDomains(
  domains: readonly string[] | undefined,
): string {
  return domains ? domains.join(", ") : "";
}

// ---------------------------------------------------------------------------
// Choice Option Editing Helpers (preserve stable option IDs)
// ---------------------------------------------------------------------------

function sortOptions(options: readonly FieldOption[]): FieldOption[] {
  return [...options].sort((a, b) => a.order - b.order);
}

function reindexOptions(
  options: readonly FieldOption[],
): readonly FieldOption[] {
  return options.map((option, order) => ({ ...option, order }));
}

export function addOption(
  options: readonly FieldOption[],
): readonly FieldOption[] {
  const ordered = sortOptions(options);
  const nextOption: FieldOption = {
    id: createStableId("opt"),
    label: `Option ${String(ordered.length + 1)}`,
    order: ordered.length,
  };
  return reindexOptions([...ordered, nextOption]);
}

export function updateOptionLabel(
  options: readonly FieldOption[],
  optionId: string,
  label: string,
): readonly FieldOption[] {
  return sortOptions(options).map((option) =>
    option.id === optionId ? { ...option, label } : option,
  );
}

export function removeOption(
  options: readonly FieldOption[],
  optionId: string,
): readonly FieldOption[] {
  return reindexOptions(
    sortOptions(options).filter((option) => option.id !== optionId),
  );
}

export function moveOption(
  options: readonly FieldOption[],
  optionId: string,
  direction: "up" | "down",
): readonly FieldOption[] {
  const ordered = sortOptions(options);
  const index = ordered.findIndex((option) => option.id === optionId);
  if (index === -1) return ordered;

  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= ordered.length) {
    return ordered;
  }

  const current = ordered[index];
  const neighbor = ordered[targetIndex];
  if (!current || !neighbor) return ordered;

  const swapped = [...ordered];
  swapped[index] = neighbor;
  swapped[targetIndex] = current;
  return reindexOptions(swapped);
}

export function toggleMimeType(
  current: readonly string[],
  mimeType: string,
): readonly string[] {
  if (current.includes(mimeType)) {
    return current.filter((entry) => entry !== mimeType);
  }
  return [...current, mimeType];
}

// ---------------------------------------------------------------------------
// Inline Validation (mirrors server publish checks + regex syntax)
// ---------------------------------------------------------------------------

export type FieldValidationKey =
  | "label"
  | "key"
  | "minLength"
  | "maxLength"
  | "rows"
  | "pattern"
  | "min"
  | "max"
  | "step"
  | "options"
  | "minSelections"
  | "maxSelections"
  | "minDate"
  | "maxDate"
  | "minTime"
  | "maxTime"
  | "allowedMimeTypes"
  | "maxFileSizeBytes"
  | "maxFiles";

export type FieldValidationErrors = Partial<Record<FieldValidationKey, string>>;

const EXPORT_KEY_PATTERN = /^[a-zA-Z0-9_]+$/;

function checkRegexPattern(pattern: string | undefined): string | undefined {
  if (!pattern) return undefined;
  try {
    new RegExp(pattern);
    return undefined;
  } catch {
    return "Invalid regular expression syntax.";
  }
}

export function validateFormItem(
  item: FormItem,
  allItems: readonly FormItem[],
): FieldValidationErrors {
  const errors: FieldValidationErrors = {};

  if (item.label.trim().length === 0) {
    errors.label = "Label cannot be empty.";
  }

  const trimmedKey = item.key.trim();
  if (trimmedKey.length === 0) {
    errors.key = "Export key cannot be empty.";
  } else if (!EXPORT_KEY_PATTERN.test(trimmedKey)) {
    errors.key = "Use only letters, numbers, and underscores.";
  } else if (
    allItems.some((other) => other.id !== item.id && other.key === trimmedKey)
  ) {
    errors.key = "Another field already uses this export key.";
  }

  if (item.type === "text" || item.type === "textarea") {
    const { minLength, maxLength } = item.config;
    if (
      minLength !== undefined &&
      (!Number.isInteger(minLength) || minLength < 0)
    ) {
      errors.minLength = "Minimum length must be 0 or more.";
    }
    if (
      maxLength !== undefined &&
      (!Number.isInteger(maxLength) || maxLength < 1)
    ) {
      errors.maxLength = "Maximum length must be at least 1.";
    }
    if (
      minLength !== undefined &&
      maxLength !== undefined &&
      minLength > maxLength
    ) {
      errors.maxLength = "Maximum length must be at least the minimum length.";
    }
    if (
      item.type === "textarea" &&
      item.config.rows !== undefined &&
      (!Number.isInteger(item.config.rows) || item.config.rows < 1)
    ) {
      errors.rows = "Rows must be at least 1.";
    }
  }

  if (item.type === "text" || item.type === "email" || item.type === "phone") {
    const patternError = checkRegexPattern(item.config.pattern);
    if (patternError) {
      errors.pattern = patternError;
    }
  }

  if (item.type === "number") {
    const { min, max, step } = item.config;
    if (min !== undefined && max !== undefined && min > max) {
      errors.max = "Maximum must be greater than or equal to minimum.";
    }
    if (step !== undefined && step <= 0) {
      errors.step = "Step must be greater than 0.";
    }
  }

  if (item.type === "rating") {
    const { min, max } = item.config;
    if (!Number.isInteger(min) || min < 0) {
      errors.min = "Minimum rating must be a whole number (0 or higher).";
    }
    if (!Number.isInteger(max) || max <= min) {
      errors.max =
        "Maximum rating must be a whole number greater than minimum.";
    }
  }

  if (isChoiceFieldItem(item)) {
    if (item.options.length === 0) {
      errors.options = "Add at least one option before publishing.";
    } else if (item.options.some((opt) => opt.label.trim().length === 0)) {
      errors.options = "Every option must have a non-empty label.";
    } else if (item.options.some((opt) => opt.id.startsWith("other:"))) {
      errors.options = 'Option IDs cannot start with "other:".';
    }

    if (item.type === "multiselect") {
      const { minSelections, maxSelections, allowOther } = item.config;
      const maxAvailable = item.options.length + (allowOther ? 1 : 0);
      if (
        minSelections !== undefined &&
        (!Number.isInteger(minSelections) || minSelections < 0)
      ) {
        errors.minSelections = "Minimum selections must be 0 or more.";
      } else if (
        minSelections !== undefined &&
        item.options.length > 0 &&
        minSelections > maxAvailable
      ) {
        errors.minSelections = `Minimum selections cannot exceed available choices (${String(maxAvailable)}).`;
      }
      if (
        maxSelections !== undefined &&
        (!Number.isInteger(maxSelections) || maxSelections < 1)
      ) {
        errors.maxSelections = "Maximum selections must be at least 1.";
      } else if (
        minSelections !== undefined &&
        maxSelections !== undefined &&
        minSelections > maxSelections
      ) {
        errors.maxSelections =
          "Maximum selections must be at least the minimum selections.";
      }
    }
  }

  if (item.type === "date") {
    const { minDate, maxDate } = item.config;
    if (minDate && maxDate && minDate > maxDate) {
      errors.maxDate = "Latest date must be on or after earliest date.";
    }
  }

  if (item.type === "time") {
    const { minTime, maxTime } = item.config;
    if (minTime && maxTime && minTime > maxTime) {
      errors.maxTime = "Latest time must be on or after earliest time.";
    }
  }

  if (item.type === "file") {
    if (item.config.allowedMimeTypes.length === 0) {
      errors.allowedMimeTypes = "Select at least one allowed file type.";
    }
    if (
      !Number.isFinite(item.config.maxFileSizeBytes) ||
      item.config.maxFileSizeBytes <= 0
    ) {
      errors.maxFileSizeBytes = "Maximum file size must be greater than 0 MB.";
    }
    if (!Number.isInteger(item.config.maxFiles) || item.config.maxFiles < 1) {
      errors.maxFiles = "Maximum files must be at least 1.";
    }
  }

  return errors;
}
