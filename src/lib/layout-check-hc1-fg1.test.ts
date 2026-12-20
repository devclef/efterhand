import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  FG1_GAP_SIZES,
  FG1_MAX_GAP_PX,
  FG1_OVERLAP_SIZES,
  HC1_SIZES,
  fg1Failures,
  ghostBodyBox,
  hc1Failures,
  specBlockerAt,
} from "../../tools/qa/layout-rules-17.mjs";

/**
 * Tests for the HC1 and FG1 rows (spec 21 requirements 5 and 6, design A4) and their wiring into
 * the layout check. The rows themselves need a browser; these tests cover the pure verdicts and
 * the wiring in tools/qa/layout-check.mjs.
 */

type Rect = { left: number; top: number; right: number; bottom: number };

const box = (
  left: number,
  top: number,
  right: number,
  bottom: number,
): Rect => ({
  left,
  top,
  right,
  bottom,
});

// The 1440x900 ghost from design.md A4: 812..1262 x 115..655, holding nothing in the failing reading.
const GHOST_1440 = box(812, 115, 1262, 655);

describe("ghostBodyBox (G1 margins)", () => {
  it("insets the drawing 12% at the sides, 15.5% at the top and 12% at the bottom", () => {
    const body = ghostBodyBox(GHOST_1440);
    expect(body.left).toBeCloseTo(866, 6);
    expect(body.right).toBeCloseTo(1208, 6);
    expect(body.top).toBeCloseTo(198.7, 6);
    expect(body.bottom).toBeCloseTo(590.2, 6);
  });
});

describe("hc1Failures (HC1.1 to HC1.3)", () => {
  const envelope = box(900, 300, 1100, 450);
  const seal = box(950, 330, 1050, 420);
  const headline = box(100, 150, 860, 200);

  it("passes an envelope inside the ghost body box, a seal inside it, and a headline clear of both", () => {
    expect(
      hc1Failures({ envelope, seal, ghost: GHOST_1440, headlines: [headline] }),
    ).toEqual([]);
  });

  it("fails the 1440x900 design fixture where the envelope sits left of the body box and names HC1.1", () => {
    const failures = hc1Failures({
      envelope: box(740, 300, 907, 467),
      seal: box(760, 320, 880, 440),
      ghost: GHOST_1440,
      headlines: [headline],
    });
    expect(failures).toEqual([
      "HC1.1 Hero_Envelope is not inside the Landing_Ghost body box",
    ]);
  });

  it("fails a seal that sticks out of the envelope and names HC1.2", () => {
    const failures = hc1Failures({
      envelope,
      seal: box(1080, 330, 1180, 420),
      ghost: GHOST_1440,
      headlines: [headline],
    });
    expect(failures).toEqual(["HC1.2 seal is not inside the Hero_Envelope"]);
  });

  it("fails a headline line that meets the envelope and names HC1.3", () => {
    const failures = hc1Failures({
      envelope,
      seal,
      ghost: GHOST_1440,
      headlines: [box(100, 320, 1000, 360)],
    });
    expect(failures).toContain(
      "HC1.3 a headline line box meets the Hero_Envelope",
    );
    expect(failures).toContain(
      "HC1.3 a headline line box meets the Landing_Ghost body box",
    );
  });

  it("reports a missing envelope or ghost and names HC1.1", () => {
    expect(
      hc1Failures({ envelope: null, seal, ghost: GHOST_1440, headlines: [] }),
    ).toEqual(["HC1.1 no visible [data-landing-seal] to measure"]);
    expect(hc1Failures({ envelope, seal, ghost: null, headlines: [] })).toEqual(
      ["HC1.1 no Landing_Ghost box to measure"],
    );
  });

  it("every failure starts with its requirement ID", () => {
    const failures = [
      ...hc1Failures({
        envelope: null,
        seal,
        ghost: GHOST_1440,
        headlines: [],
      }),
      ...hc1Failures({
        envelope: box(740, 300, 907, 467),
        seal: null,
        ghost: GHOST_1440,
        headlines: [headline],
      }),
      ...hc1Failures({
        envelope,
        seal: box(1080, 330, 1180, 420),
        ghost: GHOST_1440,
        headlines: [box(100, 320, 1000, 360)],
      }),
    ];
    expect(failures.length).toBeGreaterThanOrEqual(4);
    for (const f of failures) expect(f).toMatch(/^HC1\.\d /);
  });
});

