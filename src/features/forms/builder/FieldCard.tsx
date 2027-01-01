import {
  isChoiceFieldItem,
  isQuestionFieldItem,
  type FormItem,
} from "../shared/types";
import classNames from "../../../utils/classNames";
import { getItemTypeMeta } from "./itemFactory";
import styles from "./FieldCard.module.css";

interface FieldCardProps {
  item: FormItem;
  index: number;
  total: number;
  selected: boolean;
  onSelect: (itemId: string) => void;
  onMoveUp: (itemId: string) => void;
  onMoveDown: (itemId: string) => void;
  onDuplicate: (itemId: string) => void;
  onDelete: (itemId: string) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${Number.isInteger(mb) ? String(mb) : mb.toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${String(Math.round(bytes / 1024))} KB`;
  }
  return `${String(bytes)} B`;
}

function renderPreview(item: FormItem) {
  if (item.type === "section") {
    return (
      <div className={styles.sectionPreview}>
        {item.config.description ? (
          <p className={styles.previewMuted}>{item.config.description}</p>
        ) : (
          <p className={styles.previewMuted}>Section divider</p>
        )}
      </div>
    );
  }

  if (item.type === "page_break") {
    return (
      <div className={styles.pageBreakPreview} aria-hidden="true">
        <span className={styles.pageBreakLine} />
        <span className={styles.pageBreakLabel}>Page break</span>
        <span className={styles.pageBreakLine} />
      </div>
    );
  }

  if (isChoiceFieldItem(item)) {
    const visibleOptions = item.options.slice(0, 4);
    const hiddenCount = item.options.length - visibleOptions.length;
    return (
      <div className={styles.optionList}>
        {visibleOptions.length === 0 ? (
          <span className={styles.warningHint}>No options configured yet</span>
        ) : (
          visibleOptions.map((option) => (
            <span key={option.id} className={styles.optionPill}>
              {option.label}
            </span>
          ))
        )}
        {hiddenCount > 0 && (
          <span className={styles.previewMuted}>
            +{String(hiddenCount)} more
          </span>
        )}
        {item.config.allowOther && (
          <span className={styles.optionPillMuted}>Other…</span>
        )}
      </div>
    );
  }

  if (item.type === "rating") {
    const values: number[] = [];
    const maxPreview = Math.min(item.config.max, item.config.min + 9);
    for (let v = item.config.min; v <= maxPreview; v += 1) {
      values.push(v);
    }
    return (
      <div className={styles.ratingPreview} aria-hidden="true">
        {values.map((val) => (
          <span key={val} className={styles.ratingStep}>
            {val}
          </span>
        ))}
      </div>
    );
  }

  if (item.type === "file") {
    const fileLimitLabel =
      item.config.maxFiles === 1
        ? "1 file"
        : `Up to ${String(item.config.maxFiles)} files`;
    return (
      <div className={styles.filePreview}>
        <span>
          {fileLimitLabel} · max {formatFileSize(item.config.maxFileSizeBytes)}
        </span>
      </div>
    );
  }

  if (item.type === "checkbox") {
    return (
      <div className={styles.checkboxPreview} aria-hidden="true">
        <span className={styles.checkboxBox} />
        <span>{item.config.checkboxLabel ?? "Checkbox"}</span>
      </div>
    );
  }

  if (item.type === "textarea") {
    return (
      <div className={styles.textareaPreview} aria-hidden="true">
        {item.config.placeholder ?? "Long answer text…"}
      </div>
    );
  }

  const placeholder =
    "placeholder" in item.config && item.config.placeholder
      ? item.config.placeholder
      : `${getItemTypeMeta(item.type).label} input…`;

  return (
    <div className={styles.inputPreview} aria-hidden="true">
      {placeholder}
    </div>
  );
}

export default function FieldCard({
  item,
  index,
  total,
  selected,
  onSelect,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onDelete,
}: FieldCardProps) {
  const meta = getItemTypeMeta(item.type);
  const isQuestion = isQuestionFieldItem(item);
  const isFirst = index === 0;
  const isLast = index === total - 1;

  return (
    <article
      className={classNames(
        styles.card,
        selected && styles.cardSelected,
        item.type === "section" && styles.cardSection,
        item.type === "page_break" && styles.cardPageBreak,
      )}
      data-selected={selected ? "true" : undefined}
      data-item-type={item.type}
    >
      <div className={styles.header}>
        <div className={styles.badges}>
          <span className={styles.orderTag}>
            {String(index + 1).padStart(2, "0")}
          </span>
          <span className={styles.typeBadge}>{meta.label}</span>
          {isQuestion && item.required && (
            <span className={styles.requiredBadge}>Required</span>
          )}
          {isQuestion && item.excludeFromSavedProgress && (
            <span className={styles.privacyBadge}>Not saved in browser</span>
          )}
        </div>

        <div
          className={styles.actions}
          role="toolbar"
          aria-label={`Actions for ${item.label}`}
        >
          <button
            type="button"
            className={styles.actionButton}
            disabled={isFirst}
            aria-label={`Move ${item.label} up`}
            title="Move up"
            onClick={() => {
              onMoveUp(item.id);
            }}
          >
            ↑
          </button>
          <button
            type="button"
            className={styles.actionButton}
            disabled={isLast}
            aria-label={`Move ${item.label} down`}
            title="Move down"
            onClick={() => {
              onMoveDown(item.id);
            }}
          >
            ↓
          </button>
          <button
            type="button"
            className={styles.actionButton}
            aria-label={`Duplicate ${item.label}`}
            title="Duplicate"
            onClick={() => {
              onDuplicate(item.id);
            }}
          >
            Duplicate
          </button>
          <button
            type="button"
            className={classNames(styles.actionButton, styles.deleteButton)}
            aria-label={`Delete ${item.label}`}
            title="Delete"
            onClick={() => {
              onDelete(item.id);
            }}
          >
            Delete
          </button>
        </div>
      </div>

      <button
        type="button"
        className={styles.selectArea}
        aria-pressed={selected}
        onClick={() => {
          onSelect(item.id);
        }}
      >
        <div className={styles.titleRow}>
          <span className={styles.label}>{item.label}</span>
          {isQuestion && item.required && (
            <span className={styles.requiredMark} aria-hidden="true">
              *
            </span>
          )}
        </div>
        {item.helpText && <p className={styles.helpText}>{item.helpText}</p>}
        <div className={styles.preview}>{renderPreview(item)}</div>
      </button>
    </article>
  );
}
