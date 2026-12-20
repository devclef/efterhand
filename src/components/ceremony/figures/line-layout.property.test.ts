// Feature: 21-last-walk, task 7 (A6), Requirements 8.2 to 8.5 and 8.8.
//
// Property tests for layoutNumberLine over many values and line widths. The
// unit cases are in line-layout.test.ts.

import { describe, expect, it } from "vitest";
import fc from "fast-check";

import {
  LINE_LABEL_GAP_PX,
  LINE_LABEL_ROW_EM,
  LINE_LABEL_TOP_REM,
} from "../constants";
import { LABEL_FONT_REM, STATIC_REM_PX } from "./tick-leader";
import {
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
  it("Property 1: Scale_Labels never crowd each other (R8.2, R8.3)", () => {
    // Validates: Requirements 8.2, 8.3
    fc.assert(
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
  it("Property 2: every Scale_Label sits over its own tick, inside the line (R8.2, R8.3)", () => {
    // Validates: Requirements 8.2, 8.3
    fc.assert(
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
  it("Property 3: the reader's label never pushes Then or At opening down (R8.4)", () => {
    // Validates: Requirement 8.4
    fc.assert(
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
  it("Property 4: the Number_Line reserves no empty row (R8.5)", () => {
    // Validates: Requirement 8.5
    fc.assert(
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
  it("Property 5: up and down are laid out alike (R8.8)", () => {
    // Validates: Requirement 8.8
    fc.assert(
      fc.property(inputArb, (input) => {
        // Swap the then and now values, and their widths with them, so each
        // value keeps its own label. Rows are read per role: Then, At opening
        // and the reader's label. The role fixes the placement order, so the
        // rows follow the role, never the direction of the change.
        const swapped: LineLayoutInput = {
          positions: {
            then: input.positions.now,
            now: input.positions.then,
            ...(input.positions.remembered === undefined
              ? {}
              : { remembered: input.positions.remembered }),
          },
          labelWidths: {
            then: input.labelWidths.now,
            now: input.labelWidths.then,
            ...(input.labelWidths.answer === undefined
              ? {}
              : { answer: input.labelWidths.answer }),
          },
          lineWidth: input.lineWidth,
        };
        const original = layoutNumberLine(input);
        const mirrored = layoutNumberLine(swapped);

        expect(mirrored.then.row).toBe(original.then.row);
        expect(mirrored.now.row).toBe(original.now.row);
        expect(mirrored.rows).toBe(original.rows);
        expect(mirrored.heightPx).toBeCloseTo(original.heightPx, 9);
        expect(mirrored.answer?.row).toBe(original.answer?.row);

        // Each label is still over its own value's tick.
        expect(mirrored.then.tickX).toBeCloseTo(
          swapped.positions.then * input.lineWidth,
          9,
        );
        expect(mirrored.now.tickX).toBeCloseTo(
          swapped.positions.now * input.lineWidth,
          9,
        );

        // The output has the same fields whichever way the value moved.
        expect(Object.keys(mirrored).sort()).toEqual(
          Object.keys(original).sort(),
        );
      }),
      { numRuns: RUNS },
    );
  });
});
