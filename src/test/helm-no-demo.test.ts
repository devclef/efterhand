import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Renders the Helm chart with `helm template` and checks that persona sealing
// and the REAL_SEALING flag are gone (issue 42). Needs Helm on PATH. Without
// it the tests are skipped, so `npm test` passes on a clean checkout.
const HELM_CHECK = spawnSync("helm", ["version"], { encoding: "utf8" });
const HELM_AVAILABLE = !HELM_CHECK.error && HELM_CHECK.status === 0;
if (!HELM_AVAILABLE) {
  console.warn("helm not on PATH: skipping helm-no-demo chart tests");
}

const CHART = fileURLToPath(
  new URL("../../deploy/helm/efterhand", import.meta.url),
);

function render(sets: string[] = []): string {
  const args = ["template", "efterhand", CHART];
  for (const value of sets) args.push("--set", value);
  return execFileSync("helm", args, { encoding: "utf8" });
}

// The `command:` list of the init container named `name`, read by the fixed
// indentation helm renders (no YAML parser in the chart tests).
function initCommand(manifest: string, name: string): string[] {
  const lines = manifest.split("\n");
  const start = lines.findIndex((line) => line.trim() === `- name: ${name}`);
  if (start === -1) throw new Error(`init container ${name} missing`);
  const cmd = lines.findIndex((line, i) => i > start && line.trim() === "command:");
  if (cmd === -1) throw new Error(`init container ${name} has no command`);
  const indent = lines[cmd].length - lines[cmd].trimStart().length;
  const items: string[] = [];
  for (const line of lines.slice(cmd + 1)) {
    const depth = line.length - line.trimStart().length;
    if (line.trim() === "" || depth < indent) break;
    if (depth === indent && !line.trimStart().startsWith("- ")) break;
    items.push(line.trim().replace(/^- /, ""));
  }
  return items;
}

describe.skipIf(!HELM_AVAILABLE)("chart without persona sealing (issue 42)", () => {
  it("renders no persona, demo or REAL_SEALING with default values", () => {
    const manifest = render();
    expect(manifest).not.toMatch(/persona/i);
    expect(manifest).not.toMatch(/demo/i);
    expect(manifest).not.toMatch(/REAL_SEALING/i);
  });

  it("runs only migrations in the init container by default", () => {
    expect(initCommand(render(), "migrate")).toEqual([
      "sh",
      "-c",
      "node scripts/migrate.mjs",
    ]);
  });

  it("ignores old demo.sealPersonas and realSealing values", () => {
    const manifest = render(["demo.sealPersonas=true", "realSealing=true"]);
    const command = initCommand(manifest, "migrate");
    expect(command).toEqual(["sh", "-c", "node scripts/migrate.mjs"]);
    expect(manifest).not.toMatch(/seal-personas/);
    expect(manifest).not.toMatch(/REAL_SEALING/i);
  });
});
