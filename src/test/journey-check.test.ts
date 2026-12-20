import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { ALL_CHECKS, evaluateLiveStep, parseArgs } from "../../tools/qa/journey-check.mjs";

/**
 * Regression guard for tools/qa/journey-check.mjs (issue #401). The persona
 * page now opens straight on the recall Stage (spec 10 C1), so the journey
 * check's persona steps must wait for `recall` and must not look for the
 * removed intact Stage or the removed "Pick up the letter" button.
 */

const source = readFileSync(resolve(__dirname, "../../tools/qa/journey-check.mjs"), "utf8");

/** Returns the source of a top-level `async function name(...) { ... }`, with comments removed. */
function functionBody(name: string): string {
  const start = source.indexOf(`async function ${name}(`);
  if (start < 0) throw new Error(`function ${name} not found in journey-check.mjs`);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        return source
          .slice(start, i + 1)
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/(^|[^:])\/\/.*$/gm, "$1");
      }
    }
  }
  throw new Error(`function ${name} has no closing brace`);
}

describe("journey-check persona steps", () => {
  it("waitForFirstStage waits for the recall Stage", () => {
    const body = functionBody("waitForFirstStage");
    expect(body).toContain('"recall"');
    expect(body).not.toMatch(/intact/i);
    expect(body).not.toMatch(/Pick up the letter/);
  });

  it("personaReveal starts at the recall Stage", () => {
    const body = functionBody("personaReveal");
    expect(body).toContain("waitForFirstStage");
    expect(body).toContain('atStage("recall")');
    expect(body).not.toMatch(/intact/i);
    expect(body).not.toMatch(/Pick up the letter/);
  });

  it("the file no longer refers to the intact Stage outside comments", () => {
    const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    expect(code).not.toMatch(/data-ceremony=intact|"intact"|'intact'/);
    expect(code).not.toMatch(/Pick up the letter/);
  });
});

describe("journey-check J9 (spec 12 Q1.8): evaluateLiveStep", () => {
  const clean = { expected: "write", step: "write", scrollWidth: 390, clientWidth: 390, motionCount: 1, consoleErrors: [] };

  it("passes a step on the expected screen with no sideways scroll, one Motion_Control and no console error", () => {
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

  it("fails when the page is not on the expected step", () => {
    const r = evaluateLiveStep({ ...clean, expected: "seal", step: "write" });
    expect(r.status).toBe("fail");
    expect(r.measured).toContain('reached step "write", need "seal"');
  });

  it("fails when no step attribute is on the page", () => {
    const r = evaluateLiveStep({ ...clean, step: null });
    expect(r.status).toBe("fail");
    expect(r.measured).toContain('reached step "none"');
  });

  it("the seal step passes with the same rules as the Write step", () => {
    expect(evaluateLiveStep({ ...clean, expected: "seal", step: "seal" }).status).toBe("pass");
  });

  it("J9 is one of the checks run by default", () => {
    expect(ALL_CHECKS).toContain("J9");
  });
});

describe("journey-check check list and flags (J13, J14, --reduced-motion, --no-js-shot)", () => {
  const URL_ARG = ["--url", "https://revenant.devclef.se"];

  it("the default list runs J11 and leaves out the on-demand J13 and J14 writes", () => {
    expect(ALL_CHECKS).toContain("J11");
    expect(ALL_CHECKS).not.toContain("J13");
    expect(ALL_CHECKS).not.toContain("J14");
  });

  it("the flags default to off and are read by parseArgs", () => {
    const opts = parseArgs(URL_ARG);
    expect(opts.reducedMotion).toBe(false);
    expect(opts.noJsShot).toBe(false);
    expect(parseArgs([...URL_ARG, "--reduced-motion", "--no-js-shot"])).toMatchObject({
      reducedMotion: true,
      noJsShot: true,
    });
  });
});

describe("journey-check J11 and J12 (spec 21 task 13): walk wiring", () => {
  const body = () => functionBody("checkLastWalk");
  const withoutCode = () => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

  it("checkLastWalk uses the Live_Walk selectors copied into the script", () => {
    const code = body();
    expect(code).toContain('"[data-simulate-control] input"');
    expect(code).toContain('[data-live-countdown="ready"]');
    expect(code).toContain('"[data-live-backup-card]"');
    expect(code).toContain('"[data-live-card-link]"');
    expect(code).toContain('"#unlock-backup-key"');
    expect(code).toContain('"[data-receipts]"');
    expect(code).toContain("FALLBACK_BUTTON");
    expect(code).toContain("SEAL_WITH_KEY");
  });

  it("names the Live_Walk sources it copies from", () => {
    const block = source.slice(source.indexOf("// J11 and J12 (spec 21 task 13"), source.indexOf("export const LAST_WALK_SIZE"));
    expect(block).toContain("simulated-walk.test.ts");
    expect(block).toContain("backup-only-walk.test.ts");
    expect(block).toContain("copy.ts");
  });

  it("never screenshots or logs the walk's own values", () => {
    const code = body();
    expect(code).not.toMatch(/screenshot/i);
    expect(code).not.toMatch(/console\./);
    expect(code).not.toMatch(/writeFile|appendFile/);
  });

  it("routes every printed line through the key redaction", () => {
    const code = body();
    expect(code).toContain("redactKey(measured, key)");
    expect(code).toContain("redactKey(threshold, key)");
  });

  it("main runs both variants when they are named in --require", () => {
    const code = withoutCode();
    expect(code).toContain("for (const variant of LAST_WALK_VARIANTS)");
    expect(code).toContain("checkLastWalk(browser, ctx, variant)");
    expect(code).toMatch(/\["J2", "J3", "J5", "J6", "J7", "J8", "J9", "J11", "J12", "J13", "J14"\]/);
  });
});
