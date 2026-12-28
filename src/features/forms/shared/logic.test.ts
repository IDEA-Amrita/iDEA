import { describe, expect, it } from "vitest";
import {
  evaluateLogic,
  isAnswered,
  type Action,
  type Check,
  type CheckGroup,
  type LogicRule,
  type Match,
} from "./logic";
import type { FieldAnswerValue, FormAnswers, FormItem } from "./types";

/** Builds a form from short descriptions, such as "year:radio*" (required). */
function form(...descriptions: string[]): FormItem[] {
  return descriptions.map((description, order) => {
    const required = description.endsWith("*");
    const [id, type = "text"] = description.replace("*", "").split(":");
    const base = { id, key: id, label: id, order, type, config: {} };
    return (
      type === "section" || type === "page_break"
        ? base
        : { ...base, required, excludeFromSavedProgress: false }
    ) as FormItem;
  });
}

function rule(
  action: Action,
  checks: (Check | CheckGroup)[],
  match: Match = "all",
): LogicRule {
  return {
    id: JSON.stringify([action, checks]),
    when: { match, checks },
    action,
  };
}

const show = (target: string): Action => ({ type: "show", target });
const jump = (after: string, to: string): Action => ({
  type: "jump",
  after,
  to,
});
const finish = (after: string): Action => ({ type: "finish", after });
const equals = (field: string, value: string | number): Check => ({
  field,
  operator: "equals",
  value,
});

const visibleIds = (
  items: FormItem[],
  rules: LogicRule[],
  answers: FormAnswers = {},
) => evaluateLogic(items, rules, answers).items.map(({ id }) => id);

/** Whether one check on question "q" is true for the given answer. */
const isTrue = (check: Check, answer?: FieldAnswerValue) =>
  visibleIds(
    form("q", "target"),
    [rule(show("target"), [check])],
    answer === undefined ? {} : { q: answer },
  ).includes("target");

describe("isAnswered", () => {
  it.each([undefined, null, "", "   ", false, [] as string[]])(
    "treats %j as no answer",
    (value) => expect(isAnswered(value)).toBe(false),
  );

  it.each(["a", 0, true, ["a"], "other:Robotics"])(
    "treats %j as an answer",
    (value) => expect(isAnswered(value)).toBe(true),
  );
});

describe("checks", () => {
  const q = "q";

  it.each<[string, Check, FieldAnswerValue, boolean]>([
    ["equals, same option", equals(q, "cse"), "cse", true],
    ["equals, another option", equals(q, "cse"), "ece", false],
    ["equals, typed Other", equals(q, "cse"), "other:cse", false],
    ["equals, same number", equals(q, 0), 0, true],
    ["equals, number sent as text", equals(q, 5), "5", false],
    [
      "not_equals, another option",
      { field: q, operator: "not_equals", value: "cse" },
      "ece",
      true,
    ],
    [
      "not_equals, same option",
      { field: q, operator: "not_equals", value: "cse" },
      "cse",
      false,
    ],
    [
      "contains, in the list",
      { field: q, operator: "contains", value: "web" },
      ["ai", "web"],
      true,
    ],
    [
      "contains, not in the list",
      { field: q, operator: "contains", value: "web" },
      ["ai"],
      false,
    ],
    [
      "contains, part of a text",
      { field: q, operator: "contains", value: "web" },
      "webinar",
      false,
    ],
    [
      "greater_than, above",
      { field: q, operator: "greater_than", value: 3 },
      4,
      true,
    ],
    [
      "greater_than, equal",
      { field: q, operator: "greater_than", value: 3 },
      3,
      false,
    ],
    [
      "greater_than, text",
      { field: q, operator: "greater_than", value: 3 },
      "4",
      false,
    ],
    [
      "less_than, below",
      { field: q, operator: "less_than", value: 3 },
      2,
      true,
    ],
    [
      "less_than, equal",
      { field: q, operator: "less_than", value: 3 },
      3,
      false,
    ],
    [
      "less_than, text",
      { field: q, operator: "less_than", value: 3 },
      "2",
      false,
    ],
    ["is_answered, zero", { field: q, operator: "is_answered" }, 0, true],
    [
      "is_answered, unticked",
      { field: q, operator: "is_answered" },
      false,
      false,
    ],
    ["is_empty, unticked", { field: q, operator: "is_empty" }, false, true],
    ["is_empty, answered", { field: q, operator: "is_empty" }, "a", false],
  ])("%s", (_name, check, answer, expected) => {
    expect(isTrue(check, answer)).toBe(expected);
  });

  it.each<Check>([
    equals(q, "a"),
    { field: q, operator: "not_equals", value: "a" },
    { field: q, operator: "contains", value: "a" },
    { field: q, operator: "greater_than", value: -1 },
    { field: q, operator: "less_than", value: 1 },
    { field: q, operator: "is_answered" },
  ])("$operator is false without an answer", (check) => {
    expect(isTrue(check)).toBe(false);
  });

  it("is_empty is true without an answer", () => {
    expect(isTrue({ field: q, operator: "is_empty" })).toBe(true);
  });

  it("treats a question that does not exist as unanswered", () => {
    expect(isTrue(equals("gone", "a"), "a")).toBe(false);
    expect(isTrue({ field: "gone", operator: "is_empty" }, "a")).toBe(true);
  });
});

