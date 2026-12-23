// Guard: the persona sealing script is gone (issue 41).
//
// package.json must not build or run seal-personas, and none of its source
// files may be left in scripts/. The one exception is the build placeholder
// described below, which issue 42 removes.

import { spawnSync } from "node:child_process";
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

// Until issue 42 removes the Dockerfile's COPY of dist/seal-personas.mjs,
// the build script writes a placeholder at that path so the image still
// builds. This is the only mention of seal-personas allowed in package.json.
// The placeholder imports nothing and seals nothing. It prints that persona
// sealing was removed and exits 0, because the chart's migrate init container
// still runs it by default and a non-zero exit would stop the web pod from
// starting. Issue 42 removes the placeholder step and this exception with it.
const PLACEHOLDER_STEP =
  "node -e \"const fs=require('fs');fs.mkdirSync('dist',{recursive:true});" +
  "fs.writeFileSync('dist/seal-personas.mjs','console.error(\\'Persona sealing was removed from Efterhand. " +
  "This script seals nothing.\\');\\nprocess.exit(0);\\n')\"";

/** The JavaScript source the placeholder step writes, as it will be on disk. */
function placeholderSource(): string {
  const match = /writeFileSync\('dist\/seal-personas\.mjs','(.*)'\)/.exec(PLACEHOLDER_STEP);
  if (!match) throw new Error("placeholder step has no writeFileSync");
  return match[1].replace(/\\'/g, "'").replace(/\\n/g, "\n");
}

describe("package.json does not name seal-personas", () => {
  it("has a build script to check", () => {
    expect(typeof scripts.build).toBe("string");
  });

  it("the build script names seal-personas only in the placeholder step", () => {
    const steps = (scripts.build ?? "").split(" && ");
    expect(steps).toEqual([
      "next build",
      PLACEHOLDER_STEP,
      "node scripts/fetch-figures.build.mjs",
    ]);
    const others = steps.filter((step) => step !== PLACEHOLDER_STEP);
    expect(others.filter((step) => step.includes("seal-personas"))).toEqual([]);
  });

  it("the placeholder imports nothing, seals nothing and exits with code 0", () => {
    const source = placeholderSource();
    expect(source).toBe(
      "console.error('Persona sealing was removed from Efterhand. This script seals nothing.');\n" +
        "process.exit(0);\n",
    );
    expect(source).not.toMatch(/\bimport\b|\brequire\b|fetch|seal\(/);
  });

  it("the placeholder prints its message and exits 0 when Node runs it", () => {
    const result = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", placeholderSource()],
      { encoding: "utf8" },
    );
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stdout + result.stderr).toContain(
      "Persona sealing was removed from Efterhand",
    );
  });

  it("no other script is named seal-personas or runs it", () => {
    const hits = Object.entries(scripts).filter(
      ([name, command]) =>
        name.includes("seal-personas") ||
        (name !== "build" && command.includes("seal-personas")),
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
