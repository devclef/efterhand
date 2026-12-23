import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CEREMONY_COPY } from "@/components/ceremony/copy";
import { DemoChipReportContext } from "@/components/ceremony/scene/DemoChipContext";
import { LIVE_COPY } from "@/components/live/copy";
import { OpeningFlow } from "@/components/reveal/OpeningFlow";
import { REVEAL_COPY } from "@/components/reveal/copy";
import { UI_COPY } from "@/components/ui/copy";
import { RETIRED_LETTER_IDS } from "@/lib/personas";

// The effect toggle and the flow override are off unless a test turns them on.
// With both off, the real React effect and the real opening hook run, so the
// other tests in this file see the same behaviour as before.
const flow = vi.hoisted(() => ({
  effects: false,
  override: undefined as Record<string, unknown> | undefined,
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useEffect: (effect: () => void | (() => void), deps?: unknown[]) => {
      if (flow.effects) {
        // Runs the effect during this static render, so the demo chip report
        // is observable without a browser.
        effect();
        return;
      }
      actual.useEffect(effect, deps);
    },
  };
});

vi.mock("@/components/reveal/useOpeningFlow", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/reveal/useOpeningFlow")>();
  return {
    ...actual,
    useOpeningFlow: (...args: Parameters<typeof actual.useOpeningFlow>) =>
      (flow.override ?? actual.useOpeningFlow(...args)) as ReturnType<
        typeof actual.useOpeningFlow
      >,
  };
});

/**
 * Tests for the Letter_Page server component at `/l/[id]` (spec 06 task 8,
 * R17.1). The page calls `notFound()` unless the segment is a letter ID, and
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
// A real letter ID shape, the same one the persona list uses.
const VALID_ID = RETIRED_LETTER_IDS[0];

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
    // loading scene is absent from the static markup (R21.6).
    expect(markup).not.toContain(
      REVEAL_COPY.loading.replace(/'/g, "&#x27;"),
    );
    // No passkey control before the Server_Secret is released (R17.2).
    expect(markup).not.toContain(LIVE_COPY.unlockPasskey);
  });

  it("renders no Ghost and no Soil on the live flow (spec 07 task 2)", () => {
    // The live flow is the same OpeningFlow the persona page uses, minus the
    // persona-only scene. Its loading view is the server markup: the Ghost, the
    // Soil strip and the Soil canvas must all be absent.
    const markup = renderToStaticMarkup(
      createElement(OpeningFlow, {
        letterId: VALID_ID,
        personaName: LIVE_COPY.regionLabel,
        mode: "live",
      }),
    );
    expect(markup).toContain('data-ceremony="');
    expect(markup).not.toContain("data-ghost-box");
    expect(markup).not.toContain("data-soil-strip");
    expect(markup).not.toContain("<canvas");
    // The envelope sits inline at the top of the column at 22rem (live only).
    expect(markup).toContain("min(84vw, 22rem)");
    expect(markup).not.toContain("Written as of");
    expect(markup).not.toContain("Prepared later as a demo");
    expect(markup).not.toContain("Sealed for the demo on");
  });

  it("puts Motion_Control inside the Top_Bar on the letter page", async () => {
    const element = await LetterPage({
      params: Promise.resolve({ id: VALID_ID }),
    });
    const markup = renderToStaticMarkup(element);
    const header = markup.match(/<header[\s\S]*?<\/header>/)?.[0] ?? "";
    expect(header).toContain("data-topbar");
    expect(header).toMatch(/data-topbar-slot="calm"/);
    expect(header).toContain(CEREMONY_COPY.calmOn);
  });

  it("renders no Calm control inside the live region (controls=host)", () => {
    const markup = renderToStaticMarkup(
      createElement(OpeningFlow, {
        letterId: VALID_ID,
        personaName: LIVE_COPY.regionLabel,
        mode: "live",
      }),
    );
    expect(markup).toContain('data-ceremony="');
    expect(markup).not.toContain(CEREMONY_COPY.calmOn);
    expect(markup).not.toContain(CEREMONY_COPY.calmOff);
  });

  it("shows no Demo chip in the Top_Bar for a real letter's page", async () => {
    const element = await LetterPage({
      params: Promise.resolve({ id: VALID_ID }),
    });
    const markup = renderToStaticMarkup(element);
    const header = markup.match(/<header[\s\S]*?<\/header>/)?.[0] ?? "";
    expect(header).not.toMatch(/data-topbar-slot="chip"/);
    expect(markup).not.toContain("data-demo-label");
  });

  it("shows exactly one Step_Track named Unlock, Remember and Receipts", () => {
    const markup = renderToStaticMarkup(
      createElement(OpeningFlow, {
        letterId: VALID_ID,
        personaName: LIVE_COPY.regionLabel,
        mode: "live",
      }),
    );
    expect(markup.match(/data-step-track/g)?.length ?? 0).toBe(1);
    for (const name of ["Unlock", "Remember", "Receipts"]) {
      expect(markup).toContain(name);
    }
    expect(REVEAL_COPY.letterTrackSteps).toEqual(["Unlock", "Remember", "Receipts"]);
  });

  it("imports no crypto module and no database module (R17.1)", () => {
    const source = readFileSync(resolve(here, "page.tsx"), "utf8");
    expect(source).not.toMatch(/@\/lib\/crypto/);
    expect(source).not.toMatch(/letter-store/);
    expect(source).not.toMatch(/@\/lib\/db/);
  });
});

describe("/l/[id] live flow reports the Demo chip", () => {
  beforeEach(() => {
    flow.effects = true;
  });
  afterEach(() => {
    flow.effects = false;
    flow.override = undefined;
  });

  it("a live demo letter's flow sets the Demo chip once and draws no data-demo-label", () => {
    flow.override = { state: { tag: "loading" }, live: { demo: true } };
    const report = vi.fn();
    const markup = renderToStaticMarkup(
      createElement(
        DemoChipReportContext.Provider,
        { value: report },
        createElement(OpeningFlow, {
          letterId: VALID_ID,
          personaName: LIVE_COPY.regionLabel,
          mode: "live",
        }),
      ),
    );
    expect(report).toHaveBeenCalledWith(true);
    expect(report).toHaveBeenCalledTimes(1);
    expect(markup).not.toContain("data-demo-label");
  });

  it("a real letter's flow sets nothing", () => {
    flow.override = { state: { tag: "loading" }, live: { demo: false } };
    const report = vi.fn();
    const markup = renderToStaticMarkup(
      createElement(
        DemoChipReportContext.Provider,
        { value: report },
        createElement(OpeningFlow, {
          letterId: VALID_ID,
          personaName: LIVE_COPY.regionLabel,
          mode: "live",
        }),
      ),
    );
    expect(report).not.toHaveBeenCalled();
    expect(markup).not.toContain("data-demo-label");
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
