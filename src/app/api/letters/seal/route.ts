// POST /api/letters/seal — store a sealed real letter and consume its draft.
//
// Checks stop at the first failure, in this order:
//   0.  Client_Limit, counting every attempt                   -> 429 busy
//   1.  body over SEAL_BODY_MAX_BYTES bytes                    -> 413 too_large
//   2.  body is not UTF-8 or not JSON                          -> 400 invalid_body
//   3.  body fails the Zod shape, a malformed shelf included   -> 400 invalid_body
//   4.  envelope fails parseEnvelope, or its letterId differs -> 400 invalid_envelope
//   4a. envelope format below 3 (formats 1 and 2 only open)    -> 400 invalid_envelope
//   4b. shelf with a format below 3 or no passkey wrap        -> 400 invalid_body (shelf)
//   5a. RP_ID unset or blank                                   -> 503 not_configured
//   5b. header rpId differs from RP_ID                         -> 400 invalid_envelope
//   6.  envelope hash differs from the submitted hash          -> 400 hash_mismatch
//   7.  header sealedAt is later than opensAt                   -> 400 invalid_envelope
//   8.  opens_at is earlier than three calendar months after the server clock
//                                                              -> 422 opens_at_too_early
//   9-10. storeRealLetter: draft, duplicate and insert checks (see STORE_ERROR_RESPONSE).
//
// Check 1 counts the bytes as the body streams in and stops reading once it
// passes the cap, whatever `Content-Length` says. A declared length over the
// cap is refused before reading, as a fast path only.
//
// Check 8 runs here against `Date.now()`, so the route refuses early without a
// database call. `storeRealLetter` repeats the lock check against the database
// clock inside its transaction, which is the authoritative one. It also checks
// the header `sealedAt` against that clock. The route sets no time itself:
// `sealed_at` comes from the store.
//
// The optional `shelf` is `{ token, nameNonce, nameCiphertext }`, canonical
// base64url of 32, 12 and 272 bytes (spec 22). The store hashes the token with
// SHA-256 and writes the shelf row in the same transaction as the letter. The
// token, its hash and the name never reach a response or the failure line.
//
// Failure bodies are the frozen constants in `http.ts`. None echoes a submitted
// value. This route imports nothing from `@/lib/crypto`. A 5xx answer writes one
// fixed line through `logLetterFailure`: the route, the step and a SQLSTATE,
// never a value. 4xx answers log nothing.

import { z } from "zod";
import { readRpId } from "@/lib/letter-store/config";
import {
  HASH_MISMATCH,
  INTERNAL,
  INVALID_ENVELOPE,
  NOT_CONFIGURED,
  NOT_FOUND,
  OPENS_AT_TOO_EARLY,
  TOO_LARGE,
  invalidBody,
  json,
} from "@/lib/letter-store/http";
import { firstIssueField } from "@/lib/letter-store/request-errors";
import {
  SEAL_BODY_MAX_BYTES,
  declaresTooLarge,
  readBodyCapped,
} from "@/lib/letter-store/body-limit";
import {
  LIMITED_RESPONSE,
  REAL_SEAL_BUCKET,
  clientKey,
  limiter,
} from "@/lib/letter-store/rate-limit";
import { storeRealLetter } from "@/lib/letter-store/real";
import { shelfAllowed, shelfBodySchema } from "@/lib/letter-store/shelf";
import {
  LetterStoreError,
  type LetterStoreCheck,
} from "@/lib/letter-store/errors";
import {
  logLetterFailure,
  type LetterRouteStep,
} from "@/lib/letter-store/failure-log";
import { envelopeHash, meetsRealLock, parseEnvelope } from "@/lib/seal-format";

// This route writes to the database and must reflect the server clock on every
// request: never statically cached, always run on the Node.js runtime.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The request body. A plain `z.object` strips unknown keys before any check. */
const bodySchema = z.object({
  letterId: z.string(),
  envelope: z.record(z.string(), z.unknown()),
  envelopeHash: z.string(),
  shelf: shelfBodySchema.optional(),
});

/** The HTTP status and fixed body for each store check a real seal can fail. */
const STORE_ERROR_RESPONSE: Partial<
  Record<LetterStoreCheck, readonly [number, object]>
> = {
  envelope: [400, INVALID_ENVELOPE],
  shelf: [400, invalidBody("shelf")],
  hash_mismatch: [400, HASH_MISMATCH],
  duplicate_id: [404, NOT_FOUND],
  draft_not_found: [404, NOT_FOUND],
  opens_at_too_early: [422, OPENS_AT_TOO_EARLY],
};

