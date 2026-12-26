// Real-database integration tests for sealing under concurrency (issue #20).
//
// Sealing takes no global lock. The draft row's `SELECT ... FOR UPDATE` is the
// per-letter lock, the `letters` primary key still catches a duplicate, and
// prepare and seal both sweep expired drafts. These tests show, against a real
// Postgres:
//   (a) while another transaction holds letter A's draft row lock, a seal of A
//       waits on that lock and a seal of letter B still completes;
//   (b) two concurrent seals of one draft store exactly one letter;
//   (c) createDraft and a seal both remove a draft older than DRAFT_LIFETIME_MS;
//   (d) concurrent createDraft calls never keep more than DRAFT_CAP drafts, and
//       the per-client limits on the seal and openings routes still hold.
//
// They run through `describeDb`, so they skip locally unless `DATABASE_URL`
// names a database containing `test`, and fail (never skip) in CI; see ./setup.
// Every assertion is scoped to rows the test created. Drafts are not sealed
// records, so the suite removes the drafts it made; sealed rows stay.

import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import postgres from "postgres";
import type { Sql } from "postgres";

import { POST as openingsPost } from "@/app/api/openings/route";
import { POST as sealPost } from "@/app/api/letters/seal/route";
import { getSql } from "@/lib/db/client";
import { DRAFT_CAP, DRAFT_LIFETIME_MS } from "@/lib/letter-store/draft-rules";
import { createDraft, type Draft } from "@/lib/letter-store/drafts";
import { LetterStoreError } from "@/lib/letter-store/errors";
import {
  OPENINGS_LETTER_BUCKET,
  REAL_SEAL_BUCKET,
  resetLimiterForTests,
  resetOpeningsLimitsForTests,
} from "@/lib/letter-store/rate-limit";
import { storeRealLetter } from "@/lib/letter-store/real";
import {
  addCalendarMonthsUtc,
  encodeBase64url,
  envelopeHash,
} from "@/lib/seal-format";

import { describeDb } from "./setup";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const DAY_MS = 86_400_000;
const PAYLOAD_CIPHERTEXT = "REREREREREREREREREREREREREREREREREREREREREQ";
const PAYLOAD_NONCE = "MzMzMzMzMzMzMzMz";
const WRAPPED_KEY =
  "IiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIi";

/** How long a seal that should not wait is given before the test fails. */
const NO_WAIT_MS = 10_000;

/** How long a seal that should wait on a row lock is watched before release. */
const WAIT_WATCH_MS = 500;

const originalRpId = process.env.RP_ID;

/** A fresh random valid letter ID: 16 random bytes as 22 canonical chars. */
function freshLetterId(): string {
  return encodeBase64url(new Uint8Array(randomBytes(16)));
}

/** The seal request body for a draft: a valid backup-wrapped envelope and its hash. */
async function sealArgs(draft: Draft): Promise<{
  letterId: string;
  envelope: Record<string, unknown>;
  envelopeHash: string;
}> {
  const sealedAt = draft.serverNow;
  const opensAt = new Date(
    addCalendarMonthsUtc(sealedAt.getTime(), 3) + DAY_MS,
  );
  const envelope = {
    formatVersion: 3,
    letterId: draft.letterId,
    sealedAt: sealedAt.toISOString(),
    opensAt: opensAt.toISOString(),
    payloadCiphertext: PAYLOAD_CIPHERTEXT,
    payloadNonce: PAYLOAD_NONCE,
    wrappedDeks: [
      {
        factor: "backup",
        nonce: "ERERERERERERERER",
        wrappedKey: WRAPPED_KEY,
      },
    ],
    wax: "red",
  };
  return {
    letterId: draft.letterId,
    envelope,
    envelopeHash: await envelopeHash(envelope),
  };
}

/** Submit one seal through the real route, optionally from a proxy address. */
async function postSeal(
  body: Record<string, unknown>,
  forwardedFor?: string,
): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (forwardedFor !== undefined) headers["x-forwarded-for"] = forwardedFor;
  return sealPost(
    new Request("http://x/api/letters/seal", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}

/** Submit one opening record through the real route from a proxy address. */
async function postOpening(
  letterId: string,
  forwardedFor: string,
): Promise<Response> {
  return openingsPost(
    new Request("http://x/api/openings", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": forwardedFor,
      },
      body: JSON.stringify({
        letterId,
        ciphertext: "AQID",
        nonce: PAYLOAD_NONCE,
      }),
    }),
  );
}

