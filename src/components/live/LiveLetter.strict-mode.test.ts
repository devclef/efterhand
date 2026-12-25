// Tests for the LiveLetter mount effect under React Strict Mode.
//
// The repo has no DOM test environment, so React's hooks are replaced by a
// small stand-in for this file. The state slots survive a second run of the
// effects, as in React's development double-mount. Updater functions are also
// called twice, as Strict Mode does.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Slot = { value: unknown };

const harness = vi.hoisted(() => ({
  slots: [] as Slot[],
  index: 0,
  effects: [] as Array<() => void>,
}));

vi.mock("react", () => ({
  useState: (initial: unknown) => {
    const slot = harness.slots[harness.index] ?? { value: initial };
    harness.slots[harness.index] = slot;
    harness.index += 1;
    const setState = (next: unknown) => {
      if (typeof next === "function") {
        const update = next as (prev: unknown) => unknown;
        const prev = slot.value;
        update(prev);
        slot.value = update(prev);
      } else {
        slot.value = next;
      }
    };
    return [slot.value, setState];
  },
  useRef: (initial: unknown) => {
    const slot = harness.slots[harness.index] ?? { value: { current: initial } };
    harness.slots[harness.index] = slot;
    harness.index += 1;
    return slot.value;
  },
  useEffect: (effect: () => void) => {
    harness.effects.push(effect);
  },
}));

vi.mock("@/components/reveal/OpeningFlow", () => ({ OpeningFlow: () => null }));
vi.mock("@/components/ceremony/scene/tokens.css", () => ({}));
vi.mock("./live.module.css", () => ({ default: {} }));

import { OpeningFlow } from "@/components/reveal/OpeningFlow";
import { LiveLetter } from "./LiveLetter";

const LETTER_ID = "Q1JLWmJqQ3BkMzhWaHh4eA";
const KEY = "3ABCDEFGHJKMNPQRSTVWXYZ012A";
const CONSOLE_METHODS = ["log", "info", "warn", "error", "debug", "trace"] as const;

type FlowProps = { letterId: string; appOrigin?: string; initialBackupKey?: string };
type Element<P> = { type: unknown; props: P };

/** Renders LiveLetter with the current slots. Collects effects, runs none. */
function renderLetter() {
  harness.index = 0;
  harness.effects = [];
  return LiveLetter({ letterId: LETTER_ID }) as Element<FlowProps> | null;
}

/** A Strict Mode mount: one render, then the same effects twice. */
function strictMount() {
  expect(renderLetter()).toBeNull();
  const { effects } = harness;
  expect(effects).toHaveLength(1);
  for (const effect of effects) effect();
  for (const effect of effects) effect();
}

/** The props the opening flow gets on the next render. */
function flowProps(): FlowProps {
  const flow = renderLetter();
  expect(flow?.type).toBe(OpeningFlow);
  return flow!.props;
}

/** A window whose `replaceState` really changes the location. */
function fakeWindow(hash: string) {
  const location = { pathname: `/l/${LETTER_ID}`, search: "?x=1", hash };
  const replaceState = vi.fn((_state: unknown, _title: string, url: string) => {
    const next = new URL(url, "http://localhost");
    location.pathname = next.pathname;
    location.search = next.search;
    location.hash = next.hash;
  });
  return { location, history: { replaceState } };
}

describe("LiveLetter when its mount effect runs twice", () => {
  beforeEach(() => {
    harness.slots = [];
    harness.index = 0;
    harness.effects = [];
    for (const method of CONSOLE_METHODS) {
      vi.spyOn(console, method).mockImplementation(() => {});
    }
  });

  afterEach(() => {
    for (const method of CONSOLE_METHODS) {
      expect(console[method]).not.toHaveBeenCalled();
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("passes the key from the first run to the opening flow", () => {
    vi.stubGlobal("window", fakeWindow(`#k=${KEY}`));
    strictMount();
    expect(flowProps()).toEqual({ letterId: LETTER_ID, appOrigin: "", initialBackupKey: KEY });
  });

  it("removes the fragment and keeps the path and query", () => {
    const win = fakeWindow(`#k=${KEY}`);
    vi.stubGlobal("window", win);
    strictMount();
    expect(win.location).toEqual({ pathname: `/l/${LETTER_ID}`, search: "?x=1", hash: "" });
    expect(win.history.replaceState).toHaveBeenCalledTimes(1);
  });

  it("renders the flow without a key when the URL has none", () => {
    const win = fakeWindow("");
    vi.stubGlobal("window", win);
    strictMount();
    const props = flowProps();
    expect(props.letterId).toBe(LETTER_ID);
    expect(props.initialBackupKey).toBeUndefined();
    expect(win.history.replaceState).not.toHaveBeenCalled();
  });

  it.each(["#top", "#k=", "#x=1&k="])(
    "passes no key and leaves the fragment %s alone",
    (hash) => {
      const win = fakeWindow(hash);
      vi.stubGlobal("window", win);
      strictMount();
      expect(flowProps().initialBackupKey).toBeUndefined();
      expect(win.location.hash).toBe(hash);
      expect(win.history.replaceState).not.toHaveBeenCalled();
    },
  );

  it("takes the key from a fragment with other parameters and strips it", () => {
    const win = fakeWindow(`#x=1&k=${KEY}`);
    vi.stubGlobal("window", win);
    strictMount();
    expect(flowProps().initialBackupKey).toBe(KEY);
    expect(win.location.hash).toBe("");
    expect(win.history.replaceState).toHaveBeenCalledTimes(1);
  });
});
