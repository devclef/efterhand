// Feature: spec 14 B1 (task 12.2)
//
// Markup tests for the Top_Bar slots (spec 14 B1.1 to B1.4). They render the
// real TopBar and SceneShell with renderToStaticMarkup, in the node environment.
// The motion mode and the Skip registration come from mocks, so the Skip state
// can be set per test.
//
// Covered: slot order on every Stage and on /, the index variant,
// /demo/live and /how-it-is-sealed; the reserved Skip slot while no sequence is
// registered, and a live Skip first in the group while one is; no disabled
// control anywhere; the /l/[id] bar with no Calm, sound or Skip; and controls="none" rendering none of them.
//
// The Demo chip and the no-backdrop checks for /how-it-is-sealed belong to
// task 16, so they are not asserted here.
//
// Changed for spec 15 Requirement 5.1: Skip is no longer rendered disabled. The
// old tests expected a disabled Skip last in the group; they now expect the
// reserved slot first while idle, and a live Skip first while a sequence runs.

import type { ReactNode } from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { CEREMONY_COPY } from "../copy";
import type { Stage } from "../stages";
import { SceneShell, type SceneShellProps } from "./SceneShell";
import { TopBar, type TopBarSound } from "./TopBar";

let skipActive = false;

vi.mock("../motion", () => ({
  useMotion: () => ({ mode: "full", setCalm: vi.fn() }),
  MotionProvider: ({ children }: { children: ReactNode }) => children,
}));

vi.mock("../skip", () => ({
  useSequence: () => ({
    hasActive: skipActive,
    register: () => () => {},
    skipAll: vi.fn(),
  }),
  SkipProvider: ({ children }: { children: ReactNode }) => children,
}));

/** Every Stage, in the order the reveal reaches them. */
const ALL_STAGES: Stage[] = [
  "emerging",
  "sealed",
  "envelope",
  "recall",
  "marks",
  "seal",
  "letter",
  "figures",
  "close",
  "error",
];

const SOUND: TopBarSound = { enabled: false, onChange: () => {} };
const SKIP = CEREMONY_COPY.skip;

function renderTopBar(
  props: Parameters<typeof TopBar>[0],
  active = false,
): string {
  skipActive = active;
  return renderToStaticMarkup(createElement(TopBar, props));
}

function renderShell(props: SceneShellProps, active = false): string {
  skipActive = active;
  return renderToStaticMarkup(createElement(SceneShell, props));
}

/** The header (the Top_Bar) from a full page markup. */
function headerOf(html: string): string {
  const match = html.match(/<header[\s\S]*?<\/header>/);
  if (!match) throw new Error("no Top_Bar header in the markup");
  return match[0];
}

/** The data-topbar-slot names in the order they appear in the header. */
function slotOrder(header: string): string[] {
  return [...header.matchAll(/data-topbar-slot="([a-z]+)"/g)].map((m) => m[1]);
}

/** The index of the reserved Skip slot (the empty placeholder), or -1. */
function reserveAt(header: string): number {
  return header.indexOf("data-topbar-reserve");
}

/** The opening tag of the Skip button. */
function skipTag(header: string): string {
  const match = header.match(/<button[^>]*data-topbar-slot="skip"[^>]*>/);
  if (!match) throw new Error("no Skip button in the Top_Bar");
  return match[0];
}

const child = createElement("p", null, "CHILD_CONTENT");