/** Resolve with `promise`, or reject if it takes longer than `ms`. */
async function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`waited over ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** The settled state of `promise` after `ms`, without waiting for it. */
async function stateAfter(promise: Promise<unknown>, ms: number): Promise<string> {
  const marker = Symbol("pending");
  const result = await Promise.race([
    promise.then(
      () => "fulfilled",
      () => "rejected",
    ),
    new Promise<symbol>((resolve) => setTimeout(() => resolve(marker), ms)),
  ]);
  return result === marker ? "pending" : (result as string);
}

describeDb("seal concurrency, sweep and caps (integration)", () => {
  // Two connections: one can sit inside a transaction holding a row lock while
  // the other runs checks.
  let sql: Sql;
  const draftIds: string[] = [];

  beforeAll(() => {
    process.env.RP_ID = "localhost";
    sql = postgres(process.env.DATABASE_URL as string, { max: 2 });
  });

  beforeEach(() => {
    resetLimiterForTests();
    resetOpeningsLimitsForTests();
  });

  afterAll(async () => {
    if (draftIds.length > 0) {
      await sql`DELETE FROM letter_drafts WHERE id = ANY(${draftIds}::text[])`;
    }
    await sql.end({ timeout: 5 });
    await getSql().end({ timeout: 5 });
    resetLimiterForTests();
    resetOpeningsLimitsForTests();
    if (originalRpId === undefined) {
      delete process.env.RP_ID;
    } else {
      process.env.RP_ID = originalRpId;
    }
  });

  /** Create a draft through the store and remember it for cleanup. */
  async function freshDraft(): Promise<Draft> {
    const draft = await createDraft();
    draftIds.push(draft.letterId);
    return draft;
  }

  async function letterRowCount(letterId: string): Promise<number> {
    const rows = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM letters WHERE id = ${letterId}
    `;
    return rows[0].n;
  }

  async function draftExists(letterId: string): Promise<boolean> {
    const rows = await sql`SELECT 1 FROM letter_drafts WHERE id = ${letterId}`;
    return rows.length === 1;
  }

  async function draftCount(): Promise<number> {
    const rows = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM letter_drafts
    `;
    return rows[0].n;
  }

  /** Insert a draft whose created_at is past DRAFT_LIFETIME_MS by one minute. */
  async function insertStaleDraft(): Promise<string> {
    const id = freshLetterId();
    draftIds.push(id);
    const ageMs = DRAFT_LIFETIME_MS + 60_000;
    await sql`
      INSERT INTO letter_drafts (id, server_secret, created_at)
      VALUES (
        ${id},
        ${Buffer.from(randomBytes(32))},
        clock_timestamp() - make_interval(secs => ${ageMs / 1000})
      )
    `;
    return id;
  }

  it("(a) seals letter B while a seal of letter A waits on A's draft row lock", async () => {
    const a = await freshDraft();
    const b = await freshDraft();

    let lockTaken!: (pid: number) => void;
    const taken = new Promise<number>((resolve) => (lockTaken = resolve));
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));

    // A plain transaction holds A's draft row lock. No advisory lock.
    const holder = sql.begin(async (tx) => {
      await tx`SELECT 1 FROM letter_drafts WHERE id = ${a.letterId} FOR UPDATE`;
      const [{ pid }] = await tx<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
      lockTaken(pid);
      await released;
    });

    let sealA: Promise<Response> | undefined;
    try {
      const holderPid = await taken;

      // Start the seal of A first. It must queue on A's row lock.
      sealA = postSeal(await sealArgs(a));
      expect(await stateAfter(sealA, WAIT_WATCH_MS)).toBe("pending");
      const blocked = await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE ${holderPid}::int = ANY(pg_blocking_pids(pid))
      `;
      expect(blocked[0].n).toBeGreaterThanOrEqual(1);
      expect(await letterRowCount(a.letterId)).toBe(0);

      // Only now seal B. A global seal lock held by the waiting seal of A
      // would make this time out.
      const resB = await within(postSeal(await sealArgs(b)), NO_WAIT_MS);
      expect(resB.status).toBe(201);
      expect(await letterRowCount(b.letterId)).toBe(1);

      // Seal A is still waiting.
      expect(await stateAfter(sealA, 0)).toBe("pending");
    } finally {
      release();
      await holder;
    }

    expect(sealA).toBeDefined();
    const resA = await within(sealA as Promise<Response>, NO_WAIT_MS);
    expect(resA.status).toBe(201);
    expect(await letterRowCount(a.letterId)).toBe(1);
    expect(await letterRowCount(b.letterId)).toBe(1);
    expect(await draftExists(a.letterId)).toBe(false);
    expect(await draftExists(b.letterId)).toBe(false);
  });

  it("(b) two concurrent seals of one draft store exactly one letter", async () => {
    const draft = await freshDraft();
    const args = await sealArgs(draft);

    const results = await Promise.allSettled([
      storeRealLetter({ envelope: args.envelope, envelopeHash: args.envelopeHash }),
      storeRealLetter({ envelope: args.envelope, envelopeHash: args.envelopeHash }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const reason = rejected[0].reason;
    expect(reason).toBeInstanceOf(LetterStoreError);
    expect(["draft_not_found", "duplicate_id"]).toContain(
      (reason as LetterStoreError).check,
    );

    expect(await letterRowCount(draft.letterId)).toBe(1);
    expect(await draftExists(draft.letterId)).toBe(false);
  });

  it("(c) createDraft removes a draft older than DRAFT_LIFETIME_MS", async () => {
    const stale = await insertStaleDraft();
    expect(await draftExists(stale)).toBe(true);

    const fresh = await freshDraft();

    expect(await draftExists(stale)).toBe(false);
    expect(await draftExists(fresh.letterId)).toBe(true);
  });

  it("(c) a seal removes a draft older than DRAFT_LIFETIME_MS", async () => {
    const draft = await freshDraft();
    const stale = await insertStaleDraft();
    expect(await draftExists(stale)).toBe(true);

    const res = await postSeal(await sealArgs(draft));

    expect(res.status).toBe(201);
    expect(await draftExists(stale)).toBe(false);
    expect(await letterRowCount(draft.letterId)).toBe(1);
  });

  it("(d) concurrent createDraft calls never keep more than DRAFT_CAP drafts", async () => {
    // Start three short of the cap. Expired drafts are removed first, the same
    // way createDraft's own sweep would, so the start count is exact.
    await sql`
      DELETE FROM letter_drafts
      WHERE created_at < clock_timestamp() - make_interval(secs => ${DRAFT_LIFETIME_MS / 1000})
    `;
    const room = 3;
    const start = await draftCount();
    const fillerCount = DRAFT_CAP - room - start;
    expect(fillerCount).toBeGreaterThanOrEqual(0);

    const fillers = Array.from({ length: fillerCount }, () => ({
      id: freshLetterId(),
      server_secret: Buffer.from(randomBytes(32)),
    }));
    for (const filler of fillers) draftIds.push(filler.id);
    if (fillers.length > 0) {
      await sql`INSERT INTO letter_drafts ${sql(fillers, "id", "server_secret")}`;
    }
    expect(await draftCount()).toBe(DRAFT_CAP - room);

    const attempts = 12;
    try {
      const results = await Promise.allSettled(
        Array.from({ length: attempts }, () => createDraft()),
      );
      for (const r of results) {
        if (r.status === "fulfilled") draftIds.push(r.value.letterId);
      }

      const made = results.filter((r) => r.status === "fulfilled");
      const busy = results.filter(
        (r) =>
          r.status === "rejected" &&
          r.reason instanceof LetterStoreError &&
          r.reason.check === "busy",
      );
      expect(made).toHaveLength(room);
      expect(busy).toHaveLength(attempts - room);
      expect(await draftCount()).toBe(DRAFT_CAP);
    } finally {
      // Free the cap for later tests and files.
      await sql`DELETE FROM letter_drafts WHERE id = ANY(${draftIds}::text[])`;
    }
  });

  it("(d) the seal route's per-client limit holds after a concurrent burst", async () => {
    const client = "203.0.113.20";
    const hourly = REAL_SEAL_BUCKET.windows[0].limit;

    const drafts = await Promise.all(
      Array.from({ length: hourly + 1 }, () => freshDraft()),
    );
    const bodies = await Promise.all(drafts.map((d) => sealArgs(d)));

    const burst = await Promise.all(
      bodies.slice(0, hourly).map((body) => postSeal(body, client)),
    );
    expect(burst.map((r) => r.status)).toEqual(Array(hourly).fill(201));

    const over = await postSeal(bodies[hourly], client);
    expect(over.status).toBe(429);
    expect(await over.json()).toEqual({ error: "busy" });
    expect(await letterRowCount(drafts[hourly].letterId)).toBe(0);
    expect(await draftExists(drafts[hourly].letterId)).toBe(true);
  });

  it("(d) the openings route's per-letter limit holds after a concurrent burst", async () => {
    // An already openable letter, written directly: sealed in 2020, opened
    // after three months. Sealed rows are immutable, so it stays.
    const letterId = freshLetterId();
    await sql`
      INSERT INTO letters (id, envelope, envelope_hash, sealed_at, opens_at, server_secret)
      VALUES (
        ${letterId}, '{"formatVersion":1}', ${"c".repeat(64)},
        '2020-01-01T00:00:00Z', '2020-04-01T00:00:00Z', ${Buffer.alloc(32, 9)}
      )
    `;
    const client = "203.0.113.21";
    const perLetter = OPENINGS_LETTER_BUCKET.windows[0].limit;

    const burst = await Promise.all(
      Array.from({ length: perLetter }, () => postOpening(letterId, client)),
    );
    expect(burst.map((r) => r.status)).toEqual(Array(perLetter).fill(201));

    const over = await postOpening(letterId, client);
    expect(over.status).toBe(429);

    const rows = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM openings WHERE letter_id = ${letterId}
    `;
    expect(rows[0].n).toBe(perLetter);
  });
});
