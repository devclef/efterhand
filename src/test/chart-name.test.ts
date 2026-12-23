import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Checks the chart carries the efterhand name (issue 27). The file checks
// read the chart as text, by its fixed layout, since the chart tests have no
// YAML parser. The render check needs Helm on PATH and is skipped without it.
const HELM_CHECK = spawnSync("helm", ["version"], { encoding: "utf8" });
const HELM_AVAILABLE = !HELM_CHECK.error && HELM_CHECK.status === 0;
const HELM_UNAVAILABLE_REASON = HELM_CHECK.error
  ? HELM_CHECK.error.message
  : `helm version exited with status ${String(HELM_CHECK.status)}`;
const SKIP_NOTE = HELM_AVAILABLE
  ? ""
  : ` (helm not on PATH: skipping chart render tests; ${HELM_UNAVAILABLE_REASON})`;
if (!HELM_AVAILABLE) {
  console.warn(
    `helm not on PATH: skipping chart-name render tests (${HELM_UNAVAILABLE_REASON})`,
  );
}

const CHART = fileURLToPath(
  new URL("../../deploy/helm/efterhand", import.meta.url),
);
const PACKAGE_JSON = fileURLToPath(
  new URL("../../package.json", import.meta.url),
);

const chartYaml = readFileSync(join(CHART, "Chart.yaml"), "utf8");
const valuesYaml = readFileSync(join(CHART, "values.yaml"), "utf8");

// The value of a top-level `key: value` line, without quotes.
function topLevel(text: string, key: string): string | undefined {
  const match = new RegExp(`^${key}:[ \\t]*(.*)$`, "m").exec(text);
  if (!match) return undefined;
  return match[1]
    .trim()
    .replace(/^"(.*)"$/, "$1")
    .replace(/^'(.*)'$/, "$1");
}

// Every file under templates/, with its path relative to the chart.
function templateFiles(dir = join(CHART, "templates")): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? templateFiles(join(dir, entry.name))
      : [join(dir, entry.name)],
  );
}

describe("Chart.yaml", () => {
  it("names the chart efterhand", () => {
    expect(topLevel(chartYaml, "name")).toBe("efterhand");
  });

  it("sets appVersion to the package.json version", () => {
    const pkg = JSON.parse(readFileSync(PACKAGE_JSON, "utf8")) as {
      version: string;
    };
    expect(topLevel(chartYaml, "appVersion")).toBe(pkg.version);
  });
});

describe("templates", () => {
  it("define and include no revenant.* helper", () => {
    const files = templateFiles();
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/define\s+"revenant\./);
      expect(text, file).not.toMatch(/(include|template)\s+"revenant\./);
    }
  });
});

describe("values.yaml defaults", () => {
  // The host name itself is not written here (no host names in tests); the
  // checks pin it to an efterhand.* name and keep the three values in step.
  it("defaults host, rpId and appOrigin to the efterhand host", () => {
    const host = topLevel(valuesYaml, "host");
    expect(host).toMatch(/^efterhand\.[a-z]+$/);
    expect(topLevel(valuesYaml, "rpId")).toBe(host);
    expect(topLevel(valuesYaml, "appOrigin")).toBe(`https://${String(host)}`);
  });

  it("defaults existingSecret to efterhand", () => {
    expect(topLevel(valuesYaml, "existingSecret")).toBe("efterhand");
  });

  it("documents nameOverride and fullnameOverride", () => {
    for (const key of ["nameOverride", "fullnameOverride"]) {
      // The key is present with a `# --` comment block right above it.
      expect(valuesYaml).toMatch(
        new RegExp(`^# -- .*\\n(?:#.*\\n)*${key}:`, "m"),
      );
    }
  });
});

describe("tracked files", () => {
  // Owner-only paths (.kiro/, .github/, docs/, scripts/check.sh) may still
  // name the old chart path; every other tracked file must not. The needle is
  // split so this file does not match itself.
  it("name no old chart path outside owner-only paths", () => {
    const needle = ["deploy", "helm", "revenant"].join("/");
    const result = spawnSync(
      "git",
      [
        "grep",
        "-n",
        "--fixed-strings",
        needle,
        "--",
        ":!.kiro",
        ":!.github",
        ":!docs",
        ":!scripts/check.sh",
      ],
      {
        encoding: "utf8",
        cwd: fileURLToPath(new URL("../..", import.meta.url)),
      },
    );
    // git grep exits 1 when nothing matches and 0 when something does.
    expect(result.error).toBeUndefined();
    expect(result.stdout).toBe("");
    expect(result.status).toBe(1);
  });
});

describe.skipIf(!HELM_AVAILABLE)(`helm template${SKIP_NOTE}`, () => {
  it("fails with a clear message when host and rpId differ", () => {
    const result = spawnSync(
      "helm",
      [
        "template",
        "efterhand",
        CHART,
        "--set",
        "host=one.example.test",
        "--set",
        "rpId=two.example.test",
      ],
      { encoding: "utf8" },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("must be equal");
    expect(result.stderr).toContain("passkeys are bound to rpId");
  });
});
