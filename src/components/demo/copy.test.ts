import { describe, expect, it } from "vitest";

import { DEMO_COPY } from "./copy";

/**
 * Scans every user-facing string in copy.ts against the tone.md and
 * neutrality.md constraints the Demo label must satisfy. No DOM library:
 * these are plain string assertions.
 *
 * tone.md: no exclamation marks, short sentences, none of the documented
 * clichés or puns.
 */

/** Every string a reader could see, paired with its key for readable failures. */
const ENTRIES = Object.entries(DEMO_COPY) as ReadonlyArray<
  readonly [keyof typeof DEMO_COPY, string]
>;

/**
 * tone.md's banned clichés and puns. The spec names boo / spook / skull /
 * mwahaha / blood / gore and the documented pun list ("boo-tiful",
 * "spooktacular"). Matched case-insensitively as substrings, which also
 * catches the puns (they contain "boo" / "spook").
 */
const CLICHES = [
  "boo",
  "spook",
  "skull",
  "mwahaha",
  "blood",
  "gore",
  "boo-tiful",
  "bootiful",
  "spooktacular",
] as const;

const countWords = (sentence: string): number =>
  sentence
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length;

/** Split a string into sentences on ., ! or ? so each can be length-checked. */
const splitSentences = (text: string): string[] =>
  text
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

describe("DEMO_COPY tone and neutrality", () => {
  it("has at least one string to scan", () => {
    expect(ENTRIES.length).toBeGreaterThan(0);
  });

  it("contains no exclamation mark", () => {
    for (const [key, value] of ENTRIES) {
      expect(value, `${key} must not contain "!"`).not.toContain("!");
    }
  });

  it("has no sentence longer than 25 words", () => {
    for (const [key, value] of ENTRIES) {
      for (const sentence of splitSentences(value)) {
        expect(
          countWords(sentence),
          `${key}: sentence over 25 words -> "${sentence}"`,
        ).toBeLessThanOrEqual(25);
      }
    }
  });

  it("contains none of tone.md's clichés or puns", () => {
    for (const [key, value] of ENTRIES) {
      const lower = value.toLowerCase();
      for (const cliche of CLICHES) {
        expect(
          lower.includes(cliche),
          `${key} contains banned cliché/pun "${cliche}"`,
        ).toBe(false);
      }
    }
  });

  it("holds only the label that the sealing components still use", () => {
    expect(DEMO_COPY).toEqual({ demoLabel: "Demo" });
  });
});
