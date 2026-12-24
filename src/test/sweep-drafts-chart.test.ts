import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

// Checks the draft sweep CronJob (issue 111). The render tests need Helm on
// PATH and are skipped without it. The text tests read values.yaml and the
// template, so they run without Helm. No YAML parser: the checks read the
// rendered text by its fixed indentation, as chart-hardening.test.ts does.
const HELM_CHECK = spawnSync("helm", ["version"], { encoding: "utf8" });
const HELM_AVAILABLE = !HELM_CHECK.error && HELM_CHECK.status === 0;
const HELM_UNAVAILABLE_REASON = HELM_CHECK.error
  ? HELM_CHECK.error.message
  : `helm version exited with status ${String(HELM_CHECK.status)}`;
const SKIP_NOTE = HELM_AVAILABLE
  ? ""
  : ` (helm not on PATH: skipping sweep-drafts render tests; ${HELM_UNAVAILABLE_REASON})`;
if (!HELM_AVAILABLE) {
  console.warn(
    `helm not on PATH: skipping sweep-drafts render tests (${HELM_UNAVAILABLE_REASON})`,
  );
}

const CHART = fileURLToPath(
  new URL("../../deploy/helm/efterhand", import.meta.url),
);
const template = readFileSync(
  `${CHART}/templates/cronjob-sweep-drafts.yaml`,
  "utf8",
);
const values = readFileSync(`${CHART}/values.yaml`, "utf8");

function render(extra: string[] = []): string {
  return execFileSync("helm", ["template", "efterhand", CHART, ...extra], {
    encoding: "utf8",
  });
}

function documents(manifest: string): string[] {
  return manifest.split(/^---$/m).filter((doc) => doc.trim() !== "");
}

function named(manifest: string, kind: string, name: string): string[] {
  const kindLine = new RegExp(`^kind: ${kind}$`, "m");
  const nameLine = new RegExp(`^  name: ${name}$`, "m");
  return documents(manifest).filter(
    (doc) => kindLine.test(doc) && nameLine.test(doc),
  );
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

// Lines after the first line matching `header`, up to the next non-blank line
// indented no deeper than the header.
function blockAfter(text: string, header: RegExp): string {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => header.test(line));
  if (start === -1) throw new Error(`missing line ${String(header)}`);
  const indent = indentOf(lines[start]);
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== "" && indentOf(line) <= indent) break;
    body.push(line);
  }
  return body.join("\n");
}

// The pod spec of a CronJob: jobTemplate -> template -> spec.
function podSpec(cronjob: string): string {
  return blockAfter(blockAfter(cronjob, /^\s+template:$/), /^\s+spec:$/);
}

// The pod-level securityContext (6 spaces deeper than `spec:` in a pod spec
// of a CronJob is 10) and the container's securityContext, as text.
function securityContexts(cronjob: string, container: string) {
  const spec = podSpec(cronjob);
  const pod = blockAfter(spec, /^ {10}securityContext:$/);
  const entry = blockAfter(spec, new RegExp(`^\\s+- name: ${container}$`));
  const own = blockAfter(entry, /^\s+securityContext:$/);
  return { pod, container: own };
}

// Reads a scalar `key: value` from the top-level sweepDrafts block.
function sweepValue(key: string): string | undefined {
  const start = values.indexOf("\nsweepDrafts:\n");
  if (start === -1) throw new Error("sweepDrafts block missing in values.yaml");
  const rest = values.slice(start + "\nsweepDrafts:\n".length);
  const end = rest.search(/^[A-Za-z]/m);
  const block = end === -1 ? rest : rest.slice(0, end);
  const match = new RegExp(`^ {2}${key}:[ \\t]*(.*?)[ \\t]*$`, "m").exec(block);
  return match?.[1].replace(/^"(.*)"$/, "$1");
}

describe("sweep-drafts values and template text", () => {
  it("is on by default every 15 minutes", () => {
    expect(sweepValue("enabled")).toBe("true");
    expect(sweepValue("schedule")).toBe("*/15 * * * *");
  });

  it("keeps at least one run of each kind in history", () => {
    expect(Number(sweepValue("successfulJobsHistoryLimit"))).toBeGreaterThanOrEqual(1);
    expect(Number(sweepValue("failedJobsHistoryLimit"))).toBeGreaterThanOrEqual(1);
    expect(template).toMatch(/successfulJobsHistoryLimit must be at least 1/);
    expect(template).toMatch(/failedJobsHistoryLimit must be at least 1/);
  });

  it("is guarded by sweepDrafts.enabled", () => {
    expect(template).toMatch(/\{\{-?\s*if \.Values\.sweepDrafts\.enabled\s*-?\}\}/);
  });
});

describe.skipIf(!HELM_AVAILABLE)(`sweep-drafts CronJob render${SKIP_NOTE}`, () => {
  let manifest = "";
  let sweep = "";
  let fetch = "";

  beforeAll(() => {
    manifest = render();
    const sweeps = named(manifest, "CronJob", "efterhand-sweep-drafts");
    const fetches = named(manifest, "CronJob", "efterhand-fetch-figures");
    expect(sweeps).toHaveLength(1);
    expect(fetches).toHaveLength(1);
    sweep = sweeps[0];
    fetch = fetches[0];
  });

  it("exists by default and forbids overlapping runs", () => {
    expect(sweep).toMatch(/^ {2}concurrencyPolicy: Forbid$/m);
    expect(sweep).toMatch(/^\s+backoffLimit: 0$/m);
    expect(sweep).toMatch(/^\s+restartPolicy: Never$/m);
  });

  it("runs the sweep bundle from the app image", () => {
    const image = /^\s+image: (\S+)$/m.exec(sweep)?.[1];
    const fetchImage = /^\s+image: (\S+)$/m.exec(fetch)?.[1];
    expect(image).toBeTruthy();
    expect(image).toBe(fetchImage);
    expect(sweep).toMatch(
      /command:\n\s+- node\n\s+- scripts\/sweep-drafts\.mjs\n/,
    );
  });

  it("uses the schedule value", () => {
    expect(sweep).toMatch(/^ {2}schedule: "\*\/15 \* \* \* \*"$/m);
    const custom = named(
      render(["--set-string", "sweepDrafts.schedule=*/5 * * * *"]),
      "CronJob",
      "efterhand-sweep-drafts",
    );
    expect(custom).toHaveLength(1);
    expect(custom[0]).toMatch(/^ {2}schedule: "\*\/5 \* \* \* \*"$/m);
  });

  it("has the same pod and container securityContext as the fetch CronJob", () => {
    const own = securityContexts(sweep, "sweep-drafts");
    const theirs = securityContexts(fetch, "fetch-figures");
    expect(own.pod.trim()).not.toBe("");
    expect(own.container.trim()).not.toBe("");
    expect(own.pod).toBe(theirs.pod);
    expect(own.container).toBe(theirs.container);
    expect(own.pod).toMatch(/seccompProfile:\n\s+type: RuntimeDefault/);
    expect(own.container).toMatch(/readOnlyRootFilesystem: true/);
  });

  it("reads only DATABASE_URL from the existing Secret", () => {
    const keys = [...sweep.matchAll(/secretKeyRef:\n\s+name: .*\n\s+key: (\S+)/g)]
      .map((m) => m[1]);
    expect(keys).toEqual(["DATABASE_URL"]);
    expect(sweep).not.toMatch(/MIGRATE_DATABASE_URL/);
  });

  it("renders nothing when disabled", () => {
    const off = render(["--set", "sweepDrafts.enabled=false"]);
    expect(named(off, "CronJob", "efterhand-sweep-drafts")).toHaveLength(0);
  });
});
