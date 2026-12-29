import styles from "./Question.module.css";

/**
 * Removes the answer of an optional question made of radio buttons, which
 * cannot be switched off by pressing them again.
 */
export default function ClearAnswer({ onClear }: { onClear: () => void }) {
  return (
    <button type="button" className={styles.clear} onClick={onClear}>
      Clear answer
    </button>
  );
}
