// Unit tests for POST /api/letters/seal with `storeRealLetter` mocked.
//
// Covers that the route serves with REAL_SEALING unset (there is no switch),
// the body and envelope checks, the 3-calendar-month lock at its 1 ms boundary, and the store's error
// mapping. `LetterStoreError` is the real class. Only `Date` is faked, so
// `Date.now()` is the fixed server clock for the lock check.
//
// The database-side guarantees (draft consumed, no row on failure, the DB clock
// lock) are checked in `src/test/integration/` against Postgres.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LetterStoreError,
  type LetterStoreCheck,
} from "@/lib/letter-store/errors";
import type {
  StoreRealLetterArgs,
  StoreRealLetterResult,
} from "@/lib/letter-store/real";
import {
  addCalendarMonthsUtc,
  encodeBase64url,
  envelopeHash,
} from "@/lib/seal-format";
import { resetLimiterForTests } from "@/lib/letter-store/rate-limit";
import {
  MARKS,
  expectNoLines,
  expectOneFailureLine,
  markedDriverError,
  markedHeaders,
  spyOnConsole,
} from "@/lib/letter-store/failure-log.test-data";
import {
  SHELF_NAME_CIPHERTEXT,
  SHELF_NAME_NONCE,
  SHELF_TOKEN,
  sealedEnvelope,
  shelfBody,
} from "@/lib/letter-store/shelf.test-data";
import { shelfHash } from "@/lib/letter-store/shelf";

const storeRealLetterSpy = vi.fn<
  (args: StoreRealLetterArgs) => Promise<StoreRealLetterResult>
>();

vi.mock("@/lib/letter-store/real", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/letter-store/real")>()),
  storeRealLetter: (args: StoreRealLetterArgs) => storeRealLetterSpy(args),
}));

import { SEALED_AT_TOLERANCE_MS } from "@/lib/letter-store/real";
import { POST } from "./route";

const URL_UNDER_TEST = "http://x/api/letters/seal";
const NOW_MS = Date.parse("2026-11-06T14:00:00.000Z");
/** The earliest opens_at that meets the 3-calendar-month rule at NOW_MS. */
const EARLIEST_MS = addCalendarMonthsUtc(NOW_MS, 3);

/** A valid 22-character letter ID (16 bytes of 0x05). */
const ID = encodeBase64url(new Uint8Array(16).fill(5));

/** A backup-wrapped real envelope whose opens_at is `opensAtMs`. */
function realEnvelope(opensAtMs: number, overrides: Record<string, unknown> = {}) {
  return {
    formatVersion: 3,
    letterId: ID,
    opensAt: new Date(opensAtMs).toISOString(),
    payloadCiphertext: "REREREREREREREREREREREREREREREREREREREREREQ",
    payloadNonce: "MzMzMzMzMzMzMzMz",
    sealedAt: new Date(NOW_MS).toISOString(),
    wrappedDeks: [
      {
        factor: "backup",
        nonce: "ERERERERERERERER",
        wrappedKey:
          "IiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIi",
      },
    ],
    wax: "red",
    ...overrides,
  } as Record<string, unknown>;
}

/** A JSON body with the correct hash for `envelope`. */
async function validBody(
  envelope: Record<string, unknown>,
  overrides: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  return {
    letterId: ID,
    envelope,
    envelopeHash: await envelopeHash(envelope),
    ...overrides,
  };
}

