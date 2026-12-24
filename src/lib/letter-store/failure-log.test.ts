// Unit tests for the server-only, value-free letter route failure line.

import { afterEach, describe, expect, it, vi } from "vitest";

import { letterFailureLine, logLetterFailure } from "./failure-log";

const MARK = "SECRET-MARK-7f3a";

/** An error carrying the mark in every field a driver error may have. */
function markedError(code: unknown): Error {
  const err = new Error(`boom ${MARK}`) as Error & Record<string, unknown>;
  err.name = `Name${MARK}`;
  err.stack = `stack ${MARK}`;
  err.code = code;
  err.detail = `detail ${MARK}`;
  err.hint = `hint ${MARK}`;
  err.where = `where ${MARK}`;
  err.parameters = [MARK];
  return err;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("letterFailureLine", () => {
  it("gives route and step only when the error has no code", () => {
    expect(letterFailureLine("letters.seal", "seal", new Error("x"))).toBe(
      "letter_route_failure route=letters.seal step=seal",
    );
  });

  it("adds a valid SQLSTATE found on the error", () => {
    expect(letterFailureLine("openings", "insert", { code: "23505" })).toBe(
      "letter_route_failure route=openings step=insert sqlstate=23505",
    );
  });

  it("adds a valid SQLSTATE found on the cause", () => {
    const err = new Error("wrapped", { cause: { code: "P0001" } });
    expect(letterFailureLine("letters.status", "read", err)).toBe(
      "letter_route_failure route=letters.status step=read sqlstate=P0001",
    );
  });

  it("prefers the error's own code over the cause's", () => {
    const err = Object.assign(new Error("x", { cause: { code: "22001" } }), {
      code: "57014",
    });
    expect(letterFailureLine("letters.secret", "read", err)).toBe(
      "letter_route_failure route=letters.secret step=read sqlstate=57014",
    );
  });

  it.each([
    ["too short", "2350"],
    ["too long", "235050"],
    ["lower case", "p0001"],
    ["a symbol", "23-05"],
    ["a number", 23505],
    ["the mark", MARK],
    ["a node code", "ECONNREFUSED"],
    ["a five-letter node code", "EPIPE"],
    ["another five-letter node code", "EPERM"],
    ["a trailing newline", "23505\n"],
  ])("leaves out an invalid code: %s", (_label, code) => {
    expect(letterFailureLine("letters.prepare", "insert", { code })).toBe(
      "letter_route_failure route=letters.prepare step=insert",
    );
    expect(
      letterFailureLine("letters.prepare", "insert", new Error("x", { cause: { code } })),
    ).toBe("letter_route_failure route=letters.prepare step=insert");
  });

  it("never holds the message, name, stack or extra fields", () => {
    const err = markedError("XX000");
    err.cause = markedError("YY000");
    const line = letterFailureLine("openings", "insert", err);
    expect(line).toBe("letter_route_failure route=openings step=insert sqlstate=XX000");
    for (const word of [MARK, "boom", "stack", "detail", "hint", "where", "parameters"]) {
      expect(line).not.toContain(word);
    }
  });

  it("never holds anything from an error with an invalid code", () => {
    const line = letterFailureLine("letters.seal", "seal", markedError(MARK));
    expect(line).toBe("letter_route_failure route=letters.seal step=seal");
  });

  it("leaves out the code when reading `code` throws", () => {
    const err = Object.defineProperty(new Error("x", { cause: { code: "23505" } }), "code", {
      get() {
        throw new Error(MARK);
      },
    });
    expect(letterFailureLine("openings", "insert", err)).toBe(
      "letter_route_failure route=openings step=insert",
    );
  });

  it("leaves out the code when reading `cause` throws", () => {
    const err = Object.defineProperty(new Error("x"), "cause", {
      get() {
        throw new Error(MARK);
      },
    });
    expect(letterFailureLine("letters.seal", "seal", err)).toBe(
      "letter_route_failure route=letters.seal step=seal",
    );
  });

  it("leaves out the code when a proxy throws on every read", () => {
    const err = new Proxy(
      {},
      {
        get() {
          throw new Error(MARK);
        },
        has() {
          throw new Error(MARK);
        },
      },
    );
    expect(letterFailureLine("letters.status", "read", err)).toBe(
      "letter_route_failure route=letters.status step=read",
    );
  });

  it.each([null, undefined, "a string", 42, Symbol("s")])(
    "copes with a non-object error: %s",
    (err) => {
      expect(letterFailureLine("letters.status", "respond", err)).toBe(
        "letter_route_failure route=letters.status step=respond",
      );
    },
  );
});

describe("logLetterFailure", () => {
  it("writes the line once with console.error and nothing else", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    logLetterFailure("letters.seal", "seal", markedError("23505"));

    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(
      "letter_route_failure route=letters.seal step=seal sqlstate=23505",
    );
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});
