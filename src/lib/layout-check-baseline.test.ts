import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { makeReport, parseArgs, planSections, quietKeeps } from "../../tools/qa/layout-check.mjs";
import { BASELINE_DB, baselineName } from "../../tools/qa/layout-baseline.mjs";
import { assertQaDatabaseUrl } from "../../tools/qa/qa-letters.mjs";
import {
  ALL_STAGE_GROUPS,
  RETIRED_STAGE_GROUPS,
  STAGE_GROUPS,
  baselineGaps,
  blockerKey,
  blockersFile,
  matchBaseline,
  parseSizeList,
  parseStages,
  readBlockersFile,
  resultOf,
  sectionRuns,
  summaryLines,
} from "../../tools/qa/layout-scope.mjs";

/**
 * Unit tests for the pure parts of the layout-check speed and scope change: the new
 * arguments, which sections a scoped run keeps, blocker identity, matching a run
 * against the main baseline, the summary and Result lines, and the baseline cache name.
 * No browser and no app.
 */

const URL_ARGS = ["--url", "http://localhost:3000/seal"];
const blocker = (over: Record<string, string> = {}) => ({ check: "S22-N4", name: "look-22", size: "390x844", stage: "passkey/seal", detail: "button is 40 px tall", ...over });

describe("parseArgs", () => {
  it("runs at 1440x900 and 390x844 when no flag is given", () => {
    const opts = parseArgs(URL_ARGS);
    expect(opts.url).toBe("http://localhost:3000");
    expect(opts.sizes).toEqual(["1440x900", "390x844"]);
    expect(opts.stages).toBeNull();
    expect(opts.onlySizes).toBeNull();
    expect(opts.quiet).toBe(false);
    expect(opts.jobs).toBe(4);
    expect(opts.baseline).toBeNull();
    expect(opts.saveBlockers).toBeNull();
    expect(opts.seedLetters).toBe(false);
  });

  it("reads --seed-letters", () => {
    expect(parseArgs([...URL_ARGS, "--seed-letters"]).seedLetters).toBe(true);
  });

  it("reads --stages, --only-sizes, --quiet, --jobs, --baseline and --save-blockers", () => {
    const opts = parseArgs([...URL_ARGS, "--stages", "opening, seal", "--only-sizes", "1280x800,1440x900,390x844", "--quiet", "--jobs", "2", "--baseline", "main", "--save-blockers", "out/b.json"]);
    expect(opts.stages).toEqual(["opening", "seal"]);
    expect(opts.onlySizes).toEqual(["1280x800", "1440x900", "390x844"]);
    expect(opts.quiet).toBe(true);
    expect(opts.jobs).toBe(2);
    expect(opts.baseline).toBe("main");
    expect(opts.saveBlockers).toBe("out/b.json");
  });

  it("cuts the sizes to --only-sizes", () => {
    expect(parseArgs([...URL_ARGS, "--only-sizes", "1280x800,390x844"]).sizes).toEqual(["390x844"]);
    expect(parseArgs([...URL_ARGS, "--sizes", "360x640,390x844", "--only-sizes", "1440x900"]).sizes).toEqual([]);
  });

  it("no longer knows --require: every rule blocks", () => {
    expect(() => parseArgs([...URL_ARGS, "--require", "BO1"])).toThrow(/unknown option --require/);
  });

  it("rejects an unknown stage group, a bad size and a bad job count", () => {
    expect(() => parseArgs([...URL_ARGS, "--stages", "recall"])).toThrow(/unknown stage group "recall"/);
    expect(() => parseArgs([...URL_ARGS, "--only-sizes", "1280-800"])).toThrow(/must look like 1280x800/);
    expect(() => parseArgs([...URL_ARGS, "--sizes", "big"])).toThrow(/must look like 1280x800/);
    expect(() => parseArgs([...URL_ARGS, "--jobs", "0"])).toThrow(/--jobs/);
    expect(() => parseArgs([...URL_ARGS, "--jobs", "two"])).toThrow(/--jobs/);
    expect(() => parseArgs([...URL_ARGS, "--baseline"])).toThrow(/needs a value/);
  });
});

