// Feature: 13-the-seal
// Wax pool stages (P2.2, P3.1, P3.2): the stage mapping.

import { describe, expect, it } from "vitest";

import { poolStage } from "./press-pose";
import type { PoolStage } from "./press-pose";

describe("poolStage boundaries", () => {
  it("holds the bead below one third, then spreads, then the full pool at 1", () => {
    const cases: Array<[number, PoolStage]> = [
      [0, "bead"],
      [0.1, "bead"],
      [1 / 3 - 0.001, "bead"],
      [1 / 3, "spread"],
      [0.5, "spread"],
      [0.999, "spread"],
      [1, "full"],
    ];
    for (const [progress, stage] of cases) {
      expect(poolStage(progress)).toBe(stage);
    }
  });

  it("treats NaN and negative progress as the bead, never a later stage", () => {
    expect(poolStage(Number.NaN)).toBe("bead");
    expect(poolStage(-0.5)).toBe("bead");
  });
});
