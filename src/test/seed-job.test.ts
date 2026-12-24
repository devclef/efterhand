import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

// Renders the Helm chart with `helm template` and checks the seed Job that
// runs the figure fetch on every install and upgrade. These tests need Helm on
// PATH. Without it they are skipped, so `npm test` passes on a clean checkout.
const HELM_CHECK = spawnSync("helm", ["version"], { encoding: "utf8" });
const HELM_AVAILABLE = !HELM_CHECK.error && HELM_CHECK.status === 0;
// Why `helm version` failed: the spawn error (ENOENT when helm is not on PATH)
// or its exit status.
const HELM_UNAVAILABLE_REASON = HELM_CHECK.error
  ? HELM_CHECK.error.message
  : `helm version exited with status ${String(HELM_CHECK.status)}`;
const SKIP_NOTE = HELM_AVAILABLE
  ? ""
  : ` (helm not on PATH: skipping seed Job chart tests; ${HELM_UNAVAILABLE_REASON})`;
if (!HELM_AVAILABLE) {
  console.warn(
    `helm not on PATH: skipping seed Job chart tests (${HELM_UNAVAILABLE_REASON})`,
  );
}

const CHART = fileURLToPath(
  new URL("../../deploy/helm/efterhand", import.meta.url),
);

// Release name "efterhand" and the default revision (1) give the Job name
// efterhand-fetch-seed-r1.
function render(setValues: string[] = []): string {
  const args = ["template", "efterhand", CHART];
  for (const value of setValues) args.push("--set", value);
  return execFileSync("helm", args, { encoding: "utf8" });
}

// Splits a rendered manifest into its YAML documents.
function documents(manifest: string): string[] {
  return manifest.split(/^---$/m).filter((doc) => doc.trim() !== "");
}

// Documents whose top-level kind is Job. A CronJob's nested jobTemplate has no
// top-level `kind: Job` line, so it is not counted.
function jobs(manifest: string): string[] {
  return documents(manifest).filter((doc) => /^kind: Job$/m.test(doc));
}

describe.skipIf(!HELM_AVAILABLE)(
  `seed Job with chart defaults${SKIP_NOTE}`,
  () => {
    let manifest = "";
    let seed = "";

    beforeAll(() => {
      manifest = render();
      [seed] = jobs(manifest);
    });

    it("renders exactly one seed Job", () => {
      expect(jobs(manifest)).toHaveLength(1);
    });

    it("names the Job <fullname>-fetch-seed-r<revision>", () => {
      expect(seed).toMatch(/^ {2}name: efterhand-fetch-seed-r1$/m);
    });

    it("is a plain Job with no Helm hook annotation", () => {
      expect(seed).not.toMatch(/helm\.sh\/hook/);
    });

    it("waits 600 seconds for the schema by default", () => {
      expect(seed).toMatch(/^ {12}- --wait-for-schema=600$/m);
    });

    it("does not retry inside the Job", () => {
      expect(seed).toMatch(/^ {2}backoffLimit: 0$/m);
      expect(seed).toMatch(/^ {6}restartPolicy: Never$/m);
    });

    it("sets activeDeadlineSeconds", () => {
      expect(seed).toMatch(/^ {2}activeDeadlineSeconds: \d+$/m);
    });

    it("keeps the finished Job, and its logs, for one day by default", () => {
      expect(seed).toMatch(/^ {2}ttlSecondsAfterFinished: 86400$/m);
      expect(seed.match(/ttlSecondsAfterFinished/g)).toHaveLength(1);
    });

    it("keeps the web Deployment and the fetch CronJob", () => {
      expect(manifest).toMatch(/^kind: Deployment$/m);
      expect(manifest).toMatch(/^kind: CronJob$/m);
    });
  },
);

describe.skipIf(!HELM_AVAILABLE)(`seed Job guards${SKIP_NOTE}`, () => {
  it("renders no Job when fetchFigures.enabled is false", () => {
    expect(jobs(render(["fetchFigures.enabled=false"]))).toHaveLength(0);
  });

  it("renders no Job when fetchFigures.seedOnDeploy is false", () => {
    expect(jobs(render(["fetchFigures.seedOnDeploy=false"]))).toHaveLength(0);
  });

  it("uses fetchFigures.seedWaitForSchemaSeconds for the wait", () => {
    const [seed] = jobs(render(["fetchFigures.seedWaitForSchemaSeconds=300"]));
    expect(seed).toMatch(/^ {12}- --wait-for-schema=300$/m);
  });
});
