import { describe, expect, it } from "vitest";
import { ctFailures, type CtReading } from "./layout-check-ct1";
import { uqFailures } from "../../tools/qa/layout-rules-17.mjs";

// CT1 and UQ1 on the Wait step with the Backup_Key_Card open (GitHub issue #712). The fixtures
// call the same pure checks the walk calls: ctFailures for each text reading and uqFailures for the
// Demo label and wax seal counts. The walk adds one BLOCKER row per failure and a passing row when
// there are none, so verdictOf maps a failure list to the verdict that row would carry.

type Rgb = [number, number, number];
type Verdict = "BLOCKER" | "PASS";

/** The verdict the walk records for a check: BLOCKER for any failure, PASS for none. */
function verdictOf(failures: unknown[]): Verdict {
  return failures.length > 0 ? "BLOCKER" : "PASS";
}

/** WCAG 2.2 relative luminance of an sRGB colour, written here separately from the module under test. */
function luminance(c: Rgb): number {
  const linear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(c[0]) + 0.7152 * linear(c[1]) + 0.0722 * linear(c[2]);
}

/** WCAG 2.2 contrast ratio between two opaque colours, computed from the formula. */
function wcagRatio(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const grey = (level: number): Rgb => [level, level, level];

function reading(
  selector: string,
  text: string,
  ink: string,
  background: string,
  fontSize = 16,
  fontWeight = 400,
): CtReading {
  return {
    selector,
    text,
    ink,
    fontSize,
    fontWeight,
    surface: { kind: "solid", backdrops: [background] },
  };
}

describe("CT1 on the Wait step with the Backup_Key_Card open", () => {
  it("gives a PASS verdict for the card text as this branch paints it: ink on paper", () => {
    const passing = reading(
      "[data-card='backup-key'] p",
      "Keep this card like a house key.",
      "#1f1b16",
      "#f4ecd8",
    );
    expect(verdictOf(ctFailures(passing))).toBe("PASS");
  });

  it("gives a PASS verdict for the Demo label as this branch paints it: light text on the Scene background", () => {
    const passing = reading("[data-demo-label]", "Demo", "#f5f3ff", "#0b0912", 14, 600);
    expect(verdictOf(ctFailures(passing))).toBe("PASS");
  });

  it("gives a BLOCKER verdict for card text rgb(31, 27, 22) on rgb(11, 9, 18), with a ratio from the WCAG formula", () => {
    const failing = reading(
      "[data-card='backup-key'] p",
      "Keep this card like a house key.",
      "rgb(31, 27, 22)",
      "rgb(11, 9, 18)",
    );
    const failures = ctFailures(failing);
    expect(verdictOf(failures)).toBe("BLOCKER");
    expect(failures).toHaveLength(1);
    expect(failures[0].ratio).toBeCloseTo(wcagRatio([31, 27, 22], [11, 9, 18]), 6);
    expect(failures[0].ratio).toBeCloseTo(1.15, 1);
    expect(failures[0].required).toBe(4.5);
  });

  it("gives a BLOCKER verdict for a Demo label at about 1.96:1, with a ratio from the WCAG formula", () => {
    const failing = reading("[data-demo-label]", "Demo", "#b9b9b9", "#ffffff", 14, 400);
    const failures = ctFailures(failing);
    expect(verdictOf(failures)).toBe("BLOCKER");
    expect(failures).toHaveLength(1);
    expect(failures[0].ratio).toBeCloseTo(wcagRatio(grey(0xb9), [255, 255, 255]), 6);
    expect(failures[0].ratio).toBeCloseTo(1.96, 2);
  });

  it("gives a BLOCKER verdict with one failure per Demo label when a page holds two failing labels", () => {
    const labels = [
      reading("[data-demo-label]", "Demo", "#b9b9b9", "#ffffff", 14, 400),
      reading("[data-demo-label]", "Demo", "#b9b9b9", "#ffffff", 14, 400),
    ];
    const failures = labels.flatMap((label) => ctFailures(label));
    expect(verdictOf(failures)).toBe("BLOCKER");
    expect(failures).toHaveLength(2);
    expect(failures.every((f) => f.ratio !== null && f.ratio < 4.5)).toBe(true);
  });
});

describe("UQ1 on the Wait step with the Backup_Key_Card open", () => {
  it("gives a PASS verdict for one Demo label and one wax seal", () => {
    expect(verdictOf(uqFailures({ demoLabels: 1, seals: 1 }))).toBe("PASS");
  });

  it("gives a BLOCKER verdict for a page with two Demo labels", () => {
    const failures = uqFailures({ demoLabels: 2, seals: 1 });
    expect(verdictOf(failures)).toBe("BLOCKER");
    expect(failures).toHaveLength(1);
    expect(failures[0].id).toBe("UQ1");
    expect(failures[0].check).toBe("unique-demo-label");
  });
});