/**
 * Seal a real letter.
 *
 * @param request The incoming request. Its body is size-checked, parsed and
 *   validated before any database work.
 * @returns A JSON response: 201 with the stored header fields on success.
 */
export async function POST(request: Request): Promise<Response> {
  // The step the handler is in, so a failure line names where it failed.
  let step: LetterRouteStep<"letters.seal"> = "limit";
  try {
    // Client_Limit: checked and counted in one synchronous take before the
    // body is read, so every attempt counts, including ones that fail a check
    // below or in the store. A request with no proxy address uses the shared
    // key.
    if (!limiter.take(REAL_SEAL_BUCKET, clientKey(request.headers), Date.now())) {
      return json(429, LIMITED_RESPONSE.body, LIMITED_RESPONSE.headers);
    }

    // (1) Size in bytes: the declared length is a fast path, the streamed byte
    // count is the authoritative check.
    step = "body";
    if (declaresTooLarge(request, SEAL_BODY_MAX_BYTES)) {
      return json(413, TOO_LARGE);
    }
    const body = await readBodyCapped(request, SEAL_BODY_MAX_BYTES);
    if (!body.ok) {
      return body.error === "too_large"
        ? json(413, TOO_LARGE)
        : json(400, invalidBody("body"));
    }
    const bodyText = body.text;
    step = "validate";

    // (2) JSON.
    let parsed: unknown;
    try {
      parsed = JSON.parse(bodyText);
    } catch {
      return json(400, invalidBody("body"));
    }

    // (3) Shape. Only the first failing field's name is returned.
    const result = bodySchema.safeParse(parsed);
    if (!result.success) {
      return json(400, invalidBody(firstIssueField(result.error)));
    }
    const { letterId, envelope, envelopeHash: submittedHash, shelf } =
      result.data;

    // (4) The envelope must parse, and must name the same letter as the body.
    const header = parseEnvelope(envelope);
    if (!header.ok || header.value.letterId !== letterId) {
      return json(400, INVALID_ENVELOPE);
    }

    // (4a) New letters are format 3. Formats 1 and 2 still parse, for opening.
    if (header.value.formatVersion < 3) {
      return json(400, INVALID_ENVELOPE);
    }

    // (4b) A shelf entry needs format 3 and a passkey wrap.
    if (shelf !== undefined && !shelfAllowed(header.value)) {
      return json(400, invalidBody("shelf"));
    }

    // (5a) The passkey relying-party ID must be configured.
    step = "config";
    const configuredRpId = readRpId();
    if (configuredRpId === null) {
      logLetterFailure("letters.seal", step, undefined);
      return json(503, NOT_CONFIGURED);
    }
    step = "validate";

    // (5b) A passkey-wrapped envelope must name this server's RP_ID.
    if (header.value.rpId !== undefined && header.value.rpId !== configuredRpId) {
      return json(400, INVALID_ENVELOPE);
    }

    // (6) The submitted hash must match the envelope.
    if ((await envelopeHash(envelope)) !== submittedHash) {
      return json(400, HASH_MISMATCH);
    }

    // (7) The seal cannot claim to happen after it opens.
    const opensAtMs = new Date(header.value.opensAt).getTime();
    if (new Date(header.value.sealedAt).getTime() > opensAtMs) {
      return json(400, INVALID_ENVELOPE);
    }

    // (8) The lock: opens_at must be at least three calendar months after now.
    if (!meetsRealLock(opensAtMs, Date.now())) {
      return json(422, OPENS_AT_TOO_EARLY);
    }

    // (9-10) Draft, duplicate and insert checks, then the write.
    step = "seal";
    const stored = await storeRealLetter({
      envelope,
      envelopeHash: submittedHash,
      shelf,
    });
    // Check (6) proved the recomputed hash equals `submittedHash`, so that is the
    // stored value.
    step = "respond";
    return json(201, {
      letterId: stored.letterId,
      sealedAt: stored.sealedAt.toISOString(),
      opensAt: stored.opensAt.toISOString(),
      envelopeHash: submittedHash,
    });
  } catch (error) {
    if (error instanceof LetterStoreError) {
      const mapped = STORE_ERROR_RESPONSE[error.check];
      if (mapped) {
        return json(mapped[0], mapped[1]);
      }
    }
    // Any other failure gets the fixed 500 body and one value-free line.
    logLetterFailure("letters.seal", step, error);
    return json(500, INTERNAL);
  }
}
