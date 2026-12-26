// Asking before the writer leaves a letter that is not sealed (spec 22,
// Requirement 4.7). No React here: the window and its history come in as
// arguments, so tests use fakes. The hook is `use-leaving.ts`.
//
// The browser's own back cannot be stopped, so while something is typed there
// is one extra history entry on the same address. Back lands on the entry
// under it, the page stays, and the writer can be asked.

export const HOME = "/";

/** Marks the extra entry. A plain flag: nothing typed goes into history. */
export const EXTRA_ENTRY = "efterhandWriting";

export type HistoryLike = Pick<
  History,
  "state" | "length" | "pushState" | "back" | "forward" | "go"
>;

export interface PageLike
  extends Pick<EventTarget, "addEventListener" | "removeEventListener"> {
  readonly history: HistoryLike;
  readonly location: Pick<Location, "href">;
}

export interface RouterLike {
  push(href: string): void;
  replace(href: string): void;
}

/** Where the writer was heading when they were asked. */
export type Heading = "home" | "back";

/** Whether the page is on the extra entry. A reload or a new mount keeps it. */
export function onExtraEntry(history: Pick<HistoryLike, "state">): boolean {
  const state = history.state as Record<string, unknown> | null;
  return state?.[EXTRA_ENTRY] === true;
}

/** Adds the extra entry, unless the page is on it already. */
function holdEntry(history: HistoryLike): void {
  if (onExtraEntry(history)) return;
  // Next's own fields come along: without them it reloads the page on Back.
  const state = history.state as Record<string, unknown> | null;
  history.pushState({ ...state, [EXTRA_ENTRY]: true }, "");
}

/**
 * Watches the browser's back. While `typed`, it calls `ask` and returns to the
 * extra entry. Otherwise an extra entry left from before is passed over, so
 * one press of Back still leaves. Returns the way to stop.
 */
export function watchBack(page: PageLike, typed: boolean, ask: () => void): () => void {
  const { history } = page;
  if (typed) holdEntry(history);
  const { href } = page.location;
  let onExtra = onExtraEntry(history);

  const listener = () => {
    const wasOnExtra = onExtra;
    onExtra = onExtraEntry(history);
    // Only a step from the extra entry to the one under it is a way out.
    if (!wasOnExtra || onExtra || page.location.href !== href) return;
    if (!typed) {
      history.back();
      return;
    }
    // Forward, not a new entry: it keeps the scroll position, and a browser
    // may skip entries that were added without a press.
    history.forward();
    ask();
  };
  page.addEventListener("popstate", listener);
  return () => page.removeEventListener("popstate", listener);
}

/** Goes to a page of this site. The extra entry is replaced, so Back does not stop on it later. */
export function goTo(href: string, history: Pick<HistoryLike, "state">, router: RouterLike): void {
  if (onExtraEntry(history)) router.replace(href);
  else router.push(href);
}

export function goHome(history: Pick<HistoryLike, "state">, router: RouterLike): void {
  goTo(HOME, history, router);
}

/** Goes where the writer was heading, from the extra entry. */
export function goOn(heading: Heading, history: HistoryLike, router: RouterLike): void {
  // Two entries are the letter's own, so there is no page before them and
  // going back would do nothing.
  if (heading === "back" && history.length > 2) history.go(-2);
  else goHome(history, router);
}

/** Calls `restored` when the browser shows this page again as it was left. */
export function watchRestored(
  page: Pick<PageLike, "addEventListener" | "removeEventListener">,
  restored: () => void,
): () => void {
  const listener = (event: Event) => {
    if ((event as PageTransitionEvent).persisted) restored();
  };
  page.addEventListener("pageshow", listener);
  return () => page.removeEventListener("pageshow", listener);
}

export interface PressLike {
  readonly button: number;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  preventDefault(): void;
}

/**
 * A press on a link that leaves, such as the wordmark. One that opens a new
 * tab or window, or downloads, is left to the browser: this page stays.
 */
export function pressWordmark(event: PressLike, leave: () => void): void {
  const { button, altKey, ctrlKey, metaKey, shiftKey } = event;
  if (button !== 0 || altKey || ctrlKey || metaKey || shiftKey) return;
  event.preventDefault();
  leave();
}

export interface LinksPageLike
  extends Pick<EventTarget, "addEventListener" | "removeEventListener"> {
  readonly location: Pick<Location, "origin" | "assign">;
}

/**
 * Watches the links of a step in the old look, which know nothing of the
 * letter. The Top_Bar's wordmark asks as the new one does. Any other link of
 * this site becomes a full page load, so the leave guard makes the browser ask.
 * It runs in the capture phase, before `next/link` moves without a question.
 */
export function watchLinks(page: LinksPageLike, leaveForHome: () => void): () => void {
  const listener = (event: Event) => {
    const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]");
    if (!link || link.origin !== page.location.origin || link.target === "_blank") return;
    const go = link.hasAttribute("data-wordmark")
      ? leaveForHome
      : () => page.location.assign(link.href);
    pressWordmark(event as MouseEvent, go);
  };
  page.addEventListener("click", listener, true);
  return () => page.removeEventListener("click", listener, true);
}
