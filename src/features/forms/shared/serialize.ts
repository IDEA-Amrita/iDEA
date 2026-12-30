/**
 * Runtime-independent serialiser and parser for the Form Definition contract.
 *
 * Pure TypeScript with zero React, DOM, Node, or external package dependencies
 * so both the browser (Vite/React) and Supabase Edge Functions (Deno 2) can
 * safely validate and convert form definitions across the Postgres RPC boundary.
 */

import type {
  Action,
  Check,
  CheckGroup,
  Condition,
  LogicRule,
} from "./logic.ts";
import { isOtherAnswer } from "./otherAnswer.ts";
import {
  DEFAULT_FILE_RETENTION,
  DEFAULT_FORM_SETTINGS,
  DEFAULT_UPLOAD_DEFAULTS,
  FILE_RETENTION_DAYS,
  FORM_STATUSES,
  FORM_VISIBILITIES,
  type CheckboxFieldConfig,
  type CloseFormResult,
  type DateFieldConfig,
  type DraftLogicRule,
  type EmailFieldConfig,
  type FieldOption,
  type FileFieldConfig,
  type FileRetentionDays,
  type FileRetentionPolicy,
  type FormDefinition,
  type FormItem,
  type FormSettings,
  type FormStatus,
  type FormTemplateDefinition,
  type FormVisibility,
  type MultiselectFieldConfig,
  type NumberFieldConfig,
  type PageBreakItemConfig,
  type PhoneFieldConfig,
  type PublicFormDefinition,
  type PublishFormIssue,
  type PublishFormIssueCode,
  type PublishFormResult,
  type RadioFieldConfig,
  type RatingFieldConfig,
  type ResponseStatusDefinition,
  type SaveFormDefinitionInput,
  type SaveFormDefinitionResult,
  type SectionItemConfig,
  type SelectFieldConfig,
  type TextareaFieldConfig,
  type TextFieldConfig,
  type TimeFieldConfig,
  type UploadDefaults,
} from "./types.ts";

// ---------------------------------------------------------------------------
// Error Type
// ---------------------------------------------------------------------------

export type FormSerializationErrorCode =
  | "INVALID_TYPE"
  | "MISSING_FIELD"
  | "INVALID_VALUE"
  | "DUPLICATE_ID"
  | "DUPLICATE_KEY"
  | "RESERVED_OPTION_ID"
  | "MULTIPLE_DEFAULT_STATUSES"
  | "NESTING_TOO_DEEP"
  | "DRAFT_NOT_PUBLIC";

export class FormSerializationError extends Error {
  readonly code: FormSerializationErrorCode;
  readonly path: string;

  constructor(code: FormSerializationErrorCode, path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = "FormSerializationError";
    this.code = code;
    this.path = path;
  }
}

/** Exact JSON object passed as `p_payload` to `public.save_form_definition`. */
export interface SaveFormDefinitionPayload {
  readonly title: string;
  readonly description: string | null;
  readonly settings: FormSettings;
  readonly items: readonly FormItem[];
  readonly logicRules: readonly DraftLogicRule[];
  readonly responseStatuses: readonly ResponseStatusDefinition[];
}

// ---------------------------------------------------------------------------
// Primitive Helpers
// ---------------------------------------------------------------------------

type UnknownRecord = Readonly<Record<string, unknown>>;

const FORM_STATUS_SET: ReadonlySet<string> = new Set(FORM_STATUSES);
const FORM_VISIBILITY_SET: ReadonlySet<string> = new Set(FORM_VISIBILITIES);
const RETENTION_DAYS_SET: ReadonlySet<number> = new Set(FILE_RETENTION_DAYS);

const PUBLISH_ISSUE_CODES: ReadonlySet<string> = new Set<PublishFormIssueCode>([
  "EMPTY_TITLE",
  "INVALID_SLUG",
  "SLUG_CONFLICT",
  "INVALID_STATUS",
  "INVALID_VISIBILITY",
  "SCHEDULED_MISSING_OPEN_TIME",
  "INVALID_WINDOW",
  "INVALID_CAPACITY",
  "NO_QUESTIONS",
  "CHOICE_NO_OPTIONS",
  "INVALID_OPTION_ID",
  "INVALID_MULTISELECT_LIMITS",
  "INVALID_TEXT_LIMITS",
  "INVALID_NUMBER_LIMITS",
  "INVALID_RATING_LIMITS",
  "INVALID_DATE_LIMITS",
  "INVALID_TIME_LIMITS",
  "INVALID_FILE_CONFIG",
  "RULE_INVALID_CONDITION",
  "RULE_NESTING_TOO_DEEP",
  "RULE_MISSING_FIELD",
  "RULE_INVALID_OPERATOR",
  "RULE_MISSING_OPTION",
  "RULE_INVALID_VALUE",
  "RULE_INVALID_ACTION",
  "RULE_MISSING_TARGET",
  "RULE_INVALID_JUMP_ORDER",
  "RULE_CIRCULAR_SHOW",
]);

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertRecord(value: unknown, path: string): UnknownRecord {
  if (!isRecord(value)) {
    throw new FormSerializationError(
      "INVALID_TYPE",
      path,
      "Expected a JSON object",
    );
  }
  return value;
}

function assertArray(value: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new FormSerializationError(
      "INVALID_TYPE",
      path,
      "Expected a JSON array",
    );
  }
  return value;
}

function assertNonEmptyString(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw new FormSerializationError("INVALID_TYPE", path, "Expected a string");
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new FormSerializationError(
      "MISSING_FIELD",
      path,
      "Must be a non-empty string",
    );
  }
  return trimmed;
}

function assertString(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw new FormSerializationError("INVALID_TYPE", path, "Expected a string");
  }
  return value;
}

