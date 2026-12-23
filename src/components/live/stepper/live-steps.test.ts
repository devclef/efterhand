import { describe, expect, it } from "vitest";

import { BRAND_COPY } from "@/components/brand/copy";

import { REAL_COPY } from "../copy";
import { CLEARED_WRITE_DRAFT, INITIAL_WRITE_DRAFT } from "../write-draft";

import {
  LIVE_STEPS,
  LIVE_STEP_NAMES,
  canGoBack,
  hasPrimaryCard,
  initialStepperState,
  movesFocus,
  reduceStepper,
  stepIndex,
  stepName,
  stepTrackStates,
} from "./live-steps";

describe("step order and names (spec 19)", () => {
  it("lists the three steps in the order write, seal, sealed", () => {
    expect([...LIVE_STEPS]).toEqual(["write", "seal", "sealed"]);
  });

  it("names the steps Write, Press the seal and Keep", () => {
    expect([...LIVE_STEP_NAMES]).toEqual(["Write", "Press the seal", "Keep"]);
  });

  it("takes the first two names from Brand_Copy and Keep from REAL_COPY", () => {
    const ritual = BRAND_COPY.ritualSteps.map((step) => step.name);
    expect(LIVE_STEP_NAMES[0]).toBe(ritual[0]);
    expect(LIVE_STEP_NAMES[1]).toBe(ritual[1]);
    expect(LIVE_STEP_NAMES[2]).toBe(REAL_COPY.keepStep);
  });

  it("gives the Step_Track one state per step, with the current step marked", () => {
    expect(stepTrackStates(0, 3)).toEqual(["current", "todo", "todo"]);
    expect(stepTrackStates(1, 3)).toEqual(["done", "current", "todo"]);
    expect(stepTrackStates(2, 3)).toEqual(["done", "done", "current"]);
  });

  it("gives each step its position and its name", () => {
    expect(LIVE_STEPS.map(stepIndex)).toEqual([0, 1, 2]);
    expect(LIVE_STEPS.map(stepName)).toEqual([...LIVE_STEP_NAMES]);
  });
});

describe("canGoBack", () => {
  it("offers Back only on the seal step before sealing", () => {
    expect(canGoBack("write", false)).toBe(false);
    expect(canGoBack("seal", false)).toBe(true);
    expect(canGoBack("sealed", false)).toBe(false);
  });

  it("offers no Back once the seal is stored, on any step", () => {
    for (const step of LIVE_STEPS) {
      expect(canGoBack(step, true), step).toBe(false);
    }
  });
});

describe("movesFocus", () => {
  it("moves focus only when the step changes", () => {
    expect(movesFocus("write", "seal")).toBe(true);
    expect(movesFocus("seal", "seal")).toBe(false);
  });
});