describe("parseStages and parseSizeList", () => {
  it("lowercases, trims and drops repeats", () => {
    expect(parseStages(" Seal,seal ,opening")).toEqual(["seal", "opening"]);
    expect(parseSizeList("390x844, 1280x800")).toEqual(["390x844", "1280x800"]);
  });

  it("needs at least one entry", () => {
    expect(() => parseStages("")).toThrow(/at least one/);
    expect(() => parseSizeList(" , ")).toThrow(/at least one size/);
  });
});

describe("stage groups after the demos (issue #39)", () => {
  it("has the opening group beside landing, seal and letter-page, and no demo, persona or live group", () => {
    expect(ALL_STAGE_GROUPS).toEqual(["landing", "seal", "opening", "letter-page", "letters", "how"]);
    expect(STAGE_GROUPS.opening).toMatch(/Still sealed/);
    for (const g of ["demo", "persona", "live"]) expect(ALL_STAGE_GROUPS).not.toContain(g);
    expect(RETIRED_STAGE_GROUPS).toEqual(["demo", "persona", "live"]);
  });

  for (const old of ["demo", "persona", "live"]) {
    it(`rejects --stages ${old} with a message that names the new groups`, () => {
      expect(() => parseStages(old)).toThrow(new RegExp(`"${old}" was removed with the demos; use landing, seal, opening, letter-page`));
      expect(() => parseArgs([...URL_ARGS, "--stages", `landing,${old}`])).toThrow(/use landing, seal, opening, letter-page/);
    });
  }

  it("keeps landing and letter-page", () => {
    expect(parseStages("landing,letter-page")).toEqual(["landing", "letter-page"]);
  });
});

describe("planSections", () => {
  it("runs every stage group at each size, size by size", () => {
    const names = planSections(parseArgs(URL_ARGS)).map((s: { name: string }) => s.name);
    expect(names).toEqual([...ALL_STAGE_GROUPS.map((g) => `${g} 1440x900`), ...ALL_STAGE_GROUPS.map((g) => `${g} 390x844`)]);
  });

  it("keeps only the sections of the chosen stage groups and sizes", () => {
    const names = planSections(parseArgs([...URL_ARGS, "--stages", "opening,seal", "--only-sizes", "390x844"])).map((s: { name: string }) => s.name);
    expect(names).toEqual(["seal 390x844", "opening 390x844"]);
  });

  it("has no section left from the old look", () => {
    const names = planSections(parseArgs([...URL_ARGS, "--all-sizes"])).map((s: { name: string }) => s.name);
    expect(names.some((n: string) => /desk|Top_Bar|TB1|Soil|spec 16|rows/.test(n))).toBe(false);
  });
});

describe("sectionRuns", () => {
  it("runs a section when one of its groups is chosen and its size is kept", () => {
    expect(sectionRuns({ group: ["opening", "seal"], size: "390x844" }, { stages: ["seal"], onlySizes: ["390x844"] })).toBe(true);
    expect(sectionRuns({ group: "opening", size: "390x844" }, { stages: ["seal"] })).toBe(false);
    expect(sectionRuns({ group: "seal", size: "360x640" }, { onlySizes: ["1440x900"] })).toBe(false);
    expect(sectionRuns({ group: "seal", size: "360x640" }, {})).toBe(true);
  });
});

describe("blocker identity", () => {
  it("is the check ID, row name, size and stage, not the measured detail", () => {
    expect(blockerKey(blocker())).toBe(blockerKey(blocker({ detail: "button is 39 px tall" })));
    for (const field of ["check", "name", "size", "stage"]) {
      expect(blockerKey(blocker())).not.toBe(blockerKey(blocker({ [field]: "other" })));
    }
  });

  it("puts the stage and size on each row", () => {
    const lines: { kind: string; text: string }[] = [];
    const rep = makeReport((l: { kind: string; text: string }) => lines.push(l));
    rep.setContext({ size: "390x844", stage: null });
    rep.stage("passkey/seal");
    rep.add("blocker", "S22-N4", "button is 40 px tall", "look-22");
    rep.add("polish", "S22-N4", "x", "look-22");
    expect(rep.items).toEqual([{ level: "blocker", size: "390x844", stage: "passkey/seal", check: "S22-N4", name: "look-22", detail: "button is 40 px tall" }]);
    expect(rep.rows).toHaveLength(2);
    expect(lines.find((l) => l.kind === "blocker")?.text).toBe("  BLOCKER S22-N4 look-22  390x844 passkey/seal button is 40 px tall");
  });
});

