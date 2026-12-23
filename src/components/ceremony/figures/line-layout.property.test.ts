// Feature: 21-last-walk, task 7 (A6), Requirements 8.2 to 8.5 and 8.8.
//
// Property tests for layoutNumberLine over many values and line widths. The
// unit cases are in line-layout.test.ts.

import { describe, expect, it } from "vitest";
import * as fc from "fast-check";

import {
  LINE_LABEL_GAP_PX,
  LINE_LABEL_ROW_EM,
  LINE_LABEL_TOP_REM,
} from "../constants";
import { LABEL_FONT_REM, STATIC_REM_PX } from "./tick-leader";
import {
  LAYOUT_EPSILON_PX,
  layoutNumberLine,
  type LineLayout,
  type LineLayoutInput,
  type PlacedLabel,
} from "./line-layout";

const EPS = 1e-9;
const RUNS = 200;

const position = fc.double({ min: 0, max: 1, noNaN: true });
const labelWidth = fc.double({ min: 24, max: 120, noNaN: true });
const lineWidth = fc.oneof(
  fc.constantFrom(312, 342, 492, 700),
  fc.integer({ min: 240, max: 760 }),
);

// Then, now and an optional remembered value. The coincide flag puts now on
// Then's spot, and the reader's value on it too, so equal values are covered.
const inputArb: fc.Arbitrary<LineLayoutInput> = fc
  .record({
    then: position,
    now: position,
    remembered: position,
    hasRemembered: fc.boolean(),
    coincide: fc.boolean(),
    thenWidth: labelWidth,
    nowWidth: labelWidth,
    answerWidth: labelWidth,
    lineWidth,
  })
  .map((c): LineLayoutInput => {
    const now = c.coincide ? c.then : c.now;
    if (!c.hasRemembered) {
      return {
        positions: { then: c.then, now },
        labelWidths: { then: c.thenWidth, now: c.nowWidth },
        lineWidth: c.lineWidth,
      };
    }
    return {
      positions: {
        then: c.then,
        now,
        remembered: c.coincide ? c.then : c.remembered,
      },
      labelWidths: {
        then: c.thenWidth,
        now: c.nowWidth,
        answer: c.answerWidth,
      },
      lineWidth: c.lineWidth,
    };
  });

function placedLabels(layout: LineLayout): PlacedLabel[] {
  return layout.answer === undefined
    ? [layout.then, layout.now]
    : [layout.then, layout.now, layout.answer];
}

// Gap between two boxes on one axis. Negative when they overlap.
function gapBetween(a: PlacedLabel, b: PlacedLabel): number {
  return a.x <= b.x ? b.x - (a.x + a.width) : a.x - (b.x + b.width);
}

// The same test as layoutNumberLine: a label fits in a row when it keeps the
// least gap from every label already in that row.
function fitsBeside(a: PlacedLabel, b: PlacedLabel): boolean {
  return gapBetween(a, b) >= LINE_LABEL_GAP_PX;
}

