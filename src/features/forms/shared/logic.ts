/**
 * Form logic: the format of the rules, and `evaluateLogic`, which applies them.
 * Rules are plain data, so they can be stored in the database and read by both
 * the browser and the submission function.
 */

import type { FieldAnswerValue, FormAnswers, FormItem } from "./types.ts";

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

export interface LogicResult {
  /** The questions and layout items to show, in form order. */
  items: readonly FormItem[];
  /** The answers that count: visible questions that have an answer. */
  answers: FormAnswers;
  /** IDs of the visible required questions without an answer, in form order. */
  missing: readonly string[];
}

/** Blank text, an empty list and an unticked checkbox are not answers. */
export function isAnswered(
  value: FieldAnswerValue | undefined,
): value is Exclude<FieldAnswerValue, null> {
  if (value === undefined || value === null || value === false) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (typeof value === "object") return value.length > 0;
  return true;
}

type Answers = ReadonlyMap<string, FieldAnswerValue>;

function isCheckTrue(check: Check, answers: Answers): boolean {
  const answer = answers.get(check.field);
  if (check.operator === "is_empty") return !isAnswered(answer);
  if (!isAnswered(answer)) return false;

  switch (check.operator) {
    case "is_answered":
      return true;
    case "equals":
      return answer === check.value;
    case "not_equals":
      return answer !== check.value;
    case "contains":
      return typeof answer === "object" && answer.includes(check.value);
    case "greater_than":
      return typeof answer === "number" && answer > check.value;
    case "less_than":
      return typeof answer === "number" && answer < check.value;
    default:
      return false;
  }
}

/** A condition or group without any checks is never true. */
function isConditionTrue(
  { match, checks }: Condition | CheckGroup,
  answers: Answers,
): boolean {
  const isTrue = (entry: Check | CheckGroup) =>
    "checks" in entry
      ? isConditionTrue(entry, answers)
      : isCheckTrue(entry, answers);

  if (checks.length === 0) return false;
  return match === "all" ? checks.every(isTrue) : checks.some(isTrue);
}

/**
 * Works out what a respondent sees, which answers count and what is missing.
 *
 * The form is read once from top to bottom, so a rule only sees the answers
 * above the point where it applies. Hidden and skipped questions count as
 * unanswered, and rules can never depend on each other in a loop.
 *
 * Pass only the rules that are in use: a draft's disabled rules must be
 * removed first.
 */
export function evaluateLogic(
  items: readonly FormItem[],
  rules: readonly LogicRule[],
  answers: FormAnswers,
): LogicResult {
  const ordered = [...items].sort((a, b) => a.order - b.order);
  const sectionPositions = new Map<string, number>();
  ordered.forEach((item, position) => {
    if (item.type === "section") sectionPositions.set(item.id, position);
  });

  const visible: FormItem[] = [];
  const counted = new Map<string, FieldAnswerValue>();
  const missing: string[] = [];

  const isShown = (id: string) => {
    const showRules = rules.filter(
      ({ action }) => action.type === "show" && action.target === id,
    );
    return (
      showRules.length === 0 ||
      showRules.some(({ when }) => isConditionTrue(when, counted))
    );
  };

  /** Where to go at the end of a section, or null to carry on as normal. */
  const leaveSection = (id: string, position: number) => {
    for (const { action, when } of rules) {
      if (action.type === "show" || action.after !== id) continue;
      if (!isConditionTrue(when, counted)) continue;
      if (action.type === "finish") return "finish";
      const target = sectionPositions.get(action.to);
      if (target !== undefined && target > position) return target;
    }
    return null;
  };

  let section: { id: string; position: number } | null = null;
  let isSectionShown = true;
  let skipTo = 0;

  for (const [position, item] of ordered.entries()) {
    if (position < skipTo) continue;

    if (item.type === "section") {
      if (section && isSectionShown) {
        const next = leaveSection(section.id, section.position);
        if (next === "finish") break;
        if (next !== null && next > position) {
          skipTo = next;
          section = null;
          continue;
        }
      }
      section = { id: item.id, position };
      isSectionShown = isShown(item.id);
      if (isSectionShown) visible.push(item);
      continue;
    }

    if (!isSectionShown || !isShown(item.id)) continue;
    visible.push(item);
    if (item.type === "page_break") continue;

    const answer = Object.hasOwn(answers, item.id)
      ? answers[item.id]
      : undefined;
    if (isAnswered(answer)) counted.set(item.id, answer);
    else if (item.required) missing.push(item.id);
  }

  return { items: visible, answers: Object.fromEntries(counted), missing };
}
