import type { TimeFieldItem } from "../shared/types";
import QuestionFrame, { type QuestionProps } from "./QuestionFrame";

export default function TimeQuestion({
  question,
  value,
  error,
  onChange,
}: QuestionProps<TimeFieldItem>) {
  return (
    <QuestionFrame question={question} error={error}>
      {(input) => (
        <input
          {...input}
          type="time"
          min={question.config.minTime}
          max={question.config.maxTime}
          value={typeof value === "string" ? value : ""}
          onChange={(event) => {
            onChange(event.target.value || null);
          }}
        />
      )}
    </QuestionFrame>
  );
}
