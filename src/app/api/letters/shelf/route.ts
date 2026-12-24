// POST /api/letters/shelf — list the letters on one shelf (spec 22).
//
// The body is `{ token }`, the 32-byte shelf token from the passkey as
// canonical base64url. POST keeps the token out of URLs and access logs.
// Checks stop at the first failure, in this order:
//   0. Client_Limit, counting every attempt             -> 429 busy
//   1. body over SHELF_BODY_MAX_BYTES bytes             -> 413 too_large
//   2. body is not UTF-8 or not JSON                    -> 400 invalid_body
//   3. body fails the `{ token }` shape                 -> 400 invalid_body
//   4. any failure reading the shelf                    -> 500 internal
//   5. success -> 200 { now, letters }, newest sealed first, at most 500
//
// An unknown token and a shelf with no letters take the same path and give the
// same body apart from `now`: `{ now, letters: [] }`. Each letter holds only
// letterId, sealedAt, opensAt, wax, envelopeHash, nameNonce and nameCiphertext:
// never the envelope, the server secret, the shelf hash, or whether it has been
// opened. `now` is the server clock in UTC (`Date.now()`); the client clock
// never decides anything, and the secret route still checks the database clock.
//
// The static segment `shelf` is matched before `[id]`, so `[id]/route.ts` never
// sees it; `isLetterId("shelf")` is false in any case.
//
// Failure bodies are the frozen constants in `http.ts` and never echo the
// token. Only POST is exported, so Next answers other methods with 405, matching
// the other letter routes. A 5xx answer writes one fixed line through
// `logLetterFailure` (route, step, SQLSTATE), never a value. 4xx answers log
// nothing. This route imports nothing from `@/lib/crypto`.

import { getDb } from "@/lib/db/client";
import {
  SHELF_BODY_MAX_BYTES,
  declaresTooLarge,
  readBodyCapped,
} from "@/lib/letter-store/body-limit";
import {
  logLetterFailure,
  type LetterRouteStep,
} from "@/lib/letter-store/failure-log";
import { INTERNAL, TOO_LARGE, invalidBody, json } from "@/lib/letter-store/http";
import {
  LIMITED_RESPONSE,
  SHELF_BUCKET,
  clientKey,
  limiter,
} from "@/lib/letter-store/rate-limit";
import { firstIssueField } from "@/lib/letter-store/request-errors";
import {
  listShelfLetters,
  shelfListBodySchema,
} from "@/lib/letter-store/shelf-list";

// This route reads the database and the server clock on every request: never
// statically cached, always run on the Node.js runtime.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * List the letters on the shelf of the submitted token.
 *
 * @param request The incoming request. Its body is size-checked, parsed and
 *   validated before any database work.
 * @returns A JSON response: 200 with `{ now, letters }` on success.
 */
export async function POST(request: Request): Promise<Response> {
  // The step the handler is in, so a failure line names where it failed.
  let step: LetterRouteStep<"letters.shelf"> = "limit";
  try {
    // Client_Limit: checked and counted before the body is read, so every
    // attempt counts. Its own bucket, apart from prepare, seal and openings.
    if (!limiter.take(SHELF_BUCKET, clientKey(request.headers), Date.now())) {
      return json(429, LIMITED_RESPONSE.body, LIMITED_RESPONSE.headers);
    }

    // (1) Size in bytes: the declared length is a fast path, the streamed byte
    // count is the authoritative check.
    step = "body";
    if (declaresTooLarge(request, SHELF_BODY_MAX_BYTES)) {
      return json(413, TOO_LARGE);
    }
    const body = await readBodyCapped(request, SHELF_BODY_MAX_BYTES);
    if (!body.ok) {
      return body.error === "too_large"
        ? json(413, TOO_LARGE)
        : json(400, invalidBody("body"));
    }

    // (2) JSON.
    step = "validate";
    let parsed: unknown;
    try {
      parsed = JSON.parse(body.text);
    } catch {
      return json(400, invalidBody("body"));
    }

    // (3) Shape. Only the first failing field's name is returned.
    const result = shelfListBodySchema.safeParse(parsed);
    if (!result.success) {
      return json(400, invalidBody(firstIssueField(result.error)));
    }

    // (4) The lookup. Only SHA-256 of the token is bound into the query.
    step = "read";
    const shelfLetters = await listShelfLetters(getDb(), result.data.token);

    step = "respond";
    return json(200, {
      now: new Date(Date.now()).toISOString(),
      letters: shelfLetters,
    });
  } catch (error) {
    logLetterFailure("letters.shelf", step, error);
    return json(500, INTERNAL);
  }
}
