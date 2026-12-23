// Server-only Postgres advisory lock key for sealing.
//
// `storeRealLetter` takes this lock inside its transaction, so two seals never
// race on the same draft. The value is fixed: it must not collide with
// `PREPARE_LOCK_KEY` in `draft-rules.ts`.
//
// This module must never be imported by browser code. The guard below throws if
// it is bundled into a client component, matching `clock.ts`.
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/letter-store/seal-lock.ts is server-only and must not be imported in the browser.",
  );
}

/** Postgres advisory lock key taken by the seal transaction. */
export const SEAL_LOCK_KEY = 70602;