function postRequest(body: unknown): Request {
  return new Request(URL_UNDER_TEST, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/**
 * A chunked stream body of `chunkCount` chunks of 10,000 bytes, far over the
 * 100,000-byte cap, that records how many chunks were pulled.
 */
function oversizedStream(chunkCount = 1_000) {
  const state = { pulled: 0, cancelled: false };
  const chunk = new TextEncoder().encode("x".repeat(10_000));
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (state.pulled < chunkCount) {
        controller.enqueue(chunk);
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

let previousRpId: string | undefined;
let previousFlag: string | undefined;

beforeEach(() => {
  previousRpId = process.env.RP_ID;
  previousFlag = process.env.REAL_SEALING;
  process.env.RP_ID = "localhost";
  delete process.env.REAL_SEALING;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_MS);
  resetLimiterForTests();
  storeRealLetterSpy.mockReset();
  storeRealLetterSpy.mockResolvedValue({
    letterId: ID,
    sealedAt: new Date(NOW_MS),
    opensAt: new Date(EARLIEST_MS),
  });
});

afterEach(() => {
  vi.useRealTimers();
  if (previousRpId === undefined) {
    delete process.env.RP_ID;
  } else {
    process.env.RP_ID = previousRpId;
  }
  if (previousFlag === undefined) {
    delete process.env.REAL_SEALING;
  } else {
    process.env.REAL_SEALING = previousFlag;
  }
});

function expectNothingStored(): void {
  expect(storeRealLetterSpy).not.toHaveBeenCalled();
}

describe("POST /api/letters/seal: no feature switch", () => {
  it.each([
    ["unset", undefined],
    ["the empty string", ""],
    ["off", "off"],
  ])("serves with REAL_SEALING %s: 201 and one store call", async (_label, value) => {
    if (value === undefined) {
      delete process.env.REAL_SEALING;
    } else {
      process.env.REAL_SEALING = value;
    }
    const res = await POST(postRequest(await validBody(realEnvelope(EARLIEST_MS))));
    expect(res.status).toBe(201);
    expect(storeRealLetterSpy).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/letters/seal: lock boundary", () => {
  it("accepts opens_at exactly at three calendar months after now", async () => {
    const res = await POST(postRequest(await validBody(realEnvelope(EARLIEST_MS))));
    expect(res.status).toBe(201);
    expect(storeRealLetterSpy).toHaveBeenCalledTimes(1);
  });

  it("refuses opens_at 1 ms before the boundary with 422 and stores nothing", async () => {
    const res = await POST(
      postRequest(await validBody(realEnvelope(EARLIEST_MS - 1))),
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "opens_at_too_early" });
    expectNothingStored();
  });

  it.each([
    ["30 seconds after now", NOW_MS + 30_000],
    ["three months minus 1 second after now", EARLIEST_MS - 1_000],
  ])("refuses an opens_at %s with 422 and stores nothing", async (_label, opensAtMs) => {
    const res = await POST(postRequest(await validBody(realEnvelope(opensAtMs))));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "opens_at_too_early" });
    expectNothingStored();
  });

  it("refuses an opens_at well inside three months with 422", async () => {
    const res = await POST(
      postRequest(await validBody(realEnvelope(NOW_MS + 86_400_000))),
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "opens_at_too_early" });
    expectNothingStored();
  });
});

describe("POST /api/letters/seal: request checks", () => {
  it("a body that is not JSON gives 400 invalid_body with field body", async () => {
    const res = await POST(postRequest("{not json"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body", field: "body" });
    expectNothingStored();
  });

  it("a missing letterId gives 400 invalid_body naming the field", async () => {
    const res = await POST(
      postRequest({ envelope: realEnvelope(EARLIEST_MS), envelopeHash: "0".repeat(64) }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body", field: "letterId" });
    expectNothingStored();
  });

  it("a body over the size limit gives 413 too_large", async () => {
    const padded = JSON.stringify({ letterId: ID, pad: "x".repeat(100_001) });
    const res = await POST(postRequest(padded));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large" });
    expectNothingStored();
  });

  it.each([
    ["no Content-Length", {}],
    ["a false small Content-Length", { "Content-Length": "10" }],
  ])("an oversized chunked stream body with %s gives 413 without reading it whole", async (_label, headers: Record<string, string>) => {
    const { stream, state } = oversizedStream();
    const res = await POST(
      new Request("http://x/api/letters/seal", {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: stream,
        duplex: "half",
      } as RequestInit),
    );
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large" });
    // The 11th 10,000-byte chunk passes the cap; the rest is never pulled.
    expect(state.cancelled).toBe(true);
    expect(state.pulled).toBeLessThan(20);
    expectNothingStored();
  });

  it("a body under 100,000 characters but over 100,000 bytes gives 413", async () => {
    // 50,001 two-byte characters: about 50,000 characters but over 100,000
    // bytes, so only a byte cap refuses it.
    const res = await POST(
      new Request("http://x/api/letters/seal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pad: "é".repeat(50_001) }),
      }),
    );
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large" });
    expectNothingStored();
  });

  it("an envelope that fails parseEnvelope gives 400 invalid_envelope", async () => {
    const res = await POST(
      postRequest(await validBody({ formatVersion: 1, letterId: ID })),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_envelope" });
    expectNothingStored();
  });

  it("a wrong envelope hash gives 400 hash_mismatch", async () => {
    const res = await POST(
      postRequest({
        letterId: ID,
        envelope: realEnvelope(EARLIEST_MS),
        envelopeHash: "0".repeat(64),
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "hash_mismatch" });
    expectNothingStored();
  });

  it("a sealedAt after opensAt gives 400 invalid_envelope without calling the store", async () => {
    const envelope = realEnvelope(EARLIEST_MS, {
      sealedAt: new Date(EARLIEST_MS + 1).toISOString(),
    });
    const res = await POST(postRequest(await validBody(envelope)));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_envelope" });
    expectNothingStored();
  });

  it("a sealedAt equal to opensAt passes the route check", async () => {
    const envelope = realEnvelope(EARLIEST_MS, {
      sealedAt: new Date(EARLIEST_MS).toISOString(),
    });
    const res = await POST(postRequest(await validBody(envelope)));
    expect(res.status).toBe(201);
    expect(storeRealLetterSpy).toHaveBeenCalledTimes(1);
  });

  it("RP_ID unset gives 503 not_configured", async () => {
    delete process.env.RP_ID;
    const res = await POST(postRequest(await validBody(realEnvelope(EARLIEST_MS))));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured" });
    expectNothingStored();
  });
});

describe("POST /api/letters/seal: store errors and success", () => {
  it("returns 201 with the stored header fields and the submitted hash", async () => {
    const body = await validBody(realEnvelope(EARLIEST_MS));
    const res = await POST(postRequest(body));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      letterId: ID,
      sealedAt: new Date(NOW_MS).toISOString(),
      opensAt: new Date(EARLIEST_MS).toISOString(),
      envelopeHash: body.envelopeHash,
    });
  });

  it("passes the envelope to the store unchanged; the store sets sealed_at", async () => {
    const body = await validBody(realEnvelope(EARLIEST_MS, { sealedAt: "2000-01-01T00:00:00.000Z" }));
    await POST(postRequest(body));
    expect(storeRealLetterSpy).toHaveBeenCalledWith({
      envelope: expect.objectContaining({ sealedAt: "2000-01-01T00:00:00.000Z" }),
      envelopeHash: body.envelopeHash,
    });
  });

  it("returns 400 when the store rejects the envelope timestamps", async () => {
    // A backdated header passes the route's ordering check. The store's
    // envelope rejection must still reach the client as a 400.
    storeRealLetterSpy.mockRejectedValueOnce(new LetterStoreError("envelope"));
    const envelope = realEnvelope(EARLIEST_MS, {
      sealedAt: new Date(NOW_MS - SEALED_AT_TOLERANCE_MS - 1).toISOString(),
    });
    const res = await POST(postRequest(await validBody(envelope)));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_envelope" });
    expect(storeRealLetterSpy).toHaveBeenCalledTimes(1);
  });

  it.each<[LetterStoreCheck, number, string]>([
    ["envelope", 400, "invalid_envelope"],
    ["hash_mismatch", 400, "hash_mismatch"],
    ["duplicate_id", 404, "not_found"],
    ["draft_not_found", 404, "not_found"],
    ["opens_at_too_early", 422, "opens_at_too_early"],
  ])("store check %s maps to %i %s", async (check, status, error) => {
    storeRealLetterSpy.mockRejectedValueOnce(new LetterStoreError(check));
    const res = await POST(postRequest(await validBody(realEnvelope(EARLIEST_MS))));
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error });
  });

  it("an unexpected store failure gives the fixed 500 internal body", async () => {
    storeRealLetterSpy.mockRejectedValueOnce(new Error("driver detail MARKER-9931"));
    const res = await POST(postRequest(await validBody(realEnvelope(EARLIEST_MS))));
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "internal" });
    expect(text).not.toContain("MARKER-9931");
  });
});

