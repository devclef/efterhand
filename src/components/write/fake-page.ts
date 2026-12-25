// A window with a session history, for the tests of leaving. As in a browser,
// going to another entry happens later (`settle`) and past either end it does
// nothing.

import type { LinksPageLike, PageLike } from "./leaving";

export interface FakeEntry {
  href: string;
  state: unknown;
}

export interface FakePage extends PageLike {
  readonly location: PageLike["location"] & LinksPageLike["location"];
  /** Every full page load the page asked for. */
  readonly loads: string[];
  readonly entries: FakeEntry[];
  /** Every push, as the page made it. */
  readonly pushes: { state: unknown; url: unknown }[];
  /** The listeners still on the window, by event name. */
  readonly listening: string[];
  index(): number;
  /** Runs the moves that wait, and those they cause. */
  settle(): void;
  /** The writer presses the browser's own back. */
  pressBack(): void;
  fire(event: Event): void;
}

/** What Next keeps in an entry. */
export const NEXT_STATE = { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: { tree: ["seal"] } };

const SEAL = "https://letters.test/seal";

/** On `/seal`, with this many pages of other sites or screens before it. */
export function fakePage(before = 1): FakePage {
  const target = new EventTarget();
  const listening: string[] = [];
  const pushes: FakePage["pushes"] = [];
  const moves: number[] = [];
  const loads: string[] = [];
  const entries: FakeEntry[] = Array.from({ length: before }, (_, i) => ({
    href: `https://letters.test/before-${i}`,
    state: { ...NEXT_STATE },
  }));
  entries.push({ href: SEAL, state: { ...NEXT_STATE } });
  let index = before;
  const now = () => entries[index] as FakeEntry;

  const page: FakePage = {
    entries,
    pushes,
    listening,
    loads,
    index: () => index,
    location: {
      get href() {
        return now().href;
      },
      origin: new URL(SEAL).origin,
      assign: (url) => void loads.push(String(url)),
    },
    history: {
      get state() {
        return now().state;
      },
      get length() {
        return entries.length;
      },
      pushState(state: unknown, _unused: string, url?: string | URL | null) {
        pushes.push({ state, url });
        // structuredClone: the browser refuses what it cannot copy.
        entries.splice(index + 1, Infinity, {
          href: url ? new URL(url, now().href).href : now().href,
          state: structuredClone(state),
        });
        index += 1;
      },
      back: () => void moves.push(-1),
      forward: () => void moves.push(1),
      go: (delta = 0) => void moves.push(delta),
    },
    settle() {
      for (let move = moves.shift(); move !== undefined; move = moves.shift()) {
        if (!entries[index + move]) continue;
        index += move;
        target.dispatchEvent(new Event("popstate"));
      }
    },
    pressBack() {
      page.history.back();
      page.settle();
    },
    fire: (event) => void target.dispatchEvent(event),
    addEventListener(type, listener) {
      listening.push(type);
      target.addEventListener(type, listener);
    },
    removeEventListener(type, listener) {
      const at = listening.indexOf(type);
      if (at >= 0) listening.splice(at, 1);
      target.removeEventListener(type, listener);
    },
  };
  return page;
}

/** A plain press on a link, as the page's own click listener gets it. */
export function linkPress(href: string, over: { wordmark?: boolean; target?: string; ctrlKey?: boolean } = {}): Event {
  const link = {
    href,
    origin: new URL(href).origin,
    target: over.target ?? "",
    hasAttribute: (name: string) => name === "data-wordmark" && over.wordmark === true,
  };
  const keys = { button: 0, altKey: false, ctrlKey: over.ctrlKey ?? false, metaKey: false, shiftKey: false };
  const event = Object.assign(new Event("click", { cancelable: true }), keys);
  return Object.defineProperty(event, "target", { value: { closest: () => link } });
}
