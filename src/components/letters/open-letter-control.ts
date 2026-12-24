// What pressing "Open the letter" does, kept apart from React so it can be
// tested without a browser.
//
// It reads the input and either goes to the letter or reports the problem. It
// sends nothing: the page moves with a plain navigation, and a backup key stays
// after `#`, which the browser never sends to the server.

import { parseLetterInput } from "./open-link";

export interface OpenLetterActions {
  /** `window.location.assign` in the browser. */
  navigate: (href: string) => void;
  /** Show the words and move focus to the field. */
  onProblem: () => void;
}

export function submitLetterInput(
  input: string,
  pageOrigin: string,
  { navigate, onProblem }: OpenLetterActions,
): void {
  const result = parseLetterInput(input, pageOrigin);
  if (result.ok) navigate(result.href);
  else onProblem();
}
