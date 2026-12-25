/**
 * Tests for the sealing API client (api.ts). They run in the node environment
 * with a replacement `globalThis.fetch` installed AFTER import, which is how the
 * QA stub replaces fetch. Each test checks the request shape (fixed relative
 * path, no-store, same-origin, no-referrer, only the route's fields) and the
 * mapping from status and body to the result.
 */

import { describe, it, expect, afterEach, vi } from "vitest";

import { sealApi, statusPath, PREPARE_PATH, SEAL_PATH } from "./api";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

function installFetch(response: () => Response | Promise<Response>) {
  const spy = vi.fn(async () => response());
  globalThis.fetch = spy as unknown as typeof fetch;
  return spy;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** A response whose connection drops after the first half of the body. */
function droppedBody(status: number, body: unknown): Response {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  let sent = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent) return controller.error(new TypeError("connection lost"));
      sent = true;
      controller.enqueue(bytes.slice(0, bytes.length / 2));
    },
  });
  return new Response(stream, { status });
}

const PREPARED = {
  letterId: "AAAAAAAAAAAAAAAAAAAAAA",
  serverSecret: "AAAA",
  serverNow: "2026-11-02T10:00:00.000Z",
};

const SEALED = {
  letterId: "AAAAAAAAAAAAAAAAAAAAAA",
  sealedAt: "2026-11-02T10:00:01.000Z",
  opensAt: "2026-11-02T10:00:31.000Z",
  envelopeHash: "a".repeat(64),
};

