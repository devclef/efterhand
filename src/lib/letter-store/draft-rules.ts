// Server-only rules for drafts: how long a draft lives, how many may exist,
// and the advisory lock taken while one is created.
//
// `draftIsFresh` takes the server clock `now` as an argument and never reads a
// clock itself, so the caller decides which clock is authoritative (the
// database `clock_timestamp()` read in the seal or prepare transaction).
//
// This module must never be imported by browser code. The guard below throws
// if it is bundled into a client component, matching `clock.ts`.
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/letter-store/draft-rules.ts is server-only and must not be imported in the browser.",
  );
}

/** How long a prepared draft stays usable before the seal must arrive: 10 minutes. */
export const DRAFT_LIFETIME_MS = 600_000;

/** Maximum number of drafts kept at once. */
export const DRAFT_CAP = 1_000;

/** Attempts to find an unused draft ID before giving up. */
export const PREPARE_ID_ATTEMPTS = 3;

/** Postgres advisory lock key taken by createDraft. */
export const PREPARE_LOCK_KEY = 70601;

/**
 * Check that a draft is still fresh: `0 <= now - createdAt < DRAFT_LIFETIME_MS`.
 *
 * The lower bound rejects a draft created after `now`. The upper bound is
 * strict, so a draft exactly DRAFT_LIFETIME_MS old is stale.
 */
export function draftIsFresh(createdAt: Date, now: Date): boolean {
  const age = now.getTime() - createdAt.getTime();
  return age >= 0 && age < DRAFT_LIFETIME_MS;
}
