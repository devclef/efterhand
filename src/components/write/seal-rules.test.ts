import { describe, expect, it } from "vitest";

import { INITIAL_WRITE_DRAFT, canPress, reduceWriteDraft, type WriteDraft } from "@/components/live/write-draft";

import { WRITE_COPY } from "./copy";
import { backupChoiceFor, backupPlan, sealProblem } from "./seal-rules";

const TODAY = "2026-12-24";
const READY: WriteDraft = { ...INITIAL_WRITE_DRAFT, text: "Dear me", answers: ["The move"] };
const OWN = { name: "Bread", value: "4", unit: "euros", region: "Oslo", period: "2026-11" };

describe("the two backup boxes", () => {
  it.each([
    ["key", "card", true],
    ["none", null, false],
    ["none-understood", "skip", true],
  ] as const)("%s is the choice %s", (plan, choice, canSeal) => {
    expect(backupChoiceFor(plan)).toBe(choice);
    expect(backupPlan(choice)).toBe(plan);
    // The form's own rule agrees on whether the letter can be sealed.
    expect(canPress(reduceWriteDraft(READY, { type: "BACKUP_CHOICE_CHANGED", choice }), TODAY)).toBe(canSeal);
  });
});

describe("sealProblem", () => {
  it("has nothing to say about a letter that can be sealed, whatever the boxes say", () => {
    expect(sealProblem(READY, TODAY)).toBe("");
    expect(sealProblem({ ...READY, selfReported: [OWN] }, TODAY)).toBe("");
    expect(sealProblem({ ...READY, backupChoice: null, warningTicked: false, backupCardTicked: false }, TODAY)).toBe("");
  });

  it.each<[string, Partial<WriteDraft>, string]>([
    ["no letter", { text: " \n" }, WRITE_COPY.letterEmpty],
    ["a letter that is too long", { text: "a".repeat(5001) }, WRITE_COPY.letterTooLong],
    ["no answer", { answers: [""] }, WRITE_COPY.answerMissing.replace("{n}", "1")],
    ["nothing to answer", { questions: [], answers: [] }, WRITE_COPY.nothingToAnswer],
    ["a number of a day to come", { selfReported: [{ ...OWN, period: "2026-12-25" }] }, WRITE_COPY.ownPeriodProblem],
  ])("names %s", (_name, over, words) => {
    expect(words).not.toBe("");
    expect(sealProblem({ ...READY, ...over }, TODAY)).toBe(words);
  });
});
