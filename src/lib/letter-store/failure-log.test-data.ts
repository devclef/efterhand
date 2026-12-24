// Test-only helpers for the route tests that check the failure line.
//
// A route that answers 5xx writes exactly one value-free line through
// `logLetterFailure`. These helpers spy on every console method, build a driver
// error and a request that carry marked values, and check the captured output.
// Imported only by `*.test.ts` files.

import { expect, vi, type MockInstance } from "vitest";
import type { LetterRoute, LetterRouteStep } from "@/lib/letter-store/failure-log";

/** Marked values a request or a driver error may carry. None may be logged. */
export const MARKS = {
  message: "MSG-MARK-51c2",
  stack: "STACK-MARK-8d0e",
  detail: "DETAIL-MARK-3b9f",
  cause: "CAUSE-MARK-6a14",
  body: "BODY-MARK-e7d3",
  header: "HEADER-MARK-2f58",
  forwardedFor: "203.0.113.177",
  /** A valid letter ID, so the route goes past the ID check. */
  letterId: "MarkIdMarkIdMarkIdMarA",
} as const;

/** A Postgres-style driver error with a mark in every field, and code 23505. */
export function markedDriverError(): Error {
  const err = new Error(`driver ${MARKS.message}`, {
    cause: new Error(`cause ${MARKS.cause}`),
  }) as Error & Record<string, unknown>;
  err.stack = `Error: ${MARKS.stack}`;
  err.detail = `Key (id)=(${MARKS.detail}) already exists.`;
  err.code = "23505";
  return err;
}

/**
 * A marked wrapper with no code of its own whose `cause` is a marked driver
 * error with `code`, as a layer above postgres-js may throw it.
 */
export function markedWrappedDriverError(code: string): Error {
  const inner = markedDriverError() as Error & Record<string, unknown>;
  inner.code = code;
  const outer = new Error(`wrapper ${MARKS.message}`, { cause: inner }) as Error &
    Record<string, unknown>;
  outer.stack = `Error: ${MARKS.stack}`;
  outer.detail = MARKS.detail;
  return outer;
}

/**
 * Checks that a store error carries `code` (the SQLSTATE) and nothing from the
 * driver error: no `cause`, and no mark in its message, stack or any own field.
 */
export function expectCodeOnly(error: unknown, code: string, message: string): void {
  expect(error).toBeInstanceOf(Error);
  const err = error as Error & Record<string, unknown>;
  expect(err.message).toBe(message);
  expect(err.code).toBe(code);
  expect(err.cause).toBeUndefined();
  const seen = [
    err.message,
    err.stack ?? "",
    ...Object.getOwnPropertyNames(err).map((name) => String(err[name])),
  ].join("\n");
  for (const mark of Object.values(MARKS)) {
    expect(seen).not.toContain(mark);
  }
}

/** Headers carrying the header mark and the marked forwarded address. */
export function markedHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    "x-mark": MARKS.header,
    "x-forwarded-for": MARKS.forwardedFor,
    ...extra,
  };
}

/** Every function-valued method on `console`. */
function consoleMethods(): string[] {
  return Object.keys(console).filter(
    (name) => typeof (console as unknown as Record<string, unknown>)[name] === "function",
  );
}

/** Spies on every console method, silencing it. Restore with `vi.restoreAllMocks()`. */
export function spyOnConsole(): MockInstance[] {
  return consoleMethods().map((name) =>
    vi
      .spyOn(console as unknown as Record<string, () => void>, name)
      .mockImplementation(() => undefined),
  );
}

/** Every captured console call, each joined to one string. */
export function consoleLines(spies: MockInstance[]): string[] {
  return spies.flatMap((spy) =>
    spy.mock.calls.map((args) => args.map((a) => String(a)).join(" ")),
  );
}

/**
 * Checks that exactly one line was logged and that it is exactly
 * `letter_route_failure route=<route> step=<step>`, followed by
 * ` sqlstate=<code>` when a code is expected. Nothing else may be on the line,
 * so it holds none of the marks either.
 */
export function expectOneFailureLine<R extends LetterRoute>(
  spies: MockInstance[],
  route: R,
  step: LetterRouteStep<R>,
  sqlstate?: string,
): void {
  const lines = consoleLines(spies);
  expect(lines).toHaveLength(1);
  const codePart = sqlstate === undefined ? "" : ` sqlstate=${sqlstate}`;
  expect(lines[0]).toBe(`letter_route_failure route=${route} step=${step}${codePart}`);
  for (const mark of Object.values(MARKS)) {
    expect(lines[0]).not.toContain(mark);
  }
}

/** Checks that nothing was logged. */
export function expectNoLines(spies: MockInstance[]): void {
  expect(consoleLines(spies)).toEqual([]);
}
