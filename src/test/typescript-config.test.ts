import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Pins the TypeScript 7 setup from Dependabot PR #84.
 *
 * `tsc` runs on TypeScript 7 (the native compiler). TypeScript 7 ships no
 * JavaScript compiler API, so lint and the AST tests use the TS 6 API from
 * @typescript/typescript6, and an npm override points eslint-config-next's
 * typescript peer at the root pin. tsconfig.json needed no change for TS 7:
 * no compiler option was removed, so there is no removed-option list here.
 */

const root = resolve(__dirname, "../..");
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")) as {
  devDependencies?: Record<string, string>;
  dependencies?: Record<string, string>;
  overrides?: Record<string, unknown>;
};
const tsconfigText = readFileSync(resolve(root, "tsconfig.json"), "utf8");

const EXACT = /^\d+\.\d+\.\d+$/;

describe("TypeScript 7 config", () => {
  it("pins typescript exactly to a 7.x version", () => {
    const version = pkg.devDependencies?.typescript;
    expect(version).toMatch(EXACT);
    expect(version?.split(".")[0]).toBe("7");
    expect(pkg.dependencies?.typescript).toBeUndefined();
  });

  it("pins the TS 6 API package exactly to a 6.x version", () => {
    const version = pkg.devDependencies?.["@typescript/typescript6"];
    expect(version).toMatch(EXACT);
    expect(version?.split(".")[0]).toBe("6");
  });

  it("points eslint-config-next's typescript peer at the root pin", () => {
    expect(pkg.overrides).toEqual({ "eslint-config-next": { typescript: "$typescript" } });
  });

  it("keeps tsconfig.json as plain JSON with strict mode on", () => {
    const tsconfig = JSON.parse(tsconfigText) as { compilerOptions?: Record<string, unknown> };
    expect(tsconfig.compilerOptions?.strict).toBe(true);
  });
});
