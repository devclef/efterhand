import { describe, expect, it } from "vitest";

import {
  LAST_WALK_VARIANTS,
  WALK_LETTER_POSTS,
  WALK_OPENING_POSTS,
  countWalkRequest,
  formatLine,
  keyLeaks,
  normaliseKey,
  redactKey,
  walkCountsOk,
} from "../../tools/qa/journey-check.mjs";

/**
 * Pure tests for the J11 and J12 walks (spec 21 task 13, issue #722): the result
 * line format, the key scan (requirement 12.5) and the request counts.
 */

const KEY = "ABCD1234EFGH5678JKLM";

describe("J11 and J12 variants", () => {
  it("defines J11 with Simulated_Mode and J12 with the backup fallback", () => {
    const ids = LAST_WALK_VARIANTS.map((v) => v.id);
    expect(ids).toEqual(["J11", "J12"]);
    expect(LAST_WALK_VARIANTS.find((v) => v.id === "J11")?.backupOnly).toBe(false);
    expect(LAST_WALK_VARIANTS.find((v) => v.id === "J12")?.backupOnly).toBe(true);
  });
});

describe("result line format", () => {
  it("prints a J11 pass in the Journey_Check format", () => {
    const line = formatLine({
      id: "J11",
      where: "/demo/live 1440x900 then /l/<id>",
      status: "pass",
      measured: "receipts shown; requests=12 letters=2 openings=1",
      threshold: "receipts within 60 s of unlock",
    });
    expect(line).toBe(
      "PASS J11 /demo/live 1440x900 then /l/<id> receipts shown; requests=12 letters=2 openings=1 threshold=receipts within 60 s of unlock",
    );
  });

  it("prints a J12 failure with the step reached", () => {
    const line = formatLine({
      id: "J12",
      where: "/demo/live 1440x900 then /l/<id>",
      status: "fail",
      measured: 'stopped at "countdown": Timeout 45000ms exceeded',
      threshold: "no key printed",
    });
    expect(line.startsWith("FAIL J12 ")).toBe(true);
    expect(line).toContain('stopped at "countdown"');
  });
});

describe("key scan (requirement 12.5)", () => {
  it("normalises the printed key text to the form the unlock field reads", () => {
    expect(normaliseKey("abcd1234-efgh5678 jklm")).toBe("ABCD1234EFGH5678JKLM");
  });

  it("finds the key anywhere in a line, in any letter case", () => {
    expect(keyLeaks(`stopped at "x": ${KEY}`, KEY)).toBe(true);
    expect(keyLeaks(`stopped at "x": ${KEY.toLowerCase()}`, KEY)).toBe(true);
  });

  it("finds nothing when the key is absent or empty", () => {
    expect(keyLeaks("receipts shown; requests=12", KEY)).toBe(false);
    expect(keyLeaks("anything", "")).toBe(false);
  });

  it("redacts every copy of the key, in any letter case", () => {
    const text = `typed ${KEY} then ${KEY.toLowerCase()}`;
    const out = redactKey(text, KEY);
    expect(keyLeaks(out, KEY)).toBe(false);
    expect(out).toBe("typed [redacted] then [redacted]");
  });

  it("keeps a result line free of the key even when a message carries it", () => {
    const measured = redactKey(`unlock field rejected ${KEY}`, KEY);
    const line = formatLine({ id: "J11", where: "x", status: "fail", measured, threshold: "no key printed" });
    expect(keyLeaks(line, KEY)).toBe(false);
  });

  it("escapes characters that have a meaning in a regular expression", () => {
    expect(redactKey("a.b*c", "a.b*c")).toBe("[redacted]");
    expect(redactKey("axb", "a.b")).toBe("axb");
  });
});

describe("request counts (requirement 12.4)", () => {
  it("counts the prepare and seal POSTs to /api/letters and the opening POST to /api/openings", () => {
    const counts = { total: 0, letters: 0, openings: 0 };
    countWalkRequest(counts, "POST", "https://revenant.devclef.se/api/letters/demo/prepare");
    countWalkRequest(counts, "POST", "https://revenant.devclef.se/api/letters/demo/seal");
    countWalkRequest(counts, "POST", "https://revenant.devclef.se/api/openings");
    expect(counts).toMatchObject({ letters: 2, openings: 1 });
  });

  it("ignores GET requests, the server secret fetch and other paths", () => {
    const counts = { total: 0, letters: 0, openings: 0 };
    countWalkRequest(counts, "GET", "https://revenant.devclef.se/api/letters/abc/secret");
    countWalkRequest(counts, "POST", "https://revenant.devclef.se/api/figures");
    countWalkRequest(counts, "POST", "not a url");
    expect(counts).toMatchObject({ letters: 0, openings: 0 });
  });

  it("accepts exactly one prepare, one seal and one opening", () => {
    expect(WALK_LETTER_POSTS).toBe(2);
    expect(WALK_OPENING_POSTS).toBe(1);
    expect(walkCountsOk({ letters: 2, openings: 1 })).toBe(true);
    expect(walkCountsOk({ letters: 2, openings: 2 })).toBe(false);
    expect(walkCountsOk({ letters: 4, openings: 1 })).toBe(false);
  });
});
