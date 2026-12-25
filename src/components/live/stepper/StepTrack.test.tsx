// Static-markup tests for the Step_Track (spec 14, S1). Rendered with
// renderToStaticMarkup because the test environment is Node.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LiveStepper } from "./LiveStepper";
import { StepTrack } from "./StepTrack";
import { LIVE_COPY } from "../copy";
import {
  LIVE_STEP_NAMES,
  initialStepperState,
  stepIndex,
  type StepperStep,
} from "./live-steps";

/** One step for each place on the track. */
const TRACK = ["questions", "seal", "sealed"] as const;

function trackHtml(current: StepperStep): string {
  return renderToStaticMarkup(
    createElement(StepTrack, {
      steps: LIVE_STEP_NAMES,
      current: stepIndex(current),
      label: LIVE_COPY.stepsLabel,
      phoneTemplate: LIVE_COPY.stepTrackPhone,
    }),
  );
}

describe("StepTrack markup", () => {
  it("renders three li items in the order of the steps", () => {
    const html = trackHtml("seal");
    expect(html.match(/<li\b/g)).toHaveLength(3);
    const at = ["Write", "Press the seal", "Keep"].map((name) =>
      html.indexOf(`>${name}<`),
    );
    expect(at[0]).toBeGreaterThan(-1);
    expect(at[1]).toBeGreaterThan(at[0] ?? 0);
    expect(at[2]).toBeGreaterThan(at[1] ?? 0);
  });

  it('puts aria-current="step" on exactly one item', () => {
    for (const step of TRACK) {
      const html = trackHtml(step);
      const matches = html.match(/aria-current="step"/g) ?? [];
      expect(matches, step).toHaveLength(1);
    }
  });

  it('marks the current item with data-state="current"', () => {
    const html = trackHtml("seal");
    expect(html).toMatch(/data-state="current"[^>]*aria-current="step"/);
  });

  it("puts data-step-indicator and data-step-track on the root", () => {
    const html = trackHtml("letter");
    expect(html).toMatch(/<div[^>]*data-step-indicator[^>]*data-step-track/);
  });

  it("shows the phone text aria-hidden, with the step number and name", () => {
    const html = trackHtml("sealed");
    expect(html).toMatch(
      /<p[^>]*aria-hidden="true"[^>]*>Step 3 of 3 · Keep<\/p>/,
    );
  });

  it("adds no role=status, so the stepper keeps one live region", () => {
    for (const step of TRACK) {
      expect(trackHtml(step)).not.toContain('role="status"');
    }
  });
});

describe("exactly one role=status across the stepper", () => {
  it("counts one live region in the rendered stepper", () => {
    const html = renderToStaticMarkup(
      createElement(LiveStepper, {
        state: initialStepperState("seal"),
        dispatch: () => undefined,
        renderStep: () => null,
      }),
    );
    const statuses = html.match(/role="status"/g) ?? [];
    expect(statuses).toHaveLength(1);
  });
});

// Keep the CSS path referenced so a rename shows up here as well.
describe("step-track.module.css exists beside the component", () => {
  it("is readable", () => {
    const css = readFileSync(join(__dirname, "step-track.module.css"), "utf8");
    expect(css.length).toBeGreaterThan(0);
  });
});

describe("StepTrack states per step (spec 19)", () => {
  it("marks one current item per step, with done before and todo after", () => {
    TRACK.forEach((step, position) => {
      const items = trackHtml(step).match(/<li\b[\s\S]*?<\/li>/g) ?? [];
      const states = items.map(
        (item) => item.match(/data-state="(\w+)"/)?.[1] ?? "",
      );
      const expected = TRACK.map((_, index) =>
        index < position ? "done" : index === position ? "current" : "todo",
      );
      expect(states, step).toEqual(expected);
      expect(items[position], step).toContain('aria-current="step"');
    });
  });

  it("gives the phone line as Step n of 3 · label at every step", () => {
    TRACK.forEach((step, index) => {
      expect(trackHtml(step), step).toMatch(
        new RegExp(
          `<p[^>]*aria-hidden="true"[^>]*>Step ${index + 1} of 3 · ${LIVE_STEP_NAMES[index]}</p>`,
        ),
      );
    });
  });
});
