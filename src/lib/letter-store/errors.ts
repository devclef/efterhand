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
 *   - `lock_out_of_range`: used only by the demo store, which issue 41 removes.
 *   - `opens_at_too_early`: `opens_at` is less than three calendar months after the server clock (`storeRealLetter`).
 */
export type LetterStoreCheck =
  | "envelope"
  | "server_secret"
  | "hash_mismatch"
  | "duplicate_id"
  | "draft_not_found"
  | "busy"
  | "lock_out_of_range"
  | "opens_at_too_early";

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
  lock_out_of_range:
    "The lock must open 30 seconds after sealing, within the allowed window.",
  opens_at_too_early:
    "The opening date must be at least three calendar months after sealing.",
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
