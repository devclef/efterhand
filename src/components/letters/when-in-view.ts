// Tells once when an element comes into view. No React, so it is easy to test.

/** Starts just before the edge of the window, so a slow scroll shows no gap. */
const MARGIN = "100px 0px";

/**
 * Calls `onSeen` once, when `target` first comes into view, and then stops
 * watching. Without IntersectionObserver it calls `onSeen` straight away.
 * Returns a function that stops watching.
 */
export function whenInView(
  target: Element,
  onSeen: () => void,
  Observer: typeof IntersectionObserver | undefined = globalThis.IntersectionObserver,
): () => void {
  if (Observer === undefined) {
    onSeen();
    return () => {};
  }
  const observer = new Observer(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      onSeen();
    },
    { rootMargin: MARGIN },
  );
  observer.observe(target);
  return () => observer.disconnect();
}
