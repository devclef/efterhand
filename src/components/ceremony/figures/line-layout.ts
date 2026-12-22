// Feature: 21-last-walk, task 7 (A6), Requirements 8.2 to 8.5.
//
// layoutNumberLine: where each Number_Line label goes. Pure: no DOM, no clock,
// no figure value. The caller passes each point as a position on the axis
// (0 at the left end, 1 at the right end, from numberLineGeometry), so this
// module never parses a figure value.
//
// Rules:
//   - Labels are placed in the order Then, At opening, the reader's answer.
//   - Each label is centred on its tick and clamped inside the line, so it
//     always contains its own tick.
//   - Each label takes the shallowest row where no label already placed in
//     that row sits within LINE_LABEL_GAP_PX of it. Three rows always leave a
//     free row for each of the three labels.
//   - A tick that reaches a deeper row is not moved. It is drawn behind the
//     labels above it (NumberLine.tsx gives labels an opaque background).
//   - The height is the top of the first row plus one row pitch per row used.

import {
  LINE_LABEL_GAP_PX,
  LINE_LABEL_ROW_EM,
  LINE_LABEL_TOP_REM,
} from "../constants";
import { LABEL_FONT_REM, STATIC_REM_PX } from "./tick-leader";

export type LineLayoutInput = {
  /** Then, At opening and the reader's answer, each a position 0 to 1 on the axis. */
  readonly positions: {
    readonly then: number;
    readonly now: number;
    /** The reader's answer. Omit it when the reader gave none. */
    readonly remembered?: number;
  };
  /** Label widths in px, measured or estimated. */
  readonly labelWidths: {
    readonly then: number;
    readonly now: number;
    /** Required when positions.remembered is given. */
    readonly answer?: number;
  };
  /** The line's current width in px. */
  readonly lineWidth: number;
  /** Root font size in px. Defaults to the static render (16 px). */
  readonly remPx?: number;
  /** Label font size in px. Defaults to LABEL_FONT_REM of remPx. */
  readonly emPx?: number;
};

export type PlacedLabel = {
  /** Left edge, in px from the line's left end. */
  readonly x: number;
  /** Width, in px. */
  readonly width: number;
  /** Row below the axis: 0 is the first row. */
  readonly row: 0 | 1 | 2;
  /** The tick's x, in px from the line's left end. */
  readonly tickX: number;
};

export type LineLayout = {
  readonly then: PlacedLabel;
  readonly now: PlacedLabel;
  readonly answer?: PlacedLabel;
  /** Rows used, one more than the deepest row index. */
  readonly rows: number;
  /** Height that holds the rows used, in px. */
  readonly heightPx: number;
};

type Row = 0 | 1 | 2;
type Box = { readonly x: number; readonly width: number; readonly row: Row };

function clampTo(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(value, high));
}

/**
 * Slack, in px, for the least-gap test. Label widths and tick positions carry
 * float noise (24.000000000000007 for 24). Noise that small must not change a
 * row: if it did, swapping Then and At opening could put a label in another
 * row, and up and down would be laid out differently (neutrality.md, R8.8).
 * 0.01 px is far under one device pixel, so real widths place as before.
 */
export const LAYOUT_EPSILON_PX = 0.01;

// Two boxes in one row are too close when the gap between them is under the
// least gap by more than LAYOUT_EPSILON_PX. A gap within the epsilon of the
// least gap counts as clear. The test is symmetric in a and b, so it gives
// the same answer whichever box comes first.
function tooClose(a: Box, b: Box): boolean {
  const least = LINE_LABEL_GAP_PX - LAYOUT_EPSILON_PX;
  return a.x < b.x + b.width + least && b.x < a.x + a.width + least;
}

function place(
  tickX: number,
  width: number,
  lineWidth: number,
  placed: readonly Box[],
): PlacedLabel {
  const x = clampTo(tickX - width / 2, 0, Math.max(0, lineWidth - width));
  for (const row of [0, 1, 2] as const) {
    const free = placed.every(
      (other) => other.row !== row || !tooClose({ x, width, row }, other),
    );
    if (free) return { x, width, row, tickX };
  }
  // Two labels block at most two rows, so the third row is always free.
  throw new RangeError("layoutNumberLine: no free row for a label");
}

/**
 * Places the Number_Line labels and returns the rows used and the height.
 */
export function layoutNumberLine(input: LineLayoutInput): LineLayout {
  const { positions, labelWidths, lineWidth } = input;
  const remPx = input.remPx ?? STATIC_REM_PX;
  const emPx = input.emPx ?? remPx * LABEL_FONT_REM;

  if (positions.remembered !== undefined && labelWidths.answer === undefined) {
    throw new RangeError(
      "layoutNumberLine: the reader's answer needs a label width",
    );
  }

  const then = place(
    positions.then * lineWidth,
    labelWidths.then,
    lineWidth,
    [],
  );
  const now = place(positions.now * lineWidth, labelWidths.now, lineWidth, [
    then,
  ]);
  const answer =
    positions.remembered === undefined
      ? undefined
      : place(
          positions.remembered * lineWidth,
          labelWidths.answer ?? 0,
          lineWidth,
          [then, now],
        );

  const deepest = Math.max(then.row, now.row, answer?.row ?? 0);
  const rows = deepest + 1;
  const heightPx = LINE_LABEL_TOP_REM * remPx + rows * LINE_LABEL_ROW_EM * emPx;

  return answer === undefined
    ? { then, now, rows, heightPx }
    : { then, now, answer, rows, heightPx };
}
