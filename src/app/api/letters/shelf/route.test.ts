// Unit tests for POST /api/letters/shelf with `listShelfLetters` and `getDb`
// mocked. The schema, the limiter and the response helpers are the real ones.
// Only `Date` is faked, so `now` in the body is the fixed server clock.
//
// The SQL itself (join, order, hash binding, index use) is checked in
// `src/test/integration/` against Postgres.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSortedRoutes } from "next/dist/shared/lib/router/utils/sorted-routes";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { encodeBase64url, isLetterId } from "@/lib/seal-format";
import {
  OPENINGS_CLIENT_BUCKET,
  PREPARE_BUCKET,
  REAL_SEAL_BUCKET,
  limiter,
  openingsLimiter,
  resetLimiterForTests,
  resetOpeningsLimitsForTests,
} from "@/lib/letter-store/rate-limit";
import {
  MARKS,
  expectNoLines,
  expectOneFailureLine,
  markedDriverError,
  spyOnConsole,
} from "@/lib/letter-store/failure-log.test-data";
import { SHELF_TOKEN } from "@/lib/letter-store/shelf.test-data";
import type { ShelfLetter } from "@/lib/letter-store/shelf-list";
import { StoreFailure } from "@/lib/letter-store/errors";

const FAKE_DB = { fake: "db" } as unknown as PostgresJsDatabase;

vi.mock("@/lib/db/client", () => ({ getDb: () => FAKE_DB }));

const listSpy = vi.fn<
  (db: PostgresJsDatabase, token: Uint8Array) => Promise<ShelfLetter[]>
>();

vi.mock("@/lib/letter-store/shelf-list", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/letter-store/shelf-list")>()),
  listShelfLetters: (db: PostgresJsDatabase, token: Uint8Array) =>
    listSpy(db, token),
}));

import * as routeModule from "./route";
import { POST } from "./route";

const URL_UNDER_TEST = "http://x/api/letters/shelf";
const NOW_MS = Date.parse("2026-12-24T16:00:00.000Z");
const TOKEN = encodeBase64url(SHELF_TOKEN);
/** A second valid token for a shelf that holds no letters. */
const EMPTY_TOKEN = encodeBase64url(new Uint8Array(32).fill(0x11));
/** A valid token no shelf has. */
const UNKNOWN_TOKEN = encodeBase64url(new Uint8Array(32).fill(0x22));

const LETTER_KEYS = [
  "letterId",
  "sealedAt",
  "opensAt",
  "wax",
  "envelopeHash",
  "nameNonce",
  "nameCiphertext",
];

function shelfLetter(n: number): ShelfLetter {
  return {
    letterId: encodeBase64url(new Uint8Array(16).fill(n)),
    sealedAt: new Date(NOW_MS - n * 86_400_000).toISOString(),
    opensAt: new Date(NOW_MS + 200 * 86_400_000).toISOString(),
    wax: "red",
    envelopeHash: "ab".repeat(32),
    nameNonce: encodeBase64url(new Uint8Array(12).fill(n)),
    nameCiphertext: encodeBase64url(new Uint8Array(272).fill(n)),
  };
}

const SHELF_A = [shelfLetter(1), shelfLetter(2), shelfLetter(3)];

