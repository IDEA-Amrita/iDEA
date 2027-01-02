import { describe, expect, it } from "vitest";
import {
  DEFAULT_UPLOAD_DEFAULTS,
  type FieldOption,
  type FormItem,
} from "../shared/types";
import {
  addOption,
  BYTES_PER_MB,
  bytesToMegabytes,
  formatAllowedDomains,
  megabytesToBytes,
  moveOption,
  parseAllowedDomains,
  removeOption,
  setOptionalProp,
  toggleMimeType,
  updateOptionLabel,
  validateFormItem,
} from "./fieldEditorUtils";
import { createDefaultItem } from "./itemFactory";

describe("fieldEditorUtils option helpers", () => {
  const initialOptions: readonly FieldOption[] = [
    { id: "opt_a", label: "First", order: 0 },
    { id: "opt_b", label: "Second", order: 1 },
  ];

  it("adds options with stable non-reserved IDs and dense order", () => {
    const next = addOption(initialOptions);
    expect(next).toHaveLength(3);
    expect(next[2]?.label).toBe("Option 3");
    expect(next[2]?.id.startsWith("opt_")).toBe(true);
    expect(next[2]?.id.startsWith("other:")).toBe(false);
    expect(next.map((o) => o.order)).toEqual([0, 1, 2]);
  });

  it("preserves option IDs when updating labels", () => {
    const next = updateOptionLabel(initialOptions, "opt_a", "Renamed first");
    expect(next[0]).toEqual({
      id: "opt_a",
      label: "Renamed first",
      order: 0,
    });
    expect(next[1]).toEqual(initialOptions[1]);
  });

  it("removes an option and reindexes order", () => {
    const next = removeOption(initialOptions, "opt_a");
    expect(next).toEqual([{ id: "opt_b", label: "Second", order: 0 }]);
  });

  it("moves options up and down while clamping at edges", () => {
    const movedDown = moveOption(initialOptions, "opt_a", "down");
    expect(movedDown.map((o) => o.id)).toEqual(["opt_b", "opt_a"]);
    expect(movedDown.map((o) => o.order)).toEqual([0, 1]);

    const clamped = moveOption(initialOptions, "opt_a", "up");
    expect(clamped.map((o) => o.id)).toEqual(["opt_a", "opt_b"]);
  });
});

describe("fieldEditorUtils formatting & parsing helpers", () => {
  it("parses and deduplicates allowed email domains", () => {
    expect(
      parseAllowedDomains(
        " @CB.Students.Amrita.edu, amrita.edu\n cb.students.amrita.edu , ",
      ),
    ).toEqual(["cb.students.amrita.edu", "amrita.edu"]);
    expect(parseAllowedDomains("   ,  ")).toBeUndefined();
    expect(formatAllowedDomains(["a.edu", "b.edu"])).toBe("a.edu, b.edu");
    expect(formatAllowedDomains(undefined)).toBe("");
  });

  it("converts binary megabytes to bytes and back", () => {
    expect(megabytesToBytes(5)).toBe(5 * BYTES_PER_MB);
    expect(bytesToMegabytes(5 * BYTES_PER_MB)).toBe(5);
    expect(megabytesToBytes(0)).toBe(0);
    expect(bytesToMegabytes(-10)).toBe(0);
  });

  it("toggles MIME types immutably", () => {
    const added = toggleMimeType(["application/pdf"], "image/png");
    expect(added).toEqual(["application/pdf", "image/png"]);
    const removed = toggleMimeType(added, "application/pdf");
    expect(removed).toEqual(["image/png"]);
  });

  it("omits keys when setOptionalProp receives undefined", () => {
    const original: { a: number; b?: string } = { a: 1, b: "hello" };
    const cleared = setOptionalProp(original, "b", undefined);
    expect("b" in cleared).toBe(false);
    expect(cleared).toEqual({ a: 1 });
  });
});