function parseNullableString(value: unknown, path: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    throw new FormSerializationError(
      "INVALID_TYPE",
      path,
      "Expected a string or null",
    );
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function parseOptionalString(value: unknown, path: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new FormSerializationError("INVALID_TYPE", path, "Expected a string");
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

function assertBoolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") {
    throw new FormSerializationError(
      "INVALID_TYPE",
      path,
      "Expected a boolean",
    );
  }
  return value;
}

function parseOptionalBoolean(
  value: unknown,
  path: string,
): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  return assertBoolean(value, path);
}

function assertNumber(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new FormSerializationError(
      "INVALID_TYPE",
      path,
      "Expected a finite number",
    );
  }
  return value;
}

function assertInteger(value: unknown, path: string): number {
  const num = assertNumber(value, path);
  if (!Number.isInteger(num)) {
    throw new FormSerializationError(
      "INVALID_VALUE",
      path,
      "Expected a whole integer",
    );
  }
  return num;
}

function parseOptionalNumber(value: unknown, path: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  return assertNumber(value, path);
}

function parseOptionalInteger(
  value: unknown,
  path: string,
): number | undefined {
  if (value === undefined || value === null) return undefined;
  return assertInteger(value, path);
}

function parseNullableInteger(value: unknown, path: string): number | null {
  if (value === undefined || value === null) return null;
  return assertInteger(value, path);
}

function parseStringArray(value: unknown, path: string): readonly string[] {
  const rawList = assertArray(value, path);
  return rawList.map((entry, idx) =>
    assertNonEmptyString(entry, `${path}[${String(idx)}]`),
  );
}

// ---------------------------------------------------------------------------
// Settings, Retention & Upload Defaults
// ---------------------------------------------------------------------------

function parseFileRetentionPolicy(
  raw: unknown,
  path: string,
): FileRetentionPolicy {
  if (raw === undefined || raw === null) {
    return DEFAULT_FILE_RETENTION;
  }
  const obj = assertRecord(raw, path);
  const mode = obj.mode;
  if (mode === "after_close") {
    const days = assertInteger(obj.days, `${path}.days`);
    if (!RETENTION_DAYS_SET.has(days)) {
      throw new FormSerializationError(
        "INVALID_VALUE",
        `${path}.days`,
        "Retention days after close must be 30, 60, or 90",
      );
    }
    return { mode: "after_close", days: days as FileRetentionDays };
  }
  if (mode === "fixed_date") {
    const expiresAt = assertNonEmptyString(obj.expiresAt, `${path}.expiresAt`);
    return { mode: "fixed_date", expiresAt };
  }
  if (mode === "manual") {
    return { mode: "manual" };
  }
  throw new FormSerializationError(
    "INVALID_VALUE",
    `${path}.mode`,
    'Expected "after_close", "fixed_date", or "manual"',
  );
}

function parseUploadDefaults(raw: unknown, path: string): UploadDefaults {
  if (raw === undefined || raw === null) {
    return DEFAULT_UPLOAD_DEFAULTS;
  }
  const obj = assertRecord(raw, path);
  const allowedMimeTypes = parseStringArray(
    obj.allowedMimeTypes,
    `${path}.allowedMimeTypes`,
  );
  const maxFileSizeBytes = assertInteger(
    obj.maxFileSizeBytes,
    `${path}.maxFileSizeBytes`,
  );
  const maxFilesPerField = assertInteger(
    obj.maxFilesPerField,
    `${path}.maxFilesPerField`,
  );
  if (maxFileSizeBytes <= 0) {
    throw new FormSerializationError(
      "INVALID_VALUE",
      `${path}.maxFileSizeBytes`,
      "Must be greater than 0",
    );
  }
  if (maxFilesPerField < 1) {
    throw new FormSerializationError(
      "INVALID_VALUE",
      `${path}.maxFilesPerField`,
      "Must be at least 1",
    );
  }
  return { allowedMimeTypes, maxFileSizeBytes, maxFilesPerField };
}

function parseFormStatus(raw: unknown, path: string): FormStatus {
  if (typeof raw !== "string" || !FORM_STATUS_SET.has(raw)) {
    throw new FormSerializationError(
      "INVALID_VALUE",
      path,
      `Expected one of: ${FORM_STATUSES.join(", ")}`,
    );
  }
  return raw as FormStatus;
}

function parseFormVisibility(raw: unknown, path: string): FormVisibility {
  if (typeof raw !== "string" || !FORM_VISIBILITY_SET.has(raw)) {
    throw new FormSerializationError(
      "INVALID_VALUE",
      path,
      `Expected one of: ${FORM_VISIBILITIES.join(", ")}`,
    );
  }
  return raw as FormVisibility;
}

function parseFormSettings(raw: unknown, path: string): FormSettings {
  const obj = assertRecord(raw, path);
  const slug = assertNonEmptyString(obj.slug, `${path}.slug`).toLowerCase();
  const status = parseFormStatus(obj.status, `${path}.status`);
  const visibility = parseFormVisibility(obj.visibility, `${path}.visibility`);
  const opensAt = parseNullableString(obj.opensAt, `${path}.opensAt`);
  const closesAt = parseNullableString(obj.closesAt, `${path}.closesAt`);
  const capacity = parseNullableInteger(obj.capacity, `${path}.capacity`);
  const allowMultipleResponses =
    obj.allowMultipleResponses === undefined
      ? DEFAULT_FORM_SETTINGS.allowMultipleResponses
      : assertBoolean(
          obj.allowMultipleResponses,
          `${path}.allowMultipleResponses`,
        );
  const successMessage =
    obj.successMessage === undefined || obj.successMessage === null
      ? DEFAULT_FORM_SETTINGS.successMessage
      : assertString(obj.successMessage, `${path}.successMessage`).trim() ||
        DEFAULT_FORM_SETTINGS.successMessage;
  const redirectUrl = parseNullableString(
    obj.redirectUrl,
    `${path}.redirectUrl`,
  );
  const dataCollectionNotice = parseNullableString(
    obj.dataCollectionNotice,
    `${path}.dataCollectionNotice`,
  );
  const uploadDefaults = parseUploadDefaults(
    obj.uploadDefaults,
    `${path}.uploadDefaults`,
  );
  const fileRetention = parseFileRetentionPolicy(
    obj.fileRetention,
    `${path}.fileRetention`,
  );

  return {
    slug,
    status,
    visibility,
    opensAt,
    closesAt,
    capacity,
    allowMultipleResponses,
    successMessage,
    redirectUrl,
    dataCollectionNotice,
    uploadDefaults,
    fileRetention,
  };
}

