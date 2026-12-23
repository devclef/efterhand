import { describe, expect, it } from "vitest";

import {
  MOTION_CONTROL_SELECTOR,
  PASSKEY_INIT_SCRIPT,
  NO_SEAL,
  breakSealMinWidth,
  checkBreakSealSize,
  checkNoJsSeal,
  checkSealMarks,
  checkAccentButtonCount,
  checkFigureRowsNoAccent,
  checkPressEnvelopeClearOfText,
  checkPressStatusLine,
  checkStepTrackClearOfTopBar,
  checkTestifyCounter,
  checkTopbarSlotStable,
  reliefPathOf,
  checkClippedText,
  checkConsoleErrors,
  checkContrast,
  checkForbiddenFinalText,
  checkGhostClearOfKeep,
  checkHorizontalScroll,
  checkMotionControlCount,
  checkOwnNumberRowsBlank,
  checkSealOrangeButtons,
  checkStepHeadingClearOfTopBar,
  rectsIntersect,
  contrastFloor,
  contrastRatio,
  findPlaceholderFigures,
  parseCssColor,
  type BoxRect,
  type FigureRowPaint,
} from "./live-walk-helpers";

describe("checkMotionControlCount", () => {
  it("passes for exactly one Motion_Control", () => {
    expect(checkMotionControlCount(1)).toEqual({
      ok: true,
      message: "PASS Motion_Control count 1",
    });
  });

  it("fails for zero or two or more", () => {
    for (const count of [0, 2, 3]) {
      const result = checkMotionControlCount(count);
      expect(result.ok).toBe(false);
      expect(result.message).toContain(`count ${count}, expected 1`);
    }
  });

  it("uses a case-insensitive aria-label match", () => {
    expect(MOTION_CONTROL_SELECTOR).toBe('button[aria-label*="motion" i]');
  });
});

describe("findPlaceholderFigures", () => {
  it("finds each placeholder string", () => {
    expect(findPlaceholderFigures("Petrol: 0.000 change")).toEqual(["0.000"]);
    expect(findPlaceholderFigures("Rent: 0.0% change")).toEqual(["0.0%"]);
    expect(findPlaceholderFigures("Groceries: unchanged")).toEqual([
      "unchanged",
    ]);
  });

  it("finds several placeholders in one text", () => {
    expect(findPlaceholderFigures("0.000 then, 0.0% now, unchanged")).toEqual([
      "0.000",
      "0.0%",
      "unchanged",
    ]);
  });

  it("returns nothing for a clean reveal", () => {
    expect(
      findPlaceholderFigures("$3.41 per gallon · Sep 2026 · U.S. city average"),
    ).toEqual([]);
  });

  it("does not match real values that contain a placeholder as a substring", () => {
    expect(findPlaceholderFigures("up 10.0% since last year")).toEqual([]);
    expect(findPlaceholderFigures("price 0.0001 per litre")).toEqual([]);
    expect(findPlaceholderFigures("total 100.000 units")).toEqual([]);
  });

  it("matches unchanged as a whole word in any case", () => {
    expect(findPlaceholderFigures("Unchanged since March")).toEqual([
      "unchanged",
    ]);
    expect(findPlaceholderFigures("unchangeable terms")).toEqual([]);
  });
});

describe("parseCssColor", () => {
  it("reads rgb and rgba values, with alpha 1 when none is given", () => {
    expect(parseCssColor("rgb(255, 255, 255)")).toEqual({
      r: 255,
      g: 255,
      b: 255,
      a: 1,
    });
    expect(parseCssColor("rgba(0, 0, 0, 0.5)")).toEqual({
      r: 0,
      g: 0,
      b: 0,
      a: 0.5,
    });
    expect(parseCssColor("rgba(10, 20, 30, 50%)")?.a).toBeCloseTo(0.5);
  });

  it("returns null for colours it cannot read", () => {
    expect(parseCssColor("oklch(0.5 0.2 300)")).toBeNull();
    expect(parseCssColor("transparent-ish")).toBeNull();
  });
});

