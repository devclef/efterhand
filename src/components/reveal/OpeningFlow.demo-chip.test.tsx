// Feature: spec 15 A3 (the Demo chip in the Top_Bar on /l/[id])
//
// The live Opening_Flow reports the Demo chip to the Scene once its header says
// the letter is a demo letter. A real letter reports nothing, and the flow never
// draws a Demo label of its own.
//
// The tests render with renderToStaticMarkup, which runs no effects. The flow's
// effect is therefore run synchronously here by replacing `useEffect` in the
// react module that the flow imports. The hook, the Ceremony root and the motion
// and skip providers are stubbed, so the flow renders without a browser.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FlowState } from "./opening-machine";
import { DemoChipReportContext } from "@/components/ceremony/scene/DemoChipContext";

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    // Runs each effect at once, so the report happens during this static render.
    useEffect: (effect: () => void | (() => void)) => {
      effect();
    },
  };
});

let currentState: FlowState = { tag: "unreachable" };
let currentLive: { demo: boolean } | undefined;

vi.mock("./useOpeningFlow", () => ({
  useOpeningFlow: () => ({
    state: currentState,
    live: currentLive,
    retry: () => {},
    begin: () => {},
    editDraft: () => {},
    toggleNoAnswer: () => {},
    submit: () => {},
    retryPost: () => {},
    advance: () => {},
    showAll: () => {},
  }),
}));

vi.mock("@/components/ceremony/CeremonyRoot", () => ({
  CeremonyRoot: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/components/ceremony/motion", () => ({
  useMotion: () => ({ mode: "full", setCalm: () => {} }),
  useCalmInForce: () => false,
  MotionProvider: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/components/ceremony/skip", () => ({
  useSequence: () => ({ hasActive: false, register: () => () => {}, skipAll: () => {} }),
  SkipProvider: ({ children }: { children: React.ReactNode }) => children,
}));

// Imported after the mocks are declared (vi.mock is hoisted).
import { OpeningFlow } from "./OpeningFlow";

/**
 * Render the live flow in a demo or real state. The `report` spy stands in for
 * the Scene's setter, so the test sees each call the flow makes.
 */
function renderLive(options: { demo: boolean; embedded?: boolean }) {
  currentState = { tag: "unreachable" };
  currentLive = { demo: options.demo };
  const report = vi.fn();
  const html = renderToStaticMarkup(
    createElement(
      DemoChipReportContext.Provider,
      { value: report },
      createElement(OpeningFlow, {
        letterId: "letter-1",
        personaName: "Maya",
        mode: "live",
        ...(options.embedded === true ? { embedded: { onPhase: () => {} } } : {}),
      }),
    ),
  );
  return { html, report };
}

describe("OpeningFlow Demo chip on a live letter (spec 15 A3)", () => {
  beforeEach(() => {
    currentLive = undefined;
  });

  it("a live demo letter's flow turns the Demo chip on once", () => {
    const { report } = renderLive({ demo: true });
    expect(report).toHaveBeenCalledWith(true);
    expect(report).toHaveBeenCalledTimes(1);
  });

  it("a live demo letter's flow renders no data-demo-label of its own", () => {
    const { html } = renderLive({ demo: true });
    expect(html).not.toContain("data-demo-label");
  });

  it("a real letter's flow sets nothing on the Top_Bar", () => {
    const { html, report } = renderLive({ demo: false });
    expect(report).not.toHaveBeenCalled();
    expect(html).not.toContain("data-demo-label");
  });

  it("an embedded live demo flow leaves the chip to the stepper's own label", () => {
    const { html, report } = renderLive({ demo: true, embedded: true });
    expect(report).not.toHaveBeenCalled();
    expect(html).not.toContain("data-demo-label");
  });
});
