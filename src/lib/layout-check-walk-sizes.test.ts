// The sizes a walk page is read at (GitHub issue #118). S22-N1 to S22-N8 run at 1440x900 and
// 390x844, and the default walk has no 1440x900, so a data-look="22" page gets it added. An old
// page and a given size list stay as they are, so the layout gate does not change.
// The browser side is in layout-check-look-switch.test.ts (runSize).

import { describe, expect, it } from "vitest";

import { addedLookHost, LOOK22_ADDED_SIZE, parseArgs, planSections, walkSizesFor } from "../../tools/qa/layout-check.mjs";
import { buildGateArgs } from "../../tools/qa/layout-gate.mjs";
import { S22_SIZES } from "../../tools/qa/layout-rules-22.mjs";

const URL_ARGS = ["--url", "http://localhost:3000"];
const DEFAULT_SIZES = ["1366x800", "1280x800", "360x640", "390x844", "2560x1440"];
const sizesOf = (args: string[], look22: boolean) => walkSizesFor({ ...parseArgs([...URL_ARGS, ...args]), look22 });

describe("walkSizesFor", () => {
  it("keeps the default sizes for an old page", () => {
    expect(sizesOf([], false)).toEqual(DEFAULT_SIZES);
  });

  it("adds 1440x900 to the default sizes for a new page, so every S22 size is read", () => {
    const sizes = sizesOf([], true);
    expect(sizes).toEqual([...DEFAULT_SIZES, "1440x900"]);
    for (const size of S22_SIZES) expect(sizes).toContain(size);
  });

  it("keeps given sizes for a new page, even when they are the defaults", () => {
    expect(sizesOf(["--sizes", "390x844,1280x800"], true)).toEqual(["390x844", "1280x800"]);
    expect(sizesOf(["--sizes", DEFAULT_SIZES.join(",")], true)).toEqual(DEFAULT_SIZES);
  });

  it("does not list 1440x900 twice", () => {
    const sizes = ["1440x900", "390x844"];
    expect(walkSizesFor({ sizes, look22: true })).toEqual(sizes);
    expect(sizesOf(["--all-sizes"], true).filter((s: string) => s === LOOK22_ADDED_SIZE)).toHaveLength(1);
  });

  it("adds it under --only-sizes only when that list has it and a walk runs", () => {
    expect(sizesOf(["--only-sizes", "1280x800,1440x900,390x844"], true)).toEqual(["1280x800", "390x844", "1440x900"]);
    expect(sizesOf(["--only-sizes", "390x844"], true)).toEqual(["390x844"]);
    expect(sizesOf(["--only-sizes", "1440x900"], true)).toEqual([]);
  });

  it("does not change the layout gate, which gives its sizes", () => {
    const args = buildGateArgs({});
    const opts = parseArgs([...URL_ARGS, ...args]);
    expect(opts.sizesGiven).toBe(true);
    expect(walkSizesFor({ ...opts, look22: true })).toEqual(opts.sizes);
  });

  it("does not add a section to the run", () => {
    const walks = planSections(parseArgs(URL_ARGS)).filter((s: { kind: string }) => s.kind === "walk");
    expect(walks.map((s: { size: string }) => s.size)).toEqual(DEFAULT_SIZES);
  });
});

describe("addedLookHost", () => {
  it("is the phone walk, else the first size, so each page gets the added reading once", () => {
    expect(addedLookHost(DEFAULT_SIZES)).toBe("390x844");
    expect(addedLookHost(["1366x800", "1280x800"])).toBe("1366x800");
    expect(addedLookHost([])).toBeNull();
  });
});