describe("fg1Failures (FG1 Footer_Gap and the #199 overlap)", () => {
  it("passes a Footer_Gap of exactly 64 px and fails 65 px", () => {
    expect(
      fg1Failures({
        gap: 64,
        overlaps: false,
        checkGap: true,
        checkOverlap: false,
      }),
    ).toEqual([]);
    expect(
      fg1Failures({
        gap: 65,
        overlaps: false,
        checkGap: true,
        checkOverlap: false,
      }),
    ).toEqual(["FG1 Footer_Gap is 65 px, need at most 64 px"]);
  });

  it("fails the 1440x900 design fixture of 238 px", () => {
    expect(
      fg1Failures({
        gap: 238,
        overlaps: false,
        checkGap: true,
        checkOverlap: false,
      }),
    ).toEqual(["FG1 Footer_Gap is 238 px, need at most 64 px"]);
  });

  it("reports a missing gap as no measurement, not a pass", () => {
    expect(
      fg1Failures({
        gap: null,
        overlaps: false,
        checkGap: true,
        checkOverlap: false,
      }),
    ).toEqual(["FG1 no Footer_Gap to measure (no footer text or no <main>)"]);
  });

  it("checks only the #199 overlap at 360x640, and fails when the footer overlaps content", () => {
    expect(
      fg1Failures({
        gap: 238,
        overlaps: false,
        checkGap: false,
        checkOverlap: true,
      }),
    ).toEqual([]);
    expect(
      fg1Failures({
        gap: null,
        overlaps: true,
        checkGap: false,
        checkOverlap: true,
      }),
    ).toEqual(["FG1 (#199) the footer overlaps the page content"]);
  });

  it("every failure starts with FG1", () => {
    const failures = [
      ...fg1Failures({
        gap: 238,
        overlaps: false,
        checkGap: true,
        checkOverlap: false,
      }),
      ...fg1Failures({
        gap: null,
        overlaps: false,
        checkGap: true,
        checkOverlap: false,
      }),
      ...fg1Failures({
        gap: null,
        overlaps: true,
        checkGap: false,
        checkOverlap: true,
      }),
    ];
    expect(failures).toHaveLength(3);
    for (const f of failures) expect(f).toMatch(/^FG1 /);
  });
});

describe("HC1 and FG1 sizes and blocker wiring", () => {
  it("runs HC1 where the Landing_Ghost is drawn, at 1440x900 and 1280x800", () => {
    expect(HC1_SIZES).toEqual(["1440x900", "1280x800"]);
  });

  it("runs the Footer_Gap at 1440x900, 1280x800 and 390x844, and the #199 check at 360x640", () => {
    expect(FG1_GAP_SIZES).toEqual(["1440x900", "1280x800", "390x844"]);
    expect(FG1_OVERLAP_SIZES).toEqual(["360x640"]);
    expect(FG1_MAX_GAP_PX).toBe(64);
  });

  it("blocks with HC1 and FG1 at every size they run", () => {
    for (const size of [...HC1_SIZES, ...FG1_GAP_SIZES, ...FG1_OVERLAP_SIZES]) {
      expect(specBlockerAt("FG1", size)).toBe(true);
    }
    for (const size of HC1_SIZES) expect(specBlockerAt("HC1", size)).toBe(true);
  });

  it("leaves other rows to the report's own rules", () => {
    expect(specBlockerAt("LG1", "1440x900")).toBe(false);
    expect(specBlockerAt("R5.4", "1440x900")).toBe(false);
  });

  it("wires HC1 into the landing walk and FG1 into the footer check in layout-check.mjs", () => {
    const source = readFileSync(
      new URL("../../tools/qa/layout-check.mjs", import.meta.url),
      "utf8",
    );
    expect(source).toContain(
      'await guard(ctx, "HC1", () => checkLandingHolds(page, ctx));',
    );
    expect(source).toContain("checkFooterGap(ctx, g);");
    expect(source).toContain('report(ctx, result("FG1", "footer-gap"');
  });

  it("reads the visible [data-landing-seal] in both LS1 and HC1, not the first in the document", () => {
    const source = readFileSync(
      new URL("../../tools/qa/layout-check.mjs", import.meta.url),
      "utf8",
    );
    const picks = source.match(
      /querySelectorAll\("\[data-landing-seal\]"\)\]\.find\(\(el\) => el\.getClientRects\(\)\.length > 0\)/g,
    );
    expect(picks).toHaveLength(1);
    expect(source).toContain(
      '[...document.querySelectorAll("[data-landing-seal]")].find(shown) ?? null;',
    );
  });
});