// ---------------------------------------------------------------------------
// Options & Per-Field Config Parsers
// ---------------------------------------------------------------------------

function parseFieldOptions(
  raw: unknown,
  path: string,
  reindex: boolean,
): readonly FieldOption[] {
  const entries = assertArray(raw, path);
  const seenIds = new Set<string>();

  const parsed = entries.map((entry, idx) => {
    const entryPath = `${path}[${String(idx)}]`;
    const obj = assertRecord(entry, entryPath);
    const id = assertNonEmptyString(obj.id, `${entryPath}.id`);
    if (isOtherAnswer(id)) {
      throw new FormSerializationError(
        "RESERVED_OPTION_ID",
        `${entryPath}.id`,
        'Option ID must not start with "other:"',
      );
    }
    if (seenIds.has(id)) {
      throw new FormSerializationError(
        "DUPLICATE_ID",
        `${entryPath}.id`,
        `Duplicate option ID "${id}"`,
      );
    }
    seenIds.add(id);

    const label = assertNonEmptyString(obj.label, `${entryPath}.label`);
    const order =
      obj.order === undefined
        ? idx
        : assertInteger(obj.order, `${entryPath}.order`);
    return { id, label, order };
  });

  parsed.sort((a, b) => a.order - b.order);

  if (!reindex) return parsed;
  return parsed.map((option, idx) => ({
    id: option.id,
    label: option.label,
    order: idx,
  }));
}

function parseTextConfig(raw: unknown, path: string): TextFieldConfig {
  const obj = raw === undefined ? {} : assertRecord(raw, path);
  const placeholder = parseOptionalString(
    obj.placeholder,
    `${path}.placeholder`,
  );
  const minLength = parseOptionalInteger(obj.minLength, `${path}.minLength`);
  const maxLength = parseOptionalInteger(obj.maxLength, `${path}.maxLength`);
  const pattern = parseOptionalString(obj.pattern, `${path}.pattern`);
  const patternMessage = parseOptionalString(
    obj.patternMessage,
    `${path}.patternMessage`,
  );
  return {
    ...(placeholder !== undefined ? { placeholder } : {}),
    ...(minLength !== undefined ? { minLength } : {}),
    ...(maxLength !== undefined ? { maxLength } : {}),
    ...(pattern !== undefined ? { pattern } : {}),
    ...(patternMessage !== undefined ? { patternMessage } : {}),
  };
}

function parseTextareaConfig(raw: unknown, path: string): TextareaFieldConfig {
  const obj = raw === undefined ? {} : assertRecord(raw, path);
  const placeholder = parseOptionalString(
    obj.placeholder,
    `${path}.placeholder`,
  );
  const minLength = parseOptionalInteger(obj.minLength, `${path}.minLength`);
  const maxLength = parseOptionalInteger(obj.maxLength, `${path}.maxLength`);
  const rows = parseOptionalInteger(obj.rows, `${path}.rows`);
  return {
    ...(placeholder !== undefined ? { placeholder } : {}),
    ...(minLength !== undefined ? { minLength } : {}),
    ...(maxLength !== undefined ? { maxLength } : {}),
    ...(rows !== undefined ? { rows } : {}),
  };
}

function parseEmailConfig(raw: unknown, path: string): EmailFieldConfig {
  const obj = raw === undefined ? {} : assertRecord(raw, path);
  const placeholder = parseOptionalString(
    obj.placeholder,
    `${path}.placeholder`,
  );
  const allowedDomains =
    obj.allowedDomains === undefined
      ? undefined
      : parseStringArray(obj.allowedDomains, `${path}.allowedDomains`);
  const pattern = parseOptionalString(obj.pattern, `${path}.pattern`);
  const patternMessage = parseOptionalString(
    obj.patternMessage,
    `${path}.patternMessage`,
  );
  return {
    ...(placeholder !== undefined ? { placeholder } : {}),
    ...(allowedDomains !== undefined ? { allowedDomains } : {}),
    ...(pattern !== undefined ? { pattern } : {}),
    ...(patternMessage !== undefined ? { patternMessage } : {}),
  };
}

function parsePhoneConfig(raw: unknown, path: string): PhoneFieldConfig {
  const obj = raw === undefined ? {} : assertRecord(raw, path);
  const placeholder = parseOptionalString(
    obj.placeholder,
    `${path}.placeholder`,
  );
  const pattern = parseOptionalString(obj.pattern, `${path}.pattern`);
  const patternMessage = parseOptionalString(
    obj.patternMessage,
    `${path}.patternMessage`,
  );
  return {
    ...(placeholder !== undefined ? { placeholder } : {}),
    ...(pattern !== undefined ? { pattern } : {}),
    ...(patternMessage !== undefined ? { patternMessage } : {}),
  };
}