describe("matchBaseline", () => {
  it("marks a blocker main already has as on main and the rest as new", () => {
    const m = matchBaseline([blocker(), blocker({ size: "1440x900" }), blocker({ check: "S22-N2" })], [blocker({ detail: "x" }), blocker({ size: "1440x900" })]);
    expect(m.blockers.map((b: { onMain: boolean }) => b.onMain)).toEqual([true, true, false]);
    expect(m.onMain).toBe(2);
    expect(m.fresh).toBe(1);
  });

  it("lets one baseline blocker match one blocker only", () => {
    const m = matchBaseline([blocker(), blocker()], [blocker()]);
    expect(m.onMain).toBe(1);
    expect(m.fresh).toBe(1);
  });

  it("never counts a polish row on main", () => {
    const polishOnMain = [{ ...blocker(), level: "polish" }];
    expect(matchBaseline([blocker()], polishOnMain).fresh).toBe(1);
  });

  it("calls every blocker new against an empty baseline", () => {
    expect(matchBaseline([blocker()], []).fresh).toBe(1);
  });
});

describe("blockers file", () => {
  it("round-trips through readBlockersFile", () => {
    const rows = [{ ...blocker(), level: "blocker" }, { ...blocker({ check: "S22-N5" }), level: "polish" }];
    const file = JSON.parse(JSON.stringify(blockersFile({ rows, counts: { blocker: 1, polish: 1, note: 0 }, run: { sizes: ["360x640"], onlySizes: null, stages: null }, complete: true })));
    const data = readBlockersFile(file);
    expect(data.blockers.map((b: { level: string }) => b.level)).toEqual(["blocker", "polish"]);
    expect(data.complete).toBe(true);
  });

  it("rejects a file that is not one", () => {
    expect(() => readBlockersFile({ blockers: [] })).toThrow(/not a layout-check blockers file/);
    expect(() => readBlockersFile(null)).toThrow(/not a layout-check blockers file/);
  });
});

describe("baselineGaps", () => {
  const full = { sizes: ["1440x900", "390x844"], onlySizes: null, stages: null };

  it("finds no gap for a scoped run inside the full baseline", () => {
    expect(baselineGaps(full, { sizes: ["390x844"], onlySizes: ["1440x900", "390x844"], stages: ["seal"] })).toEqual([]);
  });

  it("names walk sizes, stage groups and filtered sizes the baseline did not cover", () => {
    expect(baselineGaps(full, { sizes: ["1024x768"], onlySizes: null, stages: null })).toEqual(["walk sizes 1024x768"]);
    expect(baselineGaps({ ...full, stages: ["seal"] }, { sizes: [], onlySizes: null, stages: ALL_STAGE_GROUPS })).toEqual(["stage groups landing,opening,letter-page,letters,how"]);
    expect(baselineGaps({ ...full, onlySizes: ["390x844"] }, { sizes: [], onlySizes: null, stages: null })).toHaveLength(1);
  });
});

