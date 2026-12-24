// What the Letter screen's controls do (spec 22, design.md "Letter"). It has
// no React in it, so it is tested with fakes.

import { letterProblem } from "./letter-rules";

/** Next goes on with a letter that can be sealed. Otherwise it says why not. */
export function pressNext(
  text: string,
  { onNext, onProblem }: { onNext: () => void; onProblem: () => void },
): void {
  if (letterProblem(text) === null) onNext();
  else onProblem();
}

type KeyTarget = Pick<EventTarget, "addEventListener" | "removeEventListener">;

/**
 * Calls `close` on Escape. An Escape that ends an input method's composition
 * belongs to the text being typed. Returns the way to stop.
 */
export function onEscape(target: KeyTarget, close: () => void): () => void {
  const listener = (event: Event) => {
    const { key, isComposing } = event as KeyboardEvent;
    if (key === "Escape" && !isComposing) close();
  };
  target.addEventListener("keydown", listener);
  return () => target.removeEventListener("keydown", listener);
}
