import type { FormItem, FormItemType } from "../shared/types";
import FieldCard from "./FieldCard";
import styles from "./BuilderCanvas.module.css";

interface BuilderCanvasProps {
  title: string;
  description: string | null;
  items: readonly FormItem[];
  selectedItemId: string | null;
  onSelectItem: (itemId: string) => void;
  onAddItem: (type: FormItemType) => void;
  onMoveUp: (itemId: string) => void;
  onMoveDown: (itemId: string) => void;
  onDuplicate: (itemId: string) => void;
  onDelete: (itemId: string) => void;
}

const QUICK_START_TYPES: readonly { type: FormItemType; label: string }[] = [
  { type: "text", label: "+ Short text" },
  { type: "select", label: "+ Dropdown" },
  { type: "file", label: "+ File upload" },
  { type: "section", label: "+ Section" },
];

export default function BuilderCanvas({
  title,
  description,
  items,
  selectedItemId,
  onSelectItem,
  onAddItem,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onDelete,
}: BuilderCanvasProps) {
  const ordered = [...items].sort((a, b) => a.order - b.order);

  return (
    <section className={styles.canvas} aria-label="Form canvas">
      <header className={styles.formHeader}>
        <h1 className={styles.formTitle}>{title || "Untitled form"}</h1>
        {description && <p className={styles.formDescription}>{description}</p>}
      </header>

      {ordered.length === 0 ? (
        <div className={styles.emptyState}>
          <p className={styles.emptyHeading}>This form has no fields yet</p>
          <p className={styles.emptyCopy}>
            Pick any field type from the palette on the left, or start quickly
            with one of the common fields below.
          </p>
          <div className={styles.quickStart}>
            {QUICK_START_TYPES.map((entry) => (
              <button
                key={entry.type}
                type="button"
                className={styles.quickButton}
                onClick={() => {
                  onAddItem(entry.type);
                }}
              >
                {entry.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <ol className={styles.list}>
          {ordered.map((item, index) => (
            <li key={item.id}>
              <FieldCard
                item={item}
                index={index}
                total={ordered.length}
                selected={item.id === selectedItemId}
                onSelect={onSelectItem}
                onMoveUp={onMoveUp}
                onMoveDown={onMoveDown}
                onDuplicate={onDuplicate}
                onDelete={onDelete}
              />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
