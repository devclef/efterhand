// Server-only rules for the shelf entry a seal may carry (spec 22, "The
// Efterhand passkey and the shelf" and "POST /api/letters/seal").
//
// The seal body may hold `shelf: { token, nameNonce, nameCiphertext }`, each
// canonical unpadded base64url of exactly 32, 12 and 272 bytes. The schema
// below decodes them strictly into bytes. A shelf is allowed only on a format 3
// envelope that has a passkey wrap: the shelf token comes from the passkey, so
// a backup-key-only letter cannot have one, and formats 1 and 2 predate it.
//
// The server stores SHA-256 of the token, never the token. `shelfHash` hashes
// it with `node:crypto`; this module never imports `@/lib/crypto`, which is
// browser-only. Nothing here logs, and no value from the shelf goes into an
// error message: a failed refine names only the field.
//
// This module must never be imported by browser code. The guard below throws if
// it is bundled into a client component, matching `errors.ts`.
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/letter-store/shelf.ts is server-only and must not be imported in the browser.",
  );
}

import { createHash } from "node:crypto";
import { z } from "zod";
import { decodeBase64url } from "@/lib/seal-format";

/** Decoded byte length of the shelf token. */
export const SHELF_TOKEN_BYTES = 32;
/** Decoded byte length of the AES-GCM nonce of the shelf name. */
export const SHELF_NAME_NONCE_BYTES = 12;
/** Decoded byte length of the padded, encrypted shelf name (256 + 16-byte tag). */
export const SHELF_NAME_CIPHERTEXT_BYTES = 272;

/** A shelf entry as decoded bytes. The token is hashed before it is stored. */
export interface ShelfEntry {
  token: Uint8Array;
  nameNonce: Uint8Array;
  nameCiphertext: Uint8Array;
}

/**
 * Canonical unpadded base64url of exactly `bytes` bytes, decoded to bytes. The
 * issue message is fixed and never echoes the submitted string.
 */
const base64urlOf = (bytes: number) =>
  z.string().transform((s, ctx): Uint8Array => {
    try {
      return decodeBase64url(s, bytes);
    } catch {
      ctx.addIssue({ code: "custom", message: `must be ${bytes} bytes` });
      return z.NEVER;
    }
  });

/** The `shelf` member of the seal body. Unknown keys are refused. */
export const shelfBodySchema = z.strictObject({
  token: base64urlOf(SHELF_TOKEN_BYTES),
  nameNonce: base64urlOf(SHELF_NAME_NONCE_BYTES),
  nameCiphertext: base64urlOf(SHELF_NAME_CIPHERTEXT_BYTES),
});

/** The header fields that decide whether a letter may have a shelf entry. */
export interface ShelfHeaderFacts {
  formatVersion: number;
  wrappedDeks: ReadonlyArray<{ factor: string }>;
}

/**
 * True when a letter with this header may carry a shelf entry: format 3 or
 * later, with a passkey wrap.
 */
export function shelfAllowed(header: ShelfHeaderFacts): boolean {
  return (
    header.formatVersion >= 3 &&
    header.wrappedDeks.some((wrap) => wrap.factor === "passkey")
  );
}

/** SHA-256 of the shelf token: the only form of it the server stores. */
export function shelfHash(token: Uint8Array): Buffer {
  return createHash("sha256").update(token).digest();
}
