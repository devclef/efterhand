/**
 * The step order and the stepper state of /seal (spec 09, D2; spec 22).
 *
 * Pure module: no React, so the order, Back rule and draft handling are tested
 * in Node. The page keeps the write draft in this state while the visitor
 * moves between steps, so Back before the seal keeps the text, the figures and
 * the backup decision (D2.2). Once the seal is stored, the draft is dropped and
 * Back is no longer offered (D2.3).
 */

import { BRAND_COPY } from "@/components/brand/copy";

import { REAL_COPY } from "../copy";
import {
  CLEARED_WRITE_DRAFT,
  INITIAL_WRITE_DRAFT,
  reduceWriteDraft,
  type WriteDraft,
  type WriteDraftEvent,
} from "../write-draft";

/**
 * The steps of /seal, in order. The writing steps are in the new look. Numbers
 * is part of Questions: only OPEN_NUMBERS reaches it, and Back leaves it.
 */
export const LIVE_STEPS = ["letter", "questions", "numbers", "seal", "sealed"] as const;

export type StepperStep = (typeof LIVE_STEPS)[number];

/** The writing steps. Each has its own page, outside the Live_Stepper. */
export type WritingStep = Exclude<StepperStep, "seal" | "sealed">;

export function isWritingStep(step: StepperStep): step is WritingStep {
  return step !== "seal" && step !== "sealed";
}

/**
 * The names on the Step_Track, which the failure screens still show (spec 08,
 * R15). Keep is where the new Sealed screen is. The first two come from Brand_Copy (spec 09 F2), which does
 * not list "Keep".
 */
export const LIVE_STEP_NAMES: readonly string[] = [
  BRAND_COPY.ritualSteps[0].name,
  BRAND_COPY.ritualSteps[1].name,
  REAL_COPY.keepStep,
];

/** The position on the Step_Track, counted from 0. All writing is its first. */
export function stepIndex(step: StepperStep): number {
  if (isWritingStep(step)) return 0;
  return step === "seal" ? 1 : 2;
}

/** The name of a step on the Step_Track. */
export function stepName(step: StepperStep): string {
  return LIVE_STEP_NAMES[stepIndex(step)] ?? "";
}

/** Where Back goes from each step. */
const BACK_TO: Partial<Record<StepperStep, StepperStep>> = {
  questions: "letter",
  numbers: "questions",
  seal: "questions",
};

/** Back is offered on every step after Letter until the seal is stored. */
export function canGoBack(step: StepperStep, sealed: boolean): boolean {
  return BACK_TO[step] !== undefined && !sealed;
}

/** The Step_Track states live in step-track.ts. Re-exported for the stepper. */
export { stepTrackStates, type StepTrackState } from "./step-track";

/** A step change moves focus to the new step's heading (spec 09 D2.6). */
export function movesFocus(from: StepperStep, to: StepperStep): boolean {
  return from !== to;
}

export interface StepperState {
  step: StepperStep;
  draft: WriteDraft;
  /** True once the seal is stored. The draft is dropped at that point. */
  sealed: boolean;
}

export type StepperAction =
  | { type: "NEXT" }
  | { type: "BACK" }
  | { type: "OPEN_NUMBERS" }
  | { type: "DRAFT"; event: WriteDraftEvent }
  | { type: "SEALED" }
  | { type: "GOTO"; step: StepperStep };

/**
 * The stepper state before anything is typed. Starting on `sealed` creates the
 * sealed state with the draft cleared.
 */
export function initialStepperState(step: StepperStep = "letter"): StepperState {
  if (step === "sealed") {
    return { step, draft: CLEARED_WRITE_DRAFT, sealed: true };
  }
  return { step, draft: INITIAL_WRITE_DRAFT, sealed: false };
}

/**
 * Applies one stepper action. Steps only move forward, except Back before the
 * seal is stored. `sealed` is reached only once the seal is stored.
 */
export function reduceStepper(
  state: StepperState,
  action: StepperAction,
): StepperState {
  switch (action.type) {
    case "NEXT": {
      if (state.step === "letter") return { ...state, step: "questions" };
      if (state.step === "questions") return { ...state, step: "seal" };
      if (state.step === "seal" && state.sealed) {
        return { ...state, step: "sealed" };
      }
      return state;
    }
    case "BACK": {
      const step = BACK_TO[state.step];
      return step && !state.sealed ? { ...state, step } : state;
    }
    case "OPEN_NUMBERS":
      return state.step === "questions" ? { ...state, step: "numbers" } : state;
    case "DRAFT": {
      if (state.sealed) return state;
      return { ...state, draft: reduceWriteDraft(state.draft, action.event) };
    }
    case "SEALED":
      return { ...state, sealed: true, draft: CLEARED_WRITE_DRAFT };
    case "GOTO": {
      // Forward only. Returning the same state keeps React from re-rendering.
      if (LIVE_STEPS.indexOf(action.step) <= LIVE_STEPS.indexOf(state.step)) return state;
      if (action.step === "sealed" && !state.sealed) return state;
      return { ...state, step: action.step };
    }
  }
}
