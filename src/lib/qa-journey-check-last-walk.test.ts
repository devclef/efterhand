import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  ALL_CHECKS,
  CLIENT_LIMITS,
  ON_DEMAND_CHECKS,
  README_WALK_PERSONAS,
  README_WALK_SIZES,
  REAL_OPENS_DAYS,
  WALK_LETTER_POSTS,
  WALK_OPENING_POSTS,
  countWalkRequest,
  letterIdFromLink,
  parseArgs,
  realOpensOn,
  recordTally,
  tallyLine,
  walkCountsOk,
} from "../../tools/qa/journey-check.mjs";

/**
 * Tests for the last-walk checks of tools/qa/journey-check.mjs (issue #727):
 * J13 (a real letter on /seal) and J14 (the README walk for three personas),
 * the on-demand list, the --reduced-motion and --no-js-shot flags, and the
 * seal and opening counters.
 */

const SCRIPT = readFileSync(resolve(__dirname, "../../tools/qa/journey-check.mjs"), "utf8");
const URL_ARG = ["--url", "https://revenant.devclef.se"];

/** The source of a top-level `async function name(...) { ... }` with comments removed. */
function functionBody(name: string): string {
  const start = SCRIPT.indexOf(`async function ${name}(`);
  if (start < 0) throw new Error(`function ${name} not found`);
  const open = SCRIPT.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < SCRIPT.length; i += 1) {
    if (SCRIPT[i] === "{") depth += 1;
    if (SCRIPT[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        return SCRIPT.slice(start, i + 1)
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/(^|[^:])\/\/.*$/gm, "$1");
      }
    }
  }
  throw new Error(`function ${name} has no closing brace`);
}

describe("journey-check on-demand list (J13, J14)", () => {
  it("J13 and J14 are on demand, not in the default list", () => {
    expect(ON_DEMAND_CHECKS).toContain("J13");
    expect(ON_DEMAND_CHECKS).toContain("J14");
    expect(ALL_CHECKS).not.toContain("J13");
    expect(ALL_CHECKS).not.toContain("J14");
  });

  it("a default run keeps J11 and drops J12, J13 and J14", () => {
    const opts = parseArgs([...URL_ARG]);
    expect(opts.require).toContain("J11");
    expect(opts.require).not.toContain("J12");
    expect(opts.require).not.toContain("J13");
    expect(opts.require).not.toContain("J14");
  });

  it("--require names J13 and J14 alone", () => {
    expect(parseArgs([...URL_ARG, "--require", "j13"]).require).toEqual(["J13"]);
    expect(parseArgs([...URL_ARG, "--require", " J13 , J14 "]).require).toEqual(["J13", "J14"]);
  });
});

describe("journey-check J13 definition (real letter on /seal)", () => {
  const body = () => functionBody("checkRealSeal");

  it("opens /seal at the last-walk size and reaches the Keep step", () => {
    const code = body();
    expect(code).toContain("/seal`");
    expect(code).toContain("LAST_WALK_SIZE");
    expect(code).toContain('[data-live-step="sealed"]');
    expect(code).toContain("[data-live-link]");
  });

  it("uses the backup-key path, not the passkey", () => {
    const code = body();
    expect(code).toContain("FALLBACK_BUTTON");
    expect(code).toContain('[data-live-fallback="backup"]');
    // The backup choice is pressed before the final seal control.
    expect(code.indexOf("FALLBACK_BUTTON")).toBeLessThan(code.indexOf("SEAL_WITH_KEY"));
  });

  it("passes only with one prepare, one seal and no opening request", () => {
    const code = body();
    expect(code).toContain("requests.letters === WALK_LETTER_POSTS && requests.openings === 0");
    expect(code).toContain("Seal with a backup key instead");
  });

  it("records its request tally for the summary", () => {
    expect(body()).toContain('recordTally(ctx, "J13", requests)');
  });

  it("the real letter opens at least three months after sealing", () => {
    expect(REAL_OPENS_DAYS).toBeGreaterThanOrEqual(90);
  });
});

describe("journey-check J14 definition (README walk)", () => {
  const body = () => functionBody("checkReadmeWalk");

  it("walks the three README personas at both README sizes", () => {
    expect(README_WALK_PERSONAS.map((p) => p.key)).toEqual(["us-maya", "eu-tomas", "us-priya"]);
    expect(README_WALK_SIZES).toEqual(["1440x900", "390x844"]);
    expect(body()).toContain("README_WALK_PERSONAS");
    expect(body()).toContain("README_WALK_SIZES");
  });

  it("only the fuel personas carry figures, so only they reach the tamper controls", () => {
    const withFigures = README_WALK_PERSONAS.filter((p) => p.figures).map((p) => p.key);
    expect(withFigures).toEqual(["us-maya", "eu-tomas"]);
    expect(body()).toContain("figures");
  });

  it("passes only with one opening request per walk", () => {
    expect(body()).toContain("requests.openings === WALK_OPENING_POSTS");
    expect(WALK_OPENING_POSTS).toBe(1);
  });

  it("records its request tally for the summary", () => {
    expect(body()).toContain('recordTally(ctx, "J14", requests)');
  });
});

