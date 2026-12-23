/**
 * The leave-page guard for /seal: the browser asks before a reload, a closed
 * tab or a full page load throws away writing that is not sealed yet.
 *
 * The browser writes the prompt itself, so there is no copy here. Nothing is
 * saved. `beforeunload` does not fire for in-app `next/link` navigation.
 */

import { useEffect } from "react";

import { DEFAULT_QUESTION, type WriteDraft } from "../write-draft";

type GuardTarget = Pick<EventTarget, "addEventListener" | "removeEventListener">;

function askBeforeLeaving(event: Event): void {
  event.preventDefault();
  // Some browsers still need returnValue set to a truthy value.
  (event as BeforeUnloadEvent).returnValue = true;
}

/** Asks before the page unloads, until the returned function is called. */
export function installLeaveGuard(target: GuardTarget): () => void {
  // One listener per install, so removing one guard never removes another.
  const listener = (event: Event) => askBeforeLeaving(event);
  target.addEventListener("beforeunload", listener);
  return () => target.removeEventListener("beforeunload", listener);
}

/** Keeps the guard on `window` only while `active` is true. */
export function useLeaveGuard(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    return installLeaveGuard(window);
  }, [active]);
}

/**
 * Whether the draft holds something the author wrote. Chosen figures, the date
 * and the backup choice alone are not writing, and neither is the question a
 * new letter starts with.
 */
export function hasUnsavedWriting(draft: WriteDraft): boolean {
  const written = (text: string) => text.trim() !== "";
  return (
    written(draft.text) ||
    draft.answers.some(written) ||
    draft.selfReported.some((row) => Object.values(row).some(written)) ||
    draft.questions.some((q) => written(q) && q.trim() !== DEFAULT_QUESTION)
  );
}
