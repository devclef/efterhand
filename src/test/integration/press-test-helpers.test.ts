import { describe, expect, it } from "vitest";

import {
  PRESS_HOLD_MS,
  PRESS_SIZES,
  SCREEN_CHANGE_BUDGET_MS,
  checkPressScroll,
  checkSealShown,
  pressRunLabel,
  scrollHeld,
} from "./press-test-helpers";

describe("Press_Test helpers (spec 16, 1.11 and 1.12)", () => {
  it("covers the two viewports and the hold time from the spec", () => {
    expect(PRESS_SIZES.map((s) => `${s.width}x${s.height}`)).toEqual([
      "1440x900",
      "390x844",
    ]);
    expect(PRESS_HOLD_MS).toBe(600);
    expect(SCREEN_CHANGE_BUDGET_MS).toBe(2000);
  });

  describe("scrollHeld", () => {
    it("is true when the scroll position did not move", () => {
      expect(scrollHeld(420, 420)).toBe(true);
    });

    it("is false when the page scrolled during the press", () => {
      expect(scrollHeld(420, 436)).toBe(false);
    });
  });

  describe("checkPressScroll", () => {
    it("passes when scrollY is the same at pointer down and up", () => {
      const result = checkPressScroll({ target: "Next", before: 0, after: 0 });
      expect(result.ok).toBe(true);
      expect(result.message).toMatch(/^PASS /);
    });

    it("fails and names both positions when the page scrolled", () => {
      const result = checkPressScroll({ target: "Next", before: 300, after: 512 });
      expect(result.ok).toBe(false);
      expect(result.message).toContain("300 at pointer down");
      expect(result.message).toContain("512 at pointer up");
    });
  });

  describe("checkSealShown", () => {
    it("passes when Seal shows within the budget", () => {
      expect(checkSealShown({ screen: "seal", elapsedMs: 150 }).ok).toBe(true);
    });

    it("fails when the page still shows Questions after the budget", () => {
      const result = checkSealShown({ screen: "questions", elapsedMs: null });
      expect(result.ok).toBe(false);
      expect(result.message).toContain('"questions"');
      expect(result.message).toContain("never within the wait");
    });

    it("fails when Seal shows later than the budget", () => {
      const result = checkSealShown({ screen: "seal", elapsedMs: 2500 });
      expect(result.ok).toBe(false);
      expect(result.message).toContain("after 2500 ms");
    });
  });

  it("builds a readable run label", () => {
    expect(pressRunLabel({ width: 390, height: 844 }, true, "touch")).toBe(
      "390x844, reduced motion, Next by touch",
    );
  });
});
