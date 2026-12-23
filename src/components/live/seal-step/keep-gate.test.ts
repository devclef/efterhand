import { describe, expect, it } from "vitest";

import {
  INITIAL_KEEP_GATE,
  keepGateReducer,
  keepNeedsLeaveGuard,
  type KeepGateEvent,
} from "./keep-gate";

const OPEN: KeepGateEvent = { type: "CARD_OPENED" };
const TICK: KeepGateEvent = { type: "CONFIRM_CHANGED", confirmed: true };
const UNTICK: KeepGateEvent = { type: "CONFIRM_CHANGED", confirmed: false };
const FINISH: KeepGateEvent = { type: "FINISHED" };

const after = (...events: KeepGateEvent[]) => events.reduce(keepGateReducer, INITIAL_KEEP_GATE);

describe("keepGateReducer", () => {
  it("ignores a tick and a finish before the card is opened", () => {
    expect(after(TICK)).toBe(INITIAL_KEEP_GATE);
    expect(after(FINISH)).toBe(INITIAL_KEEP_GATE);
    expect(after(TICK, FINISH)).toBe(INITIAL_KEEP_GATE);
  });

  it("does not finish until the box is ticked", () => {
    const opened = { cardOpened: true, confirmed: false, finished: false };
    expect(after(OPEN)).toEqual(opened);
    expect(after(OPEN, FINISH)).toEqual(opened);
    expect(after(OPEN, TICK, UNTICK, FINISH)).toEqual(opened);
  });

  it("opens, ticks and finishes in order", () => {
    expect(after(OPEN, TICK)).toEqual({ cardOpened: true, confirmed: true, finished: false });
    expect(after(OPEN, TICK, FINISH)).toEqual({
      cardOpened: true,
      confirmed: true,
      finished: true,
    });
  });

  it("changes nothing after finishing", () => {
    const finished = after(OPEN, TICK, FINISH);
    for (const event of [OPEN, TICK, UNTICK, FINISH]) {
      expect(keepGateReducer(finished, event)).toBe(finished);
    }
  });
});

describe("keepNeedsLeaveGuard", () => {
  it("is true until the key is confirmed, and again after unticking", () => {
    expect(keepNeedsLeaveGuard(after())).toBe(true);
    expect(keepNeedsLeaveGuard(after(OPEN))).toBe(true);
    expect(keepNeedsLeaveGuard(after(OPEN, TICK))).toBe(false);
    expect(keepNeedsLeaveGuard(after(OPEN, TICK, UNTICK))).toBe(true);
    expect(keepNeedsLeaveGuard(after(OPEN, TICK, FINISH))).toBe(false);
  });
});
