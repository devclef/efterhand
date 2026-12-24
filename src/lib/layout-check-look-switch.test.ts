// The look switch in tools/qa/layout-check.mjs (GitHub issue #118): a data-look="22" page gets
// S22-N1 to S22-N8 plus one note per skipped old look rule; a page without the attribute gets
// every rule as before, with the same IDs, output and gate blockers.
//
// The first part uses a stand-in page: it answers each in-page function the check passes to
// evaluate(), so no browser is needed. The last part runs the real sections (landing, checkTb1,
// checkPressContrast, walkWaitPath, checkSpec16Rows) in headless Chromium on the local fixture
// pages in src/test/fixtures/layout-look-switch/, which carry only the design.md hooks.

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";

import { chromium, type Browser, type BrowserContext } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  checkPressContrast,
  checkSpec16Rows,
  checkTb1,
  guard,
  landing,
  tb1OldReadings,
  WAIT_PATHS,
  walkWaitPath,
  lookGate,
  lookSkipNote,
  makeReport,
  runSize,
  OLD_LOOK_RULE_IDS,
  OLD_LOOK_RULES,
} from "../../tools/qa/layout-check.mjs";
import { blockerKey, matchBaseline, readBlockersFile } from "../../tools/qa/layout-scope.mjs";
import {
  isLook22,
  S22_N1_READ,
  S22_READ,
  S22_RULE_IDS,
} from "../../tools/qa/layout-rules-22.mjs";

type Line = { kind: string; text: string };
type Row = { level: string; size: string; stage: string | null; persona: string; check: string; name: string; detail: string };

const BASELINE_PATH = resolve(__dirname, "../../tools/qa/layout-gate-baseline.json");

/** Old rules the walk reaches through guard(), plus rules that are not look rules. */
const OTHER_RULES = ["X1", "BO1", "BC1", "PH", "CT1", "CW1", "FR1", "NT1", "FG1", "RF1"];
const EVERY_RULE = [...OLD_LOOK_RULE_IDS, ...OTHER_RULES];

/** A stand-in page. `look` is what isLook22 reads; s22 is what S22_READ finds. */
function fakePage({ look, s22 = {}, size = { width: 1440, height: 900 } }: { look: boolean; s22?: Record<string, string[]>; size?: { width: number; height: number } }) {
  let viewport = { ...size };
  const calls: string[] = [];
  return {
    calls,
    viewportSize: () => viewport,
    setViewportSize: async (v: { width: number; height: number }) => {
      viewport = { ...v };
    },
    evaluate: async (fn: unknown, arg?: { ids: string[] }) => {
      if (fn === isLook22) {
        calls.push("isLook22");
        return look;
      }
      if (fn === S22_READ) {
        calls.push("S22_READ");
        return Object.fromEntries((arg?.ids ?? []).map((id) => [id, s22[id] ?? []]));
      }
      if (fn === S22_N1_READ) {
        calls.push(`N1@${viewport.width}`);
        return { scrollWidth: viewport.width, clientWidth: viewport.width, width: viewport.width };
      }
      return undefined;
    },
  };
}

function setup(size = "1440x900", stage = "scene") {
  const lines: Line[] = [];
  const rep = makeReport((line: Line) => lines.push(line));
  const [w, h] = size.split("x").map(Number);
  const ctx: Record<string, unknown> = { size, w, h, rep, stage: null };
  rep.setContext(ctx);
  rep.stage(stage);
  return { lines, rep, ctx };
}

/** Runs every rule once through guard(), each adding one blocker row, as the walk does. */
async function runEveryRule(ctx: { rep: ReturnType<typeof makeReport> }, ran: string[]) {
  for (const id of EVERY_RULE) {
    await guard(ctx, id, async () => {
      ran.push(id);
      ctx.rep.add("blocker", id, `${id} measured a problem`);
    });
  }
}

