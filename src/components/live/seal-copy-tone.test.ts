// Feature: 20-easier-sealing-and-receipts (spec 20, design 1.5 and Requirement 16.2).
//
// The press and Seal_Button strings that spec 20 changed or added. Each one is
// non-empty, passes the Tone_Check, and equals its design 1.5 value. The
// Tone_Check is copy-tone.ts's toneProblems, the same check the other copy
// tests use.

import { describe, expect, it } from "vitest";

import { toneProblems } from "@/components/copy-tone";
import { BRAND } from "@/lib/brand";

import { LIVE_COPY, REAL_COPY } from "./copy";
import { PRESS_COPY } from "./press/copy";

const NAMED: ReadonlyArray<readonly [string, string, string]> = [
  [
    "PRESS_COPY.holdToSeal",
    PRESS_COPY.holdToSeal,
    "Press and hold the wax, or use the button under it.",
  ],
  [
    "PRESS_COPY.pressToSeal",
    PRESS_COPY.pressToSeal,
    "Press the wax, or use the button under it.",
  ],
  [
    "PRESS_COPY.setting",
    PRESS_COPY.setting,
    "Your device will ask once more to set the seal. Press the wax, or use the button under it.",
  ],
  [
    "PRESS_COPY.fixFields",
    PRESS_COPY.fixFields,
    "Fix the fields marked above. Then press the wax, or use the button under it.",
  ],
  [
    "PRESS_COPY.stepTwoHint",
    PRESS_COPY.stepTwoHint,
    "Your device will ask once more to set the seal. Press the wax, or use the button under it.",
  ],
  ["PRESS_COPY.sealButtonCreate", PRESS_COPY.sealButtonCreate, "Make your passkey"],
  ["PRESS_COPY.sealButtonSet", PRESS_COPY.sealButtonSet, "Set the seal"],
  [
    "REAL_COPY.stepOneHint",
    REAL_COPY.stepOneHint,
    "Press the wax, or use the button under it. The passkey is named for this letter's opening date.",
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

describe("Seal_Button and press copy (spec 20, design 1.5)", () => {
  it.each(NAMED)("%s is non-empty, passes the Tone_Check and equals its design value", (_name, value, expected) => {
    expect(typeof value).toBe("string");
    expect(value.length).toBeGreaterThan(0);
    expect(toneProblems(value)).toEqual([]);
    expect(value).toBe(expected);
  });

  it("keeps the two button labels equal to the press list's words", () => {
    expect(PRESS_COPY.sealButtonCreate).toBe(PRESS_COPY.stepOne);
    expect(PRESS_COPY.sealButtonSet).toBe(PRESS_COPY.stepTwo);
  });
});

describe("the lost-key warning (spec 21, A2)", () => {
  it("keeps fallbackWarning word for word, with no may or might", () => {
    expect(LIVE_COPY.fallbackWarning).toBe(
      `A lost key means a lost letter. ${BRAND.name} cannot recover it.`,
    );
  });

  it("names no fixed passkey name in the press or seal copy", () => {
    const values = [
      ...Object.values(LIVE_COPY),
      ...Object.values(PRESS_COPY),
      ...Object.values(REAL_COPY),
    ].map((value) => JSON.stringify(value));
    for (const value of values) {
      expect(value.toLowerCase()).not.toContain(`${BRAND.name} demo`.toLowerCase());
    }
  });
});
