// Guards the layout gate baseline: with one look it is empty, so the gate fails on every
// blocker the spec 22 rules find.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { BLOCKERS_FORMAT, matchBaseline, readBlockersFile } from "../../tools/qa/layout-scope.mjs";

const REPO_ROOT = resolve(__dirname, "../..");
const BASELINE_PATH = resolve(REPO_ROOT, "tools/qa/layout-gate-baseline.json");
const LAYOUT_CHECK_PATH = resolve(REPO_ROOT, "tools/qa/layout-check.mjs");

const baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));

describe("layout gate baseline", () => {
  it("is empty", () => {
    expect(baseline.blockers).toEqual([]);
    expect(baseline.counts).toEqual({ blocker: 0, polish: 0, note: 0 });
  });

  it("uses the efterhand blockers format, which the gate reads", () => {
    expect(baseline.format).toBe(BLOCKERS_FORMAT);
    expect(() => readBlockersFile(baseline)).not.toThrow();
    expect(() => readBlockersFile({ ...baseline, format: "revenant-layout-blockers/1" })).toThrow(/efterhand-layout-blockers\/1/);
  });

  it("lets no blocker count as already on main", () => {
    const row = { check: "S22-N4", name: "look-22", size: "390x844", stage: "home", detail: "button is 40 px tall" };
    expect(matchBaseline([row], baseline.blockers)).toMatchObject({ onMain: 0, fresh: 1 });
  });
});

describe("the layout check pins no sample seed", () => {
  // The seed pinned the persona Remember step's sample answers. A real letter has none.
  it("does not patch crypto.getRandomValues", () => {
    const source = readFileSync(LAYOUT_CHECK_PATH, "utf8");
    expect(source).not.toMatch(/SAMPLE_SEED|getRandomValues/);
  });
});