function parseNumberConfig(raw: unknown, path: string): NumberFieldConfig {
  const obj = raw === undefined ? {} : assertRecord(raw, path);
  const placeholder = parseOptionalString(
    obj.placeholder,
    `${path}.placeholder`,
  );
  const min = parseOptionalNumber(obj.min, `${path}.min`);
  const max = parseOptionalNumber(obj.max, `${path}.max`);
  const step = parseOptionalNumber(obj.step, `${path}.step`);
  const integerOnly = parseOptionalBoolean(
    obj.integerOnly,
    `${path}.integerOnly`,
  );
  return {
    ...(placeholder !== undefined ? { placeholder } : {}),
    ...(min !== undefined ? { min } : {}),
    ...(max !== undefined ? { max } : {}),
    ...(step !== undefined ? { step } : {}),
    ...(integerOnly !== undefined ? { integerOnly } : {}),
  };
}

function parseSelectConfig(raw: unknown, path: string): SelectFieldConfig {
  const obj = raw === undefined ? {} : assertRecord(raw, path);
  const placeholder = parseOptionalString(
    obj.placeholder,
    `${path}.placeholder`,
  );
  const allowOther = parseOptionalBoolean(obj.allowOther, `${path}.allowOther`);
  return {
    ...(placeholder !== undefined ? { placeholder } : {}),
    ...(allowOther !== undefined ? { allowOther } : {}),
  };
}

function parseRadioConfig(raw: unknown, path: string): RadioFieldConfig {
  const obj = raw === undefined ? {} : assertRecord(raw, path);
  const allowOther = parseOptionalBoolean(obj.allowOther, `${path}.allowOther`);
  return {
    ...(allowOther !== undefined ? { allowOther } : {}),
  };
}

function parseMultiselectConfig(
  raw: unknown,
  path: string,
): MultiselectFieldConfig {
  const obj = raw === undefined ? {} : assertRecord(raw, path);
  const minSelections = parseOptionalInteger(
    obj.minSelections,
    `${path}.minSelections`,
  );
  const maxSelections = parseOptionalInteger(
    obj.maxSelections,
    `${path}.maxSelections`,
  );
  const allowOther = parseOptionalBoolean(obj.allowOther, `${path}.allowOther`);
  return {
    ...(minSelections !== undefined ? { minSelections } : {}),
    ...(maxSelections !== undefined ? { maxSelections } : {}),
    ...(allowOther !== undefined ? { allowOther } : {}),
  };
}

function parseCheckboxConfig(raw: unknown, path: string): CheckboxFieldConfig {
  const obj = raw === undefined ? {} : assertRecord(raw, path);
  const checkboxLabel = parseOptionalString(
    obj.checkboxLabel,
    `${path}.checkboxLabel`,
  );
  const defaultChecked = parseOptionalBoolean(
    obj.defaultChecked,
    `${path}.defaultChecked`,
  );
  return {
    ...(checkboxLabel !== undefined ? { checkboxLabel } : {}),
    ...(defaultChecked !== undefined ? { defaultChecked } : {}),
  };
}

function parseDateConfig(raw: unknown, path: string): DateFieldConfig {
  const obj = raw === undefined ? {} : assertRecord(raw, path);
  const minDate = parseOptionalString(obj.minDate, `${path}.minDate`);
  const maxDate = parseOptionalString(obj.maxDate, `${path}.maxDate`);
  return {
    ...(minDate !== undefined ? { minDate } : {}),
    ...(maxDate !== undefined ? { maxDate } : {}),
  };
}

function parseTimeConfig(raw: unknown, path: string): TimeFieldConfig {
  const obj = raw === undefined ? {} : assertRecord(raw, path);
  const minTime = parseOptionalString(obj.minTime, `${path}.minTime`);
  const maxTime = parseOptionalString(obj.maxTime, `${path}.maxTime`);
  return {
    ...(minTime !== undefined ? { minTime } : {}),
    ...(maxTime !== undefined ? { maxTime } : {}),
  };
}

function parseRatingConfig(raw: unknown, path: string): RatingFieldConfig {
  const obj = assertRecord(raw, path);
  const min = assertInteger(obj.min, `${path}.min`);
  const max = assertInteger(obj.max, `${path}.max`);
  const minLabel = parseOptionalString(obj.minLabel, `${path}.minLabel`);
  const maxLabel = parseOptionalString(obj.maxLabel, `${path}.maxLabel`);
  return {
    min,
    max,
    ...(minLabel !== undefined ? { minLabel } : {}),
    ...(maxLabel !== undefined ? { maxLabel } : {}),
  };
}

function parseFileConfig(raw: unknown, path: string): FileFieldConfig {
  const obj = assertRecord(raw, path);
  const allowedMimeTypes = parseStringArray(
    obj.allowedMimeTypes,
    `${path}.allowedMimeTypes`,
  );
  const maxFileSizeBytes = assertInteger(
    obj.maxFileSizeBytes,
    `${path}.maxFileSizeBytes`,
  );
  const maxFiles = assertInteger(obj.maxFiles, `${path}.maxFiles`);
  return { allowedMimeTypes, maxFileSizeBytes, maxFiles };
}

function parseSectionConfig(raw: unknown, path: string): SectionItemConfig {
  const obj = raw === undefined ? {} : assertRecord(raw, path);
  const description = parseOptionalString(
    obj.description,
    `${path}.description`,
  );
  return {
    ...(description !== undefined ? { description } : {}),
  };
}

function parsePageBreakConfig(raw: unknown, path: string): PageBreakItemConfig {
  const obj = raw === undefined ? {} : assertRecord(raw, path);
  const nextButtonLabel = parseOptionalString(
    obj.nextButtonLabel,
    `${path}.nextButtonLabel`,
  );
  const previousButtonLabel = parseOptionalString(
    obj.previousButtonLabel,
    `${path}.previousButtonLabel`,
  );
  return {
    ...(nextButtonLabel !== undefined ? { nextButtonLabel } : {}),
    ...(previousButtonLabel !== undefined ? { previousButtonLabel } : {}),
  };
}

