// The answers on the Seal step (spec 15, R7.4): a blank answer blocks the press,
// and a filled answer lets it through. The answer field itself is on the
// Questions screen (write/QuestionsScreen.test.tsx). Static markup only: the
// project has no DOM test library.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DEMO_FIGURES } from "@/lib/figures/demo";

import { listPickableSeries } from "./catalogue-list";
import { buildLivePayload } from "./build-payload";
import { DEFAULT_QUESTION } from "./occasions";
import type { SealState } from "./seal-machine";
import { INITIAL_TOUCHED, type TouchedState } from "./touched";
import { WriteForm, type WriteFormProps } from "./WriteForm";
import {
  canPress,
  INITIAL_WRITE_DRAFT,
  type WriteDraft,
} from "./write-draft";

const SERIES = listPickableSeries(DEMO_FIGURES);
const SEALING_DAY = "2026-11-20";

const REAL_DATE = {
  value: "2027-06-01",
  min: "2027-01-01",
  timeZoneFallback: false,
  onChange: () => {},
};

function realForm(
  answers: string[],
  touched: TouchedState = INITIAL_TOUCHED,
): string {
  const props: WriteFormProps = {
    backupChoice: "card",
    series: SERIES,
    state: { tag: "write" } as SealState,
    cryptoLoaded: true,
    onCreatePress: () => {},
    onConfirmPress: () => {},
    text: "A letter to my future self.",
    metricIds: [],
    warningTicked: true,
    backupCardTicked: true,
    touched,
    realDate: REAL_DATE,
    sealingDay: SEALING_DAY,
    questions: [DEFAULT_QUESTION],
    answers,
  };
  return renderToStaticMarkup(createElement(WriteForm, props));
}

/** The Seal step's press button tag, so its aria-disabled state can be read. */
function pressTag(html: string): string {
  return /<button[^>]*data-seal-button[^>]*>/.exec(html)?.[0] ?? "";
}

describe("/seal question rows: the answer gates the press", () => {
  it("blocks the press while the answer is blank", () => {
    const html = realForm([""]);
    expect(pressTag(html)).toContain('aria-disabled="true"');
  });

  it("lets the press through once the answer is filled in", () => {
    const html = realForm(["I was at the coast with my sister."]);
    expect(pressTag(html)).toContain("data-seal-button");
    expect(pressTag(html)).not.toContain('aria-disabled="true"');
  });
});

describe("the press gate and the payload read the answers", () => {
  const draft = (answers: string[]): WriteDraft => ({
    ...INITIAL_WRITE_DRAFT,
    text: "A letter to my future self.",
    backupChoice: "card",
    backupCardTicked: true,
    warningTicked: true,
    answers,
  });

  it("canPress is false for a blank answer and true for a filled one", () => {
    expect(canPress(draft([""]), SEALING_DAY)).toBe(false);
    expect(canPress(draft(["   "]), SEALING_DAY)).toBe(false);
    expect(canPress(draft(["A filled answer."]), SEALING_DAY)).toBe(true);
  });

  it("buildLivePayload never builds a whitespace-only sealed_answer", () => {
    expect(() =>
      buildLivePayload({
        text: "A letter.",
        metricIds: [],
        authorQuestions: [DEFAULT_QUESTION],
        authorAnswers: ["   "],
        sealedDate: SEALING_DAY,
        figures: { series: new Map() } as never,
      }),
    ).toThrow(/non-blank sealed answer/);
  });
});
