// Static-markup tests for LiveStepper and StepTrack (spec 09, D2). Rendered
// with renderToStaticMarkup, as the other live tests are, because the test
// environment is Node. Effects, including the focus move on a step change, do
// not run here; the stepper's focus rule is tested through movesFocus in
// live-steps.test.ts.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LIVE_COPY } from "../copy";

import { LiveStepper, type StepView } from "./LiveStepper";
import {
  LIVE_STEPS,
  LIVE_STEP_NAMES,
  initialStepperState,
  stepIndex,
  type StepperStep,
} from "./live-steps";
import { StepTrack } from "./StepTrack";

/** The Step_Track at one step, from the stepper's own copy. */
function track(step: StepperStep) {
  return createElement(StepTrack, {
    steps: LIVE_STEP_NAMES,
    current: stepIndex(step),
    label: LIVE_COPY.stepsLabel,
    phoneTemplate: LIVE_COPY.stepTrackPhone,
  });
}

function render(
  initialStep: StepperStep,
  content: (view: StepView) => ReactNode = () => null,
): string {
  return renderToStaticMarkup(
    createElement(LiveStepper, {
      state: initialStepperState(initialStep),
      dispatch: () => undefined,
      renderStep: content,
    }),
  );
}

/** The step names in the order the Step_Indicator lists them. */
function indicatorNames(html: string): string[] {
  const list = html.match(/<ol[\s\S]*?<\/ol>/)?.[0] ?? "";
  const names: string[] = [];
  const pattern = /<span class="[^"]*label[^"]*">([^<]*)<\/span>/g;
  for (const match of list.matchAll(pattern)) {
    names.push(match[1] ?? "");
  }
  return names;
}

describe("Step_Indicator", () => {
  it("lists the three steps in order", () => {
    const html = renderToStaticMarkup(track("write"));
    expect(indicatorNames(html)).toEqual([...LIVE_STEP_NAMES]);
    expect(indicatorNames(html)).toHaveLength(3);
  });

  it('marks only the current step with aria-current="step"', () => {
    const html = renderToStaticMarkup(track("seal"));
    const matches = html.match(/aria-current="step"/g) ?? [];
    expect(matches).toHaveLength(1);
    expect(html).toContain('data-state="current"');
  });

  it("gives the earlier steps the done state and the later ones todo", () => {
    const html = renderToStaticMarkup(track("seal"));
    expect(html.match(/data-state="done"/g)).toHaveLength(1);
    expect(html.match(/data-state="todo"/g)).toHaveLength(1);
  });

  it("sits under the data-step-indicator hook and names the list", () => {
    const html = renderToStaticMarkup(track("write"));
    expect(html).toContain("data-step-indicator");
    expect(html).toContain(`aria-label="${LIVE_COPY.stepsLabel}"`);
  });

  it("announces the step number and name politely, from the stepper", () => {
    const html = render("seal");
    expect(html).toContain('role="status" aria-live="polite"');
    expect(html).toContain("Step 2 of 3: Press the seal");
  });
});

describe("LiveStepper", () => {
  it("draws the Seal step bare, with no Primary_Card hooks", () => {
    const html = render("seal");
    expect(html).toContain('data-step="seal"');
    expect(html).not.toContain("data-card");
    expect(html).not.toContain("data-primary-control");
    // Seal draws no h2 here; its heading comes from the page (task 7).
    expect(html).not.toContain("<h2");
  });

  it("puts the step card on a data-card root", () => {
    expect(render("write")).toContain("data-card");
  });

  it("carries the step on the card so the layout check can tell them apart", () => {
    expect(render("sealed")).toContain('data-step="sealed"');
  });

  it("gives the content the current step and offers no Back on Write", () => {
    let seen: StepView | null = null;
    render("write", (view) => {
      seen = view;
      return null;
    });
    expect(seen).not.toBeNull();
    const view = seen as unknown as StepView;
    expect(view.step).toBe("write");
    expect(view.canGoBack).toBe(false);
    expect(view.draft.text).toBe("");
  });

  it("offers Back on the seal step before sealing", () => {
    let seen: StepView | null = null;
    render("seal", (view) => {
      seen = view;
      return null;
    });
    const view = seen as unknown as StepView;
    expect(view.canGoBack).toBe(true);
  });

  it("renders the step names from Brand_Copy in order on the Step_Indicator", () => {
    const html = render("write");
    expect(indicatorNames(html)).toEqual([...LIVE_STEP_NAMES]);
  });
});

describe("LiveStepper Primary_Card (X1)", () => {
  it("draws the Primary_Card on write only", () => {
    expect(render("write")).toMatch(
      /<section[^>]*data-card=""[^>]*data-step="write"/,
    );
  });

  it("draws no Primary_Card on seal or sealed", () => {
    for (const step of ["seal", "sealed"] as const) {
      const html = render(step);
      expect(html).toContain(`data-step="${step}"`);
      expect(html).not.toContain("data-card");
      expect(html).not.toContain("data-primary-control");
    }
  });

  it("draws no h2 on any step; each step's heading comes from the page (issue #710, A5)", () => {
    for (const step of LIVE_STEPS) {
      expect(render(step), step).not.toContain("<h2");
    }
  });
});

