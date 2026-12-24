// Real-database integration tests for POST /api/letters/shelf (spec 22, issue
// 124).
//
// Drafts come from the real prepare handler and seals go through the real seal
// handler, as in `seal-shelf.test.ts`. Three format 3 letters are sealed on
// shelf A with distinct sealing times and one on shelf B. The shelf handler then
// lists A's three newest first with exactly the shelf keys, B's one alone, and
// an unknown token as the same body as an empty shelf apart from `now`. EXPLAIN
// on the lookup query must name `letter_shelf_hash_idx`.
//
// Sealed rows are immutable and the database outlives a run, so every run uses
// fresh random shelf tokens and only counts the letters it sealed itself.

import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { Sql } from "postgres";

import { POST as preparePost } from "@/app/api/letters/prepare/route";
import { POST as sealPost } from "@/app/api/letters/seal/route";
import { POST as shelfPost } from "@/app/api/letters/shelf/route";
import { getSql } from "@/lib/db/client";
import { resetLimiterForTests } from "@/lib/letter-store/rate-limit";
import { shelfHash } from "@/lib/letter-store/shelf";
import { shelfLettersQuery } from "@/lib/letter-store/shelf-list";
import {
  SHELF_NAME_CIPHERTEXT,
  SHELF_NAME_NONCE,
  sealedEnvelope,
  shelfBody,
} from "@/lib/letter-store/shelf.test-data";
import {
  addCalendarMonthsUtc,
  encodeBase64url,
  envelopeHash,
} from "@/lib/seal-format";

import { describeDb } from "./setup";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const originalRpId = process.env.RP_ID;

/** The keys of one shelf letter, sorted. */
const SHELF_LETTER_KEYS = [
  "envelopeHash",
  "letterId",
  "nameCiphertext",
  "nameNonce",
  "opensAt",
  "sealedAt",
  "wax",
];

interface PreparedDraft {
  letterId: string;
  serverNow: string;
}

interface SealedLetter {
  letterId: string;
  sealedAt: string;
  opensAt: string;
  envelopeHash: string;
}

interface ShelfResponse {
  now: string;
  letters: Record<string, unknown>[];
}

