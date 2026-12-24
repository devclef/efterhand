// Server-only draft store for sealed letters.
//
// `createDraft` issues the letter ID and the 32-byte time-lock `serverSecret`
// that the Seal_Route later uses. The draft row is written in one transaction
// that takes a Postgres advisory lock, reads the database clock once, removes
// expired drafts, enforces the draft cap and picks an unused ID.
//
// `sweepExpiredDrafts` is the shared expiry cleanup. `createDraft` and
// `storeRealLetter` (in `real.ts`) both call it inside their own transaction.
//
// The draft holds no letter content. Driver errors never leave this module:
// anything other than a `LetterStoreError` is replaced with a `StoreFailure`
// that keeps only the driver's SQLSTATE, so the server secret cannot reach a
// response or a log.
//
// This module must never be imported by browser code. The guard below throws if
// it is bundled into a client component, matching `clock.ts` and `errors.ts`.
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/letter-store/drafts.ts is server-only and must not be imported in the browser.",
  );
}

import { sql, type SQL } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { letterDrafts, letters } from "@/lib/db/schema/letters";
import { encodeBase64url } from "@/lib/seal-format/base64url";
import {
  DRAFT_CAP,
  DRAFT_LIFETIME_MS,
  PREPARE_ID_ATTEMPTS,
  PREPARE_LOCK_KEY,
} from "@/lib/letter-store/draft-rules";
import { LetterStoreError, StoreFailure } from "@/lib/letter-store/errors";
import { createLimiter, type Bucket } from "@/lib/letter-store/rate-limit";

/**
 * One client's share of {@link DRAFT_CAP}: 10 of 1,000 drafts (1%), counted
 * over one draft lifetime (10 minutes). It sits below the prepare limit of 20
 * per 10 minutes, so it is the tighter bound and no one client can hold more
 * than 1% of the cap.
 */
export const DRAFT_CAP_PER_CLIENT = DRAFT_CAP / 100;

/** The per-client draft share: {@link DRAFT_CAP_PER_CLIENT} per draft lifetime. */
export const DRAFT_SHARE_BUCKET: Bucket = {
  name: "draftShare",
  windows: [{ limit: DRAFT_CAP_PER_CLIENT, windowMs: DRAFT_LIFETIME_MS }],
};

// Counts are kept in the memory of the one app process (single replica, as
// for the other Client_Limits). Nothing is stored in the database, so the
// schema does not change and counts reset on restart.
const draftShares = createLimiter();

/**
 * Check and count one draft against `clientKey`'s share of the draft cap, in
 * one synchronous call. Call it before {@link createDraft}. Every attempt that
 * passes is counted, also when the draft later fails. Returns false, and
 * counts nothing, when the client has used its share. Never log the key.
 */
export function takeDraftShare(clientKey: string, now: number): boolean {
  return draftShares.take(DRAFT_SHARE_BUCKET, clientKey, now);
}

/** Forgets every client's draft share. For tests only. */
export function resetDraftSharesForTests(): void {
  draftShares.clear();
}

/** A prepared draft: the letter ID, its time-lock secret and the server clock read. */
export interface Draft {
  /** The 22-character letter ID. */
  letterId: string;
  /** The 32-byte per-letter time-lock secret. Never logged or returned to the client by this module. */
  serverSecret: Uint8Array;
  /** The database `clock_timestamp()` read in the same transaction; written as the draft's `created_at`. */
  serverNow: Date;
}

/** The one transaction method {@link sweepExpiredDrafts} needs. */
export interface SweepTx {
  execute(query: SQL): PromiseLike<unknown>;
}

/**
 * Delete drafts created before `now - DRAFT_LIFETIME_MS`, inside `tx`.
 *
 * The rows are picked by a subquery with `FOR UPDATE SKIP LOCKED`, so the
 * sweep never waits on a draft another transaction holds, such as a draft a
 * seal has locked. A skipped row is left for a later sweep.
 *
 * @param tx The open transaction.
 * @param now The server time read in that transaction.
 * @param exceptId A letter ID to leave alone; the seal passes the draft it is
 *   sealing, so its own freshness check decides what happens to it.
 */
