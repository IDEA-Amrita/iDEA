import { describe, expect, it } from "vitest";
import {
  CHOICE_FIELD_TYPES,
  DEFAULT_FILE_RETENTION,
  DEFAULT_FORM_SETTINGS,
  FIELD_TYPES,
  FORM_ITEM_TYPES,
  LAYOUT_ITEM_TYPES,
  isChoiceFieldItem,
  isFieldType,
  isLayoutItem,
  isLayoutItemType,
  isQuestionFieldItem,
  type FormItem,
} from "./types";

describe("shared form types contract", () => {
  it("registers all 13 field types and 2 layout item types uniquely", () => {
    expect(FIELD_TYPES).toHaveLength(13);
    expect(LAYOUT_ITEM_TYPES).toEqual(["section", "page_break"]);
    expect(new Set(FORM_ITEM_TYPES).size).toBe(
      FIELD_TYPES.length + LAYOUT_ITEM_TYPES.length,
    );
    expect(CHOICE_FIELD_TYPES).toEqual(["select", "radio", "multiselect"]);
  });

  it("defaults forms to single response, draft status, and 90-day retention", () => {
    expect(DEFAULT_FORM_SETTINGS.status).toBe("draft");
    expect(DEFAULT_FORM_SETTINGS.visibility).toBe("public");
    expect(DEFAULT_FORM_SETTINGS.allowMultipleResponses).toBe(false);
    expect(DEFAULT_FILE_RETENTION).toEqual({ mode: "after_close", days: 90 });
  });

  it("narrows field, choice, and layout items accurately at runtime", () => {
    const textItem: FormItem = {
      id: "1",
      key: "name",
      order: 0,
      type: "text",
      label: "Name",
      required: true,
      excludeFromSavedProgress: false,
      config: {},
    };
    const selectItem: FormItem = {
      id: "2",
      key: "sig",
      order: 1,
      type: "select",
      label: "Special Interest Group",
      required: true,
      excludeFromSavedProgress: false,
      options: [{ id: "o1", label: "Web", value: "web", order: 0 }],
      config: {},
    };
    const pageBreak: FormItem = {
      id: "3",
      key: "page_2",
      order: 2,
      type: "page_break",
      label: "Page 2",
      config: { nextButtonLabel: "Continue" },
    };

    expect(isFieldType("rating")).toBe(true);
    expect(isFieldType("section")).toBe(false);
    expect(isLayoutItemType("page_break")).toBe(true);
    expect(isLayoutItemType("file")).toBe(false);

    expect(isQuestionFieldItem(textItem)).toBe(true);
    expect(isChoiceFieldItem(textItem)).toBe(false);
    expect(isLayoutItem(textItem)).toBe(false);

    expect(isQuestionFieldItem(selectItem)).toBe(true);
    expect(isChoiceFieldItem(selectItem)).toBe(true);
    expect(isLayoutItem(selectItem)).toBe(false);

    expect(isQuestionFieldItem(pageBreak)).toBe(false);
    expect(isChoiceFieldItem(pageBreak)).toBe(false);
    expect(isLayoutItem(pageBreak)).toBe(true);
  });
});
