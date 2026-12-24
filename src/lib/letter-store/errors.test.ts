// Unit tests for `LetterStoreError`, `StoreFailure`, the SQLSTATE readers and
// `isUniqueViolation`.

import { describe, expect, it } from "vitest";
import {
  LetterStoreError,
  StoreFailure,
  isSqlstate,
  isUniqueViolation,
  sqlstateOf,
  type LetterStoreCheck,
} from "./errors";

const CHECKS: readonly LetterStoreCheck[] = [
  "envelope",
  "server_secret",
  "hash_mismatch",
  "duplicate_id",
  "draft_not_found",
  "busy",
  "opens_at_too_early",
  "shelf",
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

describe("isSqlstate", () => {
  it.each(["23505", "P0001", "40P01", "HV00A", "XX000"])("accepts %s", (code) => {
    expect(isSqlstate(code)).toBe(true);
  });

  it.each([
    ["EPIPE", "EPIPE"],
    ["EPERM", "EPERM"],
    ["too short", "2350"],
    ["too long", "235050"],
    ["lower case", "p0001"],
    ["a trailing newline", "23505\n"],
    ["a number", 23505],
    ["undefined", undefined],
  ])("rejects %s", (_label, code) => {
    expect(isSqlstate(code)).toBe(false);
  });
});

describe("sqlstateOf", () => {
  it("prefers the error's own code, then the cause's", () => {
    expect(sqlstateOf({ code: "57014", cause: { code: "22001" } })).toBe("57014");
    expect(sqlstateOf({ code: "EPIPE", cause: { code: "22001" } })).toBe("22001");
    expect(sqlstateOf(new Error("x", { cause: { code: "22001" } }))).toBe("22001");
  });

  it("gives undefined when a getter throws", () => {
    const err = Object.defineProperty({}, "code", {
      get() {
        throw new Error("boom");
      },
    });
    expect(sqlstateOf(err)).toBeUndefined();
  });

  it.each([null, undefined, "23505", 23505])("gives undefined for %s", (value) => {
    expect(sqlstateOf(value)).toBeUndefined();
  });
});

describe("StoreFailure", () => {
  it("keeps the fixed message and the SQLSTATE, and no cause", () => {
    const driver = Object.assign(new Error("detail MARK"), { code: "23503", detail: "MARK" });
    const failure = new StoreFailure("The letter could not be read.", driver);
    expect(failure).toBeInstanceOf(Error);
    expect(failure.name).toBe("StoreFailure");
    expect(failure.message).toBe("The letter could not be read.");
    expect(failure.code).toBe("23503");
    expect(failure.cause).toBeUndefined();
    expect(Object.values(failure).join(" ")).not.toContain("MARK");
  });

  it("has no code when the caught error has no valid one", () => {
    expect(new StoreFailure("x", { code: "EPIPE" }).code).toBeUndefined();
    expect(new StoreFailure("x").code).toBeUndefined();
  });
});
