// Guard: the persona sealing script is gone (issue 41).
//
// package.json must not build or run seal-personas, and none of its source
// files may be left in scripts/. Issue 42 removed the build placeholder that
// wrote dist/seal-personas.mjs for the image.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

interface PackageJson {
  scripts?: Record<string, string>;
}

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as PackageJson;
const scripts = pkg.scripts ?? {};

describe("package.json does not name seal-personas", () => {
  it("has a build script to check", () => {
    expect(typeof scripts.build).toBe("string");
  });

  it("the build script does not build or run seal-personas (issue 42)", () => {
    const steps = (scripts.build ?? "").split(" && ");
    expect(steps).toEqual([
      "next build",
      "node scripts/fetch-figures.build.mjs",
      "node scripts/jobs/sweep-drafts.build.mjs",
    ]);
  });

  it("no other script is named seal-personas or runs it", () => {
    const hits = Object.entries(scripts).filter(
      ([name, command]) =>
        name.includes("seal-personas") || command.includes("seal-personas"),
    );
    expect(hits).toEqual([]);
  });
});

describe("the persona sealing script's files are gone", () => {
  for (const name of [
    "seal-personas.ts",
    "seal-personas-core.ts",
    "seal-personas-store.ts",
    "seal-personas-texts.d.ts",
    "seal-personas.build.mjs",
  ]) {
    it(`scripts/${name} is absent`, () => {
      expect(existsSync(join(ROOT, "scripts", name))).toBe(false);
    });
  }
});
