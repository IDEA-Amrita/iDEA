import { describe, expect, it } from "vitest";
import {
  FormSerializationError,
  createSlug,
  parseCloseFormResult,
  parseFormDefinition,
  parsePublicFormDefinition,
  parsePublishFormResult,
  parseSaveFormDefinitionResult,
  serializeSavePayload,
  toTemplateDefinition,
} from "./serialize";
import {
  DEFAULT_FORM_SETTINGS,
  type FormDefinition,
  type FormItem,
  type PublicFormDefinition,
} from "./types";

const ALL_FIFTEEN_ITEMS: readonly FormItem[] = [
  {
    id: "sec-1",
    key: "section_intro",
    order: 0,
    type: "section",
    label: "Introduction",
    config: { description: "Tell us about yourself" },
  },
  {
    id: "q-text",
    key: "full_name",
    order: 1,
    type: "text",
    label: "Full Name",
    helpText: "As on your ID card",
    required: true,
    excludeFromSavedProgress: false,
    config: {
      placeholder: "Ravi Kumar",
      minLength: 2,
      maxLength: 80,
      pattern: "^[A-Za-z ]+$",
      patternMessage: "Letters and spaces only",
    },
  },
  {
    id: "q-email",
    key: "email",
    order: 2,
    type: "email",
    label: "College Email",
    required: true,
    excludeFromSavedProgress: false,
    config: { allowedDomains: ["cb.students.amrita.edu"] },
  },
  {
    id: "q-phone",
    key: "phone",
    order: 3,
    type: "phone",
    label: "Phone",
    required: false,
    excludeFromSavedProgress: true,
    config: { placeholder: "+91 9876543210" },
  },
  {
    id: "q-number",
    key: "cgpa",
    order: 4,
    type: "number",
    label: "CGPA",
    required: false,
    excludeFromSavedProgress: true,
    config: { min: 0, max: 10, step: 0.1, integerOnly: false },
  },
  {
    id: "q-textarea",
    key: "bio",
    order: 5,
    type: "textarea",
    label: "About You",
    required: false,
    excludeFromSavedProgress: false,
    config: { minLength: 10, maxLength: 500, rows: 4 },
  },
  {
    id: "q-select",
    key: "track",
    order: 6,
    type: "select",
    label: "Preferred Track",
    required: true,
    excludeFromSavedProgress: false,
    options: [
      { id: "opt-web", label: "Web Engineering", order: 0 },
      { id: "opt-ai", label: "AI / ML", order: 1 },
    ],
    config: { placeholder: "Choose a track", allowOther: false },
  },
  {
    id: "q-radio",
    key: "year",
    order: 7,
    type: "radio",
    label: "Academic Year",
    required: true,
    excludeFromSavedProgress: false,
    options: [
      { id: "opt-y2", label: "2nd Year", order: 0 },
      { id: "opt-y3", label: "3rd Year", order: 1 },
    ],
    config: { allowOther: true },
  },
  {
    id: "q-multi",
    key: "skills",
    order: 8,
    type: "multiselect",
    label: "Skills",
    required: false,
    excludeFromSavedProgress: false,
    options: [
      { id: "opt-ts", label: "TypeScript", order: 0 },
      { id: "opt-py", label: "Python", order: 1 },
    ],
    config: { minSelections: 1, maxSelections: 2, allowOther: true },
  },
  {
    id: "q-check",
    key: "consent",
    order: 9,
    type: "checkbox",
    label: "Code of Conduct",
    required: true,
    excludeFromSavedProgress: false,
    config: { checkboxLabel: "I agree", defaultChecked: false },
  },
  {
    id: "pb-1",
    key: "page_2",
    order: 10,
    type: "page_break",
    label: "Page 2",
    config: { nextButtonLabel: "Continue", previousButtonLabel: "Back" },
  },
  {
    id: "q-date",
    key: "available_date",
    order: 11,
    type: "date",
    label: "Preferred Interview Date",
    required: false,
    excludeFromSavedProgress: false,
    config: { minDate: "2027-01-10", maxDate: "2027-01-20" },
  },
  {
    id: "q-time",
    key: "available_time",
    order: 12,
    type: "time",
    label: "Preferred Slot",
    required: false,
    excludeFromSavedProgress: false,
    config: { minTime: "09:00", maxTime: "18:00" },
  },
  {
    id: "q-rating",
    key: "confidence",
    order: 13,
    type: "rating",
    label: "Git Confidence",
    required: true,
    excludeFromSavedProgress: false,
    config: { min: 1, max: 5, minLabel: "Beginner", maxLabel: "Expert" },
  },
  {
    id: "q-file",
    key: "resume",
    order: 14,
    type: "file",
    label: "Resume",
    required: true,
    excludeFromSavedProgress: true,
    config: {
      allowedMimeTypes: ["application/pdf"],
      maxFileSizeBytes: 5 * 1024 * 1024,
      maxFiles: 1,
    },
  },
];

