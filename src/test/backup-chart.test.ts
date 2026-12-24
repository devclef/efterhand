import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

// Checks the database backup CronJob and its dump claim (issue 110). The
// render tests need Helm on PATH and are skipped without it. The script tests
// run the backup script from the template with sh, against a fake pg_dump and
// pg_restore, so they run without Helm. The script block holds no template
// expressions, so the template text is the script the pod runs; with Helm the
// render test also checks the rendered script is the same text.
const HELM_CHECK = spawnSync("helm", ["version"], { encoding: "utf8" });
const HELM_AVAILABLE = !HELM_CHECK.error && HELM_CHECK.status === 0;
const HELM_UNAVAILABLE_REASON = HELM_CHECK.error
  ? HELM_CHECK.error.message
  : `helm version exited with status ${String(HELM_CHECK.status)}`;
const SKIP_NOTE = HELM_AVAILABLE
  ? ""
  : ` (helm not on PATH: skipping backup render tests; ${HELM_UNAVAILABLE_REASON})`;
if (!HELM_AVAILABLE) {
  console.warn(
    `helm not on PATH: skipping backup render tests (${HELM_UNAVAILABLE_REASON})`,
  );
}

const CHART = fileURLToPath(
  new URL("../../deploy/helm/efterhand", import.meta.url),
);
const template = readFileSync(`${CHART}/templates/cronjob-backup.yaml`, "utf8");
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

// The literal block after the first `- |` line, dedented.
function scriptOf(text: string): string {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => /^\s*- \|\s*$/.test(line));
  if (start === -1) throw new Error("no `- |` script block");
  const header = indentOf(lines[start]);
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== "" && indentOf(line) <= header) break;
    body.push(line);
  }
  while (body.length > 0 && body[body.length - 1].trim() === "") body.pop();
  const indent = Math.min(
    ...body.filter((line) => line.trim() !== "").map(indentOf),
  );
  return body.map((line) => line.slice(indent)).join("\n") + "\n";
}

// Postgres image reference from values.yaml (repository:tag).
function postgresImage(): string {
  const block = values.slice(values.indexOf("\npostgres:\n"));
  const repository = /^ {4}repository: (\S+)$/m.exec(block)?.[1];
  const tag = /^ {4}tag: (\S+)$/m.exec(block)?.[1];
  if (!repository || !tag) throw new Error("postgres.image missing in values");
  return `${repository}:${tag.replace(/^"(.*)"$/, "$1")}`;
}

const SCRIPT = scriptOf(template);

describe("backup script text", () => {
  it("dumps in custom format to a temp name", () => {
    expect(SCRIPT).toMatch(/pg_dump -Fc /);
    expect(SCRIPT).toMatch(/--file "\$tmp"/);
    expect(SCRIPT).toMatch(/^tmp="\/backups\/\.efterhand-\$\{stamp\}\.dump\.tmp"$/m);
  });

  it("checks, then renames, then prunes, in that order", () => {
    const tmp = SCRIPT.indexOf('tmp="/backups/');
    const dump = SCRIPT.indexOf("pg_dump -Fc");
    const empty = SCRIPT.indexOf('[ ! -s "$tmp" ]');
    const list = SCRIPT.indexOf('pg_restore --list "$tmp"');
    const mv = SCRIPT.indexOf('mv "$tmp" "$final"');
    const prune = SCRIPT.indexOf('rm -f "$old"');
    for (const at of [tmp, dump, empty, list, mv, prune]) {
      expect(at).toBeGreaterThanOrEqual(0);
    }
    expect(tmp).toBeLessThan(dump);
    expect(dump).toBeLessThan(empty);
    expect(empty).toBeLessThan(list);
    expect(list).toBeLessThan(mv);
    expect(mv).toBeLessThan(prune);
  });

  it("prunes past BACKUP_RETENTION and the chart refuses a retention below 1", () => {
    expect(SCRIPT).toMatch(/tail -n "\+\$\(\(BACKUP_RETENTION \+ 1\)\)"/);
    expect(template).toMatch(/fail "backup\.retention must be at least 1"/);
  });

  it("never traces or prints the database URL", () => {
    expect(SCRIPT).toMatch(/^set -eu$/m);
    expect(SCRIPT).not.toMatch(/set -[a-z]*x/);
    expect(SCRIPT).not.toMatch(/echo[^\n]*BACKUP_DATABASE_URL/);
    expect(SCRIPT).not.toMatch(/printf[^\n]*BACKUP_DATABASE_URL/);
  });
});

