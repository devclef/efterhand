// The steps of sealing a letter, for the bottom bar of every writing screen
// (spec 22, design.md "Letter"). Numbers is part of Questions, not a step.

import { WRITE_COPY } from "./copy";

export const WRITE_STEPS = [
  { id: "letter", label: WRITE_COPY.stepLetter },
  { id: "questions", label: WRITE_COPY.stepQuestions },
  { id: "seal", label: WRITE_COPY.stepSeal },
] as const;
