// GET /api/letters/[id] — read a letter's public status.
//
// Before its opening date a letter returns only a "sealed" status, the
// opening instant, its wax colour and its envelope hash, so a QR scan before
// `opens_at` reveals nothing about the contents (R6.1, product "Wait"; spec 22).
// At or after the opening date it returns the wax and the sealed envelope and
// its hash, which the browser decrypts and verifies; the
// server never decrypts and never imports `@/lib/crypto`.
//
// The open/sealed decision is made with the pure `isOpenable` against the
// database `now()` read in the same statement as the row (R6.4, R6.5), never a
// client-supplied time.
//
// Every response — success and error — carries `Cache-Control: no-store` via
// `http.ts` (R6.10). Malformed and unknown IDs return the byte-identical
// `not_found` 404 so the two are indistinguishable (Property 17). The whole
// handler is wrapped so any unexpected failure becomes a fixed 500 and one
// value-free line through `logLetterFailure` (route, step, SQLSTATE), never a
// value; the error is never chained (R8.6). 4xx answers log nothing.

import { findLetter } from "@/lib/letter-store/queries";
import { isOpenable } from "@/lib/letter-store/clock";
import { json, NOT_FOUND, INTERNAL } from "@/lib/letter-store/http";
import {
  logLetterFailure,
  type LetterRouteStep,
} from "@/lib/letter-store/failure-log";
import { isLetterId } from "@/lib/seal-format";

// This route reads the database and must reflect the server clock on every
// request: never statically cached, always run on the Node.js runtime.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Read a letter's public status.
 *
 * @param _request The incoming request (unused; the body is never read).
 * @param ctx Route context. In Next 15 `params` is a Promise that must be
 *   awaited.
 * @returns A JSON response per the design Routes table.
 */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  // The step the handler is in, so a failure line names where it failed.
  let step: LetterRouteStep<"letters.status"> = "validate";
  try {
    const { id } = await ctx.params;

    // Malformed IDs are rejected before any query, and return the same body as
    // an unknown ID so the two cannot be told apart.
    if (!isLetterId(id)) {
      return json(404, NOT_FOUND);
    }

    step = "read";
    const row = await findLetter(id);
    if (row === null) {
      return json(404, NOT_FOUND);
    }
    step = "respond";

    // `opensAt` is always the millisecond-precision UTC ISO form.
    const opensAt = row.opensAt.toISOString();

    if (!isOpenable(row.opensAt, row.dbNow)) {
      // Still sealed: the status, the opening instant, and what the page needs
      // to draw the seal (spec 22, "GET /api/letters/[id]"). The wax colour and
      // the hash of the encrypted envelope say nothing about the contents; the
      // hash is already printed on the letter card. The envelope itself, the
      // shelf row and the name never appear here.
      return json(200, {
        status: "sealed",
        opensAt,
        wax: row.wax,
        envelopeHash: row.envelopeHash,
      });
    }

    // Openable: hand back the sealed envelope and its hash for the browser to
    // decrypt and verify. `envelope` is the stored canonical JSON parsed back
    // to its values (R6.2); the server never interprets it.
    return json(200, {
      status: "openable",
      opensAt,
      wax: row.wax,
      envelope: JSON.parse(row.envelope),
      envelopeHash: row.envelopeHash,
    });
  } catch (error) {
    // Any failure — a malformed stored envelope, a driver error, anything —
    // becomes a fixed, value-free 500 and one line with only the route, the
    // step and a SQLSTATE. The error is never chained, so nothing request- or
    // row-derived can leak (R8.6).
    logLetterFailure("letters.status", step, error);
    return json(500, INTERNAL);
  }
}
