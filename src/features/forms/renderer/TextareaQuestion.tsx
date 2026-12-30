import type { TextareaFieldItem } from "../shared/types";
import QuestionFrame, { type QuestionProps } from "./QuestionFrame";

export default function TextareaQuestion({
  question,
  value,
  error,
  onChange,
}: QuestionProps<TextareaFieldItem>) {
  return (
    <QuestionFrame question={question} error={error}>
      {(input) => (
        <textarea
          {...input}
          // Lets a long answer scroll. The site's smooth scrolling (Lenis) would
          // move the page instead, and its styles stop the page from scrolling
          // on once the end of the answer is reached.
          data-lenis-prevent
          style={{ overscrollBehavior: "auto" }}
          rows={question.config.rows ?? 4}
          placeholder={question.config.placeholder}
          value={typeof value === "string" ? value : ""}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      )}
    </QuestionFrame>
  );
}
