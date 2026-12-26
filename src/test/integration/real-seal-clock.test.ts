// Real-database integration tests for POST /api/letters/seal.
//
// The route's early checks run against Date.now(), while storeRealLetter takes
// the authoritative clock_timestamp() reading in its transaction. These tests
// exercise both clocks through the real route handler: a header sealedAt outside
// the five-minute tolerance is refused, an in-tolerance header stores a row with
// the database time, sealedAt cannot be after opensAt, and the three-month lock
// is still measured from the database clock rather than the header.
//
// Fresh drafts come from the real prepare handler. Every assertion is scoped to
// the random letter ID created by its test. Rejected seals leave their draft in
// place; the suite removes those drafts when it finishes.

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";
import postgres from "postgres";
import type { Sql } from "postgres";

import { POST as preparePost } from "@/app/api/letters/prepare/route";
import { POST as sealPost } from "@/app/api/letters/seal/route";
import { getSql } from "@/lib/db/client";
import {
  SEALED_AT_TOLERANCE_MINUTES,
  SEALED_AT_TOLERANCE_MS,
} from "@/lib/letter-store/real";
import { resetLimiterForTests } from "@/lib/letter-store/rate-limit";
import { addCalendarMonthsUtc, envelopeHash } from "@/lib/seal-format";

import { describeDb } from "./setup";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const DAY_MS = 86_400_000;
const PAYLOAD_CIPHERTEXT = "REREREREREREREREREREREREREREREREREREREREREQ";
const PAYLOAD_NONCE = "MzMzMzMzMzMzMzMz";
const WRAPPED_KEY =
  "IiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIi";

const originalRpId = process.env.RP_ID;

/** A draft issued by the real prepare route. */
interface PreparedDraft {
  letterId: string;
  serverSecret: string;
  serverNow: string;
}

/** The row fields these tests read back. */
interface LetterRow {
  sealed_at: Date;
  opens_at: Date;
  envelope_hash: string;
}

/** Create a fresh real draft through the actual prepare handler. */
async function prepareDraft(): Promise<PreparedDraft> {
  const res = await preparePost(
    new Request("http://x/api/letters/prepare", { method: "POST" }),
  );
  expect(res.status).toBe(201);
  return (await res.json()) as PreparedDraft;
}

/** Build a valid backup-wrapped envelope and its real hash. */
async function sealBody(
  letterId: string,
  sealedAt: Date,
  opensAt: Date,
): Promise<Record<string, unknown>> {
  const envelope = {
    formatVersion: 3,
    letterId,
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
    letterId,
    envelope,
    envelopeHash: await envelopeHash(envelope),
  };
}

