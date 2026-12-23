// Feature: 05-reveal-ceremony, Property 1: Every Flow state maps to exactly one Stage
// Feature: 07-judge-journey, Property 6: every Flow state and local view maps to exactly one Stage
//
// `stageFor` (stages.ts) is the executable form of the R3.1 "Stage resolution"
// table in design.md. This test pins that table across the whole input space:
// every FlowState tag, every reveal stage (1, 2, 3) and arbitrary LocalView
// values, checked against an independent oracle that re-states the table by
// hand. If the function and the table ever drift, a counterexample is found.
//
// The oracle is deliberately NOT a copy of `stageFor`'s control flow: it reads
// the table row by row, so a change to either side is caught. It covers:
//   - loading / openable / verifying -> emerging (any local view, spec 07);
//   - sealed -> sealed (any local view, spec 07);
//   - verifying -> recall (OPENED, spec 10 C1.2; the intact Stage is removed);
//   - recall / submitting / submit_failed -> recall (any local view);
//   - awaiting_key / unlocking -> envelope (spec 06, /l/[id] only);
//   - reveal stage 1 -> "seal" when sealing is true, else "marks";
//   - reveal stage 2 -> "letter" (any local view);
//   - reveal stage 3 -> "figures" while figures is "running", and "close"
//     once it is "settled" (the default local view maps stage 3 to "close");
//   - not_placed / unreachable / verification_failed / open_failed -> error.
//
// Validates R3.1 (spec 05) and R2.1 to R2.5 (spec 07).

import { describe, expect, it } from "vitest";
import * as fc from "fast-check";

import type {
  FlowState,
  OpenFailedKind,
  Opened,
} from "../reveal/opening-machine";
import {
  DEFAULT_LOCAL_VIEW,
  stageFor,
  type LocalView,
  type Stage,
} from "./stages";

// --- fixtures ----------------------------------------------------------------
//
// The payload-bearing FlowState variants need an `Opened`/record/drafts slice
// to type-check. `stageFor` reads none of it except the sealed figure count
// (stages 2 and 3 of a reveal, spec 10 C8.6), so these are minimal shells cast
// to the variant. The payload carries one figure so the letter counts as one
// with figures.

// A bare Opened stand-in. Only `payload.figures.length` is read by stageFor.
const OPENED_STUB: Opened = {
  letterId: "letter-1",
  header: { sealedAt: "2024-10-01T00:00:00.000Z", opensAt: "2024-11-05T00:00:00.000Z" },
  payload: { figures: [{}] } as never,
  openingKey: {} as never,
  envelopeHash:
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
};

const RECORD = { version: 1, answers: [] } as never;
const DRAFTS = {} as never;
const SEALED = { ciphertext: "c", nonce: "n" } as never;

const OPEN_FAILED_KINDS: OpenFailedKind[] = [
  "wrong_key",
  "tampered",
  "unsupported_format",
  "invalid_payload",
  "invalid_input",
];

// --- state arbitraries -------------------------------------------------------
//
// One arbitrary per FlowState tag. The `reveal` tag is split by stage so the
// stage number is a first-class input, exactly as the table rows are. Error
// `open_failed` varies its `kind`; the Stage must stay `error` regardless.

const nonRevealStateArbs: fc.Arbitrary<FlowState>[] = [
  fc.constant<FlowState>({ tag: "loading" }),
  fc.constant<FlowState>({ tag: "sealed", opensAt: "2024-11-05T00:00:00.000Z" }),
  fc.constant<FlowState>({ tag: "openable", envelope: {}, envelopeHash: "h" }),
  fc.constant<FlowState>({
    tag: "awaiting_key",
    envelope: {},
    envelopeHash: "h",
    unlock: { passkey: null, backup: true },
    notice: null,
  }),
  fc.constant<FlowState>({
    tag: "unlocking",
    envelope: {},
    envelopeHash: "h",
    unlock: { passkey: null, backup: true },
  }),
  fc.constant<FlowState>({ tag: "verifying" }),
  fc.constant<FlowState>({
    tag: "recall",
    opened: OPENED_STUB,
    drafts: DRAFTS,
    invalid: [],
  }),
  fc.constant<FlowState>({
    tag: "submitting",
    opened: OPENED_STUB,
    drafts: DRAFTS,
    record: RECORD,
    sealed: SEALED,
  }),
  fc.constant<FlowState>({
    tag: "submit_failed",
    opened: OPENED_STUB,
    drafts: DRAFTS,
    record: RECORD,
    sealed: SEALED,
  }),
  fc.constant<FlowState>({ tag: "not_placed" }),
  fc.constant<FlowState>({ tag: "unreachable" }),
  fc.constant<FlowState>({ tag: "verification_failed" }),
  ...OPEN_FAILED_KINDS.map((kind) =>
    fc.constant<FlowState>({ tag: "open_failed", kind }),
  ),
];

