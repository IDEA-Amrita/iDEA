import type { LogicRule } from "./logic.ts";

/**
 * Shared Form Contract (Nithin & Shivaditya).
 *
 * Pure TypeScript definitions with zero browser, React, or Node imports so both
 * the frontend (Vite/React) and Supabase Edge Functions (Deno 2) can import
 * this module directly.
 */

// ---------------------------------------------------------------------------
// Item & Field Type Registries
// ---------------------------------------------------------------------------

export const FIELD_TYPES = [
  "text",
  "email",
  "phone",
  "number",
  "textarea",
  "select",
  "radio",
  "multiselect",
  "checkbox",
  "date",
  "time",
  "rating",
  "file",
] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

export const CHOICE_FIELD_TYPES = ["select", "radio", "multiselect"] as const;

export type ChoiceFieldType = (typeof CHOICE_FIELD_TYPES)[number];

export const LAYOUT_ITEM_TYPES = ["section", "page_break"] as const;

export type LayoutItemType = (typeof LAYOUT_ITEM_TYPES)[number];

export const FORM_ITEM_TYPES = [...FIELD_TYPES, ...LAYOUT_ITEM_TYPES] as const;

export type FormItemType = (typeof FORM_ITEM_TYPES)[number];

// ---------------------------------------------------------------------------
// Form Status, Visibility & Retention
// ---------------------------------------------------------------------------

export const FORM_STATUSES = [
  "draft",
  "scheduled",
  "published",
  "closed",
] as const;

export type FormStatus = (typeof FORM_STATUSES)[number];

export const FORM_VISIBILITIES = ["public", "unlisted"] as const;

export type FormVisibility = (typeof FORM_VISIBILITIES)[number];

export const FILE_RETENTION_DAYS = [30, 60, 90] as const;

export type FileRetentionDays = (typeof FILE_RETENTION_DAYS)[number];

export type FileRetentionPolicy =
  | {
      readonly mode: "after_close";
      readonly days: FileRetentionDays;
    }
  | {
      readonly mode: "fixed_date";
      /** ISO-8601 UTC timestamp when uploaded attachments expire. */
      readonly expiresAt: string;
    }
  | {
      readonly mode: "manual";
    };

export interface UploadDefaults {
  /** Allowed MIME types (e.g. "application/pdf", "image/png"). */
  readonly allowedMimeTypes: readonly string[];
  /** Maximum size per uploaded file, in bytes. */
  readonly maxFileSizeBytes: number;
  /** Maximum number of files accepted per file field. */
  readonly maxFilesPerField: number;
}

export interface FormSettings {
  readonly slug: string;
  readonly status: FormStatus;
  readonly visibility: FormVisibility;
  /** ISO-8601 timestamp when a scheduled form opens, or null if immediate. */
  readonly opensAt: string | null;
  /** ISO-8601 timestamp when a form closes automatically, or null if open-ended. */
  readonly closesAt: string | null;
  /** Maximum accepted responses, or null for unlimited capacity. */
  readonly capacity: number | null;
  /**
   * Whether the same browser may submit more than once.
   * Defaults to false (single response per browser).
   */
  readonly allowMultipleResponses: boolean;
  readonly successMessage: string;
  /** Optional URL to redirect to after a successful submission. */
  readonly redirectUrl: string | null;
  /** Optional notice explaining how submitted data is collected and retained. */
  readonly dataCollectionNotice: string | null;
  readonly uploadDefaults: UploadDefaults;
  readonly fileRetention: FileRetentionPolicy;
}

export const DEFAULT_UPLOAD_DEFAULTS: UploadDefaults = {
  allowedMimeTypes: [
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
  ],
  maxFileSizeBytes: 5 * 1024 * 1024,
  maxFilesPerField: 1,
};

export const DEFAULT_FILE_RETENTION: FileRetentionPolicy = {
  mode: "after_close",
  days: 90,
};

export const DEFAULT_FORM_SETTINGS: Omit<FormSettings, "slug"> = {
  status: "draft",
  visibility: "public",
  opensAt: null,
  closesAt: null,
  capacity: null,
  allowMultipleResponses: false,
  successMessage: "Thank you for your response.",
  redirectUrl: null,
  dataCollectionNotice: null,
  uploadDefaults: DEFAULT_UPLOAD_DEFAULTS,
  fileRetention: DEFAULT_FILE_RETENTION,
};

// ---------------------------------------------------------------------------
// Options & Per-Field Configuration
// ---------------------------------------------------------------------------

export interface FieldOption {
  /**
   * Stable option ID stored in answers and referenced by logic rules so labels
   * can be edited safely. Must never start with `other:`.
   */
  readonly id: string;
  readonly label: string;
  readonly order: number;
}

