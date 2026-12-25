import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  checkPressContrast,
  checkPressEnvelope,
  checkWaitRules,
  KEEP_UQ1_SEALS,
  makeReport,
  qaLetter,
  qaSeed,
  SEAL_STAGES,
  skipFocusHeading,
  stagesAfterBreak,
} from "../../tools/qa/layout-check.mjs";
import { focusTargetFor } from "../components/ceremony/stages";
import { resultOf } from "../../tools/qa/layout-scope.mjs";
import { goFailures, readSf1Reading, sfFailures, uqFailures } from "../../tools/qa/layout-rules-17.mjs";

// Issue #39: the layout gate walks the real flows. These cover the no-figures opening walk,
// the seal stage names, GO1 with no Ghost drawn, and SF1 and UQ1 on the Keep step of /seal.

const source = readFileSync(resolve(__dirname, "../../tools/qa/layout-check.mjs"), "utf8");

/** The source of one top-level function of layout-check.mjs, up to the next top-level closing brace. */
function body(name: string): string {
  const m = new RegExp(`(?:export )?async function ${name}\\([\\s\\S]*?\\n}\\n`).exec(source);
  expect(m, `function ${name}`).not.toBeNull();
  return m![0];
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the opening walk on a letter without figures", () => {
  it("accepts close after Break the seal only when the letter has no figures", () => {
    expect(stagesAfterBreak(false)).toEqual(["letter", "close"]);
    expect(stagesAfterBreak(true)).toEqual(["letter"]);
  });

  it("goes from the old Remember on to marksToClose, which the checks below read", () => {
    expect(body("openingWalk")).toMatch(/await marksToClose\(page, ctx, p, S, via\);\n}\n$/);
  });

  it("waits for the stages stagesAfterBreak names, and stops with a blocker when none is reached", () => {
    const fn = body("marksToClose");
    expect(fn).toContain("const afterBreak = stagesAfterBreak(p.figures);");
    expect(fn).toContain("const reached = await waitForAnyStage(page, afterBreak);");
    const blocker = fn.indexOf('does not reach the ${afterBreak.join(" or ")} stage');
    expect(blocker).toBeGreaterThan(0);
    expect(fn.slice(blocker, blocker + 200)).toContain("return;");
  });

  it("skips the letter stage and the figures button when close is reached", () => {
    const fn = body("marksToClose");
    const branch = fn.indexOf('if (reached === "close") {');
    const letterStage = fn.indexOf('ctx.rep.stage(S("letter"));');
    const figuresButton = fn.indexOf("const figures = await figuresButton(page);");
    const close = fn.indexOf("// Close.");
    expect(branch).toBeGreaterThan(0);
    // The letter stage and the figures button sit in the else branch, before the close.
    expect(fn.slice(branch, letterStage)).toContain("} else {");
    expect(letterStage).toBeGreaterThan(branch);
    expect(figuresButton).toBeGreaterThan(letterStage);
    expect(close).toBeGreaterThan(figuresButton);
  });

  it("runs the close checks for that letter", () => {
    const fn = body("marksToClose");
    const close = fn.slice(fn.indexOf("// Close."));
    expect(close).toMatch(/^\/\/ Close\.\n {2}if \(reached === "close" \|\| \(await waitForStage\(page, "close", 12000\)\)\) \{/);
    for (const id of ["RC1", "X1", "CT1", "F2", "NT1", "FT1", "ST1", "SI1", "CF1"]) {
      expect(close, id).toMatch(new RegExp(`await guard\\(ctx, "${id}", `));
      // None of these is held to the figures letter only.
      expect(close, id).not.toMatch(new RegExp(`if \\(p\\.figures\\) await guard\\(ctx, "${id}"`));
    }
  });
});

