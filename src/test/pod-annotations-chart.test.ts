import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

// Renders the Helm chart with `helm template` and checks that podAnnotations
// lands on the web pod template only. These tests need Helm on PATH. Without
// it they are skipped, so `npm test` passes on a clean checkout. The chart
// tests have no YAML parser, so these checks read the rendered text by its
// fixed indentation, as seed-job.test.ts does.
const HELM_CHECK = spawnSync("helm", ["version"], { encoding: "utf8" });
const HELM_AVAILABLE = !HELM_CHECK.error && HELM_CHECK.status === 0;
const HELM_UNAVAILABLE_REASON = HELM_CHECK.error
  ? HELM_CHECK.error.message
  : `helm version exited with status ${String(HELM_CHECK.status)}`;
const SKIP_NOTE = HELM_AVAILABLE
  ? ""
  : ` (helm not on PATH: skipping podAnnotations chart tests; ${HELM_UNAVAILABLE_REASON})`;
if (!HELM_AVAILABLE) {
  console.warn(
    `helm not on PATH: skipping podAnnotations chart tests (${HELM_UNAVAILABLE_REASON})`,
  );
}

const CHART = fileURLToPath(
  new URL("../../deploy/helm/efterhand", import.meta.url),
);

const KEY = "example.com/watch";

function render(setStrings: string[] = []): string {
  const args = ["template", "efterhand", CHART];
  for (const value of setStrings) args.push("--set-string", value);
  return execFileSync("helm", args, { encoding: "utf8" });
}

function documents(manifest: string): string[] {
  return manifest.split(/^---$/m).filter((doc) => doc.trim() !== "");
}

function byKind(manifest: string, kind: string): string[] {
  const line = new RegExp(`^kind: ${kind}$`, "m");
  return documents(manifest).filter((doc) => line.test(doc));
}

// Lines of the block that starts at `header` (an exact line) and ends at the
// next line indented no deeper than the header.
function block(doc: string, header: string): string {
  const lines = doc.split("\n");
  const start = lines.indexOf(header);
  if (start === -1) throw new Error(`missing line ${JSON.stringify(header)}`);
  const indent = header.length - header.trimStart().length;
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== "" && line.length - line.trimStart().length <= indent) {
      break;
    }
    body.push(line);
  }
  return body.join("\n");
}

// The Deployment's top-level metadata and its pod template's metadata.
function deploymentParts(deployment: string) {
  const spec = block(deployment, "spec:");
  const template = block(spec, "  template:");
  return {
    metadata: block(deployment, "metadata:"),
    podMetadata: block(template, "    metadata:"),
  };
}

describe.skipIf(!HELM_AVAILABLE)(
  `podAnnotations with chart defaults${SKIP_NOTE}`,
  () => {
    it("renders only the chart's checksum/config annotation on the web pod template", () => {
      const [deployment] = byKind(render(), "Deployment");
      expect(deployment).toBeDefined();
      const annotations = block(
        deploymentParts(deployment).podMetadata,
        "      annotations:",
      );
      expect(annotations.split("\n").filter((l) => l.trim() !== "")).toEqual([
        expect.stringMatching(/^ {8}checksum\/config: [0-9a-f]{64}$/),
      ]);
    });
  },
);

describe.skipIf(!HELM_AVAILABLE)(
  `podAnnotations when set${SKIP_NOTE}`,
  () => {
    let manifest = "";

    beforeAll(() => {
      // The seed Job renders by default (fetchFigures.enabled and
      // seedOnDeploy are on), so it is part of this render.
      manifest = render(["podAnnotations.example\\.com/watch=true"]);
    });

    it("sets the annotation as a string on the web pod template", () => {
      const [deployment] = byKind(manifest, "Deployment");
      const { podMetadata } = deploymentParts(deployment);
      const annotations = block(podMetadata, "      annotations:");
      // The chart's own checksum/config comes first, then podAnnotations.
      expect(annotations.split("\n").filter((l) => l.trim() !== "")).toEqual([
        expect.stringMatching(/^ {8}checksum\/config: [0-9a-f]{64}$/),
        `        ${KEY}: "true"`,
      ]);
    });

    it("does not set it on the Deployment's own metadata", () => {
      const [deployment] = byKind(manifest, "Deployment");
      expect(deploymentParts(deployment).metadata).not.toContain(KEY);
      // Exactly one occurrence in the Deployment: the pod template.
      expect(deployment.split(KEY)).toHaveLength(2);
    });

    it("does not set it on the Postgres StatefulSet", () => {
      const sets = byKind(manifest, "StatefulSet");
      expect(sets.length).toBeGreaterThan(0);
      for (const doc of sets) expect(doc).not.toContain(KEY);
    });

    it("does not set it on the fetch CronJob", () => {
      const crons = byKind(manifest, "CronJob");
      expect(crons.length).toBeGreaterThan(0);
      for (const doc of crons) expect(doc).not.toContain(KEY);
    });

    it("does not set it on the seed Job", () => {
      const jobs = byKind(manifest, "Job");
      expect(jobs.length).toBeGreaterThan(0);
      for (const doc of jobs) expect(doc).not.toContain(KEY);
    });
  },
);

describe("podAnnotations in values.yaml", () => {
  it("defaults to an empty map", () => {
    const values = readFileSync(`${CHART}/values.yaml`, "utf8");
    expect(values).toMatch(/^podAnnotations: \{\}$/m);
  });
});
