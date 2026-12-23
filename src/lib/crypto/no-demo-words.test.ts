// Guard: the crypto library seals and opens only real letters (issue 41).
//
// Scans every non-test `.ts` file in src/lib/crypto, including subfolders, and
// fails on the whole words "demo", "persona", "live" or "simulated", in any
// case. A whole-word match means names such as "deliver" or "alive" do not
// trip it. Test files (`*.test.ts`) and test data (`*.test-data.ts`) are not
// scanned.
//
// One exception, the same as the letter-store scan: a comment line that
// explains a removal (it contains "removed" or "removal") may name what was
// removed.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));

const FORBIDDEN = /\b(demo|persona|live|simulated)\b/i;
const COMMENT_LINE = /^\s*(\/\/|\/\*|\*)/;
const EXPLAINS_REMOVAL = /\b(removed|removal)\b/i;

/** The lines of `text` with a forbidden word, except comment lines that explain a removal. */
function forbiddenLines(text: string): string[] {
  return text
    .split("\n")
    .filter((line) => FORBIDDEN.test(line))
    .filter((line) => !(COMMENT_LINE.test(line) && EXPLAINS_REMOVAL.test(line)));
}

function isTestFile(name: string): boolean {
  return name.endsWith(".test.ts") || name.endsWith(".test-data.ts");
}

function sourceFilesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFilesUnder(path));
    else if (name.endsWith(".ts") && !isTestFile(name)) out.push(path);
  }
  return out.sort();
}

const sourceFiles = sourceFilesUnder(here);

describe("forbiddenLines", () => {
  it("matches the words in any case", () => {
    expect(forbiddenLines("const x = Demo;")).toHaveLength(1);
    expect(forbiddenLines("a PERSONA letter")).toHaveLength(1);
    expect(forbiddenLines("the live route")).toHaveLength(1);
    expect(forbiddenLines("a Simulated passkey")).toHaveLength(1);
  });

  it("matches whole words only", () => {
    expect(forbiddenLines("deliver alive demolish personal livestock")).toEqual([]);
    expect(forbiddenLines("demoKey demo_key")).toEqual([]);
  });

  it("allows a comment line that explains a removal", () => {
    expect(forbiddenLines("// The demo key was removed (issue 41).")).toEqual([]);
    expect(forbiddenLines(" * simulated port removal, see issue 41")).toEqual([]);
  });

  it("still flags code or a comment that does not explain a removal", () => {
    expect(forbiddenLines('const kind = "demo"; // removed')).toHaveLength(1);
    expect(forbiddenLines("// a simulated passkey")).toHaveLength(1);
  });
});

describe("src/lib/crypto names no removed letter kinds", () => {
  it("scans a non-empty set of files, including the barrel", () => {
    expect(sourceFiles.length).toBeGreaterThan(0);
    expect(sourceFiles).toContain(join(here, "index.ts"));
  });

  it("does not scan test files or test data", () => {
    expect(sourceFiles.filter((path) => isTestFile(path))).toEqual([]);
  });

  it("the removed modules are absent", () => {
    for (const name of ["demo-key.ts", "simulated-port.ts"]) {
      expect(existsSync(join(here, name)), name).toBe(false);
    }
  });

  for (const path of sourceFiles) {
    const name = relative(here, path);
    it(`${name} has no demo, persona, live or simulated words`, () => {
      expect(forbiddenLines(readFileSync(path, "utf8"))).toEqual([]);
    });
  }
});
