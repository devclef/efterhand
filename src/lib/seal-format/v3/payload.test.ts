import { describe, expect, it } from "vitest";
import { payloadV3Schema } from "./payload";
import { payloadV3Schema as payloadV3FromBarrel } from "../index";

// A minimal valid v3 payload: a v2 payload with a name.
const validPayloadV3 = {
  format_version: 3,
  name: "The autumn letter",
  letter_text: "A letter to my future self.",
  metrics: [
    {
      id: "fuel-us",
      display_name: "Regular gasoline",
      unit: "USD per gallon",
      region: "U.S. city average",
      source: "U.S. EIA",
      series_id: "EMM_EPMR_PTE_NUS_DPG",
    },
  ],
  figures: [],
  recall_questions: [
    {
      id: "q1",
      answer_type: "number",
      text: "What do you think a gallon of gas cost then?",
      metric_id: "fuel-us",
    },
    {
      id: "q2",
      answer_type: "text",
      text: "How did that autumn feel?",
      sealed_answer: "Quiet, and busy with the harvest.",
    },
  ],
};

function withName(name: unknown) {
  return { ...validPayloadV3, name };
}

function firstIssuePath(value: unknown): PropertyKey[] | undefined {
  const result = payloadV3Schema.safeParse(value);
  return result.success ? undefined : result.error.issues[0].path;
}

describe("payloadV3Schema", () => {
  it("accepts a valid v3 payload", () => {
    expect(payloadV3Schema.safeParse(validPayloadV3).success).toBe(true);
  });

  it("is exported from the seal-format barrel", () => {
    expect(payloadV3FromBarrel).toBe(payloadV3Schema);
  });

  it("rejects a payload without a name, and names its path", () => {
    const { name, ...rest } = validPayloadV3;
    void name;
    expect(firstIssuePath(rest)).toEqual(["name"]);
  });

  it("rejects a name that is not a string", () => {
    for (const bad of [null, 7, ["a"], { a: 1 }]) {
      expect(firstIssuePath(withName(bad))).toEqual(["name"]);
    }
  });

  it("rejects an empty name", () => {
    expect(firstIssuePath(withName(""))).toEqual(["name"]);
  });

  it("accepts a name of exactly 60 code points and rejects 61", () => {
    expect(payloadV3Schema.safeParse(withName("a".repeat(60))).success).toBe(
      true,
    );
    expect(firstIssuePath(withName("a".repeat(61)))).toEqual(["name"]);
  });

  it("counts astral characters once: 60 accepted, 61 rejected", () => {
    // U+1F56F is two UTF-16 units but one code point.
    const astral = "\u{1F56F}";
    expect(astral.length).toBe(2);
    expect(payloadV3Schema.safeParse(withName(astral.repeat(60))).success).toBe(
      true,
    );
    expect(firstIssuePath(withName(astral.repeat(61)))).toEqual(["name"]);
    // A mix: 59 ASCII plus one astral is 60 code points (61 UTF-16 units).
    expect(
      payloadV3Schema.safeParse(withName("a".repeat(59) + astral)).success,
    ).toBe(true);
  });

  it("accepts a name with spaces inside it", () => {
    expect(payloadV3Schema.safeParse(withName("Work, year two")).success).toBe(
      true,
    );
  });

  it("rejects a name with whitespace around it instead of trimming it", () => {
    for (const bad of [
      " Letter",
      "Letter ",
      " Letter ",
      "\tLetter",
      "Letter\u00a0",
      "\u3000Letter",
      " ",
    ]) {
      expect(firstIssuePath(withName(bad))).toEqual(["name"]);
    }
  });

  it("rejects a name with control characters", () => {
    for (const bad of [
      "Let\u0000ter",
      "Let\u0007ter",
      "Let\nter",
      "Let\rter",
      "Let\u001bter",
      "Let\u007fter",
      "Let\u0085ter",
      "Let\u009fter",
    ]) {
      expect(firstIssuePath(withName(bad))).toEqual(["name"]);
    }
  });

  it("rejects an extra key on the payload (strict object)", () => {
    expect(
      payloadV3Schema.safeParse({ ...validPayloadV3, wax: "red" }).success,
    ).toBe(false);
    expect(
      payloadV3Schema.safeParse({ ...validPayloadV3, title: "x" }).success,
    ).toBe(false);
  });

  it("rejects an extra key on a recall question (strict object)", () => {
    const bad = {
      ...validPayloadV3,
      recall_questions: [
        validPayloadV3.recall_questions[0],
        { ...validPayloadV3.recall_questions[1], hint: "x" },
      ],
    };
    expect(payloadV3Schema.safeParse(bad).success).toBe(false);
  });

  it("still requires sealed_answer on a text question, as in version 2", () => {
    const question: Record<string, unknown> = {
      ...validPayloadV3.recall_questions[1],
    };
    delete question.sealed_answer;
    const bad = {
      ...validPayloadV3,
      recall_questions: [validPayloadV3.recall_questions[0], question],
    };
    expect(firstIssuePath(bad)).toEqual([
      "recall_questions",
      1,
      "sealed_answer",
    ]);
  });

  it("rejects format_version 1 and 2", () => {
    for (const v of [1, 2]) {
      expect(firstIssuePath({ ...validPayloadV3, format_version: v })).toEqual([
        "format_version",
      ]);
    }
  });
});
