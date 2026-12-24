import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

// Checks the workload hardening in the chart: the web Service selects only
// web pods, each pod gets only the Secret key it needs, the web pod has a
// config checksum, startup probe, /tmp emptyDir and RuntimeDefault seccomp,
// every workload runs as a ServiceAccount with no token mounted, the seed Job
// is cleaned up, and the new values reach the Ingress and ConfigMap. The render
// tests need Helm on PATH and are skipped without it. The text tests at the end
// read values.yaml and the README, so they run without Helm.
const HELM_CHECK = spawnSync("helm", ["version"], { encoding: "utf8" });
const HELM_AVAILABLE = !HELM_CHECK.error && HELM_CHECK.status === 0;
const HELM_UNAVAILABLE_REASON = HELM_CHECK.error
  ? HELM_CHECK.error.message
  : `helm version exited with status ${String(HELM_CHECK.status)}`;
const SKIP_NOTE = HELM_AVAILABLE
  ? ""
  : ` (helm not on PATH: skipping chart hardening render tests; ${HELM_UNAVAILABLE_REASON})`;
if (!HELM_AVAILABLE) {
  console.warn(
    `helm not on PATH: skipping chart hardening render tests (${HELM_UNAVAILABLE_REASON})`,
  );
}

const CHART = fileURLToPath(
  new URL("../../deploy/helm/efterhand", import.meta.url),
);

// Each entry is passed as-is after the chart, e.g. ["--set", "a=b"].
function render(extra: string[] = []): string {
  return execFileSync("helm", ["template", "efterhand", CHART, ...extra], {
    encoding: "utf8",
  });
}

function documents(manifest: string): string[] {
  return manifest.split(/^---$/m).filter((doc) => doc.trim() !== "");
}

function byKind(manifest: string, kind: string): string[] {
  const line = new RegExp(`^kind: ${kind}$`, "m");
  return documents(manifest).filter((doc) => line.test(doc));
}

function one(manifest: string, kind: string): string {
  const docs = byKind(manifest, kind);
  if (docs.length !== 1) {
    throw new Error(`expected one ${kind}, found ${String(docs.length)}`);
  }
  return docs[0];
}

