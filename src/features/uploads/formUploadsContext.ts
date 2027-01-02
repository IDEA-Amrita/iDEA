import { createContext, useContext } from "react";
import type { UploadEntry, UploadStore } from "./uploadStore";

export interface FormUploads extends Pick<
  UploadStore,
  "add" | "retry" | "remove" | "refuse"
> {
  readonly entries: readonly UploadEntry[];
  /** True while a file is being sent. The form cannot be submitted yet. */
  readonly busy: boolean;
}

export const FormUploadsContext = createContext<FormUploads | null>(null);

/** The uploads of the form around this component. */
export function useFormUploads(): FormUploads {
  const uploads = useContext(FormUploadsContext);
  if (!uploads) {
    throw new Error("useFormUploads needs a FormUploadsProvider around it.");
  }
  return uploads;
}
