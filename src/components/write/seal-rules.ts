// The rules of the Seal screen (spec 22, design.md "Seal"). They sit on the
// tested rules in `live/`, so no limit is written twice. Pure module.

import type { BackupChoiceValue, WriteDraft } from "@/components/live/write-draft";

import { WRITE_COPY } from "./copy";
import { letterProblem } from "./letter-rules";
import { problemWords, questionsProblems } from "./questions-rules";

/** The backup key, or none. Without one the wax waits for `none-understood`. */
export type BackupPlan = "key" | "none" | "none-understood";

/** The two boxes, from the choice the draft holds. */
export function backupPlan(choice: BackupChoiceValue | null): BackupPlan {
  if (choice === "card") return "key";
  return choice === "skip" ? "none-understood" : "none";
}

/** The choice to hold in the draft for the two boxes. */
export function backupChoiceFor(plan: BackupPlan): BackupChoiceValue | null {
  if (plan === "key") return "card";
  return plan === "none-understood" ? "skip" : null;
}

/**
 * What still has to change on an earlier screen before the letter can be
 * sealed, or "". The earlier screens hold the writer back too, so this is the
 * last check. `sealingDay` is YYYY-MM-DD.
 */
export function sealProblem(draft: WriteDraft, sealingDay: string): string {
  const letter = letterProblem(draft.text);
  if (letter !== null) {
    return letter === "letter_empty" ? WRITE_COPY.letterEmpty : WRITE_COPY.letterTooLong;
  }
  const [first] = questionsProblems(draft, sealingDay);
  return first ? problemWords(first, draft, sealingDay) : "";
}
