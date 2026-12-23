// Guards the layout gate baseline and the pinned Sample_Candidate (spec 18,
// Requirement 11 and the Live_Walk pin in tools/qa/layout-check.mjs).
//
// No date or sample literal is written in this file. The current opening date
// is read from content/personas/personas.json, the pinned seed from
// tools/qa/layout-check.mjs, and the candidates from content/personas/letters/samples.json.
// Retired dates are matched by shape ("Opens {day} {month} {year}"), so this file
// never names one.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  pickSamples,
  type PickQuestion,
} from "../components/reveal/sample-pick";
import { BLOCKERS_FORMAT, readBlockersFile } from "../../tools/qa/layout-scope.mjs";

const REPO_ROOT = resolve(__dirname, "../..");
const BASELINE_PATH = resolve(REPO_ROOT, "tools/qa/layout-gate-baseline.json");
const SAMPLES_PATH = resolve(
  REPO_ROOT,
  "content/personas/letters/samples.json",
);
const PERSONAS_PATH = resolve(REPO_ROOT, "content/personas/personas.json");
const LAYOUT_CHECK_PATH = resolve(REPO_ROOT, "tools/qa/layout-check.mjs");

/** Files that hold walk expectations or baseline rows and must not hold a sample value. */
const SAMPLE_FREE_FILES = [
  "tools/qa/layout-gate-baseline.json",
  "src/test/integration/live-walk.test.ts",
  "src/test/integration/live-walk-helpers.ts",
  "src/test/integration/live-walk-helpers.test.ts",
];

type Baseline = { blockers: { check: string; stage: string; detail: string }[] };
type Samples = Record<string, Record<string, string[]>>;

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

/** The opening date as the envelope writes it, in UTC, in en-GB day-date form. */
function formatOpeningDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** The seed the layout check pins for the sample pick (SAMPLE_SEED in layout-check.mjs). */
function pinnedSampleSeed(): number {
  const source = readFileSync(LAYOUT_CHECK_PATH, "utf8");
  const match = /^const SAMPLE_SEED = (\d+);$/m.exec(source);
  if (!match)
    throw new Error("SAMPLE_SEED is not declared in tools/qa/layout-check.mjs");
  return Number(match[1]);
}

const DATE_IN_OPENS = /Opens (\d{1,2} [A-Za-z]+ \d{4})/g;

describe("layout gate baseline GO1 rows", () => {
  const baseline = readJson<Baseline>(BASELINE_PATH);
  const go1Rows = baseline.blockers.filter((row) => row.check === "GO1");
  const personas = readJson<{ personas: { opens_at: string }[] }>(
    PERSONAS_PATH,
  ).personas;
  const currentOpening = formatOpeningDate(personas[0].opens_at);

  it("reads the current opening date from the persona list", () => {
    expect(personas.length).toBeGreaterThan(0);
    for (const persona of personas) {
      expect(formatOpeningDate(persona.opens_at)).toBe(currentOpening);
    }
  });

  // Issue #39: the gate opens fresh QA letters, not the persona letters. A QA
  // letter's opening date moves with each run, so no GO1 row may name one, and
  // no row may come from a persona walk.
  it("has no GO1 row naming an opening date or a persona", () => {
    const opens = new RegExp(DATE_IN_OPENS.source);
    expect(go1Rows.filter((row) => opens.test(row.detail))).toEqual([]);
    const rows = readJson<{ blockers: { persona: string }[] }>(BASELINE_PATH).blockers;
    expect(rows.filter((row) => ["us-maya", "eu-tomas", "us-priya"].includes(row.persona))).toEqual([]);
  });

  it("holds no GO1 row with any other opening date", () => {
    const stale: string[] = [];
    for (const row of go1Rows) {
      for (const match of row.detail.matchAll(DATE_IN_OPENS)) {
        if (match[1] !== currentOpening) stale.push(row.detail);
      }
    }
    expect(stale).toEqual([]);
  });
});

