// Guard: the letter store holds only real letters (issue 41).
//
// Scans every non-test `.ts` file in src/lib/letter-store and fails on the
// whole words "demo", "persona", "live" or "simulated", in any case. A whole-word
// match means names such as "deliver" or "alive" do not trip it.
//
// One exception: a comment line that explains a removal (it contains "removed"
// or "removal") may name what was removed.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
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

const sourceFiles = readdirSync(here)
  .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
  .sort();

describe("forbiddenLines", () => {
  it("matches the words in any case", () => {
    expect(forbiddenLines("const x = Demo;")).toHaveLength(1);
    expect(forbiddenLines("a PERSONA letter")).toHaveLength(1);
    expect(forbiddenLines("the live route")).toHaveLength(1);
    expect(forbiddenLines("a Simulated passkey")).toHaveLength(1);
  });

  it("matches whole words only", () => {
    expect(forbiddenLines("deliver alive demolish personal livestock")).toEqual([]);
    expect(forbiddenLines("demoLetters demo_letters")).toEqual([]);
  });

  it("allows a comment line that explains a removal", () => {
    expect(forbiddenLines("// The demo store was removed (issue 41).")).toEqual([]);
    expect(forbiddenLines(" * persona removal, see issue 41")).toEqual([]);
  });

  it("still flags code or a comment that does not explain a removal", () => {
    expect(forbiddenLines('const kind = "demo"; // removed')).toHaveLength(1);
    expect(forbiddenLines("// a demo letter")).toHaveLength(1);
  });
});

describe("src/lib/letter-store names no removed letter kinds", () => {
  it("scans a non-empty set of files", () => {
    expect(sourceFiles.length).toBeGreaterThan(0);
  });

  for (const name of sourceFiles) {
    it(`${name} has no demo, persona, live or simulated words`, () => {
      const text = readFileSync(join(here, name), "utf8");
      expect(forbiddenLines(text)).toEqual([]);
    });
  }
});