describe("layoutNumberLine properties (Number_Line layout)", () => {
  // Feature: 21-last-walk, Property 1: Scale_Labels never crowd each other
  it("Property 1: Scale_Labels never crowd each other (R8.2, R8.3)", async () => {
    // Validates: Requirements 8.2, 8.3
    await fc.assert(
      fc.property(inputArb, (input) => {
        const layout = layoutNumberLine(input);
        const labels = placedLabels(layout);
        for (let i = 0; i < labels.length; i += 1) {
          for (let j = i + 1; j < labels.length; j += 1) {
            if (labels[i].row !== labels[j].row) continue;
            expect(gapBetween(labels[i], labels[j])).toBeGreaterThanOrEqual(
              LINE_LABEL_GAP_PX - EPS,
            );
          }
        }
      }),
      { numRuns: RUNS },
    );
  });

  // Feature: 21-last-walk, Property 2: Every Scale_Label sits over its own tick, inside the line
  it("Property 2: every Scale_Label sits over its own tick, inside the line (R8.2, R8.3)", async () => {
    // Validates: Requirements 8.2, 8.3
    await fc.assert(
      fc.property(inputArb, (input) => {
        const layout = layoutNumberLine(input);
        const line = input.lineWidth;
        const expectedTicks = [
          input.positions.then * line,
          input.positions.now * line,
          input.positions.remembered === undefined
            ? undefined
            : input.positions.remembered * line,
        ];
        const labels = placedLabels(layout);
        labels.forEach((label, index) => {
          expect(label.x).toBeGreaterThanOrEqual(-EPS);
          expect(label.x + label.width).toBeLessThanOrEqual(line + EPS);
          expect(label.tickX).toBeCloseTo(expectedTicks[index] ?? NaN, 9);
          expect(label.x).toBeLessThanOrEqual(label.tickX + EPS);
          expect(label.tickX).toBeLessThanOrEqual(label.x + label.width + EPS);
        });
      }),
      { numRuns: RUNS },
    );
  });

  // Feature: 21-last-walk, Property 3: The reader's label never pushes Then or At opening down
  it("Property 3: the reader's label never pushes Then or At opening down (R8.4)", async () => {
    // Validates: Requirement 8.4
    await fc.assert(
      fc.property(inputArb, (input) => {
        const layout = layoutNumberLine(input);
        expect(layout.then.row).toBe(0);
        // At opening is on row 0 exactly when it fits there beside Then.
        const fitsRow0 = fitsBeside(layout.now, layout.then);
        expect(layout.now.row).toBe(fitsRow0 ? 0 : 1);

        // The rows of Then and At opening do not change when the reader's
        // value is added or removed.
        const withoutReader = layoutNumberLine({
          positions: {
            then: input.positions.then,
            now: input.positions.now,
          },
          labelWidths: {
            then: input.labelWidths.then,
            now: input.labelWidths.now,
          },
          lineWidth: input.lineWidth,
        });
        expect(withoutReader.then.row).toBe(layout.then.row);
        expect(withoutReader.now.row).toBe(layout.now.row);
      }),
      { numRuns: RUNS },
    );
  });

  // Feature: 21-last-walk, Property 4: The Number_Line reserves no empty row
  it("Property 4: the Number_Line reserves no empty row (R8.5)", async () => {
    // Validates: Requirement 8.5
    await fc.assert(
      fc.property(inputArb, (input) => {
        const layout = layoutNumberLine(input);
        const labels = placedLabels(layout);
        const deepest = Math.max(...labels.map((label) => label.row));
        expect(layout.rows).toBe(deepest + 1);
        // Every row above the deepest one holds a label, so none is empty.
        for (let row = 0; row < layout.rows; row += 1) {
          expect(labels.some((label) => label.row === row)).toBe(true);
        }
        const rowPitchPx = LINE_LABEL_ROW_EM * STATIC_REM_PX * LABEL_FONT_REM;
        expect(layout.heightPx).toBeCloseTo(
          LINE_LABEL_TOP_REM * STATIC_REM_PX + layout.rows * rowPitchPx,
          9,
        );
      }),
      { numRuns: RUNS },
    );
  });

  // Feature: 21-last-walk, Property 5: Up and down are laid out alike
  //
  // Up and down differ only in which way the line runs from Then to At
  // opening. Mirroring every position (p becomes 1 - p) turns an up into a
  // down and keeps every label's own width, so it must give the mirror image:
  // the same row for each role, the same rows and the same height.
  //
  // Swapping the Then and At opening values (widths travel with their value)
  // also turns an up into a down, but it changes which box is placed first.
  // Then and At opening still keep their rows, because the gap test is
  // symmetric. The reader's label may not: it is tested against whichever box
  // now sits in row 0, so its row follows where the boxes are, not the
  // direction (see the fixed examples below).
  it("Property 5: up and down are laid out alike (R8.8)", async () => {
    // Validates: Requirement 8.8
    await fc.assert(
      fc.property(inputArb, (input) => {
        // At a gap exactly on the least gap, float noise from 1 - p decides
        // the row. That is a tie, not a direction, so it is left out.
        fc.pre(!hasTieAtLeastGap(input));

        const original = layoutNumberLine(input);
        const mirrored = layoutNumberLine(mirror(input));
        const line = input.lineWidth;

        expect(mirrored.then.row).toBe(original.then.row);
        expect(mirrored.now.row).toBe(original.now.row);
        expect(mirrored.answer?.row).toBe(original.answer?.row);
        expect(mirrored.rows).toBe(original.rows);
        expect(mirrored.heightPx).toBeCloseTo(original.heightPx, 9);
        placedLabels(original).forEach((label, index) => {
          const image = placedLabels(mirrored)[index];
          expect(image.x).toBeCloseTo(line - label.x - label.width, 6);
          expect(image.tickX).toBeCloseTo(line - label.tickX, 6);
        });
        expect(Object.keys(mirrored).sort()).toEqual(
          Object.keys(original).sort(),
        );

        // Swapping the two values keeps the rows of Then and At opening.
        const swapped = layoutNumberLine(swap(input));
        expect(swapped.then.row).toBe(original.then.row);
        expect(swapped.now.row).toBe(original.now.row);
        expect(swapped.then.tickX).toBeCloseTo(input.positions.now * line, 9);
        expect(swapped.now.tickX).toBeCloseTo(input.positions.then * line, 9);
        expect(Object.keys(swapped).sort()).toEqual(
          Object.keys(original).sort(),
        );
      }),
      { numRuns: RUNS },
    );
  });

  // The fast-check counterexample (seed -183861891) for the old swap form of
  // Property 5. The reader's label is 11.99 px from the label in row 0, right
  // on the least gap less LAYOUT_EPSILON_PX, and the two widths differ only
  // by float noise (24 and 24.000000000000014). Then and At opening keep
  // their rows; the mirror keeps every row.
  it("Property 5 example: a tie on the least gap", () => {
    const input: LineLayoutInput = {
      positions: { then: 0, now: 0, remembered: 0.38550200803212836 },
      labelWidths: {
        then: 24,
        now: 24.000000000000014,
        answer: 119.99999999999991,
      },
      lineWidth: 249,
    };
    const original = layoutNumberLine(input);
    const swapped = layoutNumberLine(swap(input));
    expect(swapped.then.row).toBe(original.then.row);
    expect(swapped.now.row).toBe(original.now.row);
  });

  // Without float noise: a narrow Then label and a wide At opening label on
  // one spot. Swapping the values puts the wide box in row 0, so the reader's
  // label moves to row 1. Mirroring keeps it in row 0, as in the up case.
  it("Property 5 example: the reader's row follows the boxes, not the direction", () => {
    const input: LineLayoutInput = {
      positions: { then: 0, now: 0, remembered: 60 / 249 },
      labelWidths: { then: 24, now: 120, answer: 30 },
      lineWidth: 249,
    };
    const original = layoutNumberLine(input);
    expect([original.then.row, original.now.row]).toEqual([0, 1]);
    expect(original.answer?.row).toBe(0);

    const mirrored = layoutNumberLine(mirror(input));
    expect(mirrored.then.row).toBe(0);
    expect(mirrored.now.row).toBe(1);
    expect(mirrored.answer?.row).toBe(0);
    expect(mirrored.rows).toBe(original.rows);

    const swapped = layoutNumberLine(swap(input));
    expect([swapped.then.row, swapped.now.row]).toEqual([0, 1]);
    expect(swapped.answer?.row).toBe(1);
  });
});