describe("LiveStepper heading focus (W8)", () => {
  const stepperSource = readFileSync(
    join(process.cwd(), "src/components/live/stepper/LiveStepper.tsx"),
    "utf8",
  );
  const stepperCss = readFileSync(
    join(process.cwd(), "src/components/live/stepper/stepper.module.css"),
    "utf8",
  );

  it("focuses the step heading without the browser's own scroll", () => {
    expect(stepperSource).toContain(
      '?.querySelector<HTMLElement>("[data-step-heading]")',
    );
    expect(stepperSource).toContain("?.focus({ preventScroll: true })");
  });

  it("scrolls the Step_Track, not the heading, after focus", () => {
    const focusAt = stepperSource.indexOf("?.focus({ preventScroll: true })");
    const scrollAt = stepperSource.indexOf("trackRef.current?.scrollIntoView(");
    expect(focusAt).toBeGreaterThan(-1);
    expect(scrollAt).toBeGreaterThan(focusAt);
    expect(stepperSource).not.toContain("heading.scrollIntoView(");
    expect(stepperSource).toMatch(/block:\s*"start"/);
  });

  it("runs the step-change scroll in a layout effect after one animation frame", () => {
    expect(stepperSource).toContain("useLayoutEffect(");
    expect(stepperSource).not.toMatch(/useEffect\(\(\) => \{\s*\/\/ Skip/);
    const frameAt = stepperSource.indexOf("requestAnimationFrame(");
    const scrollAt = stepperSource.indexOf("trackRef.current?.scrollIntoView(");
    expect(frameAt).toBeGreaterThan(-1);
    expect(scrollAt).toBeGreaterThan(frameAt);
  });

  it("cancels a pending scroll frame on a newer step change and on unmount", () => {
    expect(stepperSource).toContain(
      "cancelAnimationFrame(scrollFrame.current)",
    );
    expect(
      stepperSource.match(/cancelAnimationFrame\(scrollFrame\.current\)/g)
        ?.length,
    ).toBe(2);
    expect(stepperSource).toMatch(
      /scrollFrame\.current = requestAnimationFrame\(/,
    );
  });

  it("attaches the track ref to the wrapper around the Step_Indicator", () => {
    expect(stepperSource).toMatch(
      /<div ref=\{trackRef\} className=\{styles\.track\}>\s*<StepTrack/,
    );
  });

  it("scrolls instantly when Calm is in force, and smoothly otherwise", () => {
    expect(stepperSource).toContain("useCalmInForce()");
    expect(stepperSource).toMatch(/calm \? "instant" : "smooth"/);
  });

  it("offsets the heading by the Top_Bar clearance plus 16 px", () => {
    expect(stepperCss).toMatch(
      /\.heading \{[^}]*scroll-margin-top:\s*calc\(var\(--topbar-clear, 96px\) \+ 16px\)/,
    );
  });

  it("offsets the Step_Track by the Top_Bar clearance plus 24 px", () => {
    expect(stepperCss).toMatch(
      /\.track \{[^}]*scroll-margin-top:\s*calc\(var\(--topbar-clear, 96px\) \+ 24px\)/,
    );
  });
});

describe("LiveStepper step dots (spec 19)", () => {
  /** The state of each step dot, in order, and whether it carries aria-current. */
  function dots(html: string): { state: string; current: boolean }[] {
    const items = html.match(/<li\b[\s\S]*?<\/li>/g) ?? [];
    return items.map((item) => ({
      state: item.match(/data-state="(\w+)"/)?.[1] ?? "",
      current: item.includes('aria-current="step"'),
    }));
  }

  it("lists three dots labelled Write, Press the seal and Keep", () => {
    const html = render("write");
    expect(indicatorNames(html)).toEqual([...LIVE_STEP_NAMES]);
    expect(indicatorNames(html)).toEqual(["Write", "Press the seal", "Keep"]);
    expect(html.match(/<li\b/g)).toHaveLength(3);
  });

  it("marks exactly one current step, with done before and todo after", () => {
    const cases: [StepperStep, number][] = [
      ["write", 0],
      ["seal", 1],
      ["sealed", 2],
    ];
    for (const [step, position] of cases) {
      const html = render(step);
      const expected = [0, 1, 2].map((index) => ({
        state:
          index < position ? "done" : index === position ? "current" : "todo",
        current: index === position,
      }));
      expect(dots(html), step).toEqual(expected);
      expect(html.match(/aria-current="step"/g), step).toHaveLength(1);
    }
  });

  it("announces Step n of 3 with the step name, for n 1 to 3", () => {
    const cases: [StepperStep, number, string][] = [
      ["write", 1, "Write"],
      ["seal", 2, "Press the seal"],
      ["sealed", 3, "Keep"],
    ];
    for (const [step, n, label] of cases) {
      const html = render(step);
      expect(html, step).toContain(`Step ${n} of 3: ${label}`);
      expect(html, step).toContain(`Step ${n} of 3 · ${label}`);
    }
  });
});
