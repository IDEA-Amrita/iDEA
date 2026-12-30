import type {
  FileRetentionPolicy,
  FormDefinition,
  FormItem,
  PublicFormDefinition,
  PublishFormResult,
  SaveFormDefinitionResult,
} from "./types";

// Valid discriminated-union items compile cleanly.
export const validTextField: FormItem = {
  id: "item-1",
  key: "full_name",
  order: 0,
  type: "text",
  label: "Full Name",
  required: true,
  excludeFromSavedProgress: false,
  config: {
    placeholder: "Enter your name",
    minLength: 2,
    maxLength: 100,
  },
};

export const validFileField: FormItem = {
  id: "item-2",
  key: "resume",
  order: 1,
  type: "file",
  label: "Resume",
  required: true,
  excludeFromSavedProgress: true,
  config: {
    allowedMimeTypes: ["application/pdf"],
    maxFileSizeBytes: 5 * 1024 * 1024,
    maxFiles: 1,
  },
};

export const validSection: FormItem = {
  id: "item-3",
  key: "section_personal",
  order: 2,
  type: "section",
  label: "Personal Details",
  config: {
    description: "Tell us about yourself.",
  },
};

export const validRetention: FileRetentionPolicy = {
  mode: "after_close",
  days: 90,
};

// Negative tests: invalid shapes must be rejected by the compiler.

export const invalidEmailWithFileConfig: FormItem = {
  id: "bad-1",
  key: "email",
  order: 0,
  type: "email",
  label: "Email",
  required: true,
  excludeFromSavedProgress: false,
  // @ts-expect-error: Email fields must not accept file upload config keys.
  config: {
    maxFiles: 2,
  },
};

// @ts-expect-error: Select fields require an `options` array.
export const invalidSelectMissingOptions: FormItem = {
  id: "bad-2",
  key: "track",
  order: 1,
  type: "select",
  label: "Track",
  required: true,
  excludeFromSavedProgress: false,
  config: {},
};

export const invalidRetentionDays: FileRetentionPolicy = {
  mode: "after_close",
  // @ts-expect-error: Only 30, 60, or 90 days after close are allowed.
  days: 45,
};

// @ts-expect-error: Public form definitions must never expose draft status.
export const invalidPublicDraftStatus: PublicFormDefinition["status"] = "draft";

export function verifyNarrowing(
  result: SaveFormDefinitionResult,
  publishResult: PublishFormResult,
  definition: FormDefinition,
): number {
  const publishCount = publishResult.ok
    ? publishResult.version
    : publishResult.issues.length;
  if (!result.ok) {
    return result.currentRevision + publishCount;
  }
  return result.revision + definition.revision + publishCount;
}