export interface TextFieldConfig {
  readonly placeholder?: string;
  readonly minLength?: number;
  readonly maxLength?: number;
  /** Regular expression pattern (ECMAScript syntax) validated on client & server. */
  readonly pattern?: string;
  /** Human-readable error shown when `pattern` does not match. */
  readonly patternMessage?: string;
}

export interface TextareaFieldConfig {
  readonly placeholder?: string;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly rows?: number;
}

export interface EmailFieldConfig {
  readonly placeholder?: string;
  /** Optional allow-list of email domains (e.g. ["cb.students.amrita.edu"]). */
  readonly allowedDomains?: readonly string[];
  readonly pattern?: string;
  readonly patternMessage?: string;
}

export interface PhoneFieldConfig {
  readonly placeholder?: string;
  readonly pattern?: string;
  readonly patternMessage?: string;
}

export interface NumberFieldConfig {
  readonly placeholder?: string;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly integerOnly?: boolean;
}

export interface SelectFieldConfig {
  readonly placeholder?: string;
  readonly allowOther?: boolean;
}

export interface RadioFieldConfig {
  readonly allowOther?: boolean;
}

export interface MultiselectFieldConfig {
  readonly minSelections?: number;
  readonly maxSelections?: number;
  readonly allowOther?: boolean;
}

export interface CheckboxFieldConfig {
  /** Optional label displayed beside the checkbox control itself. */
  readonly checkboxLabel?: string;
  readonly defaultChecked?: boolean;
}

export interface DateFieldConfig {
  /** Earliest allowed date in YYYY-MM-DD format. */
  readonly minDate?: string;
  /** Latest allowed date in YYYY-MM-DD format. */
  readonly maxDate?: string;
}

export interface TimeFieldConfig {
  /** Earliest allowed time in HH:MM (24-hour) format. */
  readonly minTime?: string;
  /** Latest allowed time in HH:MM (24-hour) format. */
  readonly maxTime?: string;
}

export interface RatingFieldConfig {
  readonly min: number;
  readonly max: number;
  readonly minLabel?: string;
  readonly maxLabel?: string;
}

export interface FileFieldConfig {
  /** Allowed MIME types for this specific upload field. */
  readonly allowedMimeTypes: readonly string[];
  /** Maximum size per file in bytes. */
  readonly maxFileSizeBytes: number;
  /** Maximum number of files accepted for this field. */
  readonly maxFiles: number;
}

export interface SectionItemConfig {
  /** Optional rich subtitle/description rendered beneath the section heading. */
  readonly description?: string;
}

export interface PageBreakItemConfig {
  readonly nextButtonLabel?: string;
  readonly previousButtonLabel?: string;
}

// ---------------------------------------------------------------------------
// Form Items (Discriminated Union on `type`)
// ---------------------------------------------------------------------------

export interface FormItemBase {
  readonly id: string;
  /** Stable machine-friendly key within the form (used in exports and references). */
  readonly key: string;
  readonly order: number;
  readonly label: string;
  readonly helpText?: string;
}

export interface QuestionFieldBase extends FormItemBase {
  readonly required: boolean;
  /**
   * Per-question "Don't save in browser" toggle.
   * When true, client-side saved progress must exclude this question's answer.
   */
  readonly excludeFromSavedProgress: boolean;
}

export interface TextFieldItem extends QuestionFieldBase {
  readonly type: "text";
  readonly config: TextFieldConfig;
}

export interface EmailFieldItem extends QuestionFieldBase {
  readonly type: "email";
  readonly config: EmailFieldConfig;
}

export interface PhoneFieldItem extends QuestionFieldBase {
  readonly type: "phone";
  readonly config: PhoneFieldConfig;
}

export interface NumberFieldItem extends QuestionFieldBase {
  readonly type: "number";
  readonly config: NumberFieldConfig;
}

export interface TextareaFieldItem extends QuestionFieldBase {
  readonly type: "textarea";
  readonly config: TextareaFieldConfig;
}

export interface SelectFieldItem extends QuestionFieldBase {
  readonly type: "select";
  readonly options: readonly FieldOption[];
  readonly config: SelectFieldConfig;
}

export interface RadioFieldItem extends QuestionFieldBase {
  readonly type: "radio";
  readonly options: readonly FieldOption[];
  readonly config: RadioFieldConfig;
}

export interface MultiselectFieldItem extends QuestionFieldBase {
  readonly type: "multiselect";
  readonly options: readonly FieldOption[];
  readonly config: MultiselectFieldConfig;
}

