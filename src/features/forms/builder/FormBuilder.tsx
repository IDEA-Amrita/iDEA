import { useCallback, useMemo, useState, type ReactNode } from "react";
import {
  isQuestionFieldItem,
  type FormDefinition,
  type FormItem,
  type FormItemType,
} from "../shared/types";
import BuilderCanvas from "./BuilderCanvas";
import FieldPalette from "./FieldPalette";
import {
  createDefaultItem,
  deleteItem,
  duplicateItem,
  getItemTypeMeta,
  insertItem,
  moveItem,
} from "./itemFactory";
import styles from "./FormBuilder.module.css";

export interface FormBuilderProps {
  initialDefinition: FormDefinition;
  /** Called whenever the draft definition changes in the builder. */
  onChange?: (definition: FormDefinition) => void;
  /** Optional custom right-panel editor (used by Day 2's FieldEditor). */
  renderInspector?: (context: {
    selectedItem: FormItem | null;
    onUpdateItem: (updated: FormItem) => void;
  }) => ReactNode;
  /** Optional top-bar action slot (Settings, Preview, Publish on Days 3–4). */
  toolbarActions?: ReactNode;
}

const STATUS_LABELS: Record<FormDefinition["settings"]["status"], string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  published: "Published",
  closed: "Closed",
};

export default function FormBuilder({
  initialDefinition,
  onChange,
  renderInspector,
  toolbarActions,
}: FormBuilderProps) {
  const [definition, setDefinition] =
    useState<FormDefinition>(initialDefinition);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(
    () => initialDefinition.items[0]?.id ?? null,
  );

  const commitItems = useCallback(
    (nextItems: readonly FormItem[], nextSelectedId: string | null) => {
      setDefinition((prev) => {
        const updated: FormDefinition = {
          ...prev,
          items: nextItems,
          hasUnpublishedChanges: prev.publishedVersion !== null,
        };
        onChange?.(updated);
        return updated;
      });
      setSelectedItemId(nextSelectedId);
    },
    [onChange],
  );

  const handleAddItem = useCallback(
    (type: FormItemType) => {
      const created = createDefaultItem(
        type,
        definition.items,
        definition.settings.uploadDefaults,
      );
      const nextItems = insertItem(definition.items, created, selectedItemId);
      commitItems(nextItems, created.id);
    },
    [
      commitItems,
      definition.items,
      definition.settings.uploadDefaults,
      selectedItemId,
    ],
  );

  const handleDuplicate = useCallback(
    (itemId: string) => {
      const result = duplicateItem(definition.items, itemId);
      if (!result) return;
      commitItems(result.items, result.duplicatedId);
    },
    [commitItems, definition.items],
  );

  const handleDelete = useCallback(
    (itemId: string) => {
      const result = deleteItem(definition.items, itemId, selectedItemId);
      commitItems(result.items, result.nextSelectedId);
    },
    [commitItems, definition.items, selectedItemId],
  );

  const handleMove = useCallback(
    (itemId: string, direction: "up" | "down") => {
      const nextItems = moveItem(definition.items, itemId, direction);
      commitItems(nextItems, selectedItemId);
    },
    [commitItems, definition.items, selectedItemId],
  );

  const handleUpdateItem = useCallback(
    (updatedItem: FormItem) => {
      const nextItems = definition.items.map((item) =>
        item.id === updatedItem.id ? updatedItem : item,
      );
      commitItems(nextItems, selectedItemId);
    },
    [commitItems, definition.items, selectedItemId],
  );

  const selectedItem = useMemo(
    () => definition.items.find((item) => item.id === selectedItemId) ?? null,
    [definition.items, selectedItemId],
  );

  const questionCount = useMemo(
    () => definition.items.filter(isQuestionFieldItem).length,
    [definition.items],
  );

  return (
    <div className={styles.builder}>
      <header className={styles.topBar}>
        <div className={styles.meta}>
          <span
            className={styles.statusPill}
            data-status={definition.settings.status}
          >
            {STATUS_LABELS[definition.settings.status]}
          </span>
          <span className={styles.metaText}>
            /{definition.settings.slug} · {String(questionCount)}{" "}
            {questionCount === 1 ? "question" : "questions"} · rev{" "}
            {String(definition.revision)}
          </span>
          {definition.hasUnpublishedChanges && (
            <span className={styles.unpublishedPill}>Unpublished changes</span>
          )}
        </div>
        {toolbarActions && (
          <div className={styles.toolbarActions}>{toolbarActions}</div>
        )}
      </header>

      <div className={styles.workspace}>
        <FieldPalette onAddItem={handleAddItem} />

        <BuilderCanvas
          title={definition.title}
          description={definition.description}
          items={definition.items}
          selectedItemId={selectedItemId}
          onSelectItem={setSelectedItemId}
          onAddItem={handleAddItem}
          onMoveUp={(id) => {
            handleMove(id, "up");
          }}
          onMoveDown={(id) => {
            handleMove(id, "down");
          }}
          onDuplicate={handleDuplicate}
          onDelete={handleDelete}
        />

        <aside className={styles.inspector} aria-label="Field inspector">
          {renderInspector ? (
            renderInspector({
              selectedItem,
              onUpdateItem: handleUpdateItem,
            })
          ) : selectedItem ? (
            <div className={styles.inspectorBody}>
              <h2 className={styles.inspectorHeading}>Selected field</h2>
              <dl className={styles.summaryList}>
                <div>
                  <dt>Label</dt>
                  <dd>{selectedItem.label}</dd>
                </div>
                <div>
                  <dt>Type</dt>
                  <dd>{getItemTypeMeta(selectedItem.type).label}</dd>
                </div>
                <div>
                  <dt>Export key</dt>
                  <dd className={styles.mono}>{selectedItem.key}</dd>
                </div>
                {isQuestionFieldItem(selectedItem) && (
                  <>
                    <div>
                      <dt>Required</dt>
                      <dd>{selectedItem.required ? "Yes" : "No"}</dd>
                    </div>
                    <div>
                      <dt>Browser autosave</dt>
                      <dd>
                        {selectedItem.excludeFromSavedProgress
                          ? "Excluded (Don't save in browser)"
                          : "Enabled"}
                      </dd>
                    </div>
                  </>
                )}
              </dl>
            </div>
          ) : (
            <div className={styles.inspectorEmpty}>
              <h2 className={styles.inspectorHeading}>Field inspector</h2>
              <p className={styles.inspectorHint}>
                Select a field on the canvas to inspect or edit its settings.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
