// The hook with a fake window. The repo has no DOM test environment, so
// useState and useEffect are small stand-ins while `mount` runs the hook, and
// React's own the rest of the time.

import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Cleanup = void | (() => void);
interface Slot {
  value?: unknown;
  deps?: readonly unknown[];
  effect?: () => Cleanup;
  cleanup?: Cleanup;
  due?: boolean;
}

const fake = vi.hoisted(() => ({
  slots: null as Slot[] | null,
  at: 0,
  render: () => {},
  router: { push: vi.fn(), replace: vi.fn() },
}));

vi.mock("next/navigation", () => ({ useRouter: () => fake.router }));
vi.mock("react-dom", async (original) => ({
  ...(await original<object>()),
  flushSync: (change: () => void) => change(),
}));
vi.mock("react", async (original) => {
  const actual = await original<typeof ReactModule>();
  const next = (slots: Slot[]) => (slots[fake.at++] ??= {});
  return {
    ...actual,
    useState: (first: unknown) => {
      if (!fake.slots) return actual.useState(first);
      const slot = next(fake.slots);
      if (!("value" in slot)) slot.value = first;
      const set = (value: unknown) => {
        if (Object.is(slot.value, value)) return;
        slot.value = value;
        fake.render();
      };
      return [slot.value, set];
    },
    useEffect: (effect: () => Cleanup, deps: readonly unknown[]) => {
      if (!fake.slots) return actual.useEffect(effect, deps);
      const slot = next(fake.slots);
      slot.due = !slot.deps?.every((dep, i) => Object.is(dep, deps[i]));
      if (slot.due) Object.assign(slot, { effect, deps });
    },
  };
});

import { LeaveDialog } from "@/components/shell/LeaveDialog";
import {
  INITIAL_WRITE_DRAFT,
  emptySelfReportedRow,
  type WriteDraft,
} from "@/components/live/write-draft";

import { fakePage, linkPress, type FakePage } from "./fake-page";
import { hasAnythingTyped } from "./letter-rules";
import { useLeaving, type Leaving } from "./use-leaving";

const SECRET = "Zanzibar";
const EMPTY: Partial<WriteDraft> = {};
const TYPED: Partial<WriteDraft> = { text: SECRET };

let page: FakePage;

/** A component that only runs the hook. */
const Probe = (typed: boolean, oldStep: boolean) => useLeaving(typed, oldStep);

function mount(draft: Partial<WriteDraft>, { strict = false, oldStep = false } = {}) {
  const slots: Slot[] = [];
  let shown = draft;
  let result = undefined as unknown as Leaving;

  function render() {
    fake.slots = slots;
    fake.at = 0;
    result = Probe(hasAnythingTyped({ ...INITIAL_WRITE_DRAFT, ...shown }), oldStep);
    fake.slots = null;
    const due = slots.filter((slot) => slot.due);
    // As React does: every clean-up first, then every effect.
    for (const slot of due) slot.cleanup?.();
    for (const slot of due) {
      slot.due = false;
      slot.cleanup = slot.effect?.();
    }
  }
  const stop = () => {
    for (const slot of slots) slot.cleanup?.();
  };
  fake.render = render;
  render();
  if (strict) {
    stop();
    for (const slot of slots) slot.cleanup = slot.effect?.();
  }

  const pressWordmark = (over: object = {}) => {
    const event = {
      button: 0,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      preventDefault: vi.fn(),
      ...over,
    };
    result.wordmark.onClick?.(event as never);
    return event.preventDefault.mock.calls.length === 1;
  };
  return {
    type(next: Partial<WriteDraft>) {
      shown = next;
      render();
    },
    unmount: stop,
    asks: () => result.dialog.open,
    dialog: () => renderToStaticMarkup(<LeaveDialog {...result.dialog} />),
    keep: () => result.dialog.onKeep(),
    leave: () => result.dialog.onLeave(),
    pressWordmark,
    pressLeave: () => result.action.onClick({} as never),
  };
}

/** Whether a reload or a closed tab would ask. */
function unloadAsks(): boolean {
  const event = new Event("beforeunload", { cancelable: true });
  page.fire(event);
  return event.defaultPrevented;
}

