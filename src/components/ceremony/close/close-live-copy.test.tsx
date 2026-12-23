// Feature: 11-any-letter, issue #384 (X3): the live Close is honest and legible.
//
// Copy evidence for the live Close as a reader sees it. The tests render the
// real `Close` (kind "live") and check the rendered text, not only the string
// constant.
//
// Copy files this change touched, named so the tone check is traceable:
// - src/components/live/copy.ts: LIVE_COPY.lockNote, the one string the live
//   Close renders.
// - src/components/reveal/copy.ts: REVEAL_COPY.lockNote and lockNoteLink were
//   removed; the live Close no longer reads them.
// The rule sources are .kiro/specs/11-any-letter/design.md (Copy) and
// src/test/retired-phrases.test.ts (RETIRED_PHRASES). This file repeats that
// phrase list because the list is not exported.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { REVEAL_COPY } from "@/components/reveal/copy";
import { LIVE_COPY } from "@/components/live/copy";

import { Close } from "./Close";

const LOCK_SENTENCE = "This letter was locked for 30 seconds.";

/** The visible text of the markup: every tag removed. */
function textOf(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function renderLive(): string {
  return renderToStaticMarkup(createElement(Close, { kind: "live" }));
}

function countOf(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

/** Retired phrases from src/test/retired-phrases.test.ts that can reach this Close. */
const RETIRED_PHRASES: readonly string[] = [
  "your past self returns with the receipts",
  "rose-tinted",
  "pick up the letter",
  "check your connection and reload the page",
  "press and hold the seal to break it, or use the button below.",
  "seal the figures",
  "fuel prices from the us or the eu",
  "what's on your mind right now?",
];

const SCORING_WORDS_ALWAYS = ["accuracy", "score", "off by"];
const SCORING_WORDS_SCENE = ["close", "right", "wrong", "near"];
const MAX_SENTENCE_WORDS = 25;

describe("live Close: the once-only lock sentence", () => {
  it("shows 'This letter was locked for 30 seconds.' exactly once, and nothing else", () => {
    expect(LIVE_COPY.lockNote).toBe(LOCK_SENTENCE);
    expect(countOf(renderLive(), LOCK_SENTENCE)).toBe(1);
    expect(textOf(renderLive())).toBe(LOCK_SENTENCE);
  });

  it("links to no example letter", () => {
    expect(renderLive()).not.toContain("<a");
    expect(LIVE_COPY).not.toHaveProperty("lockNoteComparison");
    expect(LIVE_COPY).not.toHaveProperty("lockNoteLink");
  });
});

describe("live Close: the retired reveal keys are gone", () => {
  it("removes lockNote and lockNoteLink from REVEAL_COPY (src/components/reveal/copy.ts)", () => {
    expect("lockNote" in REVEAL_COPY).toBe(false);
    expect("lockNoteLink" in REVEAL_COPY).toBe(false);
  });
});

describe("live Close: copy rules (tone.md, neutrality.md)", () => {
  it("has no exclamation mark", () => {
    expect(renderLive()).not.toContain("!");
    expect(textOf(renderLive())).not.toContain("!");
  });

  it("has no retired phrase", () => {
    const text = textOf(renderLive()).toLowerCase();
    for (const phrase of RETIRED_PHRASES) {
      expect(text, `retired phrase "${phrase}"`).not.toContain(phrase);
    }
  });

  it("has no scoring word", () => {
    const text = textOf(renderLive());
    for (const word of [...SCORING_WORDS_ALWAYS, ...SCORING_WORDS_SCENE]) {
      const pattern = new RegExp(`\\b${word}\\b`, "i");
      expect(pattern.test(text), `scoring word "${word}"`).toBe(false);
    }
  });

  it(`has no sentence over ${MAX_SENTENCE_WORDS} words`, () => {
    const text = textOf(renderLive());
    for (const sentence of text.split(/[.?]\s*/)) {
      const words = sentence
        .trim()
        .split(/\s+/)
        .filter((w) => w.length > 0);
      expect(words.length, `"${sentence}"`).toBeLessThanOrEqual(
        MAX_SENTENCE_WORDS,
      );
    }
  });

  it("names no change and grades no testimony", () => {
    const text = textOf(renderLive()).toLowerCase();
    for (const word of [
      "changed",
      "rose",
      "fell",
      "higher",
      "lower",
      "accurate",
      "misremember",
    ]) {
      expect(text, `judgement wording "${word}"`).not.toContain(word);
    }
  });
});