// Every position p becomes 1 - p. Each role keeps its own width.
function mirror(input: LineLayoutInput): LineLayoutInput {
  const { positions } = input;
  return {
    ...input,
    positions: {
      then: 1 - positions.then,
      now: 1 - positions.now,
      ...(positions.remembered === undefined
        ? {}
        : { remembered: 1 - positions.remembered }),
    },
  };
}

// The Then and At opening values change places, each with its own width.
function swap(input: LineLayoutInput): LineLayoutInput {
  return {
    ...input,
    positions: {
      ...input.positions,
      then: input.positions.now,
      now: input.positions.then,
    },
    labelWidths: {
      ...input.labelWidths,
      then: input.labelWidths.now,
      now: input.labelWidths.then,
    },
  };
}

// True when two labels sit within float noise of the least-gap threshold
// (LINE_LABEL_GAP_PX less LAYOUT_EPSILON_PX), on either side of each other.
function hasTieAtLeastGap(input: LineLayoutInput): boolean {
  const threshold = LINE_LABEL_GAP_PX - LAYOUT_EPSILON_PX;
  const labels = placedLabels(layoutNumberLine(input));
  for (let i = 0; i < labels.length; i += 1) {
    for (let j = i + 1; j < labels.length; j += 1) {
      const a = labels[i];
      const b = labels[j];
      const gaps = [b.x - (a.x + a.width), a.x - (b.x + b.width)];
      if (gaps.some((gap) => Math.abs(gap - threshold) < 1e-6)) return true;
    }
  }
  return false;
}
