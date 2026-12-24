// Server-only lookup of the letters on one shelf (spec 22, "POST
// /api/letters/shelf").
//
// The body is `{ token }`: canonical unpadded base64url of the 32-byte shelf
// token, decoded strictly by the same rule as the seal body's shelf entry. The
// token is hashed with `shelfHash` (SHA-256, `node:crypto`) and only the hash is
// bound into the query. The token itself is never stored, logged or returned.
//
// `listShelfLetters` joins `letter_shelf` to `letters` on `shelf_hash = $hash`
// (one bound parameter, served by `letter_shelf_hash_idx`), newest sealed first
// with the letter ID as a tiebreak, at most `SHELF_LIST_LIMIT` rows. It selects
// only what the shelf may show: never the envelope, the server secret, the
// shelf hash, or anything from `openings`, so whether a letter has been opened
// is not revealed.
//
// Import boundary: this module imports drizzle, the letters schema, the
// letter-store `errors` and `shelf` modules and the seal-format codec. It never
// imports `@/lib/crypto`, which is browser-only. No `console.*`: a driver error
// is replaced with a value-free `StoreFailure`.
//
// This module must never be imported by browser code. The guard below throws if
// it is bundled into a client component, matching `shelf.ts`.
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/letter-store/shelf-list.ts is server-only and must not be imported in the browser.",
  );
}

import { desc, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { z } from "zod";
import { letterShelf, letters } from "@/lib/db/schema/letters";
import { StoreFailure } from "@/lib/letter-store/errors";
import { shelfBodySchema, shelfHash } from "@/lib/letter-store/shelf";
import { encodeBase64url } from "@/lib/seal-format";

/** The most letters one shelf lookup returns. */
export const SHELF_LIST_LIMIT = 500;

/**
 * The body of `POST /api/letters/shelf`: `{ token }` only. The token is decoded
 * to its 32 bytes with the strict rule of the seal body's shelf entry. Unknown
 * keys are refused.
 */
export const shelfListBodySchema = z.strictObject({
  token: shelfBodySchema.shape.token,
});

/** One letter on a shelf, as the shelf route returns it. */
export interface ShelfLetter {
  /** The 22-character letter ID. */
  letterId: string;
  /** The sealing instant, ISO 8601 in UTC. */
  sealedAt: string;
  /** The opening instant, ISO 8601 in UTC. */
  opensAt: string;
  /** The wax colour, one of the six the `letters_wax_check` allows. */
  wax: string;
  /** SHA-256 of the canonical envelope, 64 lowercase hex, as stored. */
  envelopeHash: string;
  /** The 12-byte nonce of the shelf name, unpadded base64url. */
  nameNonce: string;
  /** The 272-byte encrypted shelf name, unpadded base64url. */
  nameCiphertext: string;
}

/**
 * The shelf query for a token hash, unexecuted. Exported so tests can inspect
 * the SQL it builds without a database.
 */
export function shelfLettersQuery(db: PostgresJsDatabase, hash: Buffer) {
  return db
    .select({
      letterId: letters.id,
      sealedAt: letters.sealedAt,
      opensAt: letters.opensAt,
      wax: letters.wax,
      envelopeHash: letters.envelopeHash,
      nameNonce: letterShelf.nameNonce,
      nameCiphertext: letterShelf.nameCiphertext,
    })
    .from(letterShelf)
    .innerJoin(letters, eq(letterShelf.letterId, letters.id))
    .where(eq(letterShelf.shelfHash, hash))
    .orderBy(desc(letters.sealedAt), desc(letters.id))
    .limit(SHELF_LIST_LIMIT);
}

/** A row as the driver returns it, before encoding. */
export interface ShelfLetterRow {
  letterId: string;
  sealedAt: Date;
  opensAt: Date;
  wax: string;
  envelopeHash: string;
  nameNonce: Uint8Array;
  nameCiphertext: Uint8Array;
}

/** Encode one driver row as a {@link ShelfLetter}, with exactly its keys. */
export function toShelfLetter(row: ShelfLetterRow): ShelfLetter {
  return {
    letterId: row.letterId,
    sealedAt: row.sealedAt.toISOString(),
    opensAt: row.opensAt.toISOString(),
    wax: row.wax,
    envelopeHash: row.envelopeHash,
    nameNonce: encodeBase64url(row.nameNonce),
    nameCiphertext: encodeBase64url(row.nameCiphertext),
  };
}

/**
 * The letters on the shelf of `token`, newest sealed first, at most
 * {@link SHELF_LIST_LIMIT}. An unknown token gives an empty list.
 *
 * @param db The database to read from.
 * @param token The decoded 32-byte shelf token. Only its SHA-256 is bound.
 */
export async function listShelfLetters(
  db: PostgresJsDatabase,
  token: Uint8Array,
): Promise<ShelfLetter[]> {
  let rows: ShelfLetterRow[];
  try {
    rows = await shelfLettersQuery(db, shelfHash(token));
  } catch (error) {
    // postgres-js errors can echo a stored value in `detail`; drop it and keep
    // only the SQLSTATE, never chained. The route turns this into a 500.
    throw new StoreFailure("The shelf could not be read.", error);
  }
  return rows.map(toShelfLetter);
}
