// Server-only error type for the letter store.
//
// `LetterStoreError` names which validation step rejected a store call. Its
// message is a fixed string per check and never carries a submitted value, so
// it is safe to log and to map to a response body.
//
// Import boundary: this module imports nothing. It never imports `@/lib/crypto`.
//
// This module must never be imported by browser code. The guard below throws if
// it is bundled into a client component, matching `clock.ts`.
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/letter-store/errors.ts is server-only and must not be imported in the browser.",
  );
}

/**
 * Which validation step rejected a store call.
 *   - `envelope`: the envelope did not parse as a known, valid sealed format.
 *   - `server_secret`: the time-lock secret was not exactly 32 bytes.
 *   - `hash_mismatch`: the submitted hash did not match the envelope's real hash.
 *   - `duplicate_id`: the letter ID already exists.
 *   - `draft_not_found`: no fresh draft exists for the letter ID.
 *   - `busy`: a cap is reached (for example the draft cap in `createDraft`).
 *   - `opens_at_too_early`: `opens_at` is less than three calendar months after the server clock (`storeRealLetter`).
 *   - `shelf`: a shelf entry came with an envelope that may not have one (below format 3, or no passkey wrap).
 */
export type LetterStoreCheck =
  | "envelope"
  | "server_secret"
  | "hash_mismatch"
  | "duplicate_id"
  | "draft_not_found"
  | "busy"
  | "opens_at_too_early"
  | "shelf";

/**
 * A fixed message per check. These strings never include any submitted value
 * (no ID, hash, secret or driver detail), so they are safe to log and surface.
 */
const MESSAGES: Record<LetterStoreCheck, string> = {
  envelope: "The sealed envelope is not a valid letter.",
  server_secret: "The server secret must be exactly 32 bytes.",
  hash_mismatch: "The envelope hash does not match the envelope.",
  duplicate_id: "A letter with this ID already exists.",
  draft_not_found: "No fresh draft exists for this letter.",
  busy: "The service is busy. Try again in a moment.",
  opens_at_too_early:
    "The opening date must be at least three calendar months after sealing.",
  shelf: "This letter cannot have a shelf entry.",
};

/**
 * Error thrown by the letter store. `check` names the step that failed; the
 * message is a fixed string for that check and never carries a value. Postgres
 * driver errors (whose `detail` can echo a stored value) are caught and
 * replaced with one of these, never chained via `cause`.
 */
export class LetterStoreError extends Error {
  readonly check: LetterStoreCheck;

  constructor(check: LetterStoreCheck) {
    super(MESSAGES[check]);
    this.name = "LetterStoreError";
    this.check = check;
  }
}

/** Five digits or upper-case letters: the shape of a Postgres SQLSTATE. */
const SQLSTATE_SHAPE = /^[0-9A-Z]{5}$/;

/**
 * True when `value` is a Postgres SQLSTATE: exactly five digits or upper-case
 * letters, with at least one digit. Every Postgres SQLSTATE holds a digit
 * (`23505`, `P0001`, `HV00A`); Node error codes of the same length such as
 * `EPIPE`, `EPERM` or `EBADF` hold none, so they are rejected.
 */
export function isSqlstate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    SQLSTATE_SHAPE.test(value) &&
    /[0-9]/.test(value)
  );
}

/** The `code` property of `value`, read without trusting the object. */
function readCode(value: unknown): unknown {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  return (value as { code?: unknown }).code;
}

/**
 * The SQLSTATE of a caught error: its own `code`, else `cause.code` (where a
 * wrapping layer puts the driver's). Only a valid {@link isSqlstate} code is
 * returned. Any throw while reading (a getter, a proxy) gives `undefined`. No
 * other field of the error is read.
 */
export function sqlstateOf(error: unknown): string | undefined {
  try {
    const own = readCode(error);
    if (isSqlstate(own)) {
      return own;
    }
    if (typeof error !== "object" || error === null) {
      return undefined;
    }
    const fromCause = readCode((error as { cause?: unknown }).cause);
    return isSqlstate(fromCause) ? fromCause : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A value-free failure from a letter-store query. The message is one of the
 * store's fixed strings. `code` is the driver's SQLSTATE when the caught error
 * had a valid one, else `undefined`. The driver error is never kept: there is
 * no `cause`, so its `detail`, message and stack cannot travel further.
 */
export class StoreFailure extends Error {
  readonly code: string | undefined;

  /**
   * @param message A fixed store message. Never pass a value from a request or
   *   a driver error.
   * @param caught The caught error. Only its SQLSTATE is read; it is not kept.
   */
  constructor(message: string, caught?: unknown) {
    super(message);
    this.name = "StoreFailure";
    this.code = sqlstateOf(caught);
  }
}

/**
 * True when a caught error is a Postgres unique/primary-key violation
 * (SQLSTATE 23505). postgres-js surfaces the SQLSTATE on the error's `code`
 * field. Read defensively without widening the type to the driver's.
 */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}
