// The new Remember (data-look="22") in front of the old Reveal, as on frontend PR #174 until #137
// lands. answerToMarks drives the new Remember through its hooks and hands over at the old page.
// The page here is a stand-in for Playwright's, so no Chromium is needed.

import { describe, expect, it } from "vitest";

import { answerToMarks } from "../../tools/qa/layout-check.mjs";

type Reading = { look: boolean; screen: string | null; sign: string };

const question = (n: number): Reading => ({ look: true, screen: "remember", sign: `remember||Question ${n}` });
const OLD: Reading = { look: false, screen: null, sign: "old" };
const REVEAL: Reading = { look: true, screen: "reveal", sign: "reveal||" };

// Shows `readings` in order. [data-primary] moves to the next one; every fill is logged.
function fakePage(readings: Reading[]) {
  let at = 0;
  const filled: string[] = [];
  const locator = (sel: string) => {
    const loc = {
      first: () => loc,
      isVisible: async () => true,
      fill: async (text: string) => {
        if (sel === '[name="remember"]') filled.push(text);
      },
      click: async () => {
        if (sel !== "[data-primary]") throw new Error(`clicked ${sel}`);
        at += 1;
      },
    };
    return loc;
  };
  return { page: { evaluate: async () => readings[at], locator }, filled };
}

describe("answerToMarks on the new Remember", () => {
  it("answers each question once and accepts the old page that follows", async () => {
    const { page, filled } = fakePage([question(1), question(2), OLD]);
    expect(await answerToMarks(page, ["first", "second"])).toBeNull();
    expect(filled).toEqual(["first", "second"]);
  });

  it("says so when the new Reveal follows, which has no marks step", async () => {
    const { page } = fakePage([question(1), REVEAL]);
    expect(await answerToMarks(page, ["first"])).toBe('Remember leads to data-screen "reveal", which has no marks step');
  });
});
