import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

// Renders the Helm chart and checks which Secret keys each workload reads
// (issue 29): only the migrate init container gets MIGRATE_DATABASE_URL, and
// it is optional there. The web container and the fetch Jobs get only
// DATABASE_URL, the runtime role. Needs Helm on PATH; skipped without it.
const HELM_CHECK = spawnSync("helm", ["version"], { encoding: "utf8" });
const HELM_AVAILABLE = !HELM_CHECK.error && HELM_CHECK.status === 0;
const SKIP_NOTE = HELM_AVAILABLE
  ? ""
  : " (helm not on PATH: skipping runtime role chart tests)";
if (!HELM_AVAILABLE) {
  console.warn("helm not on PATH: skipping runtime role chart tests");
}

const CHART = fileURLToPath(
  new URL("../../deploy/helm/efterhand", import.meta.url),
);

function render(): string {
  return execFileSync("helm", ["template", "efterhand", CHART], {
    encoding: "utf8",
  });
}

function documentOfKind(manifest: string, kind: string): string {
  const doc = manifest
    .split(/^---$/m)
    .find((d) => new RegExp(`^kind: ${kind}$`, "m").test(d));
  if (!doc) throw new Error(`no ${kind} rendered`);
  return doc;
}

// The lines of one container entry (`- name: <name>`) in a document, up to the
// next entry or key at the same or a lower indent.
function containerBlock(doc: string, name: string): string[] {
  const lines = doc.split("\n");
  const start = lines.findIndex((l) => new RegExp(`^\\s*- name: ${name}$`).test(l));
  if (start < 0) throw new Error(`no container ${name}`);
  const indent = lines[start].indexOf("-");
  const block = [lines[start]];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "") continue;
    const lineIndent = line.length - line.trimStart().length;
    if (lineIndent <= indent) break;
    block.push(line);
  }
  return block;
}

// Secret keys a container reads through secretKeyRef, in order.
function secretKeys(block: string[]): string[] {
  return block
    .map((l) => /^\s*key: (\S+)$/.exec(l)?.[1])
    .filter((k): k is string => k !== undefined);
}

describe.skipIf(!HELM_AVAILABLE)(
  `Secret keys per workload${SKIP_NOTE}`,
  () => {
    let manifest = "";

    beforeAll(() => {
      manifest = render();
    });

    it("gives the migrate init container MIGRATE_DATABASE_URL (optional) and DATABASE_URL", () => {
      const block = containerBlock(documentOfKind(manifest, "Deployment"), "migrate");
      expect(secretKeys(block)).toEqual(["MIGRATE_DATABASE_URL", "DATABASE_URL"]);
      const text = block.join("\n");
      expect(text).toMatch(/key: MIGRATE_DATABASE_URL\n\s*optional: true/);
    });

    it("gives the web container only DATABASE_URL", () => {
      const block = containerBlock(documentOfKind(manifest, "Deployment"), "web");
      expect(secretKeys(block)).toEqual(["DATABASE_URL"]);
    });

    it("gives the fetch CronJob only DATABASE_URL", () => {
      const block = containerBlock(documentOfKind(manifest, "CronJob"), "fetch-figures");
      expect(secretKeys(block)).toEqual(["DATABASE_URL"]);
    });

    it("gives the seed Job only DATABASE_URL", () => {
      const block = containerBlock(documentOfKind(manifest, "Job"), "fetch-figures-seed");
      expect(secretKeys(block)).toEqual(["DATABASE_URL"]);
    });

    it("renders no Secret", () => {
      expect(manifest).not.toMatch(/^kind: Secret$/m);
    });
  },
);