describe("summary and Result lines", () => {
  const counts = { blocker: 4, polish: 10, note: 7 };

  it("keeps the old lines without a baseline", () => {
    expect(summaryLines({ counts })).toEqual(["Blockers: 4   Polish: 10   Not reached: 7"]);
    expect(resultOf({ counts })).toEqual({ line: "Result: FAIL (blockers)", code: 1 });
    expect(resultOf({ counts: { blocker: 0, polish: 1, note: 0 } })).toEqual({ line: "Result: PASS (no blockers)", code: 0 });
  });

  it("counts only new blockers with a baseline and prints both counts", () => {
    const marked = { fresh: 0, onMain: 4 };
    expect(summaryLines({ counts, marked, baselineNote: "main abc (cached)" })).toEqual([
      "Blockers: 4 (new: 0, already on main: 4)   Polish: 10   Not reached: 7",
      "Baseline: main abc (cached)",
    ]);
    expect(resultOf({ counts, marked })).toEqual({ line: "Result: PASS (no new blockers; 4 already on main)", code: 0 });
    expect(resultOf({ counts, marked: { fresh: 1, onMain: 3 } })).toEqual({ line: "Result: FAIL (1 new blocker, 3 already on main)", code: 1 });
  });

  it("says when the run did not finish", () => {
    const zero = { blocker: 0, polish: 0, note: 0 };
    expect(summaryLines({ counts: zero, incomplete: ["seal 390x844 (stopped by SIGTERM)"] })).toContain("Incomplete: seal 390x844 (stopped by SIGTERM)");
    expect(resultOf({ counts: zero, incomplete: ["x"] }).code).toBe(3);
    expect(resultOf({ counts, incomplete: ["x"] }).code).toBe(1);
  });
});

describe("quietKeeps", () => {
  it("keeps BLOCKER lines and could-not-run notes only", () => {
    expect(quietKeeps({ kind: "blocker", text: "" })).toBe(true);
    expect(quietKeeps({ kind: "note", couldNotRun: true, text: "" })).toBe(true);
    expect(quietKeeps({ kind: "note", couldNotRun: false, text: "" })).toBe(false);
    expect(quietKeeps({ kind: "polish", text: "" })).toBe(false);
    expect(quietKeeps({ kind: "ok", text: "" })).toBe(false);
    expect(quietKeeps({ kind: "stage", text: "" })).toBe(false);
  });

  it("marks a guarded check that threw as could not run", () => {
    const lines: { kind: string; couldNotRun?: boolean }[] = [];
    const rep = makeReport((l: { kind: string; couldNotRun?: boolean }) => lines.push(l));
    rep.setContext({ size: "390x844", stage: "seal" });
    rep.add("note", "S22", "could not run: locator.click: Timeout 30000ms exceeded.");
    rep.add("note", "walk", "not on this build: no QA letter");
    expect(lines.map((l) => l.couldNotRun)).toEqual([true, false]);
  });
});

describe("baselineName", () => {
  const key = "0123456789abcdef0123456789abcdef01234567";

  it("is the key when the check scripts are main's", () => {
    expect(baselineName({ key, scripts: ["a", "b"], mainScripts: ["a", "b"] })).toBe(`${key}.json`);
  });

  it("carries a script hash when a check script differs or is new", () => {
    const changed = baselineName({ key, scripts: ["a", "c"], mainScripts: ["a", "b"] });
    expect(changed).toMatch(new RegExp(`^${key}-script-[0-9a-f]{12}\\.json$`));
    expect(baselineName({ key, scripts: ["a", "b"], mainScripts: ["a", null] })).not.toBe(`${key}.json`);
    expect(baselineName({ key, scripts: ["a", "c"], mainScripts: ["x", "y"] })).toBe(changed);
  });

  it("rejects something that is not a cache key", () => {
    expect(() => baselineName({ key: "main", scripts: [], mainScripts: [] })).toThrow(/not a cache key/);
  });
});

describe("the layout gate without the persona letters (issue #39)", () => {
  const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");

  for (const file of ["layout-gate.mjs", "layout-baseline.mjs", "layout-check.mjs"]) {
    it(`tools/qa/${file} never runs seal-personas`, () => {
      expect(read(`../../tools/qa/${file}`)).not.toContain("seal-personas");
    });
  }

  it("seals QA letters into a baseline database the helper accepts", () => {
    expect(assertQaDatabaseUrl(`postgres://u:p@db.example.invalid:5432/${BASELINE_DB}`)).toBe(BASELINE_DB);
    expect(read("../../tools/qa/layout-baseline.mjs")).toContain('"--seed-letters"');
  });

  it("walks no persona letter and no /demo page", () => {
    const source = read("../../tools/qa/layout-check.mjs");
    expect(source).not.toMatch(/PERSONAS\b|PERSONA_PATH|\/demo/);
    expect(source).toContain('group === "opening"');
  });
});
