import { describe, expect, it } from "vitest";

import { BRAND_COPY } from "@/components/brand/copy";

import { REAL_COPY } from "../copy";
import { CLEARED_WRITE_DRAFT, INITIAL_WRITE_DRAFT } from "../write-draft";

import {
  LIVE_STEPS,
  LIVE_STEP_NAMES,
  canGoBack,
  initialStepperState,
  isWritingStep,
  movesFocus,
  reduceStepper,
  stepIndex,
  stepName,
  stepTrackStates,
  type StepperState,
} from "./live-steps";

describe("step order and names (spec 19)", () => {
  it("lists the writing steps, then seal and sealed", () => {
    expect([...LIVE_STEPS]).toEqual(["letter", "questions", "numbers", "seal", "sealed"]);
    expect(LIVE_STEPS.filter(isWritingStep)).toEqual(["letter", "questions", "numbers"]);
  });

  it("names the steps of the track Write, Press the seal and Keep", () => {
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

  it("gives each step its place on the track, where all writing is Write", () => {
    expect(LIVE_STEPS.map(stepIndex)).toEqual([0, 0, 0, 1, 2]);
    expect(LIVE_STEPS.map(stepName)).toEqual(["Write", "Write", "Write", "Press the seal", "Keep"]);
  });
});

describe("canGoBack", () => {
  it("offers Back on every step between the first and the last before sealing", () => {
    expect(canGoBack("letter", false)).toBe(false);
    expect(canGoBack("questions", false)).toBe(true);
    expect(canGoBack("numbers", false)).toBe(true);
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
    expect(movesFocus("questions", "seal")).toBe(true);
    expect(movesFocus("seal", "seal")).toBe(false);
  });
});

describe("reduceStepper", () => {
  it("starts on Letter with an empty draft", () => {
    const state = initialStepperState();
    expect(state.step).toBe("letter");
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

  // Back from the seal step reaches Questions in one press. The draft (text,
  // figures and backup decision) must survive the round trip.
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
      event: { type: "BACKUP_CHOICE_CHANGED", choice: "skip" },
    });
    state = reduceStepper(state, { type: "NEXT" });
    state = reduceStepper(state, { type: "NEXT" });
    expect(state.step).toBe("seal");

    state = reduceStepper(state, { type: "BACK" });

    expect(state.step).toBe("questions");
    expect(state.draft).toMatchObject({
      text: "Dear me",
      metricIds: ["us-gasoline-regular"],
      backupChoice: "skip",
      warningTicked: true,
      backupCardTicked: false,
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

describe("moving between the steps (spec 22)", () => {
  const letter = initialStepperState();
  const go = (state: StepperState, ...types: ("NEXT" | "BACK" | "OPEN_NUMBERS")[]) =>
    types.reduce((now, type) => reduceStepper(now, { type }), state);

  it("goes Letter, Questions, seal, and back the same way with the draft", () => {
    const typed = reduceStepper(letter, {
      type: "DRAFT",
      event: { type: "TEXT_CHANGED", text: "Dear me" },
    });
    const seal = go(typed, "NEXT", "NEXT");
    expect(go(typed, "NEXT").step).toBe("questions");
    expect(seal.step).toBe("seal");
    expect(go(seal, "BACK").step).toBe("questions");
    expect(go(seal, "BACK", "BACK").step).toBe("letter");
    expect(go(seal, "BACK", "BACK").draft).toEqual(typed.draft);
  });

  it("opens Numbers from Questions only, and Back returns there", () => {
    const questions = go(letter, "NEXT");
    const numbers = go(questions, "OPEN_NUMBERS");
    expect(numbers.step).toBe("numbers");
    expect(go(numbers, "BACK").step).toBe("questions");
    // Numbers is no step of the flow: Next does not leave it, or lead to it.
    expect(go(numbers, "NEXT")).toBe(numbers);
    expect(go(letter, "OPEN_NUMBERS")).toBe(letter);
    const seal = go(questions, "NEXT");
    expect(go(seal, "OPEN_NUMBERS")).toBe(seal);
  });

  it("returns the same state for a Back that is not offered", () => {
    expect(go(letter, "BACK")).toBe(letter);
  });

  it("moves seal to sealed on NEXT only once the seal is stored", () => {
    const seal = go(letter, "NEXT", "NEXT");
    expect(go(seal, "NEXT")).toBe(seal);
    const sealed = reduceStepper(seal, { type: "SEALED" });
    expect(go(sealed, "NEXT").step).toBe("sealed");
  });

  it("returns the same state for NEXT on sealed", () => {
    const done = initialStepperState("sealed");
    expect(go(done, "NEXT")).toBe(done);
  });

  // A GOTO that is not allowed returns the same state.
  it("returns the same state for a GOTO that is not allowed", () => {
    const seal = go(letter, "NEXT", "NEXT");
    expect(reduceStepper(letter, { type: "GOTO", step: "sealed" })).toBe(letter);
    expect(reduceStepper(seal, { type: "GOTO", step: "letter" })).toBe(seal);
    expect(reduceStepper(seal, { type: "GOTO", step: "seal" })).toBe(seal);
    expect(reduceStepper(seal, { type: "GOTO", step: "sealed" })).toBe(seal);
  });
});
