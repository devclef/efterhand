/**
 * Where a step of /seal starts when the visitor moves to it: at the top of the
 * page, with focus on its heading. The Letter screen's heading is the name
 * field, so focus goes there. No React here, so it is tested with fakes.
 */

/** Every step but Letter marks its heading with `data-step-heading`. */
export const STEP_START = '[data-step-heading], [name="letter-name"]';

export function startStep(
  root: Pick<ParentNode, "querySelector"> | null,
  page: Pick<Window, "scrollTo">,
): void {
  root?.querySelector<HTMLElement>(STEP_START)?.focus({ preventScroll: true });
  page.scrollTo({ top: 0, behavior: "instant" });
}
