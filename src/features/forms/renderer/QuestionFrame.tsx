import type { ReactNode } from "react";
import type { FieldAnswerValue, QuestionFieldItem } from "../shared/types";
import styles from "./Question.module.css";
import { useQuestionText } from "./useQuestionText";

/** What every question component receives. */
export interface QuestionProps<T extends QuestionFieldItem> {
  question: T;
  value: FieldAnswerValue | undefined;
  error: string | undefined;
  onChange: (value: FieldAnswerValue) => void;
}

/** Attributes that connect an input to its label, help text and error. */
interface InputAttributes {
  id: string;
  className: string | undefined;
  required: boolean;
  "aria-invalid": boolean;
  "aria-describedby": string | undefined;
}

interface QuestionFrameProps {
  question: QuestionFieldItem;
  error: string | undefined;
  children: (input: InputAttributes) => ReactNode;
}

/** The label, help text and error around a question with a single input. */
export default function QuestionFrame({
  question,
  error,
  children,
}: QuestionFrameProps) {
  const { id, describedBy, label, help, errorMessage } = useQuestionText(
    question,
    error,
  );

  return (
    <div className={styles.question}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      {help}
      {children({
        id,
        className: styles.input,
        required: question.required,
        "aria-invalid": Boolean(error),
        "aria-describedby": describedBy,
      })}
      {errorMessage}
    </div>
  );
}
