import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { OpeningFlow, loadKeyStep } from "@/components/reveal/OpeningFlow";
import type { FlowState } from "@/components/reveal/opening-machine";
import { OPEN_COPY } from "./copy";

/**
 * The Unlock screen's code fails to load (issue 135). Its module is mocked to
 * throw, so the dynamic import rejects as a lost chunk would. The page then
 * says what happened and offers "Try again", in place of drawing nothing.
 */

vi.mock("@/components/live/UnlockView", () => {
  throw new Error("chunk did not load");
});

vi.mock("@/components/reveal/useOpeningFlow", () => ({
  useOpeningFlow: () => ({
    state: {
      tag: "awaiting_key",
      envelope: {},
      envelopeHash: "h",
      unlock: { passkey: null, backup: true },
      notice: null,
    } satisfies FlowState,
    look: null,
    retry: () => {},
    live: { unlock: { ready: true, passkey: () => {}, backup: () => {} } },
  }),
}));

describe("a failed Unlock chunk", () => {
  it("shows a plain message and Try again", async () => {
    await expect(loadKeyStep()).rejects.toThrow();
    const html = renderToStaticMarkup(
      createElement(OpeningFlow, { letterId: "TestLetterTestLetter0A" }),
    );
    expect(html).toContain('data-look="22"');
    expect(html).toMatch(new RegExp(`<h1[^>]*>${OPEN_COPY.loadFailedHeading}</h1>`));
    expect(html).toContain(OPEN_COPY.loadFailed);
    expect(html).toMatch(/<button[^>]*data-primary=""[^>]*>Try again<\/button>/);
    expect(html).not.toContain('name="backup-key"');
  });
});
