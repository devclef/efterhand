import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Checks the bundled Postgres StatefulSet: stable labels on its pod and volume
// claim templates, the PVC retention policy, no resource-policy annotation, and
// only POSTGRES_PASSWORD from the Secret. The render tests need Helm on PATH
// and are skipped without it. The text tests below them read the template and
// README directly, so the claims are still checked when Helm is missing.
const HELM_CHECK = spawnSync("helm", ["version"], { encoding: "utf8" });
const HELM_AVAILABLE = !HELM_CHECK.error && HELM_CHECK.status === 0;
const HELM_UNAVAILABLE_REASON = HELM_CHECK.error
  ? HELM_CHECK.error.message
  : `helm version exited with status ${String(HELM_CHECK.status)}`;
const SKIP_NOTE = HELM_AVAILABLE
  ? ""
  : ` (helm not on PATH: skipping Postgres StatefulSet render tests; ${HELM_UNAVAILABLE_REASON})`;
if (!HELM_AVAILABLE) {
  console.warn(
    `helm not on PATH: skipping Postgres StatefulSet render tests (${HELM_UNAVAILABLE_REASON})`,
  );
}

const CHART = fileURLToPath(
  new URL("../../deploy/helm/efterhand", import.meta.url),
);

function render(chart: string, setStrings: string[] = []): string {
  const args = ["template", "efterhand", chart];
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

function withoutImageLines(doc: string): string {
  return doc
    .split("\n")
    .filter((line) => !/^\s*image:/.test(line))
    .join("\n");
}

const VERSION_LABELS = /helm\.sh\/chart|app\.kubernetes\.io\/version/;

describe.skipIf(!HELM_AVAILABLE)(
  `Postgres StatefulSet across releases${SKIP_NOTE}`,
  () => {
    let tmp = "";
    let first = "";
    let second = "";

    beforeAll(() => {
      tmp = mkdtempSync(join(tmpdir(), "efterhand-chart-"));
      const copy = join(tmp, "efterhand");
      cpSync(CHART, copy, { recursive: true });
      const chartYaml = join(copy, "Chart.yaml");
      writeFileSync(
        chartYaml,
        readFileSync(chartYaml, "utf8")
          .replace(/^version: .*$/m, "version: 98.7.6")
          .replace(/^appVersion: .*$/m, 'appVersion: "54.3.2"'),
      );
      [first] = byKind(render(CHART, ["image.tag=1111111"]), "StatefulSet");
      [second] = byKind(render(copy, ["image.tag=2222222"]), "StatefulSet");
    });

    afterAll(() => {
      if (tmp) rmSync(tmp, { recursive: true, force: true });
    });

    it("renders the same StatefulSet apart from the image line", () => {
      expect(first).toBeDefined();
      expect(second).toBeDefined();
      expect(withoutImageLines(second)).toBe(withoutImageLines(first));
    });

    it("has no chart or version label on the pod or volume claim template", () => {
      const spec = block(first, "spec:");
      const pod = block(block(spec, "  template:"), "    metadata:");
      const claims = block(spec, "  volumeClaimTemplates:");
      expect(pod).toContain("app.kubernetes.io/component: database");
      expect(claims).toContain("app.kubernetes.io/component: database");
      expect(pod).not.toMatch(VERSION_LABELS);
      expect(claims).not.toMatch(VERSION_LABELS);
    });

    it("drops the resource-policy annotation and sets the retention policy", () => {
      expect(first).not.toContain("helm.sh/resource-policy");
      expect(block(block(first, "spec:"), "  persistentVolumeClaimRetentionPolicy:")).toBe(
        "    whenDeleted: Retain\n    whenScaled: Retain",
      );
    });

    it("gives Postgres only POSTGRES_PASSWORD, through secretKeyRef", () => {
      expect(first).not.toContain("envFrom");
      expect(first).toMatch(
        /- name: POSTGRES_PASSWORD\n\s+valueFrom:\n\s+secretKeyRef:\n\s+name: efterhand\n\s+key: POSTGRES_PASSWORD/,
      );
      expect(first.match(/secretKeyRef:/g)).toHaveLength(1);
    });

    it("hardens the Postgres container and uses its own pull policy", () => {
      const container = block(first, "        - name: postgres");
      expect(container).toContain("imagePullPolicy: IfNotPresent");
      expect(container).toContain('image: "postgres:17-alpine"');
      const context = block(container, "          securityContext:");
      expect(context).toContain("allowPrivilegeEscalation: false");
      expect(context).toMatch(/capabilities:\n\s+drop:\n\s+- ALL/);
      expect(context).toContain("runAsNonRoot: true");
      expect(context).toContain("runAsUser: 999");
      expect(context).toMatch(/seccompProfile:\n\s+type: RuntimeDefault/);
    });

    it("follows postgres.image.pullPolicy", () => {
      const [set] = byKind(
        render(CHART, ["postgres.image.pullPolicy=Always"]),
        "StatefulSet",
      );
      expect(set).toContain("imagePullPolicy: Always");
    });

    it("rejects a retention value other than Retain or Delete", () => {
      expect(() =>
        render(CHART, [
          "postgres.persistentVolumeClaimRetentionPolicy.whenDeleted=Keep",
        ]),
      ).toThrow(/must be Retain or Delete/);
    });
  },
);

describe("Postgres StatefulSet template text", () => {
  const template = readFileSync(
    `${CHART}/templates/postgres-statefulset.yaml`,
    "utf8",
  );
  const helpers = readFileSync(`${CHART}/templates/_helpers.tpl`, "utf8");
  const values = readFileSync(`${CHART}/values.yaml`, "utf8");
  const readme = readFileSync(`${CHART}/README.md`, "utf8");
  const chartYaml = readFileSync(`${CHART}/Chart.yaml`, "utf8");

  it("defines stable labels with no chart or version label", () => {
    const helper = helpers
      .split('{{- define "efterhand.postgres.stableLabels" -}}')[1]
      .split("{{- end }}")[0];
    expect(helper).toContain("app.kubernetes.io/part-of:");
    expect(helper).toContain("app.kubernetes.io/component:");
    expect(helper).not.toMatch(VERSION_LABELS);
    expect(helper).not.toContain("efterhand.postgres.labels");
  });

  it("uses only stable labels in the StatefulSet", () => {
    expect(template).not.toContain("efterhand.postgres.labels");
    expect(template.match(/efterhand\.postgres\.stableLabels/g)).toHaveLength(3);
  });

  it("has no resource-policy annotation and sets the retention policy", () => {
    expect(template).not.toMatch(/^\s*helm\.sh\/resource-policy:/m);
    expect(template).toContain("persistentVolumeClaimRetentionPolicy:");
    expect(values).toMatch(
      /persistentVolumeClaimRetentionPolicy:\n(?:\s+#.*\n)*\s+whenDeleted: Retain\n(?:\s+#.*\n)*\s+whenScaled: Retain/,
    );
  });

  it("reads only POSTGRES_PASSWORD from the Secret", () => {
    expect(template).not.toContain("envFrom");
    expect(template.match(/secretKeyRef:/g)).toHaveLength(1);
    expect(template).toContain("key: POSTGRES_PASSWORD");
  });

  it("hardens the container and has its own pull policy", () => {
    expect(template).toContain("allowPrivilegeEscalation: false");
    expect(template).toMatch(/drop:\n\s+- ALL/);
    expect(template).toMatch(/type: RuntimeDefault/);
    expect(template).toContain('include "efterhand.postgres.imagePullPolicy"');
    expect(template).not.toContain(".Values.image.pullPolicy");
    expect(values).toMatch(/^ {4}pullPolicy: IfNotPresent$/m);
  });

  it("documents the new values in the README", () => {
    for (const key of [
      "postgres.image.repository",
      "postgres.image.tag",
      "postgres.image.pullPolicy",
      "postgres.persistentVolumeClaimRetentionPolicy.whenDeleted",
      "postgres.persistentVolumeClaimRetentionPolicy.whenScaled",
    ]) {
      expect(readme).toContain(`| \`${key}\` |`);
    }
  });

  it("tells the truth about data protection in the README", () => {
    const section = readme.split("## PostgreSQL")[1].split("\n## ")[0];
    expect(section).not.toContain("helm.sh/resource-policy");
    expect(section).toContain("persistentVolumeClaimRetentionPolicy");
    expect(section).toMatch(/deleting the namespace/i);
    expect(section).toContain("reclaimPolicy: Delete");
  });

  it("bumps the chart version to at least 0.10.0", () => {
    const match = /^version: 0\.(\d+)\.(\d+)$/m.exec(chartYaml);
    expect(match).not.toBeNull();
    expect(Number(match?.[1])).toBeGreaterThanOrEqual(10);
  });
});
