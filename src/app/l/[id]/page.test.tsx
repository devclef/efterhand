import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LIVE_COPY } from "@/components/live/copy";
import { REVEAL_COPY } from "@/components/reveal/copy";
import { UI_COPY } from "@/components/ui/copy";

/**
 * Tests for the Letter_Page server component at `/l/[id]`. The page calls `notFound()` unless the segment is a letter ID, and
 * imports no crypto or database module. The fetch guard fails any request made
 * during render.
 */

const { notFound } = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("next/navigation", () => ({ notFound }));

import LetterPage from "./page";
import LetterNotFound from "./not-found";

const here = dirname(fileURLToPath(import.meta.url));
// A made-up ID in the real shape: 22 base64url characters for 16 bytes.
const VALID_ID = "TestLetterTestLetter0A";

beforeEach(() => {
  notFound.mockClear();
  vi.stubGlobal("fetch", () => {
    throw new Error("the Letter_Page must not fetch during render");
  });
});

describe("/l/[id] page", () => {
  it("calls notFound() for a segment that is not a letter ID", async () => {
    await expect(
      LetterPage({ params: Promise.resolve({ id: "not-a-letter" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it("renders the live flow for a letter ID without calling notFound()", async () => {
    const element = await LetterPage({
      params: Promise.resolve({ id: VALID_ID }),
    });
    expect(notFound).not.toHaveBeenCalled();
    const markup = renderToStaticMarkup(element);
    // LiveLetter renders nothing on the server. It reads the backup key from
    // the fragment in its mount effect and renders the flow after that, so the
    // loading scene is absent from the static markup.
    expect(markup).not.toContain(
      REVEAL_COPY.loading.replace(/'/g, "&#x27;"),
    );
    // No passkey control before the Server_Secret is released.
    expect(markup).not.toContain(LIVE_COPY.unlockPasskey);
  });

  it("loads no Scene, Top_Bar or ghost for the page itself (spec 22)", async () => {
    // Still sealed and Unlock have the new look. The Scene comes only with
    // Remember and the reveal (CeremonyFlow), so the page imports none of it.
    const source = readFileSync(resolve(here, "page.tsx"), "utf8");
    expect(source).not.toMatch(/ceremony\/scene/);
    expect(source).not.toMatch(/SceneShell/);
    const markup = renderToStaticMarkup(
      await LetterPage({ params: Promise.resolve({ id: VALID_ID }) }),
    );
    expect(markup).not.toContain("data-topbar");
    expect(markup).not.toContain("data-ghost");
    expect(markup).not.toContain("<canvas");
    expect(markup).not.toContain("data-demo-label");
  });

  it("passes APP_ORIGIN, without a trailing slash, to the flow for the calendar file", async () => {
    vi.stubEnv("APP_ORIGIN", " https://letters.test/ ");
    try {
      const element = (await LetterPage({
        params: Promise.resolve({ id: VALID_ID }),
      })) as { props: { letterId: string; appOrigin: string } };
      expect(element.props).toEqual({ letterId: VALID_ID, appOrigin: "https://letters.test" });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("keeps the Unlock, Remember and Receipts step names for the old-look steps", () => {
    expect(REVEAL_COPY.letterTrackSteps).toEqual(["Unlock", "Remember", "Receipts"]);
  });

  it("imports no crypto module and no database module (R17.1)", () => {
    const source = readFileSync(resolve(here, "page.tsx"), "utf8");
    expect(source).not.toMatch(/@\/lib\/crypto/);
    expect(source).not.toMatch(/letter-store/);
    expect(source).not.toMatch(/@\/lib\/db/);
  });
});

describe("/l/[id] not-found page", () => {
  it("shows the letter-not-found copy and links to / and /seal", () => {
    const markup = renderToStaticMarkup(createElement(LetterNotFound));
    expect(markup).toContain(
      LIVE_COPY.letterNotFound.replace(/'/g, "&#x27;"),
    );
    expect(markup).toContain('href="/seal"');
    expect(markup).toContain(`href="/">${UI_COPY.branded.homeLink}<`);
  });
});