describe("the seal stage names", () => {
  function reportCtx(size: string) {
    const [w, h] = size.split("x").map(Number);
    const rep = makeReport(() => {});
    const ctx = { size, w, h, rep, stage: "fastest path" } as Record<string, unknown>;
    rep.setContext(ctx);
    return { ctx, rep };
  }

  it("are distinct seal/ names", () => {
    expect(SEAL_STAGES).toEqual({ press: "seal/press", contrast: "seal/contrast", keep: "seal/keep" });
  });

  // Each check returns at a size it does not measure, after it sets the stage, so no browser runs.
  for (const [name, fn, stage] of [
    ["checkPressEnvelope", checkPressEnvelope, "seal/press"],
    ["checkPressContrast", checkPressContrast, "seal/contrast"],
    ["checkWaitRules", checkWaitRules, "seal/keep"],
  ] as const) {
    it(`${name} sets ${stage}, so its rows no longer carry "fastest path"`, async () => {
      const { ctx, rep } = reportCtx("123x456");
      await fn({} as never, ctx as never);
      expect(ctx.stage).toBe(stage);
      rep.add("blocker", "UQ1", "a row");
      expect(rep.items[0].stage).toBe(stage);
    });

    it(`${name} sets the stage before anything else`, () => {
      expect(body(name).split("\n")[1].trim()).toBe(`ctx.rep.stage(SEAL_STAGES.${stage.split("/")[1]});`);
    });
  }
});