/** Submit one real seal through the actual route handler. */
async function postSeal(body: Record<string, unknown>): Promise<Response> {
  return sealPost(
    new Request("http://x/api/letters/seal", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

describeDb("real seal clock (integration)", () => {
  let sql: Sql;
  const draftIds: string[] = [];

  beforeAll(() => {
    process.env.RP_ID = "localhost";
    sql = postgres(process.env.DATABASE_URL as string, { max: 1 });
  });

  beforeEach(() => {
    // The limiter counts every attempt, failed seals included, and these
    // requests carry no client address, so they share one key. Start each case
    // with an empty limiter so earlier cases cannot use up the seal bucket.
    resetLimiterForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    // Drafts are not sealed records, so the suite can clean up its own.
    if (draftIds.length > 0) {
      await sql`DELETE FROM letter_drafts WHERE id = ANY(${draftIds}::text[])`;
    }
    await sql.end({ timeout: 5 });
    // The routes share the app's pooled client. Close it so this file leaves
    // no open connection behind for the next integration file or CI teardown.
    await getSql().end({ timeout: 5 });
    if (originalRpId === undefined) {
      delete process.env.RP_ID;
    } else {
      process.env.RP_ID = originalRpId;
    }
  });

  /** Prepare a draft and remember it for cleanup. */
  async function freshDraft(): Promise<PreparedDraft> {
    const draft = await prepareDraft();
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
    const rows = await sql`
      SELECT 1 FROM letter_drafts WHERE id = ${letterId}
    `;
    return rows.length === 1;
  }

  async function databaseNow(): Promise<Date> {
    const rows = await sql<{ t: Date }[]>`SELECT clock_timestamp() AS t`;
    return new Date(rows[0].t);
  }

  /** Assert a rejected seal writes no letter and leaves its draft intact. */
  async function expectNoLetter(
    res: Response,
    status: number,
    error: string,
    letterId: string,
  ): Promise<void> {
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error });
    expect(await letterRowCount(letterId)).toBe(0);
    expect(await draftExists(letterId)).toBe(true);
  }

  it("uses the five-minute tolerance this file describes", () => {
    expect(SEALED_AT_TOLERANCE_MINUTES).toBe(5);
  });

  it("rejects a backdated header with 400 and stores no letters row", async () => {
    const draft = await freshDraft();
    const draftClock = new Date(draft.serverNow);
    const sealedAt = new Date(
      draftClock.getTime() - 2 * SEALED_AT_TOLERANCE_MS,
    );
    const opensAt = new Date(
      addCalendarMonthsUtc(draftClock.getTime(), 3) + DAY_MS,
    );

    const res = await postSeal(
      await sealBody(draft.letterId, sealedAt, opensAt),
    );

    await expectNoLetter(res, 400, "invalid_envelope", draft.letterId);
  });

  it("rejects a future-dated header with 400 and stores no letters row", async () => {
    const draft = await freshDraft();
    const draftClock = new Date(draft.serverNow);
    const sealedAt = new Date(
      draftClock.getTime() + 2 * SEALED_AT_TOLERANCE_MS,
    );
    const opensAt = new Date(
      addCalendarMonthsUtc(draftClock.getTime(), 3) + DAY_MS,
    );

    const res = await postSeal(
      await sealBody(draft.letterId, sealedAt, opensAt),
    );

    await expectNoLetter(res, 400, "invalid_envelope", draft.letterId);
  });

  it("accepts an in-tolerance header and stores the database clock", async () => {
    const draft = await freshDraft();
    const draftClock = new Date(draft.serverNow);
    const sealedAt = new Date(
      draftClock.getTime() - SEALED_AT_TOLERANCE_MS / 5,
    );
    const opensAt = new Date(
      addCalendarMonthsUtc(draftClock.getTime(), 3) + DAY_MS,
    );

    const res = await postSeal(
      await sealBody(draft.letterId, sealedAt, opensAt),
    );
    const after = await databaseNow();

    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      letterId: string;
      sealedAt: string;
      opensAt: string;
      envelopeHash: string;
    };
    expect(body.letterId).toBe(draft.letterId);
    expect(body.opensAt).toBe(opensAt.toISOString());

    const rows = await sql<LetterRow[]>`
      SELECT sealed_at, opens_at, envelope_hash
      FROM letters
      WHERE id = ${draft.letterId}
    `;
    expect(rows).toHaveLength(1);
    // The stored seal time comes from the database, not the header.
    expect(rows[0].sealed_at.getTime()).toBeGreaterThanOrEqual(
      draftClock.getTime(),
    );
    expect(rows[0].sealed_at.getTime()).toBeLessThanOrEqual(after.getTime());
    expect(rows[0].sealed_at.getTime()).toBeGreaterThan(sealedAt.getTime());
    expect(rows[0].opens_at.toISOString()).toBe(opensAt.toISOString());
    expect(body.sealedAt).toBe(rows[0].sealed_at.toISOString());
    expect(body.envelopeHash).toBe(rows[0].envelope_hash);
    expect(await draftExists(draft.letterId)).toBe(false);
  });

  it("accepts a header slightly ahead of the clock, inside the tolerance", async () => {
    const draft = await freshDraft();
    const draftClock = new Date(draft.serverNow);
    const sealedAt = new Date(
      draftClock.getTime() + SEALED_AT_TOLERANCE_MS / 5,
    );
    const opensAt = new Date(
      addCalendarMonthsUtc(draftClock.getTime(), 3) + DAY_MS,
    );

    const res = await postSeal(
      await sealBody(draft.letterId, sealedAt, opensAt),
    );

    expect(res.status).toBe(201);
    const rows = await sql<LetterRow[]>`
      SELECT sealed_at, opens_at, envelope_hash
      FROM letters
      WHERE id = ${draft.letterId}
    `;
    expect(rows).toHaveLength(1);
    expect(
      Math.abs(rows[0].sealed_at.getTime() - sealedAt.getTime()),
    ).toBeLessThanOrEqual(SEALED_AT_TOLERANCE_MS);
    expect(rows[0].opens_at.toISOString()).toBe(opensAt.toISOString());
    expect(await draftExists(draft.letterId)).toBe(false);
  });

  it("rejects sealedAt after opensAt before the opening-lock check", async () => {
    const draft = await freshDraft();
    const draftClock = new Date(draft.serverNow);
    // An opening this soon would normally answer 422. The ordering check runs
    // first, so a seal that claims to happen after its opening answers 400.
    const opensAt = new Date(draftClock.getTime() + 7 * DAY_MS);
    const sealedAt = new Date(opensAt.getTime() + 1);

    const res = await postSeal(
      await sealBody(draft.letterId, sealedAt, opensAt),
    );

    await expectNoLetter(res, 400, "invalid_envelope", draft.letterId);
  });

  it("measures the three-month opening lock from the database clock, not the header", async () => {
    const draft = await freshDraft();
    const draftClock = new Date(draft.serverNow);
    // The header is three minutes old, so a header-based lock would accept this
    // opening. The real database clock is one minute further on, so it refuses.
    const sealedAt = new Date(draftClock.getTime() - 3 * 60_000);
    const opensAt = new Date(
      addCalendarMonthsUtc(draftClock.getTime(), 3) - 60_000,
    );

    // Move only the route's Date.now() back. The store still reads
    // clock_timestamp() from Postgres, which is what makes it authoritative.
    const now = vi
      .spyOn(Date, "now")
      .mockReturnValue(draftClock.getTime() - 10 * 60_000);
    let res: Response;
    try {
      res = await postSeal(
        await sealBody(draft.letterId, sealedAt, opensAt),
      );
    } finally {
      now.mockRestore();
    }

    await expectNoLetter(res, 422, "opens_at_too_early", draft.letterId);
  });
});