/**
 * The step order and the stepper state for the Live_Stepper (spec 09, D2).
 *
 * Pure module: no React, so the order, Back rule and draft handling are tested
 * in Node. The stepper keeps the write draft in this state while the visitor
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
 * The three steps of /seal, in order: write, press the seal, and the sealed
 * step, shown as Keep (spec 08, R15).
 */
export const LIVE_STEPS = ["write", "seal", "sealed"] as const;

export type StepperStep = (typeof LIVE_STEPS)[number];

/**
 * The visible step names. The first two come from Brand_Copy (spec 09 F2),
 * which does not list "Keep".
 */
export const LIVE_STEP_NAMES: readonly string[] = [
  BRAND_COPY.ritualSteps[0].name,
  BRAND_COPY.ritualSteps[1].name,
  REAL_COPY.keepStep,
];

/** The position of a step, counted from 0. */
export function stepIndex(step: StepperStep): number {
  return LIVE_STEPS.indexOf(step);
}

/** The visible name of a step. */
export function stepName(step: StepperStep): string {
  return LIVE_STEP_NAMES[stepIndex(step)] ?? "";
}

/** Back is offered only on `seal`, and only before the seal is stored. */
export function canGoBack(step: StepperStep, sealed: boolean): boolean {
  return step === "seal" && !sealed;
}

/** The Step_Track states live in step-track.ts. Re-exported for the stepper. */
export { stepTrackStates, type StepTrackState } from "./step-track";

/**
 * Whether a step is drawn on the Primary_Card (spec 12, X1). Only Write is; the
 * other steps bring their own surface.
 */
export function hasPrimaryCard(step: StepperStep): boolean {
  return step === "write";
}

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
  | { type: "DRAFT"; event: WriteDraftEvent }
  | { type: "SEALED" }
  | { type: "GOTO"; step: StepperStep };

/**
 * The stepper state before anything is typed. Starting on `sealed` creates the
 * sealed state with the draft cleared.
 */
export function initialStepperState(step: StepperStep = "write"): StepperState {
  if (step === "sealed") {
    return { step, draft: CLEARED_WRITE_DRAFT, sealed: true };
  }
  return { step, draft: INITIAL_WRITE_DRAFT, sealed: false };
}

/**
 * Applies one stepper action. Steps only move forward, except Back from `seal`
 * before the seal is stored. `sealed` is reached only once the seal is stored.
 */
export function reduceStepper(
  state: StepperState,
  action: StepperAction,
): StepperState {
  switch (action.type) {
    case "NEXT": {
      if (state.step === "write") return { ...state, step: "seal" };
      if (state.step === "seal" && state.sealed) {
        return { ...state, step: "sealed" };
      }
      return state;
    }
    case "BACK":
      return canGoBack(state.step, state.sealed)
        ? { ...state, step: "write" }
        : state;
    case "DRAFT": {
      if (state.sealed) return state;
      return { ...state, draft: reduceWriteDraft(state.draft, action.event) };
    }
    case "SEALED":
      return { ...state, sealed: true, draft: CLEARED_WRITE_DRAFT };
    case "GOTO": {
      // Forward only. Returning the same state keeps React from re-rendering.
      if (stepIndex(action.step) <= stepIndex(state.step)) return state;
      if (action.step === "sealed" && !state.sealed) return state;
      return { ...state, step: action.step };
    }
  }
}