describe("reduceStepper", () => {
  it("starts on Write with an empty draft", () => {
    const state = initialStepperState();
    expect(state.step).toBe("write");
    expect(state.draft).toEqual(INITIAL_WRITE_DRAFT);
    expect(state.sealed).toBe(false);
  });

  it("starts sealed, with the draft cleared, when asked for the sealed step", () => {
    const state = initialStepperState("sealed");
    expect(state.sealed).toBe(true);
    expect(state.draft).toEqual(CLEARED_WRITE_DRAFT);
  });

  it("stops at the seal step on NEXT until the seal is stored", () => {
    let state = initialStepperState();
    for (let i = 0; i < 10; i += 1) {
      state = reduceStepper(state, { type: "NEXT" });
    }
    expect(state.step).toBe("seal");
  });

  // There is no figures step, so Back from the seal step
  // reaches Write in one press. The draft (text, receipts and backup decision)
  // must survive the round trip.
  it("keeps the text, figures and backup decision across Back", () => {
    const initialQuestions = initialStepperState().draft.questions;
    let state = initialStepperState();
    state = reduceStepper(state, {
      type: "DRAFT",
      event: { type: "TEXT_CHANGED", text: "Dear me" },
    });
    state = reduceStepper(state, {
      type: "DRAFT",
      event: { type: "FIGURE_TOGGLED", metricId: "us-gasoline-regular" },
    });
    state = reduceStepper(state, {
      type: "DRAFT",
      event: { type: "BACKUP_CARD_CHANGED", ticked: true },
    });
    state = reduceStepper(state, { type: "NEXT" });
    expect(state.step).toBe("seal");

    state = reduceStepper(state, { type: "BACK" });

    expect(state.step).toBe("write");
    expect(state.draft).toMatchObject({
      text: "Dear me",
      metricIds: ["us-gasoline-regular"],
      warningTicked: false,
      backupCardTicked: true,
      selfReported: [],
    });
    expect(state.draft.questions).toEqual(initialQuestions);
  });

  it("does not go back past the first step", () => {
    const state = initialStepperState();
    expect(reduceStepper(state, { type: "BACK" })).toBe(state);
  });

  it("drops the draft and removes Back once the seal is stored", () => {
    let state = initialStepperState("seal");
    state = reduceStepper(state, {
      type: "DRAFT",
      event: { type: "TEXT_CHANGED", text: "Private words" },
    });
    state = reduceStepper(state, { type: "SEALED" });

    expect(state.sealed).toBe(true);
    expect(state.draft).toEqual(CLEARED_WRITE_DRAFT);
    expect(reduceStepper(state, { type: "BACK" }).step).toBe("seal");
  });

  it("ignores draft changes after the seal is stored", () => {
    let state = initialStepperState("seal");
    state = reduceStepper(state, { type: "SEALED" });
    const after = reduceStepper(state, {
      type: "DRAFT",
      event: { type: "TEXT_CHANGED", text: "Too late" },
    });
    expect(after.draft.text).toBe("");
  });
});

describe("hasPrimaryCard (X1)", () => {
  it("is true for write only", () => {
    expect(hasPrimaryCard("write")).toBe(true);
  });

  it("is false for seal and sealed", () => {
    expect(hasPrimaryCard("seal")).toBe(false);
    expect(hasPrimaryCard("sealed")).toBe(false);
  });
});

describe("moving between the three steps (spec 19)", () => {
  // Back from seal goes to write and keeps the draft.
  it("moves seal back to write and keeps the draft", () => {
    let state = initialStepperState("write");
    state = reduceStepper(state, {
      type: "DRAFT",
      event: { type: "TEXT_CHANGED", text: "Dear me" },
    });
    state = reduceStepper(state, { type: "NEXT" });
    const back = reduceStepper(state, { type: "BACK" });
    expect(back.step).toBe("write");
    expect(back.draft).toEqual(state.draft);
    expect(back.draft.text).toBe("Dear me");
  });

  it("returns the same state for a Back that is not offered", () => {
    const write = initialStepperState("write");
    expect(reduceStepper(write, { type: "BACK" })).toBe(write);
  });

  // NEXT moves write to seal, and seal to sealed only once sealed.
  it("moves write to seal on NEXT, and seal to sealed only once the seal is stored", () => {
    const write = initialStepperState("write");
    const seal = reduceStepper(write, { type: "NEXT" });
    expect(seal.step).toBe("seal");
    expect(reduceStepper(seal, { type: "NEXT" })).toBe(seal);

    const sealed = reduceStepper(seal, { type: "SEALED" });
    expect(reduceStepper(sealed, { type: "NEXT" }).step).toBe("sealed");
  });

  it("returns the same state for NEXT on sealed", () => {
    const done = initialStepperState("sealed");
    expect(reduceStepper(done, { type: "NEXT" })).toBe(done);
  });

  // A GOTO that is not allowed returns the same state.
  it("returns the same state for a GOTO that is not allowed", () => {
    const write = initialStepperState("write");
    const seal = reduceStepper(write, { type: "NEXT" });
    expect(reduceStepper(write, { type: "GOTO", step: "sealed" })).toBe(write);
    expect(reduceStepper(seal, { type: "GOTO", step: "write" })).toBe(seal);
    expect(reduceStepper(seal, { type: "GOTO", step: "seal" })).toBe(seal);
    expect(reduceStepper(seal, { type: "GOTO", step: "sealed" })).toBe(seal);
  });
});