const wentHome = () => [...fake.router.push.mock.calls, ...fake.router.replace.mock.calls];

beforeEach(() => {
  page = fakePage();
  vi.stubGlobal("window", page);
  fake.router.push.mockClear();
  fake.router.replace.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe("with nothing typed", () => {
  it.each(["pressWordmark", "pressLeave"] as const)("%s goes home at once", (exit) => {
    const screen = mount(EMPTY);
    screen[exit]();
    expect(screen.asks()).toBe(false);
    expect(wentHome()).toEqual([["/"]]);
  });

  it("lets Back and a reload through, and adds no entry", () => {
    const screen = mount(EMPTY);
    expect(unloadAsks()).toBe(false);
    page.pressBack();
    expect(page.index()).toBe(0);
    expect(page.pushes).toEqual([]);
    expect(screen.asks()).toBe(false);
  });
});

describe.each<[string, Partial<WriteDraft>]>([
  ["a name", { name: SECRET }],
  ["a letter", TYPED],
  ["an answer", { answers: [SECRET] }],
  ["a question", { questions: [SECRET] }],
  ["an own number", { selfReported: [{ ...emptySelfReportedRow(), name: SECRET }] }],
])("with %s typed", (_, draft) => {
  it.each(["pressWordmark", "pressLeave"] as const)("%s asks, then keeps or leaves", (exit) => {
    const screen = mount(draft);
    screen[exit]();
    expect(screen.asks()).toBe(true);
    screen.keep();
    expect(screen.asks()).toBe(false);
    expect(wentHome()).toEqual([]);
    expect(unloadAsks()).toBe(true);
    screen[exit]();
    screen.leave();
    expect(screen.asks()).toBe(false);
    // Takes the place of the extra entry, so Back from home finds only one.
    expect(fake.router.replace.mock.calls).toEqual([["/"]]);
    expect(fake.router.push).not.toHaveBeenCalled();
  });

  it("Back asks, then keeps or leaves", () => {
    const screen = mount(draft);
    page.pressBack();
    expect(screen.asks()).toBe(true);
    expect(page.index()).toBe(2);
    screen.keep();
    expect(screen.asks()).toBe(false);
    expect(page.index()).toBe(2);
    page.pressBack();
    expect(screen.asks()).toBe(true);
    screen.leave();
    page.settle();
    expect(page.index()).toBe(0);
    expect(screen.asks()).toBe(false);
    expect(page.pushes).toHaveLength(1);
    expect(wentHome()).toEqual([]);
  });

  it("a reload asks", () => {
    mount(draft);
    expect(unloadAsks()).toBe(true);
  });

  it("puts none of it in history or the address", () => {
    const screen = mount(draft);
    page.pressBack();
    screen.keep();
    expect(JSON.stringify([page.entries, page.pushes])).not.toContain(SECRET);
    expect(page.pushes.every(({ url }) => url === undefined)).toBe(true);
  });
});

describe("the dialog", () => {
  it("has the exact words, with the filled button first", () => {
    const screen = mount(TYPED);
    expect(screen.dialog()).toMatch(/^<dialog class="[^"]*"><\/dialog>$/);
    screen.pressLeave();
    const html = screen.dialog();
    expect(html.replace(/<[^>]*>/g, "|").split("|").filter(Boolean)).toEqual([
      "Leave without sealing?",
      "What you wrote is not saved anywhere.",
      "Keep writing",
      "Leave",
    ]);
    expect(html).toMatch(/<button[^>]*data-primary=""[^>]*>Keep writing</);
  });

  it("goes to the last place the writer was heading", () => {
    const screen = mount(TYPED);
    screen.pressLeave();
    page.pressBack();
    screen.leave();
    page.settle();
    expect(page.index()).toBe(0);
    expect(wentHome()).toEqual([]);
  });
});

describe("leaving", () => {
  it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }])(
    "lets the browser have a press on the wordmark with %o",
    (over) => {
      const screen = mount(TYPED);
      expect(screen.pressWordmark(over)).toBe(false);
      expect(screen.asks()).toBe(false);
      expect(wentHome()).toEqual([]);
      expect(screen.pressWordmark()).toBe(true);
    },
  );

  it("takes the guard away before it goes, so nobody is asked twice", () => {
    const asked: boolean[] = [];
    fake.router.replace.mockImplementationOnce(() => asked.push(unloadAsks()));
    const go = vi.spyOn(page.history, "go").mockImplementation(() => void asked.push(unloadAsks()));
    const home = mount(TYPED);
    home.pressLeave();
    home.leave();
    home.unmount();
    const back = mount(TYPED);
    page.pressBack();
    back.leave();
    expect(go).toHaveBeenCalledWith(-2);
    expect(asked).toEqual([false, false]);
  });

  it("asks again when the browser brings the page back with its text", () => {
    const screen = mount(TYPED);
    screen.pressLeave();
    screen.leave();
    expect(unloadAsks()).toBe(false);
    page.fire(Object.assign(new Event("pageshow"), { persisted: true }));
    expect(unloadAsks()).toBe(true);
    page.pressBack();
    expect(screen.asks()).toBe(true);
    expect(page.pushes).toHaveLength(1);
  });
});

