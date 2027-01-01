import {
  DEFAULT_UPLOAD_DEFAULTS,
  isChoiceFieldItem,
  type FieldOption,
  type FormItem,
  type FormItemType,
  type UploadDefaults,
} from "../shared/types";

export interface PaletteItemMeta {
  readonly type: FormItemType;
  readonly label: string;
  readonly shortHint: string;
  readonly defaultLabel: string;
  readonly keyPrefix: string;
}

export interface PaletteGroup {
  readonly id: string;
  readonly label: string;
  readonly items: readonly PaletteItemMeta[];
}

export const PALETTE_GROUPS: readonly PaletteGroup[] = [
  {
    id: "text",
    label: "Text",
    items: [
      {
        type: "text",
        label: "Short text",
        shortHint: "Single-line answer",
        defaultLabel: "Short answer",
        keyPrefix: "short_text",
      },
      {
        type: "textarea",
        label: "Long text",
        shortHint: "Multi-line paragraph",
        defaultLabel: "Long answer",
        keyPrefix: "long_text",
      },
      {
        type: "email",
        label: "Email",
        shortHint: "Email address",
        defaultLabel: "Email address",
        keyPrefix: "email",
      },
      {
        type: "phone",
        label: "Phone",
        shortHint: "Phone number",
        defaultLabel: "Phone number",
        keyPrefix: "phone",
      },
    ],
  },
  {
    id: "number",
    label: "Number",
    items: [
      {
        type: "number",
        label: "Number",
        shortHint: "Numeric value",
        defaultLabel: "Number",
        keyPrefix: "number",
      },
      {
        type: "rating",
        label: "Rating",
        shortHint: "Numeric scale (1–5)",
        defaultLabel: "Rating",
        keyPrefix: "rating",
      },
    ],
  },
  {
    id: "choice",
    label: "Choice",
    items: [
      {
        type: "select",
        label: "Dropdown",
        shortHint: "Pick one from menu",
        defaultLabel: "Select an option",
        keyPrefix: "dropdown",
      },
      {
        type: "radio",
        label: "Multiple choice",
        shortHint: "Pick one option",
        defaultLabel: "Choose one",
        keyPrefix: "choice",
      },
      {
        type: "multiselect",
        label: "Checkboxes",
        shortHint: "Pick one or more",
        defaultLabel: "Select all that apply",
        keyPrefix: "multiselect",
      },
    ],
  },
  {
    id: "other",
    label: "Other questions",
    items: [
      {
        type: "checkbox",
        label: "Single checkbox",
        shortHint: "Yes / consent toggle",
        defaultLabel: "Agreement",
        keyPrefix: "checkbox",
      },
      {
        type: "date",
        label: "Date",
        shortHint: "Calendar date",
        defaultLabel: "Date",
        keyPrefix: "date",
      },
      {
        type: "time",
        label: "Time",
        shortHint: "Time of day",
        defaultLabel: "Time",
        keyPrefix: "time",
      },
      {
        type: "file",
        label: "File upload",
        shortHint: "Resume or document",
        defaultLabel: "Upload file",
        keyPrefix: "file",
      },
    ],
  },
  {
    id: "layout",
    label: "Layout",
    items: [
      {
        type: "section",
        label: "Section",
        shortHint: "Heading & grouping",
        defaultLabel: "Untitled section",
        keyPrefix: "section",
      },
      {
        type: "page_break",
        label: "Page break",
        shortHint: "Start a new page",
        defaultLabel: "Next page",
        keyPrefix: "page_break",
      },
    ],
  },
];

const META_BY_TYPE: ReadonlyMap<FormItemType, PaletteItemMeta> = new Map(
  PALETTE_GROUPS.flatMap((group) => group.items).map((meta) => [
    meta.type,
    meta,
  ]),
);

export function getItemTypeMeta(type: FormItemType): PaletteItemMeta {
  const meta = META_BY_TYPE.get(type);
  if (!meta) {
    throw new Error(`Unknown form item type: ${type}`);
  }
  return meta;
}

