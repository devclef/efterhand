import { describe, expect, it } from "vitest";

import { makeReport, parseArgs, planSections } from "../../tools/qa/layout-check.mjs";
import {
  ALL_STAGE_GROUPS,
  NEW_PAGES,
  notBuiltNote,
  parseStages,
  PRE_22_STAGE_GROUPS,
  sectionRuns,
  STAGE_GROUPS,
} from "../../tools/qa/layout-scope.mjs";

/**
 * The spec 22 stage groups `letters` (/letters, /open) and `how` (/how-it-is-sealed):
 * they exist after the old groups, --stages accepts them, and a page that is not on the
 * build yet gives one note and no BLOCKER.
 */

const URL_ARGS = ["--url", "http://localhost:3000"];

describe("letters and how stage groups", () => {
  it("adds both groups after the old ones, which keep their order", () => {
    expect(ALL_STAGE_GROUPS).toEqual([...PRE_22_STAGE_GROUPS, "letters", "how"]);
    expect(PRE_22_STAGE_GROUPS).toEqual(["landing", "seal", "opening", "letter-page"]);
    expect(STAGE_GROUPS.letters).toMatch(/\/letters/);
    expect(STAGE_GROUPS.letters).toMatch(/\/open/);
    expect(STAGE_GROUPS.how).toMatch(/\/how-it-is-sealed/);
  });

  it("maps each new page to its group", () => {
    expect(NEW_PAGES.map((p: { group: string; path: string }) => [p.group, p.path])).toEqual([
      ["letters", "/letters"],
      ["letters", "/open"],
      ["how", "/how-it-is-sealed"],
    ]);
  });

  it("accepts --stages letters,how", () => {
    expect(parseStages("letters,how")).toEqual(["letters", "how"]);
    expect(parseArgs([...URL_ARGS, "--stages", "letters,how"]).stages).toEqual(["letters", "how"]);
  });

  it("runs only the walk for --stages letters,how, so the new pages are visited and nothing else", () => {
    const sections = planSections(parseArgs([...URL_ARGS, "--stages", "letters,how", "--only-sizes", "1440x900,390x844"]));
    expect(sections.map((s: { kind: string }) => s.kind)).toEqual(["walk"]);
    const scope = { stages: ["letters", "how"] };
    expect(NEW_PAGES.every((p: { group: string }) => sectionRuns({ group: p.group }, scope))).toBe(true);
    expect(sectionRuns({ group: "seal" }, scope)).toBe(false);
  });

  it("keeps the default run's sections unchanged", () => {
    const all = planSections(parseArgs(URL_ARGS)).map((s: { name: string }) => s.name);
    const old = planSections(parseArgs([...URL_ARGS, "--stages", PRE_22_STAGE_GROUPS.join(",")])).map((s: { name: string }) => s.name);
    expect(all).toEqual(old);
  });
});

describe("a page not on the build yet", () => {
  it("is a note for a 404 or a root with no data-screen", () => {
    expect(notBuiltNote({ path: "/letters", status: 404, screen: null })).toMatch(/^\/letters answered HTTP 404: not on this build yet/);
    expect(notBuiltNote({ path: "/how-it-is-sealed", status: 200, screen: null })).toMatch(/no \[data-screen\] root: not on this build yet/);
    expect(notBuiltNote({ path: "/open", status: null, screen: null })).toMatch(/not on this build yet/);
  });

  it("is measured once it has a data-screen root", () => {
    expect(notBuiltNote({ path: "/letters", status: 200, screen: "letters-locked" })).toBeNull();
    expect(notBuiltNote({ path: "/how-it-is-sealed", status: 200, screen: "how" })).toBeNull();
  });

  it("gives one note and no BLOCKER in the report", () => {
    const lines: { kind: string }[] = [];
    const rep = makeReport((l: { kind: string }) => lines.push(l));
    rep.setContext({ size: "1440x900", stage: null });
    for (const { stage, path } of NEW_PAGES) {
      rep.stage(stage);
      rep.add("note", stage, notBuiltNote({ path, status: 404, screen: null }));
    }
    expect(rep.counts.blocker).toBe(0);
    expect(rep.counts.note).toBe(NEW_PAGES.length);
    expect(rep.items).toEqual([]);
    expect(lines.filter((l) => l.kind === "blocker")).toEqual([]);
  });
});
