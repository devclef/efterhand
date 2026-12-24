// Unit tests for GET /api/letters/[id] with `findLetter` fully mocked.
//
// These tests pin the design Routes table for the letter status endpoint:
//   - Sealed (now < opensAt): 200 with EXACTLY {status,opensAt,wax,envelopeHash},
//     revealing nothing about the contents (R6.1, spec 22).
//   - Openable (now >= opensAt): 200 with EXACTLY
//     {status,opensAt,wax,envelope,envelopeHash} (R6.2, spec 22).
//   - No response carries a `demo` field.
//   - `opensAt` is the millisecond-precision UTC ISO string.
//   - Malformed and unknown IDs return the byte-identical 404 body and headers
//     (Property 17), so the two cannot be told apart.
//   - Every response — 200, 404 and 500 — carries `Cache-Control: no-store`
//     (R6.10).
//   - A thrown failure becomes a fixed 500 {"error":"internal"} (R8.6).
//   - The open/sealed decision uses the database `now()` (row.dbNow) only; a
//     client-supplied time (Date header, query string) never changes it
//     (R6.4, R6.5).
//
// `findLetter` is mocked, so no database is touched. `isLetterId`, `isOpenable`
// and the `http` helpers are the real modules.

import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LetterRow } from "@/lib/letter-store/queries";
import {
  MARKS,
  expectNoLines,
  expectOneFailureLine,
  markedDriverError,
  markedHeaders,
  spyOnConsole,
} from "@/lib/letter-store/failure-log.test-data";

const findLetterSpy = vi.fn<(id: string) => Promise<LetterRow | null>>();

vi.mock("@/lib/letter-store/queries", () => ({
  findLetter: (id: string) => findLetterSpy(id),
}));

import { GET } from "./route";

// A canonical 22-char letter ID (16 bytes, base64url, final char in [AQgw]).
const VALID_ID = "AAECAwQFBgcICQoLDA0ODw";
// Wrong length / out-of-alphabet / bad final char -> isLetterId === false.
const MALFORMED_IDS = [
  "", // empty
  "short", // too short
  "AAECAwQFBgcICQoLDA0ODwXX", // too long
  "AAECAwQFBgcICQoLDA0OD!", // out-of-alphabet char
  "AAECAwQFBgcICQoLDA0ODB", // 22 chars but final char not in [AQgw]
];

// The exact key sets of the two answers. The shelf hash, the name and the
// token are never among them.
const SEALED_KEYS = ["envelopeHash", "opensAt", "status", "wax"];
const OPENABLE_KEYS = ["envelope", "envelopeHash", "opensAt", "status", "wax"];