describe("the extra entry", () => {
  it("is added once in strict mode", () => {
    const screen = mount(TYPED, { strict: true });
    expect(page.pushes).toHaveLength(1);
    expect(page.listening.toSorted()).toEqual(["beforeunload", "popstate"]);
    page.pressBack();
    expect(screen.asks()).toBe(true);
  });

  it("is passed over when the writer clears everything", () => {
    const screen = mount(TYPED);
    screen.type(EMPTY);
    expect(unloadAsks()).toBe(false);
    page.pressBack();
    expect(page.index()).toBe(0);
    expect(screen.asks()).toBe(false);
  });

  it("is not added again when the writer clears and types", () => {
    const screen = mount(EMPTY);
    for (const draft of [TYPED, EMPTY, TYPED, { text: `${SECRET}!` }]) screen.type(draft);
    expect(page.pushes).toHaveLength(1);
    page.pressBack();
    expect(screen.asks()).toBe(true);
  });

  it("is not added again when the screen is mounted again", () => {
    mount(TYPED).unmount();
    const screen = mount(TYPED);
    expect(page.pushes).toHaveLength(1);
    page.pressBack();
    expect(screen.asks()).toBe(true);
  });

  it("is passed over by a new, empty screen, after a reload for example", () => {
    mount(TYPED).unmount();
    const screen = mount(EMPTY);
    page.pressBack();
    expect(page.index()).toBe(0);
    expect(screen.asks()).toBe(false);
  });
});

it.each([
  ["typed", () => {}],
  ["asked", (screen: ReturnType<typeof mount>) => screen.pressLeave()],
  ["left", (screen: ReturnType<typeof mount>) => (screen.pressLeave(), screen.leave())],
])("takes every listener away on unmount, once %s", (_, before) => {
  const screen = mount(TYPED);
  before(screen);
  expect(page.listening).not.toEqual([]);
  screen.unmount();
  expect(page.listening).toEqual([]);
});

describe("a step in the old look", () => {
  const wordmark = () => linkPress("https://letters.test/", { wordmark: true });

  it("asks when its own wordmark is pressed, then keeps or leaves", () => {
    const screen = mount(TYPED, { oldStep: true });
    page.fire(wordmark());
    expect(screen.asks()).toBe(true);
    screen.keep();
    expect(screen.asks()).toBe(false);
    expect(wentHome()).toEqual([]);
    page.fire(wordmark());
    screen.leave();
    expect(wentHome()).toEqual([["/"]]);
    expect(page.listening).not.toContain("click");
  });

  it.each([
    ["nothing is typed", EMPTY, true],
    ["the new look shows", TYPED, false],
  ])("leaves its links alone while %s", (_when, draft, oldStep) => {
    const screen = mount(draft, { oldStep });
    const event = wordmark();
    page.fire(event);
    expect(event.defaultPrevented).toBe(false);
    expect(screen.asks()).toBe(false);
  });
});
