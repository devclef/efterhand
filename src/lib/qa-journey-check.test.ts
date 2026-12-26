import { describe, expect, it } from "vitest";

import {
  STILL_SEALED_THRESHOLD,
  compareStillSealed,
  isWriteRequest,
} from "../../tools/qa/journey-check.mjs";

/**
 * Pure tests for the journey check's still-sealed verdict (J15) and its request
 * guard (NOPOST), issues #39 and #142. No network, no browser.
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

describe("isWriteRequest (NOPOST)", () => {
  it.each(["POST", "PUT", "PATCH", "DELETE", "OPTIONS"])("%s to the app is aborted", (method) => {
    expect(isWriteRequest(method)).toBe(true);
  });

  it.each(["GET", "HEAD"])("%s is let through", (method) => {
    expect(isWriteRequest(method)).toBe(false);
  });
});
