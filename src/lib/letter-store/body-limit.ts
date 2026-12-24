// Server-only caps on the size of a request body, and a reader that keeps to
// them.
//
// `readBodyCapped` reads the body as a stream and counts bytes as they arrive.
// It stops and cancels the stream as soon as the total passes the cap, so an
// oversized body is never held whole in memory. A `Content-Length` header is
// never trusted: a missing or false header changes nothing. The bytes are
// decoded as UTF-8 only once the whole body fits, with a fatal decoder, so a
// body that is not valid UTF-8 is refused rather than silently repaired.
//
// This module must never be imported by browser code. The guard below throws
// if it is bundled into a client component, matching `clock.ts`.
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/letter-store/body-limit.ts is server-only and must not be imported in the browser.",
  );
}

/** Largest accepted seal request body, in bytes. */
export const SEAL_BODY_MAX_BYTES = 100_000;

/** Largest accepted openings request body, in bytes. */
export const OPENINGS_BODY_MAX_BYTES = 100_000;

/** Largest accepted shelf lookup request body, in bytes (1 KiB, spec 22). */
export const SHELF_BODY_MAX_BYTES = 1_024;

/** The outcome of reading a body under a byte cap. */
export type CappedBody =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly error: "too_large" | "invalid_encoding" };

/**
 * True when the request declares a `Content-Length` over `maxBytes`. This is
 * only a fast path: a request that passes it is still counted byte by byte.
 */
export function declaresTooLarge(request: Request, maxBytes: number): boolean {
  const declared = Number(request.headers.get("content-length"));
  return Number.isFinite(declared) && declared > maxBytes;
}

/**
 * Read the request body as UTF-8 text, refusing it once it passes `maxBytes`.
 *
 * @param request The incoming request. Its body is consumed.
 * @param maxBytes The largest accepted body size in bytes. A body of exactly
 *   `maxBytes` is accepted.
 * @returns The decoded text, or `too_large` (the stream is cancelled), or
 *   `invalid_encoding` when the bytes are not valid UTF-8.
 */
export async function readBodyCapped(
  request: Request,
  maxBytes: number,
): Promise<CappedBody> {
  const stream = request.body;
  if (stream === null) {
    return { ok: true, text: "" };
  }

  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      // Stop the sender and drop what was read. A failure to cancel changes
      // nothing about the answer.
      await reader.cancel().catch(() => undefined);
      return { ok: false, error: "too_large" };
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  } catch {
    return { ok: false, error: "invalid_encoding" };
  }
}
