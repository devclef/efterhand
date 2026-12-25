// Focus on a change of screen on the letter page (spec 22, WCAG 2.4.3).
//
// When Still sealed, Unlock or an error replaces another screen during one visit
// (the countdown reaches zero and Unlock follows, a key fails, or "Try again"
// brings a screen back), the old screen's controls are gone and focus would fall to the page.
// The new screen's heading takes focus instead, without scrolling. The first
// screen of a visit takes no focus: the reader starts at the top as usual.

import { useEffect, useRef, useState } from "react";

/** The screens of the letter page that wait for the reader. */
export type OpeningScreen = "waiting" | "unlock" | "load-failed" | "error";

/**
 * Whether a screen that is mounting now should focus its heading. True when
 * another screen was already shown during this visit, so this one replaces it.
 * A status line between them ("One moment") does not count as a screen.
 */
export function focusOnArrival(previous: OpeningScreen | null): boolean {
  return previous !== null;
}

/** Something that can take focus, such as a heading with tabIndex={-1}. */
export interface Focusable {
  focus(options?: FocusOptions): void;
}

/** Moves focus to `target` without scrolling the page. */
export function focusHeading(target: Focusable | null): void {
  target?.focus({ preventScroll: true });
}

/**
 * A ref for the screen's heading. When `onMount` is true as the screen mounts,
 * the heading takes focus once. Later changes to `onMount` do nothing.
 */
export function useHeadingFocus<T extends HTMLElement>(onMount: boolean) {
  const heading = useRef<T>(null);
  const [atMount] = useState(onMount);
  useEffect(() => {
    if (atMount) focusHeading(heading.current);
  }, [atMount]);
  return heading;
}
