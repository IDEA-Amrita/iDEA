import { otherText, toOtherAnswer } from "../shared/otherAnswer";
import styles from "./Question.module.css";

interface OtherInputProps {
  answer: string;
  onChange: (answer: string) => void;
}

/** The text box shown when "Other" is chosen. */
export default function OtherInput({ answer, onChange }: OtherInputProps) {
  return (
    <input
      type="text"
      className={styles.input}
      aria-label="Other answer"
      placeholder="Your answer"
      value={otherText(answer)}
      onChange={(event) => {
        onChange(toOtherAnswer(event.target.value));
      }}
    />
  );
}