describe("contrastRatio and contrastFloor", () => {
  it("gives 21:1 for black on white and 1:1 for a colour on itself", () => {
    const white = { r: 255, g: 255, b: 255, a: 1 };
    const black = { r: 0, g: 0, b: 0, a: 1 };
    expect(contrastRatio(black, white)).toBeCloseTo(21, 5);
    expect(contrastRatio(white, white)).toBeCloseTo(1, 5);
  });

  it("uses 4.5:1 for body text and 3:1 for large text", () => {
    expect(contrastFloor({ fontSizePx: 16, fontWeight: 400 })).toBe(4.5);
    expect(contrastFloor({ fontSizePx: 24, fontWeight: 400 })).toBe(3);
    expect(contrastFloor({ fontSizePx: 18.66, fontWeight: 700 })).toBe(3);
    expect(contrastFloor({ fontSizePx: 18.66, fontWeight: 400 })).toBe(4.5);
  });
});

describe("checkContrast", () => {
  it("passes dark text on a white surface", () => {
    const result = checkContrast({
      text: "Break the seal",
      fg: "rgb(0, 0, 0)",
      bg: "rgb(255, 255, 255)",
      fontSizePx: 16,
      fontWeight: 400,
    });
    expect(result).toMatchObject({ measured: true, ok: true });
    expect(result.ratio).toBeCloseTo(21, 5);
  });

  it("fails grey text that is too close to its background", () => {
    const result = checkContrast({
      text: "Skip to the letter",
      fg: "rgb(150, 150, 150)",
      bg: "rgb(255, 255, 255)",
      fontSizePx: 16,
      fontWeight: 400,
    });
    expect(result.ok).toBe(false);
    expect(result.message.startsWith("FAIL")).toBe(true);
  });

  it("blends a translucent foreground before measuring", () => {
    // Opaque black at 0 alpha over white is white: contrast 1:1, a fail.
    const result = checkContrast({
      text: "ghost",
      fg: "rgba(0, 0, 0, 0)",
      bg: "rgb(255, 255, 255)",
      fontSizePx: 16,
      fontWeight: 400,
    });
    expect(result.ratio).toBeCloseTo(1, 5);
    expect(result.ok).toBe(false);
  });

  it("reports unmeasured runs without failing them", () => {
    const result = checkContrast({
      text: "over a gradient",
      fg: "rgb(255, 255, 255)",
      bg: null,
      fontSizePx: 16,
      fontWeight: 400,
    });
    expect(result).toMatchObject({ measured: false, ok: true, ratio: null });
    expect(result.message.startsWith("UNMEASURED")).toBe(true);
  });
});

describe("checkHorizontalScroll and checkClippedText", () => {
  it("fails when the document is wider than its viewport, allowing one pixel", () => {
    expect(checkHorizontalScroll(390, 390).ok).toBe(true);
    expect(checkHorizontalScroll(391, 390).ok).toBe(true);
    const wide = checkHorizontalScroll(420, 390);
    expect(wide.ok).toBe(false);
    expect(wide.message).toContain("scrollWidth 420");
  });

  it("flags only overflow-hidden containers whose content is wider than the box", () => {
    expect(
      checkClippedText([
        {
          tag: "p",
          text: "fits",
          scrollWidth: 100,
          clientWidth: 100,
          overflowX: "hidden",
          className: "",
        },
        {
          tag: "p",
          text: "wide",
          scrollWidth: 300,
          clientWidth: 100,
          overflowX: "visible",
          className: "",
        },
      ]).ok,
    ).toBe(true);
    const clipped = checkClippedText([
      {
        tag: "div",
        text: "Cut off",
        scrollWidth: 300,
        clientWidth: 100,
        overflowX: "hidden",
        className: "",
      },
    ]);
    expect(clipped.ok).toBe(false);
    expect(clipped.message).toContain('"Cut off"');
  });

  it("does not flag a visually hidden 1px container (the stepper and the announcer)", () => {
    const hidden = checkClippedText([
      {
        tag: "span",
        text: "Press the seal",
        scrollWidth: 86,
        clientWidth: 1,
        overflowX: "hidden",
        className: "stepper_name__3xKa",
      },
      {
        tag: "p",
        text: "Step 1 of 6: Write",
        scrollWidth: 135,
        clientWidth: 1,
        overflowX: "hidden",
        className: "stepper_announce__9fQ2 live_visuallyHidden__Lw1",
      },
    ]);
    expect(hidden.ok).toBe(true);
  });

  it("reports clipped text in a stepper-class container that is wider than 1px", () => {
    const clipped = checkClippedText([
      {
        tag: "span",
        text: "Press the seal",
        scrollWidth: 300,
        clientWidth: 100,
        overflowX: "hidden",
        className: "stepper_name__3xKa",
      },
    ]);
    expect(clipped.ok).toBe(false);
    expect(clipped.message).toContain('"Press the seal"');
    expect(clipped.message).toContain("(300 > 100)");
  });

  it("still reports clipped text in a 1px-wide container without a hidden-by-design class", () => {
    const clipped = checkClippedText([
      {
        tag: "span",
        text: "Clipped label",
        scrollWidth: 120,
        clientWidth: 1,
        overflowX: "hidden",
        className: "live_label__Qz8",
      },
    ]);
    expect(clipped.ok).toBe(false);
    expect(clipped.message).toContain('"Clipped label"');
    expect(clipped.message).toContain("(120 > 1)");
  });
});

