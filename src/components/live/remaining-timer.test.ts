import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startRemainingTimer } from "./remaining-timer";

describe("startRemainingTimer", () => {
  const OPENS_MS = Date.parse("2027-06-02T12:00:00.000Z");

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Starts the timer `msLeft` before the opening time and counts its updates. */
  function start(msLeft: number) {
    vi.setSystemTime(OPENS_MS - msLeft);
    const onUpdate = vi.fn();
    const stop = startRemainingTimer(() => OPENS_MS - Date.now(), onUpdate);
    return { onUpdate, stop };
  }

  it("updates at once, then once a minute", () => {
    const { onUpdate, stop } = start(60 * 60_000);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(59_999);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(onUpdate).toHaveBeenCalledTimes(2);
    stop();
  });

  it("updates each second in the last minute and stops at the opening time", () => {
    const { onUpdate } = start(3_000);
    vi.advanceTimersByTime(2_999);
    expect(onUpdate).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(1);
    expect(onUpdate).toHaveBeenCalledTimes(4);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reads the clock again at each step, so a clock that jumped ahead ends it", () => {
    const { onUpdate } = start(60 * 60_000);
    vi.setSystemTime(OPENS_MS + 1);
    vi.advanceTimersByTime(60_000);
    expect(onUpdate).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("never stops on a reading from before the opening time", () => {
    // Every clock read takes a millisecond, so the opening time can fall
    // between the timer's read and the update's own.
    for (const msLeft of [1, 2, 3, 4]) {
      let now = OPENS_MS - msLeft;
      let shown = 0;
      startRemainingTimer(
        () => OPENS_MS - now++,
        () => {
          shown = now++;
        },
      );
      vi.advanceTimersByTime(60_000);
      expect(vi.getTimerCount()).toBe(0);
      expect(shown).toBeGreaterThanOrEqual(OPENS_MS);
    }
  });

  it("clears its timer when stopped", () => {
    const { onUpdate, stop } = start(10_000);
    stop();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(20_000);
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it("starts no timer after the opening time or without a valid one", () => {
    start(0);
    start(-1);
    startRemainingTimer(() => Number.NaN, vi.fn());
    expect(vi.getTimerCount()).toBe(0);
  });
});
