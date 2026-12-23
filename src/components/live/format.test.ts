import { describe, expect, it } from "vitest";

import { REMAINING_LAST_MINUTE_UPDATE_MS, REMAINING_UPDATE_MS } from "./constants";
import { formatLocalDateTime, formatRemaining, nextRemainingUpdateMs } from "./format";

describe("formatLocalDateTime", () => {
  it("formats a UTC ISO time with its year and month", () => {
    const text = formatLocalDateTime("2026-10-30T12:00:00.000Z");
    expect(text).toContain("2026");
    expect(text).toContain("October");
  });

  it("returns an empty string for input that is not a date", () => {
    expect(formatLocalDateTime("not a date")).toBe("");
  });
});

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** A local calendar time, so the fixtures hold in any time zone. `month` is 1 to 12. */
const local = (year: number, month: number, day: number, hour = 12): number =>
  new Date(year, month - 1, day, hour).getTime();

describe("formatRemaining", () => {
  // No daylight-saving change falls near this date, so elapsed hours are exact.
  const opensAt = local(2027, 6, 16);
  const left = (ms: number): string => formatRemaining(opensAt - ms, opensAt);

  it.each([
    ["3 months", local(2027, 2, 10), local(2027, 5, 10), "3 months"],
    ["3 months over the autumn clock change", local(2027, 9, 10), local(2027, 12, 10), "3 months"],
    ["3 months and 4 days", local(2027, 2, 10), local(2027, 5, 14), "3 months and 4 days"],
    ["1 month and 1 day", local(2027, 6, 1), local(2027, 7, 2), "1 month and 1 day"],
    ["more than a year", local(2027, 6, 1), local(2028, 7, 3), "13 months and 2 days"],
    ["40 days", local(2027, 6, 1), local(2027, 6, 41), "1 month and 10 days"],
    ["a day short of a month", local(2027, 6, 1), local(2027, 6, 30), "29 days"],
    ["months with only hours over", local(2027, 6, 1), local(2027, 7, 1, 17), "1 month"],
  ])("writes %s in calendar units", (_name, now, opens, expected) => {
    expect(formatRemaining(now, opens)).toBe(expected);
  });

  it("clamps a month-end start to the last day of a shorter month", () => {
    expect(formatRemaining(local(2027, 1, 31), local(2027, 2, 28))).toBe("1 month");
    expect(formatRemaining(local(2027, 1, 31), local(2027, 3, 1))).toBe("1 month and 1 day");
    expect(formatRemaining(local(2027, 1, 31), local(2027, 4, 30))).toBe("3 months");
    expect(formatRemaining(local(2028, 1, 31), local(2028, 2, 29))).toBe("1 month");
  });

  it.each([
    [36 * HOUR, "1 day and 12 hours"],
    [49 * HOUR, "2 days and 1 hour"],
    [24 * HOUR + 30 * MINUTE, "1 day"],
    [6 * HOUR, "6 hours"],
    [HOUR + MINUTE, "1 hour and 1 minute"],
    [59 * MINUTE, "59 minutes"],
    [MINUTE + 30 * SECOND, "1 minute"],
    [MINUTE, "1 minute"],
    [59 * SECOND, "59 seconds"],
    [SECOND, "1 second"],
  ])("writes %i ms left as %s", (ms, expected) => {
    expect(left(ms)).toBe(expected);
  });

  it("rounds up to a whole second before it chooses the units", () => {
    expect(left(1)).toBe("1 second");
    expect(left(SECOND + 1)).toBe("2 seconds");
    expect(left(MINUTE - 1)).toBe("1 minute");
    expect(left(HOUR - 1)).toBe("1 hour");
    expect(left(24 * HOUR - 1)).toBe("1 day");
    expect(formatRemaining(local(2027, 2, 10) + 1, local(2027, 5, 10))).toBe("3 months");
  });

  it("is empty at and after the opening time", () => {
    expect(left(0)).toBe("");
    expect(left(-1)).toBe("");
    expect(left(-40 * 24 * HOUR)).toBe("");
  });

  it("is empty for input that is not a time", () => {
    for (const bad of [Number.NaN, Infinity, -Infinity, 1e300]) {
      expect(formatRemaining(bad, opensAt), `now ${bad}`).toBe("");
      expect(formatRemaining(opensAt, bad), `opens ${bad}`).toBe("");
    }
  });
});

describe("nextRemainingUpdateMs", () => {
  it("waits a minute while months are left", () => {
    expect(nextRemainingUpdateMs(90 * 24 * HOUR)).toBe(REMAINING_UPDATE_MS);
    expect(nextRemainingUpdateMs(2 * MINUTE)).toBe(REMAINING_UPDATE_MS);
  });

  it("lands an update when the last minute starts", () => {
    expect(nextRemainingUpdateMs(90 * SECOND)).toBe(30 * SECOND);
    expect(nextRemainingUpdateMs(MINUTE + 1)).toBe(1);
  });

  it("waits a second in the last minute", () => {
    expect(nextRemainingUpdateMs(MINUTE)).toBe(REMAINING_LAST_MINUTE_UPDATE_MS);
    expect(nextRemainingUpdateMs(SECOND)).toBe(REMAINING_LAST_MINUTE_UPDATE_MS);
  });

  it("lands an update at the opening time", () => {
    expect(nextRemainingUpdateMs(400)).toBe(400);
  });

  it("never returns zero or less, so a caller cannot spin", () => {
    for (const ms of [0, -1, Number.NaN]) {
      expect(nextRemainingUpdateMs(ms)).toBe(REMAINING_LAST_MINUTE_UPDATE_MS);
    }
  });
});
