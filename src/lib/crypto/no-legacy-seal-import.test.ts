// Issue #143 (spec 22 task 27, R13.1): new letters are sealed in format 3 only.
// Format 1 and 2 sealing lives in the test-only helper
// src/lib/crypto/testing/seal-legacy.ts, and this guard keeps it out of
// production code, the same way no-fake-import.test.ts guards the fake
// authenticator.
//
// It scans the real contents of every .ts/.tsx file under src/ (no hard-coded
// file list). A file that is not a test fails the test if it imports,
// re-exports or dynamically loads the helper. Test files are *.test.*,
// *.spec.* and *.test-data.*, plus anything under src/lib/crypto/testing/ and
// src/test/. Relative and "@/" specifiers are resolved to a file on disk, so an
// import through a different relative path is still caught.
//
// It also checks that the shared seal core `sealChecked` is named only in
// seal.ts and the helper, so nothing reaches format 1 and 2 sealing around it.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
// src/ root: this file is src/lib/crypto/no-legacy-seal-import.test.ts.
const srcRoot = resolve(here, "..", "..");
const legacyFile = resolve(here, "testing", "seal-legacy.ts");
const sealFile = resolve(here, "seal.ts");
const thisFile = fileURLToPath(import.meta.url);
const testOnlyRoots = [resolve(here, "testing"), resolve(srcRoot, "test")];

const EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "__fixtures__") continue;
      out.push(...collectSourceFiles(full));
      continue;
    }
    if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

function isUnder(candidate: string, root: string): boolean {
  return candidate === root || candidate.startsWith(root + "/");
}

function isTestOnly(file: string): boolean {
  return (
    /\.(test|spec|test-data)\.tsx?$/.test(file) ||
    testOnlyRoots.some((root) => isUnder(file, root))
  );
}

/** Every module specifier the source names: static, re-export, dynamic import, require. */
function extractSpecifiers(source: string): string[] {
  const specs: string[] = [];
  const patterns: RegExp[] = [
    /(?:import|export)[\s\S]*?from\s*["']([^"']+)["']/g,
    /import\s*["']([^"']+)["']/g,
    /import\s*\(\s*["']([^"']+)["']\s*\)/g,
    /require\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(source)) !== null) specs.push(m[1]);
  }
  return specs;
}

/** The file a first-party specifier points at, or null for packages and unresolved paths. */
function resolveToFile(spec: string, fromFile: string): string | null {
  let base: string;
  if (spec.startsWith(".")) base = resolve(dirname(fromFile), spec);
  else if (spec.startsWith("@/")) base = resolve(srcRoot, spec.slice(2));
  else return null;

  if (existsSync(base) && statSync(base).isFile()) return base;
  for (const ext of EXTS) {
    const candidate = base + ext;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  if (existsSync(base) && statSync(base).isDirectory()) {
    for (const ext of EXTS) {
      const candidate = join(base, "index" + ext);
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    }
  }
  return null;
}

const allFiles = collectSourceFiles(srcRoot);
const productionFiles = allFiles.filter((f) => !isTestOnly(f));

/** "file imports \"spec\"" for every edge from the given files to the helper. */
function findLegacyImports(files: string[]): string[] {
  const violations: string[] = [];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    for (const spec of extractSpecifiers(source)) {
      // A specifier that names the helper is a violation even if it does not
      // resolve on disk, so an unresolvable path cannot slip past.
      const namesLegacy = /(^|\/)testing\/seal-legacy(\.[cm]?[jt]sx?)?$/.test(spec);
      if (namesLegacy || resolveToFile(spec, file) === legacyFile) {
        violations.push(`${file.slice(srcRoot.length + 1)} imports "${spec}"`);
      }
    }
  }
  return violations;
}

describe("issue #143: format 1 and 2 sealing is reachable only from tests", () => {
  it("found the helper and a real set of production source files to scan", () => {
    expect(existsSync(legacyFile)).toBe(true);
    expect(productionFiles.length).toBeGreaterThan(0);
    expect(productionFiles).toContain(sealFile);
    expect(productionFiles).toContain(
      resolve(srcRoot, "components", "live", "seal-runner.ts"),
    );
    expect(productionFiles).not.toContain(legacyFile);
  });

  it("no production file imports crypto/testing/seal-legacy", () => {
    expect(findLegacyImports(productionFiles)).toEqual([]);
  });

  it("the scan catches an import of the helper", () => {
    // The detector flags a real importer (a test file that imports the
    // helper), so a clean scan above is not vacuous.
    const importer = resolve(here, "seal.test.ts");
    expect(findLegacyImports([importer])).not.toEqual([]);
  });

  it("the public crypto barrel does not re-export the helper", () => {
    const barrel = resolve(here, "index.ts");
    expect(readFileSync(barrel, "utf8")).not.toMatch(/testing\//);
    expect(findLegacyImports([barrel])).toEqual([]);
  });

  it("the shared seal core is named only in seal.ts and the helper", () => {
    const allowed = new Set([sealFile, legacyFile, thisFile]);
    const naming = allFiles
      .filter((f) => !allowed.has(f))
      .filter((f) => /\bsealChecked\b/.test(readFileSync(f, "utf8")))
      .map((f) => f.slice(srcRoot.length + 1));
    expect(naming).toEqual([]);
  });
});
