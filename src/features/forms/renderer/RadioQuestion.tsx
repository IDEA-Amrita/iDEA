import { isOtherAnswer, toOtherAnswer } from "../shared/otherAnswer";
import type { RadioFieldItem } from "../shared/types";
import Choice from "./Choice";
import ClearAnswer from "./ClearAnswer";
import OtherInput from "./OtherInput";
import type { QuestionProps } from "./QuestionFrame";
import QuestionGroup from "./QuestionGroup";
import { sortByOrder } from "./sortByOrder";

export default function RadioQuestion({
  question,
  value,
  error,
  onChange,
}: QuestionProps<RadioFieldItem>) {
  const answer = typeof value === "string" ? value : "";
  const isOther = isOtherAnswer(answer);

  return (
    <QuestionGroup question={question} error={error}>
      {(id) => (
        <>
          {sortByOrder(question.options).map((option) => (
            <Choice
              key={option.id}
              type="radio"
              name={id}
              checked={answer === option.id}
              onChange={() => {
                onChange(option.id);
              }}
            >
              {option.label}
            </Choice>
          ))}
          {question.config.allowOther && (
            <Choice
              type="radio"
              name={id}
              checked={isOther}
              onChange={() => {
                onChange(toOtherAnswer(""));
              }}
            >
              Other
            </Choice>
          )}
          {isOther && <OtherInput answer={answer} onChange={onChange} />}
          {!question.required && answer && (
            <ClearAnswer
              onClear={() => {
                onChange(null);
              }}
            />
          )}
        </>
      )}
    </QuestionGroup>
  );
}
