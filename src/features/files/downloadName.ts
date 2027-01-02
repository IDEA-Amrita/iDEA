import { extensionsOf } from "../uploads/fileRules.ts";

const MAX_NAME_LENGTH = 150;

/** Characters that a computer refuses, or that hide what a name says. */
const UNSAFE = /[\p{Cc}\p{Cf}<>:"/\\|?*]+/gu;

function clean(text: string): string {
  return text.replace(UNSAFE, " ").replace(/\s+/g, " ").trim();
}

/**
 * The name an admin's computer saves a file under, such as
 * "Recruitment 2027 - 1a2b3c4d - Resume.pdf".
 *
 * Respondents choose the original name, so it is cleaned, and its extension
 * always matches the accepted type. "Resume.pdf.exe" is saved as
 * "Resume.pdf.pdf".
 */
export function downloadName(
  labels: readonly string[],
  file: { readonly fileName: string; readonly mimeType: string },
): string {
  const dot = file.fileName.lastIndexOf(".");
  const stem = dot > 0 ? file.fileName.slice(0, dot) : file.fileName;
  const given =
    dot > 0 ? clean(file.fileName.slice(dot + 1)).toLowerCase() : "";
  const allowed = extensionsOf(file.mimeType);
  const extension =
    allowed.length === 0 || allowed.includes(given) ? given : allowed[0];

  const name = [...labels, stem]
    .map(clean)
    .filter(Boolean)
    .join(" - ")
    .slice(0, MAX_NAME_LENGTH)
    .replace(/^[. ]+|[. ]+$/g, "");
  return [name || "file", extension].filter(Boolean).join(".");
}