describe("checkForbiddenFinalText and checkConsoleErrors", () => {
  it("fails on each forbidden string in the final reveal", () => {
    expect(checkForbiddenFinalText("Rent: 10.0% change").ok).toBe(true);
    expect(checkForbiddenFinalText("unchanged").ok).toBe(false);
    expect(checkForbiddenFinalText("Change 0.0%").ok).toBe(false);
  });

  it("fails on any console error", () => {
    expect(checkConsoleErrors([]).ok).toBe(true);
    const failed = checkConsoleErrors(["Failed to load resource"]);
    expect(failed.ok).toBe(false);
    expect(failed.message).toContain("1 console error");
  });
});

describe("checkOwnNumberRowsBlank", () => {
  it("passes with no own-number inputs, and says so without claiming rows", () => {
    const result = checkOwnNumberRowsBlank([]);
    expect(result.ok).toBe(true);
    expect(result.count).toBe(0);
    expect(result.message).toBe("PASS no own-number rows added");
    expect(result.message).not.toContain("all empty");
  });

  it("passes with blank inputs and reports the count it saw", () => {
    const result = checkOwnNumberRowsBlank(["", "   "]);
    expect(result.ok).toBe(true);
    expect(result.count).toBe(2);
    expect(result.message).toBe(
      "PASS own-number rows blank (2 input(s), all empty)",
    );
  });

  it("fails when any own-number input holds text", () => {
    const result = checkOwnNumberRowsBlank(["", "1200", ""]);
    expect(result.ok).toBe(false);
    expect(result.count).toBe(3);
    expect(result.message).toBe(
      "FAIL 1 own-number row input(s) hold text, so the rows are not blank",
    );
  });
});

/** Run the init script against a fake `window` with a `navigator.credentials` double. */
function runPasskeyScript(credentials: Record<string, unknown> | null) {
  const win: Record<string, unknown> = {
    navigator: credentials === null ? {} : { credentials },
  };
  win.window = win;
  // The script refers to `window` and `navigator` as free identifiers.
  new Function("window", "navigator", PASSKEY_INIT_SCRIPT)(win, win.navigator);
  return win;
}

describe("PASSKEY_INIT_SCRIPT (passkey prompt counter)", () => {
  it("records create and get calls and still returns the real result", async () => {
    const creds = {
      create: async (opts: unknown) => `created:${String(opts)}`,
      get: async () => "assertion",
    };
    const win = runPasskeyScript(creds);
    expect(win.__passkeyCalls).toEqual([]);
    await expect(creds.create("a")).resolves.toBe("created:a");
    await (creds as unknown as { get: () => Promise<string> }).get();
    expect(win.__passkeyCalls).toEqual(["create", "get"]);
  });

  it("counts a rejected prompt as well", async () => {
    const creds = {
      create: async () => {
        throw new Error("NotAllowedError");
      },
    };
    const win = runPasskeyScript(creds);
    await expect(creds.create()).rejects.toThrow("NotAllowedError");
    expect(win.__passkeyCalls).toEqual(["create"]);
  });

  it("sets an empty list and does not throw without navigator.credentials", () => {
    const win = runPasskeyScript(null);
    expect(win.__passkeyCalls).toEqual([]);
  });
});

