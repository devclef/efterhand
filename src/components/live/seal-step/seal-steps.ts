// Feature: 15-the-flow (spec 15, task 9; prototype screens 9 to 15).
//
// The two presses shown under the wax on the Press the seal step, as plain
// data. Each press is `pending`, `current` or `done`. Only the reader's own
// next press is `current`, and only `current` carries its hint line.

import { REAL_COPY } from "../copy";
import { PRESS_COPY } from "../press/copy";
import type { BackupChoiceValue } from "../write-draft";
import type { PressStatusTag } from "./press-status";

export type SealStepState = "pending" | "current" | "done";

export type SealStepsView = {
  one: { state: SealStepState; hint: string | null };
  two: { state: SealStepState; hint: string | null };
};

/**
 * The state of each press for a seal state. Before a backup choice nothing is
 * current. After it, the first press is the next action. Once the passkey is
 * made the second press is the next action. Press one's hint is `stepOneHint`
 * while it is pending or current, and `stepPasskeyMade` once it is done. Press
 * two's hint is `stepTwoHint` only in the confirming state, so it is null in
 * `created` and while the letter is prepared or sealed. With a passkey the
 * writer already has there is nothing to make, so press one is done with no hint.
 */
export function sealStepsView(input: {
  tag: PressStatusTag;
  backupChoice: BackupChoiceValue | null;
}): SealStepsView {
  const { tag, backupChoice } = input;
  const { stepOneHint, stepPasskeyMade } = REAL_COPY;
  if (tag === "write" && backupChoice === null) {
    return {
      one: { state: "pending", hint: stepOneHint },
      two: { state: "pending", hint: null },
    };
  }
  if (tag === "write" || tag === "creating") {
    return {
      one: { state: "current", hint: stepOneHint },
      two: { state: "pending", hint: null },
    };
  }
  if (tag === "using_existing") {
    return {
      one: { state: "done", hint: null },
      two: { state: "current", hint: null },
    };
  }
  if (tag === "created") {
    return {
      one: { state: "done", hint: stepPasskeyMade },
      two: { state: "current", hint: null },
    };
  }
  // confirming, preparing, sealing: the first press is done.
  return {
    one: { state: "done", hint: stepPasskeyMade },
    two: {
      state: "current",
      hint: tag === "confirming" ? PRESS_COPY.stepTwoHint : null,
    },
  };
}
