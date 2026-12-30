import type { FormAnswers, FormItem } from "../shared/types";

/** The answers of an untouched form: only boxes that start ticked have one. */
export function initialAnswers(items: readonly FormItem[]): FormAnswers {
  return Object.fromEntries(
    items
      .filter((item) => item.type === "checkbox" && item.config.defaultChecked)
      .map((item) => [item.id, true]),
  );
}
