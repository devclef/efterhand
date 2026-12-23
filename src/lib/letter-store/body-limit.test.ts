// Unit tests for the byte-capped body reader.

import { describe, expect, it } from "vitest";
import {
  OPENINGS_BODY_MAX_BYTES,
  SEAL_BODY_MAX_BYTES,
  declaresTooLarge,
  readBodyCapped,
} from "./body-limit";

/** A stream that yields `chunks` one by one and records how far it was read. */
function trackedStream(chunks: Uint8Array[]) {
  const state = { pulled: 0, cancelled: false };
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (state.pulled < chunks.length) {
        controller.enqueue(chunks[state.pulled]);
        state.pulled += 1;
      } else {
        controller.close();
      }
    },
    cancel() {
      state.cancelled = true;
    },
  });
  return { stream, state };
}

function streamRequest(stream: ReadableStream<Uint8Array>): Request {
  return new Request("http://x/", {
    method: "POST",
    body: stream,
    // Node's Request needs this for a stream body.
    duplex: "half",
  } as RequestInit);
}

const bytes = (n: number, fill = 0x61) => new Uint8Array(n).fill(fill);

describe("byte caps", () => {
  it("keep the 100,000 figure, now in bytes", () => {
    expect(SEAL_BODY_MAX_BYTES).toBe(100_000);
    expect(OPENINGS_BODY_MAX_BYTES).toBe(100_000);
  });
});

describe("readBodyCapped", () => {
  it("reads a body under the cap", async () => {
    const req = new Request("http://x/", { method: "POST", body: "hello" });
    expect(await readBodyCapped(req, 10)).toEqual({ ok: true, text: "hello" });
  });

  it("accepts a body of exactly the cap", async () => {
    const req = new Request("http://x/", { method: "POST", body: "a".repeat(10) });
    expect(await readBodyCapped(req, 10)).toEqual({ ok: true, text: "a".repeat(10) });
  });

  it("refuses a body one byte over the cap", async () => {
    const req = new Request("http://x/", { method: "POST", body: "a".repeat(11) });
    expect(await readBodyCapped(req, 10)).toEqual({ ok: false, error: "too_large" });
  });

  it("reads a request with no body as empty text", async () => {
    const req = new Request("http://x/", { method: "POST" });
    expect(await readBodyCapped(req, 10)).toEqual({ ok: true, text: "" });
  });

  it("counts multi-byte UTF-8 in bytes, not characters", async () => {
    // "é" is 2 bytes and "😀" is 4 bytes: 5 characters, 10 bytes.
    const text = "éé😀é";
    expect(new TextEncoder().encode(text).byteLength).toBe(10);
    const at = new Request("http://x/", { method: "POST", body: text });
    expect(await readBodyCapped(at, 10)).toEqual({ ok: true, text });
    const over = new Request("http://x/", { method: "POST", body: text });
    expect(await readBodyCapped(over, 9)).toEqual({ ok: false, error: "too_large" });
  });

  it("joins a body split across chunks, including inside a character", async () => {
    const encoded = new TextEncoder().encode("a😀b");
    const { stream } = trackedStream([encoded.slice(0, 3), encoded.slice(3)]);
    expect(await readBodyCapped(streamRequest(stream), 6)).toEqual({
      ok: true,
      text: "a😀b",
    });
  });

  it("refuses bytes that are not valid UTF-8", async () => {
    const { stream } = trackedStream([new Uint8Array([0x7b, 0xff, 0x7d])]);
    expect(await readBodyCapped(streamRequest(stream), 10)).toEqual({
      ok: false,
      error: "invalid_encoding",
    });
  });

  it("cancels the stream on overflow and reads no further", async () => {
    const chunks = Array.from({ length: 10 }, () => bytes(4));
    const { stream, state } = trackedStream(chunks);
    const result = await readBodyCapped(streamRequest(stream), 10);
    expect(result).toEqual({ ok: false, error: "too_large" });
    expect(state.cancelled).toBe(true);
    // The third chunk passes 10 bytes. The stream may pull one chunk ahead.
    expect(state.pulled).toBeLessThanOrEqual(4);
  });
});

describe("declaresTooLarge", () => {
  const withLength = (value: string | null) =>
    ({ headers: new Headers(value === null ? {} : { "content-length": value }) }) as Request;

  it("is true only for a declared length over the cap", () => {
    expect(declaresTooLarge(withLength("11"), 10)).toBe(true);
    expect(declaresTooLarge(withLength("10"), 10)).toBe(false);
    expect(declaresTooLarge(withLength(null), 10)).toBe(false);
    expect(declaresTooLarge(withLength("junk"), 10)).toBe(false);
  });
});
