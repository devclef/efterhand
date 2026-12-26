import { describe, expect, it } from "vitest";

import { parseArgs, planSections } from "../../tools/qa/layout-check.mjs";
import { ALL_STAGE_GROUPS, PAGES, parseStages, sectionRuns, STAGE_GROUPS } from "../../tools/qa/layout-scope.mjs";

/**
 * The stage groups of the layout check and the pages a reader opens directly. Every page
 * belongs to one group and names the data-screen its root carries (design.md, "Check hooks
 * and new layout rules").
 */

const URL_ARGS = ["--url", "http://localhost:3000"];

type Page = { group: string; stage: string; path: string; screens: string[] };

describe("stage groups", () => {
  it("are landing, seal, opening, letter-page, letters and how, in that order", () => {
    expect(ALL_STAGE_GROUPS).toEqual(["landing", "seal", "opening", "letter-page", "letters", "how"]);
    expect(STAGE_GROUPS.letters).toMatch(/\/letters/);
    expect(STAGE_GROUPS.letters).toMatch(/\/open/);
    expect(STAGE_GROUPS.how).toMatch(/\/how-it-is-sealed/);
  });

  it("describe no ghost, soil, desk or ceremony stage", () => {
    for (const text of Object.values(STAGE_GROUPS)) expect(text).not.toMatch(/ghost|soil|scene|desk|Emergence|Top_Bar|receipts/i);
  });

  it("accepts --stages letters,how and runs only those sections", () => {
    expect(parseStages("letters,how")).toEqual(["letters", "how"]);
    const sections = planSections(parseArgs([...URL_ARGS, "--stages", "letters,how", "--only-sizes", "390x844"]));
    expect(sections.map((s: { name: string }) => s.name)).toEqual(["letters 390x844", "how 390x844"]);
    expect(sectionRuns({ group: "seal" }, { stages: ["letters", "how"] })).toBe(false);
  });
});

describe("PAGES", () => {
  it("maps each page to its group and data-screen", () => {
    expect((PAGES as Page[]).map((p) => [p.group, p.path, p.screens])).toEqual([
      ["landing", "/", ["home"]],
      ["letter-page", "/l/layoutcheck-unknown-id", ["not-found"]],
      ["letters", "/letters", ["letters-locked", "letters"]],
      ["letters", "/open", ["open"]],
      ["how", "/how-it-is-sealed", ["how"]],
    ]);
  });

  it("names only groups the check knows, and never a seal or opening page", () => {
    for (const p of PAGES as Page[]) {
      expect(ALL_STAGE_GROUPS).toContain(p.group);
      expect(["seal", "opening"]).not.toContain(p.group);
    }
  });
});
