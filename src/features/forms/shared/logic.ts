/**
 * The format of form logic rules. Rules are plain data, so they can be stored
 * in the database and read by both the browser and the submission function.
 */

/**
 * One question about one answer, such as "Assigned is Yes".
 *
 * `field` is the ID of the question. For choice questions, `value` is the ID of
 * the option, so renaming an option does not break the rule.
 *
 * If the question has no answer, every check is false except `is_empty`.
 */
export type Check =
  | {
      field: string;
      operator: "equals" | "not_equals";
      value: string | number;
    }
  | { field: string; operator: "contains"; value: string }
  | {
      field: string;
      operator: "greater_than" | "less_than";
      value: number;
    }
  | { field: string; operator: "is_empty" | "is_answered" };

export type Operator = Check["operator"];

/** "all": every check must be true. "any": one true check is enough. */
export type Match = "all" | "any";

/** A group inside a condition. It holds checks only, never another group. */
export interface CheckGroup {
  match: Match;
  checks: readonly Check[];
}

/** When a rule applies. */
export interface Condition {
  match: Match;
  checks: readonly (Check | CheckGroup)[];
}

/**
 * What a rule does when its condition is true.
 *
 * - `show`: shows a question or a whole section, which is hidden otherwise.
 *   If several rules show the same target, one true rule is enough.
 * - `jump`: at the end of section `after`, goes to section `to`. `to` must come
 *   later in the form.
 * - `finish`: at the end of section `after`, goes straight to submit.
 */
export type Action =
  | { type: "show"; target: string }
  | { type: "jump"; after: string; to: string }
  | { type: "finish"; after: string };

/**
 * A form keeps its rules in an ordered list. When several `jump` or `finish`
 * rules apply after the same section, the first one wins.
 *
 * Hidden and skipped questions are never required, and their answers are left
 * out of the submission.
 */
export interface LogicRule {
  id: string;
  when: Condition;
  action: Action;
}

const CHOICE = ["equals", "not_equals", "is_answered", "is_empty"] as const;
const NUMBER = [
  "equals",
  "greater_than",
  "less_than",
  "is_answered",
  "is_empty",
] as const;
const ANSWERED = ["is_answered", "is_empty"] as const;

/**
 * The operators that suit each field type. A single checkbox uses
 * `is_answered` for ticked and `is_empty` for not ticked.
 */
export const OPERATORS_BY_FIELD_TYPE = {
  text: ANSWERED,
  textarea: ANSWERED,
  email: ANSWERED,
  phone: ANSWERED,
  number: NUMBER,
  select: CHOICE,
  radio: CHOICE,
  multiselect: ["contains", "is_answered", "is_empty"],
  checkbox: ANSWERED,
  date: ANSWERED,
  time: ANSWERED,
  rating: NUMBER,
  file: ANSWERED,
} as const satisfies Record<string, readonly Operator[]>;