describeDb("shelf list (integration)", () => {
  let sql: Sql;
  const tokenA = new Uint8Array(randomBytes(32));
  const tokenB = new Uint8Array(randomBytes(32));
  const onA: SealedLetter[] = [];
  let onB: SealedLetter;

  beforeAll(async () => {
    process.env.RP_ID = "localhost";
    sql = postgres(process.env.DATABASE_URL as string, { max: 1 });

    // Letter i on A claims a header time (3 - i) minutes before its draft's
    // server clock, inside the seal tolerance. The stored sealing time is the
    // server clock at each insert, so the last one sealed is the newest.
    for (let i = 0; i < 3; i += 1) {
      onA.push(await sealOnShelf(tokenA, (3 - i) * MINUTE_MS));
    }
    onB = await sealOnShelf(tokenB, 0);
  }, 60_000);

  beforeEach(() => {
    resetLimiterForTests();
  });

  afterAll(async () => {
    await sql.end({ timeout: 5 });
    await getSql().end({ timeout: 5 });
    if (originalRpId === undefined) {
      delete process.env.RP_ID;
    } else {
      process.env.RP_ID = originalRpId;
    }
  });

  /** Prepare a draft and seal it as format 3 on the shelf of `token`. */
  async function sealOnShelf(
    token: Uint8Array,
    backdateMs: number,
  ): Promise<SealedLetter> {
    // All requests share one client key; keep the seal limit out of the way.
    resetLimiterForTests();
    const prepared = await preparePost(
      new Request("http://x/api/letters/prepare", { method: "POST" }),
    );
    expect(prepared.status).toBe(201);
    const draft = (await prepared.json()) as PreparedDraft;
    const clock = new Date(draft.serverNow).getTime();
    const sealedAt = new Date(clock - backdateMs).toISOString();
    const opensAt = new Date(addCalendarMonthsUtc(clock, 3) + DAY_MS).toISOString();
    const envelope = sealedEnvelope({
      letterId: draft.letterId,
      sealedAt,
      opensAt,
      formatVersion: 3,
      factors: "both",
      wax: "bone",
    });
    const hash = await envelopeHash(envelope);
    const res = await sealPost(
      new Request("http://x/api/letters/seal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          letterId: draft.letterId,
          envelope,
          envelopeHash: hash,
          shelf: shelfBody({ token: encodeBase64url(token) }),
        }),
      }),
    );
    expect(res.status).toBe(201);
    // `letters.sealed_at` is the server's clock at the insert, not the header's
    // `sealedAt` (see `storeRealLetter`). The shelf lists the stored value, so
    // expect what the seal response reports as stored.
    const stored = (await res.json()) as SealedLetter;
    expect(stored.letterId).toBe(draft.letterId);
    expect(stored.envelopeHash).toBe(hash);
    return stored;
  }

  /** Call the shelf handler with `token` and return the raw response. */
  async function listShelf(token: Uint8Array): Promise<Response> {
    return shelfPost(
      new Request("http://x/api/letters/shelf", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: encodeBase64url(token) }),
      }),
    );
  }

  /** The body a shelf with no letters gives, for the response's own `now`. */
  function emptyBodyText(now: string): string {
    return JSON.stringify({ now, letters: [] });
  }

  it("lists exactly A's three letters, newest sealed first, with only the shelf keys", async () => {
    const res = await listShelf(tokenA);
    expect(res.status).toBe(200);
    const body = (await res.json()) as ShelfResponse;
    expect(Object.keys(body).sort()).toEqual(["letters", "now"]);
    expect(new Date(body.now).toISOString()).toBe(body.now);

    const expected = [...onA].reverse();
    expect(body.letters).toHaveLength(3);
    expect(body.letters.map((l) => l.letterId)).toEqual(
      expected.map((l) => l.letterId),
    );
    body.letters.forEach((letter, i) => {
      expect(Object.keys(letter).sort()).toEqual(SHELF_LETTER_KEYS);
      expect(letter).toEqual({
        letterId: expected[i].letterId,
        sealedAt: expected[i].sealedAt,
        opensAt: expected[i].opensAt,
        wax: "bone",
        envelopeHash: expected[i].envelopeHash,
        nameNonce: encodeBase64url(SHELF_NAME_NONCE),
        nameCiphertext: encodeBase64url(SHELF_NAME_CIPHERTEXT),
      });
    });
    const times = body.letters.map((l) => Date.parse(l.sealedAt as string));
    expect(times[0]).toBeGreaterThan(times[1]);
    expect(times[1]).toBeGreaterThan(times[2]);
  });

  it("keeps B's letter off A's shelf and lists it alone for B's token", async () => {
    const a = (await (await listShelf(tokenA)).json()) as ShelfResponse;
    expect(a.letters.map((l) => l.letterId)).not.toContain(onB.letterId);

    const res = await listShelf(tokenB);
    expect(res.status).toBe(200);
    const b = (await res.json()) as ShelfResponse;
    expect(b.letters).toHaveLength(1);
    expect(b.letters[0].letterId).toBe(onB.letterId);
    expect(Object.keys(b.letters[0]).sort()).toEqual(SHELF_LETTER_KEYS);
  });

  it("gives an unknown token the body of an empty shelf, byte for byte apart from now", async () => {
    const res = await listShelf(new Uint8Array(randomBytes(32)));
    expect(res.status).toBe(200);
    const text = await res.text();
    const { now } = JSON.parse(text) as ShelfResponse;
    expect(text).toBe(emptyBodyText(now));

    const other = await (await listShelf(new Uint8Array(randomBytes(32)))).text();
    const otherNow = (JSON.parse(other) as ShelfResponse).now;
    expect(other.replace(otherNow, now)).toBe(text);
  });

  it("binds only the token's SHA-256, never the token", () => {
    const hash = shelfHash(tokenA);
    expect(Buffer.from(hash)).toEqual(
      createHash("sha256").update(tokenA).digest(),
    );
    const query = shelfLettersQuery(drizzle(sql), hash).toSQL();
    expect(query.params).toContainEqual(hash);
    expect(query.params).not.toContainEqual(Buffer.from(tokenA));
  });

  it("plans the lookup through letter_shelf_hash_idx", async () => {
    const query = shelfLettersQuery(drizzle(sql), shelfHash(tokenA)).toSQL();
    // The table is tiny, so the planner would pick a sequential scan; turn
    // that off for this transaction only so the index choice is what is tested.
    const plan = await sql.begin(async (tx) => {
      await tx`SET LOCAL enable_seqscan = off`;
      return tx.unsafe<{ "QUERY PLAN": string }[]>(
        `EXPLAIN ${query.sql}`,
        query.params as postgres.ParameterOrJSON<never>[],
      );
    });
    const text = plan.map((row) => row["QUERY PLAN"]).join("\n");
    expect(text, text).toContain("letter_shelf_hash_idx");
  });
});
