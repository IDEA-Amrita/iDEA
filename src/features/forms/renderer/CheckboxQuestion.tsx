import type { CheckboxFieldItem } from "../shared/types";
import Choice from "./Choice";
import styles from "./Question.module.css";
import type { QuestionProps } from "./QuestionFrame";
import { useQuestionText } from "./useQuestionText";

/**
 * A single box to tick. Its text is `checkboxLabel`, with the question's label
 * above it, or the label itself when there is no `checkboxLabel`.
 */
export default function CheckboxQuestion({
  question,
  value,
  error,
  onChange,
}: QuestionProps<CheckboxFieldItem>) {
  const { id, describedBy, label, help, errorMessage } = useQuestionText(
    question,
    error,
  );
  const { checkboxLabel } = question.config;
  const headingId = `${id}-heading`;

  return (
    <div
      className={styles.question}
      role={checkboxLabel ? "group" : undefined}
      aria-labelledby={checkboxLabel ? headingId : undefined}
    >
      {checkboxLabel && (
        <p id={headingId} className={styles.label}>
          {label}
        </p>
      )}
      {help}
      <Choice
        type="checkbox"
        required={question.required}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        checked={value === true}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      >
        {checkboxLabel ?? label}
      </Choice>
      {errorMessage}
    </div>
  );
}