export interface CheckboxFieldItem extends QuestionFieldBase {
  readonly type: "checkbox";
  readonly config: CheckboxFieldConfig;
}

export interface DateFieldItem extends QuestionFieldBase {
  readonly type: "date";
  readonly config: DateFieldConfig;
}

export interface TimeFieldItem extends QuestionFieldBase {
  readonly type: "time";
  readonly config: TimeFieldConfig;
}

export interface RatingFieldItem extends QuestionFieldBase {
  readonly type: "rating";
  readonly config: RatingFieldConfig;
}

export interface FileFieldItem extends QuestionFieldBase {
  readonly type: "file";
  readonly config: FileFieldConfig;
}

export interface SectionItem extends FormItemBase {
  readonly type: "section";
  readonly config: SectionItemConfig;
}

export interface PageBreakItem extends FormItemBase {
  readonly type: "page_break";
  readonly config: PageBreakItemConfig;
}

export type ChoiceFieldItem =
  SelectFieldItem | RadioFieldItem | MultiselectFieldItem;

export type QuestionFieldItem =
  | TextFieldItem
  | EmailFieldItem
  | PhoneFieldItem
  | NumberFieldItem
  | TextareaFieldItem
  | SelectFieldItem
  | RadioFieldItem
  | MultiselectFieldItem
  | CheckboxFieldItem
  | DateFieldItem
  | TimeFieldItem
  | RatingFieldItem
  | FileFieldItem;

export type LayoutItem = SectionItem | PageBreakItem;

export type FormItem = QuestionFieldItem | LayoutItem;

/** Maps each `FormItemType` literal to its corresponding item interface. */
export type FormItemByType<T extends FormItemType> = Extract<
  FormItem,
  { readonly type: T }
>;

// ---------------------------------------------------------------------------
// Answers, CRM Statuses & Logic Rule Placeholder
// ---------------------------------------------------------------------------

/**
 * Valid answer shapes stored per question item ID:
 * - string: text, email, phone, textarea, select, radio, date, time
 * - number: number, rating
 * - boolean: checkbox
 * - readonly string[]: multiselect option values, or uploaded file IDs
 * - null: explicitly unanswered
 */
export type FieldAnswerValue =
  string | number | boolean | readonly string[] | null;

/** Map of question item ID -> submitted or in-progress answer value. */
export type FormAnswers = Readonly<Record<string, FieldAnswerValue>>;

/** Custom CRM review status configured per form (e.g. "Submitted", "Shortlisted"). */
export interface ResponseStatusDefinition {
  readonly id: string;
  readonly label: string;
  readonly color: string;
  readonly order: number;
  readonly isDefault: boolean;
}

/**
 * Admin draft logic rule extending Shivaditya's declarative `LogicRule` with
 * ordering (`order`) and a draft-level `enabled` toggle. Only enabled rules
 * (stripped to plain `LogicRule`) are copied into published snapshots.
 */
export interface DraftLogicRule extends LogicRule {
  readonly order: number;
  readonly enabled: boolean;
}

// ---------------------------------------------------------------------------
// Form Definitions, Versioning, Revisions & Templates
// ---------------------------------------------------------------------------

