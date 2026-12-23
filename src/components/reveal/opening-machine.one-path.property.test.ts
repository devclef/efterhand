// Feature: 10-own-questions, Property 7: Opening goes straight to Testify on one path
//
// Property: opening goes straight to Testify on one path. For any opened
// payload, OPENED from `unlocking` gives `open_failed` with `invalid_payload`
// when the payload has more than TEXT_ANSWERS_MAX text questions (C3.9).
// Otherwise it gives `recall` with one empty draft per question.
//
// Validates: Requirements C1.1, C1.2, C3.9.

import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import type { PayloadV1 } from "@/lib/seal-format";
import { TEXT_ANSWERS_MAX } from "@/lib/recall/limits";
import {
  reduce,
  type FlowState,
  type Opened,
} from "./opening-machine";

const UNLOCKING: FlowState = {
  tag: "unlocking",
  envelope: {},
  envelopeHash: "h",
  unlock: { passkey: null, backup: true },
};

const KIND = fc.constantFrom("text" as const, "number" as const);

/** A payload whose recall questions follow the generated kinds, in order. */
function openedFor(kinds: ("text" | "number")[]): Opened {
  const recall_questions = kinds.map((kind, i) =>
    kind === "text"
      ? { id: `t${i}`, answer_type: "text", text: "Author question" }
      : {
          id: `n${i}`,
          answer_type: "number",
          text: "Number question",
          metric_id: "m1",
        },
  );
  const payload = { recall_questions } as unknown as PayloadV1;
  return {
    letterId: "abc123",
    header: {
      sealedAt: "2024-05-01T00:00:00.000Z",
      opensAt: "2024-06-01T00:00:00.000Z",
    },
    payload,
    openingKey: {} as unknown as CryptoKey,
    envelopeHash:
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  };
}

// Feature: 10-own-questions, Property 7: Opening goes straight to Testify on one path
describe("Property 7: opening goes straight to Testify on one path", () => {
  it("reaches recall with empty drafts and applies the text cap", async () => {
    await fc.assert(
      fc.property(fc.array(KIND, { maxLength: 8 }), (kinds) => {
        const opened = openedFor(kinds);
        const next = reduce(UNLOCKING, { type: "OPENED", opened });

        const textCount = kinds.filter((kind) => kind === "text").length;
        if (textCount > TEXT_ANSWERS_MAX) {
          expect(next).toEqual({
            tag: "open_failed",
            kind: "invalid_payload",
          });
          return;
        }

        expect(next.tag).toBe("recall");
        if (next.tag !== "recall") return;
        expect(Object.keys(next.drafts).sort()).toEqual(
          opened.payload.recall_questions.map((q) => q.id).sort(),
        );
        for (const draft of Object.values(next.drafts)) {
          expect(draft).toEqual({ text: "", noAnswer: false });
        }
      }),
      { numRuns: 100 },
    );
  });
});
