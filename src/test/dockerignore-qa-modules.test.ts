// `next build` in the Docker image type-checks every file under tsconfig's
// include, so every tools/qa module a test under src/ imports, directly or
// through other tools/qa modules, must be un-ignored in `.dockerignore`.
// Otherwise the `Build image` step fails with a missing module.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
const QA_DIR = join(ROOT, "tools", "qa");

// Static `import ... from "x"`, `export ... from "x"`, bare `import "x"` and dynamic `import("x")`.
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;

function specifiers(source: string): string[] {
  return [...source.matchAll(SPECIFIER)].map((m) => m[1]);
}

function testFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...testFiles(path));
    else if (/\.test\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

function isQaModule(path: string): boolean {
  return dirname(path) === QA_DIR && path.endsWith(".mjs");
}

function reachedQaModules(): Set<string> {
  const reached = new Set<string>();
  const queue: string[] = [];
  for (const file of testFiles(join(ROOT, "src"))) {
    for (const spec of specifiers(readFileSync(file, "utf8"))) {
      if (!spec.startsWith(".")) continue;
      const target = resolve(dirname(file), spec);
      if (isQaModule(target)) queue.push(target);
    }
  }
  while (queue.length > 0) {
    const mod = queue.pop()!;
    if (reached.has(mod)) continue;
    reached.add(mod);
    if (!existsSync(mod)) continue;
    for (const spec of specifiers(readFileSync(mod, "utf8"))) {
      if (!spec.startsWith(".")) continue;
      const target = resolve(dirname(mod), spec);
      if (isQaModule(target)) queue.push(target);
    }
  }
  return reached;
}

function unignoredQaModules(): Set<string> {
  const lines = readFileSync(join(ROOT, ".dockerignore"), "utf8").split(/\r?\n/).map((l) => l.trim());
  return new Set(
    lines.filter((l) => /^!tools\/qa\/[^/*]+\.mjs$/.test(l)).map((l) => l.slice(1)),
  );
}

const toRepoPath = (abs: string) => relative(ROOT, abs).split(sep).join("/");

describe(".dockerignore keeps every tools/qa module src/ tests reach", () => {
  const reached = [...reachedQaModules()].map(toRepoPath).sort();
  const unignored = unignoredQaModules();

  it("finds the tools/qa modules tests import", () => {
    expect(reached).toContain("tools/qa/product-walk.mjs");
    expect(reached).toContain("tools/qa/qa-letters.mjs");
  });

  it("each reached module exists", () => {
    for (const path of reached) expect(existsSync(join(ROOT, path)), path).toBe(true);
  });

  it("un-ignores each reached module", () => {
    const missing = reached.filter((path) => !unignored.has(path));
    expect(missing).toEqual([]);
  });

  it("follows relative imports between tools/qa modules", () => {
    // product-walk.mjs imports layout-screens-22.mjs; the walk must reach it.
    expect(reached).toContain("tools/qa/layout-screens-22.mjs");
  });
});
