// The answers in the draft (spec 15, R7.4): a blank answer blocks the press and
// never reaches the payload. The answer field itself is on the Questions screen
// (write/QuestionsScreen.test.tsx).

import { describe, expect, it } from "vitest";

import { buildLivePayload } from "./build-payload";
import { DEFAULT_QUESTION } from "./occasions";
import {
  canPress,
  INITIAL_WRITE_DRAFT,
  type WriteDraft,
} from "./write-draft";

const SEALING_DAY = "2026-11-20";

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