let fallbackCounter = 0;

/**
 * Generates a unique, stable identifier that never begins with the reserved
 * `other:` answer prefix.
 */
export function createStableId(prefix = "id"): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  fallbackCounter += 1;
  return `${prefix}_${String(Date.now())}_${String(fallbackCounter)}`;
}

export function createUniqueKey(
  base: string,
  existingItems: readonly FormItem[],
): string {
  const used = new Set(existingItems.map((item) => item.key));
  const sanitized =
    base
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_")
      .replace(/^_+|_+$/g, "") || "field";

  let candidate = `${sanitized}_1`;
  let suffix = 1;
  while (used.has(candidate)) {
    suffix += 1;
    candidate = `${sanitized}_${String(suffix)}`;
  }
  return candidate;
}

function createCopyKey(
  sourceKey: string,
  existingItems: readonly FormItem[],
): string {
  const used = new Set(existingItems.map((item) => item.key));
  let candidate = `${sourceKey}_copy`;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${sourceKey}_copy_${String(suffix)}`;
    suffix += 1;
  }
  return candidate;
}

function reindexItems(items: readonly FormItem[]): readonly FormItem[] {
  return items.map((item, order) => ({ ...item, order }));
}

function createDefaultOptions(): readonly FieldOption[] {
  return [
    { id: createStableId("opt"), label: "Option 1", order: 0 },
    { id: createStableId("opt"), label: "Option 2", order: 1 },
  ];
}

export function createDefaultItem(
  type: FormItemType,
  existingItems: readonly FormItem[],
  uploadDefaults: UploadDefaults = DEFAULT_UPLOAD_DEFAULTS,
): FormItem {
  const meta = getItemTypeMeta(type);
  const id = createStableId("item");
  const key = createUniqueKey(meta.keyPrefix, existingItems);
  const order = existingItems.length;

  const base = {
    id,
    key,
    order,
    label: meta.defaultLabel,
  };

  if (type === "section") {
    return { ...base, type: "section", config: {} };
  }
  if (type === "page_break") {
    return { ...base, type: "page_break", config: {} };
  }

  const questionBase = {
    ...base,
    required: false,
    excludeFromSavedProgress: false,
  };

  switch (type) {
    case "text":
      return { ...questionBase, type: "text", config: {} };
    case "textarea":
      return { ...questionBase, type: "textarea", config: { rows: 4 } };
    case "email":
      return { ...questionBase, type: "email", config: {} };
    case "phone":
      return { ...questionBase, type: "phone", config: {} };
    case "number":
      return { ...questionBase, type: "number", config: {} };
    case "rating":
      return { ...questionBase, type: "rating", config: { min: 1, max: 5 } };
    case "select":
      return {
        ...questionBase,
        type: "select",
        options: createDefaultOptions(),
        config: {},
      };
    case "radio":
      return {
        ...questionBase,
        type: "radio",
        options: createDefaultOptions(),
        config: {},
      };
    case "multiselect":
      return {
        ...questionBase,
        type: "multiselect",
        options: createDefaultOptions(),
        config: {},
      };
    case "checkbox":
      return {
        ...questionBase,
        type: "checkbox",
        config: { checkboxLabel: "I agree" },
      };
    case "date":
      return { ...questionBase, type: "date", config: {} };
    case "time":
      return { ...questionBase, type: "time", config: {} };
    case "file":
      return {
        ...questionBase,
        type: "file",
        config: {
          allowedMimeTypes: [...uploadDefaults.allowedMimeTypes],
          maxFileSizeBytes: uploadDefaults.maxFileSizeBytes,
          maxFiles: uploadDefaults.maxFilesPerField,
        },
      };
  }
}

/**
 * Inserts a new item immediately after `afterItemId` (or appends to the end
 * when nothing is selected) and densely re-indexes `order`.
 */
export function insertItem(
  items: readonly FormItem[],
  newItem: FormItem,
  afterItemId?: string | null,
): readonly FormItem[] {
  const ordered = [...items].sort((a, b) => a.order - b.order);
  if (!afterItemId) {
    return reindexItems([...ordered, newItem]);
  }
  const index = ordered.findIndex((item) => item.id === afterItemId);
  if (index === -1) {
    return reindexItems([...ordered, newItem]);
  }
  const next = [
    ...ordered.slice(0, index + 1),
    newItem,
    ...ordered.slice(index + 1),
  ];
  return reindexItems(next);
}

/**
 * Duplicates `itemId` right after the original with a fresh `id`, fresh unique
 * `key`, and fresh option `id`s (for choice items). Returns the updated items
 * array and the duplicated item's new `id`, or `null` if not found.
 */
export function duplicateItem(
  items: readonly FormItem[],
  itemId: string,
): {
  readonly items: readonly FormItem[];
  readonly duplicatedId: string;
} | null {
  const ordered = [...items].sort((a, b) => a.order - b.order);
  const index = ordered.findIndex((item) => item.id === itemId);
  const source = ordered[index];
  if (index === -1 || !source) return null;

  const newId = createStableId("item");
  const newKey = createCopyKey(source.key, ordered);
  const copyLabel = `${source.label} (copy)`;

  let cloned: FormItem;
  if (isChoiceFieldItem(source)) {
    const freshOptions: readonly FieldOption[] = source.options.map(
      (opt, idx) => ({
        id: createStableId("opt"),
        label: opt.label,
        order: idx,
      }),
    );
    cloned = {
      ...source,
      id: newId,
      key: newKey,
      label: copyLabel,
      options: freshOptions,
      config: { ...source.config },
    };
  } else if (source.type === "file") {
    cloned = {
      ...source,
      id: newId,
      key: newKey,
      label: copyLabel,
      config: {
        ...source.config,
        allowedMimeTypes: [...source.config.allowedMimeTypes],
      },
    };
  } else if (source.type === "email") {
    cloned = {
      ...source,
      id: newId,
      key: newKey,
      label: copyLabel,
      config: {
        ...source.config,
        ...(source.config.allowedDomains !== undefined
          ? { allowedDomains: [...source.config.allowedDomains] }
          : {}),
      },
    };
  } else {
    cloned = {
      ...source,
      id: newId,
      key: newKey,
      label: copyLabel,
    };
  }

  const next = [
    ...ordered.slice(0, index + 1),
    cloned,
    ...ordered.slice(index + 1),
  ];

  return {
    items: reindexItems(next),
    duplicatedId: newId,
  };
}

/**
 * Removes `itemId`, densely re-indexes remaining items, and computes the next
 * selected item ID (preferring the next neighbor, falling back to previous).
 */
export function deleteItem(
  items: readonly FormItem[],
  itemId: string,
  selectedId: string | null,
): {
  readonly items: readonly FormItem[];
  readonly nextSelectedId: string | null;
} {
  const ordered = [...items].sort((a, b) => a.order - b.order);
  const index = ordered.findIndex((item) => item.id === itemId);
  if (index === -1) {
    return { items: ordered, nextSelectedId: selectedId };
  }

  const remaining = reindexItems(ordered.filter((item) => item.id !== itemId));

  let nextSelectedId = selectedId;
  if (selectedId === itemId) {
    const replacement = remaining[index] ?? remaining[index - 1];
    nextSelectedId = replacement ? replacement.id : null;
  }

  return { items: remaining, nextSelectedId };
}

/**
 * Moves `itemId` one step up or down and densely re-indexes `order`.
 */
export function moveItem(
  items: readonly FormItem[],
  itemId: string,
  direction: "up" | "down",
): readonly FormItem[] {
  const ordered = [...items].sort((a, b) => a.order - b.order);
  const index = ordered.findIndex((item) => item.id === itemId);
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
  return reindexItems(swapped);
}
