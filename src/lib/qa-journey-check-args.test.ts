import { describe, expect, it } from "vitest";

import {
  ALL_CHECKS,
  RETIRED_CHECKS,
  SEALED_LETTER_ENV,
  parseArgs,
  sealedLetterId,
  sweepRoutes,
} from "../../tools/qa/journey-check.mjs";

/**
 * Pure tests for the journey check's check list and options (issue #39): the
 * walks are /, /seal and a still-sealed /l/<id>, and the demo and sealing checks
 * are gone.
 */

const URL_ARG = ["--url", "https://efterhand.example"];

describe("journey-check check list", () => {
  it("runs the read-only checks by default", () => {
    expect(ALL_CHECKS).toEqual(["J1", "J3", "J4", "J5", "J6", "J7", "J8", "J9", "J15", "Q1.2"]);
    expect(parseArgs(URL_ARG).require).toEqual(ALL_CHECKS);
  });

  it("lists the demo and sealing checks as retired, and none of them runs by default", () => {
    expect(RETIRED_CHECKS).toEqual(["J2", "J10", "J11", "J12", "J13", "J14"]);
    for (const id of RETIRED_CHECKS) expect(ALL_CHECKS).not.toContain(id);
  });
});

describe("journey-check options", () => {
  it("--require trims spaces and upper-cases ids", () => {
    expect(parseArgs([...URL_ARG, "--require", " j1 , q1.2 "]).require).toEqual(["J1", "Q1.2"]);
  });

  it("requires --url", () => {
    expect(() => parseArgs(["--require", "J1"])).toThrow("--url is required");
  });

  it("an unknown flag throws", () => {
    expect(() => parseArgs([...URL_ARG, "--reveal"])).toThrow("unknown option --reveal");
  });

  it("--reduced-motion, --no-js-shot and --no-issue are read", () => {
    const opts = parseArgs([...URL_ARG, "--reduced-motion", "--no-js-shot", "--no-issue"]);
    expect(opts).toMatchObject({ reducedMotion: true, noJsShot: true, issue: false });
    expect(parseArgs(URL_ARG)).toMatchObject({ reducedMotion: false, noJsShot: false, issue: true });
  });
});

describe("journey-check still-sealed letter id", () => {
  it("--sealed-letter gives the id", () => {
    expect(parseArgs([...URL_ARG, "--sealed-letter", "abc_DEF-123"]).sealedLetter).toBe("abc_DEF-123");
    expect(parseArgs(URL_ARG).sealedLetter).toBeNull();
  });

  it("the flag wins over the environment value, which is used when no flag is given", () => {
    expect(sealedLetterId("fromFlag", { [SEALED_LETTER_ENV]: "fromEnv" })).toBe("fromFlag");
    expect(sealedLetterId(undefined, { [SEALED_LETTER_ENV]: " fromEnv " })).toBe("fromEnv");
  });

  it("no id from either source means the walk is skipped", () => {
    expect(sealedLetterId(undefined, {})).toBeNull();
    expect(sealedLetterId(undefined, { [SEALED_LETTER_ENV]: "  " })).toBeNull();
  });

  it("rejects an id that could change the path", () => {
    expect(() => parseArgs([...URL_ARG, "--sealed-letter", "../api/openings"])).toThrow(/letters, digits/);
    expect(() => sealedLetterId("a/b", {})).toThrow(/letters, digits/);
  });

  it("the page sweep opens /l/<id> only when an id is given", () => {
    expect(sweepRoutes(null)).toEqual(["/", "/seal", "/how-it-is-sealed"]);
    expect(sweepRoutes("abc")).toEqual(["/", "/seal", "/how-it-is-sealed", "/l/abc"]);
  });
});
