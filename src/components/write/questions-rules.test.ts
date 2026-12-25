import { describe, expect, it } from "vitest";

import { MAX_FIGURES } from "@/components/live/constants";
import { LIVE_COPY } from "@/components/live/copy";
import {
  FIXTURE_SOURCE,
  catalogueMetric,
  fixtureMetric,
  makeFigures,
} from "@/components/live/test-figures.test-data";
import {
  INITIAL_WRITE_DRAFT,
  emptySelfReportedRow,
  type SelfReportedRow,
  type WriteDraft,
} from "@/components/live/write-draft";

import { WRITE_COPY } from "./copy";
import { isSameProblem, numberLines, problemWords, questionsProblems } from "./questions-rules";

const DAY = "2026-12-24";
const RENT: SelfReportedRow = {
  name: "My rent",
  value: "9400.50",
  unit: "kr per month",
  region: "Gothenburg",
  period: DAY,
};

const draft = (over: Partial<WriteDraft> = {}): WriteDraft => ({
  ...INITIAL_WRITE_DRAFT,
  ...over,
});
const found = (over: Partial<WriteDraft>) =>
  questionsProblems(draft(over), DAY).map(({ problem, place, index }) => [problem, place, index]);

describe("questionsProblems", () => {
  it.each<[string, Partial<WriteDraft>]>([
    ["one answered question", { questions: ["Q?"], answers: ["A"] }],
    ["three answered questions", { questions: ["1?", "2?", "3?"], answers: ["1", "2", "3"] }],
    ["an official figure and no question", { questions: [], answers: [], metricIds: ["us-diesel"] }],
    ["a blank question beside an answered one", { questions: ["Q?", " "], answers: ["A", ""] }],
    ["a question and an answer at their limits", { questions: ["🌲".repeat(200)], answers: ["🌲".repeat(1000)] }],
    ["a number of one's own", { answers: ["A"], selfReported: [RENT] }],
    ["a blank number of one's own", { answers: ["A"], selfReported: [emptySelfReportedRow()] }],
  ])("lets %s through", (_, over) => {
    expect(found(over)).toEqual([]);
  });

  it.each<[string, Partial<WriteDraft>, ReturnType<typeof found>]>([
    ["no answer", {}, [["answer_missing", "answer", 0]]],
    ["a blank answer, second row", { questions: ["1?", "2?"], answers: ["1", " \n"] }, [["answer_missing", "answer", 1]]],
    ["a missing answer beside a figure", { metricIds: ["us-diesel"] }, [["answer_missing", "answer", 0]]],
    ["a long question", { questions: ["a".repeat(201)], answers: ["A"] }, [["question_too_long", "question", 0]]],
    ["a long answer", { answers: ["a".repeat(1001)] }, [["answer_too_long", "answer", 0]]],
    ["only a blank question", { questions: ["  "], answers: ["A"] }, [["nothing_to_testify", "question", 0]]],
    ["no questions", { questions: [], answers: [] }, [["nothing_to_testify", "none", 0]]],
    [
      "only a number of one's own",
      { questions: [], answers: [], selfReported: [RENT] },
      [["nothing_to_testify", "none", 0]],
    ],
    [
      "too many figures",
      { answers: ["A"], metricIds: Array.from({ length: MAX_FIGURES + 1 }, (_, i) => `m${i}`) },
      [["figures_too_many", "official", 0]],
    ],
    [
      "a half-filled number, second row",
      { answers: ["A"], selfReported: [RENT, { ...RENT, unit: "" }] },
      [["self_reported_invalid", "own", 1]],
    ],
    [
      "several, in page order",
      { questions: ["1?", "a".repeat(201)], answers: [], selfReported: [{ ...RENT, value: "x" }] },
      [
        ["answer_missing", "answer", 0],
        ["question_too_long", "question", 1],
        ["answer_missing", "answer", 1],
        ["self_reported_invalid", "own", 0],
      ],
    ],
  ])("finds %s", (_, over, expected) => {
    expect(found(over)).toEqual(expected);
  });

  it("leaves the letter, the warning and the backup choice to their own screens", () => {
    const over = { text: "", warningTicked: false, backupChoice: null, answers: ["A"] };
    expect(found(over)).toEqual([]);
    expect(found({ ...over, text: "a".repeat(5001) })).toEqual([]);
  });

  it("tells one problem from another", () => {
    const [first, , third] = questionsProblems(draft({ questions: ["1?", "2?", "3?"] }), DAY);
    if (!first || !third) throw new Error("three problems expected");
    expect(isSameProblem(first, { ...first })).toBe(true);
    expect(isSameProblem(first, third)).toBe(false);
  });
});

