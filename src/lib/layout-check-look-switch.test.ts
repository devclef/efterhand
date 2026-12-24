// The look switch in tools/qa/layout-check.mjs (GitHub issue #118): a data-look="22" page gets
// S22-N1 to S22-N8 plus one note per skipped old look rule; a page without the attribute gets
// every rule as before, with the same IDs, output and gate blockers.
//
// The page is a stand-in: it answers each in-page function the check passes to evaluate(),
// so no browser is needed.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  guard,
  lookGate,
  lookSkipNote,
  makeReport,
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
const OTHER_RULES = ["X1", "BO1", "BC1", "PH", "CT1", "CW1", "FR1", "NT1", "H1.6", "UQ1"];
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

  it("names the ghost, soil, orange accent, serif, Scene and Top_Bar rules as old look rules", () => {
    expect(Object.keys(OLD_LOOK_RULES)).toEqual(["ghost", "soil", "orange accent", "serif and paper", "Scene", "Top_Bar"]);
    for (const id of ["G1", "GZ1", "GO1", "LG1", "F2", "NB1", "P1", "FONT1", "TB1", "B1.2"]) expect(OLD_LOOK_RULE_IDS).toContain(id);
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
