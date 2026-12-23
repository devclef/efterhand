import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { walkEnabled } from "./live-walk-matrix";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const REPLAY = "src/test/integration/press-test.test.ts";

describe("walkEnabled", () => {
  it("is false when WALK is unset, so the replay is skipped", () => {
    expect(walkEnabled({})).toBe(false);
  });

  it("is false for any value other than exactly 1", () => {
    expect(walkEnabled({ WALK: "" })).toBe(false);
    expect(walkEnabled({ WALK: "true" })).toBe(false);
    expect(walkEnabled({ WALK: "0" })).toBe(false);
  });

  it("is true only when WALK is 1", () => {
    expect(walkEnabled({ WALK: "1" })).toBe(true);
  });
});

describe("press-test.test.ts with WALK unset", () => {
  it("is skipped, runs no browser step, and exits 0", () => {
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.WALK;
    delete env.WALK_VARIANT;
    const run = spawnSync(
      process.execPath,
      [
        "node_modules/vitest/vitest.mjs",
        "run",
        "--project",
        "integration",
        REPLAY,
      ],
      { cwd: ROOT, env, encoding: "utf8", timeout: 230_000 },
    );
    const output = `${run.stdout}\n${run.stderr}`.replace(
      /\u001b\[[0-9;]*m/g,
      "",
    );
    expect(run.error).toBeUndefined();
    expect(run.status).toBe(0);
    expect(output).toMatch(/Tests\s+\d+ skipped \(\d+\)/);
    expect(output).not.toMatch(/\d+ passed/);
    expect(output).not.toMatch(/\bfailed\b/);
    // It starts a second vitest, which takes longer than the default 5 s on a busy machine.
  }, 240_000);
});
