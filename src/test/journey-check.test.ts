import { describe, expect, it } from "vitest";

import { ALL_CHECKS, SEAL_WALK_SIZES, evaluateLiveStep } from "../../tools/qa/journey-check.mjs";

/**
 * Tests for the J9 verdict of tools/qa/journey-check.mjs: /seal shows the Write
 * step with no sideways scroll, one Motion_Control and no console error
 * (spec 12 Q1.8; the walk moved from the demo to /seal in issue #39).
 */

describe("journey-check J9: evaluateLiveStep", () => {
  const clean = { expected: "write", step: "write", scrollWidth: 390, clientWidth: 390, motionCount: 1, consoleErrors: [] };

  it("passes the Write step with no sideways scroll, one Motion_Control and no console error", () => {
    const r = evaluateLiveStep(clean);
    expect(r.status).toBe("pass");
    expect(r.measured).toContain('step="write"');
    expect(r.measured).toContain("consoleErrors=0");
  });

  it("fails when the document scrolls sideways", () => {
    const r = evaluateLiveStep({ ...clean, scrollWidth: 412 });
    expect(r.status).toBe("fail");
    expect(r.measured).toContain("scrollWidth 412px > clientWidth 390px");
  });

  it("passes when scrollWidth equals clientWidth", () => {
    expect(evaluateLiveStep({ ...clean, scrollWidth: 1440, clientWidth: 1440 }).status).toBe("pass");
  });

  it.each([0, 2])("fails when the Motion_Control count is %i, not 1", (motionCount) => {
    const r = evaluateLiveStep({ ...clean, motionCount });
    expect(r.status).toBe("fail");
    expect(r.measured).toContain(`Motion_Control count ${motionCount}, need 1`);
  });

  it("fails on any console error and names the first one", () => {
    const r = evaluateLiveStep({ ...clean, consoleErrors: ["Refused to load script\nat line 3", "second"] });
    expect(r.status).toBe("fail");
    expect(r.measured).toContain("2 console error(s), first: Refused to load script");
    expect(r.measured).not.toContain("second");
  });

  it("fails when the page is on another step or has no step", () => {
    expect(evaluateLiveStep({ ...clean, step: "seal" }).measured).toContain('reached step "seal", need "write"');
    expect(evaluateLiveStep({ ...clean, step: null }).measured).toContain('reached step "none"');
  });

  it("J9 runs by default at the desktop and phone sizes", () => {
    expect(ALL_CHECKS).toContain("J9");
    expect(SEAL_WALK_SIZES).toEqual(["1440x900", "390x844"]);
  });
});
