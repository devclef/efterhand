// The sealing day and the opening date read the same local calendar day
// (issue 24). The sealing day is the author's local day, never the UTC day,
// and the earliest opening date counts its three months from that same day.

import { describe, expect, it } from "vitest";

import { localDayKey } from "@/components/ui/letter-date";
import { earliestOpeningDate, opensAtFor } from "@/lib/seal-format";

/** `day` (`YYYY-MM-DD`) plus `months` calendar months and `days` days. */
function shiftDay(day: string, months: number, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + months, date + days))
    .toISOString()
    .slice(0, 10);
}

const CASES = [
  {
    name: "23:30 local on 18 Nov 2026 west of UTC (07:30 UTC on 19 Nov)",
    instant: "2026-11-19T07:30:00Z",
    timeZone: "America/Los_Angeles",
    sealingDay: "2026-11-18",
  },
  {
    name: "07:30 local on 19 Nov 2026 east of UTC (22:30 UTC on 18 Nov)",
    instant: "2026-11-18T22:30:00Z",
    timeZone: "Asia/Tokyo",
    sealingDay: "2026-11-19",
  },
  {
    name: "00:00 local on 18 Nov 2026, the start of the local day",
    instant: "2026-11-18T08:00:00Z",
    timeZone: "America/Los_Angeles",
    sealingDay: "2026-11-18",
  },
] as const;

describe("localDayKey", () => {
  for (const c of CASES) {
    it(`is the local day: ${c.name}`, () => {
      expect(localDayKey(Date.parse(c.instant), c.timeZone)).toBe(c.sealingDay);
    });

    it(`the opening date starts from the same day: ${c.name}`, () => {
      const nowMs = Date.parse(c.instant);
      const day = localDayKey(nowMs, c.timeZone);
      // Three calendar months from the sealing day lands on the same date at a
      // time after 00:00, so the first whole local day is the next one.
      expect(earliestOpeningDate(nowMs, c.timeZone)).toBe(shiftDay(day, 3, 1));
      // opens_at stays 00:00 of the picked day in the author's zone.
      expect(localDayKey(Date.parse(opensAtFor(day, c.timeZone)), c.timeZone)).toBe(
        day,
      );
    });
  }

  it("is not the UTC day late in the evening west of UTC", () => {
    const nowMs = Date.parse("2026-11-19T07:30:00Z");
    expect(new Date(nowMs).toISOString().slice(0, 10)).toBe("2026-11-19");
    expect(localDayKey(nowMs, "America/Los_Angeles")).toBe("2026-11-18");
  });

  it("returns an empty string for an invalid instant", () => {
    expect(localDayKey(Number.NaN, "UTC")).toBe("");
  });
});
