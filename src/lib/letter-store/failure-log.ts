// Server-only, value-free failure line for the letter and openings routes.
//
// When a letter or opening route answers 5xx, the operator needs to know which
// route and which step failed, and the Postgres SQLSTATE when there is one.
// Nothing else may reach the log: the error's message, name, stack, detail,
// hint, where and parameters can carry ciphertext, the time-lock
// `serverSecret`, an encrypted recall answer or the connection string
// (`crypto.md`, `tech.md`). So the line is built only from the closed route and
// step names below and a code that passes the store's shared SQLSTATE check
// (`isSqlstate` in `errors.ts`: five digits or upper-case letters, at least one
// digit, so a Node code such as `EPIPE` is left out). Reading `code` or `cause`
// can throw (a getter, a proxy); then the line has no code.
//
// This is the only letter-store module allowed a console call, and it holds
// exactly one (the no-console source scan in this folder checks it).
//
// Import boundary: this module imports only the letter-store `errors` module.
// It never imports `@/lib/crypto`.
//
// This module must never be imported by browser code. The guard below throws if
// it is bundled into a client component, matching `clock.ts`.
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/letter-store/failure-log.ts is server-only and must not be imported in the browser.",
  );
}

import { sqlstateOf } from "@/lib/letter-store/errors";

/** The steps each route can fail at. Closed per route. */
export interface LetterRouteSteps {
  "letters.prepare": "limit" | "config" | "insert" | "respond";
  "letters.seal": "limit" | "config" | "body" | "validate" | "seal" | "respond";
  "letters.status": "validate" | "read" | "respond";
  "letters.secret": "validate" | "read" | "respond";
  "letters.shelf": "limit" | "body" | "validate" | "read" | "respond";
  openings: "limit" | "body" | "read" | "insert" | "respond";
}

/** The routes that log a failure line. */
export type LetterRoute = keyof LetterRouteSteps;

/** The steps the given route can fail at. */
export type LetterRouteStep<R extends LetterRoute> = LetterRouteSteps[R];

/**
 * The one diagnostic line for a failed letter or opening request. It holds the
 * route, the step and, only when it is a valid SQLSTATE on the error or on its
 * `cause` (where the Postgres driver puts it), the code. It never holds the
 * message, name, stack or any other field of the error.
 */
export function letterFailureLine<R extends LetterRoute>(
  route: R,
  step: LetterRouteStep<R>,
  err: unknown,
): string {
  // `sqlstateOf` reads `code`, then `cause.code`, inside its own try/catch.
  // The outer one keeps the line safe if that ever changes: a throw while
  // reading gives no code.
  let code: string | undefined;
  try {
    code = sqlstateOf(err);
  } catch {
    code = undefined;
  }
  const codePart = code === undefined ? "" : ` sqlstate=${code}`;
  return `letter_route_failure route=${route} step=${step}${codePart}`;
}

/** Writes the failure line once to the server log. */
export function logLetterFailure<R extends LetterRoute>(
  route: R,
  step: LetterRouteStep<R>,
  err: unknown,
): void {
  console.error(letterFailureLine(route, step, err));
}