describe("validateFormItem", () => {
  it("flags blank label, invalid export key, and duplicate export keys", () => {
    const first = createDefaultItem("text", []);
    const second = createDefaultItem("text", [first]);

    expect(
      validateFormItem({ ...first, label: "   " }, [first, second]).label,
    ).toBeDefined();
    expect(
      validateFormItem({ ...first, key: "bad-key!" }, [first, second]).key,
    ).toBeDefined();
    expect(
      validateFormItem({ ...first, key: second.key }, [first, second]).key,
    ).toContain("already uses");
  });

  it("validates text/textarea limits and regex pattern syntax", () => {
    const textItem = createDefaultItem("text", []);
    if (textItem.type !== "text") throw new Error("expected text");

    const invalid = validateFormItem(
      {
        ...textItem,
        config: { minLength: 10, maxLength: 5, pattern: "[unclosed" },
      },
      [textItem],
    );
    expect(invalid.maxLength).toBeDefined();
    expect(invalid.pattern).toContain("regular expression");

    const valid = validateFormItem(
      {
        ...textItem,
        config: { minLength: 2, maxLength: 20, pattern: "^[A-Z]+$" },
      },
      [textItem],
    );
    expect(valid).toEqual({});
  });

  it("validates number and rating bounds", () => {
    const num = createDefaultItem("number", []);
    if (num.type !== "number") throw new Error("expected number");
    const numErrors = validateFormItem(
      { ...num, config: { min: 10, max: 5, step: 0 } },
      [num],
    );
    expect(numErrors.max).toBeDefined();
    expect(numErrors.step).toBeDefined();

    const rating = createDefaultItem("rating", []);
    if (rating.type !== "rating") throw new Error("expected rating");
    const ratingErrors = validateFormItem(
      { ...rating, config: { min: 5, max: 5 } },
      [rating],
    );
    expect(ratingErrors.max).toBeDefined();
  });

  it("validates choice options and multiselect limits (including allowOther)", () => {
    const multi = createDefaultItem("multiselect", []);
    if (multi.type !== "multiselect") throw new Error("expected multiselect");

    const noOptions = validateFormItem({ ...multi, options: [] }, [multi]);
    expect(noOptions.options).toBeDefined();

    const tooManyMin = validateFormItem(
      {
        ...multi,
        config: { minSelections: 3, maxSelections: 2 },
      },
      [multi],
    );
    expect(tooManyMin.minSelections).toBeDefined();
    expect(tooManyMin.maxSelections).toBeDefined();

    // With 2 options + allowOther, minSelections = 3 is valid
    const withOther = validateFormItem(
      {
        ...multi,
        config: { allowOther: true, minSelections: 3, maxSelections: 3 },
      },
      [multi],
    );
    expect(withOther).toEqual({});
  });

  it("validates date, time, and file constraints", () => {
    const dateItem = createDefaultItem("date", []);
    if (dateItem.type !== "date") throw new Error("expected date");
    expect(
      validateFormItem(
        {
          ...dateItem,
          config: { minDate: "2027-05-10", maxDate: "2027-05-01" },
        },
        [dateItem],
      ).maxDate,
    ).toBeDefined();

    const timeItem = createDefaultItem("time", []);
    if (timeItem.type !== "time") throw new Error("expected time");
    expect(
      validateFormItem(
        { ...timeItem, config: { minTime: "18:00", maxTime: "09:00" } },
        [timeItem],
      ).maxTime,
    ).toBeDefined();

    const fileItem = createDefaultItem("file", [], DEFAULT_UPLOAD_DEFAULTS);
    if (fileItem.type !== "file") throw new Error("expected file");
    const fileErrors = validateFormItem(
      {
        ...fileItem,
        config: { allowedMimeTypes: [], maxFileSizeBytes: 0, maxFiles: 0 },
      },
      [fileItem] as readonly FormItem[],
    );
    expect(fileErrors.allowedMimeTypes).toBeDefined();
    expect(fileErrors.maxFileSizeBytes).toBeDefined();
    expect(fileErrors.maxFiles).toBeDefined();
  });
});