function parseFormItem(
  raw: unknown,
  path: string,
  fallbackOrder: number,
  reindexOptions: boolean,
): FormItem {
  const obj = assertRecord(raw, path);
  const id = assertNonEmptyString(obj.id, `${path}.id`);
  const key = assertNonEmptyString(obj.key, `${path}.key`);
  const order =
    obj.order === undefined
      ? fallbackOrder
      : assertInteger(obj.order, `${path}.order`);
  const label = assertNonEmptyString(obj.label, `${path}.label`);
  const helpText = parseOptionalString(obj.helpText, `${path}.helpText`);
  const base = {
    id,
    key,
    order,
    label,
    ...(helpText !== undefined ? { helpText } : {}),
  };

  const type = obj.type;
  if (type === "section") {
    return {
      ...base,
      type: "section",
      config: parseSectionConfig(obj.config, `${path}.config`),
    };
  }
  if (type === "page_break") {
    return {
      ...base,
      type: "page_break",
      config: parsePageBreakConfig(obj.config, `${path}.config`),
    };
  }

  const questionBase = {
    ...base,
    required:
      obj.required === undefined
        ? false
        : assertBoolean(obj.required, `${path}.required`),
    excludeFromSavedProgress:
      obj.excludeFromSavedProgress === undefined
        ? false
        : assertBoolean(
            obj.excludeFromSavedProgress,
            `${path}.excludeFromSavedProgress`,
          ),
  };

  switch (type) {
    case "text":
      return {
        ...questionBase,
        type: "text",
        config: parseTextConfig(obj.config, `${path}.config`),
      };
    case "email":
      return {
        ...questionBase,
        type: "email",
        config: parseEmailConfig(obj.config, `${path}.config`),
      };
    case "phone":
      return {
        ...questionBase,
        type: "phone",
        config: parsePhoneConfig(obj.config, `${path}.config`),
      };
    case "number":
      return {
        ...questionBase,
        type: "number",
        config: parseNumberConfig(obj.config, `${path}.config`),
      };
    case "textarea":
      return {
        ...questionBase,
        type: "textarea",
        config: parseTextareaConfig(obj.config, `${path}.config`),
      };
    case "select":
      return {
        ...questionBase,
        type: "select",
        options: parseFieldOptions(
          obj.options,
          `${path}.options`,
          reindexOptions,
        ),
        config: parseSelectConfig(obj.config, `${path}.config`),
      };
    case "radio":
      return {
        ...questionBase,
        type: "radio",
        options: parseFieldOptions(
          obj.options,
          `${path}.options`,
          reindexOptions,
        ),
        config: parseRadioConfig(obj.config, `${path}.config`),
      };
    case "multiselect":
      return {
        ...questionBase,
        type: "multiselect",
        options: parseFieldOptions(
          obj.options,
          `${path}.options`,
          reindexOptions,
        ),
        config: parseMultiselectConfig(obj.config, `${path}.config`),
      };
    case "checkbox":
      return {
        ...questionBase,
        type: "checkbox",
        config: parseCheckboxConfig(obj.config, `${path}.config`),
      };
    case "date":
      return {
        ...questionBase,
        type: "date",
        config: parseDateConfig(obj.config, `${path}.config`),
      };
    case "time":
      return {
        ...questionBase,
        type: "time",
        config: parseTimeConfig(obj.config, `${path}.config`),
      };
    case "rating":
      return {
        ...questionBase,
        type: "rating",
        config: parseRatingConfig(obj.config, `${path}.config`),
      };
    case "file":
      return {
        ...questionBase,
        type: "file",
        config: parseFileConfig(obj.config, `${path}.config`),
      };
    default:
      throw new FormSerializationError(
        "INVALID_VALUE",
        `${path}.type`,
        `Unsupported form item type "${String(type)}"`,
      );
  }
}

function parseFormItems(
  raw: unknown,
  path: string,
  reindex: boolean,
): readonly FormItem[] {
  const entries = assertArray(raw, path);
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();

  const parsed = entries.map((entry, idx) => {
    const itemPath = `${path}[${String(idx)}]`;
    const item = parseFormItem(entry, itemPath, idx, reindex);
    if (seenIds.has(item.id)) {
      throw new FormSerializationError(
        "DUPLICATE_ID",
        `${itemPath}.id`,
        `Duplicate item ID "${item.id}"`,
      );
    }
    seenIds.add(item.id);
    if (seenKeys.has(item.key)) {
      throw new FormSerializationError(
        "DUPLICATE_KEY",
        `${itemPath}.key`,
        `Duplicate item key "${item.key}"`,
      );
    }
    seenKeys.add(item.key);
    return item;
  });

  parsed.sort((a, b) => a.order - b.order);

  if (!reindex) return parsed;
  return parsed.map((item, idx) => ({ ...item, order: idx }));
}

// ---------------------------------------------------------------------------
// Logic Rules & Response Statuses Parsers
// ---------------------------------------------------------------------------

function parseMatch(raw: unknown, path: string): "all" | "any" {
  if (raw === "all" || raw === "any") return raw;
  throw new FormSerializationError(
    "INVALID_VALUE",
    path,
    'Expected "all" or "any"',
  );
}

