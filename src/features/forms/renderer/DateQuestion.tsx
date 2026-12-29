import type { DateFieldItem } from "../shared/types";
import QuestionFrame, { type QuestionProps } from "./QuestionFrame";

export default function DateQuestion({
  question,
  value,
  error,
  onChange,
}: QuestionProps<DateFieldItem>) {
  return (
    <QuestionFrame question={question} error={error}>
      {(input) => (
        <input
          {...input}
          type="date"
          min={question.config.minDate}
          // Without a limit, browsers accept years of up to six digits.
          max={question.config.maxDate ?? "9999-12-31"}
          value={typeof value === "string" ? value : ""}
          onChange={(event) => {
            onChange(event.target.value || null);
          }}
        />
      )}
    </QuestionFrame>
  );
}
