import { describe, expect, it } from "vitest";

import {
  STILL_SEALED_THRESHOLD,
  compareStillSealed,
  isSealingRequest,
} from "../../tools/qa/journey-check.mjs";

/**
 * Pure tests for the journey check's still-sealed verdict (J15) and its sealing
 * request guard (NOPOST), issue #39. No network, no browser.
 */

describe("compareStillSealed (J15)", () => {
  it("passes when the letter answers 200 with status sealed", () => {
    const v = compareStillSealed({ httpStatus: 200, body: { status: "sealed", opensAt: "2027-06-01T00:00:00Z" } });
    expect(v).toEqual({ status: "pass", measured: 'status="sealed"', threshold: STILL_SEALED_THRESHOLD });
  });

  it("fails when the letter is already openable", () => {
    const v = compareStillSealed({ httpStatus: 200, body: { status: "openable" } });
    expect(v.status).toBe("fail");
    expect(v.measured).toBe('status="openable", need "sealed"');
  });

  it("fails on a non-200 answer, a failed request and a body with no status", () => {
    expect(compareStillSealed({ httpStatus: 404, body: null }).measured).toBe("HTTP 404");
    expect(compareStillSealed({ httpStatus: null, body: null }).measured).toBe("request failed");
    expect(compareStillSealed({ httpStatus: 200, body: null }).measured).toBe('status="none", need "sealed"');
  });
});

describe("isSealingRequest (NOPOST)", () => {
  const origin = "https://efterhand.example";

  it.each([
    ["POST", "/api/letters/prepare"],
    ["POST", "/api/letters/seal"],
    ["POST", "/api/letters"],
    ["PUT", "/api/letters/abc"],
    ["POST", "/api/openings"],
    ["POST", "/api/openings/abc"],
  ])("%s %s is a sealing request", (method, path) => {
    expect(isSealingRequest(method, `${origin}${path}`)).toBe(true);
  });

  it.each([
    ["GET", "/api/letters/abc"],
    ["GET", "/api/letters/abc/secret"],
    ["HEAD", "/api/letters/abc"],
    ["POST", "/api/figures"],
    ["POST", "/api/lettersx"],
  ])("%s %s is not", (method, path) => {
    expect(isSealingRequest(method, `${origin}${path}`)).toBe(false);
  });

  it("a malformed URL is not", () => {
    expect(isSealingRequest("POST", "not a url")).toBe(false);
  });
});
