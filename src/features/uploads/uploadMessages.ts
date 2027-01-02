import type { FileFieldItem } from "../forms/shared/types";
import { fileLimits, fileTypeNames, formatBytes } from "./fileRules.ts";

/** Problems that sending the same file again cannot solve. */
const FINAL_ERRORS: ReadonlySet<string> = new Set([
  "FILE_EMPTY",
  "FILE_TOO_LARGE",
  "FILE_TYPE_NOT_ALLOWED",
  "TOO_MANY_FILES",
  "FORM_CLOSED",
  "FORM_FULL",
  "FORM_NOT_FOUND",
  "FORM_NOT_OPEN",
  "INVALID_REQUEST",
  "VERSION_NOT_FOUND",
]);

export function canRetry(error: string): boolean {
  return !FINAL_ERRORS.has(error);
}

/** What a respondent reads for each code in the contract, section 6. */
export function uploadMessage(error: string, question: FileFieldItem): string {
  const limits = fileLimits(question.config);
  switch (error) {
    case "FILE_EMPTY":
      return "This file is empty. Choose another one.";
    case "FILE_TOO_LARGE":
      return `This file is larger than ${formatBytes(limits.maxFileSizeBytes)}. Choose a smaller one.`;
    case "FILE_TYPE_NOT_ALLOWED":
      return `This type of file is not accepted. Choose a ${fileTypeNames(limits.allowedMimeTypes)} file.`;
    case "TOO_MANY_FILES":
      return limits.maxFiles === 1
        ? "You can add only 1 file here."
        : `You can add only ${String(limits.maxFiles)} files here.`;
    case "FILE_MISMATCH":
      return "The file changed while it was being uploaded. Try again.";
    case "UPLOAD_EXPIRED":
    case "UPLOAD_NOT_FOUND":
      return "This file is no longer stored. Add it again.";
    case "STORAGE_FULL":
      return question.required
        ? "We cannot take new files right now. Your answers are still saved, so you can come back and try again later."
        : "We cannot take new files right now. Your answers are still saved. Try again later, or send the form without this file.";
    case "FORM_CLOSED":
      return "This form has closed.";
    case "FORM_FULL":
      return "This form has no places left.";
    case "FORM_NOT_OPEN":
      return "This form is not open yet.";
    case "FORM_NOT_FOUND":
      return "This form is no longer available.";
    case "INVALID_REQUEST":
    case "VERSION_NOT_FOUND":
      return "Something went wrong. Reload the page and add the file again. Your other answers are saved.";
    default:
      return "The upload was interrupted. Try again.";
  }
}