describe("sealApi calls the global fetch at call time", () => {
  it("uses a fetch installed after import for prepare", async () => {
    const spy = installFetch(() => json(201, PREPARED));
    const result = await sealApi.prepare();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: true, ...PREPARED });
  });

  it("uses a fetch installed after import for seal", async () => {
    const spy = installFetch(() => json(201, SEALED));
    await sealApi.seal({ letterId: "L", envelope: { a: 1 }, envelopeHash: "h" });
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe("request shape", () => {
  it("prepare: fixed path, POST, no-store, same-origin, no-referrer", async () => {
    const spy = installFetch(() => json(201, PREPARED));
    await sealApi.prepare();
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(PREPARE_PATH);
    expect(init.method).toBe("POST");
    expect(init.cache).toBe("no-store");
    expect(init.credentials).toBe("same-origin");
    expect(init.referrerPolicy).toBe("no-referrer");
  });

  it("seal: fixed path and exactly letterId, envelope and envelopeHash in the body", async () => {
    const spy = installFetch(() => json(201, SEALED));
    await sealApi.seal({ letterId: "L", envelope: { v: 1 }, envelopeHash: "h" });
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(SEAL_PATH);
    expect(init.cache).toBe("no-store");
    expect(init.credentials).toBe("same-origin");
    expect(init.referrerPolicy).toBe("no-referrer");
    expect(Object.keys(JSON.parse(String(init.body))).sort()).toEqual([
      "envelope",
      "envelopeHash",
      "letterId",
    ]);
  });

  it("seal: adds shelf to the body only when it is given", async () => {
    const spy = installFetch(() => json(201, SEALED));
    const body = { letterId: "L", envelope: { v: 3 }, envelopeHash: "h" };
    const shelf = { token: "t", nameNonce: "n", nameCiphertext: "c" };
    await sealApi.seal({ ...body, shelf });
    await sealApi.seal({ ...body, shelf: undefined });
    const sent = (spy.mock.calls as unknown as [string, RequestInit][]).map(([, init]) =>
      JSON.parse(String(init.body)),
    );
    expect(sent).toEqual([{ ...body, shelf }, body]);
  });

  it("posts to the two real routes and to nothing else", async () => {
    expect(PREPARE_PATH).toBe("/api/letters/prepare");
    expect(SEAL_PATH).toBe("/api/letters/seal");
    const spy = vi.fn(async (url: string) =>
      url === "/api/letters/prepare" ? json(201, PREPARED) : json(201, SEALED),
    );
    globalThis.fetch = spy as unknown as typeof fetch;
    await sealApi.prepare();
    await sealApi.seal({ letterId: "L", envelope: {}, envelopeHash: "h" });
    expect(spy.mock.calls.map(([url]) => url)).toEqual([
      "/api/letters/prepare",
      "/api/letters/seal",
    ]);
  });
});

describe("prepare result mapping", () => {
  it("maps 429 to busy", async () => {
    installFetch(() => json(429, { error: "busy" }));
    expect(await sealApi.prepare()).toEqual({ ok: false, kind: "busy" });
  });

  it("maps 503 to not_configured", async () => {
    installFetch(() => json(503, { error: "not_configured" }));
    expect(await sealApi.prepare()).toEqual({ ok: false, kind: "not_configured" });
  });

  it("maps 500 to server", async () => {
    installFetch(() => json(500, { error: "internal" }));
    expect(await sealApi.prepare()).toEqual({ ok: false, kind: "server" });
  });

  it("maps a 201 body that does not match the schema to server", async () => {
    installFetch(() => json(201, { letterId: 3 }));
    expect(await sealApi.prepare()).toEqual({ ok: false, kind: "server" });
  });

  it("maps a non-JSON 201 body to server", async () => {
    installFetch(() => new Response("not json", { status: 201 }));
    expect(await sealApi.prepare()).toEqual({ ok: false, kind: "server" });
  });

  it("maps a thrown fetch to network and never throws", async () => {
    installFetch(() => {
      throw new TypeError("offline");
    });
    await expect(sealApi.prepare()).resolves.toEqual({ ok: false, kind: "network" });
  });
});

describe("seal result mapping", () => {
  it("maps 201 with a valid body to ok", async () => {
    installFetch(() => json(201, SEALED));
    expect(await sealApi.seal({ letterId: "L", envelope: {}, envelopeHash: "h" })).toEqual({
      ok: true,
      ...SEALED,
    });
  });

  it.each([
    [429, "busy"],
    [422, "clock"],
    [404, "not_found"],
    [400, "invalid"],
    [500, "server"],
    [503, "server"],
  ] as const)("maps %i to %s", async (status, kind) => {
    installFetch(() => json(status, { error: "x" }));
    expect(await sealApi.seal({ letterId: "L", envelope: {}, envelopeHash: "h" })).toEqual({
      ok: false,
      kind,
    });
  });

  it("maps a 201 body missing opensAt to server", async () => {
    installFetch(() => json(201, { letterId: "L", sealedAt: "x" }));
    expect(await sealApi.seal({ letterId: "L", envelope: {}, envelopeHash: "h" })).toEqual({
      ok: false,
      kind: "server",
    });
  });

  it("carries a 64-char hex envelopeHash from the body onto an ok result", async () => {
    installFetch(() => json(201, SEALED));
    const result = await sealApi.seal({ letterId: "L", envelope: {}, envelopeHash: "h" });
    expect(result).toEqual({ ok: true, ...SEALED });
    if (result.ok) expect(result.envelopeHash).toBe("a".repeat(64));
  });

  it("maps a 201 body missing envelopeHash to server", async () => {
    installFetch(() => json(201, { letterId: "L", sealedAt: "x", opensAt: "y" }));
    expect(await sealApi.seal({ letterId: "L", envelope: {}, envelopeHash: "h" })).toEqual({
      ok: false,
      kind: "server",
    });
  });

  it("maps a 201 body whose envelopeHash is not 64 lowercase hex to server", async () => {
    installFetch(() =>
      json(201, { ...SEALED, envelopeHash: "A".repeat(64) }),
    );
    expect(await sealApi.seal({ letterId: "L", envelope: {}, envelopeHash: "h" })).toEqual({
      ok: false,
      kind: "server",
    });
    installFetch(() => json(201, { ...SEALED, envelopeHash: "abc" }));
    expect(await sealApi.seal({ letterId: "L", envelope: {}, envelopeHash: "h" })).toEqual({
      ok: false,
      kind: "server",
    });
  });

  it("maps a thrown fetch to network and never throws", async () => {
    installFetch(() => {
      throw new TypeError("dns");
    });
    await expect(
      sealApi.seal({ letterId: "L", envelope: {}, envelopeHash: "h" }),
    ).resolves.toEqual({ ok: false, kind: "network" });
  });

  it("maps a connection that drops while the 201 body is read to network", async () => {
    installFetch(() => droppedBody(201, SEALED));
    await expect(
      sealApi.seal({ letterId: "L", envelope: {}, envelopeHash: "h" }),
    ).resolves.toEqual({ ok: false, kind: "network" });
  });

  it("maps a complete 201 body that is not JSON to server", async () => {
    installFetch(() => new Response("not json", { status: 201 }));
    expect(await sealApi.seal({ letterId: "L", envelope: {}, envelopeHash: "h" })).toEqual({
      ok: false,
      kind: "server",
    });
  });
});

describe("the status read", () => {
  const STATUS = {
    status: "sealed",
    opensAt: "2027-06-01T00:00:00.000Z",
    wax: "red",
    envelopeHash: "a".repeat(64),
  };

  it("gets the letter's own path with the shared options, no headers and no body", async () => {
    const spy = installFetch(() => json(200, STATUS));
    await sealApi.status(SEALED.letterId);
    expect(spy.mock.calls).toEqual([
      [
        `/api/letters/${SEALED.letterId}`,
        {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
          referrerPolicy: "no-referrer",
        },
      ],
    ]);
  });

  it("URL-encodes the letter ID", () => {
    expect(statusPath("a/b?c#d")).toBe("/api/letters/a%2Fb%3Fc%23d");
  });

  it("gives the opening time and the hash of a sealed letter, and nothing else", async () => {
    installFetch(() => json(200, STATUS));
    expect(await sealApi.status("L")).toEqual({
      ok: true,
      opensAt: STATUS.opensAt,
      envelopeHash: STATUS.envelopeHash,
    });
  });

  it.each<[string, () => Response]>([
    ["a 404", () => json(404, { error: "not_found" })],
    ["a 500", () => json(500, { error: "internal" })],
    ["a sealed body with another status code", () => json(500, STATUS)],
    ["an open letter", () => json(200, { ...STATUS, status: "openable" })],
    ["a missing hash", () => json(200, { ...STATUS, envelopeHash: undefined })],
    ["a malformed hash", () => json(200, { ...STATUS, envelopeHash: "A".repeat(64) })],
    ["a malformed opening time", () => json(200, { ...STATUS, opensAt: "soon" })],
    ["a body that is not JSON", () => new Response("not json", { status: 200 })],
    ["a body that is cut off", () => droppedBody(200, STATUS)],
    [
      "a thrown fetch",
      () => {
        throw new TypeError("offline");
      },
    ],
  ])("%s is not known, and never throws", async (_label, respond) => {
    const spy = installFetch(respond);
    await expect(sealApi.status("L")).resolves.toEqual({ ok: false });
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
