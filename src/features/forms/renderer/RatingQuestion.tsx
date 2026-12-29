import type { RatingFieldItem } from "../shared/types";
import ClearAnswer from "./ClearAnswer";
import styles from "./Question.module.css";
import type { QuestionProps } from "./QuestionFrame";
import QuestionGroup from "./QuestionGroup";

export default function RatingQuestion({
  question,
  value,
  error,
  onChange,
}: QuestionProps<RatingFieldItem>) {
  const { min, max, minLabel, maxLabel } = question.config;
  const ratings = Array.from({ length: max - min + 1 }, (_, i) => min + i);

  /** What the number means, for the two ends of the scale. */
  const meaning = (rating: number) => {
    if (rating === min) return minLabel;
    if (rating === max) return maxLabel;
    return undefined;
  };

  return (
    <QuestionGroup question={question} error={error}>
      {(id) => (
        <>
          <div className={styles.ratings}>
            {ratings.map((rating) => (
              <label key={rating} className={styles.rating}>
                <input
                  type="radio"
                  className={styles.screenReaderOnly}
                  name={id}
                  checked={value === rating}
                  onChange={() => {
                    onChange(rating);
                  }}
                />
                {rating}
                {meaning(rating) && (
                  <span className={styles.screenReaderOnly}>
                    {`, ${meaning(rating) ?? ""}`}
                  </span>
                )}
              </label>
            ))}
          </div>
          {(minLabel || maxLabel) && (
            <div className={styles.ratingEnds} aria-hidden="true">
              {/* A long scale wraps on phones, so the ends name their number. */}
              <span>{minLabel && `${String(min)} – ${minLabel}`}</span>
              <span>{maxLabel && `${String(max)} – ${maxLabel}`}</span>
            </div>
          )}
          {!question.required && typeof value === "number" && (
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
