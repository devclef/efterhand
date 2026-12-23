import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LiveLockNote } from "./LiveLockNote";
import { LIVE_COPY } from "./copy";

/**
 * The lock note in the live Close (spec 06, R18.6; issue #384 X3): the once-only
 * lock sentence, no link, and copy that carries no exclamation mark and no
 * judgement of the testimony.
 */

function render(): string {
  return renderToStaticMarkup(createElement(LiveLockNote));
}

describe("LiveLockNote: the lock sentence", () => {
  it("renders the sentence 'This letter was locked for 30 seconds.' exactly once", () => {
    expect(LIVE_COPY.lockNote).toBe("This letter was locked for 30 seconds.");
    expect(render().split(LIVE_COPY.lockNote).length - 1).toBe(1);
  });

  it("links to no example letter", () => {
    expect(render()).not.toContain("<a");
  });
});

describe("LiveLockNote: copy rules", () => {
  it("carries no exclamation mark", () => {
    expect(render()).not.toContain("!");
  });

  it("says nothing about whether any number changed or about the testimony", () => {
    const text = render().replace(/<[^>]+>/g, " ").toLowerCase();
    const judgementWords = [
      "chang",
      "rose",
      "rise",
      "fell",
      "fall",
      "drop",
      "increase",
      "decrease",
      "went up",
      "went down",
      "same",
      "different",
      "higher",
      "lower",
      "right",
      "wrong",
      "accurate",
      "close",
      "misremember",
    ];
    for (const word of judgementWords) {
      expect(text, `judgement wording "${word}"`).not.toContain(word);
    }
  });
});
