import { isOtherAnswer, toOtherAnswer } from "../shared/otherAnswer";
import type { SelectFieldItem } from "../shared/types";
import OtherInput from "./OtherInput";
import QuestionFrame, { type QuestionProps } from "./QuestionFrame";
import { sortByOrder } from "./sortByOrder";

/** Value of the "Other" entry in the list: an "Other" answer without text. */
const OTHER = toOtherAnswer("");

export default function SelectQuestion({
  question,
  value,
  error,
  onChange,
}: QuestionProps<SelectFieldItem>) {
  const answer = typeof value === "string" ? value : "";
  const isOther = isOtherAnswer(answer);

  return (
    <QuestionFrame question={question} error={error}>
      {(input) => (
        <>
          <select
            {...input}
            value={isOther ? OTHER : answer}
            onChange={(event) => {
              onChange(event.target.value || null);
            }}
          >
            <option value="">
              {question.config.placeholder ?? "Choose an option"}
            </option>
            {sortByOrder(question.options).map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
            {question.config.allowOther && <option value={OTHER}>Other</option>}
          </select>
          {isOther && <OtherInput answer={answer} onChange={onChange} />}
        </>
      )}
    </QuestionFrame>
  );
}
