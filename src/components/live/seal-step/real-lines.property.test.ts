// Feature: 19-real-sealing-stepper, Property 6: Real seal-step lines change only where specified and never name the demo
//
// Property test over the inputs of pressStatusLine and sealStepsView (spec 19,
// design "Correctness Properties" 6). An unset date changes only the line the
// spec names, and no line may contain the word "demo". fast-check runs each
// property at least 100 times.

import { describe, expect, it } from "vitest";
import * as fc from "fast-check";

import { REAL_COPY } from "../copy";
import type { BackupChoiceValue } from "../write-draft";
import {
  pressStatusLine,
  type MotionSetting,
  type PressStatusTag,
} from "./press-status";
import { sealStepsView } from "./seal-steps";

const TAGS: readonly PressStatusTag[] = [
  "write",
  "creating",
  "created",
  "confirming",
  "preparing",
  "sealing",
];
const CHOICES: readonly (BackupChoiceValue | null)[] = [null, "card", "skip"];
const MOTIONS: readonly MotionSetting[] = ["full", "reduced", "calm"];

const tagArb = fc.constantFrom(...TAGS);
const choiceArb = fc.constantFrom(...CHOICES);
const motionArb = fc.constantFrom(...MOTIONS);
const flagArb = fc.option(fc.boolean(), { nil: undefined });

const DEMO_WORD = /demo/i;

// Feature: 19-real-sealing-stepper, Property 6: Real seal-step lines change only where specified and never name the demo
describe("pressStatusLine inputs (spec 19, Property 6)", () => {
  it("an unset date changes the line only for a write state with a choice and an unset date", async () => {
    await fc.assert(
      fc.property(
        tagArb,
        choiceArb,
        motionArb,
        flagArb,
        (tag, backupChoice, motion, needsDate) => {
          const line = pressStatusLine({
            tag,
            backupChoice,
            motion,
            needsDate,
          });
          const dated = pressStatusLine({ tag, backupChoice, motion });
          const specified =
            tag === "write" && backupChoice !== null && needsDate === true;
          if (specified) {
            expect(line).toEqual({
              text: REAL_COPY.pressNeedsDate,
              tone: "muted",
            });
          } else {
            expect(line).toEqual(dated);
          }
        },
      ),
    );
  });

  it("never names the demo on a press line", async () => {
    await fc.assert(
      fc.property(tagArb, choiceArb, motionArb, (tag, backupChoice, motion) => {
        const line = pressStatusLine({
          tag,
          backupChoice,
          motion,
          needsDate: true,
        });
        expect(line.text).not.toMatch(DEMO_WORD);
        expect(REAL_COPY.pressNeedsDate).not.toMatch(DEMO_WORD);
      }),
    );
  });
});

// Feature: 19-real-sealing-stepper, Property 6: Real seal-step lines change only where specified and never name the demo
describe("sealStepsView inputs (spec 19, Property 6)", () => {
  it("names the day the passkey is made in the first press's hint in every state", async () => {
    await fc.assert(
      fc.property(tagArb, choiceArb, (tag, backupChoice) => {
        const { one } = sealStepsView({ tag, backupChoice });
        expect(one.hint).toBe(
          one.state === "done"
            ? REAL_COPY.stepPasskeyMade
            : REAL_COPY.stepOneHint,
        );
        expect(one.hint).toMatch(/named for the day you ma(k|d)e it/);
      }),
    );
  });

  it("never names the demo on a hint", async () => {
    await fc.assert(
      fc.property(tagArb, choiceArb, (tag, backupChoice) => {
        const view = sealStepsView({ tag, backupChoice });
        for (const hint of [view.one.hint, view.two.hint]) {
          if (hint !== null) expect(hint).not.toMatch(DEMO_WORD);
        }
      }),
    );
  });
});