describe.skipIf(!HELM_AVAILABLE)(`backup chart render${SKIP_NOTE}`, () => {
  let defaults = "";
  let enabled = "";
  let cronjob = "";

  beforeAll(() => {
    defaults = render();
    enabled = render(["--set", "backup.enabled=true"]);
    const docs = named(enabled, "CronJob", "efterhand-backup");
    expect(docs).toHaveLength(1);
    cronjob = docs[0];
  });

  it("renders no backup CronJob or claim by default", () => {
    expect(named(defaults, "CronJob", "efterhand-backup")).toHaveLength(0);
    expect(named(defaults, "PersistentVolumeClaim", "efterhand-backup")).toHaveLength(0);
  });

  it("forbids overlapping runs and does not retry", () => {
    expect(cronjob).toMatch(/^\s*concurrencyPolicy: Forbid$/m);
    expect(cronjob).toMatch(/^\s*backoffLimit: 0$/m);
    expect(cronjob).toMatch(/^\s*restartPolicy: Never$/m);
  });

  it("uses the Postgres image and tag from values", () => {
    expect(cronjob).toContain(`image: "${postgresImage()}"`);
    const tagged = render([
      "--set",
      "backup.enabled=true",
      "--set",
      "postgres.image.tag=16-alpine",
    ]);
    expect(named(tagged, "CronJob", "efterhand-backup")[0]).toMatch(
      /image: "postgres:16-alpine"/,
    );
  });

  it("runs the same script as the template", () => {
    expect(scriptOf(cronjob)).toBe(SCRIPT);
  });

  it("reads one Secret key, from existingSecret, and no other secrets", () => {
    const refs = cronjob.match(/secretKeyRef:/g) ?? [];
    expect(refs).toHaveLength(1);
    expect(cronjob).toMatch(
      /secretKeyRef:\s*\n\s*name: "efterhand"\s*\n\s*key: "MIGRATE_DATABASE_URL"/,
    );
    expect(cronjob).not.toMatch(/secretRef:/);
    expect(cronjob).not.toMatch(/^\s*secret:\s*$/m);
    expect(cronjob).not.toMatch(/secretName:/);

    const other = render([
      "--set",
      "backup.enabled=true",
      "--set",
      "existingSecret=other",
      "--set",
      "backup.databaseUrlSecretKey=DATABASE_URL",
    ]);
    expect(named(other, "CronJob", "efterhand-backup")[0]).toMatch(
      /secretKeyRef:\s*\n\s*name: "other"\s*\n\s*key: "DATABASE_URL"/,
    );
  });

  it("hardens the pod and container", () => {
    expect(cronjob).toMatch(/^\s*automountServiceAccountToken: false$/m);
    expect(cronjob.match(/runAsNonRoot: true/g) ?? []).toHaveLength(2);
    expect(cronjob).toMatch(/^\s*readOnlyRootFilesystem: true$/m);
    expect(cronjob).toMatch(/^\s*allowPrivilegeEscalation: false$/m);
    expect(cronjob).toMatch(/drop:\s*\n\s*- ALL/);
    expect(cronjob).toMatch(/type: RuntimeDefault/);
    expect(cronjob).toMatch(/mountPath: \/tmp/);
  });

  it("refuses a retention below 1", () => {
    const result = spawnSync(
      "helm",
      [
        "template",
        "efterhand",
        CHART,
        "--set",
        "backup.enabled=true",
        "--set",
        "backup.retention=0",
      ],
      { encoding: "utf8" },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/backup\.retention must be at least 1/);
  });

  it("keeps the dump claim on uninstall, with class and size from values", () => {
    const claims = named(enabled, "PersistentVolumeClaim", "efterhand-backup");
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatch(/helm\.sh\/resource-policy: keep/);
    expect(claims[0]).toMatch(/storage: 5Gi/);
    expect(claims[0]).not.toMatch(/storageClassName/);
    expect(cronjob).toMatch(/claimName: "efterhand-backup"/);

    const sized = render([
      "--set",
      "backup.enabled=true",
      "--set",
      "backup.storage.size=20Gi",
      "--set",
      "backup.storage.storageClassName=longhorn",
    ]);
    const claim = named(sized, "PersistentVolumeClaim", "efterhand-backup")[0];
    expect(claim).toMatch(/storage: 20Gi/);
    expect(claim).toMatch(/storageClassName: "longhorn"/);
  });

  it("mounts an existing claim instead of rendering one", () => {
    const manifest = render([
      "--set",
      "backup.enabled=true",
      "--set",
      "backup.storage.existingClaim=offsite-dumps",
    ]);
    expect(named(manifest, "PersistentVolumeClaim", "efterhand-backup")).toHaveLength(0);
    expect(named(manifest, "CronJob", "efterhand-backup")[0]).toMatch(
      /claimName: "offsite-dumps"/,
    );
  });
});

// Runs the script with /backups pointed at a temp folder. The fake pg_dump
// acts on FAKE_DUMP: ok writes a readable dump, fail writes half a file and
// exits 1 (after printing the URL to stderr, as libpq can), empty writes
// nothing. The fake pg_restore accepts only files that start with PGDMP.
const SH_AVAILABLE = spawnSync("sh", ["-c", "exit 0"]).status === 0;
const SECRET_URL = "postgres://owner:s3cret-pass@db:5432/efterhand";

