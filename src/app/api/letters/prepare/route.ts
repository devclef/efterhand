// POST /api/letters/prepare — issue a Draft for a real letter.
//
// The Draft is written to `letter_drafts`. The route always serves: there is
// no feature switch. Checks, in order:
//   0. Client_Limit (counts every attempt) -> 429 busy with Retry-After
//   1. `RP_ID` unset or blank            -> 503 not_configured, no database call
//   2. client's draft share used         -> 429 busy with Retry-After
//   3. draft cap reached                 -> 429 busy
//   3. any other failure                 -> 500 internal
//   4. success                           -> 201 {letterId, serverSecret, serverNow}
//
// The request body is never read. This route never logs: the server secret must
// not reach a response or a log.

import { readRpId } from "@/lib/letter-store/config";
import { createDraft, takeDraftShare } from "@/lib/letter-store/drafts";
import {
  BUSY,
  INTERNAL,
  NOT_CONFIGURED,
  json,
} from "@/lib/letter-store/http";
import {
  LIMITED_RESPONSE,
  PREPARE_BUCKET,
  clientKey,
  limiter,
} from "@/lib/letter-store/rate-limit";
import { LetterStoreError } from "@/lib/letter-store/errors";
import { encodeBase64url } from "@/lib/seal-format";

// This route writes to the database and must reflect the server clock on every
// request: never statically cached, always run on the Node.js runtime.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Issue a Draft for a real letter.
 *
 * @param _request The incoming request. Its body is ignored and never read.
 * @returns A JSON response per the design Routes table.
 */
// The body is never read. Only the headers are used, for the Client_Key.
export async function POST(request: Request): Promise<Response> {
  // Client_Limit: every attempt is checked and counted in one synchronous take
  // before anything else, so failures count too and two requests in flight
  // can't both pass. A request with no proxy address uses the shared key.
  const key = clientKey(request.headers);
  if (!limiter.take(PREPARE_BUCKET, key, Date.now())) {
    return json(429, LIMITED_RESPONSE.body, LIMITED_RESPONSE.headers);
  }

  if (readRpId() === null) {
    return json(503, NOT_CONFIGURED);
  }

  // This client's share of the draft cap, checked and counted synchronously
  // right before the draft is created. The global cap is checked inside
  // createDraft.
  if (!takeDraftShare(key, Date.now())) {
    return json(429, LIMITED_RESPONSE.body, LIMITED_RESPONSE.headers);
  }

  try {
    const draft = await createDraft();
    return json(201, {
      letterId: draft.letterId,
      serverSecret: encodeBase64url(draft.serverSecret),
      serverNow: draft.serverNow.toISOString(),
    });
  } catch (error) {
    // Only the draft cap has its own status. Everything else, including a driver
    // failure, becomes the fixed 500 body and is dropped without logging.
    if (error instanceof LetterStoreError && error.check === "busy") {
      return json(429, BUSY);
    }
    return json(500, INTERNAL);
  }
}
