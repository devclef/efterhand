import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { WALK_STEP_NAMES } from "./live-walk-helpers";
import {
  KEYBOARD_MATRIX_ENTRY,
  WALK_MATRIX,
  matrixRun,
  matrixShotNames,
  TAMPER_MATRIX,
  tamperShotNames,
  walkEnabled,
} from "./live-walk-matrix";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const REPLAY = "src/test/integration/live-walk.test.ts";

describe("WALK_MATRIX", () => {
  it("has eight runs: no figure and one figure, motion on and reduced, at each width", () => {
    expect(WALK_MATRIX).toHaveLength(8);
  });

  it("covers both widths with the expected variants", () => {
    const at = (width: number) =>
      WALK_MATRIX.filter((e) => e.width === width).map((e) => ({
        variant: e.variant,
        reduced: e.reduced,
      }));
    expect(at(1440)).toEqual([
      { variant: "no-figure", reduced: false },
      { variant: "no-figure", reduced: true },
      { variant: "one-figure", reduced: false },
      { variant: "one-figure", reduced: true },
    ]);
    expect(at(390)).toEqual(at(1440));
    expect(WALK_MATRIX.map((e) => [e.width, e.height])).toEqual([
      [1440, 900],
      [1440, 900],
      [1440, 900],
      [1440, 900],
      [390, 844],
      [390, 844],
      [390, 844],
      [390, 844],
    ]);
  });

  it("gives every run a unique id", () => {
    const ids = WALK_MATRIX.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("lists one Step_Shot per walk step for each run", () => {
    for (const entry of WALK_MATRIX) {
      const names = matrixShotNames(entry);
      expect(names).toHaveLength(WALK_STEP_NAMES.length);
      for (const name of names) {
        expect(name).toMatch(
          entry.reduced
            ? /^live-\d{2}-[a-z-]+-\d+x\d+-reduced\.png$/
            : /^live-\d{2}-[a-z-]+-\d+x\d+\.png$/,
        );
        expect(name).toContain(`-${entry.width}x${entry.height}`);
      }
    }
  });
});

describe("matrixRun", () => {
  it("picks a figure only for the one-figure variant", () => {
    const figures = WALK_MATRIX.map((e) => [e.variant, matrixRun(e).figure]);
    expect(figures).toEqual([
      ["no-figure", false],
      ["no-figure", false],
      ["one-figure", true],
      ["one-figure", true],
      ["no-figure", false],
      ["no-figure", false],
      ["one-figure", true],
      ["one-figure", true],
    ]);
  });

  it("takes width, height and motion from the entry", () => {
    for (const entry of WALK_MATRIX) {
      expect(matrixRun(entry)).toEqual({
        size: { width: entry.width, height: entry.height },
        reduced: entry.reduced,
        figure: entry.variant === "one-figure",
      });
    }
  });

  it("gives each width both a no-figure and a one-figure run", () => {
    for (const width of [1440, 390]) {
      const runs = WALK_MATRIX.filter((e) => e.width === width).map(
        (e) => matrixRun(e).figure,
      );
      expect(runs).toContain(false);
      expect(runs).toContain(true);
    }
  });
});

describe("matrixShotNames with a step filter", () => {
  it("keeps only the named steps, in walk order", () => {
    const entry = WALK_MATRIX.find((e) => e.id === "390x844-one-figure");
    expect(entry).toBeDefined();
    const names = matrixShotNames(entry!, ["write", "seal", "remember"]);
    expect(names).toEqual([
      "live-01-write-390x844.png",
      "live-06-seal-390x844.png",
      "live-13-remember-390x844.png",
    ]);
  });

  it("names the reduced run with the -reduced suffix", () => {
    const entry = WALK_MATRIX.find(
      (e) => e.id === "1440x900-one-figure-reduced",
    );
    expect(entry).toBeDefined();
    expect(matrixShotNames(entry!, ["write"])).toEqual([
      "live-01-write-1440x900-reduced.png",
    ]);
  });
});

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

describe("live-walk.test.ts with WALK unset", () => {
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

describe("TAMPER_MATRIX (persona tamper runs)", () => {
  it("has four runs: both widths, motion on and reduced", () => {
    expect(TAMPER_MATRIX.map((e) => [e.width, e.reduced])).toEqual([
      [1440, false],
      [1440, true],
      [390, false],
      [390, true],
    ]);
  });

  it("gives every run a unique id", () => {
    const ids = TAMPER_MATRIX.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("names one tamper Step_Shot, numbered 19 and with -reduced when reduced", () => {
    expect(tamperShotNames(TAMPER_MATRIX[0])).toEqual([
      "live-19-tamper-1440x900.png",
    ]);
    expect(tamperShotNames(TAMPER_MATRIX[1])).toEqual([
      "live-19-tamper-1440x900-reduced.png",
    ]);
    expect(tamperShotNames(TAMPER_MATRIX[3])).toEqual([
      "live-19-tamper-390x844-reduced.png",
    ]);
  });
});

describe("full walk plan includes the new steps", () => {
  it("lists press-held, setting and tamper in the Step_Shot names", () => {
    const names = matrixShotNames(WALK_MATRIX[0]);
    expect(names.some((n) => n.includes("-press-held-"))).toBe(true);
    expect(names.some((n) => n.includes("-setting-"))).toBe(true);
    expect(names.some((n) => n.includes("-tamper-"))).toBe(true);
  });
});

describe("KEYBOARD_MATRIX_ENTRY (the keyboard seal run, Q1.3)", () => {
  it("is kept out of WALK_MATRIX, which still lists the eight mouse and touch runs", () => {
    expect(WALK_MATRIX).toHaveLength(8);
    expect(WALK_MATRIX.map((e) => e.id)).not.toContain(
      KEYBOARD_MATRIX_ENTRY.id,
    );
  });

  it("is the desktop no-figure run with motion on", () => {
    expect(KEYBOARD_MATRIX_ENTRY).toEqual({
      id: "1440x900-keyboard",
      width: 1440,
      height: 900,
      variant: "no-figure",
      reduced: false,
    });
    expect(matrixRun(KEYBOARD_MATRIX_ENTRY)).toEqual({
      size: { width: 1440, height: 900 },
      reduced: false,
      figure: false,
    });
  });

  it("plans the same Step_Shot names as the desktop mouse run, before the -keyboard suffix", () => {
    // The walk adds the -keyboard suffix when it saves a file (walkShotFor).
    const mouse = WALK_MATRIX.find((e) => e.id === "1440x900-no-figure");
    expect(mouse).toBeDefined();
    expect(matrixShotNames(KEYBOARD_MATRIX_ENTRY)).toEqual(
      matrixShotNames(mouse!),
    );
  });
});

describe("Step_Shot numbering in the matrix (Q1.3)", () => {
  it("numbers the one-figure desktop run 01 to 19 in WALK_STEP_NAMES order", () => {
    const entry = WALK_MATRIX.find((e) => e.id === "1440x900-one-figure");
    expect(entry).toBeDefined();
    const orders = matrixShotNames(entry!).map((name) => name.slice(0, 7));
    expect(orders).toEqual(
      WALK_STEP_NAMES.map(
        (_, index) => `live-${String(index + 1).padStart(2, "0")}`,
      ),
    );
  });
});
