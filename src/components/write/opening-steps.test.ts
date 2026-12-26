import { describe, expect, it } from "vitest";

import { checkRealOpening } from "@/components/live/real-opening";
import { earliestOpeningDate } from "@/lib/seal-format";

import {
  defaultOpening,
  laterStep,
  openingLength,
  openingSteps,
  soonerStep,
  typedDateProblem,
} from "./opening-steps";

const NOON = Date.parse("2026-12-24T12:00:00Z");
const ZONES = ["UTC", "Europe/Stockholm", "America/Los_Angeles", "Pacific/Kiritimati", "Pacific/Pago_Pago"];
const LENGTHS = ["3 months", "6 months", "1 year", "2 years", "3 years", "5 years", "10 years"];

const dayAfter = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const lengths = (now: number, zone: string) =>
  openingSteps(now, zone).map((step) => openingLength(step, now, zone));

describe("the steps", () => {
  it("are the first allowed date, then 6 months to 10 years from today", () => {
    expect(openingSteps(NOON, "UTC")).toEqual([
      "2027-03-25",
      "2027-06-24",
      "2027-12-24",
      "2028-12-24",
      "2029-12-24",
      "2031-12-24",
      "2036-12-24",
    ]);
    expect(lengths(NOON, "UTC")).toEqual(LENGTHS);
  });

  it("start at 1 year, the third step", () => {
    expect(defaultOpening(NOON, "UTC")).toBe("2027-12-24");
    expect(openingSteps(NOON, "UTC")[2]).toBe(defaultOpening(NOON, "UTC"));
  });

  it("end on the last day of a shorter month", () => {
    const steps = openingSteps(Date.parse("2026-08-31T12:00:00Z"), "UTC");
    expect(steps.slice(0, 3)).toEqual(["2026-12-01", "2027-02-28", "2027-08-31"]);
  });

  it("go from a leap day to 28 February, or to the next leap day", () => {
    const now = Date.parse("2028-02-29T12:00:00Z");
    expect(openingSteps(now, "UTC").slice(1)).toEqual([
      "2028-08-29",
      "2029-02-28",
      "2030-02-28",
      "2031-02-28",
      "2033-02-28",
      "2038-02-28",
    ]);
    expect(lengths(now, "UTC")).toEqual(LENGTHS);
    expect(openingSteps(Date.parse("2027-08-31T12:00:00Z"), "UTC")[1]).toBe("2028-02-29");
  });

  it("count from the day it is in the zone", () => {
    const now = Date.parse("2026-12-31T23:30:00Z");
    expect(defaultOpening(now, "UTC")).toBe("2027-12-31");
    expect(defaultOpening(now, "Europe/Stockholm")).toBe("2028-01-01");
    expect(defaultOpening(now, "America/Los_Angeles")).toBe("2027-12-31");
  });

  it.each(ZONES)("have the same names, in order and allowed, at every month end of a leap year in %s", (zone) => {
    for (let day = "2027-12-30"; day < "2029-01-02"; day = dayAfter(day, 1)) {
      // The days between are all alike.
      if (Number(day.slice(8)) > 3 && Number(day.slice(8)) < 27) continue;
      const now = Date.parse(`${day}T23:50:00Z`);
      const steps = openingSteps(now, zone);
      expect(steps, day).toEqual([...new Set(steps)].sort());
      expect(steps.map((step) => openingLength(step, now, zone)), day).toEqual(LENGTHS);
      // The rest are later, so the first speaks for them.
      expect(typedDateProblem(steps[0] ?? "", now, zone), day).toBeNull();
    }
  });
});

describe("minus and plus", () => {
  const steps = openingSteps(NOON, "UTC");

  it("go through every step and stop at the ends", () => {
    for (const [i, step] of steps.entries()) {
      expect(laterStep(steps, step)).toBe(steps[i + 1] ?? null);
      expect(soonerStep(steps, step)).toBe(steps[i - 1] ?? null);
    }
  });

  it("go from a typed date to the step on either side", () => {
    expect(laterStep(steps, "2028-02-24")).toBe("2028-12-24");
    expect(soonerStep(steps, "2028-02-24")).toBe("2027-12-24");
    expect(laterStep(steps, "2050-01-01")).toBeNull();
    expect(soonerStep(steps, "2050-01-01")).toBe("2036-12-24");
  });
});

describe("the length of a typed date", () => {
  it.each([
    ["2028-02-24", "14 months"],
    ["2028-02-10", "14 months"],
    ["2028-02-07", "13 months"],
    ["2027-12-23", "1 year"],
    ["2027-12-25", "1 year"],
    ["2029-06-24", "30 months"],
    ["2030-12-24", "4 years"],
    ["2036-11-24", "119 months"],
    ["2041-12-24", "15 years"],
    ["2042-03-24", "15 years"],
  ])("%s is %s", (day, length) => {
    expect(openingLength(day, NOON, "UTC")).toBe(length);
  });

  it("counts a month end as a whole month", () => {
    expect(openingLength("2027-02-28", Date.parse("2026-08-31T12:00:00Z"), "UTC")).toBe("6 months");
    expect(openingLength("2029-02-28", Date.parse("2028-02-29T12:00:00Z"), "UTC")).toBe("1 year");
  });
});

describe("a typed date", () => {
  it.each(ZONES)("may be the first allowed day and not the day before, in %s", (zone) => {
    for (const at of ["2026-12-24T12:00:00Z", "2026-11-30T23:55:00Z", "2027-11-29T00:05:00Z"]) {
      const now = Date.parse(at);
      const first = earliestOpeningDate(now, zone);
      expect(openingSteps(now, zone)[0]).toBe(first);
      expect(typedDateProblem(dayAfter(first, -1), now, zone)).toBe("too_early");
      expect(typedDateProblem(first, now, zone)).toBeNull();
      expect(typedDateProblem(dayAfter(first, 1), now, zone)).toBeNull();
      expect(checkRealOpening({ opensOn: first, timeZone: zone }, now).ok).toBe(true);
    }
  });

  it.each(["", "2027-02-31", "2027-2-3", "12027-01-01", "soon"])("is not a date: %j", (typed) => {
    expect(typedDateProblem(typed, NOON, "UTC")).toBe("invalid_date");
  });
});
