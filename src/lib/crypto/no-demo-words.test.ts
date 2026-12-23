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
//
// One temporary allowlist entry: the named export PUBLIC_DEMO_BACKUP_KEY, only
// in recall-fixture-shim.ts and its re-export in index.ts. It exists only while
// src/lib/recall/fixtures.test-data.ts still imports it, and is removed with
// that import. Every other file may not use the name at all.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { parseBackupKey } from "./backup-key";
import { PUBLIC_DEMO_BACKUP_KEY } from "./recall-fixture-shim";

const here = dirname(fileURLToPath(import.meta.url));

const FORBIDDEN = /\b(demo|persona|live|simulated)\b/i;
const COMMENT_LINE = /^\s*(\/\/|\/\*|\*)/;
const EXPLAINS_REMOVAL = /\b(removed|removal)\b/i;

// The temporary shim name, and the only files that may use it (see above).
const SHIM_NAME = "PUBLIC_DEMO_BACKUP_KEY";
const SHIM_FILES = new Set(["recall-fixture-shim.ts", "index.ts"]);

/**
 * The lines of `text` (from `name`, relative to src/lib/crypto) with a forbidden
 * word or the shim name, except comment lines that explain a removal. Only in
 * the shim files is the exact shim name ignored; any other word still counts.
 */
function forbiddenLines(text: string, name = ""): string[] {
  const allowShim = SHIM_FILES.has(name);
  return text
    .split("\n")
    .filter((line) => {
      const rest = allowShim ? line.split(SHIM_NAME).join("") : line;
      return FORBIDDEN.test(rest) || rest.includes(SHIM_NAME);
    })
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

describe("the temporary shim allowlist is narrow", () => {
  const shimLine = 'export const PUBLIC_DEMO_BACKUP_KEY = "x";';
  const reexport = 'export { PUBLIC_DEMO_BACKUP_KEY } from "./recall-fixture-shim";';

  it("allows the shim name in the shim file and the barrel", () => {
    expect(forbiddenLines(shimLine, "recall-fixture-shim.ts")).toEqual([]);
    expect(forbiddenLines(reexport, "index.ts")).toEqual([]);
  });

  it("flags the shim name in any other file", () => {
    expect(forbiddenLines(shimLine, "seal.ts")).toHaveLength(1);
    expect(forbiddenLines(reexport, "open.ts")).toHaveLength(1);
    expect(forbiddenLines(reexport, "testing/index.ts")).toHaveLength(1);
  });

  it("still flags any other demo word, even in the shim files", () => {
    expect(forbiddenLines('const kind = "demo";', "recall-fixture-shim.ts")).toHaveLength(1);
    expect(forbiddenLines("// a demo letter", "index.ts")).toHaveLength(1);
    expect(forbiddenLines('const DEMO = "demo"; // ' + SHIM_NAME, "index.ts")).toHaveLength(1);
  });

  it("the shim value is a valid backup key", () => {
    expect(parseBackupKey(PUBLIC_DEMO_BACKUP_KEY).ok).toBe(true);
  });

  it("only the shim file and the barrel name it in src/lib/crypto", () => {
    const users = sourceFiles
      .filter((path) => readFileSync(path, "utf8").includes(SHIM_NAME))
      .map((path) => relative(here, path))
      .sort();
    expect(users).toEqual(["index.ts", "recall-fixture-shim.ts"]);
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
      expect(forbiddenLines(readFileSync(path, "utf8"), name)).toEqual([]);
    });
  }
});