describe("Top_Bar slot order (spec 14 B1.1, spec 15 R5.1)", () => {
  it("renders the bar in the order wordmark, chip, Calm, sound on every Stage while no sequence runs", () => {
    for (const stage of ALL_STAGES) {
      const header = headerOf(
        renderTopBar({ stage, sound: SOUND }),
      );
      expect(slotOrder(header), `${stage} order`).toEqual([
        "wordmark",
        "chip",
        "calm",
        "sound",
      ]);
    }
  });

  it("puts the live Skip first in the group, before Calm and sound, while a sequence runs", () => {
    for (const stage of ALL_STAGES) {
      const header = headerOf(
        renderTopBar({ stage, sound: SOUND }, true),
      );
      expect(slotOrder(header), `${stage} order`).toEqual([
        "wordmark",
        "chip",
        "skip",
        "calm",
        "sound",
      ]);
    }
  });

  it("reserves the Skip slot before Calm while no sequence runs", () => {
    const header = headerOf(
      renderTopBar({ sound: SOUND }),
    );
    expect(reserveAt(header)).toBeGreaterThanOrEqual(0);
    expect(reserveAt(header)).toBeLessThan(
      header.indexOf('data-topbar-slot="calm"'),
    );
  });

  it("renders the landing bar in the order wordmark, chip, Calm", () => {
    const header = headerOf(
      renderShell({ variant: "landing", children: child }),
    );
    expect(slotOrder(header)).toEqual(["wordmark", "chip", "calm"]);
  });

  it("renders the /demo bar in the order wordmark, chip, Calm", () => {
    const header = headerOf(renderShell({ variant: "index", children: child }));
    expect(slotOrder(header)).toEqual(["wordmark", "chip", "calm"]);
  });

  it("renders the /demo/live bar in the order wordmark, chip, Calm", () => {
    const header = headerOf(
      renderShell({
        variant: "plain",
        demo: true,
        backdrop: true,
        children: child,
      }),
    );
    expect(slotOrder(header)).toEqual(["wordmark", "chip", "calm"]);
  });

  it("renders the /how-it-is-sealed bar in slot order without the chip", () => {
    // Only the slot order is checked here (task 16 owns the Demo chip and the
    // no-backdrop checks).
    const header = headerOf(
      renderShell({ variant: "plain", demo: false, children: child }),
    );
    expect(slotOrder(header)).toEqual(["wordmark", "calm"]);
  });
});

describe("Top_Bar Skip (spec 15 R5.1, no disabled control)", () => {
  it("renders no Skip control on any Stage while no sequence is registered", () => {
    for (const stage of ALL_STAGES) {
      const header = headerOf(
        renderTopBar({ stage, sound: SOUND }),
      );
      expect(header, `${stage} Skip`).not.toContain('data-topbar-slot="skip"');
    }
  });

  it("renders Skip enabled, last-marked off, while a sequence is registered", () => {
    const header = headerOf(renderTopBar({}, true));
    expect(skipTag(header)).not.toMatch(/disabled/);
    expect(skipTag(header)).toContain(`aria-label="${SKIP}"`);
  });

  it("never renders a disabled control in any Top_Bar", () => {
    const shells: SceneShellProps[] = [
      { variant: "landing", children: child },
      { variant: "index", children: child },
      { variant: "plain", demo: true, backdrop: true, children: child },
      { variant: "plain", demo: false, children: child },
    ];
    for (const props of shells) {
      const header = headerOf(renderShell(props));
      expect(header).not.toMatch(/disabled/);
    }
    for (const stage of ALL_STAGES) {
      const header = headerOf(
        renderTopBar({ stage, sound: SOUND }),
      );
      expect(header, `${stage} disabled`).not.toMatch(/disabled/);
    }
  });

  it("gives Skip the accessible name from the copy while it runs", () => {
    const header = headerOf(renderTopBar({}, true));
    expect(skipTag(header)).toContain(`aria-label="${SKIP}"`);
  });
});

describe('the /l/[id] bar and controls="none" (spec 14 B1)', () => {
  it('renders no Calm, sound or Skip on the letter page (controls="none")', () => {
    const header = headerOf(
      renderShell({
        variant: "plain",
        demo: false,
        controls: "none",
        children: child,
      }),
    );
    expect(header).not.toMatch(/data-topbar-slot="calm"/);
    expect(header).not.toMatch(/data-topbar-slot="sound"/);
    expect(header).not.toMatch(/data-topbar-slot="skip"/);
    expect(header).not.toContain(CEREMONY_COPY.calmOn);
    expect(header).not.toContain(CEREMONY_COPY.calmOff);
    expect(header).not.toContain(CEREMONY_COPY.soundOn);
    expect(header).not.toContain(CEREMONY_COPY.soundOff);
  });

  it("keeps the wordmark on the letter page bar", () => {
    const header = headerOf(
      renderShell({
        variant: "plain",
        demo: false,
        controls: "none",
        children: child,
      }),
    );
    expect(header).toContain("data-wordmark");
    expect(slotOrder(header)).toEqual(["wordmark"]);
  });

  it('renders no Calm or Skip from TopBar with controls="none", and keeps the sound control', () => {
    const header = headerOf(
      renderTopBar({ controls: "none", sound: SOUND }),
    );
    expect(slotOrder(header)).not.toContain("calm");
    expect(slotOrder(header)).not.toContain("skip");
    expect(header).not.toContain(`aria-label="${SKIP}"`);
    expect(slotOrder(header)).toContain("sound");
  });
});