function parseCheck(raw: unknown, path: string): Check {
  const obj = assertRecord(raw, path);
  const field = assertNonEmptyString(obj.field, `${path}.field`);
  const operator = obj.operator;

  if (operator === "is_empty" || operator === "is_answered") {
    return { field, operator };
  }
  if (operator === "equals" || operator === "not_equals") {
    if (
      typeof obj.value !== "string" &&
      (typeof obj.value !== "number" || !Number.isFinite(obj.value))
    ) {
      throw new FormSerializationError(
        "INVALID_VALUE",
        `${path}.value`,
        "Expected a string or finite number",
      );
    }
    return { field, operator, value: obj.value };
  }
  if (operator === "contains") {
    const value = assertNonEmptyString(obj.value, `${path}.value`);
    return { field, operator, value };
  }
  if (operator === "greater_than" || operator === "less_than") {
    const value = assertNumber(obj.value, `${path}.value`);
    return { field, operator, value };
  }

  throw new FormSerializationError(
    "INVALID_VALUE",
    `${path}.operator`,
    `Unsupported logic operator "${String(operator)}"`,
  );
}

function parseCheckGroup(raw: unknown, path: string): CheckGroup {
  const obj = assertRecord(raw, path);
  const match = parseMatch(obj.match, `${path}.match`);
  const entries = assertArray(obj.checks, `${path}.checks`);
  const checks = entries.map((entry, idx) => {
    const entryPath = `${path}.checks[${String(idx)}]`;
    if (isRecord(entry) && "checks" in entry) {
      throw new FormSerializationError(
        "NESTING_TOO_DEEP",
        entryPath,
        "Check groups cannot be nested inside another check group",
      );
    }
    return parseCheck(entry, entryPath);
  });
  return { match, checks };
}

function parseCondition(raw: unknown, path: string): Condition {
  const obj = assertRecord(raw, path);
  const match = parseMatch(obj.match, `${path}.match`);
  const entries = assertArray(obj.checks, `${path}.checks`);
  const checks = entries.map((entry, idx) => {
    const entryPath = `${path}.checks[${String(idx)}]`;
    if (isRecord(entry) && "checks" in entry) {
      return parseCheckGroup(entry, entryPath);
    }
    return parseCheck(entry, entryPath);
  });
  return { match, checks };
}

function parseAction(raw: unknown, path: string): Action {
  const obj = assertRecord(raw, path);
  const type = obj.type;
  if (type === "show") {
    return {
      type: "show",
      target: assertNonEmptyString(obj.target, `${path}.target`),
    };
  }
  if (type === "jump") {
    return {
      type: "jump",
      after: assertNonEmptyString(obj.after, `${path}.after`),
      to: assertNonEmptyString(obj.to, `${path}.to`),
    };
  }
  if (type === "finish") {
    return {
      type: "finish",
      after: assertNonEmptyString(obj.after, `${path}.after`),
    };
  }
  throw new FormSerializationError(
    "INVALID_VALUE",
    `${path}.type`,
    `Unsupported logic action type "${String(type)}"`,
  );
}

function parseDraftLogicRules(
  raw: unknown,
  path: string,
  reindex: boolean,
): readonly DraftLogicRule[] {
  const entries = assertArray(raw, path);
  const seenIds = new Set<string>();

  const parsed = entries.map((entry, idx) => {
    const rulePath = `${path}[${String(idx)}]`;
    const obj = assertRecord(entry, rulePath);
    const id = assertNonEmptyString(obj.id, `${rulePath}.id`);
    if (seenIds.has(id)) {
      throw new FormSerializationError(
        "DUPLICATE_ID",
        `${rulePath}.id`,
        `Duplicate logic rule ID "${id}"`,
      );
    }
    seenIds.add(id);

    const order =
      obj.order === undefined
        ? idx
        : assertInteger(obj.order, `${rulePath}.order`);
    const enabled =
      obj.enabled === undefined
        ? true
        : assertBoolean(obj.enabled, `${rulePath}.enabled`);
    const when = parseCondition(obj.when, `${rulePath}.when`);
    const action = parseAction(obj.action, `${rulePath}.action`);
    return { id, order, enabled, when, action };
  });

  parsed.sort((a, b) => a.order - b.order);

  if (!reindex) return parsed;
  return parsed.map((rule, idx) => ({ ...rule, order: idx }));
}

function parsePublicLogicRules(
  raw: unknown,
  path: string,
): readonly LogicRule[] {
  const entries = assertArray(raw, path);
  const seenIds = new Set<string>();

  return entries.map((entry, idx) => {
    const rulePath = `${path}[${String(idx)}]`;
    const obj = assertRecord(entry, rulePath);
    const id = assertNonEmptyString(obj.id, `${rulePath}.id`);
    if (seenIds.has(id)) {
      throw new FormSerializationError(
        "DUPLICATE_ID",
        `${rulePath}.id`,
        `Duplicate logic rule ID "${id}"`,
      );
    }
    seenIds.add(id);

    const when = parseCondition(obj.when, `${rulePath}.when`);
    const action = parseAction(obj.action, `${rulePath}.action`);
    return { id, when, action };
  });
}

function parseResponseStatuses(
  raw: unknown,
  path: string,
  reindex: boolean,
): readonly ResponseStatusDefinition[] {
  const entries = assertArray(raw, path);
  const seenIds = new Set<string>();
  const seenLabels = new Set<string>();
  let defaultCount = 0;

  const parsed = entries.map((entry, idx) => {
    const statusPath = `${path}[${String(idx)}]`;
    const obj = assertRecord(entry, statusPath);
    const id = assertNonEmptyString(obj.id, `${statusPath}.id`);
    if (seenIds.has(id)) {
      throw new FormSerializationError(
        "DUPLICATE_ID",
        `${statusPath}.id`,
        `Duplicate response status ID "${id}"`,
      );
    }
    seenIds.add(id);

    const label = assertNonEmptyString(obj.label, `${statusPath}.label`);
    const labelKey = label.toLowerCase();
    if (seenLabels.has(labelKey)) {
      throw new FormSerializationError(
        "DUPLICATE_KEY",
        `${statusPath}.label`,
        `Duplicate response status label "${label}"`,
      );
    }
    seenLabels.add(labelKey);

    const color =
      parseOptionalString(obj.color, `${statusPath}.color`) ?? "#6b5cfa";
    const order =
      obj.order === undefined
        ? idx
        : assertInteger(obj.order, `${statusPath}.order`);
    const isDefault =
      obj.isDefault === undefined
        ? false
        : assertBoolean(obj.isDefault, `${statusPath}.isDefault`);
    if (isDefault) {
      defaultCount += 1;
      if (defaultCount > 1) {
        throw new FormSerializationError(
          "MULTIPLE_DEFAULT_STATUSES",
          `${statusPath}.isDefault`,
          "Only one response status may be marked as default",
        );
      }
    }
    return { id, label, color, order, isDefault };
  });

  parsed.sort((a, b) => a.order - b.order);

  if (!reindex) return parsed;
  return parsed.map((status, idx) => ({ ...status, order: idx }));
}