const revealStateArb: fc.Arbitrary<FlowState> = fc
  .constantFrom<1 | 2 | 3>(1, 2, 3)
  .map((stage) => ({ tag: "reveal", opened: OPENED_STUB, record: RECORD, stage }));

// Every FlowState tag, with `reveal` present at each of its three stages.
const stateArb: fc.Arbitrary<FlowState> = fc.oneof(
  ...nonRevealStateArbs,
  revealStateArb,
);

// Arbitrary LocalView: every axis varies freely so "any local view" rows are
// genuinely exercised with emergence, sealing and every figures value.
const localViewArb: fc.Arbitrary<LocalView> = fc.record({
  emergence: fc.constantFrom<LocalView["emergence"]>("running", "done"),
  sealing: fc.boolean(),
  figures: fc.constantFrom<LocalView["figures"]>("running", "settled"),
});

// --- the oracle --------------------------------------------------------------
//
// The R3.1 table, restated independently of stageFor. This is the "named by the
// table" Stage the function must return for every (state, local) pair.

function expectedStage(state: FlowState, local: LocalView): Stage {
  switch (state.tag) {
    case "loading":
    case "openable":
    case "verifying":
      return "emerging";
    case "sealed":
      return "sealed";
    case "awaiting_key":
    case "unlocking":
      return "envelope";

    case "recall":
    case "reading":
    case "submitting":
    case "submit_failed":
      return "recall";
    case "reveal":
      if (state.stage === 1) return local.sealing ? "seal" : "marks";
      if (state.stage === 2) return "letter";
      // stage 3
      return local.figures === "settled" ? "close" : "figures";
    case "not_placed":
    case "unreachable":
    case "verification_failed":
    case "open_failed":
      return "error";
  }
}

// --- the property ------------------------------------------------------------

describe("Property 6: every Flow state and local view maps to exactly one Stage (spec 07, R2.1 to R2.5)", () => {
  // Feature: 07-judge-journey, Property 6: every Flow state and local view maps to exactly one Stage
  it("stageFor returns exactly the Stage named by the table, the same way twice, for every state and local view", async () => {
    await fc.assert(
      fc.property(stateArb, localViewArb, (state, local) => {
        const first = stageFor(state, local);
        expect(first).toBe(expectedStage(state, local));
        expect(stageFor(state, local)).toBe(first);
      }),
      { numRuns: 100 },
    );
  });

  it("maps the default local view's stage-3 reveal to close (R3.1 'Final state first')", () => {
    expect(DEFAULT_LOCAL_VIEW).toEqual({
      emergence: "done",
      sealing: false,
      figures: "settled",
    });
    const stage3: FlowState = {
      tag: "reveal",
      opened: OPENED_STUB,
      record: RECORD,
      stage: 3,
    };
    expect(stageFor(stage3, DEFAULT_LOCAL_VIEW)).toBe("close");
  });

  it("resolves stages 2 and 3 of a reveal with no figures both to close (spec 10 C8.6)", () => {
    const noFigures = {
      ...OPENED_STUB,
      payload: { figures: [] } as never,
    } as Opened;
    const stage2: FlowState = {
      tag: "reveal",
      opened: noFigures,
      record: RECORD,
      stage: 2,
    };
    const stage3: FlowState = {
      tag: "reveal",
      opened: noFigures,
      record: RECORD,
      stage: 3,
    };
    expect(stageFor(stage2, DEFAULT_LOCAL_VIEW)).toBe("close");
    expect(stageFor(stage3, DEFAULT_LOCAL_VIEW)).toBe("close");
  });

  it("maps the emerging and sealed flow states to their own Stages, whatever the local view", async () => {
    await fc.assert(
      fc.property(localViewArb, (local) => {
        expect(stageFor({ tag: "loading" }, local)).toBe("emerging");
        expect(stageFor({ tag: "verifying" }, local)).toBe("emerging");
        expect(
          stageFor({ tag: "sealed", opensAt: "2024-11-05T00:00:00.000Z" }, local),
        ).toBe("sealed");
      }),
      { numRuns: 100 },
    );
  });
});

// Feature: 08-judge-polish, Property 10: The focus rule
//
// `focusTargetFor`, `afterFirstStep`, `afterGhost` and `shouldRescueFocus` are
// the executable form of spec 08 design.md "Focus after \"See the numbers\"",
// "The Hero after the First_Step" and "The reveal layout after the Ghost
// leaves". These are example tests, one per table row, plus the Property 10
// sweep over every pair of Stages.

import {
  afterFirstStep,
  afterGhost,
  focusTargetFor,
  shouldRescueFocus,
  type FocusTarget,
} from "./stages";

const ALL_STAGES: Stage[] = [
  "emerging",
  "sealed",
  "envelope",
  "recall",
  "marks",
  "seal",
  "letter",
  "figures",
  "close",
  "error",
];

