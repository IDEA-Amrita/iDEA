import type { FormItemType } from "../shared/types";
import { PALETTE_GROUPS } from "./itemFactory";
import styles from "./FieldPalette.module.css";

interface FieldPaletteProps {
  onAddItem: (type: FormItemType) => void;
}

export default function FieldPalette({ onAddItem }: FieldPaletteProps) {
  return (
    <aside className={styles.palette} aria-label="Field palette">
      <div className={styles.header}>
        <h2 className={styles.heading}>Add fields</h2>
        <p className={styles.subtitle}>Click a field to insert it</p>
      </div>
      <div className={styles.groups}>
        {PALETTE_GROUPS.map((group) => (
          <section
            key={group.id}
            className={styles.group}
            aria-labelledby={`palette-group-${group.id}`}
          >
            <h3
              id={`palette-group-${group.id}`}
              className={styles.groupHeading}
            >
              {group.label}
            </h3>
            <ul className={styles.list}>
              {group.items.map((item) => (
                <li key={item.type}>
                  <button
                    type="button"
                    className={styles.button}
                    onClick={() => {
                      onAddItem(item.type);
                    }}
                  >
                    <span className={styles.itemLabel}>{item.label}</span>
                    <span className={styles.itemHint}>{item.shortHint}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
}
