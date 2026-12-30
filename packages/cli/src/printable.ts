// Text from eBill, made printable before the CLI shows it: no control characters, so an answer can never drive the terminal.
import type { CheckFailure } from "./developer-api.ts";

export const isControl = (character: string): boolean => {
  const code = character.codePointAt(0) ?? 0;
  return code < 0x20 || (code >= 0x7f && code <= 0x9f);
};

export const plain = (text: string): string => Array.from(text, (character) => (isControl(character) ? " " : character)).join("");

/** Each failure (or warning) as the CLI lists it: where, which check, and why. */
export function formatCheckFailures(failures: readonly CheckFailure[]): string {
  return failures.map((failure) => `  ${plain(failure.path)}  (${plain(failure.check)})\n    ${plain(failure.reason)}\n`).join("");
}
