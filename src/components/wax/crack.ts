// The line along which a wax seal breaks (spec 22, design.md "Breaking").
//
// Every seal breaks along the same line, so it says nothing about the letter.
// Both halves are cut along the same written-out points. Before they part there
// is no gap between them and no overlap.

/** The line is given for a square 1024 on a side, like the drawing itself. */
const UNITS = 1024;
const CENTRE = UNITS / 2;

/** Close enough that straight pieces are within 1 unit of the curve. */
const STEP = 8;

/** How far from the left the crack is at height `y`, both in 1024 units. */
export function crackX(y: number): number {
  return CENTRE + 18 * Math.sin(y / 61) + 11 * Math.sin(y / 23 + 1) + 6 * Math.sin(y / 9.3);
}

/** Percentages, so the shapes fit wax of any size. */
const percent = (units: number) => `${Number(((units / UNITS) * 100).toFixed(2))}%`;

/** From the top edge to the bottom edge. */
const crack = Array.from({ length: UNITS / STEP + 1 }, (_, i) => {
  const y = i * STEP;
  return `${percent(crackX(y))} ${percent(y)}`;
});

const polygon = (points: readonly string[]) => `polygon(${points.join(",")})`;

/** `clip-path` values for the two halves. Together they are the whole square. */
export const LEFT_CLIP = polygon(["0% 0%", ...crack, "0% 100%"]);
export const RIGHT_CLIP = polygon(["100% 0%", ...crack, "100% 100%"]);
