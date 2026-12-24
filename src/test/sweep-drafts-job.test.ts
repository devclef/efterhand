import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Sql } from "postgres";
import { describe, expect, it, vi } from "vitest";

import { DRAFT_LIFETIME_MS } from "@/lib/letter-store/draft-rules";

import { runSweepJob, sweepDrafts } from "../../scripts/jobs/sweep-drafts";

// Checks for the draft sweep job (issue 111): it shares DRAFT_LIFETIME_MS with
// the app's draft store, touches only letter_drafts, and prints no row data.

function read(rel: string): string {
  return readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
}

const jobSource = read("../../scripts/jobs/sweep-drafts.ts");
const draftsSource = read("../lib/letter-store/drafts.ts");

/** The source with comments removed, so only code is checked. */
function code(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

const CLOCK = new Date("2027-04-10T12:00:00.000Z");
// Clearly fake values that must never reach the output.
const SECRET_ID = "draft-id-should-not-print";
const DRIVER_TEXT = "driver says postgres://user:pw@db/x";

interface Call {
  text: string;
  values: unknown[];
}

function mockSql(options: { deleted?: number; failOn?: RegExp } = {}) {
  const calls: Call[] = [];
  const tx = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join("$");
    calls.push({ text, values });
    if (options.failOn?.test(text)) {
      return Promise.reject(new Error(`${DRIVER_TEXT} ${SECRET_ID}`));
    }
    if (/clock_timestamp\(\)/.test(text)) {
      return Promise.resolve([{ now: CLOCK }]);
    }
    const rows = Object.assign([{ id: SECRET_ID }], {
      count: options.deleted ?? 0,
    });
    return Promise.resolve(rows);
  };
  const end = vi.fn(() => Promise.resolve());
  const sql = {
    begin: vi.fn((cb: (t: typeof tx) => Promise<unknown>) => cb(tx)),
    end,
  };
  return { sql: sql as unknown as Sql, calls, end, begin: sql.begin };
}

describe("sweep-drafts job: draft lifetime", () => {
  it("imports DRAFT_LIFETIME_MS from draft-rules, like drafts.ts", () => {
    const binding =
      /import\s*\{[^}]*\bDRAFT_LIFETIME_MS\b[^}]*\}\s*from\s*"@\/lib\/letter-store\/draft-rules"/;
    expect(jobSource).toMatch(binding);
    expect(draftsSource).toMatch(binding);
  });

  it("has no other duration literal in its code", () => {
    const body = code(jobSource);
    // No large or underscored number, and no SQL interval.
    expect(body).not.toMatch(/\b\d[\d_]{3,}\b/);
    expect(body).not.toMatch(/\binterval\b/i);
    expect(body).not.toMatch(/\b(minutes?|hours?|seconds?|days?)\b/i);
    // Only the shared binding defines the lifetime.
    expect(body).not.toMatch(/DRAFT_LIFETIME_MS\s*=/);
  });

  it("uses now - DRAFT_LIFETIME_MS from clock_timestamp() as the cutoff", async () => {
    const { sql, calls, begin } = mockSql({ deleted: 3 });
    await expect(sweepDrafts(sql)).resolves.toBe(3);
    expect(begin).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(2);
    expect(calls[0].text).toMatch(/clock_timestamp\(\)/);
    expect(calls[1].values).toEqual([
      new Date(CLOCK.getTime() - DRAFT_LIFETIME_MS).toISOString(),
    ]);
  });
});

describe("sweep-drafts job: SQL", () => {
  it("names only letter_drafts and only deletes", async () => {
    const { sql, calls } = mockSql();
    await sweepDrafts(sql);
    const del = calls[1].text;
    expect(del).toMatch(/DELETE FROM letter_drafts/);
    expect(del).toMatch(/FOR UPDATE SKIP LOCKED/);
    const tables = [...del.matchAll(/\b(?:FROM|JOIN|INTO|UPDATE)\s+(\w+)/gi)]
      .map((m) => m[1].toLowerCase())
      .filter((name) => name !== "skip");
    expect(new Set(tables)).toEqual(new Set(["letter_drafts"]));
    for (const call of calls) {
      expect(call.text).not.toMatch(/\b(INSERT|TRUNCATE|DROP|ALTER)\b/i);
      expect(call.text).not.toMatch(/\bletters\b|\bopenings\b|\bfigures?\b/i);
    }
  });
});

describe("sweep-drafts job: output", () => {
  it("logs one line with only the count", async () => {
    const { sql, end } = mockSql({ deleted: 7 });
    const lines: string[] = [];
    const code = await runSweepJob({ connect: () => sql, log: (l) => lines.push(l) });
    expect(code).toBe(0);
    expect(lines).toEqual(["deleted 7 expired drafts"]);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it("logs a value-free line, closes and returns 1 when the sweep fails", async () => {
    const { sql, end } = mockSql({ failOn: /DELETE/ });
    const lines: string[] = [];
    const code = await runSweepJob({ connect: () => sql, log: (l) => lines.push(l) });
    expect(code).toBe(1);
    expect(lines).toEqual(["sweep-drafts failed: sweep"]);
    expect(end).toHaveBeenCalledTimes(1);
    const out = lines.join("\n");
    expect(out).not.toContain(SECRET_ID);
    expect(out).not.toContain("postgres://");
  });

  it("logs a value-free line and returns 1 when it cannot connect", async () => {
    const lines: string[] = [];
    const code = await runSweepJob({
      connect: () => {
        throw new Error(DRIVER_TEXT);
      },
      log: (l) => lines.push(l),
    });
    expect(code).toBe(1);
    expect(lines).toEqual(["sweep-drafts failed: database"]);
  });
});

describe("Dockerfile: sweep-drafts bundle", () => {
  it("copies dist/sweep-drafts.mjs into the runner's scripts/ as 1001", () => {
    const dockerfile = read("../../Dockerfile");
    const runner = dockerfile.slice(dockerfile.indexOf("FROM base AS runner"));
    expect(runner).toContain(
      "COPY --from=builder --chown=1001:1001 /app/dist/sweep-drafts.mjs ./scripts/sweep-drafts.mjs",
    );
  });

  it("builds the bundle in npm run build", () => {
    const pkg = JSON.parse(read("../../package.json")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts.build).toContain("node scripts/jobs/sweep-drafts.build.mjs");
    expect(pkg.scripts["sweep-drafts"]).toBe("node dist/sweep-drafts.mjs");
  });
});
