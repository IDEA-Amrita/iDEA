import type {
  EmailFieldItem,
  PhoneFieldItem,
  TextFieldItem,
} from "../shared/types";
import QuestionFrame, { type QuestionProps } from "./QuestionFrame";

/** The input type picks the phone keyboard; autocomplete offers saved details. */
const INPUT_ATTRIBUTES = {
  text: { type: "text" },
  email: { type: "email", autoComplete: "email" },
  phone: { type: "tel", autoComplete: "tel" },
} as const;

export default function TextQuestion({
  question,
  value,
  error,
  onChange,
}: QuestionProps<TextFieldItem | EmailFieldItem | PhoneFieldItem>) {
  return (
    <QuestionFrame question={question} error={error}>
      {(input) => (
        <input
          {...input}
          {...INPUT_ATTRIBUTES[question.type]}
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
