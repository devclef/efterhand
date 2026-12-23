import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import {
  ALL_CHECKS,
  RETIRED_CHECKS,
  SEALED_LETTER_ENV,
  USAGE,
  main,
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
    expect(RETIRED_CHECKS).toEqual(["J2", "J10", "J11", "J12", "J13"]);
    for (const id of RETIRED_CHECKS) expect(ALL_CHECKS).not.toContain(id);
  });

  it("has no J14: the README walk-through check and its code are gone", () => {
    expect(ALL_CHECKS).not.toContain("J14");
    expect(RETIRED_CHECKS).not.toContain("J14");
    const source = readFileSync(new URL("../../tools/qa/journey-check.mjs", import.meta.url), "utf8");
    expect(source).not.toMatch(/\bJ14\b/);
    expect(source).not.toMatch(/walk-through|judges/i);
  });
});

describe("journey-check options", () => {
  it("--require trims spaces and upper-cases ids", () => {
    expect(parseArgs([...URL_ARG, "--require", " j1 , q1.2 "]).require).toEqual(["J1", "Q1.2"]);
  });

  it("requires --url and names the usage", () => {
    expect(() => parseArgs(["--require", "J1"])).toThrow("--url is required");
    expect(() => parseArgs([])).toThrow(USAGE);
  });

  it("rejects a --url that is not an http or https origin", () => {
    expect(() => parseArgs(["--url", "not a url"])).toThrow("--url must be an http or https origin");
    expect(() => parseArgs(["--url", "file:///etc/passwd"])).toThrow("--url must be an http or https origin");
  });

  it("has no default host and no environment fallback", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const env = { PRODUCTION_URL: "https://efterhand.example", JOURNEY_URL: "https://efterhand.example", APP_ORIGIN: "https://efterhand.example" } as unknown as NodeJS.ProcessEnv;
      await expect(main(["--no-issue"], env)).resolves.toBe(2);
      expect(error).toHaveBeenCalledWith(expect.stringContaining("--url is required"));
    } finally {
      error.mockRestore();
    }
    const source = readFileSync(new URL("../../tools/qa/journey-check.mjs", import.meta.url), "utf8");
    const hosts = [...source.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1]);
    expect(hosts.filter((h) => h !== "api.github.com")).toEqual([]);
    expect(source).not.toMatch(/env\.(PRODUCTION_URL|APP_ORIGIN|JOURNEY_URL)/);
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
    expect(sweepRoutes(null)).toEqual(["/", "/seal"]);
    expect(sweepRoutes("abc")).toEqual(["/", "/seal", "/l/abc"]);
  });
});
