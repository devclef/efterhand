// Landing hero copy
//
// Asserts each landing/copy.ts string exactly, as design.md "Copy" gives it.

import { describe, expect, it } from "vitest";

import { LANDING_COPY, LANDING_SECTION_COPY } from "./copy";

describe("LANDING_COPY", () => {
  it("has the primary call to action to the real sealing flow", () => {
    expect(LANDING_COPY.primaryCta).toBe("Seal a real letter");
  });

  it("holds only the one call to action", () => {
    expect(Object.keys(LANDING_COPY)).toEqual(["primaryCta"]);
  });

  it("has no exclamation mark", () => {
    for (const text of Object.values(LANDING_COPY)) {
      expect(text).not.toContain("!");
    }
  });
});

describe("LANDING_SECTION_COPY after the hackathon sections were removed (issue #31)", () => {
  it("holds only the ritual heading and steps", () => {
    expect(LANDING_SECTION_COPY.ritualTitle).toBe("The ritual");
    expect(Object.keys(LANDING_SECTION_COPY)).toEqual(["ritualTitle", "ritualSteps"]);
  });

  it("has no coven, resurrection, maker or receipt key", () => {
    for (const key of Object.keys(LANDING_SECTION_COPY)) {
      expect(key).not.toMatch(/^(coven|resurrected|maker|noSeal|receipt)/);
    }
  });
});

describe("LANDING_COPY scoring words (R24.6, R24.7)", () => {
  // Scoring_Words_Always and Scoring_Words_Scene, as scene/copy.test.ts checks them.
  const banned = ["accuracy", "score", "off by", "close", "right", "wrong"];

  it("holds no scoring word in any landing string", () => {
    for (const text of Object.values(LANDING_COPY)) {
      for (const word of banned) {
        expect(text.toLowerCase()).not.toContain(word);
      }
    }
  });
});
