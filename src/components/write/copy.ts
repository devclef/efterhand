// The words of the writing screens (spec 22, design.md "Letter"). The words
// quoted there are final. Pure module: no React.

import { LIVE_COPY } from "@/components/live/copy";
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