describe("POST /api/letters/seal: Client_Limit", () => {
  /** A valid real seal from one proxy address, or with no address when omitted. */
  async function sealFrom(address?: string): Promise<Request> {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (address !== undefined) headers["x-forwarded-for"] = address;
    return new Request(URL_UNDER_TEST, {
      method: "POST",
      headers,
      body: JSON.stringify(await validBody(realEnvelope(EARLIEST_MS))),
    });
  }

  it("the 6th real seal from one key in an hour gets 429 with Retry-After and stores nothing", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await POST(await sealFrom("203.0.113.7"))).status).toBe(201);
    }
    storeRealLetterSpy.mockClear();

    const res = await POST(await sealFrom("203.0.113.7"));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("600");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "busy" });
    expect(storeRealLetterSpy).not.toHaveBeenCalled();
  });

  it("requests without the forwarding header share one key and are limited", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await POST(await sealFrom())).status).toBe(201);
    }
    expect((await POST(await sealFrom())).status).toBe(429);
  });

  it("a different key still seals after one key is limited", async () => {
    for (let i = 0; i < 5; i++) {
      await POST(await sealFrom("203.0.113.7"));
    }
    expect((await POST(await sealFrom("203.0.113.7"))).status).toBe(429);
    expect((await POST(await sealFrom("198.51.100.9"))).status).toBe(201);
  });

  it("failed seals (bad body, bad hash, store failure) count against the limit", async () => {
    const headers = { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" };
    const notJson = new Request(URL_UNDER_TEST, { method: "POST", headers, body: "not json" });
    expect((await POST(notJson)).status).toBe(400);

    const badHash = { ...(await validBody(realEnvelope(EARLIEST_MS))), envelopeHash: "0".repeat(64) };
    const hashReq = new Request(URL_UNDER_TEST, {
      method: "POST",
      headers,
      body: JSON.stringify(badHash),
    });
    const hashRes = await POST(hashReq);
    expect(hashRes.status).toBe(400);
    expect(await hashRes.json()).toEqual({ error: "hash_mismatch" });

    storeRealLetterSpy.mockRejectedValueOnce(new Error("driver failure"));
    expect((await POST(await sealFrom("203.0.113.7"))).status).toBe(500);

    expect((await POST(await sealFrom("203.0.113.7"))).status).toBe(201);
    expect((await POST(await sealFrom("203.0.113.7"))).status).toBe(201);

    // Five attempts in the hour, three of them failed: the sixth is limited.
    storeRealLetterSpy.mockClear();
    const res = await POST(await sealFrom("203.0.113.7"));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("600");
    expect(await res.json()).toEqual({ error: "busy" });
    expect(storeRealLetterSpy).not.toHaveBeenCalled();
  });
});

