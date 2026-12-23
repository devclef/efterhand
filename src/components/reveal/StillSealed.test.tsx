import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REVEAL_COPY } from "./copy";
import { StillSealed, startCountdown, stillSealedRemainingText } from "./StillSealed";
import { onceOnly } from "@/components/live/unlock";

/**
 * Tests for the still-sealed view. The time left is updated in the browser, so a
 * static render shows the zero state (the first render is seeded at `opensAt`).
 * There is no DOM here, so the wording and the countdown are tested through the
 * pure function and the timer the view uses.
 */

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

describe("stillSealedRemainingText", () => {
  // Local wall-clock times, so the calendar counts hold in any time zone.
  const now = new Date(2027, 0, 10, 12, 0, 0).getTime();

  it.each([
    ["a multi-month letter", new Date(2027, 3, 14, 12, 0, 0).getTime(), "3 months and 4 days"],
    ["40 days", new Date(2027, 1, 19, 12, 0, 0).getTime(), "1 month and 9 days"],
    ["36 hours", now + 36 * HOUR, "1 day and 12 hours"],
    ["59 minutes", now + 59 * MINUTE, "59 minutes"],
  ])("writes %s in its largest units, with no seconds", (_name, opens, remaining) => {
    const text = stillSealedRemainingText(opens, now);
    expect(text).toBe(`It opens in ${remaining}.`);
    expect(text).not.toMatch(/second/i);
    expect(text).not.toContain(String((opens - now) / SECOND));
  });

  it("writes seconds only when under a minute is left", () => {
    expect(stillSealedRemainingText(now + MINUTE, now)).toBe("It opens in 1 minute.");
    expect(stillSealedRemainingText(now + 45 * SECOND, now)).toBe("It opens in 45 seconds.");
  });

  it("rounds a partial second up so it never shows zero early", () => {
    expect(stillSealedRemainingText(now + 500, now)).toBe("It opens in 1 second.");
  });

  it("is empty from the opening time on, and for a time that is not a date", () => {
    expect(stillSealedRemainingText(now, now)).toBe("");
    expect(stillSealedRemainingText(now, now + 9 * SECOND)).toBe("");
    expect(stillSealedRemainingText(Number.NaN, now)).toBe("");
  });

  it("has one placeholder in the reveal copy", () => {
    expect(REVEAL_COPY.sealedRemaining.match(/\{[^}]*\}/g)).toEqual(["{remaining}"]);
  });
});

describe("startCountdown", () => {
  const start = Date.parse("2027-01-10T12:00:00.000Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(start);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("updates once a minute, then each second in the last minute", () => {
    const onNow = vi.fn();
    const stop = startCountdown(start + 3 * MINUTE, onNow, () => {});
    expect(onNow).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(MINUTE - 1);
    expect(onNow).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(MINUTE + 1);
    expect(onNow).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(10 * SECOND);
    expect(onNow).toHaveBeenCalledTimes(13);
    stop();
  });

  it("calls onZero once, at the opening time, and then stops", () => {
    const onNow = vi.fn();
    const onZero = vi.fn();
    startCountdown(start + 90 * SECOND, onNow, onZero);
    vi.advanceTimersByTime(90 * SECOND - 1);
    expect(onZero).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onZero).toHaveBeenCalledTimes(1);
    expect(onNow).toHaveBeenLastCalledWith(start + 90 * SECOND);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(HOUR);
    expect(onZero).toHaveBeenCalledTimes(1);
  });

  it("never calls onZero when it starts at or after the opening time", () => {
    const onNow = vi.fn();
    const onZero = vi.fn();
    startCountdown(start, onNow, onZero);
    vi.advanceTimersByTime(HOUR);
    expect(onNow).toHaveBeenCalledWith(start);
    expect(onZero).not.toHaveBeenCalled();
  });

  it("does nothing more once stopped", () => {
    const onNow = vi.fn();
    const onZero = vi.fn();
    startCountdown(start + 2 * MINUTE, onNow, onZero)();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(HOUR);
    expect(onNow).toHaveBeenCalledTimes(1);
    expect(onZero).not.toHaveBeenCalled();
  });
});

describe("StillSealed at zero", () => {
  it("shows the Try again control when the instant has passed", () => {
    const markup = renderToStaticMarkup(
      createElement(StillSealed, {
        opensAt: "2020-01-01T00:00:00.000Z",
        onRetry: () => {},
        onZero: () => {},
      }),
    );
    expect(markup).toContain(REVEAL_COPY.sealedRetry);
    expect(markup).not.toContain("It opens in");
  });

  it("works without the onZero option", () => {
    const markup = renderToStaticMarkup(
      createElement(StillSealed, {
        opensAt: "2020-01-01T00:00:00.000Z",
        onRetry: () => {},
      }),
    );
    expect(markup).toContain(REVEAL_COPY.sealedRetry);
    expect(markup).toContain(REVEAL_COPY.sealedTitle);
  });
});

describe("onZero is called once", () => {
  it("runs the re-check on the first zero and ignores every later one (R17.4)", () => {
    const retry = vi.fn();
    const once = onceOnly(retry);
    once();
    once();
    once();
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
