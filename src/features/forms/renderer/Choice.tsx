import type { InputHTMLAttributes, ReactNode } from "react";
import styles from "./Question.module.css";

interface ChoiceProps extends InputHTMLAttributes<HTMLInputElement> {
  type: "radio" | "checkbox";
  children: ReactNode;
}

/** A radio button or checkbox where the whole row can be pressed. */
export default function Choice({ children, ...input }: ChoiceProps) {
  return (
    <label className={styles.choice}>
      <input {...input} />
      <span>{children}</span>
    </label>
  );
}
