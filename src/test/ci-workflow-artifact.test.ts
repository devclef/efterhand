import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { buildGateArgs } from "../../tools/qa/layout-gate.mjs";

/**
 * Guard for the layout-gate artifact upload in .github/workflows/ci.yml
 * (issue #46). Read as text: the repo has no YAML parser dependency.
 */

const text = readFileSync(resolve(__dirname, "../../.github/workflows/ci.yml"), "utf8");

/** The text of one top-level job, from its `  name:` line to the next job. */
function job(name: string): string {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l === `  ${name}:`);
  if (start < 0) throw new Error(`no job ${name}`);
  let end = lines.findIndex((l, i) => i > start && /^ {2}[\w-]+:\s*$/.test(l));
  if (end < 0) end = lines.length;
  return lines.slice(start, end).join("\n");
}

/** Splits a job's steps on the `      - ` lines. */
function steps(jobText: string): string[] {
  const after = jobText.split(/^ {4}steps:\s*$/m)[1] ?? "";
  return after.split(/^ {6}- /m).slice(1);
}

const shotsFolder = (): string => {
  const args: string[] = buildGateArgs({}, { baseline: null });
  const i = args.indexOf("--shots");
  expect(i).toBeGreaterThanOrEqual(0);
  return basename(args[i + 1]);
};

describe("ci.yml checks job", () => {
  const checks = job("checks");
  const list = steps(checks);
  const checkIndex = list.findIndex((s) => /^\s*run: bash scripts\/check\.sh\s*$/m.test(s));

  it("still runs bash scripts/check.sh with a 20-minute timeout", () => {
    expect(checkIndex).toBeGreaterThanOrEqual(0);
    expect(checks).toMatch(/^ {4}timeout-minutes: 20\s*$/m);
  });

  it("uploads the layout-gate folder on failure, after check.sh, for 7 days", () => {
    const folder = shotsFolder();
    expect(folder).toBe("revenant-layout-gate");
    const upload = list.findIndex((s) =>
      /uses: actions\/upload-artifact@[0-9a-f]{40} # v\d/.test(s),
    );
    expect(upload).toBeGreaterThan(checkIndex);
    const step = list[upload];
    expect(step).toMatch(/^\s*if: failure\(\)\s*$/m);
    expect(step).toMatch(/^\s*retention-days: 7\s*$/m);
    const path = step.match(/^\s*path: (\S+)\s*$/m)?.[1] ?? "";
    expect(basename(path)).toBe(folder);
  });
});

describe("ci.yml actions", () => {
  it("pins every uses: line to a 40-character SHA with a # v comment", () => {
    const uses = text.split("\n").filter((l) => /^\s*(- )?uses:/.test(l));
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) {
      expect(line).toMatch(/uses: [\w.-]+\/[\w.\/-]+@[0-9a-f]{40} # v\d/);
    }
  });
});
