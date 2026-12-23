import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  FG1_MAX_GAP_PX,
  fg1Failures,
  ghostBodyBox,
  hc1Failures,
} from "../../tools/qa/layout-rules-17.mjs";

// Property 10 (spec 21, design.md): FG1 and HC1 follow their thresholds.
// Validates Requirements 6.2, 6.5 and 6.6, and the design A4 fixtures.
// Feature: 21-last-walk, Property 10: FG1 and HC1 follow their thresholds

type Rect = { left: number; top: number; right: number; bottom: number };

const TOLERANCE = 0.5;

// An independent statement of the HC1 geometry, so the property does not restate the rule's code.
function inside(inner: Rect, outer: Rect): boolean {
  return (
    inner.left >= outer.left - TOLERANCE &&
    inner.right <= outer.right + TOLERANCE &&
    inner.top >= outer.top - TOLERANCE &&
    inner.bottom <= outer.bottom + TOLERANCE
  );
}

function meets(a: Rect, b: Rect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

const rectArb = (
  maxLeft: number,
  maxTop: number,
  maxWidth: number,
  maxHeight: number,
): fc.Arbitrary<Rect> =>
  fc
    .record({
      left: fc.integer({ min: 0, max: maxLeft }),
      top: fc.integer({ min: 0, max: maxTop }),
      width: fc.integer({ min: 1, max: maxWidth }),
      height: fc.integer({ min: 1, max: maxHeight }),
    })
    .map(({ left, top, width, height }) => ({
      left,
      top,
      right: left + width,
      bottom: top + height,
    }));

// The 1440x900 ghost from design A4: x 812..1262, y 115..655.
const GHOST_1440: Rect = { left: 812, top: 115, right: 1262, bottom: 655 };
const BODY_1440 = ghostBodyBox(GHOST_1440);

describe("Property 10: FG1 follows its 64 px threshold", () => {
  it("fails exactly when a measured gap exceeds 64 px", async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0, max: 400, noNaN: true, noDefaultInfinity: true }),
        (gap) => {
          const failures = fg1Failures({
            gap,
            overlaps: false,
            checkGap: true,
            checkOverlap: false,
          });
          expect(failures.length > 0).toBe(gap > FG1_MAX_GAP_PX);
        },
      ),
    );
  });

  it("classifies the threshold edges and the 238 px design fixture", () => {
    const at = (gap: number) =>
      fg1Failures({ gap, overlaps: false, checkGap: true, checkOverlap: false });
    expect(at(64)).toEqual([]);
    expect(at(63.9999)).toEqual([]);
    expect(at(64.0001)).toHaveLength(1);
    expect(at(238)).toHaveLength(1);
    expect(at(224)).toHaveLength(1);
    expect(at(179)).toHaveLength(1);
  });

  it("fails when the gap was not measured and the gap is checked", () => {
    expect(
      fg1Failures({ gap: null, overlaps: false, checkGap: true, checkOverlap: false }),
    ).toHaveLength(1);
    expect(
      fg1Failures({ gap: null, overlaps: false, checkGap: false, checkOverlap: false }),
    ).toEqual([]);
  });

  it("fails exactly when the footer overlaps the content at a size that checks overlap", async () => {
    await fc.assert(
      fc.property(fc.boolean(), fc.double({ min: 0, max: 400, noNaN: true }), (overlaps, gap) => {
        const failures = fg1Failures({
          gap,
          overlaps,
          checkGap: false,
          checkOverlap: true,
        });
        expect(failures.length > 0).toBe(overlaps);
      }),
    );
  });
});

describe("Property 10: HC1 follows its containment and clearance rules", () => {
  it("fails exactly when the envelope leaves the ghost body, the seal leaves the envelope, or a headline meets either", async () => {
    await fc.assert(
      fc.property(
        rectArb(900, 600, 600, 600),
        rectArb(1400, 900, 500, 500),
        rectArb(1400, 900, 500, 500),
        fc.array(rectArb(1400, 900, 900, 200), { maxLength: 3 }),
        (ghost, envelope, seal, headlines) => {
          const body = ghostBodyBox(ghost);
          const expectedFail =
            !inside(envelope, body) ||
            !inside(seal, envelope) ||
            headlines.some((line) => meets(line, envelope) || meets(line, body));
          const failures = hc1Failures({ envelope, seal, ghost, headlines });
          expect(failures.length > 0).toBe(expectedFail);
        },
      ),
      { numRuns: 500 },
    );
  });

  it("keeps the envelope on the ghost body box boundary as a pass", () => {
    const envelope = { ...BODY_1440 };
    const seal = { left: envelope.left + 10, top: envelope.top + 10, right: envelope.right - 10, bottom: envelope.bottom - 10 };
    expect(hc1Failures({ envelope, seal, ghost: GHOST_1440, headlines: [] })).toEqual([]);
  });

  it("passes a centred envelope with a seal inside it and a headline clear of both", () => {
    const envelope = { left: 950, top: 300, right: 1100, bottom: 450 };
    const seal = { left: 990, top: 340, right: 1060, bottom: 410 };
    const headline = { left: 100, top: 150, right: 800, bottom: 200 };
    expect(hc1Failures({ envelope, seal, ghost: GHOST_1440, headlines: [headline] })).toEqual([]);
  });

  // Design A4 fixture: the Hero_Envelope block sits at y 664..953, below the ghost body bottom
  // (590.2). The design gives no x range for it, so x 900..1100 here is an assumed value; the
  // failing verdict does not depend on it because the block is below the body.
  it("fails the design A4 fixture where the envelope block sits below the ghost body (HC1.1)", () => {
    const envelope = { left: 900, top: 664, right: 1100, bottom: 953 };
    const seal = { left: 940, top: 740, right: 1060, bottom: 907 };
    const failures = hc1Failures({ envelope, seal, ghost: GHOST_1440, headlines: [] });
    expect(failures.some((message) => message.startsWith("HC1.1"))).toBe(true);
  });

  it("reports an unmeasured envelope or ghost", () => {
    const seal = { left: 0, top: 0, right: 1, bottom: 1 };
    expect(hc1Failures({ envelope: null, seal, ghost: GHOST_1440, headlines: [] })[0]).toMatch(/^HC1\.1/);
    expect(
      hc1Failures({ envelope: BODY_1440, seal, ghost: null, headlines: [] })[0],
    ).toMatch(/^HC1\.1/);
  });
});
