import type { QuestionFieldItem } from "../shared/types";
import CheckboxQuestion from "./CheckboxQuestion";
import DateQuestion from "./DateQuestion";
import MultiselectQuestion from "./MultiselectQuestion";
import NumberQuestion from "./NumberQuestion";
import type { QuestionProps } from "./QuestionFrame";
import RadioQuestion from "./RadioQuestion";
import RatingQuestion from "./RatingQuestion";
import SelectQuestion from "./SelectQuestion";
import TextareaQuestion from "./TextareaQuestion";
import TextQuestion from "./TextQuestion";
import TimeQuestion from "./TimeQuestion";

/** Picks the component for a question's type. */
export default function Question({
  question,
  ...props
}: QuestionProps<QuestionFieldItem>) {
  switch (question.type) {
    case "text":
    case "email":
    case "phone":
      return <TextQuestion question={question} {...props} />;
    case "number":
      return <NumberQuestion question={question} {...props} />;
    case "textarea":
      return <TextareaQuestion question={question} {...props} />;
    case "select":
      return <SelectQuestion question={question} {...props} />;
    case "radio":
      return <RadioQuestion question={question} {...props} />;
    case "multiselect":
      return <MultiselectQuestion question={question} {...props} />;
    case "checkbox":
      return <CheckboxQuestion question={question} {...props} />;
    case "date":
      return <DateQuestion question={question} {...props} />;
    case "time":
      return <TimeQuestion question={question} {...props} />;
    case "rating":
      return <RatingQuestion question={question} {...props} />;
    case "file":
      // Added with the upload field (Week 2, Day 3).
      return null;
  }
}