describe("POST /api/letters/seal: failure line", () => {
  /** A seal request with a mark in the body, the headers and the forwarded address. */
  async function markedSeal(opensAtMs = EARLIEST_MS): Promise<Request> {
    const envelope = realEnvelope(opensAtMs, { letterId: MARKS.letterId });
    const body = await validBody(envelope, {
      letterId: MARKS.letterId,
      note: MARKS.body,
    });
    return new Request(URL_UNDER_TEST, {
      method: "POST",
      headers: markedHeaders({ "content-type": "application/json" }),
      body: JSON.stringify(body),
    });
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("RP_ID unset (503) logs one config line with no marks", async () => {
    delete process.env.RP_ID;
    const spies = spyOnConsole();
    expect((await POST(await markedSeal())).status).toBe(503);
    expectOneFailureLine(spies, "letters.seal", "config");
  });

  it("a body stream that fails (500) logs one body line with the SQLSTATE and no marks", async () => {
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(markedDriverError());
      },
    });
    const request = new Request(URL_UNDER_TEST, {
      method: "POST",
      headers: markedHeaders({ "content-type": "application/json" }),
      body: stream,
      duplex: "half",
    } as RequestInit);
    const spies = spyOnConsole();
    expect((await POST(request)).status).toBe(500);
    expectOneFailureLine(spies, "letters.seal", "body", "23505");
  });

  it("a driver failure in the store (500) logs one seal line with the SQLSTATE and no marks", async () => {
    storeRealLetterSpy.mockRejectedValueOnce(markedDriverError());
    const spies = spyOnConsole();
    expect((await POST(await markedSeal())).status).toBe(500);
    expectOneFailureLine(spies, "letters.seal", "seal", "23505");
  });

  it("a failure building the answer (500) logs one respond line with no marks", async () => {
    storeRealLetterSpy.mockResolvedValueOnce({
      letterId: MARKS.letterId,
      sealedAt: new Date(Number.NaN),
      opensAt: new Date(EARLIEST_MS),
    });
    const spies = spyOnConsole();
    expect((await POST(await markedSeal())).status).toBe(500);
    expectOneFailureLine(spies, "letters.seal", "respond");
  });

  it("4xx refusals (bad body, unknown draft, too early, rate limit) log nothing", async () => {
    const spies = spyOnConsole();
    const badBody = new Request(URL_UNDER_TEST, {
      method: "POST",
      headers: markedHeaders({ "content-type": "application/json" }),
      body: `not json ${MARKS.body}`,
    });
    expect((await POST(badBody)).status).toBe(400);
    storeRealLetterSpy.mockRejectedValueOnce(new LetterStoreError("draft_not_found"));
    expect((await POST(await markedSeal())).status).toBe(404);
    expect((await POST(await markedSeal(EARLIEST_MS - 1))).status).toBe(422);
    for (let i = 0; i < 2; i++) {
      await POST(await markedSeal());
    }
    expect((await POST(await markedSeal())).status).toBe(429);
    expectNoLines(spies);
  });
});

