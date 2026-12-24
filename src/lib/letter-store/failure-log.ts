// Server-only, value-free failure line for the letter and openings routes.
//
// When a letter or opening route answers 5xx, the operator needs to know which
// route and which step failed, and the Postgres SQLSTATE when there is one.
// Nothing else may reach the log: the error's message, name, stack, detail,
// hint, where and parameters can carry ciphertext, the time-lock
// `serverSecret`, an encrypted recall answer or the connection string
// (`crypto.md`, `tech.md`). So the line is built only from the closed route and
// step names below and a code that matches the five-character SQLSTATE form.
//
// This is the only letter-store module allowed a console call, and it holds
// exactly one (the no-console source scan in this folder checks it).
//
// Import boundary: this module imports nothing. It never imports `@/lib/crypto`.
//
// This module must never be imported by browser code. The guard below throws if
// it is bundled into a client component, matching `clock.ts`.
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/letter-store/failure-log.ts is server-only and must not be imported in the browser.",
  );
}

/** The steps each route can fail at. Closed per route. */
export interface LetterRouteSteps {
  "letters.prepare": "limit" | "config" | "insert" | "respond";
  "letters.seal": "limit" | "config" | "validate" | "read" | "seal" | "respond";
  "letters.status": "validate" | "read" | "respond";
  "letters.secret": "validate" | "read" | "respond";
  openings: "limit" | "validate" | "read" | "insert" | "respond";
}

/** The routes that log a failure line. */
export type LetterRoute = keyof LetterRouteSteps;

/** The steps the given route can fail at. */
export type LetterRouteStep<R extends LetterRoute> = LetterRouteSteps[R];

/** A Postgres SQLSTATE: exactly five digits or upper-case letters. */
const SQLSTATE = /^[0-9A-Z]{5}$/;

/** The `code` property of `value` when it is a valid SQLSTATE, else undefined. */
function sqlstateOf(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null || !("code" in value)) {
    return undefined;
  }
  const code = (value as { code: unknown }).code;
  return typeof code === "string" && SQLSTATE.test(code) ? code : undefined;
}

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
  const cause =
    typeof err === "object" && err !== null && "cause" in err
      ? (err as { cause: unknown }).cause
      : undefined;
  const code = sqlstateOf(err) ?? sqlstateOf(cause);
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