export async function sweepExpiredDrafts(
  tx: SweepTx,
  now: Date,
  exceptId?: string,
): Promise<void> {
  const cutoff = new Date(now.getTime() - DRAFT_LIFETIME_MS).toISOString();
  const except =
    exceptId === undefined
      ? sql``
      : sql` AND ${letterDrafts.id} <> ${exceptId}`;
  await tx.execute(sql`
    DELETE FROM ${letterDrafts}
    WHERE ${letterDrafts.id} IN (
      SELECT ${letterDrafts.id} FROM ${letterDrafts}
      WHERE ${letterDrafts.createdAt} < ${cutoff}${except}
      FOR UPDATE SKIP LOCKED
    )
  `);
}

/** The default source of random bytes: the Web Crypto CSPRNG. */
function defaultRandomBytes(n: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

/**
 * Create a draft for a letter in `letter_drafts`.
 *
 * In one transaction:
 * 1. Take the advisory lock `PREPARE_LOCK_KEY`. It serialises prepares, so
 *    the global `DRAFT_CAP` count below cannot race. Seals do not take it.
 * 2. Read `clock_timestamp()` once; this is the server time `T`.
 * 3. Delete drafts created before `T - DRAFT_LIFETIME_MS` with
 *    {@link sweepExpiredDrafts}, skipping any draft a seal has locked.
 * 4. Count the remaining drafts. If `DRAFT_CAP` or more already exist, reject
 *    with `busy`, so at most `DRAFT_CAP` drafts are ever kept.
 * 5. Pick an ID up to `PREPARE_ID_ATTEMPTS` times, skipping any ID already used
 *    by a draft or a sealed letter.
 * 6. Insert the draft with `created_at = T`.
 *
 * @param randomBytes Source of random bytes, injectable for tests. It is called
 *   with 16 for an ID and 32 for the server secret.
 */
export async function createDraft(
  randomBytes: (n: number) => Uint8Array = defaultRandomBytes,
): Promise<Draft> {
  const db = getDb();
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${PREPARE_LOCK_KEY})`);

      const [clock] = await tx.execute<{ t: Date }>(
        sql`SELECT clock_timestamp() AS t`,
      );
      const now = new Date(clock.t);

      await sweepExpiredDrafts(tx, now);

      const [counted] = await tx.execute<{ n: number }>(
        sql`SELECT count(*)::int AS n FROM ${letterDrafts}`,
      );
      if (counted.n >= DRAFT_CAP) {
        throw new LetterStoreError("busy");
      }

      let id: string | undefined;
      for (let attempt = 0; attempt < PREPARE_ID_ATTEMPTS; attempt++) {
        const candidate = encodeBase64url(randomBytes(16));
        const taken = await tx.execute(sql`
          SELECT 1 AS present
          WHERE EXISTS (SELECT 1 FROM ${letterDrafts} WHERE ${letterDrafts.id} = ${candidate})
             OR EXISTS (SELECT 1 FROM ${letters} WHERE ${letters.id} = ${candidate})
        `);
        if (taken.length === 0) {
          id = candidate;
          break;
        }
      }
      if (id === undefined) {
        throw new Error("The draft could not be created.");
      }

      const serverSecret = randomBytes(32);
      await tx.execute(sql`
        INSERT INTO ${letterDrafts} (id, server_secret, created_at)
        VALUES (${id}, ${Buffer.from(serverSecret)}, ${now.toISOString()})
      `);

      return { letterId: id, serverSecret, serverNow: now };
    });
  } catch (error) {
    // Our own signals are re-raised unchanged. Every other error, including
    // driver errors whose detail can echo a stored value, is dropped and never
    // chained via `cause`. Only its SQLSTATE is kept.
    if (error instanceof LetterStoreError) {
      throw error;
    }
    throw new StoreFailure("The draft could not be created.", error);
  }
}