describe.skipIf(!SH_AVAILABLE)("backup script run", () => {
  let root = "";

  afterEach(() => {
    if (root) rmSync(root, { recursive: true, force: true });
    root = "";
  });

  function setup(existing: string[]): { backups: string; bin: string } {
    root = mkdtempSync(join(tmpdir(), "efterhand-backup-"));
    const backups = join(root, "backups");
    const bin = join(root, "bin");
    mkdirSync(backups);
    mkdirSync(bin);
    for (const name of existing) {
      writeFileSync(join(backups, name), `PGDMP ${name}`);
    }
    writeFileSync(
      join(bin, "pg_dump"),
      [
        "#!/bin/sh",
        'out=""; url=""',
        "while [ $# -gt 0 ]; do",
        '  case "$1" in',
        '    --file) out="$2"; shift ;;',
        '    --dbname) url="$2"; shift ;;',
        "  esac",
        "  shift",
        "done",
        'case "$FAKE_DUMP" in',
        '  ok) printf "PGDMP new" > "$out" ;;',
        '  empty) : > "$out" ;;',
        '  fail) printf "PGD" > "$out"; echo "connection to $url failed" >&2; exit 1 ;;',
        "esac",
        "",
      ].join("\n"),
    );
    writeFileSync(
      join(bin, "pg_restore"),
      [
        "#!/bin/sh",
        '[ "$1" = "--list" ] || exit 2',
        'head -c 5 "$2" | grep -q PGDMP',
        "",
      ].join("\n"),
    );
    chmodSync(join(bin, "pg_dump"), 0o755);
    chmodSync(join(bin, "pg_restore"), 0o755);
    return { backups, bin };
  }

  function run(
    dirs: { backups: string; bin: string },
    mode: "ok" | "fail" | "empty",
    retention: number,
  ) {
    // Replace the two exact paths in one pass, so a temp folder under /tmp
    // is not rewritten a second time.
    const script = SCRIPT.replace(
      /\/backups|\/tmp\/backup\.err/g,
      (path) => (path === "/backups" ? dirs.backups : `${root}/backup.err`),
    );
    expect(script).toContain(`tmp="${dirs.backups}/.efterhand-`);
    expect(script).toContain(`err=${root}/backup.err`);
    return spawnSync("sh", ["-c", script], {
      encoding: "utf8",
      env: {
        NODE_ENV: "test",
        PATH: `${dirs.bin}:${process.env.PATH ?? "/usr/bin:/bin"}`,
        BACKUP_DATABASE_URL: SECRET_URL,
        BACKUP_RETENTION: String(retention),
        FAKE_DUMP: mode,
      },
    });
  }

  const OLD = "efterhand-20260101T033000Z.dump";

  it("keeps the existing good dump and exits non-zero when pg_dump fails", () => {
    const dirs = setup([OLD]);
    const result = run(dirs, "fail", 1);
    expect(result.status).not.toBe(0);
    expect(readdirSync(dirs.backups)).toEqual([OLD]);
    expect(readFileSync(join(dirs.backups, OLD), "utf8")).toBe(`PGDMP ${OLD}`);
    const log = `${result.stdout}${result.stderr}`;
    expect(log).toMatch(/backup failed: pg_dump exited with an error/);
    expect(log).not.toContain("s3cret-pass");
    expect(log).toContain("<database url>");
  });

  it("fails on an empty dump and leaves no temp file", () => {
    const dirs = setup([OLD]);
    const result = run(dirs, "empty", 1);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/backup failed: .*is empty/);
    expect(readdirSync(dirs.backups)).toEqual([OLD]);
  });

  it("removes only the oldest dumps after a good run", () => {
    const older = [
      "efterhand-20260101T033000Z.dump",
      "efterhand-20260102T033000Z.dump",
      "efterhand-20260103T033000Z.dump",
    ];
    const dirs = setup(older);
    const result = run(dirs, "ok", 3);
    expect(result.status).toBe(0);
    const left = readdirSync(dirs.backups).sort();
    expect(left).toHaveLength(3);
    expect(left).not.toContain(older[0]);
    expect(left).toContain(older[1]);
    expect(left).toContain(older[2]);
    const fresh = left.filter((name) => !older.includes(name));
    expect(fresh).toHaveLength(1);
    expect(fresh[0]).toMatch(/^efterhand-\d{8}T\d{6}Z\.dump$/);
    expect(readFileSync(join(dirs.backups, fresh[0]), "utf8")).toBe("PGDMP new");
    expect(existsSync(join(dirs.backups, `.${fresh[0]}.tmp`))).toBe(false);
    expect(result.stdout).toMatch(/removed efterhand-20260101T033000Z\.dump/);
    expect(result.stdout).not.toContain("s3cret-pass");
  });
});