describe("POST /api/letters/seal: wax and shelf", () => {
  /** A synthetic envelope of the given format and wraps, opening at EARLIEST_MS. */
  function envelopeOf(
    formatVersion: 1 | 2 | 3,
    factors: "backup" | "passkey" | "both",
    letterId: string = ID,
  ) {
    return sealedEnvelope({
      letterId,
      sealedAt: new Date(NOW_MS).toISOString(),
      opensAt: new Date(EARLIEST_MS).toISOString(),
      formatVersion,
      factors,
      wax: "grey",
    });
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("passes a format 3 seal with a valid shelf to the store as decoded bytes", async () => {
    const envelope = envelopeOf(3, "both");
    const res = await POST(
      postRequest(await validBody(envelope, { shelf: shelfBody() })),
    );
    expect(res.status).toBe(201);
    expect(storeRealLetterSpy).toHaveBeenCalledTimes(1);
    const args = storeRealLetterSpy.mock.calls[0][0];
    expect(args.envelope).toEqual(envelope);
    expect(args.shelf).toEqual({
      token: SHELF_TOKEN,
      nameNonce: SHELF_NAME_NONCE,
      nameCiphertext: SHELF_NAME_CIPHERTEXT,
    });
    const text = JSON.stringify(await res.json());
    expect(text).not.toContain(encodeBase64url(SHELF_TOKEN));
    expect(text).not.toContain(encodeBase64url(SHELF_NAME_CIPHERTEXT));
  });

  it("passes no shelf when the body has none", async () => {
    const res = await POST(postRequest(await validBody(envelopeOf(3, "passkey"))));
    expect(res.status).toBe(201);
    expect(storeRealLetterSpy.mock.calls[0][0].shelf).toBeUndefined();
  });

  it.each([
    [1, "backup"],
    [1, "passkey"],
    [1, "both"],
    [2, "backup"],
    [2, "passkey"],
    [2, "both"],
  ] as const)(
    "refuses a format %i letter (%s) with 400 invalid_envelope and no store call",
    async (v, factors) => {
      const res = await POST(postRequest(await validBody(envelopeOf(v, factors))));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_envelope" });
      expectNothingStored();
    },
  );

  it.each([1, 2] as const)(
    "refuses a format %i letter with a shelf as invalid_envelope",
    async (v) => {
      const res = await POST(
        postRequest(await validBody(envelopeOf(v, "both"), { shelf: shelfBody() })),
      );
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_envelope" });
      expectNothingStored();
    },
  );

  it.each(["backup", "passkey", "both"] as const)(
    "still seals a format 3 letter (%s) with 201",
    async (factors) => {
      const res = await POST(postRequest(await validBody(envelopeOf(3, factors))));
      expect(res.status).toBe(201);
      expect(storeRealLetterSpy).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["a short token", { token: encodeBase64url(new Uint8Array(31)) }],
    ["a long name nonce", { nameNonce: encodeBase64url(new Uint8Array(13)) }],
    ["a short name ciphertext", { nameCiphertext: encodeBase64url(new Uint8Array(271)) }],
    ["a padded token", { token: `${encodeBase64url(SHELF_TOKEN)}=` }],
    ["an unknown key", { extra: "x" }],
  ])("refuses a shelf with %s with 400 invalid_body naming shelf", async (_label, overrides) => {
    const res = await POST(
      postRequest(
        await validBody(envelopeOf(3, "both"), { shelf: shelfBody(overrides) }),
      ),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body", field: "shelf" });
    expectNothingStored();
  });

  it.each([["is sealed with the backup key only", 3, "backup"]] as const)(
    "refuses a shelf when the envelope %s with 400 invalid_body naming shelf",
    async (_label, v, factors) => {
      const res = await POST(
        postRequest(await validBody(envelopeOf(v, factors), { shelf: shelfBody() })),
      );
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_body", field: "shelf" });
      expectNothingStored();
    },
  );

  it("maps the store's shelf check to 400 invalid_body naming shelf", async () => {
    storeRealLetterSpy.mockRejectedValueOnce(new LetterStoreError("shelf"));
    const res = await POST(
      postRequest(await validBody(envelopeOf(3, "both"), { shelf: shelfBody() })),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body", field: "shelf" });
  });

  it("a store failure with a shelf logs one seal line without the token or its hash", async () => {
    const letterId = MARKS.letterId;
    storeRealLetterSpy.mockRejectedValueOnce(markedDriverError());
    const spies = spyOnConsole();
    const res = await POST(
      postRequest(
        await validBody(envelopeOf(3, "both", letterId), {
          letterId,
          shelf: shelfBody(),
        }),
      ),
    );
    expect(res.status).toBe(500);
    expectOneFailureLine(spies, "letters.seal", "seal", "23505");

    const hash = shelfHash(SHELF_TOKEN);
    const forbidden = [
      encodeBase64url(SHELF_TOKEN),
      Buffer.from(SHELF_TOKEN).toString("hex"),
      Buffer.from(SHELF_TOKEN).toString("base64"),
      encodeBase64url(hash),
      hash.toString("hex"),
      hash.toString("base64"),
      encodeBase64url(SHELF_NAME_CIPHERTEXT),
    ];
    const seen = [
      ...spies.flatMap((spy) => spy.mock.calls.map((c) => c.map(String).join(" "))),
      JSON.stringify(await res.json()),
    ].join("\n");
    for (const value of forbidden) {
      expect(seen).not.toContain(value);
    }
  });
});
