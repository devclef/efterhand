// The opening walk on a letter whose Unlock has the new look (data-look="22") while its
// Remember is still old (issue #135). The key is given on the new Unlock, so the walk must then
// wait for the old recall stage, not look for the key field a second time.

import { describe, expect, it } from "vitest";

import { openToRecall } from "../../tools/qa/layout-check.mjs";

type Screen = "new-unlock" | "old-unlock" | "old-recall";

/** A stand-in for a Playwright page: "Unlock with this key" goes on to the old Remember. */
function fakePage(first: Screen, { opens = true } = {}) {
  let screen: Screen = first;
  const filled: string[] = [];
  const fieldShown = () => screen !== "old-recall";
  const field = {
    first: () => field,
    isVisible: async () => fieldShown(),
    waitFor: async () => {
      if (!fieldShown()) throw new Error("no key field");
    },
    fill: async (text: string) => void filled.push(text),
  };
  const button = (name: string) => {
    const self = {
      first: () => self,
      isVisible: async () => name === "Unlock with this key" && fieldShown(),
      waitFor: async () => {
        if (!(await self.isVisible())) throw new Error(`no ${name} button`);
      },
      click: async () => {
        screen = "old-recall";
      },
    };
    return self;
  };
  const page = {
    goto: async () => ({ status: () => 200 }),
    waitForLoadState: async () => {},
    evaluate: async () =>
      screen === "new-unlock"
        ? { look: true, screen: "unlock", sign: "unlock" }
        : { look: false, screen: null, sign: "old" },
    locator: () => field,
    getByRole: (_role: string, { name }: { name: string }) => button(name),
    waitForFunction: async () => {
      if (screen !== "old-recall" || !opens) throw new Error("timeout");
    },
  };
  return { page, filled };
}

const ctx = { base: "http://localhost" };
const letter = { link: "/l/qa", backupKey: "QA-KEY" };

async function open(first: Screen, options?: { opens?: boolean }) {
  const { page, filled } = fakePage(first, options);
  let atUnlock = 0;
  const reason = await openToRecall(page as never, ctx as never, letter as never, async () => {
    atUnlock += 1;
  });
  return { reason, filled, atUnlock };
}

describe("openToRecall", () => {
  it("goes from the new Unlock to the old Remember, giving the key once", async () => {
    expect(await open("new-unlock")).toEqual({ reason: null, filled: ["QA-KEY"], atUnlock: 1 });
  });

  it("still says so when the old Remember is not reached after the new Unlock", async () => {
    const { reason, filled } = await open("new-unlock", { opens: false });
    expect(reason).toContain("does not reach the recall stage");
    expect(filled).toEqual(["QA-KEY"]);
  });

  it("still runs the old unlock on a page with the old look", async () => {
    expect(await open("old-unlock")).toEqual({ reason: null, filled: ["QA-KEY"], atUnlock: 1 });
  });
});
