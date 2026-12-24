import { describe, expect, it } from "vitest";

import { OCCASIONS } from "@/components/live/occasions";
import {
  DEFAULT_QUESTION,
  INITIAL_WRITE_DRAFT,
  reduceWriteDraft,
  type WriteDraft,
} from "@/components/live/write-draft";

import {
  INITIAL_PROMPT_MEMORY,
  choosePrompt,
  hasAnythingTyped,
  letterCount,
  letterProblem,
  questionToOffer,
} from "./letter-rules";

const draft = (over: Partial<WriteDraft> = {}): WriteDraft => ({
  ...INITIAL_WRITE_DRAFT,
  ...over,
});

describe("letterCount", () => {
  it.each([
    [0, null],
    [4499, null],
    [4500, "4,500 of 5,000 characters"],
    [5000, "5,000 of 5,000 characters"],
    [5001, "5,001 of 5,000 characters"],
  ])("at %i characters gives %j", (length, shown) => {
    expect(letterCount("a".repeat(length))).toBe(shown);
    expect(letterCount("🌲".repeat(length))).toBe(shown);
  });
});

describe("letterProblem", () => {
  it.each([
    ["", "letter_empty"],
    [" \n\t", "letter_empty"],
    ["a", null],
    ["a".repeat(4499), null],
    ["a".repeat(4500), null],
    ["a".repeat(5000), null],
    ["🌲".repeat(5000), null],
    ["a".repeat(5001), "letter_too_long"],
  ])("case %#", (text, problem) => {
    expect(letterProblem(text)).toBe(problem);
  });
});

describe("hasAnythingTyped", () => {
  it("is false for a new letter and a blank name", () => {
    expect(hasAnythingTyped(draft())).toBe(false);
    expect(hasAnythingTyped(draft({ name: "  " }))).toBe(false);
  });

  it("is true for a name, a letter or an answer", () => {
    expect(hasAnythingTyped(draft({ name: "Autumn" }))).toBe(true);
    expect(hasAnythingTyped(draft({ text: "Hello" }))).toBe(true);
    expect(hasAnythingTyped(draft({ answers: ["Yes"] }))).toBe(true);
  });
});

describe.each(OCCASIONS)("choosing the prompt $label", ({ id, starter, questions }) => {
  it.each(["", " \n "])("fills in its starter when the letter is %j", (text) => {
    const { event, memory } = choosePrompt(draft({ text }), INITIAL_PROMPT_MEMORY, id);
    expect(event).toEqual({ type: "OCCASION_APPLIED", text: starter, questions });
    expect(memory).toEqual({ occasion: id, appliedQuestions: questions });
  });

  it("keeps typed text", () => {
    const { event } = choosePrompt(draft({ text: "My words" }), INITIAL_PROMPT_MEMORY, id);
    expect(event.text).toBe("My words");
    expect(event.questions).toEqual(questions);
  });

  it.each(OCCASIONS.filter((earlier) => earlier.starter !== ""))(
    "keeps the unedited starter of $label and swaps the question",
    (earlier) => {
      const first = choosePrompt(draft(), INITIAL_PROMPT_MEMORY, earlier.id);
      const held = reduceWriteDraft(draft(), first.event);
      const second = choosePrompt(held, first.memory, id);
      expect(second.event.text).toBe(earlier.starter);
      expect(second.event.questions).toEqual(questions);
    },
  );

  it("keeps a typed question and offers its own", () => {
    const typed = draft({ questions: ["Where do I live?"] });
    const { event, memory } = choosePrompt(typed, INITIAL_PROMPT_MEMORY, id);
    expect(event.questions).toEqual(["Where do I live?"]);
    expect(questionToOffer(memory.occasion, event.questions)).toBe(questions[0]);
  });
});

describe("choosing a prompt after answering", () => {
  it.each([
    ["the default question", { questions: [DEFAULT_QUESTION], answers: ["The move"] }],
    ["a question left blank", { questions: ["Mine?", ""], answers: ["", "The move"] }],
  ])("keeps every answer: %s", (_, over) => {
    const before = draft(over);
    const { event, memory } = choosePrompt(before, INITIAL_PROMPT_MEMORY, "work");
    const after = reduceWriteDraft(before, event);
    expect(after.questions).toEqual(before.questions);
    expect(after.answers).toEqual(before.answers);
    expect(questionToOffer(memory.occasion, after.questions)).toBe(
      "What is on my mind about work right now?",
    );
  });

  it("can still replace the default question once the answer is cleared", () => {
    const { memory } = choosePrompt(draft({ answers: ["x"] }), INITIAL_PROMPT_MEMORY, "work");
    const { event } = choosePrompt(draft(), memory, "year");
    expect(event.questions).toEqual(["What do I hope this year holds?"]);
  });
});

describe("questionToOffer", () => {
  it("offers nothing without a prompt, or when the letter already asks it", () => {
    expect(questionToOffer(null, [])).toBeNull();
    expect(questionToOffer("blank", [` ${DEFAULT_QUESTION} `])).toBeNull();
  });
});