describe("focusTargetFor (spec 08 focus table, spec 10 shape)", () => {
  const FIGURES = { authorQuestions: false, figures: true };

  it("returns figures-heading for letter to figures (See the numbers)", () => {
    expect(focusTargetFor("letter", "figures", FIGURES)).toEqual({ kind: "figures-heading" });
  });

  it("returns figures-heading for letter, marks and seal to close when there are figures (Show everything)", () => {
    expect(focusTargetFor("letter", "close", FIGURES)).toEqual({ kind: "figures-heading" });
    expect(focusTargetFor("marks", "close", FIGURES)).toEqual({ kind: "figures-heading" });
    expect(focusTargetFor("seal", "close", FIGURES)).toEqual({ kind: "figures-heading" });
  });

  it("returns figures-heading for marks and seal to figures (Skip to the receipts)", () => {
    expect(focusTargetFor("marks", "figures", FIGURES)).toEqual({ kind: "figures-heading" });
    expect(focusTargetFor("seal", "figures", FIGURES)).toEqual({ kind: "figures-heading" });
  });

  it("returns none for the settle from figures to close", () => {
    expect(focusTargetFor("figures", "close", FIGURES)).toEqual({ kind: "none" });
  });

  it("returns default for the same Stage and for a null previous (first mount)", () => {
    for (const stage of ALL_STAGES) {
      expect(focusTargetFor(stage, stage, FIGURES)).toEqual({ kind: "default" });
      expect(focusTargetFor(null, stage, FIGURES)).toEqual({ kind: "default" });
    }
  });

  it("returns default for the other pairs, and stage-heading only for emerging to recall", () => {
    expect(focusTargetFor("emerging", "recall", FIGURES)).toEqual({ kind: "stage-heading" });
    expect(focusTargetFor("recall", "marks", FIGURES)).toEqual({ kind: "default" });
    expect(focusTargetFor("marks", "seal", FIGURES)).toEqual({ kind: "default" });
    expect(focusTargetFor("seal", "letter", FIGURES)).toEqual({ kind: "default" });
    expect(focusTargetFor("letter", "letter", FIGURES)).toEqual({ kind: "default" });
    expect(focusTargetFor("figures", "letter", FIGURES)).toEqual({ kind: "default" });
  });

  it("follows the spec 10 table for every pair of Stages with figures", () => {
    for (const prev of [null, ...ALL_STAGES] as (Stage | null)[]) {
      for (const next of ALL_STAGES) {
        let expected: FocusTarget = { kind: "default" };
        if (prev === "emerging" && next === "recall") {
          expected = { kind: "stage-heading" };
        } else if (
          next === "figures" &&
          (prev === "letter" || prev === "marks" || prev === "seal")
        ) {
          expected = { kind: "figures-heading" };
        } else if (
          next === "close" &&
          (prev === "letter" || prev === "marks" || prev === "seal")
        ) {
          expected = { kind: "figures-heading" };
        } else if (prev === "figures" && next === "close") {
          expected = { kind: "none" };
        }
        expect(focusTargetFor(prev, next, FIGURES)).toEqual(expected);
      }
    }
  });
});

describe("afterFirstStep (spec 08 hero table)", () => {
  it("is true for recall, marks, seal, letter, figures and close", () => {
    for (const stage of ["recall", "marks", "seal", "letter", "figures", "close"] as Stage[]) {
      expect(afterFirstStep(stage)).toBe(true);
    }
  });

  it("is false for emerging, sealed, envelope and error", () => {
    for (const stage of ["emerging", "sealed", "envelope", "error"] as Stage[]) {
      expect(afterFirstStep(stage)).toBe(false);
    }
  });
});

describe("afterGhost (spec 08 reveal layout table)", () => {
  it("is true for letter, figures and close", () => {
    expect(afterGhost("letter")).toBe(true);
    expect(afterGhost("figures")).toBe(true);
    expect(afterGhost("close")).toBe(true);
  });

  it("is false before the Ghost leaves", () => {
    for (const stage of ["emerging", "sealed", "envelope", "recall", "marks", "seal", "error"] as Stage[]) {
      expect(afterGhost(stage)).toBe(false);
    }
  });
});

describe("shouldRescueFocus (spec 08 removed-focus fallback)", () => {
  it("rescues only when focus is on body and the target is none", () => {
    expect(shouldRescueFocus(true, { kind: "none" })).toBe(true);
  });

  it("does not rescue when focus is on an element", () => {
    expect(shouldRescueFocus(false, { kind: "none" })).toBe(false);
  });

  it("does not rescue for a target that already moves focus", () => {
    expect(shouldRescueFocus(true, { kind: "figures-heading" })).toBe(false);
    expect(shouldRescueFocus(true, { kind: "default" })).toBe(false);
    expect(shouldRescueFocus(false, { kind: "figures-heading" })).toBe(false);
    expect(shouldRescueFocus(false, { kind: "default" })).toBe(false);
  });
});