describe("problemWords", () => {
  const wordsFor = (over: Partial<WriteDraft>) =>
    questionsProblems(draft(over), DAY).map((problem) => problemWords(problem, draft(over), DAY));

  it("uses the existing messages", () => {
    expect(wordsFor({ questions: ["1?", "a".repeat(201)], answers: ["a".repeat(1001)] })).toEqual([
      LIVE_COPY.answerTooLong,
      LIVE_COPY.questionTooLong,
      "Question 2 has no answer yet. Answer it or remove it.",
    ]);
    expect(wordsFor({ questions: [], answers: [] })).toEqual([WRITE_COPY.nothingToAnswer]);
    const many = { answers: ["A"], metricIds: Array.from({ length: 7 }, (_, i) => `m${i}`) };
    expect(wordsFor(many)).toEqual([`Choose no more than ${MAX_FIGURES} figures.`]);
  });

  it("names what a number of one's own still needs, then what is off about it", () => {
    const own = (over: Partial<SelfReportedRow>) =>
      wordsFor({ answers: ["A"], selfReported: [{ ...RENT, ...over }] });
    expect(own({ unit: "", region: " " })).toEqual([
      "Still to fill in: unit, region. Fill them in, or remove this number.",
    ]);
    expect(own({ value: "about 9" })).toEqual([LIVE_COPY.selfReportedValue]);
    expect(own({ period: "2026-12-25" })).toEqual([LIVE_COPY.selfReportedPeriod]);
    expect(own({ name: "a".repeat(61) })).toEqual([LIVE_COPY.selfReportedTextLength]);
  });
});

describe("numberLines", () => {
  const figures = makeFigures([
    {
      metric: catalogueMetric("us-gasoline-regular"),
      figures: [
        { period: "2026-12-14", value: "1.111" },
        { period: "2026-12-21", value: "2.222" },
      ],
    },
    { metric: catalogueMetric("eu-diesel"), figures: [{ period: "2026-12-21", value: "1111.5" }] },
    { metric: fixtureMetric("fake"), figures: [{ period: "2026-12-21", value: "3.333" }] },
  ]);
  const lines = (over: Partial<WriteDraft>, loaded: typeof figures | null = figures) =>
    numberLines(draft(over), loaded);

  it("shows an official figure's value, unit, period, region and source", () => {
    expect(lines({ metricIds: ["us-gasoline-regular"] })).toEqual([
      {
        place: "official",
        index: 0,
        text: "Regular gasoline, 2.22 USD per gallon · Week of 21 Dec 2026 · U.S.",
        source: { label: "Source: U.S. EIA", href: "https://example.invalid/figure-source" },
        remove: { type: "FIGURE_TOGGLED", metricId: "us-gasoline-regular" },
      },
    ]);
  });

  it("says the published value when it shows another unit", () => {
    expect(lines({ metricIds: ["eu-diesel"] })[0]?.text).toBe(
      "Diesel, 1.11 EUR per litre · Week of 21 Dec 2026 · EU27, weighted average · As published: 1111.5 EUR per 1,000 litres",
    );
  });

  it("labels fixture data", () => {
    const [line] = lines({ metricIds: ["fake"] });
    expect(line?.text).toMatch(/ · fixture data$/);
    expect(line?.source?.label).toBe(`Source: ${FIXTURE_SOURCE}`);
  });

  it.each([null, figures])("makes up no value for a figure that is not loaded (case %#)", (loaded) => {
    expect(lines({ metricIds: ["us-diesel"] }, loaded)).toEqual([
      {
        place: "official",
        index: 0,
        text: "Diesel. This figure can't be loaded now.",
        remove: { type: "FIGURE_TOGGLED", metricId: "us-diesel" },
      },
    ]);
  });

  it("shows a number of one's own as typed, and labels it", () => {
    expect(lines({ selfReported: [emptySelfReportedRow(), RENT] })).toEqual([
      {
        place: "own",
        index: 1,
        text: "My rent, 9400.50 kr per month · 24 Dec 2026 · Gothenburg · self-reported",
        remove: { type: "SELF_REPORTED_REMOVED", index: 1 },
      },
    ]);
  });

  it("leaves out what is not typed yet, and keeps signs such as $& as they are", () => {
    const row = { ...emptySelfReportedRow(), name: "$& and $1", period: "soon" };
    expect(lines({ selfReported: [row] })[0]?.text).toBe("$& and $1 · soon · self-reported");
  });

  it("puts official figures first, in the order they were added", () => {
    const all = lines({ metricIds: ["eu-diesel", "us-gasoline-regular"], selfReported: [RENT] });
    expect(all.map(({ place, index }) => [place, index])).toEqual([
      ["official", 0],
      ["official", 1],
      ["own", 0],
    ]);
  });
});
