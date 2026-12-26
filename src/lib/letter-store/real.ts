// Server-only store for real sealed letters (spec 08-judge-polish, R24).
//
// `storeRealLetter` validates a sealed envelope and its submitted hash, then in
// one transaction consumes the matching `letter_drafts` row and inserts the
// letter into `letters`. The server sets `sealed_at` from its own clock. The
// request's `opens_at` must meet the 3-calendar-month rule (`meetsRealLock`)
// against the database clock, and its header `sealedAt` must be close to that
// clock and not later than `opensAt`.
//
// A format 3 letter stores its header `wax` in `letters.wax`; formats 1 and 2
// store `red`. A letter sealed with the Efterhand passkey may also carry a shelf
// entry. Its `letter_shelf` row (SHA-256 of the shelf token, never the token,
// plus the encrypted name) is inserted in the same transaction as the letter,
// so both are stored or neither is.
//
// `findRealDraft` and `findRealLetter` are the read side. They touch only the
// `letter_drafts` and `letters` tables.
//
// Import boundary: this module imports `@/lib/db/client`, `@/lib/db/schema/letters`,
// `@/lib/seal-format` and the letter-store `errors`, `drafts`, `draft-rules`
// and `shelf` modules. It never
// imports `@/lib/crypto`; it holds no key material and performs no cryptography.
// No `console.*`: driver errors are replaced with value-free errors that keep
// only the SQLSTATE (`StoreFailure`). A failed
// route logs one fixed line through `failure-log.ts`, never values.
//
// This module must never be imported by browser code. The guard below throws if
// it is bundled into a client component, matching `drafts.ts`.
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/letter-store/real.ts is server-only and must not be imported in the browser.",
  );
}

import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { letterDrafts, letterShelf, letters } from "@/lib/db/schema/letters";
import {
  canonicalize,
  envelopeHash,
  meetsRealLock,
  parseEnvelope,
} from "@/lib/seal-format";
import { sweepExpiredDrafts } from "@/lib/letter-store/drafts";
import { draftIsFresh } from "@/lib/letter-store/draft-rules";
import {
  shelfAllowed,
  shelfHash,
  type ShelfEntry,
} from "@/lib/letter-store/shelf";
import {
  LetterStoreError,
  StoreFailure,
  isUniqueViolation,
} from "@/lib/letter-store/errors";

/** Allowed absolute difference, in minutes, between header `sealedAt` and the database clock. */
export const SEALED_AT_TOLERANCE_MINUTES = 5;

/** {@link SEALED_AT_TOLERANCE_MINUTES} in milliseconds, for comparing instants. */
export const SEALED_AT_TOLERANCE_MS = SEALED_AT_TOLERANCE_MINUTES * 60 * 1000;

/** Arguments to {@link storeRealLetter}. */
export interface StoreRealLetterArgs {
  /** The sealed real-letter envelope as a parsed JSON value. */
  envelope: unknown;
  /** The SHA-256 of the canonical envelope, as submitted alongside it. */
  envelopeHash: string;
  /**
   * The optional shelf entry, decoded. Allowed only on a format 3 envelope with
   * a passkey wrap. The token is hashed here and never stored or logged.
   */
  shelf?: ShelfEntry;
}

/** What a stored real letter reports back. `sealedAt` is the server's clock. */
export interface StoreRealLetterResult {
  letterId: string;
  sealedAt: Date;
  opensAt: Date;
}

/** A real draft row as stored in `letter_drafts`. */
export interface RealDraftRow {
  id: string;
  /** The 32-byte time-lock secret. Never logged or returned by this module's callers in a response. */
  serverSecret: Buffer;
  createdAt: Date;
}

/** A real letter row as stored in `letters`. */
export interface RealLetterRow {
  id: string;
  envelope: string;
  envelopeHash: string;
  sealedAt: Date;
  opensAt: Date;
  serverSecret: Buffer;
}