describe("rectsIntersect and the layout rules", () => {
  const box = (
    top: number,
    left: number,
    bottom: number,
    right: number,
  ): BoxRect => ({
    top,
    left,
    bottom,
    right,
  });

  it("detects overlap in both axes, and not edges that only touch", () => {
    expect(rectsIntersect(box(0, 0, 10, 10), box(5, 5, 15, 15))).toBe(true);
    expect(rectsIntersect(box(0, 0, 10, 10), box(10, 0, 20, 10))).toBe(false);
    expect(rectsIntersect(box(0, 0, 10, 10), box(0, 10, 10, 20))).toBe(false);
    expect(rectsIntersect(box(0, 0, 0, 10), box(0, 0, 10, 10))).toBe(false);
  });

  it("fails a Step_Heading box under the Top_Bar", () => {
    const topBar = box(0, 0, 60, 390);
    expect(checkStepHeadingClearOfTopBar(box(80, 0, 120, 390), topBar).ok).toBe(
      true,
    );
    const under = checkStepHeadingClearOfTopBar(box(40, 0, 90, 390), topBar);
    expect(under.ok).toBe(false);
    expect(under.message).toBe(
      "FAIL the Step_Heading box (top 40, bottom 90) overlaps the Top_Bar (bottom 60)",
    );
  });

  it("fails a risen ghost that intersects the Keep_Section", () => {
    const keep = box(500, 0, 600, 1440);
    expect(checkGhostClearOfKeep(box(100, 500, 300, 900), keep).ok).toBe(true);
    expect(checkGhostClearOfKeep(box(450, 500, 550, 900), keep).ok).toBe(false);
  });

  it("allows only the Press_Envelope as an orange button on the Seal step", () => {
    expect(
      checkSealOrangeButtons([
        { label: "Press the seal", isPressEnvelope: true },
      ]).ok,
    ).toBe(true);
    expect(checkSealOrangeButtons([]).ok).toBe(true);
    const bad = checkSealOrangeButtons([
      { label: "Press the seal", isPressEnvelope: true },
      { label: "Lock it", isPressEnvelope: false },
    ]);
    expect(bad.ok).toBe(false);
    expect(bad.message).toBe(
      'FAIL 1 other orange button(s) on the Seal step: "Lock it"',
    );
  });
});

describe("reliefPathOf", () => {
  it("reads the d attributes and ignores clip ids", () => {
    const a = `<svg data-seal-hash="x"><clipPath id="wax-seal-r1-left"></clipPath><path clip-path="url(#wax-seal-r1-left)" d="M 0 0  L 1 1"/></svg>`;
    const b = `<svg data-seal-hash="x"><clipPath id="wax-seal-r9-left"></clipPath><path clip-path="url(#wax-seal-r9-left)" d="M 0 0 L 1 1"/></svg>`;
    expect(reliefPathOf(a)).toBe("M 0 0 L 1 1");
    expect(reliefPathOf(a)).toBe(reliefPathOf(b));
  });

  it("returns an empty string when there is no path", () => {
    expect(reliefPathOf("<svg></svg>")).toBe("");
  });
});

describe("checkSealMarks (Q1.3)", () => {
  const mark = {
    hash: "a".repeat(64),
    coarse: "n4-r1",
    markup: '<svg><path d="M 0 0 L 2 2"/></svg>',
  };

  it("passes when the Wait step and Break the seal match", () => {
    const check = checkSealMarks(mark, { ...mark });
    expect(check.ok).toBe(true);
    expect(check.message.startsWith("PASS")).toBe(true);
  });

  it("fails and names data-seal-hash when the hashes differ", () => {
    const check = checkSealMarks(mark, { ...mark, hash: "b".repeat(64) });
    expect(check.ok).toBe(false);
    expect(check.message).toContain("data-seal-hash");
  });

  it("fails and names data-coarse when the coarse signatures differ", () => {
    const check = checkSealMarks(mark, { ...mark, coarse: "n5-r1" });
    expect(check.ok).toBe(false);
    expect(check.message).toContain("data-coarse");
  });

  it("fails and names the relief path when the drawn paths differ", () => {
    const check = checkSealMarks(mark, {
      ...mark,
      markup: '<svg><path d="M 0 0 L 3 3"/></svg>',
    });
    expect(check.ok).toBe(false);
    expect(check.message).toContain("relief path");
  });

  it("fails when the seal is missing on one stage", () => {
    const check = checkSealMarks(NO_SEAL, mark);
    expect(check.ok).toBe(false);
    expect(check.message).toContain("missing on one stage");
  });
});

