// The words of the writing screens (spec 22, design.md "Letter" and
// "Questions"). The words quoted there are final. Pure module: no React.

import { LIVE_COPY } from "@/components/live/copy";
import { DESK_COPY } from "@/components/live/desk/copy";
import { BRAND } from "@/lib/brand";

export const WRITE_COPY = {
  /** The header shows the name with its capital (design.md "Controls"). */
  wordmark: BRAND.name,

  /** The hidden label of the name field, and its placeholder. */
  nameLabel: "Name this letter",
  /** The name of a letter the writer left without one. */
  unnamed: "Letter of {day}",

  letterPlaceholder: "What is true today?",
  letterCount: "{count} of 5,000 characters",
  letterEmpty: LIVE_COPY.letterEmpty,
  letterTooLong: LIVE_COPY.letterTooLong,

  prompt: "Give me a prompt",

  /** The accessible name of the list of steps. */
  stepsLabel: "Steps to seal a letter",
  stepLetter: "Letter",
  stepQuestions: "Questions",
  stepSeal: "Seal",
  next: "Next",

  questionsHeading: "What should you try to remember?",
  questionsIntro: "Answer now. You are asked again before the seal breaks.",
  /** The accessible name of a question's panel and field. `{n}` starts at 1. */
  questionLabel: LIVE_COPY.authorQuestionLabel,
  questionPlaceholder: "Write a question",
  answerLabel: "Your answer today",
  remove: "Remove",
  /** The accessible name of a panel's Remove, and what is said after it. */
  removeQuestion: LIVE_COPY.authorQuestionRemove,
  questionRemoved: LIVE_COPY.authorQuestionRemoved,
  addQuestion: LIVE_COPY.authorQuestionAdd,
  /** Offers the question of the chosen prompt. */
  addPromptQuestion: DESK_COPY.addSuggestion,
  addNumber: "Add a number from today",
  /** With no questions left, and when every question is blank. */
  nothingToAnswer:
    "Add a question or a number, so there is something to answer when the letter opens.",
  questionTooLong: LIVE_COPY.questionTooLong,
  answerTooLong: LIVE_COPY.answerTooLong,
  answerMissing: DESK_COPY.answerMissing,
  backToLetter: LIVE_COPY.backToLetter,

  /** The accessible name of the list of numbers already added. */
  numbersLabel: "Numbers in this letter",
  numberWeek: "Week of {date}",
  /** A chosen figure that is not loaded. No value is shown for it. */
  numberUnavailable: "{name}. This figure can't be loaded now.",
  numberSource: "Source: {source}",
  numberSelfReported: LIVE_COPY.selfReportedTag,
  numberFixture: LIVE_COPY.fixtureLabel,
  removeNumber: LIVE_COPY.selfReportedRemove,
  numberRemoved: "Number {n} removed.",
  numberMissing: LIVE_COPY.selfReportedMissing,
  figuresTooMany: LIVE_COPY.figuresTooMany,

  leave: "Leave",
  leaveTitle: "Leave without sealing?",
  leaveBody: "What you wrote is not saved anywhere.",
  keepWriting: "Keep writing",

  /** The letter card. Its other words are still in the live copy. */
  cardOpens: "Opens {date}",
  cardHint:
    "Scan the code on or after that date. This card holds no key, so it is safe to keep anywhere.",

  /** The backup key card, when it knows the opening date, and its last words. */
  backupCardOpens: "Opens the letter on its own after {date}",
  backupCardKeep:
    "Keep it like a house key. Anyone who holds this card can open the letter. Efterhand cannot replace it.",

  /** On both cards. */
  saveImage: "Save as an image",
  saveImageFailed: "The image was not saved. Try again, or print the card.",
} as const;
