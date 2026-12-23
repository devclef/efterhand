// Unit tests for `LetterStoreError` and `isUniqueViolation`.

import { describe, expect, it } from "vitest";
import {
  LetterStoreError,
  isUniqueViolation,
  type LetterStoreCheck,
} from "./errors";

const CHECKS: readonly LetterStoreCheck[] = [
  "envelope",
  "server_secret",
  "hash_mismatch",
  "duplicate_id",
  "draft_not_found",
  "busy",
  "lock_out_of_range",
  "opens_at_too_early",
];

describe("LetterStoreError", () => {
  it.each(CHECKS)("carries check %s with a fixed, non-empty message", (check) => {
    const error = new LetterStoreError(check);
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(LetterStoreError);
    expect(error.name).toBe("LetterStoreError");
    expect(error.check).toBe(check);
    expect(error.message.length).toBeGreaterThan(0);
    expect(error.cause).toBeUndefined();
  });

  it("gives the same message for the same check every time", () => {
    expect(new LetterStoreError("busy").message).toBe(
      new LetterStoreError("busy").message,
    );
  });

  it("gives each check its own message", () => {
    const messages = new Set(CHECKS.map((c) => new LetterStoreError(c).message));
    expect(messages.size).toBe(CHECKS.length);
  });

  it("names the three-month rule for opens_at_too_early", () => {
    expect(new LetterStoreError("opens_at_too_early").message).toMatch(
      /three calendar months/,
    );
  });
});

describe("isUniqueViolation", () => {
  it("is true for SQLSTATE 23505", () => {
    expect(isUniqueViolation({ code: "23505" })).toBe(true);
  });

  it.each([
    ["another SQLSTATE", { code: "23503" }],
    ["no code", new Error("x")],
    ["null", null],
    ["a string", "23505"],
    ["a numeric code", { code: 23505 }],
  ])("is false for %s", (_label, value) => {
    expect(isUniqueViolation(value)).toBe(false);
  });
});
