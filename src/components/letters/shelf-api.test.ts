import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { encodeBase64url } from "@/lib/seal-format";

import { SHELF_PATH, requestShelf } from "./shelf-api";

const TOKEN = Uint8Array.from({ length: 32 }, (_, i) => 255 - i);
const TOKEN_TEXT = encodeBase64url(TOKEN);

const LETTER = {
  letterId: "AAECAwQFBgcICQoLDA0ODw",
  sealedAt: "2026-12-25T10:00:00.000Z",
  opensAt: "2027-12-25T00:00:00.000Z",
  wax: "red",
  envelopeHash: "a".repeat(64),
  nameNonce: encodeBase64url(new Uint8Array(12).fill(7)),
  nameCiphertext: encodeBase64url(new Uint8Array(272).fill(9)),
};
const BODY = { now: "2026-12-26T10:00:00.000Z", letters: [LETTER] };

const fetchSpy = vi.fn<typeof fetch>();
const consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((name) =>
  vi.spyOn(console, name),
);

function answer(status: number, body: unknown) {
  fetchSpy.mockResolvedValue(
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
  );
}

beforeEach(() => {
  fetchSpy.mockReset();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const spy of consoleSpies) expect(spy).not.toHaveBeenCalled();
});

describe("requestShelf: the request", () => {
  it("POSTs only the base64url token, uncached, to a fixed path", async () => {
    answer(200, BODY);
    await requestShelf(TOKEN);
    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("/api/letters/shelf");
    expect(url).toBe(SHELF_PATH);
    expect(init).toMatchObject({
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      referrerPolicy: "no-referrer",
    });
    expect(JSON.parse(init?.body as string)).toEqual({ token: TOKEN_TEXT });
    expect(JSON.stringify({ url, headers: init?.headers })).not.toContain(TOKEN_TEXT);
  });
});

describe("requestShelf: the answer", () => {
  it("returns the server's now and the letters, with the name bytes decoded", async () => {
    answer(200, BODY);
    const result = await requestShelf(TOKEN);
    expect(result).toEqual({
      ok: true,
      now: BODY.now,
      letters: [
        {
          ...LETTER,
          nameNonce: new Uint8Array(12).fill(7),
          nameCiphertext: new Uint8Array(272).fill(9),
        },
      ],
    });
  });

  it("accepts an empty shelf", async () => {
    answer(200, { now: BODY.now, letters: [] });
    expect(await requestShelf(TOKEN)).toEqual({ ok: true, now: BODY.now, letters: [] });
  });

  it.each([201, 204, 400, 404, 413, 429, 500, 503])("fails on status %i", async (status) => {
    fetchSpy.mockResolvedValue(
      new Response(status === 204 ? null : JSON.stringify(BODY), { status }),
    );
    expect(await requestShelf(TOKEN)).toEqual({ ok: false });
  });

  it("fails when the network does", async () => {
    fetchSpy.mockRejectedValue(new TypeError("offline"));
    expect(await requestShelf(TOKEN)).toEqual({ ok: false });
  });

  const withLetter = (patch: object) => ({ ...BODY, letters: [{ ...LETTER, ...patch }] });
  const malformed: Array<[string, unknown]> = [
    ["not JSON", "<html>"],
    ["null", "null"],
    ["no now", { letters: [] }],
    ["a now that is not a time", { ...BODY, now: "today" }],
    ["no letters", { now: BODY.now }],
    ["an extra top-level field", { ...BODY, extra: 1 }],
    ["over 500 letters", { ...BODY, letters: Array(501).fill(LETTER) }],
    ["a bad letter ID", withLetter({ letterId: "../seal" })],
    ["a bad sealing time", withLetter({ sealedAt: "2026-12-25" })],
    ["a bad opening time", withLetter({ opensAt: 0 })],
    ["an unknown wax colour", withLetter({ wax: "gold" })],
    ["a bad hash", withLetter({ envelopeHash: "A".repeat(64) })],
    ["a short nonce", withLetter({ nameNonce: encodeBase64url(new Uint8Array(11)) })],
    ["a short name", withLetter({ nameCiphertext: encodeBase64url(new Uint8Array(271)) })],
    ["a name that is not base64url", withLetter({ nameCiphertext: "*".repeat(363) })],
    ["an extra letter field", withLetter({ envelope: {} })],
  ];

  it.each(malformed)("fails on a body with %s", async (_name, body) => {
    answer(200, body);
    expect(await requestShelf(TOKEN)).toEqual({ ok: false });
  });
});
