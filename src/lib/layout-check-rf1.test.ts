import { describe, expect, it } from "vitest";
import { LINE_LABEL_GAP_PX_QA, RF1_LABEL_GAP_PX, rf1CardFailures, rf1Failures, r61Failures } from "../../tools/qa/layout-check.mjs";

type Label = { text: string; left: number; right: number; top: number; bottom: number; tickX: number };
type Card = {
  name: string;
  lineWidth: number;
  labelColumnWidth: number;
  figureLines: string[];
  labels: Label[];
  formulaTop: number;
  sourceTop: number;
  lowestLabelBottom: number;
  lineBottom: number;
};

// design.md A6 (spec 21), 1440x900 readings: labels placed against a 280 px column on a 492 px
// line, two labels 7.1 px apart in one band, the formula at y 917 below Source at y 888, and
// 84.7 px from the lowest label to the bottom of the line.
const FAILING_CARD: Card = {
  name: "persona Maya 1440x900",
  lineWidth: 492,
  labelColumnWidth: 280,
  figureLines: ["Dec 2024 · U.S. city average"],
  labels: [
    { text: "Then", left: 19.6, right: 100.4, top: 800, bottom: 818, tickX: 82 },
    { text: "Your answer", left: 107.5, right: 200, top: 800, bottom: 818, tickX: 150 },
  ],
  formulaTop: 917,
  sourceTop: 888,
  lowestLabelBottom: 818,
  lineBottom: 902.7,
};

// A build that meets A6: the column matches the line, labels keep 14 px apart, the formula sits
// above Source, and 10 px lies between the lowest label and the line.
const PASSING_CARD: Card = {
  name: "live 1440x900",
  lineWidth: 492,
  labelColumnWidth: 492,
  figureLines: ["Dec 2024 · U.S. city average"],
  labels: [
    { text: "Then", left: 19.6, right: 100.4, top: 800, bottom: 818, tickX: 82 },
    { text: "Your answer", left: 114.4, right: 207, top: 800, bottom: 818, tickX: 150 },
  ],
  formulaTop: 862,
  sourceTop: 888,
  lowestLabelBottom: 818,
  lineBottom: 828,
};

describe("RF1 fixed cases", () => {
  it("fails the A6 1440x900 fixture and reports the gap as 12 px or more", () => {
    const failures = rf1Failures({ cards: [FAILING_CARD] });
    expect(failures.length).toBeGreaterThan(0);
    expect(RF1_LABEL_GAP_PX).toBe(12);
    const gap = failures.find((f) => f.includes("apart"));
    expect(gap).toContain("7.1 px apart, want 12 px or more");
    expect(gap).toContain(`want ${RF1_LABEL_GAP_PX} px or more`);
  });

  it("flags the stale 280 px label column on a 492 px line", () => {
    const failures = rf1Failures({ cards: [FAILING_CARD] });
    expect(failures).toContain(
      "RF1 persona Maya 1440x900 labels placed in a 280 px column on a 492 px line, want the same width",
    );
  });

  it("flags the formula below Source and the 84.7 px gap below the lowest label", () => {
    const failures = rf1Failures({ cards: [FAILING_CARD] });
    expect(failures.some((f) => f.includes("formula sits at 917 px, below the Source line at 888 px"))).toBe(true);
    expect(failures.some((f) => f.includes("84.7 px below the lowest label"))).toBe(true);
  });

  it("passes a build whose readings meet A6", () => {
    expect(rf1Failures({ cards: [PASSING_CARD] })).toEqual([]);
  });
});

// Reading shape from RF1_READ: one object per Number_Line card, with the tops and bottoms in px.
type Reading = Omit<Card, "labels"> & { labels: (Omit<Label, "tickX"> & { tickX: number | null })[] };

// The four receipts the browser reader covers: persona Maya and persona Tomás at 1440x900 and
// 390x844. Maya at 1440x900 is the failing A6 fixture; the other three are passing builds.
const FOUR_READINGS: { label: string; size: string; read: Reading[] }[] = [
  { label: "persona Maya", size: "1440x900", read: [FAILING_CARD] },
  { label: "persona Maya", size: "390x844", read: [PASSING_CARD] },
  { label: "persona Tomas", size: "1440x900", read: [PASSING_CARD] },
  { label: "persona Tomas", size: "390x844", read: [PASSING_CARD] },
];

describe("RF1 reader output for the four receipts", () => {
  it("names each card after its receipt and size, and flags only the failing one", () => {
    const failures = FOUR_READINGS.map((r) => rf1CardFailures(r.read, r.label, r.size));
    expect(failures[0].length).toBeGreaterThan(0);
    expect(failures[0].every((f) => f.startsWith("RF1 persona Maya 1440x900"))).toBe(true);
    expect(failures.slice(1)).toEqual([[], [], []]);
  });

  it("numbers the cards when one receipt holds more than one Number_Line", () => {
    const failures = rf1CardFailures([PASSING_CARD, FAILING_CARD], "live", "1440x900");
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.every((f) => f.startsWith("RF1 live 1440x900 card 2"))).toBe(true);
  });

  it("reports a card whose formula, Source or label is missing rather than skipping it", () => {
    const noFormula = { ...PASSING_CARD, formulaTop: null };
    expect(rf1CardFailures([noFormula], "live", "390x844")).toEqual([
      "RF1 live 390x844 has no formula line",
    ]);
  });

  it("reports a label with no tick and keeps checking the rest of the card", () => {
    const untick = { ...FAILING_CARD, labels: [{ ...FAILING_CARD.labels[0], tickX: null }, FAILING_CARD.labels[1]] };
    const failures = rf1CardFailures([untick], "persona Maya", "1440x900");
    expect(failures).toContain('RF1 persona Maya 1440x900 label "Then" has no tick');
    expect(failures.some((f) => f.includes("labels placed in a 280 px column"))).toBe(true);
  });
});

describe("12 px gap in the R6.1 rule", () => {
  it("uses the 12 px gap for R6.1", () => {
    expect(LINE_LABEL_GAP_PX_QA).toBe(12);
  });

  it("fails two labels in one row 7 px apart and passes them 12 px apart", () => {
    const near = [
      { text: "a", left: 0, right: 50, top: 0, bottom: 10, tickX: 25 },
      { text: "b", left: 57, right: 100, top: 0, bottom: 10, tickX: 70 },
    ];
    expect(r61Failures({ labels: near }).length).toBe(1);
    const apart = [
      { text: "a", left: 0, right: 50, top: 0, bottom: 10, tickX: 25 },
      { text: "b", left: 62, right: 100, top: 0, bottom: 10, tickX: 70 },
    ];
    expect(r61Failures({ labels: apart })).toEqual([]);
  });
});
