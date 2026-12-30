import { useState } from "react";
import type { FieldAnswerValue, NumberFieldItem } from "../shared/types";
import QuestionFrame, { type QuestionProps } from "./QuestionFrame";

/**
 * Turns typed text into a number. Text that is not a number is kept as text, so
 * that it is reported as an error instead of being lost. So is a number too
 * long to be stored exactly.
 */
function parseNumber(text: string): FieldAnswerValue {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(trimmed)) return text;
  const number = Number(trimmed);
  return Math.abs(number) > Number.MAX_SAFE_INTEGER ? text : number;
}

/** Phone number pads have no minus key, so negative ranges use the full keyboard. */
function inputMode({ min, integerOnly }: NumberFieldItem["config"]) {
  if (min !== undefined && min < 0) return "text";
  return integerOnly ? "numeric" : "decimal";
}

/**
 * A text box rather than `type="number"`, which changes the answer when the
 * page is scrolled over it and hides what was typed if it is not a number.
 */
export default function NumberQuestion({
  question,
  value,
  error,
  onChange,
}: QuestionProps<NumberFieldItem>) {
  const answer = value ?? null;
  const [typed, setTyped] = useState("");
  // Keeps text such as "7." while typing, but follows an answer set elsewhere.
  const text = parseNumber(typed) === answer ? typed : String(answer ?? "");

  return (
    <QuestionFrame question={question} error={error}>
      {(input) => (
        <input
          {...input}
          type="text"
          inputMode={inputMode(question.config)}
          placeholder={question.config.placeholder}
          value={text}
          onChange={(event) => {
            setTyped(event.target.value);
            onChange(parseNumber(event.target.value));
          }}
        />
      )}
    </QuestionFrame>
  );
}
