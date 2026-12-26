// Feature: 20-easier-sealing-and-receipts (spec 20, design 1.5 and Requirement 16.2).
//
// The sealing strings that spec 20 changed or added and that are still in copy.ts. Each one is
// non-empty, passes the Tone_Check, and equals its design 1.5 value. The
// Tone_Check is copy-tone.ts's toneProblems, the same check the other copy
// tests use.

import { describe, expect, it } from "vitest";

import { toneProblems } from "@/components/copy-tone";
import { BRAND } from "@/lib/brand";

import { LIVE_COPY, REAL_COPY } from "./copy";

const NAMED: ReadonlyArray<readonly [string, string, string]> = [
  [
    "REAL_COPY.stepOneHint",
    REAL_COPY.stepOneHint,
    "Press the wax, or use the button under it. The passkey is named for the day you make it.",
  ],
  [
    "LIVE_COPY.noPrfPress",
    LIVE_COPY.noPrfPress,
    "Save the key and tick the box. Then choose Seal with this key.",
  ],
  [
    "REAL_COPY.intro",
    REAL_COPY.intro,
    "Your letter is sealed in this browser with your passkey or a backup key.",
  ],
];

describe("Sealing copy (spec 20, design 1.5)", () => {
  it.each(NAMED)("%s is non-empty, passes the Tone_Check and equals its design value", (_name, value, expected) => {
    expect(typeof value).toBe("string");
    expect(value.length).toBeGreaterThan(0);
    expect(toneProblems(value)).toEqual([]);
    expect(value).toBe(expected);
  });
});

describe("the lost-key warning (spec 21, A2)", () => {
  it("keeps fallbackWarning word for word, with no may or might", () => {
    expect(LIVE_COPY.fallbackWarning).toBe(
      `A lost key means a lost letter. ${BRAND.name} cannot recover it.`,
    );
  });

  it("names no fixed passkey name in the seal copy", () => {
    const values = [
      ...Object.values(LIVE_COPY),
      ...Object.values(REAL_COPY),
    ].map((value) => JSON.stringify(value));
    for (const value of values) {
      expect(value.toLowerCase()).not.toContain(`${BRAND.name} demo`.toLowerCase());
    }
  });
});
