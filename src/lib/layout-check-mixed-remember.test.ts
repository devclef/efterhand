// The opening walk on a letter whose Remember has the new look (data-look="22") while its Reveal
// is still old (issue #136). After the last answer the page goes on to the old marks stage
// ("Break the seal"), so the walk must run the old steps from there instead of stopping.

import { describe, expect, it } from "vitest";

import { answerRemember, newRememberToReveal } from "../../tools/qa/layout-check.mjs";

type Row = { level: string; id: string; detail: string };

async function handOver(ended: "old" | "reveal", stage: string | null) {
  const rows: Row[] = [];
  const oldReveal: unknown[][] = [];
  const ctx = {
    g2Ref: "recall",
    rep: { stage: () => {}, add: (level: string, id: string, detail: string) => void rows.push({ level, id, detail }) },
  };
  const page = { evaluate: async () => stage };
  const p = { answers: () => ["one", "two"] };
  const S = (name: string) => name;
  const walk = async (pg: unknown, _answers: unknown, { old }: { old: (page: unknown) => Promise<void> }) => {
    if (ended === "old") await old(pg);
    return { ended, trail: ["remember", "remember"] };
  };
  const run = newRememberToReveal(page as never, ctx as never, p as never, S as never, "keyboard" as never, {
    walk: walk as never,
    oldReveal: (async (...args: unknown[]) => void oldReveal.push(args)) as never,
  });
  return { run, rows, oldReveal, ctx, page, p, S };
}

describe("newRememberToReveal", () => {
  it("runs the old steps from marks when the old Reveal follows the new Remember", async () => {
    const { run, rows, oldReveal, ctx, page, p, S } = await handOver("old", "marks");
    await run;
    expect(oldReveal).toEqual([[page, ctx, p, S, "keyboard"]]);
    expect(ctx.g2Ref).toBe("marks");
    expect(rows.filter((r) => r.level === "blocker")).toEqual([]);
  });

  it.each(["recall", "letter", "close", null])("still stops when the old stage after Remember is %s", async (stage) => {
    const { run, oldReveal } = await handOver("old", stage);
    await expect(run).rejects.toThrow(`the page left the new look after Remember (data-ceremony is ${stage})`);
    expect(oldReveal).toEqual([]);
  });

  it("does not run the old steps when the new Reveal follows", async () => {
    const { run, rows, oldReveal } = await handOver("reveal", null);
    await run;
    expect(oldReveal).toEqual([]);
    expect(rows.at(-1)?.detail).toContain("the reveal shows what was remembered");
  });
});

describe("answerRemember", () => {
  /** A stand-in for a Playwright page: two new Remember screens, then the old marks stage. */
  function fakePage() {
    let at = 0;
    const filled: string[] = [];
    const locator = (sel: string) => {
      const self = {
        first: () => self,
        count: async () => 1,
        isVisible: async () => true,
        waitFor: async () => {},
        fill: async (text: string) => void filled.push(text),
        click: async () => {
          if (sel.includes("data-primary")) at += 1;
        },
      };
      return self;
    };
    const page = {
      locator,
      evaluate: async () => (at < 2 ? { look: true, screen: "remember", sign: `remember ${at}` } : { look: false, screen: null, sign: "old" }),
      waitForFunction: async () => {},
    };
    return { page, filled };
  }

  it("answers each question on the new Remember and ends on the old page", async () => {
    const { page, filled } = fakePage();
    expect(await answerRemember(page as never, ["one", "two"] as never)).toBeNull();
    expect(filled).toEqual(["one", "two"]);
  });
});
