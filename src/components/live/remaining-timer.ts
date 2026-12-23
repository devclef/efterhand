// Keeps a displayed time left up to date. Display only: nothing here decides
// whether a letter may open.

import { nextRemainingUpdateMs } from "./format";

/**
 * Calls `onUpdate` now, then again each time the written time left is due to
 * change (`nextRemainingUpdateMs`), and a last time once the opening time is
 * reached. `readRemainingMs` reads the clock afresh for every step, so a late
 * timer, as in a background tab, never makes the time left drift.
 *
 * Starts no timer when the opening time has passed or the time left is not a
 * number. Returns a function that stops the updates.
 */
export function startRemainingTimer(
  readRemainingMs: () => number,
  onUpdate: () => void,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const update = () => {
    // Read before `onUpdate` reads the clock itself. If the opening time falls
    // between the two reads, one more update follows and none is missed.
    const remainingMs = readRemainingMs();
    onUpdate();
    // False for NaN too.
    if (remainingMs > 0) timer = setTimeout(update, nextRemainingUpdateMs(remainingMs));
  };
  update();
  return () => clearTimeout(timer);
}
