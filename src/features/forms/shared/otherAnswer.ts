/**
 * "Other" answers of choice questions. The typed text is stored in the same
 * answer as the options, as `other:` followed by the text. Option IDs never
 * start with `other:`.
 */

const PREFIX = "other:";

export function isOtherAnswer(answer: string): boolean {
  return answer.startsWith(PREFIX);
}

export function toOtherAnswer(text: string): string {
  return PREFIX + text;
}

/** The typed text, without the prefix. */
export function otherText(answer: string): string {
  return answer.slice(PREFIX.length);
}
