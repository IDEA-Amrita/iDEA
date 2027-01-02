import classNames from "../../../utils/classNames";
import type { FieldOption } from "../shared/types";
import {
  addOption,
  moveOption,
  removeOption,
  updateOptionLabel,
} from "./fieldEditorUtils";
import styles from "./FieldEditor.module.css";

export interface OptionsEditorProps {
  options: readonly FieldOption[];
  error?: string;
  onChange: (nextOptions: readonly FieldOption[]) => void;
}

export default function OptionsEditor({
  options,
  error,
  onChange,
}: OptionsEditorProps) {
  const ordered = [...options].sort((a, b) => a.order - b.order);

  return (
    <div className={styles.optionsBlock}>
      <div className={styles.sectionRow}>
        <span className={styles.subHeading}>Options</span>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() => {
            onChange(addOption(ordered));
          }}
        >
          + Add option
        </button>
      </div>

      {ordered.length === 0 ? (
        <p className={styles.emptyOptions}>
          No options yet. Add at least one option so respondents can choose.
        </p>
      ) : (
        <ol className={styles.optionList}>
          {ordered.map((option, index) => {
            const isFirst = index === 0;
            const isLast = index === ordered.length - 1;
            const positionLabel = `Option ${String(index + 1)}`;

            return (
              <li key={option.id} className={styles.optionRow}>
                <input
                  type="text"
                  className={styles.input}
                  value={option.label}
                  aria-label={`${positionLabel} label`}
                  placeholder={positionLabel}
                  onChange={(event) => {
                    onChange(
                      updateOptionLabel(ordered, option.id, event.target.value),
                    );
                  }}
                />
                <div className={styles.optionActions}>
                  <button
                    type="button"
                    className={styles.iconAction}
                    disabled={isFirst}
                    aria-label={`Move ${option.label || positionLabel} up`}
                    title="Move up"
                    onClick={() => {
                      onChange(moveOption(ordered, option.id, "up"));
                    }}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={styles.iconAction}
                    disabled={isLast}
                    aria-label={`Move ${option.label || positionLabel} down`}
                    title="Move down"
                    onClick={() => {
                      onChange(moveOption(ordered, option.id, "down"));
                    }}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className={classNames(
                      styles.iconAction,
                      styles.removeAction,
                    )}
                    aria-label={`Remove ${option.label || positionLabel}`}
                    title="Remove option"
                    onClick={() => {
                      onChange(removeOption(ordered, option.id));
                    }}
                  >
                    ×
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {error && <p className={styles.errorText}>{error}</p>}
    </div>
  );
}
