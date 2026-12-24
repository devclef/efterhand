// The rules of the Letter screen (spec 22, design.md "Letter"). They sit on
// the tested rules in `live/`, so no limit is written twice. Pure module.

import {
  countCodePoints,
  validateWrite,
  type WriteProblem,
} from "@/components/live/form";
import {
  OCCASIONS,
  applyOccasion,
  type OccasionId,
} from "@/components/live/occasions";
import { hasUnsavedWriting } from "@/components/live/seal-step/leave-guard";
import {
  DEFAULT_QUESTION,
  type WriteDraft,
  type WriteDraftEvent,
} from "@/components/live/write-draft";
import { formatCount } from "@/components/ui/letter-date";

import { WRITE_COPY } from "./copy";

/** The count shows from this many characters. */
export const COUNT_FROM = 4500;

/** "4,500 of 5,000 characters", or null while the letter is shorter. */
export function letterCount(text: string): string | null {
  const count = countCodePoints(text);
  if (count < COUNT_FROM) return null;
  return WRITE_COPY.letterCount.replace("{count}", formatCount(count));
}

export type LetterProblem = Extract<
  WriteProblem,
  "letter_empty" | "letter_too_long"
>;

/** The rule the letter's text breaks, or null. */
export function letterProblem(text: string): LetterProblem | null {
  // The other fields belong to later screens, so their problems are left out.
  const problems = validateWrite({ text, metricIds: [], warningTicked: true });
  return (
    problems.find(
      (problem): problem is LetterProblem =>
        problem === "letter_empty" || problem === "letter_too_long",
    ) ?? null
  );
}

/** Whether leaving would lose something the writer typed (Requirement 4.7). */
export function hasAnythingTyped(draft: WriteDraft): boolean {
  return draft.name.trim() !== "" || hasUnsavedWriting(draft);
}

/** What the last prompt did. Memory only: never sent, stored or sealed. */
export interface PromptMemory {
  /** Null until the writer chooses a prompt. */
  occasion: OccasionId | null;
  /** The questions put in for the writer, to tell them from typed ones. */
  appliedQuestions: readonly string[];
}

/** A new letter starts with the default question, which nobody typed. */
export const INITIAL_PROMPT_MEMORY: PromptMemory = {
  occasion: null,
  appliedQuestions: [DEFAULT_QUESTION],
};

export interface ChosenPrompt {
  event: Extract<WriteDraftEvent, { type: "OCCASION_APPLIED" }>;
  memory: PromptMemory;
}

/**
 * Chooses a prompt. Its starter goes in only when the letter is blank
 * (Requirement 4.3). Its question takes the place of one nobody typed.
 */
export function choosePrompt(
  draft: Pick<WriteDraft, "text" | "questions" | "answers">,
  memory: PromptMemory,
  id: OccasionId,
): ChosenPrompt {
  const applied = applyOccasion(
    {
      text: draft.text,
      questions: draft.questions,
      occasion: memory.occasion ?? id,
      // Empty on purpose: applyOccasion replaces a starter it knows about, and
      // here an earlier starter stays like any other text.
      appliedStarter: "",
      appliedQuestions: memory.appliedQuestions,
    },
    id,
  );
  // An answer goes when its question is replaced, so once one is typed the
  // questions stay as they are. `questionToOffer` still offers the new one.
  const answered = draft.answers.some((answer) => answer.trim() !== "");
  return {
    event: {
      type: "OCCASION_APPLIED",
      text: applied.text,
      questions: answered ? [...draft.questions] : applied.questions,
    },
    memory: {
      occasion: id,
      appliedQuestions: answered
        ? memory.appliedQuestions
        : applied.appliedQuestions,
    },
  };
}

/**
 * The chosen prompt's question, for the Questions screen to offer. Null when no
 * prompt is chosen or the letter already asks it.
 */
export function questionToOffer(
  occasion: OccasionId | null,
  questions: readonly string[],
): string | null {
  const question = OCCASIONS.find(({ id }) => id === occasion)?.questions[0];
  if (question === undefined) return null;
  return questions.some((row) => row.trim() === question) ? null : question;
}