describe("checkNoJsSeal (Q1.4)", () => {
  it("passes when the landing seal marker is in the server HTML", () => {
    const html = '<div class="sealBox" data-landing-seal="">';
    expect(checkNoJsSeal("/", html).ok).toBe(true);
  });

  it("passes when an svg with data-seal-hash is in the server HTML", () => {
    const html = `<svg width="96" data-seal-hash="${"c".repeat(64)}" data-coarse="n4"></svg>`;
    expect(checkNoJsSeal("/l/x", html).ok).toBe(true);
  });

  it("fails when no seal marker is in the HTML", () => {
    const check = checkNoJsSeal("/l/x", "<main>Nothing drawn here</main>");
    expect(check.ok).toBe(false);
    expect(check.message).toContain("/l/x");
  });

  it("does not count a seal hash on a non-svg element", () => {
    const html = `<div data-seal-hash="${"c".repeat(64)}"></div>`;
    expect(checkNoJsSeal("/l/x", html).ok).toBe(false);
  });
});

describe("breakSealMinWidth and checkBreakSealSize (U8)", () => {
  it("uses 160 px at 1440 and 120 px at 390", () => {
    expect(breakSealMinWidth(1440)).toBe(160);
    expect(breakSealMinWidth(390)).toBe(120);
  });

  const viewport = { width: 1440, height: 900 };
  const box = (left: number, top: number, size: number) => ({
    left,
    top,
    right: left + size,
    bottom: top + size,
  });

  it("passes a seal at least the minimum and inside the viewport", () => {
    expect(checkBreakSealSize(box(600, 200, 170), viewport, 160).ok).toBe(true);
  });

  it("fails a seal narrower than the minimum", () => {
    const check = checkBreakSealSize(box(600, 200, 150), viewport, 160);
    expect(check.ok).toBe(false);
    expect(check.message).toContain("150 px");
  });

  it("fails a seal that sits outside the viewport", () => {
    const check = checkBreakSealSize(box(1400, 200, 170), viewport, 160);
    expect(check.ok).toBe(false);
    expect(check.message).toContain("outside the viewport");
  });

  it("fails when no seal was measured", () => {
    expect(checkBreakSealSize(null, viewport, 160).ok).toBe(false);
  });
});

describe("checkPressStatusLine (S6.7, Q1.4)", () => {
  const expected = "Press and hold the seal to lock it.";

  it("passes when the line reads the S6.7 text, ignoring the surrounding space", () => {
    const check = checkPressStatusLine(`  ${expected} \n`, expected);
    expect(check.ok).toBe(true);
    expect(check.message).toBe(
      `PASS the Press_Status_Line reads "${expected}" (S6.7)`,
    );
  });

  it("fails when the line reads other text and names both texts", () => {
    const check = checkPressStatusLine("Seal it now", expected);
    expect(check.ok).toBe(false);
    expect(check.message).toBe(
      `FAIL the Press_Status_Line reads "Seal it now", expected "${expected}"`,
    );
  });
});

describe("checkPressEnvelopeClearOfText (Q1.4)", () => {
  const rect = (top: number, left: number, bottom: number, right: number) => ({
    top,
    left,
    bottom,
    right,
  });
  const textColumn = rect(100, 400, 600, 1000);

  it("passes an envelope clear of the text column at 1440 px, and skips other widths", () => {
    const clear = checkPressEnvelopeClearOfText(
      rect(100, 0, 200, 300),
      textColumn,
      1440,
    );
    expect(clear.ok).toBe(true);
    expect(clear.message).toBe(
      "PASS the Press_Envelope does not intersect the text column at 1440 px",
    );
    expect(
      checkPressEnvelopeClearOfText(rect(100, 0, 200, 300), textColumn, 390)
        .message,
    ).toBe("PASS not checked at 390 px (the rule applies at 1440 px)");
  });

  it("fails an envelope that overlaps the text column at 1440 px", () => {
    const overlap = checkPressEnvelopeClearOfText(
      rect(100, 300, 200, 500),
      textColumn,
      1440,
    );
    expect(overlap.ok).toBe(false);
    expect(overlap.message).toBe(
      "FAIL the Press_Envelope (left 300, right 500) intersects the text column (left 400, right 1000) at 1440 px",
    );
  });
});

