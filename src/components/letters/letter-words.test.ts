import { afterEach, describe, expect, it, vi } from "vitest";

import { opensOnText, sealedAgoText, unnamedLetterText } from "./letter-words";

const OPENS = "2030-01-01T00:00:00.000Z";
const ago = (sealedAt: string, now: string, zone = "UTC", opensAt = OPENS) =>
  sealedAgoText({ sealedAt, opensAt }, now, zone);

afterEach(() => {
  vi.useRealTimers();
});

describe("sealedAgoText", () => {
  const cases: Array<[string, string, string]> = [
    ["2026-12-25", "2026-12-25", "Sealed today"],
    ["2026-12-24", "2026-12-25", "Sealed yesterday"],
    ["2026-12-20", "2026-12-25", "Sealed 5 days ago"],
    ["2026-11-26", "2026-12-25", "Sealed 29 days ago"],
    ["2026-11-25", "2026-12-25", "Sealed a month ago today"],
    ["2026-11-20", "2026-12-25", "Sealed a month ago"],
    ["2026-09-25", "2026-12-25", "Sealed 3 months ago today"],
    ["2025-12-26", "2026-12-25", "Sealed 11 months ago"],
    ["2025-12-25", "2026-12-25", "Sealed a year ago today"],
    ["2025-12-24", "2026-12-25", "Sealed a year ago"],
    ["2025-09-10", "2026-12-25", "Sealed a year and 3 months ago"],
    ["2024-11-25", "2026-12-25", "Sealed 2 years and a month ago today"],
    ["2016-12-25", "2026-12-25", "Sealed 10 years ago today"],
    // A leap day: 28 February is not its anniversary, so no "today".
    ["2028-02-29", "2029-02-28", "Sealed 11 months ago"],
    ["2028-02-29", "2029-03-01", "Sealed a year ago"],
    ["2028-02-29", "2032-02-29", "Sealed 4 years ago today"],
  ];

  it.each(cases)("sealed %s, now %s: %s", (sealed, now, text) => {
    expect(ago(`${sealed}T09:00:00.000Z`, `${now}T08:00:00.000Z`)).toBe(text);
  });

  it("counts calendar days in the letter's own zone, not in UTC", () => {
    // Sealed on 1 July in Stockholm, which is still 30 June in UTC.
    const sealedAt = "2026-06-30T22:30:00.000Z";
    const opensAt = "2027-06-30T22:00:00.000Z"; // 1 July 2027, 00:00 there
    expect(ago(sealedAt, opensAt, "Europe/Stockholm", opensAt)).toBe("Sealed a year ago today");
    // The same letter read from another zone gives the same words.
    expect(ago(sealedAt, opensAt, "America/New_York", opensAt)).toBe("Sealed a year ago today");
  });

  it("uses only the time passed in as now", () => {
    vi.useFakeTimers({ now: new Date("2040-01-01T00:00:00.000Z") });
    expect(ago("2025-12-25T09:00:00.000Z", "2026-12-25T09:00:00.000Z")).toBe(
      "Sealed a year ago today",
    );
  });

  it("says today for a sealing time after now, and nothing for a time that is not a date", () => {
    expect(ago("2026-12-27T09:00:00.000Z", "2026-12-25T09:00:00.000Z")).toBe("Sealed today");
    expect(ago("never", "2026-12-25T09:00:00.000Z")).toBe("");
    expect(ago("2026-12-25T09:00:00.000Z", "never")).toBe("");
  });
});

describe("unnamedLetterText", () => {
  it("names the sealing day in the letter's own zone", () => {
    const letter = {
      sealedAt: "2026-06-30T22:30:00.000Z",
      opensAt: "2027-06-30T22:00:00.000Z",
    };
    expect(unnamedLetterText(letter, "Europe/Stockholm")).toBe("Letter of 1 July 2026");
    expect(unnamedLetterText(letter, "America/New_York")).toBe("Letter of 1 July 2026");
  });
});

describe("opensOnText", () => {
  const on = (opensAt: string, zone: string) => opensOnText({ sealedAt: OPENS, opensAt }, zone);

  it("is the short opening day in the letter's own zone", () => {
    expect(on("2028-01-08T00:00:00.000Z", "UTC")).toBe("8 Jan 2028");
    // Midnight in Stockholm, read there and in New York.
    expect(on("2028-01-07T23:00:00.000Z", "Europe/Stockholm")).toBe("8 Jan 2028");
    expect(on("2028-01-07T23:00:00.000Z", "America/New_York")).toBe("8 Jan 2028");
  });

  it("is empty for something that is not a date", () => {
    expect(on("soon", "UTC")).toBe("");
  });
});
