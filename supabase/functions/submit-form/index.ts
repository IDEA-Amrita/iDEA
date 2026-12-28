/**
 * Receives form submissions. See docs/contracts/submission.md.
 *
 * Only the shared logic rules run here so far. The request holds the form
 * itself, and nothing is checked further or stored.
 */

import {
  evaluateLogic,
  type LogicRule,
} from "../../../src/features/forms/shared/logic.ts";
import type {
  FormAnswers,
  FormItem,
} from "../../../src/features/forms/shared/types.ts";

interface LogicRequest {
  items: readonly FormItem[];
  rules: readonly LogicRule[];
  answers: FormAnswers;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLogicRequest(body: unknown): body is LogicRequest {
  return (
    isObject(body) &&
    Array.isArray(body.items) &&
    body.items.every(isObject) &&
    Array.isArray(body.rules) &&
    body.rules.every(
      (rule) =>
        isObject(rule) &&
        isObject(rule.action) &&
        isObject(rule.when) &&
        Array.isArray(rule.when.checks),
    ) &&
    isObject(body.answers)
  );
}

const invalidRequest = () =>
  Response.json({ ok: false, error: "INVALID_REQUEST" }, { status: 400 });

Deno.serve(async (request) => {
  if (request.method !== "POST") return invalidRequest();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return invalidRequest();
  }
  if (!isLogicRequest(body)) return invalidRequest();

  const { items, answers, missing } = evaluateLogic(
    body.items,
    body.rules,
    body.answers,
  );
  return Response.json({
    ok: true,
    visible: items.map((item) => item.id),
    answers,
    missing,
  });
});