// ---------------------------------------------------------------------------
// Public API: Serialisers, Parsers & Helpers
// ---------------------------------------------------------------------------

/**
 * Normalizes and validates builder state into the exact `p_payload` object
 * expected by `public.save_form_definition(p_form_id, p_expected_revision, p_payload)`.
 */
export function serializeSavePayload(
  input: SaveFormDefinitionInput,
): SaveFormDefinitionPayload {
  const title = assertNonEmptyString(input.title, "title");
  const description = parseNullableString(input.description, "description");
  const settings = parseFormSettings(input.settings, "settings");
  const items = parseFormItems(input.items, "items", true);
  const logicRules = parseDraftLogicRules(input.logicRules, "logicRules", true);
  const responseStatuses = parseResponseStatuses(
    input.responseStatuses,
    "responseStatuses",
    true,
  );

  return {
    title,
    description,
    settings,
    items,
    logicRules,
    responseStatuses,
  };
}

/** Validates and parses raw JSON returned by `public.get_form_definition`. */
export function parseFormDefinition(raw: unknown): FormDefinition {
  const obj = assertRecord(raw, "formDefinition");
  const id = assertNonEmptyString(obj.id, "formDefinition.id");
  const title = assertNonEmptyString(obj.title, "formDefinition.title");
  const description = parseNullableString(
    obj.description,
    "formDefinition.description",
  );
  const revision = assertInteger(obj.revision, "formDefinition.revision");
  if (revision < 1) {
    throw new FormSerializationError(
      "INVALID_VALUE",
      "formDefinition.revision",
      "Revision must be >= 1",
    );
  }
  const publishedVersion = parseNullableInteger(
    obj.publishedVersion,
    "formDefinition.publishedVersion",
  );
  if (publishedVersion !== null && publishedVersion < 1) {
    throw new FormSerializationError(
      "INVALID_VALUE",
      "formDefinition.publishedVersion",
      "Published version must be >= 1 when present",
    );
  }
  const hasUnpublishedChanges = assertBoolean(
    obj.hasUnpublishedChanges,
    "formDefinition.hasUnpublishedChanges",
  );
  const settings = parseFormSettings(obj.settings, "formDefinition.settings");
  const items = parseFormItems(obj.items, "formDefinition.items", false);
  const logicRules = parseDraftLogicRules(
    obj.logicRules,
    "formDefinition.logicRules",
    false,
  );
  const responseStatuses = parseResponseStatuses(
    obj.responseStatuses,
    "formDefinition.responseStatuses",
    false,
  );
  const createdAt = assertNonEmptyString(
    obj.createdAt,
    "formDefinition.createdAt",
  );
  const updatedAt = assertNonEmptyString(
    obj.updatedAt,
    "formDefinition.updatedAt",
  );

  return {
    id,
    title,
    description,
    revision,
    publishedVersion,
    hasUnpublishedChanges,
    settings,
    items,
    logicRules,
    responseStatuses,
    createdAt,
    updatedAt,
  };
}

/** Validates and parses raw JSON returned by `public.get_public_form_definition`. */
export function parsePublicFormDefinition(raw: unknown): PublicFormDefinition {
  const obj = assertRecord(raw, "publicForm");
  const id = assertNonEmptyString(obj.id, "publicForm.id");
  const slug = assertNonEmptyString(obj.slug, "publicForm.slug").toLowerCase();
  const title = assertNonEmptyString(obj.title, "publicForm.title");
  const description = parseNullableString(
    obj.description,
    "publicForm.description",
  );
  const version = assertInteger(obj.version, "publicForm.version");
  if (version < 1) {
    throw new FormSerializationError(
      "INVALID_VALUE",
      "publicForm.version",
      "Version must be >= 1",
    );
  }
  const status = parseFormStatus(obj.status, "publicForm.status");
  if (status === "draft") {
    throw new FormSerializationError(
      "DRAFT_NOT_PUBLIC",
      "publicForm.status",
      'Public form definitions cannot have status "draft"',
    );
  }
  const opensAt = parseNullableString(obj.opensAt, "publicForm.opensAt");
  const closesAt = parseNullableString(obj.closesAt, "publicForm.closesAt");
  const capacity = parseNullableInteger(obj.capacity, "publicForm.capacity");
  const allowMultipleResponses = assertBoolean(
    obj.allowMultipleResponses,
    "publicForm.allowMultipleResponses",
  );
  const successMessage = assertNonEmptyString(
    obj.successMessage,
    "publicForm.successMessage",
  );
  const redirectUrl = parseNullableString(
    obj.redirectUrl,
    "publicForm.redirectUrl",
  );
  const dataCollectionNotice = parseNullableString(
    obj.dataCollectionNotice,
    "publicForm.dataCollectionNotice",
  );
  const items = parseFormItems(obj.items, "publicForm.items", false);
  const logicRules = parsePublicLogicRules(
    obj.logicRules,
    "publicForm.logicRules",
  );
  const publishedAt = assertNonEmptyString(
    obj.publishedAt,
    "publicForm.publishedAt",
  );

  return {
    id,
    slug,
    title,
    description,
    version,
    status,
    opensAt,
    closesAt,
    capacity,
    allowMultipleResponses,
    successMessage,
    redirectUrl,
    dataCollectionNotice,
    items,
    logicRules,
    publishedAt,
  };
}

