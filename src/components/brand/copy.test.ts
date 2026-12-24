// Feature: 09-demo-polish (Brand_Copy)
//
// Asserts each Brand_Copy string and the row counts, exactly as design.md
// "Copy" gives them.

import { describe, expect, it } from "vitest";
import { BRAND_COPY, TAGLINE_KEPT_TOGETHER } from "./copy";

describe("BRAND_COPY", () => {
  it("has the issue #4 tagline exactly", () => {
    expect(BRAND_COPY.tagline).toBe("Memory drifts with time. A sealed letter doesn't.");
  });

  it("keeps a phrase together that ends the tagline", () => {
    expect(TAGLINE_KEPT_TOGETHER).toBe("letter doesn't.");
    expect(BRAND_COPY.tagline.endsWith(TAGLINE_KEPT_TOGETHER)).toBe(true);
  });

  it("has the hero sentence exactly", () => {
    expect(BRAND_COPY.heroSentence).toBe(
      "Seal what you believe now, a goal, a worry, a decision. When it opens, you remember first, then read what you wrote.",
    );
  });

  it("has four ritual steps in order, with their lines", () => {
    expect(BRAND_COPY.ritualSteps).toHaveLength(4);
    expect(BRAND_COPY.ritualSteps).toEqual([
      {
        name: "Write",
        line: "A letter to your future self, plain text. Add up to three questions, answer them now, and add an optional receipt.",
      },
      {
        name: "Press the seal",
        line: "Lock the letter with your passkey. It stays locked until the date you choose.",
      },
      {
        name: "Remember",
        line: "When it opens, write what you think you answered, before a word is shown.",
      },
      {
        name: "Receipts",
        line: "What you remembered beside what you wrote, then any numbers then and now.",
      },
    ]);
  });

  it("names no demo, rehearsal or seconds-long lock in any ritual step (issue #31)", () => {
    for (const step of BRAND_COPY.ritualSteps) {
      const text = `${step.name} ${step.line}`;
      expect(text).not.toMatch(/demo|rehears|seconds?\b|\b30\b/i);
    }
  });

  it("does not offer Seal the figures as a step name", () => {
    expect(BRAND_COPY.ritualSteps.map((step) => step.name)).not.toContain(
      "Seal the figures",
    );
  });

  it("has four seal mapping rows in README order", () => {
    expect(BRAND_COPY.sealMapping).toHaveLength(4);
    expect(BRAND_COPY.sealMapping).toEqual([
      {
        seal: "Wax that shows whether it was broken",
        product: "A SHA-256 hash of the sealed envelope, plus the AES-GCM tag",
      },
      {
        seal: "The folded paper that hides the page",
        product: "AES-GCM encryption in your browser; the server stores ciphertext, never the letter text",
      },
      {
        seal: "The signet ring that made it yours",
        product: "A passkey (WebAuthn PRF), with an optional backup key card",
      },
      {
        seal: "The archivist who won't open it early",
        product: "A server time lock that releases its half of the key on the opening date",
      },
    ]);
  });
});
