import { isOtherAnswer, toOtherAnswer } from "../shared/otherAnswer";
import type { MultiselectFieldItem } from "../shared/types";
import Choice from "./Choice";
import OtherInput from "./OtherInput";
import type { QuestionProps } from "./QuestionFrame";
import QuestionGroup from "./QuestionGroup";
import { sortByOrder } from "./sortByOrder";

export default function MultiselectQuestion({
  question,
  value,
  error,
  onChange,
}: QuestionProps<MultiselectFieldItem>) {
  const chosen: readonly string[] =
    typeof value === "object" && value !== null ? value : [];
  const options = sortByOrder(question.options);
  const other = chosen.find(isOtherAnswer);

  /** Saves the list in the order of the options, with "Other" last. */
  const save = (ids: readonly string[], otherAnswer: string | undefined) => {
    const list = options.map(({ id }) => id).filter((id) => ids.includes(id));
    onChange(otherAnswer === undefined ? list : [...list, otherAnswer]);
  };

  return (
    <QuestionGroup question={question} error={error}>
      {() => (
        <>
          {options.map((option) => (
            <Choice
              key={option.id}
              type="checkbox"
              checked={chosen.includes(option.id)}
              onChange={(event) => {
                save(
                  event.target.checked
                    ? [...chosen, option.id]
                    : chosen.filter((id) => id !== option.id),
                  other,
                );
              }}
            >
              {option.label}
            </Choice>
          ))}
          {question.config.allowOther && (
            <Choice
              type="checkbox"
              checked={other !== undefined}
              onChange={(event) => {
                save(
                  chosen,
                  event.target.checked ? toOtherAnswer("") : undefined,
                );
              }}
            >
              Other
            </Choice>
          )}
          {other !== undefined && (
            <OtherInput
              answer={other}
              onChange={(answer) => {
                save(chosen, answer);
              }}
            />
          )}
        </>
      )}
    </QuestionGroup>
  );
}
