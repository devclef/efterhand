// Property 10: The Live_Stepper has three steps and one current step (spec 11,
// L1.6; spec 19).
//
// For any sequence of stepper actions, before and after the seal:
// - the Step_Indicator shows exactly three items, in the order Write, Press the
//   seal, Keep, with exactly one current item at the index of the state's step;
// - Back is never offered on Letter or Keep, or once the seal is stored;
// - before the seal, the typed text survives every Next and Back.
//
// Spec 22 put Letter, Questions and Numbers in place of Write. All three are the
// first item of the Step_Indicator.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";

import { LIVE_COPY } from "../copy";

import { StepTrack } from "./StepTrack";
import {
  LIVE_STEPS,
  LIVE_STEP_NAMES,
  canGoBack,
  initialStepperState,
  reduceStepper,
  stepIndex,
  type StepperAction,
  type StepperStep,
} from "./live-steps";

const stepArb: fc.Arbitrary<StepperStep> = fc.constantFrom(...LIVE_STEPS);

const actionArb: fc.Arbitrary<StepperAction> = fc.oneof(
  fc.constant({ type: "NEXT" } satisfies StepperAction),
  fc.constant({ type: "BACK" } satisfies StepperAction),
  fc.constant({ type: "OPEN_NUMBERS" } satisfies StepperAction),
  fc.constant({ type: "SEALED" } satisfies StepperAction),
  stepArb.map((step): StepperAction => ({ type: "GOTO", step })),
  fc.string({ maxLength: 12 }).map((text): StepperAction => ({
    type: "DRAFT",
    event: { type: "TEXT_CHANGED", text },
  })),
);

/** The `<li>` items of the Step_Indicator, in document order. */
function indicatorItems(html: string): string[] {
  return html.split("<li ").slice(1);
}

// The tag keeps the title in design.md. Issue #25 left three of the five steps.
// Feature: 11-any-letter, Property 10: The Live_Stepper has five steps and one current step
describe("Property 10: the Live_Stepper has three steps and one current step", () => {
  it("has a name for each of the three places on the track", () => {
    expect([...new Set(LIVE_STEPS.map(stepIndex))]).toEqual([0, 1, 2]);
    expect(LIVE_STEP_NAMES).toHaveLength(3);
  });

  it("shows three items with exactly one current item, at the state's step", async () => {
    await fc.assert(
      fc.property(fc.array(actionArb, { maxLength: 30 }), (actions) => {
        let state = initialStepperState();
        for (const action of actions) state = reduceStepper(state, action);

        const html = renderToStaticMarkup(
          createElement(StepTrack, {
            steps: LIVE_STEP_NAMES,
            current: stepIndex(state.step),
            label: LIVE_COPY.stepsLabel,
            phoneTemplate: LIVE_COPY.stepTrackPhone,
          }),
        );
        const items = indicatorItems(html);
        expect(items).toHaveLength(3);

        const currentItems = items.filter((item) =>
          item.includes('data-state="current"'),
        );
        expect(currentItems).toHaveLength(1);
        expect(items[stepIndex(state.step)]).toContain('data-state="current"');
        expect(items[stepIndex(state.step)]).toContain('aria-current="step"');
      }),
      { numRuns: 300 },
    );
  });

  it("offers Back after Letter, and only before the seal is stored", async () => {
    await fc.assert(
      fc.property(fc.array(actionArb, { maxLength: 30 }), (actions) => {
        let state = initialStepperState();
        for (const action of actions) {
          state = reduceStepper(state, action);
          expect(canGoBack(state.step, state.sealed)).toBe(
            state.step !== "letter" && state.step !== "sealed" && !state.sealed,
          );
        }
      }),
      { numRuns: 300 },
    );
  });

  it("keeps the typed text across every Next and Back before the seal", async () => {
    await fc.assert(
      fc.property(
        fc.string({ maxLength: 12 }),
        fc.array(fc.constantFrom("NEXT", "BACK", "OPEN_NUMBERS"), { maxLength: 20 }),
        (text, moves) => {
          let state = initialStepperState();
          state = reduceStepper(state, {
            type: "DRAFT",
            event: { type: "TEXT_CHANGED", text },
          });
          for (const move of moves) {
            state = reduceStepper(state, { type: move } as StepperAction);
            expect(state.draft.text).toBe(text);
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});
