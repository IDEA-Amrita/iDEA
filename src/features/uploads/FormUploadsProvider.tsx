import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { FormUploadsContext } from "./formUploadsContext";
import {
  createUploadStore,
  type SavedUploads,
  type UploadEntry,
} from "./uploadStore";

interface FormUploadsProviderProps {
  formId: string;
  /** The version the respondent opened. */
  formVersion: number;
  /** From the saved progress, or null for a new response. */
  saved: SavedUploads | null;
  /** Keep this with the saved progress. Its `sessionId` goes to `submit-form`. */
  onSave: (saved: SavedUploads) => void;
  /** The checked files of a question, as its answer. */
  onAnswer: (questionId: string, uploadIds: readonly string[] | null) => void;
  children: ReactNode;
}

/** The checked files of each question, as one comparable text. */
function toAnswers(entries: readonly UploadEntry[]): Record<string, string> {
  const answers: Record<string, string> = {};
  for (const { questionId, uploadId, status } of entries) {
    if (status !== "done" || !uploadId) continue;
    const others = answers[questionId];
    answers[questionId] = others ? `${others},${uploadId}` : uploadId;
  }
  return answers;
}

/**
 * Keeps the files of a form. It goes around the whole form, so uploads carry
 * on when the respondent moves to another page. Give it a new `key` to start
 * another response.
 */
export default function FormUploadsProvider({
  formId,
  formVersion,
  saved,
  onSave,
  onAnswer,
  children,
}: FormUploadsProviderProps) {
  const [store] = useState(() => createUploadStore(formId, formVersion, saved));
  const state = useSyncExternalStore(store.subscribe, store.getState);

  const lastSaved = useRef(JSON.stringify(store.getState().saved));
  useEffect(() => {
    const text = JSON.stringify(state.saved);
    if (text === lastSaved.current) return;
    lastSaved.current = text;
    onSave(state.saved);
  }, [state.saved, onSave]);

  const lastAnswers = useRef(toAnswers(store.getState().entries));
  useEffect(() => {
    const previous = lastAnswers.current;
    const answers = toAnswers(state.entries);
    lastAnswers.current = answers;
    for (const questionId of Object.keys({ ...previous, ...answers })) {
      if (answers[questionId] !== previous[questionId]) {
        onAnswer(questionId, answers[questionId]?.split(",") ?? null);
      }
    }
  }, [state.entries, onAnswer]);

  const uploads = useMemo(
    () => ({
      entries: state.entries,
      busy: state.entries.some(
        ({ status }) => status === "uploading" || status === "checking",
      ),
      add: store.add,
      retry: store.retry,
      remove: store.remove,
      refuse: store.refuse,
    }),
    [state.entries, store],
  );

  return <FormUploadsContext value={uploads}>{children}</FormUploadsContext>;
}