describe("combining checks", () => {
  const items = form("a", "b", "c", "target");
  const isShown = (
    match: Match,
    checks: (Check | CheckGroup)[],
    answers: FormAnswers,
  ) =>
    visibleIds(items, [rule(show("target"), checks, match)], answers).includes(
      "target",
    );
  const a = equals("a", "yes");
  const b = equals("b", "yes");
  const c = equals("c", "yes");

  it("all needs every check, any needs one", () => {
    expect(isShown("all", [a, b], { a: "yes" })).toBe(false);
    expect(isShown("all", [a, b], { a: "yes", b: "yes" })).toBe(true);
    expect(isShown("any", [a, b], { b: "yes" })).toBe(true);
    expect(isShown("any", [a, b], {})).toBe(false);
  });

  it("supports any inside all", () => {
    const checks = [a, { match: "any" as const, checks: [b, c] }];
    expect(isShown("all", checks, { a: "yes", c: "yes" })).toBe(true);
    expect(isShown("all", checks, { a: "yes" })).toBe(false);
    expect(isShown("all", checks, { b: "yes", c: "yes" })).toBe(false);
  });

  it("supports all inside any", () => {
    const checks = [a, { match: "all" as const, checks: [b, c] }];
    expect(isShown("any", checks, { b: "yes", c: "yes" })).toBe(true);
    expect(isShown("any", checks, { b: "yes" })).toBe(false);
    expect(isShown("any", checks, { a: "yes" })).toBe(true);
  });

  it("never treats an empty condition or group as true", () => {
    expect(isShown("all", [], {})).toBe(false);
    expect(isShown("any", [a, { match: "all", checks: [] }], {})).toBe(false);
  });
});

describe("showing questions and sections", () => {
  it("shows everything when there are no rules", () => {
    const items = form("a", "s:section", "b", "p:page_break", "c");
    expect(visibleIds(items, [])).toEqual(["a", "s", "b", "p", "c"]);
  });

  it("needs only one true rule for the same target", () => {
    const rules = [
      rule(show("target"), [equals("a", "1")]),
      rule(show("target"), [equals("a", "2")]),
    ];
    expect(visibleIds(form("a", "target"), rules, { a: "2" })).toContain(
      "target",
    );
    expect(visibleIds(form("a", "target"), rules, { a: "3" })).not.toContain(
      "target",
    );
  });

  it("hides a section with everything in it", () => {
    const items = form(
      "a",
      "s:section",
      "b*",
      "p:page_break",
      "t:section",
      "c",
    );
    const rules = [rule(show("s"), [equals("a", "yes")])];
    const result = evaluateLogic(items, rules, { b: "kept?" });
    expect(result.items.map(({ id }) => id)).toEqual(["a", "t", "c"]);
    expect(result.answers).toEqual({});
    expect(result.missing).toEqual([]);
  });

  it("never requires a hidden question, and drops its answer", () => {
    const items = form("a", "b*");
    const rules = [rule(show("b"), [equals("a", "yes")])];
    expect(evaluateLogic(items, rules, { a: "no", b: "old" })).toMatchObject({
      answers: { a: "no" },
      missing: [],
    });
    expect(evaluateLogic(items, rules, { a: "yes" }).missing).toEqual(["b"]);
  });

  it("treats a hidden question as unanswered in later rules", () => {
    const items = form("a", "b", "c");
    const rules = [
      rule(show("b"), [equals("a", "yes")]),
      rule(show("c"), [equals("b", "yes")]),
    ];
    expect(visibleIds(items, rules, { a: "yes", b: "yes" })).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(visibleIds(items, rules, { a: "no", b: "yes" })).toEqual(["a"]);
  });

  it("only uses answers above the target, so rules cannot loop", () => {
    const items = form("a", "b");
    const rules = [
      rule(show("a"), [equals("b", "yes")]),
      rule(show("b"), [equals("a", "yes")]),
    ];
    expect(visibleIds(items, rules, { a: "yes", b: "yes" })).toEqual([]);
  });
});

