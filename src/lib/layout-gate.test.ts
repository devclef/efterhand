import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { EventEmitter } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildGateArgs, GATE_BASELINE, main, serverEnv, stageStaticAssets } from "../../tools/qa/layout-gate.mjs";
import { readBlockersFile } from "../../tools/qa/layout-scope.mjs";

const spawnMock = vi.hoisted(() => vi.fn());

vi.mock("node:child_process", () => ({ spawn: spawnMock }));

type FakeChild = EventEmitter & {
  exitCode: number | null;
  signalCode: string | null;
  killSignals: string[];
  kill: (signal: string) => boolean;
};

/**
 * A stand-in for a spawned process. Scripts exit on their own with the code
 * `exitCodes` gives for their first argument. The app server (no entry in
 * `exitCodes`) stays up until it is killed, then exits with the signal.
 */
function fakeChild(args: string[], exitCodes: Record<string, number>): FakeChild {
  const child = new EventEmitter() as FakeChild;
  child.exitCode = null;
  child.signalCode = null;
  child.killSignals = [];
  child.kill = (signal: string) => {
    child.killSignals.push(signal);
    setImmediate(() => {
      child.signalCode = signal;
      child.emit("exit", null, signal);
    });
    return true;
  };
  const key = args[0] ?? "";
  if (key in exitCodes) {
    setImmediate(() => {
      child.exitCode = exitCodes[key];
      child.emit("exit", exitCodes[key], null);
    });
  }
  return child;
}

describe("buildGateArgs", () => {
  it("runs the gate at 1440x900 and 390x844", () => {
    const args = buildGateArgs({});
    const i = args.indexOf("--sizes");
    expect(i).toBeGreaterThan(-1);
    expect(args[i + 1]).toBe("1440x900,390x844");
  });

  it("takes the Chromium path from CHROMIUM_PATH", () => {
    const args = buildGateArgs({ CHROMIUM_PATH: "/usr/bin/chromium" });
    const i = args.indexOf("--chromium");
    expect(i).toBeGreaterThan(-1);
    expect(args[i + 1]).toBe("/usr/bin/chromium");
  });

  it("omits --chromium when CHROMIUM_PATH is unset", () => {
    expect(buildGateArgs({})).not.toContain("--chromium");
  });

  it("asks layout-check to seal fresh QA letters for the opening walks", () => {
    expect(buildGateArgs({})).toContain("--seed-letters");
  });

  it("never contains --require", () => {
    expect(buildGateArgs({})).not.toContain("--require");
    expect(buildGateArgs({ CHROMIUM_PATH: "/usr/bin/chromium" })).not.toContain("--require");
  });

  it("passes the committed main baseline, so only new blockers fail", () => {
    expect(existsSync(GATE_BASELINE)).toBe(true);
    const args = buildGateArgs({});
    const i = args.indexOf("--baseline");
    expect(i).toBeGreaterThan(-1);
    expect(args[i + 1]).toBe(GATE_BASELINE);
  });

  it("omits --baseline when there is no baseline file", () => {
    expect(buildGateArgs({}, { baseline: null })).not.toContain("--baseline");
  });

  it("saves the run's blockers when LAYOUT_GATE_SAVE is set", () => {
    const args = buildGateArgs({ LAYOUT_GATE_SAVE: "/tmp/b.json" });
    const i = args.indexOf("--save-blockers");
    expect(args[i + 1]).toBe("/tmp/b.json");
    expect(buildGateArgs({})).not.toContain("--save-blockers");
  });

  it("keeps a baseline file layout-check can read", () => {
    const data = readBlockersFile(JSON.parse(readFileSync(GATE_BASELINE, "utf8")));
    expect(data.blockers.length).toBeGreaterThan(0);
    expect(data.blockers.every((b: { level?: string }) => b.level === "blocker")).toBe(true);
  });
});

describe("serverEnv", () => {
  // Without a valid RP_ID /seal renders its unavailable state, so the seal walk
  // never reached Keep and CT1, UQ1 and SF1 there measured nothing (spec 17 D2 regression).
  it("serves the app with RP_ID localhost and APP_ORIGIN on the gate's port", () => {
    const env = serverEnv(4321, { DATABASE_URL: "postgres://x" });
    expect(env.RP_ID).toBe("localhost");
    expect(env.APP_ORIGIN).toBe("http://localhost:4321");
    expect(env.PORT).toBe("4321");
    expect(env.HOSTNAME).toBe("127.0.0.1");
    expect(env.DATABASE_URL).toBe("postgres://x");
  });

  // /seal shows the sealing flow only with REAL_SEALING=on (issue #39). Only this
  // QA server sets it, so the app gains no new read of the flag.
  it("turns REAL_SEALING on for the QA server, whatever the caller set", () => {
    expect(serverEnv(4321, {}).REAL_SEALING).toBe("on");
    expect(serverEnv(4321, { REAL_SEALING: "off" }).REAL_SEALING).toBe("on");
  });

  it("overrides a caller's RP_ID and APP_ORIGIN, which the gate's origin could not use", () => {
    const env = serverEnv(4321, { RP_ID: "letters.example.invalid", APP_ORIGIN: "https://letters.example.invalid" });
    expect(env.RP_ID).toBe("localhost");
    expect(env.APP_ORIGIN).toBe("http://localhost:4321");
  });
});

// A throwaway database name the QA letter helper accepts. Nothing connects to it here.
const QA_ENV = { DATABASE_URL: "postgres://postgres:ci@db.example.invalid:5432/efterhand_test" };

