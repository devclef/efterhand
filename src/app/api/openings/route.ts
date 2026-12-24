// POST /api/openings — record an encrypted recall-answer record for a letter.
//
// After a letter opens, the browser asks the sealed recall questions and
// encrypts the answers in the browser, then posts the ciphertext here BEFORE
// the letter contents are shown (product "Recall first", R7). The server only
// ever stores ciphertext: it never decrypts, never reads the answers and never
// imports `@/lib/crypto`. The answer record lands in the append-only `openings`
// table, which no application code can later update or delete.
//
// Checks run STRICTLY in the design order, so a large or malformed request is
// rejected before any database work, and the existence of a letter is never
// revealed to a request that could not have been well-formed anyway:
//   1. too large (body over 100,000 bytes)                        -> 413
//   2. body is not UTF-8 or not JSON                               -> 400
//   3. body fails the Zod shape/field constraints                 -> 400
//   4. ciphertext decodes to more than 65,536 bytes               -> 413
//   5. letterId malformed or unknown                              -> 404
//   6. letter not yet openable                                    -> 403
//   7. insert succeeds                                            -> 201
// Client_Limit runs first and counts every attempt; the byte and per-letter
// budgets are taken as soon as their input is known. Any refusal -> 429 busy.
// Check 1 counts the bytes as the body streams in and stops reading once it
// passes the cap, whatever `Content-Length` says. A declared length over the
// cap is refused before reading, as a fast path only.
// Any unexpected throw becomes a fixed 500 and one value-free line through
// `logLetterFailure` (route, step, SQLSTATE), never a value; the error is never
// chained (R8.6). 4xx and 429 answers log nothing.
//
// Every response — success and error — carries `Cache-Control: no-store` via
// `http.ts`. A validation error names only the failing field, never echoing a
// submitted value (R8.3). Unknown keys in the body (e.g. a client-supplied
// `openedAt`) are stripped and ignored (R7.1): the recorded opening time is the
// database clock's.

import { z } from "zod";
import { findLetter, insertOpening } from "@/lib/letter-store/queries";
import { isOpenable } from "@/lib/letter-store/clock";
import {
  json,
  NOT_FOUND,
  INTERNAL,
  TOO_LARGE,
  invalidBody,
} from "@/lib/letter-store/http";
import { firstIssueField } from "@/lib/letter-store/request-errors";
import {
  logLetterFailure,
  type LetterRouteStep,
} from "@/lib/letter-store/failure-log";
import {
  OPENINGS_BODY_MAX_BYTES,
  declaresTooLarge,
  readBodyCapped,
} from "@/lib/letter-store/body-limit";
import { decodeBase64url, isLetterId } from "@/lib/seal-format";
import {
  LIMITED_RESPONSE,
  OPENINGS_CLIENT_BUCKET,
  OPENINGS_CLIENT_BYTES_BUCKET,
  OPENINGS_LETTER_BUCKET,
  OPENINGS_LETTER_BYTES_BUCKET,
  clientKey,
  openingsLimiter,
} from "@/lib/letter-store/rate-limit";

// This route writes to the database and must reflect the server clock on every
// request: never statically cached, always run on the Node.js runtime.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The maximum accepted ciphertext size in bytes. 65,536 is accepted; one more
// byte is rejected. This mirrors the `openings_ciphertext_len` CHECK so an
// oversized record is refused by the route with a clean 413 rather than a 500
// from the database constraint.
const MAX_CIPHERTEXT_BYTES = 65_536;

/**
 * The request body shape. A plain `z.object` strips unknown keys (so a client
 * `openedAt` is ignored, not rejected — R7.1). Both `ciphertext` and `nonce`
 * must be valid unpadded base64url; `nonce` must decode to exactly 12 bytes
 * (the AES-GCM nonce) and `ciphertext` to at least one byte. The upper
 * ciphertext bound is checked separately so it can return 413 rather than 400.
 */
const bodySchema = z.object({
  letterId: z.string(),
  ciphertext: z.string().refine(decodesToAtLeastOneByte, {
    message: "invalid base64url ciphertext",
  }),
  nonce: z.string().refine((s) => decodesToExactly(s, 12), {
    message: "invalid base64url nonce",
  }),
});

/**
 * Record an encrypted recall-answer record for a letter.
 *
 * @param request The incoming request. Its body is read under a byte cap,
 *   then parsed as JSON and validated.
 * @returns A JSON response per the design Routes table.
 */
