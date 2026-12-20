// Static-markup tests for the Wait card (spec 09, D5). Rendered with
// renderToStaticMarkup because the test environment is Node. Effects do not
// run here, so the countdown's live ticking and the single letter request at
// zero are pinned by the pure rules in unlock-in-place.test.ts.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { formatFingerprint } from "@/lib/seal-format";

import { LIVE_COPY } from "../copy";
import { formatLocalDateTime } from "../format";
import type { SealedState } from "../SealedView";

import styles from "../live.module.css";

import { LiveWaitStep } from "./LiveWaitStep";

// Calm_Mode is one switch in the motion context. Reduced motion turns it on as
// well, so the calm case below covers both settled-pose cases (spec 13, F4.4).
let calm = false;

vi.mock("@/components/ceremony/motion", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/components/ceremony/motion")>();
  return {
    ...actual,
    useCalmInForce: () => calm,
    useMotion: () => ({
      mode: calm ? "calm" : "full",
      setCalm: () => undefined,
    }),
  };
});

const OPENS_AT = "2026-11-08T00:00:00.000Z";
const OPENS_MS = Date.parse(OPENS_AT);

const sealed: SealedState = {
  tag: "sealed",
  letterId: "AAAAAAAAAAAAAAAAAAAAAA",
  sealedAt: "2026-11-07T12:00:00.000Z",
  opensAt: OPENS_AT,
  offsetMs: 0,
  factors: "passkey",
  envelopeHash: "a".repeat(64),
};

function render(
  step: "wait" | "testify" | "break" | "receipts",
  nowMs: number,
): string {
  return renderToStaticMarkup(
    createElement(LiveWaitStep, {
      state: sealed,
      appOrigin: "https://revenant.example",
      step,
      advanceTo: () => undefined,
      nowMs: () => nowMs,
    }),
  );
}

describe("LiveWaitStep on the Wait card (D5.1)", () => {
  it("shows the countdown and no flow before zero", () => {
    const html = render("wait", OPENS_MS - 60_000);
    expect(html).toContain('data-live-countdown="ticking"');
    expect(html).toContain(LIVE_COPY.countdown.replace("{seconds}", "60"));
    // The flow mounts only at zero, so its ceremony root is absent (D5.2).
    expect(html).not.toContain("data-ceremony");
  });

  it("offers no action before zero, so the card has one step left to show", () => {
    const html = render("wait", OPENS_MS - 60_000);
    expect(html).not.toContain("data-live-open");
    expect(html).not.toContain(LIVE_COPY.openLetter);
    expect(html).not.toContain("data-live-goto");
  });

  // Retired (spec 12, X1): this asserted that the flow's data-ceremony root
  // rendered inside the Wait step's markup at zero. The flow now portals into
  // the Reveal_Host, a sibling below the card, and react-dom/server cannot
  // render portals. The portal target is pinned by flowPortalTarget in
  // live-steps.test.ts, and the portal call by the source scan below.
  it("drops the countdown at zero and leaves the flow to the Reveal_Host", () => {
    const html = render("wait", OPENS_MS + 1_000);
    expect(html).not.toContain('data-live-countdown="ticking"');
    expect(html).not.toContain("data-ceremony");
  });

  it("offers Open your letter once the countdown has ended, as a button and not a link", () => {
    const html = render("wait", OPENS_MS + 1_000);
    expect(html).toMatch(/<button [^>]*data-live-open[^>]*>/);
    expect(html).toContain(LIVE_COPY.openLetter);
    expect(html).toContain(LIVE_COPY.countdownDone);
    expect(html).not.toContain('href="/l/AAAAAAAAAAAAAAAAAAAAAA"');
    expect(html).not.toContain("data-live-goto");
    expect(html).not.toContain(LIVE_COPY.goToLetter);
  });

  it("moves to Testify on the same page from Open your letter, with no navigation", () => {
    const source = readFileSync(
      join(process.cwd(), "src/components/live/stepper/LiveWaitStep.tsx"),
      "utf8",
    );
    expect(source).toMatch(/onClick=\{\(\) => advanceTo\("testify"\)\}/);
    expect(source).not.toContain("next/link");
    expect(source).not.toContain("<Link");
  });

  // Retired (spec 12, X1): this asserted data-ceremony in the Testify markup,
  // for the same reason as the zero case above. The rest of the check stays.
  it("keeps the wait content off Testify without the countdown or Open your letter", () => {
    const html = render("testify", OPENS_MS + 1_000);
    expect(html).not.toContain("data-live-open");
    expect(html).not.toContain('data-live-countdown="ticking"');
    expect(html).not.toContain("data-card");
  });
});