/** Full admin-facing form draft definition returned by `get_form_definition`. */
export interface FormDefinition<TLogicRule = DraftLogicRule> {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  /** Optimistic-concurrency revision counter incremented on every draft save. */
  readonly revision: number;
  /** Latest published version number, or null if never published. */
  readonly publishedVersion: number | null;
  readonly hasUnpublishedChanges: boolean;
  readonly settings: FormSettings;
  readonly items: readonly FormItem[];
  readonly logicRules: readonly TLogicRule[];
  readonly responseStatuses: readonly ResponseStatusDefinition[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * Public-facing published form snapshot returned by `get_public_form_definition`.
 * Intentionally excludes admin-only metadata (`revision`, unpublished draft
 * edits, `responseStatuses`, internal retention/upload defaults).
 * Live lifecycle fields (`slug`, `status`, `opensAt`, `closesAt`, `capacity`)
 * reflect the current `forms` row; content (`title`, `description`, `items`,
 * `logicRules`, messages) comes from the frozen `form_versions` snapshot.
 */
export interface PublicFormDefinition<TLogicRule = LogicRule> {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string | null;
  /** Immutable published version number bound to this respondent session. */
  readonly version: number;
  readonly status: Exclude<FormStatus, "draft">;
  readonly opensAt: string | null;
  readonly closesAt: string | null;
  readonly capacity: number | null;
  readonly allowMultipleResponses: boolean;
  readonly successMessage: string;
  readonly redirectUrl: string | null;
  readonly dataCollectionNotice: string | null;
  readonly items: readonly FormItem[];
  readonly logicRules: readonly TLogicRule[];
  readonly publishedAt: string;
}

/** Payload sent by the builder to `save_form_definition`. */
export interface SaveFormDefinitionInput<TLogicRule = DraftLogicRule> {
  readonly formId: string;
  readonly expectedRevision: number;
  readonly title: string;
  readonly description: string | null;
  readonly settings: FormSettings;
  readonly items: readonly FormItem[];
  readonly logicRules: readonly TLogicRule[];
  readonly responseStatuses: readonly ResponseStatusDefinition[];
}

export type SaveFormDefinitionResult =
  | {
      readonly ok: true;
      readonly revision: number;
      readonly updatedAt: string;
    }
  | {
      readonly ok: false;
      readonly error: "STALE_REVISION";
      readonly currentRevision: number;
    };

export type PublishFormIssueCode =
  | "EMPTY_TITLE"
  | "INVALID_SLUG"
  | "SLUG_CONFLICT"
  | "INVALID_STATUS"
  | "INVALID_VISIBILITY"
  | "SCHEDULED_MISSING_OPEN_TIME"
  | "INVALID_WINDOW"
  | "INVALID_CAPACITY"
  | "NO_QUESTIONS"
  | "CHOICE_NO_OPTIONS"
  | "INVALID_OPTION_ID"
  | "INVALID_MULTISELECT_LIMITS"
  | "INVALID_TEXT_LIMITS"
  | "INVALID_NUMBER_LIMITS"
  | "INVALID_RATING_LIMITS"
  | "INVALID_DATE_LIMITS"
  | "INVALID_TIME_LIMITS"
  | "INVALID_FILE_CONFIG"
  | "RULE_INVALID_CONDITION"
  | "RULE_NESTING_TOO_DEEP"
  | "RULE_MISSING_FIELD"
  | "RULE_INVALID_OPERATOR"
  | "RULE_MISSING_OPTION"
  | "RULE_INVALID_VALUE"
  | "RULE_INVALID_ACTION"
  | "RULE_MISSING_TARGET"
  | "RULE_INVALID_JUMP_ORDER"
  | "RULE_CIRCULAR_SHOW";

export interface PublishFormIssue {
  readonly code: PublishFormIssueCode;
  readonly message: string;
  readonly itemId?: string;
  readonly ruleId?: string;
}

export type PublishFormResult =
  | {
      readonly ok: true;
      readonly formId: string;
      readonly version: number;
      readonly revision: number;
      readonly publishedAt: string;
    }
  | {
      readonly ok: false;
      readonly error: "INVALID_FORM";
      readonly issues: readonly PublishFormIssue[];
    };

export interface CloseFormResult {
  readonly ok: true;
  readonly formId: string;
  readonly status: "closed";
  readonly revision: number;
  readonly updatedAt: string;
}

/** Reusable template definition stored in the templates table. */
export interface FormTemplateDefinition<TLogicRule = DraftLogicRule> {
  readonly title: string;
  readonly description: string | null;
  readonly settings: Omit<FormSettings, "slug" | "status">;
  readonly items: readonly FormItem[];
  readonly logicRules: readonly TLogicRule[];
  readonly responseStatuses: readonly ResponseStatusDefinition[];
}

export interface FormTemplate<TLogicRule = DraftLogicRule> {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly category: string | null;
  readonly definition: FormTemplateDefinition<TLogicRule>;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// ---------------------------------------------------------------------------
// Runtime Type Guards
// ---------------------------------------------------------------------------

const FIELD_TYPE_SET: ReadonlySet<string> = new Set(FIELD_TYPES);
const CHOICE_FIELD_TYPE_SET: ReadonlySet<string> = new Set(CHOICE_FIELD_TYPES);
const LAYOUT_ITEM_TYPE_SET: ReadonlySet<string> = new Set(LAYOUT_ITEM_TYPES);

export function isFieldType(value: string): value is FieldType {
  return FIELD_TYPE_SET.has(value);
}

export function isLayoutItemType(value: string): value is LayoutItemType {
  return LAYOUT_ITEM_TYPE_SET.has(value);
}

export function isLayoutItem(item: FormItem): item is LayoutItem {
  return LAYOUT_ITEM_TYPE_SET.has(item.type);
}

export function isQuestionFieldItem(item: FormItem): item is QuestionFieldItem {
  return FIELD_TYPE_SET.has(item.type);
}

export function isChoiceFieldItem(item: FormItem): item is ChoiceFieldItem {
  return CHOICE_FIELD_TYPE_SET.has(item.type);
}