// The one document of `kind` whose metadata.name is `name`. The chart renders
// two CronJobs by default (fetch-figures and sweep-drafts).
function oneNamed(manifest: string, kind: string, name: string): string {
  const line = new RegExp(`^  name: ${name}$`, "m");
  const docs = byKind(manifest, kind).filter((doc) => line.test(doc));
  if (docs.length !== 1) {
    throw new Error(`expected one ${kind} ${name}, found ${String(docs.length)}`);
  }
  return docs[0];
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

// Lines after the first line matching `header` (a regex on the whole line),
// up to the next non-blank line indented no deeper than the header.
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

// `key: value` lines at the block's first indent, with quotes removed.
function flatMap(text: string): Record<string, string> {
  const lines = text.split("\n").filter((line) => line.trim() !== "");
  if (lines.length === 0) return {};
  const indent = indentOf(lines[0]);
  const map: Record<string, string> = {};
  for (const line of lines) {
    if (indentOf(line) !== indent) continue;
    const match = /^\s*([^:\s]+):\s*(.*)$/.exec(line);
    if (match) map[match[1]] = match[2].replace(/^"(.*)"$/, "$1");
  }
  return map;
}

// Labels of the pod template: the first `template:` block, then its first
// `labels:` block. For a CronJob this skips `jobTemplate:`.
function podLabels(doc: string): Record<string, string> {
  const template = blockAfter(doc, /^\s+template:$/);
  return flatMap(blockAfter(template, /^\s+labels:$/));
}

function podSpec(doc: string): string {
  return blockAfter(blockAfter(doc, /^\s+template:$/), /^\s+spec:$/);
}

// One container of a pod spec, found by name under `initContainers:` or
// `containers:`, so each container's env can be checked on its own.
function container(
  doc: string,
  list: "initContainers" | "containers",
  name: string,
): string {
  const items = blockAfter(podSpec(doc), new RegExp(`^\\s+${list}:$`));
  return blockAfter(items, new RegExp(`^\\s+- name: ${name}$`));
}

function serviceSelector(manifest: string): Record<string, string> {
  // The web Service is named after the release; the other one is Postgres.
  const web = byKind(manifest, "Service").filter(
    (doc) => flatMap(blockAfter(doc, /^metadata:$/)).name === "efterhand",
  );
  if (web.length !== 1) throw new Error("expected one web Service");
  return flatMap(blockAfter(web[0], /^ {2}selector:$/));
}

function selects(
  selector: Record<string, string>,
  labels: Record<string, string>,
): boolean {
  return Object.entries(selector).every(([key, value]) => labels[key] === value);
}

function secretKeys(doc: string): string[] {
  const keys: string[] = [];
  const ref = /secretKeyRef:\n\s+name: .*\n\s+key: (\S+)/g;
  for (const match of doc.matchAll(ref)) keys.push(match[1]);
  return keys;
}

function checksum(manifest: string): string {
  const match = /checksum\/config: "?([0-9a-f]{64})"?/.exec(
    one(manifest, "Deployment"),
  );
  if (!match) throw new Error("missing checksum/config annotation");
  return match[1];
}

describe.skipIf(!HELM_AVAILABLE)(`chart hardening renders${SKIP_NOTE}`, () => {
  let manifest = "";

  beforeAll(() => {
    manifest = render();
  });

  it("the web Service selects the web pod and no Job pod", () => {
    const selector = serviceSelector(manifest);
    expect(selector["app.kubernetes.io/component"]).toBe("web");
    const web = podLabels(one(manifest, "Deployment"));
    const cron = podLabels(oneNamed(manifest, "CronJob", "efterhand-fetch-figures"));
    const sweep = podLabels(oneNamed(manifest, "CronJob", "efterhand-sweep-drafts"));
    const seed = podLabels(one(manifest, "Job"));
    expect(selects(selector, web)).toBe(true);
    expect(selects(selector, cron)).toBe(false);
    expect(selects(selector, sweep)).toBe(false);
    expect(selects(selector, seed)).toBe(false);
    expect(cron["app.kubernetes.io/component"]).toBe("fetch-figures");
    expect(sweep["app.kubernetes.io/component"]).toBe("sweep-drafts");
    expect(seed["app.kubernetes.io/component"]).toBe("fetch-figures-seed");
  });

  it("web and Job containers get only DATABASE_URL from the Secret", () => {
    for (const kind of ["CronJob", "Job"]) {
      for (const doc of byKind(manifest, kind)) {
        expect(secretKeys(doc), kind).toEqual(["DATABASE_URL"]);
        expect(doc, kind).not.toMatch(/secretRef:/);
      }
    }
    const deployment = one(manifest, "Deployment");
    expect(deployment).not.toMatch(/secretRef:/);
    expect(secretKeys(container(deployment, "containers", "web"))).toEqual([
      "DATABASE_URL",
    ]);
  });

  it("only the migrate init container gets MIGRATE_DATABASE_URL, and it is optional", () => {
    const deployment = one(manifest, "Deployment");
    const migrate = container(deployment, "initContainers", "migrate");
    const keys = secretKeys(migrate);
    expect(keys).toHaveLength(2);
    expect(new Set(keys)).toEqual(
      new Set(["MIGRATE_DATABASE_URL", "DATABASE_URL"]),
    );
    // A Secret with only DATABASE_URL still starts the pod.
    expect(migrate).toMatch(
      /secretKeyRef:\n\s+name: .*\n\s+key: MIGRATE_DATABASE_URL\n\s+optional: true$/m,
    );
    // No other container in the pod reads a Secret key: the web and
    // migrate containers account for every reference.
    expect(secretKeys(deployment)).toHaveLength(3);
  });

  it("Postgres gets only POSTGRES_PASSWORD from the Secret", () => {
    const doc = one(manifest, "StatefulSet");
    expect(secretKeys(doc)).toEqual(["POSTGRES_PASSWORD"]);
    expect(doc).not.toMatch(/secretRef:/);
  });

  it("the checksum/config annotation changes when rpId changes", () => {
    const before = checksum(manifest);
    const after = checksum(
      render([
        "--set",
        "rpId=other.example.test",
        "--set",
        "host=other.example.test",
        "--set",
        "appOrigin=https://other.example.test",
      ]),
    );
    expect(after).not.toBe(before);
    const same = checksum(render());
    expect(same).toBe(before);
  });

  it("the web pod has a startup probe, a /tmp emptyDir and RuntimeDefault seccomp", () => {
    const spec = podSpec(one(manifest, "Deployment"));
    const web = blockAfter(spec, /^\s+- name: web$/);
    expect(web).toMatch(/^\s+startupProbe:\n\s+httpGet:\n\s+path: \/api\/health$/m);
    expect(web).toMatch(/- name: tmp\n\s+mountPath: \/tmp/);
    expect(blockAfter(spec, /^\s+volumes:$/)).toMatch(
      /- name: tmp\n\s+emptyDir: \{\}/,
    );
    expect(blockAfter(spec, /^ {6}securityContext:$/)).toMatch(
      /seccompProfile:\n\s+type: RuntimeDefault/,
    );
  });

  it("every workload runs as the ServiceAccount with no token mounted", () => {
    const account = one(manifest, "ServiceAccount");
    expect(account).toMatch(/^automountServiceAccountToken: false$/m);
    const name = flatMap(blockAfter(account, /^metadata:$/)).name;
    expect(name).toBeTruthy();
    for (const kind of ["Deployment", "CronJob", "Job", "StatefulSet"]) {
      const docs = byKind(manifest, kind);
      expect(docs.length, kind).toBeGreaterThan(0);
      for (const doc of docs) {
        const spec = podSpec(doc);
        expect(flatMap(spec).serviceAccountName, kind).toBe(name);
        expect(flatMap(spec).automountServiceAccountToken, kind).toBe("false");
      }
    }
  });

  it("the seed Job has ttlSecondsAfterFinished", () => {
    const spec = flatMap(blockAfter(one(manifest, "Job"), /^spec:$/));
    expect(spec.ttlSecondsAfterFinished).toBe("86400");
  });

  it("renders an ingress.annotations entry on the Ingress", () => {
    const ingress = one(
      render([
        "--set",
        "ingress.enabled=true",
        "--set-string",
        "ingress.annotations.nginx\\.ingress\\.kubernetes\\.io/proxy-body-size=8m",
      ]),
      "Ingress",
    );
    const annotations = flatMap(blockAfter(ingress, /^ {2}annotations:$/));
    expect(annotations["nginx.ingress.kubernetes.io/proxy-body-size"]).toBe("8m");
    expect(annotations["cert-manager.io/cluster-issuer"]).toBeTruthy();
  });

  it("the ConfigMap holds TRUSTED_PROXY_HOPS and FIGURES_CONTACT only when set", () => {
    const unset = flatMap(blockAfter(one(manifest, "ConfigMap"), /^data:$/));
    expect(unset).not.toHaveProperty("TRUSTED_PROXY_HOPS");
    expect(unset).not.toHaveProperty("FIGURES_CONTACT");
    const set = flatMap(
      blockAfter(
        one(
          render([
            "--set",
            "trustedProxyHops=2",
            "--set-string",
            "figures.contact=ops@example.test",
          ]),
          "ConfigMap",
        ),
        /^data:$/,
      ),
    );
    expect(set.TRUSTED_PROXY_HOPS).toBe("2");
    expect(set.FIGURES_CONTACT).toBe("ops@example.test");
  });
});

// Helm-free: values.yaml defines each new value and the README names it.
const VALUES = readFileSync(`${CHART}/values.yaml`, "utf8");
const README = readFileSync(`${CHART}/README.md`, "utf8");

// True when values.yaml has the dotted path, walked by indentation.
function hasValue(path: string): boolean {
  let text = VALUES;
  let indent = 0;
  for (const key of path.split(".")) {
    const header = new RegExp(`^ {${String(indent)}}${key}:`);
    if (!text.split("\n").some((line) => header.test(line))) return false;
    text = blockAfter(text, header);
    indent += 2;
  }
  return true;
}

const NEW_VALUES = [
  "serviceAccount.create",
  "serviceAccount.name",
  "startupProbe.periodSeconds",
  "startupProbe.timeoutSeconds",
  "startupProbe.failureThreshold",
  "ingress.annotations",
  "fetchFigures.seedTtlSecondsAfterFinished",
  "postgres.image.pullPolicy",
  "postgres.persistentVolumeClaimRetentionPolicy.whenDeleted",
  "postgres.persistentVolumeClaimRetentionPolicy.whenScaled",
  "trustedProxyHops",
  "figures.contact",
];

describe("new chart values are documented", () => {
  it.each(NEW_VALUES)("values.yaml defines %s", (path) => {
    expect(hasValue(path)).toBe(true);
  });

  it.each(NEW_VALUES)("the chart README names %s", (path) => {
    expect(README).toContain(`\`${path}\``);
  });
});