/**
 * Validate and store a sealed real letter, consuming its draft.
 *
 * The envelope is parsed, its format must be 3 or later (else `envelope`),
 * and its hash is re-checked, all before any database access. Then one transaction runs, in this order:
 *   1. Read `clock_timestamp()` once. That is the server time `now`.
 *   2. Sweep expired drafts with `sweepExpiredDrafts`, leaving this letter's
 *      draft alone. Drafts other seals hold are skipped, not waited on.
 *   3. The header `sealedAt` must be within `SEALED_AT_TOLERANCE_MS` of `now`
 *      and not later than `opensAt`, else `envelope`.
 *   4. Lock the draft row in `letter_drafts` (`SELECT ... FOR UPDATE`). No row,
 *      or a draft that is not fresh, throws `draft_not_found`.
 *   5. The ID must be absent from `letters`, else
 *      `duplicate_id`.
 *   6. `meetsRealLock(opens_at, now)` must hold, else `opens_at_too_early`.
 *   7. Insert into `letters` with `sealed_at = now`, the draft's
 *      `server_secret` and the wax colour, then the shelf row when there is
 *      one, then delete the draft.
 *
 * There is no global lock. The row lock in step 4 is the per-letter lock: two
 * seals of the same letter queue on it, and the second finds no draft. Seals
 * of different letters run side by side. The `letters` primary key still
 * catches a duplicate.
 *
 * Any throw rolls the whole transaction back, so the draft stays in place. A
 * unique-key violation on insert maps to `duplicate_id`. Any other driver error
 * becomes a value-free `StoreFailure` that keeps only its SQLSTATE, never
 * chained via `cause`.
 */
export async function storeRealLetter(
  args: StoreRealLetterArgs,
): Promise<StoreRealLetterResult> {
  const { envelope, envelopeHash: submittedHash, shelf } = args;

  const parsed = parseEnvelope(envelope);
  if (!parsed.ok) {
    throw new LetterStoreError("envelope");
  }
  const header = parsed.value;
  // New letters are format 3 only (spec 22 R13.1). Formats 1 and 2 still
  // parse, because stored letters of those formats must still open.
  if (header.formatVersion < 3) {
    throw new LetterStoreError("envelope");
  }

  const realHash = await envelopeHash(envelope);
  if (submittedHash !== realHash) {
    throw new LetterStoreError("hash_mismatch");
  }

  if (shelf !== undefined && !shelfAllowed(header)) {
    throw new LetterStoreError("shelf");
  }
  // Only format 3 gets here; the fallback keeps the type check honest.
  const wax = header.formatVersion === 3 ? header.wax : "red";
  const shelfRow =
    shelf === undefined
      ? undefined
      : {
          hash: shelfHash(shelf.token),
          nameNonce: Buffer.from(shelf.nameNonce),
          nameCiphertext: Buffer.from(shelf.nameCiphertext),
        };

  const id = header.letterId;
  const opensAt = new Date(header.opensAt);
  const canonicalEnvelope = canonicalize(envelope);

  const db = getDb();
  let sealedAt = new Date(0);
  try {
    await db.transaction(async (tx) => {
      const [clock] = await tx.execute<{ t: Date }>(
        sql`SELECT clock_timestamp() AS t`,
      );
      const now = new Date(clock.t);

      await sweepExpiredDrafts(tx, now, id);

      const sealedAtMs = new Date(header.sealedAt).getTime();
      if (
        Math.abs(sealedAtMs - now.getTime()) > SEALED_AT_TOLERANCE_MS ||
        sealedAtMs > opensAt.getTime()
      ) {
        throw new LetterStoreError("envelope");
      }

      const drafts = await tx.execute<{
        server_secret: Buffer;
        created_at: Date;
      }>(sql`
        SELECT ${letterDrafts.serverSecret}, ${letterDrafts.createdAt}
        FROM ${letterDrafts}
        WHERE ${letterDrafts.id} = ${id}
        FOR UPDATE
      `);
      const draft = drafts[0];
      if (!draft || !draftIsFresh(new Date(draft.created_at), now)) {
        throw new LetterStoreError("draft_not_found");
      }

      const taken = await tx.execute(sql`
        SELECT 1 AS present
        WHERE EXISTS (SELECT 1 FROM ${letters} WHERE ${letters.id} = ${id})
      `);
      if (taken.length > 0) {
        throw new LetterStoreError("duplicate_id");
      }

      if (!meetsRealLock(opensAt.getTime(), now.getTime())) {
        throw new LetterStoreError("opens_at_too_early");
      }

      // The server sets sealed_at; the request never supplies it (R24.14).
      sealedAt = now;
      await tx.execute(sql`
        INSERT INTO ${letters}
          (id, envelope, envelope_hash, sealed_at, opens_at, server_secret, wax)
        VALUES
          (${id}, ${canonicalEnvelope}, ${realHash}, ${now.toISOString()}, ${opensAt.toISOString()}, ${draft.server_secret}, ${wax})
      `);

      // Same transaction: a failing shelf insert rolls the letter back too.
      if (shelfRow !== undefined) {
        await tx.execute(sql`
          INSERT INTO ${letterShelf}
            (letter_id, shelf_hash, name_nonce, name_ciphertext)
          VALUES
            (${id}, ${shelfRow.hash}, ${shelfRow.nameNonce}, ${shelfRow.nameCiphertext})
        `);
      }

      await tx.execute(sql`
        DELETE FROM ${letterDrafts} WHERE ${letterDrafts.id} = ${id}
      `);
    });
  } catch (error) {
    if (error instanceof LetterStoreError) {
      throw error;
    }
    if (isUniqueViolation(error)) {
      throw new LetterStoreError("duplicate_id");
    }
    throw new StoreFailure("The letter could not be stored.", error);
  }

  return { letterId: id, sealedAt, opensAt };
}