describe("main", () => {
  beforeEach(() => {
    spawnMock.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
    // Every health probe answers 200, so the server is treated as ready.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("ok", { status: 200 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns the layout-check exit code and stops the server when layout-check fails", async () => {
    const spawned: { args: string[]; child: FakeChild }[] = [];
    spawnMock.mockImplementation((_cmd: string, args: string[]) => {
      const child = fakeChild(args, {
        "scripts/migrate.mjs": 0,
        "tools/qa/layout-check.mjs": 3,
      });
      spawned.push({ args, child });
      return child;
    });

    const code = await main(QA_ENV);

    expect(code).toBe(3);
    const layoutCheck = spawned.find((s) => s.args[0] === "tools/qa/layout-check.mjs");
    expect(layoutCheck?.child.exitCode).toBe(3);
    const server = spawned.find((s) => s.args[0] === ".next/standalone/server.js");
    expect(server).toBeDefined();
    expect(server?.child.killSignals).toEqual(["SIGTERM"]);
    expect(server?.child.signalCode).toBe("SIGTERM");
  });

  it("points layout-check at the localhost origin the server is configured for", async () => {
    const spawned: { args: string[]; child: FakeChild }[] = [];
    spawnMock.mockImplementation((_cmd: string, args: string[]) => {
      const child = fakeChild(args, {
        "scripts/migrate.mjs": 0,
        "tools/qa/layout-check.mjs": 0,
      });
      spawned.push({ args, child });
      return child;
    });

    await main(QA_ENV);

    const server = spawnMock.mock.calls.find((c) => c[1][0] === ".next/standalone/server.js");
    const origin = server?.[2]?.env?.APP_ORIGIN as string;
    expect(origin).toMatch(/^http:\/\/localhost:\d+$/);
    const layoutCheck = spawned.find((s) => s.args[0] === "tools/qa/layout-check.mjs");
    const url = layoutCheck?.args[layoutCheck.args.indexOf("--url") + 1];
    expect(url).toBe(origin);
  });
});

describe("main without the persona letters (issue #39)", () => {
  beforeEach(() => {
    spawnMock.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("ok", { status: 200 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("runs migrations and layout-check with --seed-letters, and never seal-personas", async () => {
    const spawned: string[][] = [];
    spawnMock.mockImplementation((_cmd: string, args: string[]) => {
      spawned.push(args);
      return fakeChild(args, { "scripts/migrate.mjs": 0, "tools/qa/layout-check.mjs": 0 });
    });

    expect(await main(QA_ENV)).toBe(0);

    const scripts = spawned.map((a) => a[0]);
    expect(scripts).toContain("scripts/migrate.mjs");
    expect(scripts.some((a) => a.includes("seal-personas"))).toBe(false);
    const check = spawned.find((a) => a[0] === "tools/qa/layout-check.mjs");
    expect(check).toContain("--seed-letters");
  });

  it("refuses a database whose name has no test or qa, before it starts anything", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const url = "postgres://postgres:secret@db.example.invalid:5432/efterhand";

    expect(await main({ DATABASE_URL: url })).toBe(1);

    expect(spawnMock).not.toHaveBeenCalled();
    const printed = errors.mock.calls.flat().join("\n");
    expect(printed).toMatch(/must contain "test" or "qa"/);
    expect(printed).not.toContain("secret");
  });

  it("does not name seal-personas or the persona letters in its source", () => {
    const source = readFileSync(fileURLToPath(new URL("../../tools/qa/layout-gate.mjs", import.meta.url)), "utf8");
    expect(source).not.toMatch(/seal-personas|personas/);
  });
});

describe("stageStaticAssets", () => {
  it("copies .next/static and public into the standalone folder", async () => {
    const root = await mkdtemp(join(tmpdir(), "gate-static-"));
    try {
      await mkdir(join(root, ".next", "static", "chunks"), { recursive: true });
      await writeFile(join(root, ".next", "static", "chunks", "a.css"), "body{}");
      await mkdir(join(root, "public"), { recursive: true });
      await writeFile(join(root, "public", "favicon.ico"), "x");

      await stageStaticAssets(root);

      const css = await readFile(join(root, ".next", "standalone", ".next", "static", "chunks", "a.css"), "utf8");
      expect(css).toBe("body{}");
      expect(existsSync(join(root, ".next", "standalone", "public", "favicon.ico"))).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("skips sources that do not exist", async () => {
    const root = await mkdtemp(join(tmpdir(), "gate-static-"));
    try {
      await expect(stageStaticAssets(root)).resolves.toBeUndefined();
      expect(existsSync(join(root, ".next", "standalone"))).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("preserved layout-check verdicts", () => {
  // The gate runs tools/qa/layout-check.mjs unchanged, so its verdict rows must stay.
  // These checks read the source; they do not run a browser.
  const layoutCheckSource = readFileSync(
    fileURLToPath(new URL("../../tools/qa/layout-check.mjs", import.meta.url)),
    "utf8",
  );

  for (const id of ["R10.1", "R10.6", "R14.3", "R5.4"]) {
    it(`still has the ${id} verdict`, () => {
      expect(layoutCheckSource).toContain(`"${id}"`);
    });
  }

  for (const id of ["NB1", "GC1", "DL1", "PV1"]) {
    it(`still emits the ${id} verdict row`, () => {
      expect(layoutCheckSource).toContain(`verdictRow("${id}"`);
    });
  }

  // The NB1, GC1, DL1 and PV1 verdict helpers have unit tests in their own test file.
  const spec15TestSource = readFileSync(
    fileURLToPath(new URL("./layout-check-spec15-rows.test.ts", import.meta.url)),
    "utf8",
  );

  for (const helper of ["nb1Failures", "gc1Failures", "dl1Failures", "pv1Failures"]) {
    it(`keeps the ${helper} verdict tests`, () => {
      expect(spec15TestSource).toContain(`describe("${helper}"`);
    });
  }
});