describe("GO1 with no Ghost drawn", () => {
  const SOIL = { left: 0, top: 700, right: 390, bottom: 760 };

  it("still tests the Soil strip and skips only the Ghost overlap", () => {
    const failures = goFailures({
      ghost: null,
      text: [
        { label: "on the soil", rect: { left: 10, top: 690, right: 200, bottom: 710 } },
        { label: "clear", rect: { left: 10, top: 100, right: 200, bottom: 120 } },
      ],
      controls: [{ label: "Continue", rect: { left: 10, top: 100, right: 200, bottom: 140 } }],
      soil: SOIL,
    });
    expect(failures.map((f: { check: string }) => f.check)).toEqual(["ghost-overlap", "soil-overlap"]);
    expect(failures[0].message).toMatch(/no \[data-ghost-box\] rect/);
    expect(failures[1].message).toContain("on the soil");
  });

  it("fails a line too close to the Soil strip with no Ghost drawn", () => {
    const failures = goFailures({
      ghost: null,
      text: [{ label: "near", rect: { left: 10, top: 680, right: 200, bottom: 696 } }],
      controls: [],
      soil: SOIL,
    });
    expect(failures.map((f: { check: string }) => f.check)).toEqual(["ghost-overlap", "soil-clearance"]);
  });

  it("with ghostRequired false, a page that draws no Ghost is not a failure", () => {
    const failures = goFailures(
      { ghost: null, text: [{ label: "clear", rect: { left: 10, top: 100, right: 200, bottom: 120 } }], controls: [], soil: SOIL },
      { ghostRequired: false },
    );
    expect(failures).toEqual([]);
  });

  it("with ghostRequired false, the Soil strip is still tested", () => {
    const failures = goFailures(
      { ghost: null, text: [{ label: "on the soil", rect: { left: 10, top: 690, right: 200, bottom: 710 } }], controls: [], soil: SOIL },
      { ghostRequired: false },
    );
    expect(failures.map((f: { check: string }) => f.check)).toEqual(["soil-overlap"]);
  });

  it("with ghostRequired false, a Ghost rect that is not a measurement still fails", () => {
    const failures = goFailures(
      { ghost: { left: Number.NaN, top: 0, right: 10, bottom: 10 }, text: [], controls: [] },
      { ghostRequired: false },
    );
    expect(failures.map((f: { message: string }) => f.message)).toEqual(["GO1 no [data-ghost-box] rect to measure."]);
  });

  it("the opening walks call goFailures with ghostRequired false and note a missing Ghost", () => {
    const fn = body("checkGo1");
    expect(fn).toContain("goFailures(reading, { ghostRequired: false })");
    expect(fn).toMatch(/ctx\.rep\.add\("note", "GO1", `no Ghost drawn/);
  });
});

describe("SF1 on the Keep step", () => {
  const box = (left: number, top: number, width: number, height: number) => ({
    getBoundingClientRect: () => ({ left, top, right: left + width, bottom: top + height, width, height }),
  });

  it("measures the Keep panel [data-card=\"live-sealed\"] against its parent, with no width test", async () => {
    const parent = box(0, -2000, 1440, 1500);
    const keep = { ...box(400, -2000, 640, 1500), parentElement: parent };
    vi.stubGlobal("document", {
      querySelector: (sel: string) => (sel === '[data-card="live-sealed"]' ? keep : null),
    });
    vi.stubGlobal("window", { innerWidth: 1440, innerHeight: 900 });
    // The panel's middle is above the viewport here, so no screenshot row is taken.
    const page = { evaluate: async (fn: () => unknown) => fn() };
    const reading = await readSf1Reading(page as never);
    expect(reading).toEqual({ panelWidth: 640, surfaceWidth: 1440, creamRun: null, onCard: false });
    // A centred paper panel with no cream strip beside it passes.
    expect(sfFailures({ ...reading, creamRun: 0 })).toEqual([]);
    expect(sfFailures({ ...reading, creamRun: 40 })[0].check).toBe("cream-strip");
  });

  it("still fails as no measurement when the Keep panel is not on the page", async () => {
    vi.stubGlobal("document", { querySelector: () => null });
    vi.stubGlobal("window", { innerWidth: 1440, innerHeight: 900 });
    const reading = await readSf1Reading({ evaluate: async (fn: () => unknown) => fn() } as never);
    expect(sfFailures(reading)[0].message).toContain('[data-card="live-sealed"]');
  });
});

describe("UQ1 on the Keep step", () => {
  it("wants the two [data-wax-seal] marks of the letter card's one drawn seal", () => {
    expect(KEEP_UQ1_SEALS).toBe(2);
    const want = { wantDemoLabels: 0, wantSeals: KEEP_UQ1_SEALS };
    expect(uqFailures({ demoLabels: 0, seals: 2 }, want)).toEqual([]);
    expect(uqFailures({ demoLabels: 0, seals: 1 }, want)[0].message).toBe("UQ1 1 visible wax seals in the first viewport, want 2.");
    expect(uqFailures({ demoLabels: 0, seals: 3 }, want)[0].check).toBe("unique-wax-seal");
  });

  it("keeps one seal as the default elsewhere", () => {
    expect(uqFailures({ demoLabels: 1, seals: 1 })).toEqual([]);
    expect(uqFailures({ demoLabels: 1, seals: 2 })[0].check).toBe("unique-wax-seal");
  });

  it("the Keep walk uses that count", () => {
    expect(body("walkWaitPath")).toContain("uqFailures(await readUq1Reading(page), { wantDemoLabels: 0, wantSeals: KEEP_UQ1_SEALS })");
  });
});

describe("N1 on 'Skip to the receipts'", () => {
  it.each([true, false])("expects the heading the app focuses, with author questions %s", (authorQuestions) => {
    const target = focusTargetFor("marks", "close", { authorQuestions, figures: true });
    expect(skipFocusHeading({ authorQuestions })).toBe(`[data-${target.kind}]`);
  });

  it("is the heading the skip walk passes to the check", () => {
    expect(body("showAll")).toContain("{ heading: skipFocusHeading(OPENING_WALKS[0]) }");
  });
});

describe("sealing the QA letters", () => {
  const letters = async () => ({
    database: "qa",
    backupKey: "key",
    letters: [{ fixture: "figures", id: "abc", link: "/l/abc", sealedAt: "", opensAt: "", backupKey: "key" }],
  });

  afterEach(() => {
    qaSeed.on = false;
    qaSeed.failures.clear();
  });

  it("gives the letter with its backup key and records no failure", async () => {
    qaSeed.on = true;
    expect(await qaLetter({}, "figures", letters)).toMatchObject({ link: "/l/abc", backupKey: "key" });
    expect([...qaSeed.failures]).toEqual([]);
  });

  it("makes the run fail when sealing fails, even if the caller only prints a note", async () => {
    qaSeed.on = true;
    const broken = async () => {
      throw new Error('column "x" does not exist\nmore');
    };
    await expect(qaLetter({}, "figures", broken)).rejects.toThrow("does not exist");
    await expect(qaLetter({}, "missing", letters)).rejects.toThrow('sealed no "missing" letter');
    const incomplete = [...qaSeed.failures];
    expect(incomplete).toEqual([
      'the QA letters could not be sealed: column "x" does not exist',
      'the QA letters could not be sealed: the QA helper sealed no "missing" letter',
    ]);
    const counts = { blocker: 0, polish: 0, note: 9 };
    expect(resultOf({ counts, marked: { fresh: 0, onMain: 0 }, incomplete }).code).not.toBe(0);
    expect(source).toContain("incomplete.push(...qaSeed.failures);");
  });

  it("records nothing without --seed-letters, where the rows are notes by design", async () => {
    await expect(qaLetter({}, "figures", letters)).rejects.toThrow();
    expect([...qaSeed.failures]).toEqual([]);
  });

  it("waits for the sealed stage before it says there is no unlock step", () => {
    const fn = body("stillSealed");
    const wait = fn.indexOf('waitForStage(page, "sealed"');
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThan(fn.indexOf("#unlock-backup-key"));
  });
});
