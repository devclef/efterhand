// scripts/migrate.mjs reads MIGRATE_DATABASE_URL, then DATABASE_URL. With
// neither set it must exit non-zero, name both variables and print no URL.
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

function runWithout(): ReturnType<typeof spawnSync> {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.DATABASE_URL;
  delete env.MIGRATE_DATABASE_URL;
  return spawnSync(process.execPath, ["scripts/migrate.mjs"], {
    env,
    encoding: "utf8",
    timeout: 30_000,
  });
}

describe("scripts/migrate.mjs without a connection string", () => {
  it("exits 1 and names both variables", () => {
    const result = runWithout();
    expect(result.status).toBe(1);
    const stderr = String(result.stderr);
    expect(stderr).toContain("MIGRATE_DATABASE_URL");
    expect(stderr).toMatch(/(^|[^_])DATABASE_URL/);
    expect(String(result.stdout)).toBe("");
  });

  it("prints no connection string", () => {
    const result = runWithout();
    expect(String(result.stderr)).not.toMatch(/postgres(ql)?:\/\//);
  });
});