describe('a data-look="22" page', () => {
  it("runs S22-N1 to S22-N8 at 1440x900, S22-N1 also at 320 px", async () => {
    const { rep, ctx } = setup("1440x900");
    const page = fakePage({ look: true, s22: { "S22-N2": ["2 h1 headings, need exactly 1"] } });
    expect(await lookGate(page, ctx)).toBe(true);
    expect(page.calls).toEqual(["isLook22", "S22_READ", "N1@1440", "N1@320"]);
    expect(page.viewportSize()).toEqual({ width: 1440, height: 900 });
    expect(rep.items.map((r: Row) => [r.check, r.detail])).toEqual([["S22-N2", "2 h1 headings, need exactly 1"]]);
    expect(rep.items[0].level).toBe("blocker");
  });

  it("prints one PASS row per S22 rule that passes, at 390x844 too", async () => {
    const { lines, ctx } = setup("390x844");
    await lookGate(fakePage({ look: true, size: { width: 390, height: 844 } }), ctx);
    const passed = lines.filter((l) => l.kind === "ok").map((l) => l.text.trim().split(/\s+/)[1]);
    expect(passed).toEqual(S22_RULE_IDS);
  });

  it("does not run the S22 rules at a size outside 1440x900 and 390x844", async () => {
    const { rep, ctx } = setup("360x640");
    const page = fakePage({ look: true, size: { width: 360, height: 640 } });
    expect(await lookGate(page, ctx)).toBe(true);
    expect(page.calls).toEqual(["isLook22"]);
    expect(rep.counts).toEqual({ blocker: 0, polish: 0, note: 0 });
  });

  it("reads the look and runs the S22 rules once per stage", async () => {
    const { ctx } = setup();
    const page = fakePage({ look: true });
    await lookGate(page, ctx);
    await lookGate(page, ctx);
    expect(page.calls.filter((c) => c === "isLook22")).toHaveLength(1);
    expect(page.calls.filter((c) => c === "S22_READ")).toHaveLength(1);
  });

  it("skips every old look rule with exactly one note per rule, and runs the others", async () => {
    const { lines, rep, ctx } = setup();
    await lookGate(fakePage({ look: true }), ctx);
    const ran: string[] = [];
    await runEveryRule(ctx as never, ran);
    await runEveryRule(ctx as never, ran);
    // A row an old look rule adds outside guard() is dropped too.
    rep.add("blocker", "GO1", "GO1 text overlaps the ghost", "ghost-overlap");
    expect(ran).toEqual([...OTHER_RULES, ...OTHER_RULES]);
    const notes = lines.filter((l) => l.kind === "note");
    expect(notes).toHaveLength(OLD_LOOK_RULE_IDS.length);
    for (const id of OLD_LOOK_RULE_IDS) {
      const mine = notes.filter((l) => l.text.trim().split(/\s+/)[1] === id);
      expect(mine, id).toHaveLength(1);
      expect(mine[0].text.endsWith(lookSkipNote(id))).toBe(true);
      expect(mine[0].text).toContain('data-look="22" is set');
    }
    expect(new Set(rep.items.map((r: Row) => r.check))).toEqual(new Set(OTHER_RULES));
  });

  it("names the ghost, soil, orange accent, serif, Scene, Top_Bar and old hook rules as old look rules", () => {
    expect(Object.keys(OLD_LOOK_RULES)).toEqual(["ghost", "soil", "orange accent", "serif and paper", "Scene", "Top_Bar", "landing layout", "Write desk", "Seal and Keep", "Remember and reveal"]);
    for (const id of ["G1", "GZ1", "GO1", "LG1", "F2", "NB1", "P1", "FONT1", "TB1", "B1.2"]) expect(OLD_LOOK_RULE_IDS).toContain(id);
    // Rules with no ghost or soil that read only old hooks (#118 review): skipped on new pages too.
    for (const id of ["SF1", "TT1", "UQ1", "WH1", "R14.3", "T1.6", "T2.1", "CTA1", "H1.6", "R5.4", "W", "S1"]) expect(OLD_LOOK_RULE_IDS).toContain(id);
    // Rules that hold for both looks keep running on a new page.
    for (const id of ["CT1", "CW1", "X1", "NT1", "FR1", "BO1", "BC1"]) expect(OLD_LOOK_RULE_IDS).not.toContain(id);
    for (const id of S22_RULE_IDS) expect(OLD_LOOK_RULE_IDS).not.toContain(id);
  });

  it("gives the old rules back on the next stage", async () => {
    const { rep, ctx } = setup();
    await lookGate(fakePage({ look: true }), ctx);
    rep.stage("recall");
    const ran: string[] = [];
    await runEveryRule(ctx as never, ran);
    expect(ran).toEqual(EVERY_RULE);
  });
});

