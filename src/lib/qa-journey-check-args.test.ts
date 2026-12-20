import { describe, expect, it } from "vitest";

import { ALL_CHECKS, ON_DEMAND_CHECKS, parseArgs } from "../../tools/qa/journey-check.mjs";

/**
 * Pure tests for the journey check check selection (B3, issue #722): J11 runs
 * by default, J12 is on demand and runs only when named in --require.
 */

const URL_ARG = ["--url", "https://revenant.devclef.se"];

describe("journey-check default checks", () => {
  it("includes J11 in the default list", () => {
    expect(ALL_CHECKS).toContain("J11");
  });

  it("does not include J12 in the default list", () => {
    expect(ALL_CHECKS).not.toContain("J12");
  });

  it("lists J12, J13 and J14 as on demand", () => {
    expect(ON_DEMAND_CHECKS).toEqual(["J12", "J13", "J14"]);
  });

  it("a run with no --require uses the default list and leaves out J12", () => {
    const opts = parseArgs([...URL_ARG]);
    expect(opts.require).toEqual(ALL_CHECKS);
    expect(opts.require).toContain("J11");
    expect(opts.require).not.toContain("J12");
  });
});

describe("journey-check --require", () => {
  it("accepts J11 and J12 together", () => {
    const opts = parseArgs([...URL_ARG, "--require", "J11,J12"]);
    expect(opts.require).toEqual(["J11", "J12"]);
  });

  it("accepts J12 alone through --require", () => {
    const opts = parseArgs([...URL_ARG, "--require", "J12"]);
    expect(opts.require).toEqual(["J12"]);
  });

  it("trims spaces and upper-cases ids", () => {
    const opts = parseArgs([...URL_ARG, "--require", " j11 , j12 "]);
    expect(opts.require).toEqual(["J11", "J12"]);
  });

  it("keeps J12 out of any run whose --require does not name it", () => {
    const opts = parseArgs([...URL_ARG, "--require", "J1,J11"]);
    expect(opts.require).not.toContain("J12");
  });

  it("requires --url", () => {
    expect(() => parseArgs(["--require", "J11,J12"])).toThrow("--url is required");
  });
});
