// Markup tests for the seal flow inside the Scene (spec 09, D1.1 to D1.6). They
// render with renderToStaticMarkup in Node. The Calm state comes from a mock of
// useCalmInForce, so both the full and the Calm markup can be asserted.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { SceneShell, type SceneShellProps } from "@/components/ceremony/scene/SceneShell";
import { SoilStrip } from "@/components/ceremony/scene/SoilStrip";
import { LiveStepper } from "./LiveStepper";
import { initialStepperState } from "./live-steps";

/** Every step still in the old look, rendered inside the Scene, in full motion and in Calm (D1.1, D1.4). */
describe("each stepper step inside the Scene", () => {
  for (const isCalm of [false, true]) {
    const label = isCalm ? "Calm" : "full";
    for (const step of ["seal", "sealed"] as const) {
      it(`renders ${step} in the Scene with the Soil in ${label}`, () => {
        calm = isCalm;
        const shellProps: SceneShellProps = {
          variant: "plain",
          demo: false,
          backdrop: true,
          children: createElement(LiveStepper, {
            state: initialStepperState(step),
            dispatch: () => undefined,
            renderStep: () => createElement("p", null, "STEP_BODY"),
          }),
        };
        const html = renderToStaticMarkup(createElement(SceneShell, shellProps));
        expect(html).toContain(`data-step="${step}"`);
        expect(html).toContain("STEP_BODY");
        expect(html).toContain("data-soil-strip");
        expect(html).toContain(`data-ceremony-motion="${isCalm ? "calm" : "full"}"`);
      });
    }
  }
});


let calm = false;

vi.mock("@/components/ceremony/motion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ceremony/motion")>();
  return {
    ...actual,
    useCalmInForce: () => calm,
    // The shell and the Top_Bar read the mode from useMotion, so Calm reaches them too.
    useMotion: () => ({ mode: calm ? "calm" : "full", setCalm: () => undefined }),
  };
});

describe("the live page Scene (D1.1, D1.6)", () => {
  it("draws the light and the Soil when the plain shell has a backdrop", () => {
    calm = false;
    const shellProps: SceneShellProps = { variant: "plain", demo: false, backdrop: true, children: createElement("p", null, "step") };
    const html = renderToStaticMarkup(createElement(SceneShell, shellProps));
    expect(html).toContain(renderToStaticMarkup(createElement(SoilStrip)));
    expect(html).toContain('data-ceremony-motion="full"');
    // The shell still has no ceremony root.
    expect(html).not.toContain('data-ceremony="');
  });

  it("draws no Soil and no Ghost on a plain shell without a backdrop, as on /l/[id] (D1.6)", () => {
    calm = false;
    const shellProps: SceneShellProps = { variant: "plain", demo: false, controls: "none", children: createElement("p", null, "letter") };
    const html = renderToStaticMarkup(createElement(SceneShell, shellProps));
    expect(html).not.toContain(renderToStaticMarkup(createElement(SoilStrip)));
    expect(html).not.toContain("data-ghost-layer");
    expect(html).not.toContain("data-ghost-box");
  });
});