describe("a page without data-look", () => {
  /** The output of every rule with the switch, and with no switch at all (the code before it). */
  async function both(size: string) {
    const before = setup(size);
    const ranBefore: string[] = [];
    await runEveryRule(before.ctx as never, ranBefore);

    const after = setup(size);
    const [w, h] = size.split("x").map(Number);
    const page = fakePage({ look: false, size: { width: w, height: h } });
    expect(await lookGate(page, after.ctx)).toBe(false);
    expect(page.calls).toEqual(["isLook22"]);
    const ranAfter: string[] = [];
    await runEveryRule(after.ctx as never, ranAfter);
    return { before, after, ranBefore, ranAfter };
  }

  for (const size of ["1440x900", "390x844", "360x640"]) {
    it(`runs the same rules with the same IDs and output at ${size}`, async () => {
      const { before, after, ranBefore, ranAfter } = await both(size);
      expect(ranAfter).toEqual(EVERY_RULE);
      expect(ranAfter).toEqual(ranBefore);
      expect(after.lines).toEqual(before.lines);
      expect(after.rep.items).toEqual(before.rep.items);
      expect(after.rep.counts).toEqual(before.rep.counts);
      expect(after.lines.some((l) => /S22-/.test(l.text))).toBe(false);
    });
  }

  it("treats a page that cannot be read as an old page", async () => {
    const { ctx } = setup();
    const page = { evaluate: async () => Promise.reject(new Error("page closed")) };
    expect(await lookGate(page, ctx)).toBe(false);
    const ran: string[] = [];
    await runEveryRule(ctx as never, ran);
    expect(ran).toEqual(EVERY_RULE);
  });
});

describe("the layout gate blockers for pages with no data-look", () => {
  const baseline = readBlockersFile(JSON.parse(readFileSync(BASELINE_PATH, "utf8")));
  const rows: Row[] = baseline.blockers;

  it("holds no S22 row: the baseline comes from pages without data-look", () => {
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(S22_RULE_IDS).not.toContain(row.check);
  });

  it("are the same blockers with the switch in place, all already on main", async () => {
    // Each baseline row is added again as the walk adds it, on a stage read as an old page.
    const replay = async (gate: boolean) => {
      const rep = makeReport(() => {});
      const ctx: Record<string, unknown> = { rep, stage: null };
      rep.setContext(ctx);
      for (const row of rows) {
        Object.assign(ctx, { size: row.size, persona: row.persona === "-" ? undefined : row.persona });
        rep.stage(row.stage);
        if (gate) await lookGate(fakePage({ look: false }), ctx);
        await guard(ctx, row.check, async () => rep.add(row.level, row.check, row.detail, row.name));
      }
      return rep.items as Row[];
    };
    const before = await replay(false);
    const after = await replay(true);
    expect(after).toEqual(before);
    expect(after.map(blockerKey)).toEqual(rows.map(blockerKey));
    const marked = matchBaseline(after, rows);
    expect(marked.fresh).toBe(0);
    expect(marked.onMain).toBe(rows.length);
  });
});

// --- The real sections on local fixture pages --------------------------------------------------
// The pages are served from a fake origin through context.route, with /base.css and /fonts/ from
// the spec 22 rule fixtures. Without a Chromium binary ($CHROMIUM_PATH, else /usr/bin/chromium)
// these tests are skipped; that is decided once, here, before any test runs.

const REPO = resolve(__dirname, "../..");
const FIXTURES = join(REPO, "src/test/fixtures/layout-look-switch");
const ORIGIN = "http://look-switch.fixture.test";
const CHROMIUM = process.env.CHROMIUM_PATH ?? (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : null);
const HAS_CHROMIUM = CHROMIUM !== null && existsSync(CHROMIUM);
const BROWSER_HOOK_TIMEOUT_MS = 120_000;
const SECTION_TIMEOUT_MS = 180_000;
const SIZE = "390x844";

const NEW_ROUTES: Record<string, string> = { "/": "home.html", "/seal": "seal.html", "/how-it-is-sealed": "how.html" };
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2" };

function fileFor(pathname: string, routes: Record<string, string>): string | null {
  if (pathname === "/base.css") return join(REPO, "src/test/fixtures/layout-22/base.css");
  if (pathname.startsWith("/fonts/") && !pathname.includes("..")) return join(REPO, "src/app/fonts", pathname.slice("/fonts/".length));
  return routes[pathname] ? join(FIXTURES, routes[pathname]) : null;
}

/** Rewrites a served page, for a test that needs a small variant of a fixture. */
type Edit = (html: string) => string;