function postRequest(
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request(URL_UNDER_TEST, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_MS);
  resetLimiterForTests();
  resetOpeningsLimitsForTests();
  listSpy.mockReset();
  listSpy.mockImplementation(async (_db, token) =>
    encodeBase64url(token) === TOKEN ? SHELF_A : [],
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("POST /api/letters/shelf: success", () => {
  it("answers 200 with { now, letters } and exactly the shelf keys", async () => {
    const res = await POST(postRequest({ token: TOKEN }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["letters", "now"]);
    expect(body.now).toBe(new Date(NOW_MS).toISOString());
    expect(body.letters).toEqual(SHELF_A);
    for (const letter of body.letters) {
      expect(Object.keys(letter).sort()).toEqual([...LETTER_KEYS].sort());
      for (const banned of [
        "envelope",
        "serverSecret",
        "shelfHash",
        "opened",
        "openedAt",
        "token",
      ]) {
        expect(letter).not.toHaveProperty(banned);
      }
    }
  });

  it("passes the decoded token bytes and the database to the lookup", async () => {
    await POST(postRequest({ token: TOKEN }));
    expect(listSpy).toHaveBeenCalledTimes(1);
    expect(listSpy.mock.calls[0][0]).toBe(FAKE_DB);
    expect(listSpy.mock.calls[0][1]).toEqual(SHELF_TOKEN);
  });

  it("gives an unknown token and an empty shelf the same bytes apart from now", async () => {
    const unknown = await POST(postRequest({ token: UNKNOWN_TOKEN }));
    vi.setSystemTime(NOW_MS + 1_234);
    const empty = await POST(postRequest({ token: EMPTY_TOKEN }));
    expect(unknown.status).toBe(200);
    expect(empty.status).toBe(200);
    const strip = (text: string) =>
      text.replace(/"now":"[^"]*"/, '"now":""');
    const unknownText = await unknown.text();
    const emptyText = await empty.text();
    expect(unknownText).not.toBe(emptyText);
    expect(strip(unknownText)).toBe(strip(emptyText));
    expect(JSON.parse(unknownText).letters).toEqual([]);
    expect([...unknown.headers]).toEqual([...empty.headers]);
  });

  it("logs nothing and never puts the token in a response", async () => {
    const spies = spyOnConsole();
    const res = await POST(postRequest({ token: TOKEN }));
    expect(await res.text()).not.toContain(TOKEN);
    expectNoLines(spies);
  });
});

describe("POST /api/letters/shelf: malformed bodies", () => {
  it.each([
    ["not JSON", "{"],
    ["empty", ""],
    ["a JSON array", "[]"],
    ["null", "null"],
    ["no token", {}],
    ["a token of 31 bytes", { token: encodeBase64url(new Uint8Array(31)) }],
    ["a token of 33 bytes", { token: encodeBase64url(new Uint8Array(33)) }],
    ["a padded token", { token: `${TOKEN}=` }],
    ["a number token", { token: 7 }],
    ["an extra key", { token: TOKEN, letterId: "x" }],
  ])("answers 400 invalid_body for %s, echoing nothing", async (_label, body) => {
    const spies = spyOnConsole();
    const res = await POST(postRequest(body));
    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const parsed = await res.json();
    expect(parsed.error).toBe("invalid_body");
    expect(Object.keys(parsed).sort()).toEqual(["error", "field"]);
    expect(JSON.stringify(parsed)).not.toContain(TOKEN);
    expect(listSpy).not.toHaveBeenCalled();
    expectNoLines(spies);
  });

  it("answers 400 for a body that is not UTF-8", async () => {
    const res = await POST(
      new Request(URL_UNDER_TEST, {
        method: "POST",
        body: new Uint8Array([0xff, 0xfe, 0xfd]),
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body", field: "body" });
  });
});

describe("POST /api/letters/shelf: 1 KiB cap", () => {
  it("accepts a body of exactly 1,024 bytes", async () => {
    const base = JSON.stringify({ token: TOKEN });
    const padded = base.slice(0, -1) + " ".repeat(1_024 - base.length) + "}";
    expect(new TextEncoder().encode(padded).byteLength).toBe(1_024);
    const res = await POST(postRequest(padded));
    expect(res.status).toBe(200);
  });

  it("refuses a streamed body of 1,025 bytes with 413", async () => {
    const base = JSON.stringify({ token: TOKEN });
    const padded = base.slice(0, -1) + " ".repeat(1_025 - base.length) + "}";
    const res = await POST(postRequest(padded));
    expect(res.status).toBe(413);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "too_large" });
    expect(listSpy).not.toHaveBeenCalled();
  });

  it("refuses a declared length over the cap before reading", async () => {
    const res = await POST(
      postRequest({ token: TOKEN }, { "content-length": "1025" }),
    );
    expect(res.status).toBe(413);
    expect(listSpy).not.toHaveBeenCalled();
  });
});

describe("POST /api/letters/shelf: Client_Limit", () => {
  const headers = { "x-forwarded-for": "198.51.100.7" };

  it("answers 429 with the limited response after 30 requests", async () => {
    for (let i = 0; i < 30; i += 1) {
      const res = await POST(postRequest({ token: TOKEN }, headers));
      expect(res.status).toBe(200);
    }
    const res = await POST(postRequest({ token: TOKEN }, headers));
    expect(res.status).toBe(429);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("retry-after")).toBe("600");
    expect(await res.json()).toEqual({ error: "busy" });
    expect(listSpy).toHaveBeenCalledTimes(30);
  });

  it("counts malformed requests too", async () => {
    for (let i = 0; i < 30; i += 1) {
      await POST(postRequest("{", headers));
    }
    const res = await POST(postRequest({ token: TOKEN }, headers));
    expect(res.status).toBe(429);
  });

  it("keeps its count apart from the prepare, seal and openings buckets", async () => {
    for (let i = 0; i < 31; i += 1) {
      await POST(postRequest({ token: TOKEN }, headers));
    }
    const key = "198.51.100.7";
    expect(limiter.allows(REAL_SEAL_BUCKET, key, NOW_MS)).toBe(true);
    expect(limiter.allows(PREPARE_BUCKET, key, NOW_MS)).toBe(true);

    resetLimiterForTests();
    for (let i = 0; i < 20; i += 1) {
      limiter.record(REAL_SEAL_BUCKET, key, NOW_MS);
      limiter.record(PREPARE_BUCKET, key, NOW_MS);
      openingsLimiter.record(OPENINGS_CLIENT_BUCKET, key, NOW_MS);
    }
    const res = await POST(postRequest({ token: TOKEN }, headers));
    expect(res.status).toBe(200);
  });
});

describe("POST /api/letters/shelf: methods and routing", () => {
  it("exports POST only, so Next answers GET with 405", () => {
    const handlers = ["GET", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
    for (const method of handlers) {
      expect(routeModule).not.toHaveProperty(method);
    }
    expect(typeof routeModule.POST).toBe("function");
  });

  it("matches the static shelf segment before [id]", () => {
    const sorted = getSortedRoutes([
      "/api/letters/[id]",
      "/api/letters/shelf",
      "/api/letters/seal",
    ]);
    expect(sorted.indexOf("/api/letters/shelf")).toBeLessThan(
      sorted.indexOf("/api/letters/[id]"),
    );
    // Even if it reached [id], "shelf" is not a letter ID and gives 404.
    expect(isLetterId("shelf")).toBe(false);
  });
});

describe("POST /api/letters/shelf: failures", () => {
  it("answers 500 internal with no value and one value-free line", async () => {
    const spies = spyOnConsole();
    listSpy.mockRejectedValue(
      new StoreFailure("The shelf could not be read.", markedDriverError()),
    );
    const res = await POST(
      postRequest({ token: TOKEN }, { "x-mark": MARKS.header }),
    );
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "internal" });
    expect(text).not.toContain(TOKEN);
    for (const mark of Object.values(MARKS)) {
      expect(text).not.toContain(mark);
    }
    expectOneFailureLine(spies, "letters.shelf", "read", "23505");
  });

  it("answers 500 for a raw driver error, never logging its values", async () => {
    const spies = spyOnConsole();
    listSpy.mockRejectedValue(markedDriverError());
    const res = await POST(postRequest({ token: TOKEN }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal" });
    expectOneFailureLine(spies, "letters.shelf", "read", "23505");
    for (const line of spies.flatMap((s) => s.mock.calls.flat())) {
      expect(String(line)).not.toContain(TOKEN);
    }
  });
});
