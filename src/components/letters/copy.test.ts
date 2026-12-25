import { describe, expect, it } from "vitest";

import { collectStrings, toneProblems } from "@/components/copy-tone";

import { LETTERS_COPY } from "./copy";

describe("the words of Your letters", () => {
  // design.md "Your letters". These are final.
  it.each([
    "Only your passkey can show which letters are yours.",
    "Show my letters",
    "Open one letter instead",
    "Remember, then open",
    "Ready to open",
    "No letters here yet",
    "This passkey has no letters. An older letter opens from its card or link.",
    "Your letters could not be reached",
    "Check your connection and try again.",
    "Try again",
    "Write a letter",
    "Open a letter",
  ])("has %j exactly", (quoted) => {
    expect(collectStrings(LETTERS_COPY)).toContain(quoted);
  });

  it("covers letters sealed with a backup key only (Requirement 7.6)", () => {
    expect(LETTERS_COPY.list.emptyBackupOnly).toMatch(/only a backup key/);
  });

  it("follows tone.md and neutrality.md", () => {
    expect(collectStrings(LETTERS_COPY).flatMap(toneProblems)).toEqual([]);
  });
});
