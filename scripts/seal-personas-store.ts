// Database access for the persona sealing script only.
//
// The persona store and the two-table letter read used to live in
// src/lib/letter-store, which now holds real letters only (issue 41). They stay
// here, beside the one script that uses them, until that script is removed.
//
// `findPersonaLetter` reads a row by ID from `letters` or `demo_letters`, so the
// script can tell an already sealed persona from a real letter with the same
// ID. `storePersonaLetter` validates a sealed envelope, its hash and its
// time-lock secret, then inserts it into `demo_letters` with `kind = 'persona'`.
//
// This module never imports `@/lib/crypto`; it holds no key material. Driver
// errors are replaced with value-free errors, never chained via `cause`.

import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { demoLetters, letters } from "@/lib/db/schema/letters";
import { canonicalize, envelopeHash, parseEnvelope } from "@/lib/seal-format";
import {
  LetterStoreError,
  isUniqueViolation,
} from "@/lib/letter-store/errors";

/** The number of bytes a time-lock `serverSecret` must be. */
const SERVER_SECRET_BYTES = 32;

/** A letter row as the sealing script reads it. */
export interface FoundLetter {
  id: string;
  /** The sealed envelope as canonical JSON text. */
  envelope: string;
  envelopeHash: string;
  opensAt: Date;
  serverSecret: Buffer;
  /** `true` when the row is in `demo_letters`, `false` for `letters`. */
  demo: boolean;
  /** The database `now()`, read in the same statement as the row. */
  dbNow: Date;
}

/**
 * Read a letter by ID from `letters` or `demo_letters`, with the database
 * `now()`, in one parameterised statement.
 *
 * @returns The row, or `null` when neither table has that ID.
 */
export async function findPersonaLetter(id: string): Promise<FoundLetter | null> {
  let rows: Record<string, unknown>[];
  try {
    rows = await getDb().execute(sql`
      SELECT
        ${letters.id}            AS id,
        ${letters.envelope}      AS envelope,
        ${letters.envelopeHash}  AS envelope_hash,
        ${letters.opensAt}       AS opens_at,
        ${letters.serverSecret}  AS server_secret,
        false                    AS demo,
        now()                    AS db_now
      FROM ${letters}
      WHERE ${letters.id} = ${id}
      UNION ALL
      SELECT
        ${demoLetters.id}           AS id,
        ${demoLetters.envelope}     AS envelope,
        ${demoLetters.envelopeHash} AS envelope_hash,
        ${demoLetters.opensAt}      AS opens_at,
        ${demoLetters.serverSecret} AS server_secret,
        true                        AS demo,
        now()                       AS db_now
      FROM ${demoLetters}
      WHERE ${demoLetters.id} = ${id}
      LIMIT 1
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
    opensAt: toDate(row.opens_at),
    serverSecret: Buffer.isBuffer(row.server_secret)
      ? row.server_secret
      : Buffer.from(row.server_secret as Uint8Array),
    demo: row.demo === true,
    dbNow: toDate(row.db_now),
  };
}

/** Arguments to {@link storePersonaLetter}. */
export interface StorePersonaLetterArgs {
  /** The sealed envelope (header + ciphertext) as a parsed JSON value. */
  envelope: unknown;
  /** The SHA-256 of the canonical envelope, as submitted alongside it. */
  envelopeHash: string;
  /** The 32-byte per-letter time-lock secret. */
  serverSecret: Uint8Array;
}

/**
 * Validate and store a sealed persona letter in `demo_letters`.
 *
 * Steps, in order, so a mismatch is caught before any database query runs:
 *   1. Parse the envelope; a parse failure throws `check: "envelope"`.
 *   2. Require `serverSecret` to be exactly 32 bytes; else `check: "server_secret"`.
 *   3. Recompute the envelope hash and compare with the submitted one; a
 *      mismatch throws `check: "hash_mismatch"` and touches no database.
 *   4. In one transaction, confirm the ID is absent from both `letters` and
 *      `demo_letters`, then insert into `demo_letters` with `kind = 'persona'`.
 *      A present ID, or a primary-key violation, throws `check: "duplicate_id"`.
 */
export async function storePersonaLetter(
  args: StorePersonaLetterArgs,
): Promise<void> {
  const { envelope, envelopeHash: submittedHash, serverSecret } = args;

  const parsed = parseEnvelope(envelope);
  if (!parsed.ok) {
    throw new LetterStoreError("envelope");
  }
  const header = parsed.value;

  if (serverSecret.byteLength !== SERVER_SECRET_BYTES) {
    throw new LetterStoreError("server_secret");
  }

  const realHash = await envelopeHash(envelope);
  if (submittedHash !== realHash) {
    throw new LetterStoreError("hash_mismatch");
  }

  const id = header.letterId;
  const canonicalEnvelope = canonicalize(envelope);

  try {
    await getDb().transaction(async (tx) => {
      const existing = await tx.execute(sql`
        SELECT 1 AS present
        WHERE EXISTS (SELECT 1 FROM ${letters} WHERE ${letters.id} = ${id})
           OR EXISTS (SELECT 1 FROM ${demoLetters} WHERE ${demoLetters.id} = ${id})
      `);
      if (existing.length > 0) {
        throw new LetterStoreError("duplicate_id");
      }

      await tx.insert(demoLetters).values({
        id,
        kind: "persona",
        envelope: canonicalEnvelope,
        envelopeHash: realHash,
        sealedAt: new Date(header.sealedAt),
        opensAt: new Date(header.opensAt),
        serverSecret: Buffer.from(serverSecret),
      });
    });
  } catch (error) {
    if (error instanceof LetterStoreError) {
      throw error;
    }
    if (isUniqueViolation(error)) {
      throw new LetterStoreError("duplicate_id");
    }
    throw new Error("The letter could not be stored.");
  }
}

function toDate(value: unknown): Date {
  return value instanceof Date ? value : new Date(value as string | number);
}