describe("checkStepTrackClearOfTopBar (Q1.4)", () => {
  const topBar = { top: 0, left: 0, bottom: 60, right: 390 };

  it("passes a Step_Track that sits below the Top_Bar", () => {
    const check = checkStepTrackClearOfTopBar(
      { top: 80, left: 0, bottom: 120, right: 390 },
      topBar,
    );
    expect(check.ok).toBe(true);
    expect(check.message).toBe(
      "PASS the Step_Track is not under the Top_Bar after a step change",
    );
  });

  it("fails a Step_Track that sits under the Top_Bar", () => {
    const check = checkStepTrackClearOfTopBar(
      { top: 40, left: 0, bottom: 90, right: 390 },
      topBar,
    );
    expect(check.ok).toBe(false);
    expect(check.message).toBe(
      "FAIL the Step_Track (top 40, bottom 90) sits under the Top_Bar (bottom 60)",
    );
  });
});

describe("checkTopbarSlotStable (Q1.4)", () => {
  const slot = { top: 0, left: 0, bottom: 60, right: 1440 };

  it("passes a [data-topbar-slot] box that stays put on every step", () => {
    const check = checkTopbarSlotStable([slot, { ...slot }, { ...slot }]);
    expect(check.ok).toBe(true);
    expect(check.message).toBe(
      "PASS [data-topbar-slot] keeps the same box on every step",
    );
  });

  it("fails a slot that moves on a later step and names that step", () => {
    const check = checkTopbarSlotStable([
      slot,
      { ...slot },
      { ...slot, top: 4, bottom: 64 },
    ]);
    expect(check.ok).toBe(false);
    expect(check.message).toBe(
      "FAIL [data-topbar-slot] moved between steps: step 1 at top 0, step 3 at top 4",
    );
  });
});

describe("checkFigureRowsNoAccent (Q1.4)", () => {
  const row = (overrides: Partial<FigureRowPaint> = {}): FigureRowPaint => ({
    focused: false,
    border: "rgb(40, 40, 40)",
    background: "rgb(255, 255, 255)",
    outline: "rgb(255, 123, 28)",
    ...overrides,
  });

  it("passes an unfocused row whose only Accent is an outline it does not paint", () => {
    const check = checkFigureRowsNoAccent([row()]);
    expect(check.ok).toBe(true);
    expect(check.message).toBe(
      "PASS no Figure_Row paints an Accent colour in its border or background, and in its outline only while focused (1 row(s))",
    );
  });

  it("fails a row whose border is the Accent colour", () => {
    const check = checkFigureRowsNoAccent([
      row({ border: "rgb(255, 123, 28)" }),
    ]);
    expect(check.ok).toBe(false);
    expect(check.message).toBe(
      "FAIL 1 Accent or unreadable colour(s), 0 unreadable: row 1 border is Accent (rgb(255, 123, 28))",
    );
  });
});

describe("checkAccentButtonCount (Q1.4)", () => {
  it("passes one Accent button on the Seal step, the Press_Envelope", () => {
    const check = checkAccentButtonCount("Seal", ["Press the seal"]);
    expect(check.ok).toBe(true);
    expect(check.message).toBe(
      "PASS at most one Accent button on the Seal step (1 found)",
    );
  });

  it("fails a second Accent button on the Write step and names both", () => {
    const check = checkAccentButtonCount("Write", ["Continue", "Add a figure"]);
    expect(check.ok).toBe(false);
    expect(check.message).toBe(
      'FAIL 2 Accent buttons on the Write step: "Continue", "Add a figure"',
    );
  });
});

describe("checkTestifyCounter (Q1.4)", () => {
  it("passes a live Remember counter that does not say you wrote this on", () => {
    const check = checkTestifyCounter("Question 1 of 3");
    expect(check.ok).toBe(true);
    expect(check.message).toBe(
      'PASS the live Remember counter does not say "you wrote this on" (counter reads "Question 1 of 3")',
    );
  });

  it("fails a counter that says you wrote this on", () => {
    const check = checkTestifyCounter("You wrote this on 12 March");
    expect(check.ok).toBe(false);
    expect(check.message).toBe(
      'FAIL the live Remember counter reads "You wrote this on 12 March"',
    );
  });
});