async function serve(context: BrowserContext, routes: Record<string, string>, edit: Edit = (html) => html) {
  await context.route(`${ORIGIN}/**`, async (route) => {
    const file = fileFor(new URL(route.request().url()).pathname, routes);
    if (!file || !existsSync(file)) return route.fulfill({ status: 404, contentType: "text/html", body: "<!doctype html><title>Not found</title><h1>Not found</h1>" });
    const body = extname(file) === ".html" ? edit(readFileSync(file, "utf8")) : readFileSync(file);
    return route.fulfill({ status: 200, contentType: TYPES[extname(file)] ?? "application/octet-stream", body });
  });
}

type Seen = { kind: string; id: string; stage: string | null; text: string };

/** The printed lines as rows, each with the stage header printed above it. */
function seen(lines: Line[]): Seen[] {
  let stage: string | null = null;
  const out: Seen[] = [];
  for (const l of lines) {
    if (l.kind === "stage") {
      stage = l.text.replace(/^\s*\[[^\]]*\]\s*/, "");
      continue;
    }
    if (l.kind === "log") continue;
    out.push({ kind: l.kind, id: l.text.trim().split(/\s+/)[1], stage, text: l.text });
  }
  return out;
}

const skipNotes = (rows: Seen[], id: string) => rows.filter((r) => r.kind === "note" && r.id === id && r.text.includes(lookSkipNote(id)));
const s22At = (rows: Seen[], stage: string) => S22_RULE_IDS.filter((id) => rows.some((r) => r.id === id && r.stage === stage));