function makeSampleDefinition(): FormDefinition {
  return {
    id: "10000000-0000-0000-0000-000000000001",
    title: "Recruitment 2027",
    description: "Annual club intake",
    revision: 3,
    publishedVersion: 1,
    hasUnpublishedChanges: true,
    settings: {
      ...DEFAULT_FORM_SETTINGS,
      slug: "recruitment-2027",
      status: "published",
      capacity: 50,
    },
    items: ALL_FIFTEEN_ITEMS,
    logicRules: [
      {
        id: "rule-1",
        order: 0,
        enabled: true,
        when: {
          match: "all",
          checks: [
            { field: "q-select", operator: "equals", value: "opt-web" },
            {
              match: "any",
              checks: [
                { field: "q-rating", operator: "greater_than", value: 3 },
                { field: "q-multi", operator: "contains", value: "opt-ts" },
              ],
            },
          ],
        },
        action: { type: "show", target: "q-file" },
      },
    ],
    responseStatuses: [
      {
        id: "submitted",
        label: "Submitted",
        color: "#6b5cfa",
        order: 0,
        isDefault: true,
      },
      {
        id: "shortlisted",
        label: "Shortlisted",
        color: "#059669",
        order: 1,
        isDefault: false,
      },
    ],
    createdAt: "2027-01-01T00:00:00Z",
    updatedAt: "2027-01-02T00:00:00Z",
  };
}

