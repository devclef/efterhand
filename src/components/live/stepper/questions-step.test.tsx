// Static-markup tests for the Author_Question rows of the stepper's draft on the
// Questions screen (spec 10, C2 and C9.5). The project has no DOM test library,
// so each test drives the stepper reducer and checks the first render.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { leavingFor } from "@/components/write/leaving.test-data";
import { QuestionsScreen } from "@/components/write/QuestionsScreen";

import { questionsForSeal } from "../author-questions";
import { LIVE_COPY } from "../copy";
import { DEFAULT_QUESTION } from "../occasions";
import {
  initialStepperState,
  reduceStepper,
  type StepperAction,
  type StepperState,
} from "./live-steps";

const STARTER = "Who were you thinking about most when you wrote this?";

/** Folds actions into the stepper state, as SealPage does. */
function run(state: StepperState, ...actions: StepperAction[]): StepperState {
  return actions.reduce(reduceStepper, state);
}

/** Renders the Questions screen with the stepper's draft, as SealPage does. */
function renderQuestions(state: StepperState): string {
  return renderToStaticMarkup(
    createElement(QuestionsScreen, {
      draft: state.draft,
      onDraftChange: () => undefined,
      occasion: null,
      figures: null,
      sealingDay: "2026-11-01",
      leaving: leavingFor(),
      onOpenNumbers: () => undefined,
      onBack: () => undefined,
      onNext: () => undefined,
    }),
  );
}

/** The text of every question field, in row order. */
function rowValues(html: string): string[] {
  const fields = html.match(/<input[^>]*name="question-\d"[^>]*>/g) ?? [];
  return fields.map((field) => /value="([^"]*)"/.exec(field)?.[1] ?? "");
}

describe("Questions: the Author_Question rows of the stepper's draft", () => {
  it("keeps the Live_Prefill row as the first row by default", () => {
    const state = initialStepperState("questions");
    expect(state.draft.questions).toEqual([DEFAULT_QUESTION]);

    const html = renderQuestions(state);
    // Static markup escapes the apostrophe in the prefill text.
    expect(rowValues(html)).toEqual([
      DEFAULT_QUESTION.replace(/'/g, "&#x27;"),
    ]);
    expect(html).toContain(LIVE_COPY.authorQuestionLabel.replace("{n}", "1"));
    expect(html).not.toContain(
      LIVE_COPY.authorQuestionLabel.replace("{n}", "2"),
    );
  });

  it("adds a row typed after the Live_Prefill row", () => {
    const state = run(
      initialStepperState("questions"),
      { type: "DRAFT", event: { type: "QUESTION_ADDED", text: "" } },
      {
        type: "DRAFT",
        event: { type: "QUESTION_CHANGED", index: 1, text: STARTER },
      },
    );
    expect(state.draft.questions).toEqual([DEFAULT_QUESTION, STARTER]);

    const html = renderQuestions(state);
    expect(rowValues(html)).toEqual([
      DEFAULT_QUESTION.replace(/'/g, "&#x27;"),
      STARTER.replace(/'/g, "&#x27;"),
    ]);
    expect(html).toContain(LIVE_COPY.authorQuestionLabel.replace("{n}", "2"));
  });

  it("removes a row, so it no longer renders or seals", () => {
    const state = run(initialStepperState("questions"), {
      type: "DRAFT",
      event: { type: "QUESTION_REMOVED", index: 0 },
    });
    expect(state.draft.questions).toEqual([]);

    const html = renderQuestions(state);
    expect(rowValues(html)).toEqual([]);
    expect(html).not.toContain(
      LIVE_COPY.authorQuestionLabel.replace("{n}", "1"),
    );
  });

  it("clears a row to empty text, which keeps the row but seals nothing", () => {
    const state = run(initialStepperState("questions"), {
      type: "DRAFT",
      event: { type: "QUESTION_CHANGED", index: 0, text: "   " },
    });
    expect(state.draft.questions).toEqual(["   "]);

    const html = renderQuestions(state);
    expect(rowValues(html)).toEqual(["   "]);
  });

  it("leaves a removed or cleared row out of the sealed question list", () => {
    // Three rows: row 1 cleared to empty, row 2 kept with surrounding spaces,
    // row 3 typed then removed. The sealed list keeps only the trimmed text.
    let state = run(
      initialStepperState("questions"),
      { type: "DRAFT", event: { type: "QUESTION_ADDED", text: "" } },
      {
        type: "DRAFT",
        event: { type: "QUESTION_CHANGED", index: 0, text: "" },
      },
      { type: "DRAFT", event: { type: "QUESTION_ADDED", text: "" } },
      {
        type: "DRAFT",
        event: { type: "QUESTION_CHANGED", index: 1, text: "  Kept  " },
      },
      { type: "DRAFT", event: { type: "QUESTION_ADDED", text: "" } },
      {
        type: "DRAFT",
        event: { type: "QUESTION_CHANGED", index: 2, text: "Removed" },
      },
    );
    expect(state.draft.questions).toEqual(["", "  Kept  ", "Removed"]);

    state = run(state, {
      type: "DRAFT",
      event: { type: "QUESTION_REMOVED", index: 2 },
    });
    expect(state.draft.questions).toEqual(["", "  Kept  "]);

    expect(questionsForSeal(state.draft.questions)).toEqual(["Kept"]);
  });

  it("seals the prefill as the only question when nothing else is typed", () => {
    const state = initialStepperState("questions");
    expect(questionsForSeal(state.draft.questions)).toEqual([
      DEFAULT_QUESTION,
    ]);
  });
});
