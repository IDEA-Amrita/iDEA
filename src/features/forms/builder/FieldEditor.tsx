import { useId, useState } from "react";
import classNames from "../../../utils/classNames";
import {
  DEFAULT_UPLOAD_DEFAULTS,
  isQuestionFieldItem,
  type FormItem,
  type UploadDefaults,
} from "../shared/types";
import {
  bytesToMegabytes,
  formatAllowedDomains,
  megabytesToBytes,
  parseAllowedDomains,
  parseOptionalInt,
  parseOptionalNumber,
  parseOptionalText,
  setOptionalProp,
  SUPPORTED_UPLOAD_FILE_TYPES,
  toggleMimeType,
  validateFormItem,
} from "./fieldEditorUtils";
import { getItemTypeMeta } from "./itemFactory";
import OptionsEditor from "./OptionsEditor";
import styles from "./FieldEditor.module.css";

export interface FieldEditorProps {
  item: FormItem | null;
  allItems: readonly FormItem[];
  uploadDefaults?: UploadDefaults;
  onUpdateItem: (updated: FormItem) => void;
}

interface FieldEditorFormProps {
  item: FormItem;
  allItems: readonly FormItem[];
  uploadDefaults: UploadDefaults;
  onUpdateItem: (updated: FormItem) => void;
}