/**
 * Read a real draft by letter ID from `letter_drafts`.
 *
 * @returns The draft row, or `null` when no draft has that ID. Expiry is not
 *   applied here; callers check freshness with `draftIsFresh`.
 */
export async function findRealDraft(id: string): Promise<RealDraftRow | null> {
  let rows: Array<Record<string, unknown>>;
  try {
    rows = await getDb().execute<Record<string, unknown>>(sql`
      SELECT ${letterDrafts.id} AS id,
             ${letterDrafts.serverSecret} AS server_secret,
             ${letterDrafts.createdAt} AS created_at
      FROM ${letterDrafts}
      WHERE ${letterDrafts.id} = ${id}
    `);
  } catch {
    throw new Error("The draft could not be read.");
  }
  const row = rows[0];
  if (!row) {
    return null;
  }
  return {
    id: String(row.id),
    serverSecret: Buffer.from(row.server_secret as Uint8Array),
    createdAt: new Date(row.created_at as string | Date),
  };
}

/**
 * Read a real sealed letter by letter ID from `letters`.
 *
 * @returns The letter row, or `null` when no real letter has that ID.
 */
export async function findRealLetter(id: string): Promise<RealLetterRow | null> {
  let rows: Array<Record<string, unknown>>;
  try {
    rows = await getDb().execute<Record<string, unknown>>(sql`
      SELECT ${letters.id} AS id,
             ${letters.envelope} AS envelope,
             ${letters.envelopeHash} AS envelope_hash,
             ${letters.sealedAt} AS sealed_at,
             ${letters.opensAt} AS opens_at,
             ${letters.serverSecret} AS server_secret
      FROM ${letters}
      WHERE ${letters.id} = ${id}
    `);
  } catch {
    throw new Error("The letter could not be read.");
  }
  const row = rows[0];
  if (!row) {
    return null;
  }
  return {
    id: String(row.id),
    envelope: String(row.envelope),
    envelopeHash: String(row.envelope_hash),
    sealedAt: new Date(row.sealed_at as string | Date),
    opensAt: new Date(row.opens_at as string | Date),
    serverSecret: Buffer.from(row.server_secret as Uint8Array),
  };
}