/** Validates and parses raw JSON returned by `public.save_form_definition`. */
export function parseSaveFormDefinitionResult(
  raw: unknown,
): SaveFormDefinitionResult {
  const obj = assertRecord(raw, "saveResult");
  const ok = assertBoolean(obj.ok, "saveResult.ok");
  if (ok) {
    return {
      ok: true,
      revision: assertInteger(obj.revision, "saveResult.revision"),
      updatedAt: assertNonEmptyString(obj.updatedAt, "saveResult.updatedAt"),
    };
  }
  if (obj.error !== "STALE_REVISION") {
    throw new FormSerializationError(
      "INVALID_VALUE",
      "saveResult.error",
      'Expected error "STALE_REVISION"',
    );
  }
  return {
    ok: false,
    error: "STALE_REVISION",
    currentRevision: assertInteger(
      obj.currentRevision,
      "saveResult.currentRevision",
    ),
  };
}

function parsePublishFormIssue(raw: unknown, path: string): PublishFormIssue {
  const obj = assertRecord(raw, path);
  const code = obj.code;
  if (typeof code !== "string" || !PUBLISH_ISSUE_CODES.has(code)) {
    throw new FormSerializationError(
      "INVALID_VALUE",
      `${path}.code`,
      `Unknown publish issue code "${String(code)}"`,
    );
  }
  const message = assertNonEmptyString(obj.message, `${path}.message`);
  const itemId = parseOptionalString(obj.itemId, `${path}.itemId`);
  const ruleId = parseOptionalString(obj.ruleId, `${path}.ruleId`);
  return {
    code: code as PublishFormIssueCode,
    message,
    ...(itemId !== undefined ? { itemId } : {}),
    ...(ruleId !== undefined ? { ruleId } : {}),
  };
}

/** Validates and parses raw JSON returned by `public.publish_form`. */
export function parsePublishFormResult(raw: unknown): PublishFormResult {
  const obj = assertRecord(raw, "publishResult");
  const ok = assertBoolean(obj.ok, "publishResult.ok");
  if (ok) {
    return {
      ok: true,
      formId: assertNonEmptyString(obj.formId, "publishResult.formId"),
      version: assertInteger(obj.version, "publishResult.version"),
      revision: assertInteger(obj.revision, "publishResult.revision"),
      publishedAt: assertNonEmptyString(
        obj.publishedAt,
        "publishResult.publishedAt",
      ),
    };
  }
  if (obj.error !== "INVALID_FORM") {
    throw new FormSerializationError(
      "INVALID_VALUE",
      "publishResult.error",
      'Expected error "INVALID_FORM"',
    );
  }
  const rawIssues = assertArray(obj.issues, "publishResult.issues");
  const issues = rawIssues.map((issue, idx) =>
    parsePublishFormIssue(issue, `publishResult.issues[${String(idx)}]`),
  );
  return { ok: false, error: "INVALID_FORM", issues };
}

/** Validates and parses raw JSON returned by `public.close_form`. */
export function parseCloseFormResult(raw: unknown): CloseFormResult {
  const obj = assertRecord(raw, "closeResult");
  const ok = assertBoolean(obj.ok, "closeResult.ok");
  if (!ok || obj.status !== "closed") {
    throw new FormSerializationError(
      "INVALID_VALUE",
      "closeResult",
      'Expected { ok: true, status: "closed", ... }',
    );
  }
  return {
    ok: true,
    formId: assertNonEmptyString(obj.formId, "closeResult.formId"),
    status: "closed",
    revision: assertInteger(obj.revision, "closeResult.revision"),
    updatedAt: assertNonEmptyString(obj.updatedAt, "closeResult.updatedAt"),
  };
}

/**
 * Generates a URL-safe slug matching the database constraint
 * `^[a-z0-9]+(?:-[a-z0-9]+)*$` (max 100 characters).
 */
export function createSlug(title: string): string {
  const normalized = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/g, "");

  return normalized.length > 0 ? normalized : "form";
}

/**
 * Converts an existing form definition into a reusable template definition,
 * stripping form-specific identity (`slug`, `status`, `revision`, version).
 */
export function toTemplateDefinition(
  definition: FormDefinition,
): FormTemplateDefinition {
  const payload = serializeSavePayload({
    formId: definition.id,
    expectedRevision: definition.revision,
    title: definition.title,
    description: definition.description,
    settings: definition.settings,
    items: definition.items,
    logicRules: definition.logicRules,
    responseStatuses: definition.responseStatuses,
  });

  const templateSettings: Omit<FormSettings, "slug" | "status"> = {
    visibility: payload.settings.visibility,
    opensAt: payload.settings.opensAt,
    closesAt: payload.settings.closesAt,
    capacity: payload.settings.capacity,
    allowMultipleResponses: payload.settings.allowMultipleResponses,
    successMessage: payload.settings.successMessage,
    redirectUrl: payload.settings.redirectUrl,
    dataCollectionNotice: payload.settings.dataCollectionNotice,
    uploadDefaults: payload.settings.uploadDefaults,
    fileRetention: payload.settings.fileRetention,
  };

  return {
    title: payload.title,
    description: payload.description,
    settings: templateSettings,
    items: payload.items,
    logicRules: payload.logicRules,
    responseStatuses: payload.responseStatuses,
  };
}