function FieldEditorForm({
  item,
  allItems,
  uploadDefaults,
  onUpdateItem,
}: FieldEditorFormProps) {
  const idPrefix = useId();
  const meta = getItemTypeMeta(item.type);
  const errors = validateFormItem(item, allItems);
  const errorCount = Object.keys(errors).length;

  // Local text buffers for fields whose raw typing state does not round-trip
  // cleanly through structured types; reset automatically via `key={item.id}`.
  const [domainsText, setDomainsText] = useState(() =>
    item.type === "email"
      ? formatAllowedDomains(item.config.allowedDomains)
      : "",
  );
  const [ratingMinText, setRatingMinText] = useState(() =>
    item.type === "rating" ? String(item.config.min) : "",
  );
  const [ratingMaxText, setRatingMaxText] = useState(() =>
    item.type === "rating" ? String(item.config.max) : "",
  );

  const fieldId = (name: string) => `${idPrefix}-${name}`;
  const errorId = (name: string) => `${idPrefix}-${name}-error`;

  return (
    <div className={styles.editor}>
      <header className={styles.header}>
        <h2 className={styles.heading}>Field settings</h2>
        <div className={styles.headerBadges}>
          <span className={styles.typeBadge}>{meta.label}</span>
          {errorCount > 0 && (
            <span className={styles.warningBadge}>
              {String(errorCount)} {errorCount === 1 ? "issue" : "issues"}
            </span>
          )}
        </div>
      </header>

      <section className={styles.section} aria-label="Basic details">
        <h3 className={styles.sectionTitle}>Basics</h3>

        <div className={styles.field}>
          <label className={styles.label} htmlFor={fieldId("label")}>
            Label
          </label>
          <input
            id={fieldId("label")}
            type="text"
            className={styles.input}
            value={item.label}
            aria-invalid={Boolean(errors.label)}
            aria-describedby={errors.label ? errorId("label") : undefined}
            onChange={(event) => {
              onUpdateItem({ ...item, label: event.target.value });
            }}
          />
          {errors.label && (
            <p id={errorId("label")} className={styles.errorText}>
              {errors.label}
            </p>
          )}
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor={fieldId("help-text")}>
            Help text
          </label>
          <textarea
            id={fieldId("help-text")}
            className={styles.textarea}
            rows={2}
            placeholder="Optional guidance shown under the label"
            value={item.helpText ?? ""}
            onChange={(event) => {
              onUpdateItem(
                setOptionalProp(
                  item,
                  "helpText",
                  parseOptionalText(event.target.value),
                ),
              );
            }}
          />
        </div>
      </section>

      {isQuestionFieldItem(item) && (
        <section className={styles.section} aria-label="Question behaviour">
          <h3 className={styles.sectionTitle}>Behaviour</h3>

          <div className={styles.checkboxBlock}>
            <label
              className={styles.checkboxLabel}
              htmlFor={fieldId("required")}
            >
              <input
                id={fieldId("required")}
                type="checkbox"
                className={styles.checkbox}
                checked={item.required}
                aria-describedby={fieldId("required-hint")}
                onChange={(event) => {
                  onUpdateItem({ ...item, required: event.target.checked });
                }}
              />
              Required
            </label>
            <span id={fieldId("required-hint")} className={styles.checkboxHint}>
              Respondents must answer when this question is visible.
            </span>
          </div>

          <div className={styles.checkboxBlock}>
            <label
              className={styles.checkboxLabel}
              htmlFor={fieldId("exclude-saved")}
            >
              <input
                id={fieldId("exclude-saved")}
                type="checkbox"
                className={styles.checkbox}
                checked={item.excludeFromSavedProgress}
                aria-describedby={fieldId("exclude-saved-hint")}
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    excludeFromSavedProgress: event.target.checked,
                  });
                }}
              />
              Don&apos;t save in browser
            </label>
            <span
              id={fieldId("exclude-saved-hint")}
              className={styles.checkboxHint}
            >
              Exclude sensitive answers from local saved progress.
            </span>
          </div>
        </section>
      )}

      {item.type === "text" && (
        <section className={styles.section} aria-label="Text validation">
          <h3 className={styles.sectionTitle}>Text &amp; validation</h3>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={fieldId("placeholder")}>
              Placeholder
            </label>
            <input
              id={fieldId("placeholder")}
              type="text"
              className={styles.input}
              value={item.config.placeholder ?? ""}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "placeholder",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
          </div>

          <div className={styles.twoCol}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("min-length")}>
                Min length
              </label>
              <input
                id={fieldId("min-length")}
                type="number"
                min={0}
                step={1}
                className={styles.input}
                value={
                  item.config.minLength === undefined
                    ? ""
                    : String(item.config.minLength)
                }
                aria-invalid={Boolean(errors.minLength)}
                aria-describedby={
                  errors.minLength ? errorId("min-length") : undefined
                }
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    config: setOptionalProp(
                      item.config,
                      "minLength",
                      parseOptionalInt(event.target.value),
                    ),
                  });
                }}
              />
              {errors.minLength && (
                <p id={errorId("min-length")} className={styles.errorText}>
                  {errors.minLength}
                </p>
              )}
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("max-length")}>
                Max length
              </label>
              <input
                id={fieldId("max-length")}
                type="number"
                min={1}
                step={1}
                className={styles.input}
                value={
                  item.config.maxLength === undefined
                    ? ""
                    : String(item.config.maxLength)
                }
                aria-invalid={Boolean(errors.maxLength)}
                aria-describedby={
                  errors.maxLength ? errorId("max-length") : undefined
                }
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    config: setOptionalProp(
                      item.config,
                      "maxLength",
                      parseOptionalInt(event.target.value),
                    ),
                  });
                }}
              />
              {errors.maxLength && (
                <p id={errorId("max-length")} className={styles.errorText}>
                  {errors.maxLength}
                </p>
              )}
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={fieldId("pattern")}>
              Pattern (regex)
            </label>
            <input
              id={fieldId("pattern")}
              type="text"
              className={classNames(styles.input, styles.monoInput)}
              placeholder="e.g. ^CB\\.SC\\.U4[A-Z]{3}\\d{5}$"
              value={item.config.pattern ?? ""}
              aria-invalid={Boolean(errors.pattern)}
              aria-describedby={errors.pattern ? errorId("pattern") : undefined}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "pattern",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
            {errors.pattern && (
              <p id={errorId("pattern")} className={styles.errorText}>
                {errors.pattern}
              </p>
            )}
          </div>

          <div className={styles.field}>
            <label
              className={styles.label}
              htmlFor={fieldId("pattern-message")}
            >
              Pattern error message
            </label>
            <input
              id={fieldId("pattern-message")}
              type="text"
              className={styles.input}
              placeholder="Shown when the answer doesn't match"
              value={item.config.patternMessage ?? ""}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "patternMessage",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
          </div>
        </section>
      )}

      {item.type === "textarea" && (
        <section className={styles.section} aria-label="Long text settings">
          <h3 className={styles.sectionTitle}>Text &amp; limits</h3>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={fieldId("placeholder")}>
              Placeholder
            </label>
            <input
              id={fieldId("placeholder")}
              type="text"
              className={styles.input}
              value={item.config.placeholder ?? ""}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "placeholder",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
          </div>

          <div className={styles.twoCol}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("min-length")}>
                Min length
              </label>
              <input
                id={fieldId("min-length")}
                type="number"
                min={0}
                step={1}
                className={styles.input}
                value={
                  item.config.minLength === undefined
                    ? ""
                    : String(item.config.minLength)
                }
                aria-invalid={Boolean(errors.minLength)}
                aria-describedby={
                  errors.minLength ? errorId("min-length") : undefined
                }
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    config: setOptionalProp(
                      item.config,
                      "minLength",
                      parseOptionalInt(event.target.value),
                    ),
                  });
                }}
              />
              {errors.minLength && (
                <p id={errorId("min-length")} className={styles.errorText}>
                  {errors.minLength}
                </p>
              )}
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("max-length")}>
                Max length
              </label>
              <input
                id={fieldId("max-length")}
                type="number"
                min={1}
                step={1}
                className={styles.input}
                value={
                  item.config.maxLength === undefined
                    ? ""
                    : String(item.config.maxLength)
                }
                aria-invalid={Boolean(errors.maxLength)}
                aria-describedby={
                  errors.maxLength ? errorId("max-length") : undefined
                }
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    config: setOptionalProp(
                      item.config,
                      "maxLength",
                      parseOptionalInt(event.target.value),
                    ),
                  });
                }}
              />
              {errors.maxLength && (
                <p id={errorId("max-length")} className={styles.errorText}>
                  {errors.maxLength}
                </p>
              )}
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={fieldId("rows")}>
              Visible rows
            </label>
            <input
              id={fieldId("rows")}
              type="number"
              min={1}
              max={20}
              step={1}
              className={styles.input}
              value={
                item.config.rows === undefined ? "" : String(item.config.rows)
              }
              aria-invalid={Boolean(errors.rows)}
              aria-describedby={errors.rows ? errorId("rows") : undefined}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "rows",
                    parseOptionalInt(event.target.value),
                  ),
                });
              }}
            />
            {errors.rows && (
              <p id={errorId("rows")} className={styles.errorText}>
                {errors.rows}
              </p>
            )}
          </div>
        </section>
      )}

      {item.type === "email" && (
        <section className={styles.section} aria-label="Email settings">
          <h3 className={styles.sectionTitle}>Email validation</h3>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={fieldId("placeholder")}>
              Placeholder
            </label>
            <input
              id={fieldId("placeholder")}
              type="text"
              className={styles.input}
              placeholder="name@cb.students.amrita.edu"
              value={item.config.placeholder ?? ""}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "placeholder",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
          </div>

          <div className={styles.field}>
            <label
              className={styles.label}
              htmlFor={fieldId("allowed-domains")}
            >
              Allowed domains
            </label>
            <input
              id={fieldId("allowed-domains")}
              type="text"
              className={styles.input}
              placeholder="cb.students.amrita.edu, amrita.edu"
              value={domainsText}
              onChange={(event) => {
                const raw = event.target.value;
                setDomainsText(raw);
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "allowedDomains",
                    parseAllowedDomains(raw),
                  ),
                });
              }}
            />
            <span className={styles.hint}>
              Comma-separated list. Leave blank to accept any email domain.
            </span>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={fieldId("pattern")}>
              Pattern (regex)
            </label>
            <input
              id={fieldId("pattern")}
              type="text"
              className={classNames(styles.input, styles.monoInput)}
              value={item.config.pattern ?? ""}
              aria-invalid={Boolean(errors.pattern)}
              aria-describedby={errors.pattern ? errorId("pattern") : undefined}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "pattern",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
            {errors.pattern && (
              <p id={errorId("pattern")} className={styles.errorText}>
                {errors.pattern}
              </p>
            )}
          </div>

          <div className={styles.field}>
            <label
              className={styles.label}
              htmlFor={fieldId("pattern-message")}
            >
              Pattern error message
            </label>
            <input
              id={fieldId("pattern-message")}
              type="text"
              className={styles.input}
              value={item.config.patternMessage ?? ""}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "patternMessage",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
          </div>
        </section>
      )}

      {item.type === "phone" && (
        <section className={styles.section} aria-label="Phone settings">
          <h3 className={styles.sectionTitle}>Phone validation</h3>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={fieldId("placeholder")}>
              Placeholder
            </label>
            <input
              id={fieldId("placeholder")}
              type="text"
              className={styles.input}
              placeholder="+91 98765 43210"
              value={item.config.placeholder ?? ""}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "placeholder",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={fieldId("pattern")}>
              Pattern (regex)
            </label>
            <input
              id={fieldId("pattern")}
              type="text"
              className={classNames(styles.input, styles.monoInput)}
              value={item.config.pattern ?? ""}
              aria-invalid={Boolean(errors.pattern)}
              aria-describedby={errors.pattern ? errorId("pattern") : undefined}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "pattern",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
            {errors.pattern && (
              <p id={errorId("pattern")} className={styles.errorText}>
                {errors.pattern}
              </p>
            )}
          </div>

          <div className={styles.field}>
            <label
              className={styles.label}
              htmlFor={fieldId("pattern-message")}
            >
              Pattern error message
            </label>
            <input
              id={fieldId("pattern-message")}
              type="text"
              className={styles.input}
              value={item.config.patternMessage ?? ""}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "patternMessage",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
          </div>
        </section>
      )}

      {item.type === "number" && (
        <section className={styles.section} aria-label="Number limits">
          <h3 className={styles.sectionTitle}>Number limits</h3>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={fieldId("placeholder")}>
              Placeholder
            </label>
            <input
              id={fieldId("placeholder")}
              type="text"
              className={styles.input}
              value={item.config.placeholder ?? ""}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "placeholder",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
          </div>

          <div className={styles.twoCol}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("min")}>
                Minimum
              </label>
              <input
                id={fieldId("min")}
                type="number"
                className={styles.input}
                value={
                  item.config.min === undefined ? "" : String(item.config.min)
                }
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    config: setOptionalProp(
                      item.config,
                      "min",
                      parseOptionalNumber(event.target.value),
                    ),
                  });
                }}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("max")}>
                Maximum
              </label>
              <input
                id={fieldId("max")}
                type="number"
                className={styles.input}
                value={
                  item.config.max === undefined ? "" : String(item.config.max)
                }
                aria-invalid={Boolean(errors.max)}
                aria-describedby={errors.max ? errorId("max") : undefined}
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    config: setOptionalProp(
                      item.config,
                      "max",
                      parseOptionalNumber(event.target.value),
                    ),
                  });
                }}
              />
              {errors.max && (
                <p id={errorId("max")} className={styles.errorText}>
                  {errors.max}
                </p>
              )}
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={fieldId("step")}>
              Step
            </label>
            <input
              id={fieldId("step")}
              type="number"
              min={0}
              step="any"
              className={styles.input}
              placeholder="e.g. 1 or 0.5"
              value={
                item.config.step === undefined ? "" : String(item.config.step)
              }
              aria-invalid={Boolean(errors.step)}
              aria-describedby={errors.step ? errorId("step") : undefined}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "step",
                    parseOptionalNumber(event.target.value),
                  ),
                });
              }}
            />
            {errors.step && (
              <p id={errorId("step")} className={styles.errorText}>
                {errors.step}
              </p>
            )}
          </div>

          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              className={styles.checkbox}
              checked={Boolean(item.config.integerOnly)}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "integerOnly",
                    event.target.checked ? true : undefined,
                  ),
                });
              }}
            />
            <span>Whole numbers only</span>
          </label>
        </section>
      )}

      {item.type === "rating" && (
        <section className={styles.section} aria-label="Rating scale">
          <h3 className={styles.sectionTitle}>Rating scale</h3>

          <div className={styles.twoCol}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("rating-min")}>
                Minimum
              </label>
              <input
                id={fieldId("rating-min")}
                type="number"
                min={0}
                step={1}
                className={styles.input}
                value={ratingMinText}
                aria-invalid={Boolean(errors.min)}
                aria-describedby={errors.min ? errorId("min") : undefined}
                onChange={(event) => {
                  const raw = event.target.value;
                  setRatingMinText(raw);
                  const parsed = parseOptionalNumber(raw);
                  onUpdateItem({
                    ...item,
                    config: {
                      ...item.config,
                      min: parsed ?? Number.NaN,
                    },
                  });
                }}
              />
              {errors.min && (
                <p id={errorId("min")} className={styles.errorText}>
                  {errors.min}
                </p>
              )}
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("rating-max")}>
                Maximum
              </label>
              <input
                id={fieldId("rating-max")}
                type="number"
                min={1}
                step={1}
                className={styles.input}
                value={ratingMaxText}
                aria-invalid={Boolean(errors.max)}
                aria-describedby={errors.max ? errorId("max") : undefined}
                onChange={(event) => {
                  const raw = event.target.value;
                  setRatingMaxText(raw);
                  const parsed = parseOptionalNumber(raw);
                  onUpdateItem({
                    ...item,
                    config: {
                      ...item.config,
                      max: parsed ?? Number.NaN,
                    },
                  });
                }}
              />
              {errors.max && (
                <p id={errorId("max")} className={styles.errorText}>
                  {errors.max}
                </p>
              )}
            </div>
          </div>

          <div className={styles.twoCol}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("min-label")}>
                Low label
              </label>
              <input
                id={fieldId("min-label")}
                type="text"
                className={styles.input}
                placeholder="e.g. Beginner"
                value={item.config.minLabel ?? ""}
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    config: setOptionalProp(
                      item.config,
                      "minLabel",
                      parseOptionalText(event.target.value),
                    ),
                  });
                }}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("max-label")}>
                High label
              </label>
              <input
                id={fieldId("max-label")}
                type="text"
                className={styles.input}
                placeholder="e.g. Expert"
                value={item.config.maxLabel ?? ""}
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    config: setOptionalProp(
                      item.config,
                      "maxLabel",
                      parseOptionalText(event.target.value),
                    ),
                  });
                }}
              />
            </div>
          </div>
        </section>
      )}

      {(item.type === "select" ||
        item.type === "radio" ||
        item.type === "multiselect") && (
        <section className={styles.section} aria-label="Choice options">
          <h3 className={styles.sectionTitle}>Choices</h3>

          <OptionsEditor
            options={item.options}
            {...(errors.options !== undefined ? { error: errors.options } : {})}
            onChange={(nextOptions) => {
              onUpdateItem({ ...item, options: nextOptions });
            }}
          />

          {item.type === "select" && (
            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("placeholder")}>
                Placeholder
              </label>
              <input
                id={fieldId("placeholder")}
                type="text"
                className={styles.input}
                placeholder="Select an option…"
                value={item.config.placeholder ?? ""}
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    config: setOptionalProp(
                      item.config,
                      "placeholder",
                      parseOptionalText(event.target.value),
                    ),
                  });
                }}
              />
            </div>
          )}

          <div className={styles.checkboxBlock}>
            <label
              className={styles.checkboxLabel}
              htmlFor={fieldId("allow-other")}
            >
              <input
                id={fieldId("allow-other")}
                type="checkbox"
                className={styles.checkbox}
                checked={Boolean(item.config.allowOther)}
                aria-describedby={fieldId("allow-other-hint")}
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    config: setOptionalProp(
                      item.config,
                      "allowOther",
                      event.target.checked ? true : undefined,
                    ),
                  });
                }}
              />
              Allow &ldquo;Other&rdquo; option
            </label>
            <span
              id={fieldId("allow-other-hint")}
              className={styles.checkboxHint}
            >
              Lets respondents enter a custom answer.
            </span>
          </div>

          {item.type === "multiselect" && (
            <div className={styles.twoCol}>
              <div className={styles.field}>
                <label
                  className={styles.label}
                  htmlFor={fieldId("min-selections")}
                >
                  Min selections
                </label>
                <input
                  id={fieldId("min-selections")}
                  type="number"
                  min={0}
                  step={1}
                  className={styles.input}
                  value={
                    item.config.minSelections === undefined
                      ? ""
                      : String(item.config.minSelections)
                  }
                  aria-invalid={Boolean(errors.minSelections)}
                  aria-describedby={
                    errors.minSelections ? errorId("min-selections") : undefined
                  }
                  onChange={(event) => {
                    onUpdateItem({
                      ...item,
                      config: setOptionalProp(
                        item.config,
                        "minSelections",
                        parseOptionalInt(event.target.value),
                      ),
                    });
                  }}
                />
                {errors.minSelections && (
                  <p
                    id={errorId("min-selections")}
                    className={styles.errorText}
                  >
                    {errors.minSelections}
                  </p>
                )}
              </div>

              <div className={styles.field}>
                <label
                  className={styles.label}
                  htmlFor={fieldId("max-selections")}
                >
                  Max selections
                </label>
                <input
                  id={fieldId("max-selections")}
                  type="number"
                  min={1}
                  step={1}
                  className={styles.input}
                  value={
                    item.config.maxSelections === undefined
                      ? ""
                      : String(item.config.maxSelections)
                  }
                  aria-invalid={Boolean(errors.maxSelections)}
                  aria-describedby={
                    errors.maxSelections ? errorId("max-selections") : undefined
                  }
                  onChange={(event) => {
                    onUpdateItem({
                      ...item,
                      config: setOptionalProp(
                        item.config,
                        "maxSelections",
                        parseOptionalInt(event.target.value),
                      ),
                    });
                  }}
                />
                {errors.maxSelections && (
                  <p
                    id={errorId("max-selections")}
                    className={styles.errorText}
                  >
                    {errors.maxSelections}
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {item.type === "checkbox" && (
        <section className={styles.section} aria-label="Checkbox settings">
          <h3 className={styles.sectionTitle}>Checkbox</h3>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={fieldId("checkbox-label")}>
              Checkbox text
            </label>
            <input
              id={fieldId("checkbox-label")}
              type="text"
              className={styles.input}
              placeholder="I agree"
              value={item.config.checkboxLabel ?? ""}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "checkboxLabel",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
          </div>

          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              className={styles.checkbox}
              checked={Boolean(item.config.defaultChecked)}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "defaultChecked",
                    event.target.checked ? true : undefined,
                  ),
                });
              }}
            />
            <span>Checked by default</span>
          </label>
        </section>
      )}

      {item.type === "date" && (
        <section className={styles.section} aria-label="Date limits">
          <h3 className={styles.sectionTitle}>Date range</h3>

          <div className={styles.twoCol}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("min-date")}>
                Earliest date
              </label>
              <input
                id={fieldId("min-date")}
                type="date"
                className={styles.input}
                value={item.config.minDate ?? ""}
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    config: setOptionalProp(
                      item.config,
                      "minDate",
                      parseOptionalText(event.target.value),
                    ),
                  });
                }}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("max-date")}>
                Latest date
              </label>
              <input
                id={fieldId("max-date")}
                type="date"
                className={styles.input}
                value={item.config.maxDate ?? ""}
                aria-invalid={Boolean(errors.maxDate)}
                aria-describedby={
                  errors.maxDate ? errorId("max-date") : undefined
                }
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    config: setOptionalProp(
                      item.config,
                      "maxDate",
                      parseOptionalText(event.target.value),
                    ),
                  });
                }}
              />
              {errors.maxDate && (
                <p id={errorId("max-date")} className={styles.errorText}>
                  {errors.maxDate}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {item.type === "time" && (
        <section className={styles.section} aria-label="Time limits">
          <h3 className={styles.sectionTitle}>Time range</h3>

          <div className={styles.twoCol}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("min-time")}>
                Earliest time
              </label>
              <input
                id={fieldId("min-time")}
                type="time"
                className={styles.input}
                value={item.config.minTime ?? ""}
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    config: setOptionalProp(
                      item.config,
                      "minTime",
                      parseOptionalText(event.target.value),
                    ),
                  });
                }}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("max-time")}>
                Latest time
              </label>
              <input
                id={fieldId("max-time")}
                type="time"
                className={styles.input}
                value={item.config.maxTime ?? ""}
                aria-invalid={Boolean(errors.maxTime)}
                aria-describedby={
                  errors.maxTime ? errorId("max-time") : undefined
                }
                onChange={(event) => {
                  onUpdateItem({
                    ...item,
                    config: setOptionalProp(
                      item.config,
                      "maxTime",
                      parseOptionalText(event.target.value),
                    ),
                  });
                }}
              />
              {errors.maxTime && (
                <p id={errorId("max-time")} className={styles.errorText}>
                  {errors.maxTime}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {item.type === "file" && (
        <section className={styles.section} aria-label="Upload settings">
          <div className={styles.sectionRow}>
            <h3 className={styles.sectionTitle}>Upload settings</h3>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => {
                onUpdateItem({
                  ...item,
                  config: {
                    allowedMimeTypes: [...uploadDefaults.allowedMimeTypes],
                    maxFileSizeBytes: uploadDefaults.maxFileSizeBytes,
                    maxFiles: uploadDefaults.maxFilesPerField,
                  },
                });
              }}
            >
              Reset defaults
            </button>
          </div>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Allowed file types</legend>
            <div className={styles.mimeGrid}>
              {SUPPORTED_UPLOAD_FILE_TYPES.map((fileType) => {
                const checked = item.config.allowedMimeTypes.includes(
                  fileType.mimeType,
                );
                return (
                  <label key={fileType.mimeType} className={styles.mimeCard}>
                    <input
                      type="checkbox"
                      className={styles.checkbox}
                      checked={checked}
                      onChange={() => {
                        onUpdateItem({
                          ...item,
                          config: {
                            ...item.config,
                            allowedMimeTypes: toggleMimeType(
                              item.config.allowedMimeTypes,
                              fileType.mimeType,
                            ),
                          },
                        });
                      }}
                    />
                    <span className={styles.mimeName}>{fileType.label}</span>
                    <span className={styles.mimeExt}>
                      {fileType.description}
                    </span>
                  </label>
                );
              })}
            </div>
            {errors.allowedMimeTypes && (
              <p className={styles.errorText}>{errors.allowedMimeTypes}</p>
            )}
          </fieldset>

          <div className={styles.twoCol}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("max-size-mb")}>
                Max size (MB)
              </label>
              <input
                id={fieldId("max-size-mb")}
                type="number"
                min={1}
                step={1}
                className={styles.input}
                value={
                  item.config.maxFileSizeBytes > 0
                    ? String(bytesToMegabytes(item.config.maxFileSizeBytes))
                    : ""
                }
                aria-invalid={Boolean(errors.maxFileSizeBytes)}
                aria-describedby={
                  errors.maxFileSizeBytes ? errorId("max-size-mb") : undefined
                }
                onChange={(event) => {
                  const mb = parseOptionalNumber(event.target.value);
                  onUpdateItem({
                    ...item,
                    config: {
                      ...item.config,
                      maxFileSizeBytes:
                        mb === undefined ? 0 : megabytesToBytes(mb),
                    },
                  });
                }}
              />
              {errors.maxFileSizeBytes && (
                <p id={errorId("max-size-mb")} className={styles.errorText}>
                  {errors.maxFileSizeBytes}
                </p>
              )}
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor={fieldId("max-files")}>
                Max files
              </label>
              <input
                id={fieldId("max-files")}
                type="number"
                min={1}
                step={1}
                className={styles.input}
                value={
                  item.config.maxFiles > 0 ? String(item.config.maxFiles) : ""
                }
                aria-invalid={Boolean(errors.maxFiles)}
                aria-describedby={
                  errors.maxFiles ? errorId("max-files") : undefined
                }
                onChange={(event) => {
                  const count = parseOptionalInt(event.target.value);
                  onUpdateItem({
                    ...item,
                    config: {
                      ...item.config,
                      maxFiles: count ?? 0,
                    },
                  });
                }}
              />
              {errors.maxFiles && (
                <p id={errorId("max-files")} className={styles.errorText}>
                  {errors.maxFiles}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {item.type === "section" && (
        <section className={styles.section} aria-label="Section settings">
          <h3 className={styles.sectionTitle}>Section</h3>

          <div className={styles.field}>
            <label
              className={styles.label}
              htmlFor={fieldId("section-description")}
            >
              Description
            </label>
            <textarea
              id={fieldId("section-description")}
              className={styles.textarea}
              rows={3}
              placeholder="Optional subtitle shown under the section heading"
              value={item.config.description ?? ""}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "description",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
          </div>
        </section>
      )}

      {item.type === "page_break" && (
        <section className={styles.section} aria-label="Page break settings">
          <h3 className={styles.sectionTitle}>Navigation buttons</h3>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={fieldId("next-label")}>
              Next button label
            </label>
            <input
              id={fieldId("next-label")}
              type="text"
              className={styles.input}
              placeholder="Next"
              value={item.config.nextButtonLabel ?? ""}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "nextButtonLabel",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={fieldId("prev-label")}>
              Previous button label
            </label>
            <input
              id={fieldId("prev-label")}
              type="text"
              className={styles.input}
              placeholder="Back"
              value={item.config.previousButtonLabel ?? ""}
              onChange={(event) => {
                onUpdateItem({
                  ...item,
                  config: setOptionalProp(
                    item.config,
                    "previousButtonLabel",
                    parseOptionalText(event.target.value),
                  ),
                });
              }}
            />
          </div>
        </section>
      )}

      <details className={styles.advanced}>
        <summary className={styles.advancedSummary}>
          <span>Advanced</span>
          {errors.key && <span className={styles.warningBadge}>Issue</span>}
        </summary>
        <div className={styles.advancedBody}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor={fieldId("export-key")}>
              Export key
            </label>
            <input
              id={fieldId("export-key")}
              type="text"
              className={classNames(styles.input, styles.monoInput)}
              value={item.key}
              aria-invalid={Boolean(errors.key)}
              aria-describedby={errors.key ? errorId("export-key") : undefined}
              onChange={(event) => {
                onUpdateItem({ ...item, key: event.target.value });
              }}
            />
            {errors.key ? (
              <p id={errorId("export-key")} className={styles.errorText}>
                {errors.key}
              </p>
            ) : (
              <span className={styles.hint}>
                Stable column key used in CSV exports. Letters, numbers, and
                underscores only.
              </span>
            )}
          </div>
        </div>
      </details>
    </div>
  );
}

export default function FieldEditor({
  item,
  allItems,
  uploadDefaults = DEFAULT_UPLOAD_DEFAULTS,
  onUpdateItem,
}: FieldEditorProps) {
  if (!item) {
    return (
      <div className={styles.emptyState}>
        <h2 className={styles.heading}>Field inspector</h2>
        <p className={styles.hint}>
          Select a field on the canvas to edit its label, validation, options,
          or upload settings.
        </p>
      </div>
    );
  }

  return (
    <FieldEditorForm
      key={item.id}
      item={item}
      allItems={allItems}
      uploadDefaults={uploadDefaults}
      onUpdateItem={onUpdateItem}
    />
  );
}
