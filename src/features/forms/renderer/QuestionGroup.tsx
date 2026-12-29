import type { ReactNode } from "react";
import type { QuestionFieldItem } from "../shared/types";
import styles from "./Question.module.css";
import { useQuestionText } from "./useQuestionText";

interface QuestionGroupProps {
  question: QuestionFieldItem;
  error: string | undefined;
  /** Receives an ID that is unique to this question on the page. */
  children: (id: string) => ReactNode;
}

/** The label, help text and error around a question with several inputs. */
export default function QuestionGroup({
  question,
  error,
  children,
}: QuestionGroupProps) {
  const { id, describedBy, label, help, errorMessage } = useQuestionText(
    question,
    error,
  );

  return (
    <fieldset className={styles.group} aria-describedby={describedBy}>
      <legend className={styles.label}>
        {label}
        {question.required && (
          <span className={styles.screenReaderOnly}> (required)</span>
        )}
      </legend>
      <div className={styles.question}>
        {help}
        {children(id)}
        {errorMessage}
      </div>
    </fieldset>
  );
}