// Issue #39: the baseline lists only real layout debt, not rows the check
// itself caused on the real flows.
describe("layout gate baseline holds only layout debt", () => {
  const rows = readJson<Baseline>(BASELINE_PATH).blockers;

  // Issue #16: the blockers file format carries the project's own name.
  it("uses the efterhand blockers format, which the gate reads", () => {
    const data = readJson<{ format: string }>(BASELINE_PATH);
    expect(data.format).toBe("efterhand-layout-blockers/1");
    expect(data.format).toBe(BLOCKERS_FORMAT);
    expect(() => readBlockersFile(data)).not.toThrow();
    expect(() => readBlockersFile({ ...data, format: "revenant-layout-blockers/1" })).toThrow(/efterhand-layout-blockers\/1/);
  });

  it("has no 'walk' row (a walk that could not finish)", () => {
    expect(rows.filter((row) => row.check === "walk")).toEqual([]);
  });

  it("has no GO1 row for a page that draws no Ghost", () => {
    expect(rows.filter((row) => row.check === "GO1" && /no \[data-ghost-box\] rect/.test(row.detail))).toEqual([]);
  });

  it("has no SF1 or UQ1 row from the Keep step's own markup", () => {
    expect(rows.filter((row) => row.check === "SF1" && /no \[data-seal-step\] or \[data-live-wait\]/.test(row.detail))).toEqual([]);
    expect(rows.filter((row) => row.check === "UQ1" && /2 visible wax seals/.test(row.detail))).toEqual([]);
  });

  it("has no S20.w row for the end-card heading a real letter does not have", () => {
    expect(rows.filter((row) => /no end-card heading/.test(row.detail))).toEqual([]);
  });

  // "Skip to the receipts" focuses the author's questions first. A row there may only be about
  // where that heading lands, never that some other heading has the focus.
  it("has no N1 row that looked for focus on the wrong heading", () => {
    expect(rows.filter((row) => row.check === "N1" && /focused=(false|true\/false)/.test(row.detail))).toEqual([]);
  });

  it("has no seal row under the opening stage name 'fastest path'", () => {
    expect(rows.filter((row) => row.stage === "fastest path")).toEqual([]);
  });
});

describe("pinned Sample_Candidate", () => {
  const samples = readJson<Samples>(SAMPLES_PATH);
  const seed = pinnedSampleSeed();

  it("is pinned to seed 1", () => {
    expect(seed).toBe(1);
  });

  it("picks one of the four candidates for every persona figure at the pinned seed", () => {
    for (const [personaKey, byMetric] of Object.entries(samples)) {
      const metricIds = Object.keys(byMetric);
      const questions = metricIds.map((metricId) => ({
        id: `q-${personaKey}-${metricId}`,
        answer_type: "number",
        metric_id: metricId,
      })) as unknown as PickQuestion[];

      const picked = pickSamples(byMetric, questions, seed);

      for (const metricId of metricIds) {
        const candidates = byMetric[metricId];
        expect(candidates, `${personaKey} ${metricId}`).toHaveLength(4);
        const value = picked[`q-${personaKey}-${metricId}`];
        expect(candidates, `${personaKey} ${metricId}`).toContain(value);
      }
    }
  });
});

describe("sample values stay out of tests and baseline", () => {
  const samples = readJson<Samples>(SAMPLES_PATH);
  const values = [
    ...new Set(
      Object.values(samples).flatMap((byMetric) =>
        Object.values(byMetric).flat(),
      ),
    ),
  ];

  it.each(SAMPLE_FREE_FILES)("%s holds no quoted sample value", (file) => {
    const text = readFileSync(resolve(REPO_ROOT, file), "utf8");
    const found = values.filter((value) =>
      ['"', "'", "`"].some((quote) =>
        text.includes(`${quote}${value}${quote}`),
      ),
    );
    expect(found).toEqual([]);
  });
});
