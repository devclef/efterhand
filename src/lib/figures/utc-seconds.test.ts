import { describe, expect, it } from "vitest";

import { formatUtcSeconds } from "./utc-seconds";

describe("formatUtcSeconds", () => {
  it("drops the milliseconds", () => {
    expect(formatUtcSeconds(new Date(Date.UTC(2026, 9, 30, 14, 2, 11, 987)))).toBe(
      "2026-10-30T14:02:11Z",
    );
  });

  it("gives the same string for whole seconds", () => {
    expect(formatUtcSeconds(new Date(Date.UTC(2026, 9, 30, 14, 2, 11, 0)))).toBe(
      "2026-10-30T14:02:11Z",
    );
  });

  it("ends in Z and has the exact format", () => {
    const out = formatUtcSeconds(new Date(Date.UTC(2023, 5, 1, 0, 0, 0, 1)));
    expect(out).toBe("2023-06-01T00:00:00Z");
    expect(out.endsWith("Z")).toBe(true);
    expect(out).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  });

  it("uses UTC for an instant written with an offset", () => {
    expect(formatUtcSeconds(new Date("2026-01-01T01:30:05.500+02:00"))).toBe(
      "2025-12-31T23:30:05Z",
    );
  });

  it("pads single-digit fields", () => {
    expect(formatUtcSeconds(new Date(Date.UTC(2024, 0, 2, 3, 4, 5, 999)))).toBe(
      "2024-01-02T03:04:05Z",
    );
  });
});