describe("form definition serialiser and parsers", () => {
  it("round-trips all 13 field types and 2 layout items cleanly", () => {
    const original = makeSampleDefinition();
    const payload = serializeSavePayload({
      formId: original.id,
      expectedRevision: original.revision,
      title: original.title,
      description: original.description,
      settings: original.settings,
      items: original.items,
      logicRules: original.logicRules,
      responseStatuses: original.responseStatuses,
    });

    const wireJson: unknown = JSON.parse(
      JSON.stringify({
        id: original.id,
        revision: original.revision,
        publishedVersion: original.publishedVersion,
        hasUnpublishedChanges: original.hasUnpublishedChanges,
        createdAt: original.createdAt,
        updatedAt: original.updatedAt,
        ...payload,
      }),
    );

    expect(parseFormDefinition(wireJson)).toEqual(original);
  });

  it("re-indexes sparse orders densely and normalizes whitespace and blank strings", () => {
    const base = makeSampleDefinition();
    const payload = serializeSavePayload({
      formId: base.id,
      expectedRevision: 1,
      title: "  Recruitment 2027  ",
      description: "   ",
      settings: {
        ...base.settings,
        slug: "  Recruitment-2027  ",
        redirectUrl: "  ",
        dataCollectionNotice: "",
      },
      items: [
        { ...ALL_FIFTEEN_ITEMS[1]!, order: 20 },
        {
          ...(ALL_FIFTEEN_ITEMS[6] as Extract<FormItem, { type: "select" }>),
          order: 5,
          options: [
            { id: "opt-ai", label: "  AI / ML ", order: 10 },
            { id: "opt-web", label: "Web", order: 2 },
          ],
        },
      ],
      logicRules: [],
      responseStatuses: [
        {
          id: "b",
          label: "Second",
          color: "#000",
          order: 9,
          isDefault: false,
        },
        {
          id: "a",
          label: "First",
          color: "#fff",
          order: 3,
          isDefault: true,
        },
      ],
    });

    expect(payload.title).toBe("Recruitment 2027");
    expect(payload.description).toBeNull();
    expect(payload.settings.slug).toBe("recruitment-2027");
    expect(payload.settings.redirectUrl).toBeNull();
    expect(payload.settings.dataCollectionNotice).toBeNull();
    expect(payload.items.map((i) => [i.id, i.order])).toEqual([
      ["q-select", 0],
      ["q-text", 1],
    ]);
    const selectItem = payload.items[0] as Extract<
      FormItem,
      { type: "select" }
    >;
    expect(selectItem.options).toEqual([
      { id: "opt-web", label: "Web", order: 0 },
      { id: "opt-ai", label: "AI / ML", order: 1 },
    ]);
    expect(payload.responseStatuses.map((s) => [s.id, s.order])).toEqual([
      ["a", 0],
      ["b", 1],
    ]);
  });

  it("rejects option IDs starting with other:, duplicate keys, and multiple default statuses", () => {
    const base = makeSampleDefinition();

    expect(() =>
      serializeSavePayload({
        formId: base.id,
        expectedRevision: 1,
        title: base.title,
        description: null,
        settings: base.settings,
        items: [
          {
            id: "q-bad-opt",
            key: "bad_opt",
            order: 0,
            type: "select",
            label: "Bad",
            required: true,
            excludeFromSavedProgress: false,
            options: [{ id: "other:custom", label: "Custom", order: 0 }],
            config: {},
          },
        ],
        logicRules: [],
        responseStatuses: [],
      }),
    ).toThrow(FormSerializationError);

    expect(() =>
      serializeSavePayload({
        formId: base.id,
        expectedRevision: 1,
        title: base.title,
        description: null,
        settings: base.settings,
        items: [
          { ...ALL_FIFTEEN_ITEMS[1]!, id: "dup-1", key: "same_key", order: 0 },
          { ...ALL_FIFTEEN_ITEMS[1]!, id: "dup-2", key: "same_key", order: 1 },
        ],
        logicRules: [],
        responseStatuses: [],
      }),
    ).toThrow(/Duplicate item key/);

    expect(() =>
      serializeSavePayload({
        formId: base.id,
        expectedRevision: 1,
        title: base.title,
        description: null,
        settings: base.settings,
        items: [ALL_FIFTEEN_ITEMS[1]!],
        logicRules: [],
        responseStatuses: [
          { id: "s1", label: "One", color: "#111", order: 0, isDefault: true },
          { id: "s2", label: "Two", color: "#222", order: 1, isDefault: true },
        ],
      }),
    ).toThrow(/Only one response status/);
  });

  it("parses public form snapshots and rejects leaked draft status", () => {
    const publicJson: PublicFormDefinition = {
      id: "10000000-0000-0000-0000-000000000001",
      slug: "recruitment-2027",
      title: "Recruitment 2027",
      description: null,
      version: 2,
      status: "published",
      opensAt: null,
      closesAt: "2027-02-01T00:00:00Z",
      capacity: 50,
      allowMultipleResponses: false,
      successMessage: "Thanks!",
      redirectUrl: null,
      dataCollectionNotice: null,
      items: [ALL_FIFTEEN_ITEMS[1]!],
      logicRules: [
        {
          id: "r1",
          when: {
            match: "all",
            checks: [{ field: "q-text", operator: "is_answered" }],
          },
          action: { type: "finish", after: "sec-1" },
        },
      ],
      publishedAt: "2027-01-01T00:00:00Z",
    };

    expect(parsePublicFormDefinition(publicJson)).toEqual(publicJson);

    expect(() =>
      parsePublicFormDefinition({ ...publicJson, status: "draft" }),
    ).toThrow(/cannot have status "draft"/);
  });

  it("parses save, publish (ok & INVALID_FORM issues), and close RPC results", () => {
    expect(
      parseSaveFormDefinitionResult({
        ok: true,
        revision: 4,
        updatedAt: "2027-01-01T00:00:00Z",
      }),
    ).toEqual({ ok: true, revision: 4, updatedAt: "2027-01-01T00:00:00Z" });

    expect(
      parseSaveFormDefinitionResult({
        ok: false,
        error: "STALE_REVISION",
        currentRevision: 5,
      }),
    ).toEqual({ ok: false, error: "STALE_REVISION", currentRevision: 5 });

    expect(
      parsePublishFormResult({
        ok: true,
        formId: "f-1",
        version: 2,
        revision: 6,
        publishedAt: "2027-01-01T00:00:00Z",
      }),
    ).toEqual({
      ok: true,
      formId: "f-1",
      version: 2,
      revision: 6,
      publishedAt: "2027-01-01T00:00:00Z",
    });

    expect(
      parsePublishFormResult({
        ok: false,
        error: "INVALID_FORM",
        issues: [
          {
            code: "CHOICE_NO_OPTIONS",
            itemId: "q-drop",
            message: "Must have at least one option",
          },
        ],
      }),
    ).toEqual({
      ok: false,
      error: "INVALID_FORM",
      issues: [
        {
          code: "CHOICE_NO_OPTIONS",
          itemId: "q-drop",
          message: "Must have at least one option",
        },
      ],
    });

    expect(
      parseCloseFormResult({
        ok: true,
        formId: "f-1",
        status: "closed",
        revision: 7,
        updatedAt: "2027-01-01T00:00:00Z",
      }),
    ).toEqual({
      ok: true,
      formId: "f-1",
      status: "closed",
      revision: 7,
      updatedAt: "2027-01-01T00:00:00Z",
    });
  });

  it("generates DB-valid slugs and converts definitions into templates", () => {
    expect(createSlug("  iDEA Recruitment 2027!! ")).toBe(
      "idea-recruitment-2027",
    );
    expect(createSlug("Café & AI/ML Workshop")).toBe("cafe-ai-ml-workshop");
    expect(createSlug("!!!")).toBe("form");
    expect(createSlug("a".repeat(120)).length).toBeLessThanOrEqual(100);

    const template = toTemplateDefinition(makeSampleDefinition());
    expect("slug" in template.settings).toBe(false);
    expect("status" in template.settings).toBe(false);
    expect(template.items).toHaveLength(ALL_FIFTEEN_ITEMS.length);
  });
});
