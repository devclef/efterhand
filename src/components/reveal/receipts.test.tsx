import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EndCard } from "./EndCard";
import { QuestionPair } from "./QuestionPair";
import { SealLine } from "./SealLine";
import { REVEAL_COPY } from "./copy";
import { sealedAnswerOf, testimonyTextOf } from "./receipts";
import type { RecallQuestion } from "./opening-machine";

/** Static markup escapes the apostrophe in "I don't remember". */
const escaped = (text: string) => text.replace(/'/g, "&#x27;");

const HASH = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("sealedAnswerOf (spec 15 R12.2)", () => {
  it("reads the sealed answer of a version 2 text question", () => {
    const question = {
      id: "a1",
      answer_type: "text",
      text: "What worries me most right now?",
      sealed_answer: "That I will say yes and regret it.",
    } as RecallQuestion;
    expect(sealedAnswerOf(question)).toBe("That I will say yes and regret it.");
  });

  it("returns undefined for a version 1 text question, which has none", () => {
    const question = {
      id: "a1",
      answer_type: "text",
      text: "What worries me most right now?",
    } as RecallQuestion;
    expect(sealedAnswerOf(question)).toBeUndefined();
  });

  it("returns undefined for a number question", () => {
    const question = {
      id: "q1",
      answer_type: "number",
      metric_id: "fuel",
      text: "What did a gallon cost then?",
    } as RecallQuestion;
    expect(sealedAnswerOf(question)).toBeUndefined();
  });
});

describe("testimonyTextOf (spec 15 R12.2, Decision 6)", () => {
  it("shows the reader's text answer as written", () => {
    const record = {
      version: 2 as const,
      answers: [
        { question_id: "a1", kind: "text" as const, value: "The bakery." },
      ],
    };
    expect(testimonyTextOf(record, "a1")).toBe("The bakery.");
  });

  it("shows I don't remember for a text question stored as no_answer", () => {
    const record = {
      version: 2 as const,
      answers: [{ question_id: "a1", kind: "no_answer" as const }],
    };
    expect(testimonyTextOf(record, "a1")).toBe(REVEAL_COPY.dontRemember);
  });

  it("shows No answer when nothing was stored", () => {
    expect(testimonyTextOf({ version: 2 as const, answers: [] }, "a1")).toBe(
      REVEAL_COPY.noAnswer,
    );
  });
});

describe("QuestionPair (spec 15 R12.2, R12.3)", () => {
  const base = {
    question: "What is on my mind about work right now?",
    questionLabel: REVEAL_COPY.receiptsAsWritten,
    testimony: "The January project.",
    testimonyLabel: REVEAL_COPY.receiptsRemembered,
    sealedAnswer: "I keep saying I will decide after the release.",
    sealedLabel: "You wrote, 19 November 2026",
    noSealedAnswer: REVEAL_COPY.noSealedAnswer,
  };

  it("shows the question as written, then the testimony, then the sealed answer", () => {
    const html = renderToStaticMarkup(createElement(QuestionPair, base));
    const question = html.indexOf(base.question);
    const testimony = html.indexOf(base.testimony);
    const sealed = html.indexOf(base.sealedAnswer);
    expect(question).toBeGreaterThanOrEqual(0);
    expect(testimony).toBeGreaterThan(question);
    expect(sealed).toBeGreaterThan(testimony);
  });

  it("shows the no-sealed-answer line on a version 1 letter", () => {
    const html = renderToStaticMarkup(
      createElement(QuestionPair, { ...base, sealedAnswer: undefined }),
    );
    expect(html).toContain("No answer was sealed with this question.");
    expect(html).not.toContain(base.sealedAnswer);
  });

  it("marks the reader's words as user content", () => {
    const html = renderToStaticMarkup(createElement(QuestionPair, base));
    expect(html).toContain('data-user-content=""');
  });

  it("shows I don't remember in the testimony slot, with the same words", () => {
    const html = renderToStaticMarkup(
      createElement(QuestionPair, {
        ...base,
        testimony: REVEAL_COPY.dontRemember,
      }),
    );
    expect(html).toContain(escaped(REVEAL_COPY.dontRemember));
  });

  it("draws no comparison, highlight or grade between the two answers", () => {
    const html = renderToStaticMarkup(createElement(QuestionPair, base));
    expect(html).not.toMatch(/mark|highlight|same|differs|changed/i);
  });
});

describe("SealLine (spec 15 R12.6)", () => {
  it("reads the intact line, with the fingerprint behind a disclosure", () => {
    const html = renderToStaticMarkup(
      createElement(SealLine, { envelopeHash: HASH }),
    );
    expect(html).toContain(REVEAL_COPY.sealIntact);
    expect(html).toContain("<summary>");
    expect(html).toContain(REVEAL_COPY.fingerprintShow);
  });

  it("renders nothing for a malformed hash", () => {
    const html = renderToStaticMarkup(
      createElement(SealLine, {
        envelopeHash: "not-a-hash",
      }),
    );
    expect(html).toBe("");
  });
});

describe("EndCard (spec 15 R12.2)", () => {
  it("wraps its end actions in the end card section", () => {
    const html = renderToStaticMarkup(
      createElement(EndCard, null, createElement("p", null, "END_ACTION")),
    );
    expect(html).toContain('data-end-card=""');
    expect(html).toContain("END_ACTION");
  });
});