describe("jumping and finishing", () => {
  const items = form(
    "one:section",
    "a",
    "two:section",
    "b*",
    "three:section",
    "c",
    "four:section",
    "d",
  );
  const always = [equals("a", "go")];
  const go = (rules: LogicRule[], answers: FormAnswers = {}) =>
    evaluateLogic(items, rules, { a: "go", ...answers });
  const ids = (rules: LogicRule[], answers?: FormAnswers) =>
    go(rules, answers).items.map(({ id }) => id);
  const everything = items.map(({ id }) => id);

  it("skips the sections in between", () => {
    const result = go([rule(jump("one", "three"), always)], {
      b: "old",
      c: "x",
    });
    expect(result.items.map(({ id }) => id)).toEqual([
      "one",
      "a",
      "three",
      "c",
      "four",
      "d",
    ]);
    expect(result.answers).toEqual({ a: "go", c: "x" });
    expect(result.missing).toEqual([]);
  });

  it("carries on as normal when the condition is false", () => {
    expect(ids([rule(jump("one", "three"), always)], { a: "stay" })).toEqual(
      everything,
    );
  });

  it("skips everything after finish", () => {
    expect(ids([rule(finish("one"), always)])).toEqual(["one", "a"]);
  });

  it("uses the first rule that applies", () => {
    const toThree = rule(jump("one", "three"), always);
    const end = rule(finish("one"), always);
    const never = rule(finish("one"), [equals("a", "never")]);
    expect(ids([toThree, end])).toContain("three");
    expect(ids([end, toThree])).toEqual(["one", "a"]);
    expect(ids([never, toThree])).toContain("three");
  });

  it("ignores jumps that go back, stay or lead nowhere", () => {
    for (const to of ["one", "two", "gone", "c"]) {
      const broken = rule(jump("two", to), always);
      expect(ids([broken])).toEqual(everything);
      expect(ids([broken, rule(finish("two"), always)])).toEqual([
        "one",
        "a",
        "two",
        "b",
      ]);
    }
  });

  it("can jump to the next section and to the last one", () => {
    expect(ids([rule(jump("one", "two"), always)])).toEqual(everything);
    expect(ids([rule(jump("one", "four"), always)])).toEqual([
      "one",
      "a",
      "four",
      "d",
    ]);
  });

  it("follows one jump after another", () => {
    const longer = [...items, ...form("five:section", "e")].map(
      (item, order) => ({
        ...item,
        order,
      }),
    );
    const rules = [
      rule(jump("one", "three"), always),
      rule(jump("three", "five"), always),
    ];
    expect(visibleIds(longer, rules, { a: "go" })).toEqual([
      "one",
      "a",
      "three",
      "c",
      "five",
      "e",
    ]);
  });

  it("does not leave from a hidden or skipped section", () => {
    const hidden = rule(show("two"), [equals("a", "never")]);
    expect(ids([hidden, rule(finish("two"), always)])).toEqual([
      "one",
      "a",
      "three",
      "c",
      "four",
      "d",
    ]);
    expect(
      ids([rule(jump("one", "three"), always), rule(finish("two"), always)]),
    ).toEqual(["one", "a", "three", "c", "four", "d"]);
  });

  it("goes on to the next section when the jump target is hidden", () => {
    const rules = [
      rule(jump("one", "three"), always),
      rule(show("three"), [equals("a", "never")]),
    ];
    expect(ids(rules)).toEqual(["one", "a", "four", "d"]);
  });
});

describe("evaluateLogic", () => {
  it("reads items by order, whatever their place in the list", () => {
    const items = form("a", "b", "c").reverse();
    expect(visibleIds(items, [])).toEqual(["a", "b", "c"]);
    expect(items.map(({ id }) => id)).toEqual(["c", "b", "a"]);
  });

  it("lists every missing required question and drops unknown answers", () => {
    const result = evaluateLogic(form("a*", "b*", "agree:checkbox*"), [], {
      a: "  ",
      agree: false,
      unknown: "x",
    });
    expect(result.missing).toEqual(["a", "b", "agree"]);
    expect(result.answers).toEqual({});
  });

  it("is not confused by question IDs that JavaScript objects already use", () => {
    const result = evaluateLogic(form("constructor*", "toString*"), [], {});
    expect(result.missing).toEqual(["constructor", "toString"]);
  });

  it("gives the same result for the answers it returns, on random forms", () => {
    let seed = 7;
    const random = (limit: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % limit;
    };

    for (let run = 0; run < 2000; run += 1) {
      const items = form(
        ...Array.from({ length: 12 }, (_, i) =>
          random(4) === 0
            ? `i${i}:section`
            : `i${i}:text${random(2) ? "*" : ""}`,
        ),
      );
      const id = () => `i${random(13)}`;
      const check = (): Check =>
        random(3) === 0
          ? { field: id(), operator: "is_empty" }
          : equals(id(), String(random(2)));
      const rules = Array.from({ length: random(7) }, () =>
        rule(
          [show(id()), jump(id(), id()), finish(id())][random(3)]!,
          [check(), { match: "any", checks: [check(), check()] }],
          random(2) ? "all" : "any",
        ),
      );
      const answers = Object.fromEntries(
        items
          .filter(() => random(3) > 0)
          .map((item) => [item.id, String(random(2))]),
      );

      const result = evaluateLogic(items, rules, answers);
      expect(evaluateLogic(items, rules, result.answers)).toEqual(result);

      const shown = new Set(result.items.map((item) => item.id));
      for (const answered of Object.keys(result.answers)) {
        expect(shown.has(answered)).toBe(true);
        expect(result.missing).not.toContain(answered);
      }
    }
  });
});
