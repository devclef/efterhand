import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { tb1Failures, TB1_TOLERANCE_PX } from "../../tools/qa/layout-rules-17.mjs";

// Property 9 (spec 21, design.md): TB1 fails exactly on a moved Top_Bar.
// Validates Requirements 5.2 to 5.5 and the design A3 fixture.

type Rect = { left: number; top: number; right: number; bottom: number };
type Reading = {
  route: string;
  state?: string | null;
  size: string;
  topbar: Rect | null;
  wordmark: Rect | null;
  controls: Rect | null;
  motion: Rect | null;
  demoChip: Rect | null;
  demoLabels: Rect[];
  strays: { label: string; rect: Rect }[];
};

const rect = (left: number, top: number, right: number, bottom: number): Rect => ({ left, top, right, bottom });

/** A 390 px wide bar, 64 px tall. Bar geometry is assumed for the fixture; design A3 gives no bar box. */
const PHONE_WIDTH = 390;
const BAR = rect(0, 0, PHONE_WIDTH, 64);

/** A reading whose controls all sit inside the bar and whose Wordmark starts at `wordmarkLeft`. */
function alignedReading(route: string, wordmarkLeft: number, controlsRight = 380): Reading {
  return {
    route,
    state: null,
    size: "390x844",
    topbar: BAR,
    wordmark: rect(wordmarkLeft, 20, wordmarkLeft + 80, 44),
    controls: rect(controlsRight - 120, 12, controlsRight, 52),
    motion: null,
    demoChip: null,
    demoLabels: [],
    strays: [],
  };
}

/**
 * Design A3, unfixed, at 390x844. Wordmark x is 116, 164 or 68 depending on the route, as the design
 * states. The /l/[id] Motion_Control is 188 px wide and sits on its own row below the bar. The /demo
 * DEMO label is at y 109..131, below the bar. The bar box and the x positions of the controls are
 * assumed for the fixture.
 */
const A3_UNFIXED_390: Reading[] = [
  { ...alignedReading("/", 116), demoChip: null },
  { ...alignedReading("/demo", 164), demoLabels: [rect(12, 109, 80, 131)] },
  {
    ...alignedReading("/l/[id]", 68),
    state: "unlock",
    controls: rect(260, 12, 380, 52),
    motion: rect(101, 96, 289, 140),
  },
];

/** Design A3 at 1440x900, unfixed: the /l/[id] Motion_Control sits below the bar; /demo keeps its label. */
const A3_UNFIXED_1440: Reading[] = [
  { ...alignedReading("/", 40), size: "1440x900", topbar: rect(0, 0, 1440, 64), controls: rect(1280, 12, 1420, 52) },
  {
    ...alignedReading("/demo", 40),
    size: "1440x900",
    topbar: rect(0, 0, 1440, 64),
    controls: rect(1280, 12, 1420, 52),
    demoLabels: [rect(40, 109, 110, 131)],
  },
  {
    ...alignedReading("/l/[id]", 40),
    size: "1440x900",
    state: "unlock",
    topbar: rect(0, 0, 1440, 64),
    controls: rect(1280, 12, 1420, 52),
    motion: rect(600, 110, 788, 154),
  },
];

const checksOf = (readings: Reading[]) => tb1Failures(readings).map((failure: { check: string }) => failure.check);

describe("TB1 on the design A3 fixture (unfixed)", () => {
  it("fails at 390x844 when the Wordmark, Motion_Control and Demo label are not aligned in the bar", () => {
    const checks = checksOf(A3_UNFIXED_390);
    expect(checks).toContain("wordmark-left");
    expect(checks).toContain("motion-outside-bar");
    expect(checks).toContain("demo-label-outside-bar");
  });

  it("names the route, state, size and TB1 id on every failure", () => {
    const failures = tb1Failures(A3_UNFIXED_390);
    const motion = failures.find((failure: { check: string }) => failure.check === "motion-outside-bar");
    expect(motion).toMatchObject({ id: "TB1", route: "/l/[id]", state: "unlock", size: "390x844" });
    expect(motion.message.startsWith("TB1 ")).toBe(true);
  });

  it("fails at 1440x900 for the Motion_Control below the bar and the Demo label on /demo", () => {
    const checks = checksOf(A3_UNFIXED_1440);
    expect(checks).toContain("motion-outside-bar");
    expect(checks).toContain("demo-label-outside-bar");
  });
});

// Feature: 21-last-walk, Property 9: TB1 fails exactly on a moved Top_Bar
describe("TB1 property: fails exactly on a moved Top_Bar", () => {
  const routeCount = fc.integer({ min: 2, max: 7 });

  it("reports wordmark-left exactly when the Wordmark left edges span more than the tolerance", async () => {
    await fc.assert(
      fc.property(routeCount, fc.array(fc.integer({ min: 0, max: 200 }), { minLength: 7, maxLength: 7 }), (count, lefts) => {
        const readings = lefts.slice(0, count).map((left, index) => alignedReading(`/r${index}`, left));
        const spread = Math.max(...lefts.slice(0, count)) - Math.min(...lefts.slice(0, count));
        const failed = checksOf(readings).includes("wordmark-left");
        expect(failed).toBe(spread > TB1_TOLERANCE_PX);
      }),
      { numRuns: 300 },
    );
  });

  it("reports no failure for any count of aligned readings with no moved control", async () => {
    await fc.assert(
      fc.property(routeCount, fc.integer({ min: 0, max: 200 }), (count, left) => {
        const readings = Array.from({ length: count }, (_, index) => alignedReading(`/r${index}`, left));
        expect(tb1Failures(readings)).toEqual([]);
      }),
      { numRuns: 200 },
    );
  });

  it("reports motion-outside-bar whenever a Motion_Control sits below the bar", async () => {
    await fc.assert(
      fc.property(routeCount, fc.integer({ min: 0, max: 7 }), fc.integer({ min: 66, max: 200 }), (count, movedIndex, top) => {
        const readings = Array.from({ length: count }, (_, index) => alignedReading(`/r${index}`, 40));
        const target = movedIndex % count;
        readings[target] = { ...readings[target], motion: rect(100, top, 190, top + 40) };
        expect(checksOf(readings)).toContain("motion-outside-bar");
      }),
      { numRuns: 200 },
    );
  });
});
