import type { Condition, LogicRule } from "./logic";

export const showProjectName: LogicRule = {
  id: "show-project-name",
  when: {
    match: "all",
    checks: [{ field: "assigned", operator: "equals", value: "yes" }],
  },
  action: { type: "show", target: "project_name" },
};

export const groupInsideCondition: Condition = {
  match: "all",
  checks: [
    { field: "event", operator: "equals", value: "hackathon" },
    {
      match: "any",
      checks: [
        { field: "domain", operator: "equals", value: "web" },
        { field: "domain", operator: "equals", value: "ai" },
      ],
    },
  ],
};

export const groupTooDeep: Condition = {
  match: "all",
  checks: [
    {
      match: "any",
      // @ts-expect-error: A group inside a condition cannot hold another group.
      checks: [{ match: "all", checks: [] }],
    },
  ],
};

export const textComparison: Condition = {
  match: "all",
  // @ts-expect-error: Number comparisons need a number.
  checks: [{ field: "rating", operator: "greater_than", value: "3" }],
};
