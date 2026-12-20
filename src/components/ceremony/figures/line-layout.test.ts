// Feature: 21-last-walk, task 7 (A6), Requirements 8.2 to 8.5. Unit cases for
// layoutNumberLine. The property tests over many widths are in
// line-layout.property.test.ts.

import { describe, expect, it } from "vitest";

import { LINE_LABEL_GAP_PX } from "../constants";
import { layoutNumberLine } from "./line-layout";

describe("layoutNumberLine: placement order and rows (R8.4)", () => {
  it("puts Then and At opening on row 0 when they fit side by side", () => {
    const layout = layoutNumberLine({
      positions: { then: 0.1, now: 0.9 },
      labelWidths: { then: 60, now: 60 },
      lineWidth: 400,
    });
    expect(layout.then.row).toBe(0);
    expect(layout.now.row).toBe(0);
    expect(layout.answer).toBeUndefined();
  });

  it("drops At opening to row 1 when it cannot fit beside Then", () => {
    // Then at 40 px and At opening at 48 px: 60 px labels overlap on row 0.
    const layout = layoutNumberLine({
      positions: { then: 0.1, now: 0.12 },
      labelWidths: { then: 60, now: 60 },
      lineWidth: 400,
    });
    expect(layout.then.row).toBe(0);
    expect(layout.now.row).toBe(1);
  });

  it("places the reader's label last, on the shallowest row where it fits", () => {
    // Then on row 0, At opening on row 1; the reader's label at 48 px clashes
    // with Then on row 0 but fits on row 0 only if clear of At opening too.
    const layout = layoutNumberLine({
      positions: { then: 0.1, now: 0.12, remembered: 0.13 },
      labelWidths: { then: 60, now: 60, answer: 60 },
      lineWidth: 400,
    });
    expect(layout.then.row).toBe(0);
    expect(layout.now.row).toBe(1);
    expect(layout.answer?.row).toBe(2);
  });

  it("never moves Then or At opening to a deeper row for the reader's label", () => {
    const with_ = layoutNumberLine({
      positions: { then: 0.5, now: 0.5, remembered: 0.5 },
      labelWidths: { then: 40, now: 40, answer: 40 },
      lineWidth: 400,
    });
    const without = layoutNumberLine({
      positions: { then: 0.5, now: 0.5 },
      labelWidths: { then: 40, now: 40 },
      lineWidth: 400,
    });
    expect(with_.then.row).toBe(without.then.row);
    expect(with_.now.row).toBe(without.now.row);
  });
});

describe("layoutNumberLine: centring and clamping (R8.3)", () => {
  it("centres each label on its tick when it fits inside the line", () => {
    const layout = layoutNumberLine({
      positions: { then: 0.5, now: 0.1 },
      labelWidths: { then: 60, now: 60 },
      lineWidth: 400,
    });
    expect(layout.then.x).toBeCloseTo(200 - 30, 9);
    expect(layout.then.tickX).toBeCloseTo(200, 9);
  });

  it("clamps a label at the left end and keeps it inside the line", () => {
    const layout = layoutNumberLine({
      positions: { then: 0, now: 0.9 },
      labelWidths: { then: 60, now: 60 },
      lineWidth: 400,
    });
    expect(layout.then.x).toBe(0);
  });

  it("clamps a label at the right end and keeps it inside the line", () => {
    const layout = layoutNumberLine({
      positions: { then: 0.1, now: 1 },
      labelWidths: { then: 60, now: 60 },
      lineWidth: 400,
    });
    expect(layout.now.x).toBeCloseTo(400 - 60, 9);
    expect(layout.now.x + layout.now.width).toBeLessThanOrEqual(400 + 1e-9);
  });

  it("keeps every label containing its own tick", () => {
    const layout = layoutNumberLine({
      positions: { then: 0, now: 0.5, remembered: 1 },
      labelWidths: { then: 50, now: 50, answer: 50 },
      lineWidth: 300,
    });
    for (const label of [layout.then, layout.now, layout.answer]) {
      if (label === undefined) throw new Error("answer label missing");
      expect(label.tickX).toBeGreaterThanOrEqual(label.x - 1e-9);
      expect(label.tickX).toBeLessThanOrEqual(label.x + label.width + 1e-9);
    }
  });
});

describe("layoutNumberLine: the least gap and ticks behind labels (R8.2, R8.3)", () => {
  it("keeps LINE_LABEL_GAP_PX between two labels in one row", () => {
    const layout = layoutNumberLine({
      positions: { then: 0.1, now: 0.9 },
      labelWidths: { then: 100, now: 100 },
      lineWidth: 400,
    });
    expect(layout.then.row).toBe(0);
    expect(layout.now.row).toBe(0);
    const gap = layout.now.x - (layout.then.x + layout.then.width);
    expect(gap).toBeGreaterThanOrEqual(LINE_LABEL_GAP_PX - 1e-9);
  });

  it("keeps a deeper tick at its own x, so it can be drawn behind the label above", () => {
    const layout = layoutNumberLine({
      positions: { then: 0.5, now: 0.5 },
      labelWidths: { then: 60, now: 60 },
      lineWidth: 400,
    });
    expect(layout.now.row).toBe(1);
    expect(layout.now.tickX).toBeCloseTo(200, 9);
  });
});

describe("layoutNumberLine: height from the rows used (R8.5)", () => {
  it("sets the height to the first row top plus one row pitch for one row", () => {
    // 1.25 rem = 20 px at 16 px; the row pitch is 2.6 em of 12.8 px = 33.28 px.
    const layout = layoutNumberLine({
      positions: { then: 0.1, now: 0.9 },
      labelWidths: { then: 60, now: 60 },
      lineWidth: 400,
    });
    expect(layout.rows).toBe(1);
    expect(layout.heightPx).toBeCloseTo(20 + 33.28, 9);
  });

  it("adds one row pitch for each row used", () => {
    const layout = layoutNumberLine({
      positions: { then: 0.1, now: 0.12, remembered: 0.13 },
      labelWidths: { then: 60, now: 60, answer: 60 },
      lineWidth: 400,
    });
    expect(layout.rows).toBe(3);
    expect(layout.heightPx).toBeCloseTo(20 + 3 * 33.28, 9);
  });

  it("scales with the root and label font sizes it is given", () => {
    const layout = layoutNumberLine({
      positions: { then: 0.1, now: 0.9 },
      labelWidths: { then: 60, now: 60 },
      lineWidth: 400,
      remPx: 20,
      emPx: 16,
    });
    expect(layout.heightPx).toBeCloseTo(1.25 * 20 + 2.6 * 16, 9);
  });
});

describe("layoutNumberLine: the least gap constant (R8.2)", () => {
  it("holds LINE_LABEL_GAP_PX at 12 px", () => {
    expect(LINE_LABEL_GAP_PX).toBe(12);
  });
});

describe("layoutNumberLine: input checks", () => {
  it("throws when the reader's position has no label width", () => {
    expect(() =>
      layoutNumberLine({
        positions: { then: 0.1, now: 0.9, remembered: 0.5 },
        labelWidths: { then: 60, now: 60 },
        lineWidth: 400,
      }),
    ).toThrow(RangeError);
  });

  it("returns no answer label when the reader gave no position", () => {
    const layout = layoutNumberLine({
      positions: { then: 0.1, now: 0.9 },
      labelWidths: { then: 60, now: 60 },
      lineWidth: 400,
    });
    expect(layout.answer).toBeUndefined();
  });
});