export async function POST(request: Request): Promise<Response> {
  // The step the handler is in, so a failure line names where it failed. The
  // inner catches (JSON parse, base64url decode) answer 400 or return false and
  // never rethrow, so only the outer catch logs.
  let step: LetterRouteStep<"openings"> = "limit";
  try {
    // Client_Limit: 30 posts per 10 minutes from one Client_Key, checked and
    // counted in one synchronous take before the body is read. Every attempt
    // counts, including ones that fail a check below or the insert. A request
    // with no proxy address uses the shared key.
    const now = Date.now();
    const key = clientKey(request.headers);
    if (!openingsLimiter.take(OPENINGS_CLIENT_BUCKET, key, now)) {
      return limited();
    }
    step = "validate";

    // (1) Size in bytes: reject before parsing anything larger than the bound.
    // A sealed recall record is small; the cap rejects abuse before any JSON
    // parse or database work. The declared Content-Length is a fast path; the
    // streamed byte count is the authoritative check.
    if (declaresTooLarge(request, OPENINGS_BODY_MAX_BYTES)) {
      return json(413, TOO_LARGE);
    }
    const body = await readBodyCapped(request, OPENINGS_BODY_MAX_BYTES);
    if (!body.ok) {
      return body.error === "too_large"
        ? json(413, TOO_LARGE)
        : json(400, invalidBody("body"));
    }
    const bodyText = body.text;

    // (2) JSON: a body that is not valid JSON is a bad request.
    let parsed: unknown;
    try {
      parsed = JSON.parse(bodyText);
    } catch {
      return json(400, invalidBody("body"));
    }

    // (3) Shape and field constraints. On failure, name only the first failing
    // field's path, never echoing any submitted value (R8.3).
    const result = bodySchema.safeParse(parsed);
    if (!result.success) {
      const field = firstIssueField(result.error);
      return json(400, invalidBody(field));
    }
    const { letterId, ciphertext, nonce } = result.data;

    // (4) Oversized ciphertext -> 413 (65,536 bytes accepted, one more
    // rejected). Decoding here cannot throw: the schema already validated the
    // base64url above.
    const ciphertextBytes = decodeBase64url(ciphertext);
    if (ciphertextBytes.length > MAX_CIPHERTEXT_BYTES) {
      return json(413, TOO_LARGE);
    }

    // Client bytes: the ciphertext byte count, checked and counted in one take
    // before any await, so a post that later fails still counts.
    const bytes = ciphertextBytes.length;
    if (!openingsLimiter.take(OPENINGS_CLIENT_BYTES_BUCKET, key, now, bytes)) {
      return limited();
    }

    // (5) Letter ID: a malformed ID returns the same 404 body as an unknown
    // one, so the two are indistinguishable (Property 17).
    if (!isLetterId(letterId)) {
      return json(404, NOT_FOUND);
    }
    step = "read";
    const row = await findLetter(letterId);
    if (row === null) {
      return json(404, NOT_FOUND);
    }

    // (6) Not yet openable: never record an opening before the opening date.
    // Reveal only the opening instant so the caller can show a countdown.
    if (!isOpenable(row.opensAt, row.dbNow)) {
      return json(403, { opensAt: row.opensAt.toISOString() });
    }

    step = "limit";
    // Per-letter budgets, keyed by the letter ID. They are taken only once
    // the letter is known and openable, so random IDs can't fill the limiter
    // with keys. Each bucket is checked and counted in its own synchronous
    // take. If the second take refuses, the first has already counted this
    // post: a refused post is still an attempt, so that is accepted.
    if (!openingsLimiter.take(OPENINGS_LETTER_BYTES_BUCKET, row.id, now, bytes)) {
      return limited();
    }
    if (!openingsLimiter.take(OPENINGS_LETTER_BUCKET, row.id, now)) {
      return limited();
    }

    step = "insert";
    // (7) Append the encrypted record. `opened_at` is the database default, so
    // the recorded time is the server clock's, never the client's.
    const nonceBytes = decodeBase64url(nonce);
    const { openingId, openedAt } = await insertOpening({
      letterId: row.id,
      ciphertext: Buffer.from(ciphertextBytes),
      nonce: Buffer.from(nonceBytes),
    });
    step = "respond";

    return json(201, {
      openingId,
      openedAt: openedAt.toISOString(),
    });
  } catch (error) {
    // Any failure — a driver error, a decode surprise, anything — becomes a
    // fixed, value-free 500 and one line with only the route, the step and a
    // SQLSTATE. The error is never chained, so nothing request- or row-derived
    // can leak (R8.6).
    logLetterFailure("openings", step, error);
    return json(500, INTERNAL);
  }
}

/** The Limited_Response: 429 busy with Retry-After. */
function limited(): Response {
  return json(429, LIMITED_RESPONSE.body, LIMITED_RESPONSE.headers);
}

/** True when `s` is valid unpadded base64url decoding to at least one byte. */
function decodesToAtLeastOneByte(s: string): boolean {
  try {
    return decodeBase64url(s).length >= 1;
  } catch {
    return false;
  }
}

/** True when `s` is valid unpadded base64url decoding to exactly `n` bytes. */
function decodesToExactly(s: string, n: number): boolean {
  try {
    decodeBase64url(s, n);
    return true;
  } catch {
    return false;
  }
}
