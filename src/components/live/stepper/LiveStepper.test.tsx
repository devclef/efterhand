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
  REAL_STEP_NAMES,
  initialStepperState,
  stepIndex,
  type LiveStep,
  type StepperStep,
} from "./live-steps";
import { StepTrack } from "./StepTrack";

/** The Step_Track of /demo/live at one step, from the stepper's own copy. */
function track(step: LiveStep) {
  return createElement(StepTrack, {
    steps: LIVE_STEP_NAMES,
    current: stepIndex(step),
    label: LIVE_COPY.stepsLabel,
    phoneTemplate: LIVE_COPY.stepTrackPhone,
  });
}

function render(
  initialStep: LiveStep,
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
  // Issue #385: the list has six steps, the seal break included.
  it("lists the six steps in order", () => {
    const html = renderToStaticMarkup(track("write"));
    expect(indicatorNames(html)).toEqual([...LIVE_STEP_NAMES]);
    expect(indicatorNames(html)).toHaveLength(6);
  });

  it('marks only the current step with aria-current="step"', () => {
    const html = renderToStaticMarkup(track("seal"));
    const matches = html.match(/aria-current="step"/g) ?? [];
    expect(matches).toHaveLength(1);
    expect(html).toContain('data-state="current"');
  });

  it("gives the earlier steps the done state and the later ones todo", () => {
    // Six steps since issue #385: Testify is the fourth, so three are done and
    // two (Break the seal, Receipts) are todo.
    const html = renderToStaticMarkup(track("testify"));
    expect(html.match(/data-state="done"/g)).toHaveLength(3);
    expect(html.match(/data-state="todo"/g)).toHaveLength(2);
  });

  it("sits under the data-step-indicator hook and names the list", () => {
    const html = renderToStaticMarkup(track("write"));
    expect(html).toContain("data-step-indicator");
    expect(html).toContain(`aria-label="${LIVE_COPY.stepsLabel}"`);
  });

  it("announces the step number and name politely, from the stepper", () => {
    const html = render("seal");
    expect(html).toContain('role="status" aria-live="polite"');
    expect(html).toContain("Step 2 of 6: Press the seal");
  });

  it("announces Wait as step 3 of 6", () => {
    const html = render("wait");
    expect(html).toContain("Step 3 of 6: Wait");
  });
});

describe("LiveStepper", () => {
  it("draws no step-name heading on Wait; the page holds its one h1", () => {
    const html = render("wait");
    expect(html).not.toContain("<h2");
    expect(html).not.toContain("data-step-heading");
  });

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

  it("draws no data-primary-control group on wait, and the content keeps its Next", () => {
    const html = render("wait", () =>
      createElement("button", { type: "button" }, "Next"),
    );
    expect(html).not.toContain("data-primary-control");
    expect(html).not.toContain("<h2");
    expect(html).toContain(">Next<");
  });

  it("carries the step on the card so the layout check can tell them apart", () => {
    expect(render("testify")).toContain('data-step="testify"');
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

// Spec 12, X1. The Reveal_Host is a sibling after the Primary_Card on every
// step, so the portal target never moves. Testify and Receipts have no card.
describe("LiveStepper Reveal_Host and Primary_Card (X1)", () => {
  it("renders one reveal host as the last child after the card, on every step", () => {
    for (const step of LIVE_STEPS) {
      const html = render(step);
      expect(html.match(/data-reveal-host=""/g)).toHaveLength(1);
      // The host follows the section's closing tag and closes the stepper root.
      expect(html).toMatch(
        /<\/section><div[^>]*data-reveal-host=""[^>]*><\/div><\/div>$/,
      );
    }
  });

  // The host is a sibling of the card's section, not a child of it, so the
  // flow it holds never sits inside the Primary_Card (X1).
  it("keeps the reveal host outside the card section and out of the primary control", () => {
    for (const step of LIVE_STEPS) {
      const html = render(step);
      const host = html.indexOf("data-reveal-host");
      expect(host).toBeGreaterThan(-1);
      const sectionEnd = html.lastIndexOf("</section>", host);
      const primaryStart = html.indexOf("data-primary-control");
      if (primaryStart !== -1) {
        expect(sectionEnd).toBeGreaterThan(primaryStart);
      }
      expect(html.slice(sectionEnd, host)).not.toContain(
        "data-primary-control",
      );
    }
  });

  // The host element is set once by its ref and carries no key, so React keeps
  // the same DOM node, and the portal target, across every re-render (X1).
  it("sets the host from one ref and gives it no key", () => {
    const source = readFileSync(
      join(process.cwd(), "src/components/live/stepper/LiveStepper.tsx"),
      "utf8",
    );
    expect(source.match(/ref=\{setHost\}/g)).toHaveLength(1);
    expect(source).not.toMatch(/setHost\(/);
    expect(source).toMatch(
      /<div ref=\{setHost\} className=\{styles\.revealHost\} data-reveal-host="" \/>/,
    );
  });

  it("draws the Primary_Card on write only", () => {
    expect(render("write")).toMatch(
      /<section[^>]*data-card=""[^>]*data-step="write"/,
    );
  });

  it("draws no Primary_Card on wait, seal, testify or receipts", () => {
    for (const step of ["wait", "seal", "testify", "receipts"] as const) {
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

  it("gives the content no host before the host has mounted", () => {
    let seen: StepView | null = null;
    render("testify", (view) => {
      seen = view;
      return null;
    });
    const view = seen as unknown as StepView;
    expect(view.host).toBeNull();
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

// Real_Mode (spec 19). The stepper reads the mode's own list: three steps,
// Write, Press the seal and Keep, where Keep is the sealed view.
describe("LiveStepper in Real_Mode", () => {
  function renderReal(step: StepperStep): string {
    return renderToStaticMarkup(
      createElement(LiveStepper, {
        state: initialStepperState(step, "real"),
        dispatch: () => undefined,
        renderStep: () => null,
      }),
    );
  }

  /** The state of each step dot, in order, and whether it carries aria-current. */
  function dots(html: string): { state: string; current: boolean }[] {
    const items = html.match(/<li\b[\s\S]*?<\/li>/g) ?? [];
    return items.map((item) => ({
      state: item.match(/data-state="(\w+)"/)?.[1] ?? "",
      current: item.includes('aria-current="step"'),
    }));
  }

  it("lists three dots labelled Write, Press the seal and Keep", () => {
    const html = renderReal("write");
    expect(indicatorNames(html)).toEqual([...REAL_STEP_NAMES]);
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
      const html = renderReal(step);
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
      const html = renderReal(step);
      expect(html, step).toContain(`Step ${n} of 3: ${label}`);
      expect(html, step).toContain(`Step ${n} of 3 · ${label}`);
    }
  });

  it("never shows the demo count of six in Real_Mode", () => {
    const html = renderReal("seal");
    expect(html).not.toContain("of 6");
    expect(html.match(/<li\b/g)).toHaveLength(3);
  });

  it("keeps the six-dot Demo_Mode list with Step n of 6", () => {
    const html = render("seal");
    expect(html.match(/<li\b/g)).toHaveLength(6);
    expect(html).toContain("Step 2 of 6: Press the seal");
  });
});
