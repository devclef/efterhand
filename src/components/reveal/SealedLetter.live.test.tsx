import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SealedLetter } from "./SealedLetter";
import { LIVE_COPY } from "./copy";
import { formatLocalDateTime } from "@/components/live/format";
import { WaxSeal, normaliseWaxSealIds } from "@/components/ui/WaxSeal";
import type { Opened } from "./opening-machine";
import type { PayloadV1 } from "@/lib/seal-format";

/**
 * Stage 2 of a letter (spec 06, R18.2). It shows one seal line
 * from LIVE_COPY and the letter text, and none of the demo wording.
 */

const LETTER_TEXT = "A live letter, written by its reader.\nSecond line.";

const PAYLOAD = {
  format_version: 1,
  letter_text: LETTER_TEXT,
  metrics: [],
  figures: [],
  recall_questions: [],
} as unknown as PayloadV1;

const OPENED: Opened = {
  letterId: "letter-live-1",
  header: {
    sealedAt: "2026-10-01T09:30:00.000Z",
    opensAt: "2026-11-05T00:00:00.000Z",
  },
  payload: PAYLOAD,
  openingKey: {} as unknown as CryptoKey,
  envelopeHash:
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
};

function render(): string {
  return normaliseWaxSealIds(
    renderToStaticMarkup(
      createElement(SealedLetter, { opened: OPENED }),
    ),
  );
}

/** The seal markup for one pattern key, so tests can match it in the page. */
function sealMarkup(patternKey: string): string {
  return normaliseWaxSealIds(
    renderToStaticMarkup(createElement(WaxSeal, { patternKey, size: 48 })),
  );
}

const LIVE_LETTER_ID = "live-letter-seal-key";
const OTHER_KEY = "another-key";

describe("SealedLetter (R18.2)", () => {
  it("draws the one seal for a live letter, the same markup for any pattern key (R10.10)", () => {
    const html = normaliseWaxSealIds(
      renderToStaticMarkup(
        createElement(SealedLetter, {
          opened: OPENED,
          letterId: LIVE_LETTER_ID,
        }),
      ),
    );
    expect(html).toContain(sealMarkup(LIVE_LETTER_ID));
    expect(html).toContain(sealMarkup(OTHER_KEY));
  });

  it("renders no seal when letterId is absent", () => {
    const html = render();
    expect(html).not.toContain(sealMarkup(OTHER_KEY));
    expect(html).not.toContain(sealMarkup(LIVE_LETTER_ID));
  });

  it("shows the local seal line from LIVE_COPY.sealedOn", () => {
    const html = render();
    const expected = LIVE_COPY.sealedOn.replace(
      "{sealedAt}",
      formatLocalDateTime(OPENED.header.sealedAt),
    );
    expect(html).toContain(expected);
  });

  it("keeps the letter text in the plain-text element", () => {
    const html = render();
    expect(html).not.toContain("data-ink-text");
    expect(html).toContain("A live letter, written by its reader.");
    expect(html).toContain("Second line.");
  });

  it("carries none of the demo wording", () => {
    const html = render();
    expect(html).not.toContain("Written as of");
    expect(html).not.toContain("Prepared later as a demo");
    expect(html).not.toContain("A demo letter.");
  });

});
