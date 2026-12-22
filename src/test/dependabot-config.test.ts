import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Guard for .github/dependabot.yml (issue #46). The repo has no YAML parser
 * dependency, so the file is read as text and split into its `updates`
 * entries by the `- package-ecosystem:` lines.
 */

const path = resolve(__dirname, "../../.github/dependabot.yml");
const text = existsSync(path) ? readFileSync(path, "utf8") : "";

/** Returns the text of the `updates` entry for one ecosystem, comments removed. */
function entry(ecosystem: string): string {
  const blocks = text.split(/^\s*- package-ecosystem:\s*/m).slice(1);
  const block = blocks.find((b) => b.split("\n")[0].trim().replace(/["']/g, "") === ecosystem);
  if (!block) throw new Error(`no updates entry for ${ecosystem}`);
  return block
    .split("\n")
    .map((line) => line.replace(/\s+#.*$/, "").replace(/^\s*#.*$/, ""))
    .join("\n");
}

describe(".github/dependabot.yml", () => {
  it("exists", () => {
    expect(existsSync(path)).toBe(true);
  });

  it("uses version 2", () => {
    expect(text).toMatch(/^version:\s*2\s*$/m);
  });

  it("covers exactly npm, github-actions and docker", () => {
    const ecosystems = [...text.matchAll(/^\s*- package-ecosystem:\s*["']?([\w-]+)["']?\s*$/gm)].map((m) => m[1]);
    expect(ecosystems.sort()).toEqual(["docker", "github-actions", "npm"]);
  });

  it.each(["npm", "github-actions", "docker"])("checks %s weekly at the root", (ecosystem) => {
    const block = entry(ecosystem);
    expect(block).toMatch(/^\s*directory:\s*["']\/["']\s*$/m);
    expect(block).toMatch(/^\s*schedule:\s*$\n^\s*interval:\s*["']?weekly["']?\s*$/m);
  });

  it("groups the four React packages in the npm entry", () => {
    const block = entry("npm");
    expect(block).toMatch(/^\s*groups:\s*$/m);
    const groups = block.slice(block.search(/^\s*groups:\s*$/m));
    const patterns = [...groups.matchAll(/^\s*-\s*["']?(@?[\w/-]+)["']?\s*$/gm)].map((m) => m[1]);
    expect(patterns.sort()).toEqual(["@types/react", "@types/react-dom", "react", "react-dom"]);
  });

  it("explains the React group with error #527", () => {
    expect(text).toMatch(/^\s*#.*#527/m);
  });
});
