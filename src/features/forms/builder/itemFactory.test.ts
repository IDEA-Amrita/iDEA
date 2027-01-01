import { describe, expect, it } from "vitest";
import { isOtherAnswer } from "../shared/otherAnswer";
import {
  FORM_ITEM_TYPES,
  isChoiceFieldItem,
  type FormItem,
  type UploadDefaults,
} from "../shared/types";
import {
  PALETTE_GROUPS,
  createDefaultItem,
  deleteItem,
  duplicateItem,
  insertItem,
  moveItem,
} from "./itemFactory";

describe("itemFactory", () => {
  it("exposes all 15 item types in PALETTE_GROUPS with valid default factories", () => {
    const paletteTypes = PALETTE_GROUPS.flatMap((g) =>
      g.items.map((i) => i.type),
    );
    expect(new Set(paletteTypes)).toEqual(new Set(FORM_ITEM_TYPES));
    expect(paletteTypes).toHaveLength(FORM_ITEM_TYPES.length);

    let items: readonly FormItem[] = [];
    for (const type of FORM_ITEM_TYPES) {
      const created = createDefaultItem(type, items);
      expect(created.type).toBe(type);
      expect(created.id.length).toBeGreaterThan(0);
      expect(created.key.length).toBeGreaterThan(0);
      if (isChoiceFieldItem(created)) {
        expect(created.options.length).toBeGreaterThanOrEqual(2);
        for (const opt of created.options) {
          expect(isOtherAnswer(opt.id)).toBe(false);
        }
      }
      items = insertItem(items, created);
    }

    expect(items).toHaveLength(15);
    expect(new Set(items.map((i) => i.id)).size).toBe(15);
    expect(new Set(items.map((i) => i.key)).size).toBe(15);
    expect(items.map((i) => i.order)).toEqual(
      Array.from({ length: 15 }, (_, idx) => idx),
    );
  });

  it("inherits form uploadDefaults when creating a file field", () => {
    const customDefaults: UploadDefaults = {
      allowedMimeTypes: ["application/pdf"],
      maxFileSizeBytes: 2 * 1024 * 1024,
      maxFilesPerField: 3,
    };
    const fileItem = createDefaultItem("file", [], customDefaults);
    expect(fileItem.type).toBe("file");
    if (fileItem.type === "file") {
      expect(fileItem.config).toEqual({
        allowedMimeTypes: ["application/pdf"],
        maxFileSizeBytes: 2 * 1024 * 1024,
        maxFiles: 3,
      });
    }
  });

  it("inserts new items right after the selected item and re-indexes densely", () => {
    const first = createDefaultItem("text", []);
    const second = createDefaultItem("email", [first]);
    const list = insertItem(insertItem([], first), second);

    const middle = createDefaultItem("number", list);
    const updated = insertItem(list, middle, first.id);

    expect(updated.map((i) => [i.id, i.order])).toEqual([
      [first.id, 0],
      [middle.id, 1],
      [second.id, 2],
    ]);
  });

  it("duplicates items with fresh IDs, unique copy keys, and fresh choice option IDs", () => {
    const original = createDefaultItem("select", []);
    const list = [original];
    const result = duplicateItem(list, original.id);
    expect(result).not.toBeNull();
    if (!result) return;

    expect(result.items).toHaveLength(2);
    const copy = result.items[1]!;
    expect(copy.id).toBe(result.duplicatedId);
    expect(copy.id).not.toBe(original.id);
    expect(copy.key).toBe(`${original.key}_copy`);
    expect(copy.label).toBe(`${original.label} (copy)`);
    expect(result.items.map((i) => i.order)).toEqual([0, 1]);

    if (isChoiceFieldItem(original) && isChoiceFieldItem(copy)) {
      const originalOptionIds = new Set(original.options.map((o) => o.id));
      for (const opt of copy.options) {
        expect(originalOptionIds.has(opt.id)).toBe(false);
        expect(isOtherAnswer(opt.id)).toBe(false);
      }
    }

    // Duplicating the same source a second time produces a distinct key
    const secondDup = duplicateItem(result.items, original.id);
    expect(secondDup?.items[1]?.key).toBe(`${original.key}_copy_2`);
  });

  it("moves items up and down while ignoring out-of-bounds moves", () => {
    const a = createDefaultItem("text", []);
    const b = createDefaultItem("email", [a]);
    const c = createDefaultItem("date", [a, b]);
    const list = insertItem(insertItem(insertItem([], a), b), c);

    // Out-of-bounds up on first item is a no-op
    expect(moveItem(list, a.id, "up").map((i) => i.id)).toEqual([
      a.id,
      b.id,
      c.id,
    ]);
    // Out-of-bounds down on last item is a no-op
    expect(moveItem(list, c.id, "down").map((i) => i.id)).toEqual([
      a.id,
      b.id,
      c.id,
    ]);

    const movedUp = moveItem(list, c.id, "up");
    expect(movedUp.map((i) => [i.id, i.order])).toEqual([
      [a.id, 0],
      [c.id, 1],
      [b.id, 2],
    ]);

    const movedDown = moveItem(movedUp, a.id, "down");
    expect(movedDown.map((i) => [i.id, i.order])).toEqual([
      [c.id, 0],
      [a.id, 1],
      [b.id, 2],
    ]);
  });

  it("deletes items, re-indexes remaining items, and shifts selection cleanly", () => {
    const a = createDefaultItem("text", []);
    const b = createDefaultItem("email", [a]);
    const c = createDefaultItem("date", [a, b]);
    const list = insertItem(insertItem(insertItem([], a), b), c);

    // Deleting middle selected item selects the next neighbor (c)
    const step1 = deleteItem(list, b.id, b.id);
    expect(step1.items.map((i) => [i.id, i.order])).toEqual([
      [a.id, 0],
      [c.id, 1],
    ]);
    expect(step1.nextSelectedId).toBe(c.id);

    // Deleting last selected item falls back to previous neighbor (a)
    const step2 = deleteItem(step1.items, c.id, c.id);
    expect(step2.items.map((i) => i.id)).toEqual([a.id]);
    expect(step2.nextSelectedId).toBe(a.id);

    // Deleting final item clears selection
    const step3 = deleteItem(step2.items, a.id, a.id);
    expect(step3.items).toEqual([]);
    expect(step3.nextSelectedId).toBeNull();
  });
});
