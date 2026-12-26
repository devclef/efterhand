// Test-only: store a format 1 or 2 letter straight into `letters`.
//
// POST /api/letters/seal accepts only format 3 (spec 22 R13.1), but letters
// sealed in formats 1 and 2 are still stored and must still open (R13.2). This
// helper writes such a row with one parameterised INSERT, the way
// `tools/qa/qa-letters.mjs` does, so tests can open them.
//
// Only test files under `src/test/integration/` may import it. No route and no
// `src/lib` module does, so the running app has no path to it. The `wax`
// column is left to its default, `red`, as for every row stored before
// format 3.

if (typeof window !== "undefined") {
  throw new Error(
    "src/test/integration/legacy-letters.ts is server-only and must not be imported in the browser.",
  );
}

import type { Sql } from "postgres";

import { canonicalize, envelopeHash } from "@/lib/seal-format";

/** A format 1 or 2 letter to store, as the browser sealed it. */
export interface LegacyLetter {
  /** The sealed envelope. Its `formatVersion` must be 1 or 2. */
  envelope: { formatVersion: number; letterId: string; sealedAt: string; opensAt: string };
  /** The 32-byte time-lock server secret. */
  serverSecret: Uint8Array;
  /** The stored `sealed_at`. Defaults to the header's `sealedAt`. */
  sealedAt?: string;
}

/**
 * Insert a format 1 or 2 letter into `letters` with its canonical envelope and
 * its SHA-256 envelope hash.
 *
 * @param sql A raw client on the test database.
 * @param letter The envelope and server secret to store.
 * @returns The stored envelope hash.
 * @throws When the envelope is not format 1 or 2: format 3 letters go through
 *   the seal route.
 */
export async function insertLegacyLetter(
  sql: Sql,
  letter: LegacyLetter,
): Promise<string> {
  const { envelope, serverSecret } = letter;
  if (envelope.formatVersion !== 1 && envelope.formatVersion !== 2) {
    throw new Error("insertLegacyLetter stores format 1 and 2 letters only.");
  }
  const hash = await envelopeHash(envelope);
  await sql`
    INSERT INTO letters (id, envelope, envelope_hash, sealed_at, opens_at, server_secret)
    VALUES (
      ${envelope.letterId},
      ${canonicalize(envelope)},
      ${hash},
      ${letter.sealedAt ?? envelope.sealedAt},
      ${envelope.opensAt},
      ${Buffer.from(serverSecret)}
    )
  `;
  return hash;
}
