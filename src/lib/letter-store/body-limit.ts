// Server-only cap on the size of a seal request body.
//
// This module must never be imported by browser code. The guard below throws
// if it is bundled into a client component, matching `clock.ts`.
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/letter-store/body-limit.ts is server-only and must not be imported in the browser.",
  );
}

/** Largest accepted seal request body, in characters. */
export const SEAL_BODY_MAX_CHARS = 100_000;
