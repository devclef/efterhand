// Client for POST /api/letters/shelf (spec 22, design.md).
//
// The token goes in the body only, never in a URL. Every failure (offline, 429,
// 500, any other status, a body of the wrong shape) is the same `ok: false`:
// the page says one thing for all of them. Never throws, logs or stores.

import { z } from "zod";

import {
  WAX_COLOURS,
  decodeBase64url,
  encodeBase64url,
  isLetterId,
} from "@/lib/seal-format";

export const SHELF_PATH = "/api/letters/shelf";

/** The most letters the route returns (design.md). */
const MAX_LETTERS = 500;
const NAME_NONCE_BYTES = 12;
const NAME_CIPHERTEXT_BYTES = 272;

/** Canonical unpadded base64url of exactly `length` bytes, decoded. */
const bytes = (length: number) =>
  z.string().transform((text, context) => {
    try {
      // Copied so the type says the buffer is a plain ArrayBuffer.
      return new Uint8Array(decodeBase64url(text, length));
    } catch {
      context.addIssue({ code: "custom", message: "invalid bytes" });
      return z.NEVER;
    }
  });

const shelfLetterSchema = z.strictObject({
  letterId: z.string().refine(isLetterId),
  sealedAt: z.iso.datetime(),
  opensAt: z.iso.datetime(),
  wax: z.enum(WAX_COLOURS),
  envelopeHash: z.string().regex(/^[0-9a-f]{64}$/),
  nameNonce: bytes(NAME_NONCE_BYTES),
  nameCiphertext: bytes(NAME_CIPHERTEXT_BYTES),
});

const shelfBodySchema = z.strictObject({
  now: z.iso.datetime(),
  letters: z.array(shelfLetterSchema).max(MAX_LETTERS),
});

/** One letter from the shelf, its name still encrypted. */
export type ShelfEntry = z.infer<typeof shelfLetterSchema>;

export type ShelfResponse =
  | { ok: true; now: string; letters: ShelfEntry[] }
  | { ok: false };

/** Ask for the letters of one shelf. The token bytes are the caller's to clear. */
export async function requestShelf(token: Uint8Array): Promise<ShelfResponse> {
  try {
    const response = await fetch(SHELF_PATH, {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      referrerPolicy: "no-referrer",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: encodeBase64url(token) }),
    });
    if (response.status !== 200) return { ok: false };
    const parsed = shelfBodySchema.safeParse(await response.json());
    return parsed.success ? { ok: true, ...parsed.data } : { ok: false };
  } catch {
    // Offline, or not JSON. The error is dropped: it could quote the body.
    return { ok: false };
  }
}
