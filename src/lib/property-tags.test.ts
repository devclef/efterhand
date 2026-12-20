import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Every property test names the spec and property it checks, in a comment:
//   // Feature: <spec folder>, Property <N>: <title as in design.md>
// This guard reads each .kiro/specs/<spec>/design.md, collects its property
// headings, and checks every *.property.test.* file against them.

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SPECS_DIR = join(ROOT, ".kiro", "specs");
const SRC_DIR = join(ROOT, "src");

/**
 * Property test files that may skip the tag check. Each entry gives the
 * reason. Keep this list as short as the evidence allows.
 */
const EXEMPT: Record<string, string> = {
  "src/components/reveal/FiguresThenNow.now-outcome.property.test.tsx":
    "Tags issue #339 requirement X3 (sealed figure plus one now outcome). No design.md numbers a property with this content.",
};

const BUG_CONDITION_PREFIX = "Bug Condition - ";

/** Maps spec folder -> property number -> set of normalised titles. */
type DesignProperties = Map<string, Map<number, Set<string>>>;

/**
 * Reduces a title to the text a tag must carry: single spaces, no trailing
 * full stop, no trailing annotation such as "(fast-check)", and no
 * "Bug Condition - " prefix.
 */
function normaliseTitle(title: string): string {
  const trimmed = title
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\.$/, "")
    .replace(/\s*\([^()]*\)$/, "");
  return trimmed.startsWith(BUG_CONDITION_PREFIX)
    ? trimmed.slice(BUG_CONDITION_PREFIX.length)
    : trimmed;
}

function readDesignProperties(): DesignProperties {
  const specs: DesignProperties = new Map();
  for (const spec of readdirSync(SPECS_DIR)) {
    const design = join(SPECS_DIR, spec, "design.md");
    if (!existsSync(design)) continue;
    const properties = new Map<number, Set<string>>();
    const headings = [
      /^#{2,4}\s+Property\s+(\d+):\s+(.+?)\s*$/,
      /^Property\s+(\d+):\s+(.+?)\s*$/,
    ];
    for (const line of readFileSync(design, "utf8").split("\n")) {
      for (const heading of headings) {
        const match = line.match(heading);
        if (!match) continue;
        const number = Number(match[1]);
        const titles = properties.get(number) ?? new Set<string>();
        titles.add(normaliseTitle(match[2]));
        properties.set(number, titles);
      }
    }
    specs.set(spec, properties);
  }
  return specs;
}

function listPropertyTestFiles(dir: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      files.push(...listPropertyTestFiles(path));
    } else if (/\.property\.test\.(ts|tsx)$/.test(name)) {
      files.push(path);
    }
  }
  return files.sort();
}

type TagProblem = { line: number; text: string; reason: string };

/**
 * Checks every Feature line in one file. Returns the number of valid
 * property tags and the problems found in the tags that name a property.
 */
function checkFile(
  file: string,
  specs: DesignProperties,
): { valid: number; problems: TagProblem[] } {
  return checkLines(readFileSync(file, "utf8").split("\n"), specs);
}

function checkLines(
  lines: string[],
  specs: DesignProperties,
): { valid: number; problems: TagProblem[] } {
  let valid = 0;
  const problems: TagProblem[] = [];
  lines.forEach((text, index) => {
    const feature = text.match(/Feature:\s*(.+?)\s*$/);
    if (!feature) return;
    const body = feature[1];
    const spec = body.split(/[,\s]/)[0];
    const rest = body.slice(spec.length).replace(/^,\s*/, "");
    if (!/Property\s+\d/.test(rest)) return; // spec-only tag, or prose
    const line = index + 1;

    const property = rest.match(/^Property\s+(\d+):\s+(.+?)\.?\s*$/);
    if (!property) {
      problems.push({ line, text: body, reason: "not in the form 'Property N: <title>'" });
      return;
    }
    const properties = specs.get(spec);
    if (!properties) {
      problems.push({ line, text: body, reason: `no spec folder '${spec}' in .kiro/specs` });
      return;
    }
    const number = Number(property[1]);
    const titles = properties.get(number);
    if (!titles) {
      problems.push({ line, text: body, reason: `${spec} design.md has no Property ${number}` });
      return;
    }
    if (!titles.has(normaliseTitle(property[2]))) {
      problems.push({ line, text: body, reason: `title does not match Property ${number} in ${spec} design.md` });
      return;
    }
    valid += 1;
  });
  return { valid, problems };
}

describe("Property_Tags on property tests", () => {
  const specs = readDesignProperties();
  const files = listPropertyTestFiles(SRC_DIR);

  it("finds the design properties and the property tests", () => {
    expect(specs.size).toBeGreaterThan(0);
    expect(files.length).toBeGreaterThan(0);
  });

  it("every *.property.test.* file has at least one valid Property_Tag", () => {
    const untagged = files
      .map((file) => relative(ROOT, file))
      .filter((rel) => !(rel in EXEMPT))
      .filter((rel) => checkFile(join(ROOT, rel), specs).valid === 0);
    expect(untagged).toEqual([]);
  });

  it("every Property_Tag names a spec, property number and title that exist in design.md", () => {
    const bad: string[] = [];
    for (const file of files) {
      const rel = relative(ROOT, file);
      if (rel in EXEMPT) continue;
      for (const problem of checkFile(file, specs).problems) {
        bad.push(`${rel}:${problem.line} ${problem.text} (${problem.reason})`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("every exemption names a real property test file and gives a reason", () => {
    for (const [rel, reason] of Object.entries(EXEMPT)) {
      expect(existsSync(join(ROOT, rel)), rel).toBe(true);
      expect(reason.trim().length, rel).toBeGreaterThan(0);
    }
  });
});

describe("the guard rejects tags that name something design.md does not have", () => {
  const specs: DesignProperties = new Map([
    ["01-skeleton", new Map([[1, new Set(["Health route answers"])]])],
  ]);

  it("accepts a tag that names an existing spec, number and title", () => {
    const result = checkLines(
      ["// Feature: 01-skeleton, Property 1: Health route answers"],
      specs,
    );
    expect(result.valid).toBe(1);
    expect(result.problems).toEqual([]);
  });

  it("fails a tag that names a spec folder that does not exist", () => {
    const result = checkLines(
      ["// Feature: 99-missing, Property 1: Health route answers"],
      specs,
    );
    expect(result.valid).toBe(0);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0].reason).toMatch(/no spec folder '99-missing'/);
  });

  it("fails a tag that names a property number the spec does not have", () => {
    const result = checkLines(
      ["// Feature: 01-skeleton, Property 9: Health route answers"],
      specs,
    );
    expect(result.valid).toBe(0);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0].reason).toMatch(/has no Property 9/);
  });

  it("fails a tag whose title does not match the design.md property", () => {
    const result = checkLines(
      ["// Feature: 01-skeleton, Property 1: Some other title"],
      specs,
    );
    expect(result.valid).toBe(0);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0].reason).toMatch(/title does not match Property 1/);
  });
});
