// The test-only legacy insert must stay out of the running app: no file under
// `src/app` or `src/lib` may import it, so formats 1 and 2 can be stored only
// by tests and the QA seeding script, never through a route.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const ROOTS = ["src/app", "src/lib", "src/components"];

/** Every source file under `dir`, recursively. */
function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      out.push(...sourceFiles(path));
    } else if (/\.(ts|tsx|js|mjs)$/.test(entry)) {
      out.push(path);
    }
  }
  return out;
}

describe("legacy-letters.ts", () => {
  it("is imported by no app, lib or component file", () => {
    const importers = ROOTS.flatMap(sourceFiles).filter((file) =>
      readFileSync(file, "utf8").includes("legacy-letters"),
    );
    expect(importers).toEqual([]);
  });
});
