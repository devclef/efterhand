import { describe, expect, it } from "vitest";

import { formatLocalDateTime } from "./format";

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
