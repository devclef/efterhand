import { describe, expect, it } from "vitest";

import {
  INITIAL_WRITE_DRAFT,
  reduceWriteDraft,
} from "@/components/live/write-draft";
import { payloadV3Schema } from "@/lib/seal-format/v3/payload";

import { letterNameToSeal } from "./letter-name";

const NOON = new Date("2026-12-24T12:00:00Z");

describe("letterNameToSeal", () => {
  it("trims the name and keeps the spaces inside it", () => {
    expect(letterNameToSeal("  My  year ", NOON, "UTC")).toBe("My  year");
  });

  it.each(["", "   ", "\u00a0\u3000"])("names a blank name after the day: %j", (typed) => {
    expect(letterNameToSeal(typed, NOON, "UTC")).toBe("Letter of 24 December 2026");
  });

  it.each([
    ["2026-12-24T10:59:59Z", "Pacific/Auckland", "24 December 2026"],
    ["2026-12-24T11:00:00Z", "Pacific/Auckland", "25 December 2026"],
    ["2026-12-25T07:59:59Z", "America/Los_Angeles", "24 December 2026"],
    ["2026-12-25T08:00:00Z", "America/Los_Angeles", "25 December 2026"],
  ])("uses the day at %s in %s", (instant, zone, day) => {
    expect(letterNameToSeal("", new Date(instant), zone)).toBe(`Letter of ${day}`);
  });

  it.each([
    "",
    " \n ",
    "a".repeat(60),
    "a".repeat(61),
    "🌲".repeat(61),
    "a".repeat(59) + " b",
    "\u0000My\u0085 year\t",
  ])("gives a name seal format 3 accepts, after the reducer: %j", (typed) => {
    const { name } = reduceWriteDraft(INITIAL_WRITE_DRAFT, {
      type: "NAME_CHANGED",
      name: typed,
    });
    const parsed = payloadV3Schema.safeParse({
      format_version: 3,
      name: letterNameToSeal(name, NOON, "UTC"),
      letter_text: "Kept.",
      metrics: [],
      figures: [],
      recall_questions: [],
    });
    expect(parsed.error).toBeUndefined();
  });
});
