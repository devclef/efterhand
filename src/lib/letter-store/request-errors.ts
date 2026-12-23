// Server-only helpers for request validation errors in the letter and
// openings routes.
//
// Import boundary: this module imports only the Zod types. It never imports
// `@/lib/crypto`.
//
// This module must never be imported by browser code. The guard below throws if
// it is bundled into a client component, matching `errors.ts`.
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/letter-store/request-errors.ts is server-only and must not be imported in the browser.",
  );
}

import type { z } from "zod";

/**
 * The name of the first failing field in a Zod error, for the `invalid_body`
 * response. Uses the first issue's path head (e.g. `nonce`), falling back to
 * `body` when the issue has no path (a top-level type or unknown-key error). No
 * submitted value is read, so nothing can be echoed back (R8.3).
 */
export function firstIssueField(error: z.ZodError): string {
  const head = error.issues[0]?.path[0];
  return typeof head === "string" || typeof head === "number"
    ? String(head)
    : "body";
}
