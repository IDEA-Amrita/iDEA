import { useId } from "react";
import type { QuestionFieldItem } from "../shared/types";
import styles from "./Question.module.css";

/**
 * A question's label, help text and error, ready to place, with the IDs that
 * connect them to its input.
 */
export function useQuestionText(
  question: QuestionFieldItem,
  error: string | undefined,
) {
  const id = useId();
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const describedBy = [question.helpText && helpId, error && errorId]
    .filter(Boolean)
    .join(" ");

  return {
    id,
    describedBy: describedBy || undefined,
    label: (
      <>
        {question.label}
        {question.required && (
          <span className={styles.required} aria-hidden="true">
            {" *"}
          </span>
        )}
      </>
    ),
    help: question.helpText && (
      <p id={helpId} className={styles.help}>
        {question.helpText}
      </p>
    ),
    errorMessage: error && (
      <p id={errorId} className={styles.error}>
        {error}
      </p>
    ),
  };
}