// Spec 12, X1. The flow is portalled into the Reveal_Host. The server renderer
// cannot render portals, so the portal call is pinned by reading the source.
describe("LiveWaitStep portals the flow into the Reveal_Host (X1)", () => {
  const source = readFileSync(
    join(process.cwd(), "src/components/live/stepper/LiveWaitStep.tsx"),
    "utf8",
  );

  it("uses createPortal with the host target from flowPortalTarget", () => {
    expect(source).toContain('import { createPortal } from "react-dom";');
    expect(source).toMatch(/flowPortalTarget\(host, step, done\)/);
    expect(source).toMatch(
      /createPortal\(\s*<OpeningFlow[\s\S]*?flowTarget,\s*\)/,
    );
  });

  it("no longer wraps the flow in the letter column", () => {
    expect(source).not.toContain("letterColumn");
  });

  // The portal sits in a fixed slot of the children, so its position never
  // changes between steps. Only the target decides whether it renders, and the
  // flow therefore mounts once and is not remounted on re-render (X1).
  it("keeps the portal in one fixed slot, gated only by the target", () => {
    expect(source).toMatch(/\{flowTarget !== null \? \(\s*createPortal\(/);
    expect(source).not.toMatch(/createPortal\([\s\S]*?step === "/);
    expect(source).not.toMatch(/createPortal\([\s\S]*?key=/);
  });

  it("takes the host only from the stepper's prop, never from a query", () => {
    expect(source).toContain("host?: HTMLElement | null;");
    expect(source).not.toMatch(/document\.(querySelector|getElementById)/);
  });
});

describe("LiveWaitStep rehearsal line (spec 11, L4)", () => {
  function renderWith(rehearsal: boolean | undefined): string {
    return renderToStaticMarkup(
      createElement(LiveWaitStep, {
        state: sealed,
        appOrigin: "https://revenant.example",
        step: "wait",
        advanceTo: () => undefined,
        nowMs: () => OPENS_MS - 60_000,
        rehearsal,
      }),
    );
  }

  it("shows the rehearsal line beside the countdown when the prop is set", () => {
    const html = renderWith(true);
    expect(html).toContain('data-live-rehearsal=""');
    expect(html).toContain(LIVE_COPY.rehearsalLine);
  });

  it("shows no rehearsal line when the prop is not set", () => {
    expect(renderWith(undefined)).not.toContain("data-live-rehearsal");
    expect(renderWith(false)).not.toContain(LIVE_COPY.rehearsalLine);
  });
});

// Issue #385: the seal break is a step of its own. The Wait card is not drawn
// there, so no countdown or key reminder shows, and the stepper passes the
// break step through without remounting the flow (see live-steps.test.ts).
describe("LiveWaitStep on the seal break step (issue #385)", () => {
  it("draws no countdown on the break step", () => {
    const html = render("break", OPENS_MS + 60_000);
    expect(html).not.toContain("data-live-countdown");
    expect(html).not.toContain("data-live-open");
  });
});

// Wait layout (spec 09): the sealed envelope view sits first, the countdown
// sits beneath it, and the Keep_Section sits below the view. The Ghost is held
// behind the envelope again (HeldGhost, the in-flow ghost). The fixed Wait ghost
// stays retired, so no fixed layer is drawn here.
describe("LiveWaitStep Wait layout markup", () => {
  function renderWait(rehearsal: boolean, nowMs: number): string {
    return renderToStaticMarkup(
      createElement(LiveWaitStep, {
        state: sealed,
        appOrigin: "https://revenant.example",
        step: "wait",
        advanceTo: () => undefined,
        nowMs: () => nowMs,
        rehearsal,
      }),
    );
  }

  const count = (html: string, needle: string): number =>
    html.split(needle).length - 1;

  it("draws the sealed envelope view with no fixed Wait ghost", () => {
    const html = renderWait(false, OPENS_MS - 60_000);
    expect(html).toContain("data-sealed-envelope-view");
    expect(html).not.toContain("data-live-ghost-layer");
  });

  it("orders the envelope view, then the countdown, then the Keep_Section", () => {
    const html = renderWait(false, OPENS_MS - 60_000);
    const view = html.indexOf("data-sealed-envelope-view");
    const countdown = html.indexOf('data-live-countdown="ticking"');
    const keep = html.indexOf("data-live-keep-section");
    expect(view).toBeGreaterThan(-1);
    expect(countdown).toBeGreaterThan(view);
    expect(keep).toBeGreaterThan(countdown);
  });

  it("shows the rehearsal line exactly once", () => {
    const html = renderWait(true, OPENS_MS - 60_000);
    expect(count(html, LIVE_COPY.rehearsalLine)).toBe(1);
    expect(count(html, "data-live-rehearsal")).toBe(1);
  });

  it("shows the opening time once on the Wait screen", () => {
    const html = renderWait(false, OPENS_MS - 60_000);
    const opensText = formatLocalDateTime(OPENS_AT);
    expect(opensText).not.toBe("");
    expect(count(html, opensText)).toBe(1);
    expect(html).not.toContain("data-live-opens-at");
  });

  it("shows the sealing Fingerprint once, in the Keep_Section", () => {
    const html = renderWait(false, OPENS_MS - 60_000);
    const fingerprint = formatFingerprint(sealed.envelopeHash);
    expect(fingerprint).not.toBeNull();
    expect(count(html, fingerprint ?? "")).toBe(1);
    expect(count(html, "data-live-card-fingerprint")).toBe(1);
  });

  it("shows no letter content, figures or recall questions", () => {
    const html = renderWait(true, OPENS_MS - 60_000);
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("<input");
    expect(html).not.toContain("data-figure");
    expect(html).not.toContain("data-recall");
  });
});

// Copy check for the rendered Wait step (spec 13, U6 and G1.7). Each Retired_Phrase
// from src/test/retired-phrases.test.ts that can reach the Wait card is listed
// here, so a regression on this page fails in this file.
describe("LiveWaitStep copy on the rendered Wait step (U6, G1.7)", () => {
  const RETIRED_ON_WAIT: readonly RegExp[] = [
    /pick up the letter/i,
    /seal the figures/i,
    /check your connection and reload the page/i,
    /fuel prices from the US or the EU/i,
    /what['\u2019]s on your mind right now\?/i,
    /rose[- ]tinted/i,
    /U\.S\. presidential election day/i,
    /European Parliament election/i,
  ];

  function visibleText(html: string): string {
    return html
      .replace(/<[^>]*>/g, " ")
      .replace(/&#x27;|&#39;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ");
  }

  const states: readonly { name: string; html: string }[] = [
    { name: "before zero, calm off", html: render("wait", OPENS_MS - 60_000) },
    { name: "at zero", html: render("wait", OPENS_MS + 1_000) },
  ];

  for (const { name, html } of states) {
    it(`shows no Retired_Phrase (${name})`, () => {
      const text = visibleText(html);
      for (const pattern of RETIRED_ON_WAIT) {
        expect(text).not.toMatch(pattern);
      }
    });

    it(`has no exclamation mark or scoring word (${name})`, () => {
      const text = visibleText(html);
      expect(text).not.toContain("!");
      expect(text).not.toMatch(/\b(accuracy|accurate|score|off by)\b/i);
    });

    it(`shows the U6 sentence exactly once (${name})`, () => {
      const text = visibleText(html);
      expect(text.split(LIVE_COPY.sealDrawnFrom).length - 1).toBe(1);
    });
  }
});

// The Ghost on the live Testify step (spec 13, F4.1 and F4.4). It is drawn in a
// box above the flow, with the risen pose (no sink attribute). Calm_Mode and
// reduced motion show the same settled pose, with no rise to play.
describe("LiveWaitStep draws the Ghost on the Testify step (F4)", () => {
  afterEach(() => {
    calm = false;
  });

  function renderTestify(nowMs: number): string {
    return renderToStaticMarkup(
      createElement(LiveWaitStep, {
        state: sealed,
        appOrigin: "https://revenant.example",
        step: "testify",
        advanceTo: () => undefined,
        nowMs: () => nowMs,
      }),
    );
  }

  it("draws the held Ghost inside the Testify ghost box in full motion", () => {
    const html = renderTestify(OPENS_MS + 1_000);
    expect(html).toContain("data-live-testify-ghost");
    expect(html).toContain("data-held-ghost");
    expect(html).toContain("data-held-pit");
  });

  it("shows the risen pose with no sink attribute in full motion", () => {
    const html = renderTestify(OPENS_MS + 1_000);
    expect(html).not.toContain("data-sink=");
  });

  it("shows the same risen pose under Calm_Mode and reduced motion, with the Ghost still present", () => {
    calm = true;
    const html = renderTestify(OPENS_MS + 1_000);
    expect(html).toContain("data-live-testify-ghost");
    expect(html).toContain("data-held-ghost");
    expect(html).not.toContain("data-sink=");
    expect(html).not.toContain('data-sink="sinking"');
    expect(html).not.toContain('data-sink="sunk"');
  });

  it("draws no Testify ghost on the Wait step", () => {
    const html = renderToStaticMarkup(
      createElement(LiveWaitStep, {
        state: sealed,
        appOrigin: "https://revenant.example",
        step: "wait",
        advanceTo: () => undefined,
        nowMs: () => OPENS_MS - 60_000,
      }),
    );
    expect(html).not.toContain("data-live-testify-ghost");
  });

  it("draws no Testify ghost on the seal break step", () => {
    const html = renderToStaticMarkup(
      createElement(LiveWaitStep, {
        state: sealed,
        appOrigin: "https://revenant.example",
        step: "break",
        advanceTo: () => undefined,
        nowMs: () => OPENS_MS + 1_000,
      }),
    );
    expect(html).not.toContain("data-live-testify-ghost");
  });
});

// Spec 15, R9.5. The opening flow is split out of the /demo/live first-load
// bundle: LiveWaitStep loads it with next/dynamic, not a static import.
describe("LiveWaitStep loads the opening flow with next/dynamic", () => {
  const source = readFileSync(
    join(process.cwd(), "src/components/live/stepper/LiveWaitStep.tsx"),
    "utf8",
  );

  it("imports next/dynamic and loads OpeningFlow through an import()", () => {
    expect(source).toContain('import dynamic from "next/dynamic";');
    expect(source).toMatch(
      /dynamic\(\s*\(\)\s*=>\s*import\("@\/components\/reveal\/OpeningFlow"\)/,
    );
  });

  it("has no static import of OpeningFlow", () => {
    expect(source).not.toMatch(/import\s*\{\s*OpeningFlow\s*\}\s*from/);
  });
});

// Spec 17 regression on /demo/live: the wrapper kept the Wait panel's frame on
// Remember, Break the seal and Receipts, where the flow is portalled out of it.
// The frame drew an empty outlined box under "Seal your own letter".
describe("LiveWaitStep wrapper frame", () => {
  it("frames the panel on the Wait step only", () => {
    const wrapperClass = (html: string) => /data-live-wait/.test(html) ? /^<div class="([^"]*)" data-live-wait/.exec(html)?.[1] : undefined;
    const wait = wrapperClass(render("wait", OPENS_MS - 60_000));
    expect(styles.deskPanel).toBeTruthy();
    expect(styles.deskSlot).toBeTruthy();
    expect(wait).toBe(styles.deskPanel);
    for (const step of ["testify", "break", "receipts"] as const) {
      const cls = wrapperClass(render(step, OPENS_MS + 60_000));
      expect(cls).toBe(styles.deskSlot);
      expect(cls).not.toBe(styles.deskPanel);
    }
  });

  it("sets the desk colours on the text and controls outside the letter card", () => {
    const html = render("wait", OPENS_MS - 60_000);
    const onDesk = (attr: string) =>
      new RegExp(`class="[^"]*\\b${styles.onDesk}\\b[^"]*"[^>]*${attr}`).test(html);
    expect(onDesk('data-live-countdown="ticking"')).toBe(true);
    expect(onDesk("data-live-ics")).toBe(true);
  });
});

// The Wait step already shows the Demo label on the Write step's header, so the
// backup key card on this step hides its own label (A5). The Keep step on /seal
// renders the card with its label and is not changed by this.
describe("LiveWaitStep hides the Demo label on the backup key card (A5)", () => {
  const KEY = "3ABC-DEFG-HJKM-NPQR-STVW-XYZ0-12A";

  function renderBackupWait(): string {
    return renderToStaticMarkup(
      createElement(LiveWaitStep, {
        state: { ...sealed, factors: "backup" },
        appOrigin: "https://revenant.example",
        step: "wait",
        advanceTo: () => undefined,
        nowMs: () => OPENS_MS - 60_000,
        getBackupKeyText: () => KEY,
        simulated: true,
      }),
    );
  }

  it("renders the backup key card on the Wait step", () => {
    expect(renderBackupWait()).toContain("data-live-backup-card");
  });

  it("has no [data-demo-label] inside the backup key card", () => {
    const html = renderBackupWait();
    const start = html.indexOf("data-live-backup-card");
    const card = html.slice(start, html.indexOf("</section>", start));
    expect(card).not.toContain("data-demo-label");
  });
});