describe.skipIf(!HAS_CHROMIUM)("the real sections on fixture pages", { timeout: SECTION_TIMEOUT_MS }, () => {
  let browser: Browser;
  let shotsDir: string;

  beforeAll(async () => {
    browser = await chromium.launch({ executablePath: CHROMIUM ?? undefined, headless: true });
    shotsDir = mkdtempSync(join(tmpdir(), "look-switch-shots-"));
  }, BROWSER_HOOK_TIMEOUT_MS);

  afterAll(async () => {
    await browser?.close();
    if (shotsDir) rmSync(shotsDir, { recursive: true, force: true });
  }, BROWSER_HOOK_TIMEOUT_MS);

  /** A browser whose every new context serves `routes`, as the sections create their own. */
  const serving = (routes = NEW_ROUTES, edit?: Edit) => ({
    newContext: async (options?: Parameters<Browser["newContext"]>[0]) => {
      const context = await browser.newContext(options);
      await serve(context, routes, edit);
      return context;
    },
  });

  function sectionCtx() {
    const lines: Line[] = [];
    const rep = makeReport((line: Line) => lines.push(line));
    const [w, h] = SIZE.split("x").map(Number);
    const ctx: Record<string, unknown> = { size: SIZE, w, h, base: ORIGIN, rep, stage: null, required: new Set(), memo: {}, ghostHook: false, shotsDir };
    rep.setContext(ctx);
    return { lines, rep, ctx };
  }

  async function withContext<T>(routes: Record<string, string>, fn: (context: BrowserContext) => Promise<T>) {
    const context = await serving(routes).newContext({ viewport: { width: 390, height: 844 } });
    try {
      return await fn(context);
    } finally {
      await context.close();
    }
  }

  it("landing: the new Home gets its shot, the S22 rows and one note per old rule", async () => {
    const { lines, ctx } = sectionCtx();
    await withContext(NEW_ROUTES, (context) => landing(context, ctx));
    const rows = seen(lines);
    expect(s22At(rows, "scene")).toEqual(S22_RULE_IDS);
    expect(rows.some((r) => r.id === "shot" && r.stage === "scene")).toBe(true);
    for (const id of ["LG1", "F2", "NB1", "FT1", "LS1", "HC1", "CTA1", "H1.6", "LF1", "LF2", "H2.7", "HW1", "FONT1"]) {
      expect(skipNotes(rows, id), id).toHaveLength(1);
      expect(rows.filter((r) => r.id === id && r.kind !== "note"), id).toEqual([]);
    }
    // Rules that hold for both looks still measure the new Home.
    for (const id of ["X1", "NT1", "CT1"]) expect(rows.some((r) => r.id === id && r.kind !== "note"), id).toBe(true);
    expect(rows.some((r) => /not a scene/.test(r.text))).toBe(false);
  });

  it("landing: a page without data-look keeps the old note and gets no S22 row", async () => {
    const { lines, ctx } = sectionCtx();
    await withContext({ "/": "old-home.html" }, (context) => landing(context, ctx));
    const rows = seen(lines);
    expect(rows.some((r) => r.kind === "note" && r.id === "scene" && /not a scene/.test(r.text))).toBe(true);
    expect(rows.some((r) => r.id.startsWith("S22-"))).toBe(false);
    expect(rows.some((r) => r.text.includes('data-look="22" is set'))).toBe(false);
  });

  it("checkPressContrast: S22 rows on Letter, Questions and Seal; SF1 and TT1 skip once", async () => {
    const { lines, ctx } = sectionCtx();
    await withContext(NEW_ROUTES, (context) => checkPressContrast(context, ctx));
    const rows = seen(lines);
    for (const screen of ["letter", "questions", "seal"]) expect(s22At(rows, `seal/contrast / ${screen}`), screen).toEqual(S22_RULE_IDS);
    for (const id of ["SF1", "TT1"]) {
      expect(skipNotes(rows, id), id).toHaveLength(1);
      expect(rows.filter((r) => r.id === id && r.kind !== "note"), id).toEqual([]);
    }
    expect(rows.some((r) => r.id === "CT1" && r.kind === "ok" && r.stage === "seal/contrast / seal")).toBe(true);
  });

  it("walkWaitPath: S22 rows on every seal screen up to Sealed; UQ1, SF1 and WH1 skip once", async () => {
    const { lines, rep, ctx } = sectionCtx();
    rep.stage("seal/keep");
    await walkWaitPath(serving(), ctx, WAIT_PATHS[0]);
    const rows = seen(lines);
    for (const screen of ["letter", "questions", "seal", "confirm", "sealed"]) expect(s22At(rows, `seal/keep / ${screen}`), screen).toEqual(S22_RULE_IDS);
    for (const id of ["UQ1", "SF1", "WH1"]) {
      expect(skipNotes(rows, id), id).toHaveLength(1);
      expect(rows.filter((r) => r.id === id && r.kind !== "note"), id).toEqual([]);
    }
    expect(rows.some((r) => r.id === "CT1" && r.kind === "ok" && r.stage === "seal/keep / sealed")).toBe(true);
    expect(rows.some((r) => /was not reached/.test(r.text))).toBe(false);
  });

  // seal-backup-only.html with the Backup key only box renamed. The Sealed screen keeps key-saved.
  const BACKUP_ONLY_PATH = WAIT_PATHS.find((p: { passkey: boolean }) => !p.passkey);
  const backupOnlyWalk = async (box: string) => {
    const { lines, rep, ctx } = sectionCtx();
    rep.stage("seal/keep");
    const edit: Edit = (html) => html.replaceAll("no-backup-understood", box);
    await walkWaitPath(serving({ "/seal": "seal-backup-only.html" }, edit), ctx, BACKUP_ONLY_PATH);
    return { lines, stages: new Set(seen(lines).map((r) => r.stage)) };
  };
  const BACKUP_ONLY_HOME = `seal/keep (${BACKUP_ONLY_PATH?.label})`;

  for (const box of ["no-backup-understood", "key-saved"]) {
    it(`walkWaitPath: Backup key only with name="${box}" goes on to Sealed`, async () => {
      const { lines, stages } = await backupOnlyWalk(box);
      expect(stages).toContain(`${BACKUP_ONLY_HOME} / backup-only`);
      expect(stages).toContain(`${BACKUP_ONLY_HOME} / sealed`);
      expect(lines.some((l) => /was not reached/.test(l.text))).toBe(false);
    });
  }

  it("walkWaitPath: Backup key only with neither box stops and names both", async () => {
    const { lines, stages } = await backupOnlyWalk("some-other-box");
    expect(stages).not.toContain(`${BACKUP_ONLY_HOME} / sealed`);
    const stop = lines.filter((l) => l.kind === "blocker" && /was not reached/.test(l.text));
    expect(stop.length).toBeGreaterThan(0);
    for (const l of stop) expect(l.text).toContain('neither [name="no-backup-understood"] nor [name="key-saved"] is visible');
  });

  // /letters and /open are new pages here; the unknown-letter page is new or old per test.
  const walkRows = async (size: string, sizes: string[], sizesGiven: boolean, letterPage: string) => {
    const lines: Line[] = [];
    const rep = makeReport((line: Line) => lines.push(line));
    const routes = { "/letters": "home.html", "/open": "home.html", "/l/layoutcheck-unknown-id": letterPage };
    const opts = { sizes, sizesGiven, onlySizes: null, stages: ["letters", "letter-page"], shots: shotsDir, required: new Set() };
    await runSize(serving(routes), ORIGIN, size, opts, rep);
    return seen(lines);
  };
  const DEFAULTS = ["1366x800", "390x844"];
  const at = (rows: Seen[], size: string) => rows.filter((r) => r.text.includes(` ${size} `));

  it("runSize: a default walk adds only the S22 rows at 1440x900 on new pages, once per page", async () => {
    const rows = await walkRows(SIZE, DEFAULTS, false, "home.html");
    const added = at(rows, "1440x900");
    for (const stage of ["letter-page", "letters", "open"]) {
      expect(added.filter((r) => r.stage === stage).map((r) => r.id), stage).toEqual(S22_RULE_IDS);
    }
    expect(added).toHaveLength(3 * S22_RULE_IDS.length);
    // The rest is what the walk prints with the same sizes given by hand.
    expect(rows.filter((r) => !added.includes(r))).toEqual(await walkRows(SIZE, DEFAULTS, true, "home.html"));
    // The other default sizes do not read the page at 1440x900 again.
    expect(at(await walkRows("1366x800", DEFAULTS, false, "home.html"), "1440x900")).toEqual([]);
  });

  it("runSize: an old page gets the same rows with default and with given sizes", async () => {
    const ofPage = (rows: Seen[]) => rows.filter((r) => r.stage === "letter-page");
    const rows = ofPage(await walkRows(SIZE, DEFAULTS, false, "how.html"));
    expect(rows.length).toBeGreaterThan(0);
    expect(at(rows, "1440x900")).toEqual([]);
    expect(rows).toEqual(ofPage(await walkRows(SIZE, DEFAULTS, true, "how.html")));
  });

  it("checkTb1: the new pages are left out with one TB1 note; the old page is still read", async () => {
    const lines: Line[] = [];
    const rep = makeReport((line: Line) => lines.push(line));
    await checkTb1(serving(), ORIGIN, SIZE, rep, new Set());
    const rows = seen(lines);
    const notes = rows.filter((r) => r.kind === "note" && r.id === "TB1" && r.text.includes(lookSkipNote("TB1")));
    expect(notes).toHaveLength(1);
    expect(rows.some((r) => r.id === "TB1" && r.kind === "ok" && /1 readings/.test(r.text))).toBe(true);
    expect(rows.filter((r) => r.kind === "blocker")).toEqual([]);
  });

  it("checkSpec16Rows: R5.4 and R14.3 skip once per stage; the Seal stage gets S22 rows", async () => {
    const lines: Line[] = [];
    const rep = makeReport((line: Line) => lines.push(line));
    await checkSpec16Rows(serving(), ORIGIN, SIZE, rep, new Set(), { stages: ["landing", "seal"] });
    const rows = seen(lines);
    for (const calm of ["off", "on"]) {
      expect(skipNotes(rows, "R5.4").filter((r) => r.stage === `hero calm=${calm}`), calm).toHaveLength(1);
      expect(skipNotes(rows, "R14.3").filter((r) => r.stage === `seal calm=${calm} / seal`), calm).toHaveLength(1);
      expect(s22At(rows, `seal calm=${calm} / seal`), calm).toEqual(S22_RULE_IDS);
    }
    for (const id of ["R5.4", "R14.3"]) expect(rows.filter((r) => r.id === id && r.kind !== "note"), id).toEqual([]);
  });
});

describe("tb1OldReadings", () => {
  it("drops the data-look pages with one note and keeps the old readings unchanged", () => {
    const { lines, ctx } = setup("390x844", "tb1");
    const old = { route: "/how-it-is-sealed", state: null, size: "390x844", topbar: null };
    const kept = tb1OldReadings(
      [
        { look22: true, route: "/", state: null },
        { look22: false, ...old },
        { look22: true, route: "/seal", state: "write" },
      ],
      ctx,
    );
    expect(kept).toEqual([old]);
    const notes = lines.filter((l) => l.kind === "note");
    expect(notes).toHaveLength(1);
    expect(notes[0].text).toContain(lookSkipNote("TB1"));
    expect(notes[0].text).toContain("(first on /)");
  });
});
