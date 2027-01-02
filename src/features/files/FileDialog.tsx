import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "../../components/Button";
import styles from "./FilesPage.module.css";

interface FileDialogProps {
  title: string;
  confirmLabel: string;
  onConfirm: (values: FormData) => void;
  onClose: () => void;
  children: ReactNode;
}

/** Asks before a change. Escape and Cancel both leave everything as it is. */
export default function FileDialog({
  title,
  confirmLabel,
  onConfirm,
  onClose,
  children,
}: FileDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="file-dialog-title"
      onClose={onClose}
    >
      <form
        className={styles.dialogForm}
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm(new FormData(event.currentTarget));
        }}
      >
        <h2 id="file-dialog-title" className={styles.heading}>
          {title}
        </h2>
        {children}
        <div className={styles.dialogActions}>
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            {confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