/** Build a route context whose `params` is the Next 15 Promise. */
function ctx(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

/** A sealed (not-yet-open) letter row: dbNow strictly before opensAt. */
function sealedRow(overrides: Partial<LetterRow> = {}): LetterRow {
  return {
    id: VALID_ID,
    envelope: JSON.stringify({ formatVersion: 1, ciphertext: "abc" }),
    envelopeHash: "a".repeat(64),
    opensAt: new Date("2027-02-01T00:00:00.000Z"),
    wax: "red",
    serverSecret: Buffer.alloc(32, 7),
    dbNow: new Date("2026-11-15T09:30:00.000Z"),
    ...overrides,
  };
}

/** An openable letter row: dbNow at or after opensAt. */
function openableRow(overrides: Partial<LetterRow> = {}): LetterRow {
  return {
    ...sealedRow(),
    opensAt: new Date("2024-11-05T00:00:00.000Z"),
    dbNow: new Date("2026-11-15T09:30:00.000Z"),
    ...overrides,
  };
}

async function bodyOf(res: Response): Promise<unknown> {
  return res.json();
}

beforeEach(() => {
  findLetterSpy.mockReset();
});

describe("GET /api/letters/[id] — sealed letter", () => {
  it("returns 200 with EXACTLY {status,opensAt,wax,envelopeHash} before the opening date", async () => {
    findLetterSpy.mockResolvedValueOnce(sealedRow());

    const res = await GET(new Request("http://x/l"), ctx(VALID_ID));
    expect(res.status).toBe(200);

    const body = (await bodyOf(res)) as Record<string, unknown>;
    expect(body).toEqual({
      status: "sealed",
      opensAt: "2027-02-01T00:00:00.000Z",
      wax: "red",
      envelopeHash: "a".repeat(64),
    });
    // No envelope, name, shelf hash or token leaks before the opening date.
    expect(Object.keys(body).sort()).toEqual(SEALED_KEYS);
  });

  it("a format 1/2 letter (column default red) answers with wax red", async () => {
    const envelope = { formatVersion: 2, ciphertext: "abc" };
    findLetterSpy.mockResolvedValueOnce(
      sealedRow({ envelope: JSON.stringify(envelope), wax: "red" }),
    );
    const body = (await bodyOf(
      await GET(new Request("http://x/l"), ctx(VALID_ID)),
    )) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(SEALED_KEYS);
    expect(body.wax).toBe("red");
  });

  it("a format 3 letter answers with its own wax colour and envelope hash", async () => {
    findLetterSpy.mockResolvedValueOnce(
      sealedRow({
        envelope: JSON.stringify({ formatVersion: 3, wax: "ochre" }),
        envelopeHash: "e".repeat(64),
        wax: "ochre",
      }),
    );
    const body = (await bodyOf(
      await GET(new Request("http://x/l"), ctx(VALID_ID)),
    )) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(SEALED_KEYS);
    expect(body.wax).toBe("ochre");
    expect(body.envelopeHash).toBe("e".repeat(64));
    // The envelope text never appears in the sealed answer.
    expect(JSON.stringify(body)).not.toContain("formatVersion");
  });

  it("carries no demo field", async () => {
    findLetterSpy.mockResolvedValueOnce(sealedRow());
    const res = await GET(new Request("http://x/l"), ctx(VALID_ID));
    const body = (await bodyOf(res)) as Record<string, unknown>;
    expect(body).not.toHaveProperty("demo");
  });

  it("sets Cache-Control: no-store", async () => {
    findLetterSpy.mockResolvedValueOnce(sealedRow());
    const res = await GET(new Request("http://x/l"), ctx(VALID_ID));
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("GET /api/letters/[id] — openable letter", () => {
  it("returns 200 with EXACTLY {status,opensAt,wax,envelope,envelopeHash}", async () => {
    const envelope = { formatVersion: 1, ciphertext: "abc" };
    findLetterSpy.mockResolvedValueOnce(
      openableRow({
        envelope: JSON.stringify(envelope),
        envelopeHash: "b".repeat(64),
      }),
    );

    const res = await GET(new Request("http://x/l"), ctx(VALID_ID));
    expect(res.status).toBe(200);

    const body = (await bodyOf(res)) as Record<string, unknown>;
    expect(body).toEqual({
      status: "openable",
      opensAt: "2024-11-05T00:00:00.000Z",
      wax: "red",
      envelope,
      envelopeHash: "b".repeat(64),
    });
    expect(Object.keys(body).sort()).toEqual(OPENABLE_KEYS);
  });

  it("a format 1/2 letter answers with wax red after the opening date", async () => {
    findLetterSpy.mockResolvedValueOnce(
      openableRow({ envelope: JSON.stringify({ formatVersion: 1 }), wax: "red" }),
    );
    const body = (await bodyOf(
      await GET(new Request("http://x/l"), ctx(VALID_ID)),
    )) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(OPENABLE_KEYS);
    expect(body.wax).toBe("red");
  });

  it("a format 3 letter answers with its own wax colour after the opening date", async () => {
    findLetterSpy.mockResolvedValueOnce(
      openableRow({ envelope: JSON.stringify({ formatVersion: 3 }), wax: "blue" }),
    );
    const body = (await bodyOf(
      await GET(new Request("http://x/l"), ctx(VALID_ID)),
    )) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(OPENABLE_KEYS);
    expect(body.wax).toBe("blue");
  });

  it("parses the stored canonical JSON envelope back to its values", async () => {
    const envelope = { formatVersion: 1, nested: { a: [1, 2, 3] }, s: "x" };
    findLetterSpy.mockResolvedValueOnce(
      openableRow({ envelope: JSON.stringify(envelope) }),
    );
    const res = await GET(new Request("http://x/l"), ctx(VALID_ID));
    const body = (await bodyOf(res)) as Record<string, unknown>;
    expect(body.envelope).toEqual(envelope);
  });

  it("treats now exactly equal to opensAt as open (R6.5)", async () => {
    const instant = new Date("2025-06-01T12:00:00.000Z");
    findLetterSpy.mockResolvedValueOnce(
      openableRow({ opensAt: instant, dbNow: new Date(instant.getTime()) }),
    );
    const res = await GET(new Request("http://x/l"), ctx(VALID_ID));
    const body = (await bodyOf(res)) as Record<string, unknown>;
    expect(body.status).toBe("openable");
  });

  it("carries no demo field", async () => {
    findLetterSpy.mockResolvedValueOnce(openableRow());
    const res = await GET(new Request("http://x/l"), ctx(VALID_ID));
    const body = (await bodyOf(res)) as Record<string, unknown>;
    expect(body).not.toHaveProperty("demo");
  });

  it("sets Cache-Control: no-store", async () => {
    findLetterSpy.mockResolvedValueOnce(openableRow());
    const res = await GET(new Request("http://x/l"), ctx(VALID_ID));
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("opensAt format", () => {
  it("is always the millisecond-precision UTC ISO string", async () => {
    findLetterSpy.mockResolvedValueOnce(
      sealedRow({ opensAt: new Date(Date.UTC(2027, 1, 1, 3, 4, 5, 678)) }),
    );
    const res = await GET(new Request("http://x/l"), ctx(VALID_ID));
    const body = (await bodyOf(res)) as Record<string, unknown>;
    expect(body.opensAt).toBe("2027-02-01T03:04:05.678Z");
    expect(body.opensAt as string).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
  });
});

describe("404 — malformed and unknown IDs are indistinguishable (Property 17)", () => {
  it("returns a byte-identical 404 for every malformed ID without querying", async () => {
    for (const id of MALFORMED_IDS) {
      const res = await GET(new Request("http://x/l"), ctx(id));
      expect(res.status).toBe(404);
      expect(await bodyOf(res)).toEqual({ error: "not_found" });
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
    // A malformed ID never reaches the database.
    expect(findLetterSpy).not.toHaveBeenCalled();
  });

  it("returns the same 404 body and headers for an unknown (valid-shape) ID", async () => {
    findLetterSpy.mockResolvedValueOnce(null);
    const res = await GET(new Request("http://x/l"), ctx(VALID_ID));
    expect(res.status).toBe(404);
    expect(await bodyOf(res)).toEqual({ error: "not_found" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("the malformed 404 and the unknown 404 are byte-identical", async () => {
    findLetterSpy.mockResolvedValueOnce(null);
    const unknownRes = await GET(new Request("http://x/l"), ctx(VALID_ID));
    const malformedRes = await GET(new Request("http://x/l"), ctx("!!!"));

    expect(unknownRes.status).toBe(malformedRes.status);
    expect(await unknownRes.text()).toBe(await malformedRes.text());
    expect(unknownRes.headers.get("Cache-Control")).toBe(
      malformedRes.headers.get("Cache-Control"),
    );
    expect(unknownRes.headers.get("Content-Type")).toBe(
      malformedRes.headers.get("Content-Type"),
    );
  });
});

describe("500 — unexpected failure", () => {
  it("returns a fixed 500 {\"error\":\"internal\"} with no-store when findLetter throws", async () => {
    findLetterSpy.mockRejectedValueOnce(
      new Error("some-driver-detail-that-must-not-leak"),
    );
    const res = await GET(new Request("http://x/l"), ctx(VALID_ID));
    expect(res.status).toBe(500);
    expect(await bodyOf(res)).toEqual({ error: "internal" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("does not leak the thrown error's message in the body", async () => {
    findLetterSpy.mockRejectedValueOnce(new Error("secret-detail"));
    const res = await GET(new Request("http://x/l"), ctx(VALID_ID));
    expect(await res.text()).not.toContain("secret-detail");
  });
});

describe("client-supplied time makes no difference (R6.4)", () => {
  it("decides sealed/open from row.dbNow regardless of a Date header", async () => {
    // Row says sealed (dbNow < opensAt). A client Date header far in the future
    // must NOT flip it to openable.
    findLetterSpy.mockResolvedValueOnce(sealedRow());
    const res = await GET(
      new Request("http://x/l", {
        headers: { Date: "Wed, 01 Jan 2099 00:00:00 GMT" },
      }),
      ctx(VALID_ID),
    );
    const body = (await bodyOf(res)) as Record<string, unknown>;
    expect(body.status).toBe("sealed");
  });

  it("decides sealed/open from row.dbNow regardless of a query string time", async () => {
    // Row says openable (dbNow >= opensAt). A client query time far in the past
    // must NOT flip it to sealed.
    findLetterSpy.mockResolvedValueOnce(openableRow());
    const res = await GET(
      new Request(`http://x/l?now=1970-01-01T00:00:00.000Z`),
      ctx(VALID_ID),
    );
    const body = (await bodyOf(res)) as Record<string, unknown>;
    expect(body.status).toBe("openable");
  });
});

// Shared generators for the property tests below.
//
// `timeMs` spans the whole valid JS Date range, so opensAt/dbNow are drawn
// without bias toward either side of the boundary. `clientTime` is an arbitrary
// string a client might smuggle in (a Date header or query time); it must never
// change the outcome. `nonLetterId` is any string that is NOT a canonical
// letter ID, used to drive the malformed-ID 404 path.

const timeMs = fc.integer({ min: -8640000000000000, max: 8640000000000000 });
const clientTime = fc.string();
const nonLetterId = fc
  .string()
  .filter((s) => !/^[A-Za-z0-9_-]{21}[AQgw]$/.test(s));

// Feature: 02-sealed-letters, Property 16: The server clock decides the letter and secret responses
// sealed vs openable, and a client-supplied time is irrelevant.
describe("Property 16 — the server clock decides GET /api/letters/[id]", () => {
  it("returns exactly the sealed or openable key set by dbNow>=opensAt, ignoring any client time", async () => {
    await fc.assert(
      fc.property(
        timeMs,
        timeMs,
        clientTime,
        async (opensMs, nowMs, headerDate) => {
          findLetterSpy.mockReset();
          const opensAt = new Date(opensMs);
          const dbNow = new Date(nowMs);
          findLetterSpy.mockResolvedValueOnce(
            openableRow({ opensAt, dbNow }),
          );

          // A client Date header carrying an arbitrary value must make no
          // difference: the decision is row.dbNow vs row.opensAt only.
          const res = await GET(
            new Request("http://x/l", { headers: { "X-Client-Now": headerDate } }),
            ctx(VALID_ID),
          );
          expect(res.status).toBe(200);
          expect(res.headers.get("Cache-Control")).toBe("no-store");

          const body = (await bodyOf(res)) as Record<string, unknown>;
          const open = nowMs >= opensMs;
          expect(body.status).toBe(open ? "openable" : "sealed");
          expect(body.opensAt).toBe(opensAt.toISOString());
          expect(body.opensAt as string).toMatch(
            /^[+-]?\d{4,}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
          );
          expect(body).not.toHaveProperty("demo");
          expect(Object.keys(body).sort()).toEqual(
            open ? OPENABLE_KEYS : SEALED_KEYS,
          );
          return true;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// Feature: 02-sealed-letters, Property 17: 404s are indistinguishable
// indistinguishable — byte-identical 404 body and headers, nothing queried for
// a malformed ID.
describe("Property 17 — 404s are indistinguishable on GET /api/letters/[id]", () => {
  it("returns a byte-identical 404 for any non-letter-id without querying", async () => {
    // The canonical 404 against a known-unknown valid ID.
    findLetterSpy.mockReset();
    findLetterSpy.mockResolvedValue(null);
    const canonical = await GET(new Request("http://x/l"), ctx(VALID_ID));
    const canonicalBody = await canonical.clone().text();

    await fc.assert(
      fc.property(nonLetterId, async (id) => {
        findLetterSpy.mockClear();
        const res = await GET(new Request("http://x/l"), ctx(id));
        expect(res.status).toBe(404);
        expect(await res.text()).toBe(canonicalBody);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        expect(res.headers.get("Content-Type")).toBe(
          canonical.headers.get("Content-Type"),
        );
        // A malformed ID is never looked up.
        expect(findLetterSpy).not.toHaveBeenCalled();
        return true;
      }),
      { numRuns: 100 },
    );
  });
});

describe("GET /api/letters/[id]: failure line", () => {
  /** A request with a mark in the headers, the forwarded address and the body. */
  function markedRequest(): Request {
    return new Request(`http://x/api/letters/${MARKS.letterId}?note=${MARKS.body}`, {
      headers: markedHeaders(),
    });
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("a failure reading the route params (500) logs one validate line with no marks", async () => {
    const spies = spyOnConsole();
    const res = await GET(markedRequest(), { params: Promise.reject(markedDriverError()) });
    expect(res.status).toBe(500);
    expectOneFailureLine(spies, "letters.status", "validate", "23505");
  });

  it("a driver failure (500) logs one read line with the SQLSTATE and no marks", async () => {
    findLetterSpy.mockRejectedValueOnce(markedDriverError());
    const spies = spyOnConsole();
    expect((await GET(markedRequest(), ctx(MARKS.letterId))).status).toBe(500);
    expectOneFailureLine(spies, "letters.status", "read", "23505");
  });

  it("a failure building the answer (500) logs one respond line with no marks", async () => {
    findLetterSpy.mockResolvedValueOnce(openableRow({ id: MARKS.letterId, envelope: `{"note":"${MARKS.body}"` }));
    const spies = spyOnConsole();
    expect((await GET(markedRequest(), ctx(MARKS.letterId))).status).toBe(500);
    expectOneFailureLine(spies, "letters.status", "respond");
  });

  it("4xx refusals (malformed ID, unknown ID) log nothing", async () => {
    const spies = spyOnConsole();
    expect((await GET(markedRequest(), ctx(`bad-${MARKS.body}`))).status).toBe(404);
    findLetterSpy.mockResolvedValueOnce(null);
    expect((await GET(markedRequest(), ctx(MARKS.letterId))).status).toBe(404);
    expectNoLines(spies);
  });
});
