import {
  isQuestionFieldItem,
  type FieldAnswerValue,
  type FormAnswers,
  type PublicFormDefinition,
} from "../shared/types";
import Question from "./Question";
import styles from "./FormRenderer.module.css";
import { sortByOrder } from "./sortByOrder";

interface FormRendererProps {
  form: Pick<PublicFormDefinition, "title" | "description" | "items">;
  answers: FormAnswers;
  /** Error messages by question ID. */
  errors?: Readonly<Record<string, string>>;
  onAnswer: (questionId: string, value: FieldAnswerValue) => void;
}

/** Shows a form. The page around it holds the answers. */
export default function FormRenderer({
  form,
  answers,
  errors = {},
  onAnswer,
}: FormRendererProps) {
  const questions = sortByOrder(form.items.filter(isQuestionFieldItem));

  return (
    <div className={styles.form}>
      <header className={styles.header}>
        <h1 className={styles.title}>{form.title}</h1>
        {form.description && (
          <p className={styles.description}>{form.description}</p>
        )}
      </header>
      <div className={styles.questions}>
        {questions.map((question) => (
          <Question
            key={question.id}
            question={question}
            value={answers[question.id]}
            error={errors[question.id]}
            onChange={(value) => {
              onAnswer(question.id, value);
            }}
          />
        ))}
      </div>
    </div>
  );
}