describe("journey-check --reduced-motion and --no-js-shot flags", () => {
  it("both default to off", () => {
    const opts = parseArgs([...URL_ARG]);
    expect(opts.reducedMotion).toBe(false);
    expect(opts.noJsShot).toBe(false);
  });

  it("--reduced-motion turns the flag on", () => {
    expect(parseArgs([...URL_ARG, "--reduced-motion"]).reducedMotion).toBe(true);
  });

  it("--no-js-shot turns the flag on", () => {
    expect(parseArgs([...URL_ARG, "--no-js-shot"]).noJsShot).toBe(true);
  });

  it("both flags combine with --require", () => {
    const opts = parseArgs([...URL_ARG, "--reduced-motion", "--no-js-shot", "--require", "J11,J12"]);
    expect(opts.reducedMotion).toBe(true);
    expect(opts.noJsShot).toBe(true);
    expect(opts.require).toEqual(["J11", "J12"]);
  });

  it("an unknown flag still throws", () => {
    expect(() => parseArgs([...URL_ARG, "--reduce-motion"])).toThrow("unknown option --reduce-motion");
  });

  it("main maps --reduced-motion to the context motion setting", () => {
    expect(SCRIPT).toContain('motion: opts.reducedMotion ? "reduce" : "no-preference"');
  });

  it("main skips the JavaScript-disabled shot under --no-js-shot", () => {
    expect(SCRIPT).toContain("if (sweep && !opts.noJsShot) await jsOffShot(browser, ctx);");
  });
});

describe("journey-check seal and opening counters", () => {
  it("counts one prepare and one seal as letter requests", () => {
    const counts = { letters: 0, openings: 0 };
    countWalkRequest(counts, "POST", "https://revenant.devclef.se/api/letters/abc123/prepare");
    countWalkRequest(counts, "POST", "https://revenant.devclef.se/api/letters/abc123/seal");
    expect(counts).toEqual({ letters: 2, openings: 0 });
    expect(walkCountsOk(counts)).toBe(false);
  });

  it("counts an opening request", () => {
    const counts = { letters: 0, openings: 0 };
    countWalkRequest(counts, "POST", "https://revenant.devclef.se/api/openings");
    expect(counts.openings).toBe(1);
  });

  it("ignores GET requests and unrelated paths", () => {
    const counts = { letters: 0, openings: 0 };
    countWalkRequest(counts, "GET", "https://revenant.devclef.se/api/letters/abc123");
    countWalkRequest(counts, "POST", "https://revenant.devclef.se/api/figures");
    countWalkRequest(counts, "POST", "not a url");
    expect(counts).toEqual({ letters: 0, openings: 0 });
  });

  it("walkCountsOk needs exactly the expected prepare-seal and opening counts", () => {
    expect(walkCountsOk({ letters: WALK_LETTER_POSTS, openings: WALK_OPENING_POSTS })).toBe(true);
    expect(walkCountsOk({ letters: WALK_LETTER_POSTS, openings: 0 })).toBe(false);
    expect(walkCountsOk({ letters: WALK_LETTER_POSTS + 1, openings: WALK_OPENING_POSTS })).toBe(false);
  });

  it("tallyLine prints the section counts against the Client_Limits", () => {
    expect(tallyLine("J13", { letters: 2, openings: 0 })).toBe(
      `TALLY J13 letter requests (prepare and seal)=2 against ${CLIENT_LIMITS.seals}; openings=0 against ${CLIENT_LIMITS.openings}`,
    );
  });

  it("recordTally appends one entry per section to the run context", () => {
    const ctx = { tally: [] as Array<{ section: string; letters: number; openings: number }> };
    recordTally(ctx, "J14", { letters: 2, openings: 1 });
    expect(ctx.tally).toEqual([{ section: "J14", letters: 2, openings: 1 }]);
  });

  it("main prints every tally entry at the end of the run", () => {
    expect(SCRIPT).toContain("for (const entry of ctx.tally) console.log(tallyLine(entry.section, entry));");
  });
});

describe("journey-check helpers used by J13 and J14", () => {
  it("realOpensOn returns the date REAL_OPENS_DAYS later, as UTC YYYY-MM-DD", () => {
    expect(realOpensOn(Date.UTC(2026, 0, 1))).toBe("2026-04-11");
  });

  it("letterIdFromLink reads the id from a /l/<id> link only", () => {
    expect(letterIdFromLink("/l/abc_DEF-123", "https://revenant.devclef.se")).toBe("abc_DEF-123");
    expect(letterIdFromLink("https://revenant.devclef.se/l/xyz", "https://revenant.devclef.se")).toBe("xyz");
    expect(letterIdFromLink("/l/abc/extra", "https://revenant.devclef.se")).toBeNull();
    expect(letterIdFromLink("/demo", "https://revenant.devclef.se")).toBeNull();
  });
});
