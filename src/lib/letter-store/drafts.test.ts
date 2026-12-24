// Unit tests for `createDraft`, with no Postgres.
//
// `@/lib/db/client` is replaced so `getDb` returns a fake whose `transaction`
// runs the callback against an in-memory `tx`. The fake renders each Drizzle
// statement with the Postgres dialect and answers it from a list of draft rows.
// It understands only the statements `createDraft` issues, and throws on any
// other SQL, so a new query cannot pass silently.
//
// The real SQL semantics (advisory locks, `clock_timestamp()`) are not
// exercised here. They are covered by the Postgres integration suite.

import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDb } from "@/lib/db/client";
import { encodeBase64url, isLetterId } from "@/lib/seal-format/base64url";
import {
  DRAFT_CAP,
  DRAFT_LIFETIME_MS,
  PREPARE_ID_ATTEMPTS,
} from "@/lib/letter-store/draft-rules";
import { LetterStoreError } from "@/lib/letter-store/errors";
import {
  expectCodeOnly,
  markedDriverError,
  markedWrappedDriverError,
} from "@/lib/letter-store/failure-log.test-data";

import {
  DRAFT_CAP_PER_CLIENT,
  DRAFT_SHARE_BUCKET,
  createDraft,
  resetDraftSharesForTests,
  sweepExpiredDrafts,
  takeDraftShare,
} from "./drafts";

vi.mock("@/lib/db/client", () => ({
  getDb: vi.fn(),
}));

interface FakeDraft {
  id: string;
  serverSecret: Buffer;
  createdAt: Date;
}

/** The database clock the fake returns from `clock_timestamp()`. */
const CLOCK = new Date("2026-11-01T21:00:00.000Z");

const dialect = new PgDialect();

/**
 * Build a fake database. `drafts` is the mutable table; `taken` holds IDs that
 * already exist in `letters`. `clockReads` and `lockCalls`
 * count the statements that must run exactly once per transaction.
 */
function makeFakeDb(seed: { drafts?: FakeDraft[]; taken?: string[] } = {}) {
  const drafts: FakeDraft[] = [...(seed.drafts ?? [])];
  const taken = new Set(seed.taken ?? []);
  const statements: string[] = [];
  let clockReads = 0;
  let lockCalls = 0;
  let sweeps = 0;

  const tx = {
    execute: async (query: unknown): Promise<unknown[]> => {
      const rendered = dialect.sqlToQuery(
        query as Parameters<typeof dialect.sqlToQuery>[0],
      );
      // Multi-line templates render with leading whitespace; match on the statement start.
      const text = rendered.sql.trimStart();
      const params = rendered.params;
      statements.push(text);

      if (text.includes("pg_advisory_xact_lock")) {
        lockCalls += 1;
        return [];
      }
      if (text.includes("clock_timestamp()")) {
        clockReads += 1;
        return [{ t: CLOCK }];
      }
      if (text.startsWith("DELETE FROM") && text.includes("FOR UPDATE SKIP LOCKED")) {
        sweeps += 1;
        const cutoff = new Date(params[0] as string);
        const exceptId = params[1] as string | undefined;
        for (let i = drafts.length - 1; i >= 0; i--) {
          if (
            drafts[i].createdAt.getTime() < cutoff.getTime() &&
            drafts[i].id !== exceptId
          ) {
            drafts.splice(i, 1);
          }
        }
        return [];
      }
      if (text.includes("count(*)")) {
        return [{ n: drafts.length }];
      }
      if (text.includes("SELECT 1 AS present")) {
        const id = params[0] as string;
        const used = drafts.some((d) => d.id === id) || taken.has(id);
        return used ? [{ present: 1 }] : [];
      }
      if (text.startsWith("INSERT INTO")) {
        drafts.push({
          id: params[0] as string,
          serverSecret: params[1] as Buffer,
          createdAt: new Date(params[2] as string),
        });
        return [];
      }
      throw new Error(`fake database received unexpected SQL: ${text}`);
    },
  };

  const db = {
    transaction: async (callback: (t: typeof tx) => Promise<unknown>) =>
      callback(tx),
  };

  return {
    db,
    drafts,
    statements: () => statements,
    clockReads: () => clockReads,
    lockCalls: () => lockCalls,
    sweeps: () => sweeps,
  };
}

/** A random-byte source that returns queued 16-byte IDs and a fixed 32-byte secret. */
function scriptedRandom(idBytes: Uint8Array[]) {
  const queue = [...idBytes];
  const calls: number[] = [];
  const fn = (n: number): Uint8Array => {
    calls.push(n);
    if (n === 16) {
      const next = queue.shift();
      if (!next) {
        throw new Error("scripted random ran out of ID bytes");
      }
      return next;
    }
    return new Uint8Array(n).fill(7);
  };
  return { fn, calls };
}

const ZEROS = new Uint8Array(16);
const ONES = new Uint8Array(16).fill(1);

/** A draft created `ageMs` before the fake clock. */
function draftAged(id: string, ageMs: number): FakeDraft {
  return {
    id,
    serverSecret: Buffer.alloc(32, 9),
    createdAt: new Date(CLOCK.getTime() - ageMs),
  };
}

/** Build `count` fresh drafts with distinct IDs, each one second old. */
function freshDrafts(count: number, prefix: string): FakeDraft[] {
  return Array.from({ length: count }, (_, i) =>
    draftAged(`${prefix}${String(i).padStart(6, "0")}`, 1_000),
  );
}

describe("createDraft", () => {
  let fake: ReturnType<typeof makeFakeDb>;

  function useFake(seed?: Parameters<typeof makeFakeDb>[0]) {
    fake = makeFakeDb(seed);
    vi.mocked(getDb).mockReturnValue(fake.db as never);
  }

  beforeEach(() => {
    vi.mocked(getDb).mockReset();
    useFake();
  });

  it("takes the advisory lock once, reads the clock once and sweeps once", async () => {
    await createDraft(scriptedRandom([ONES]).fn);

    expect(fake.lockCalls()).toBe(1);
    expect(fake.clockReads()).toBe(1);
    expect(fake.sweeps()).toBe(1);
  });

  it("takes the prepare lock before the clock read and sweeps before the cap count", async () => {
    await createDraft(scriptedRandom([ONES]).fn);

    const s = fake.statements();
    const lock = s.findIndex((t) => t.includes("pg_advisory_xact_lock"));
    const clock = s.findIndex((t) => t.includes("clock_timestamp()"));
    const sweep = s.findIndex((t) => t.includes("SKIP LOCKED"));
    const count = s.findIndex((t) => t.includes("count(*)"));
    expect(lock).toBe(0);
    expect(clock).toBeGreaterThan(lock);
    expect(sweep).toBeGreaterThan(clock);
    expect(count).toBeGreaterThan(sweep);
  });

  it("returns an ID in the letter-ID format, the clock time, and a 32-byte secret", async () => {
    const draft = await createDraft(scriptedRandom([ONES]).fn);

    expect(draft.letterId).toBe(encodeBase64url(ONES));
    expect(isLetterId(draft.letterId)).toBe(true);
    expect(draft.serverNow).toEqual(CLOCK);
    expect(draft.serverSecret).toHaveLength(32);
  });

  it("writes the draft with created_at set to the clock read", async () => {
    const draft = await createDraft(scriptedRandom([ONES]).fn);

    expect(fake.drafts).toHaveLength(1);
    expect(fake.drafts[0].id).toBe(draft.letterId);
    expect(fake.drafts[0].createdAt).toEqual(CLOCK);
    expect(Buffer.from(draft.serverSecret).equals(fake.drafts[0].serverSecret)).toBe(true);
  });

  describe("draft cap", () => {
    /** Run createDraft and return what it rejected with, or null on success. */
    async function rejection(): Promise<unknown> {
      return createDraft(scriptedRandom([ONES]).fn).then(
        () => null,
        (e: unknown) => e,
      );
    }

    function inserts(): string[] {
      return fake.statements().filter((s) => s.startsWith("INSERT INTO"));
    }

    it("accepts a new draft when DRAFT_CAP - 1 drafts exist, reaching DRAFT_CAP", async () => {
      useFake({ drafts: freshDrafts(DRAFT_CAP - 1, "fresh") });

      await expect(createDraft(scriptedRandom([ONES]).fn)).resolves.toMatchObject({
        letterId: encodeBase64url(ONES),
      });
      expect(fake.drafts).toHaveLength(DRAFT_CAP);
    });

    it("rejects with busy and inserts nothing when DRAFT_CAP drafts exist", async () => {
      useFake({ drafts: freshDrafts(DRAFT_CAP, "fresh") });

      const error = await rejection();
      expect(error).toBeInstanceOf(LetterStoreError);
      expect((error as LetterStoreError).check).toBe("busy");
      expect(inserts()).toHaveLength(0);
      expect(fake.drafts).toHaveLength(DRAFT_CAP);
    });

    it("rejects with busy when DRAFT_CAP + 1 drafts exist", async () => {
      useFake({ drafts: freshDrafts(DRAFT_CAP + 1, "fresh") });

      const error = await rejection();
      expect(error).toBeInstanceOf(LetterStoreError);
      expect((error as LetterStoreError).check).toBe("busy");
      expect(inserts()).toHaveLength(0);
      expect(fake.drafts).toHaveLength(DRAFT_CAP + 1);
    });
  });

  describe("expired drafts", () => {
    it("does not count drafts older than DRAFT_LIFETIME_MS toward the cap", async () => {
      const expired = Array.from({ length: 5 }, (_, i) =>
        draftAged(`expired${String(i).padStart(4, "0")}`, DRAFT_LIFETIME_MS + 1_000),
      );
      // DRAFT_CAP + 4 rows in total: full before cleanup, one below the cap after.
      useFake({ drafts: [...freshDrafts(DRAFT_CAP - 1, "fresh"), ...expired] });

      await expect(createDraft(scriptedRandom([ONES]).fn)).resolves.toBeDefined();
      expect(fake.drafts).toHaveLength(DRAFT_CAP);
    });

    it("deletes expired drafts and keeps fresh ones", async () => {
      const expiredId = "expiredaaaaaaaaaaaaaa";
      const freshId = "freshaaaaaaaaaaaaaaaa";
      useFake({
        drafts: [
          draftAged(expiredId, DRAFT_LIFETIME_MS + 1_000),
          draftAged(freshId, 1_000),
        ],
      });

      const draft = await createDraft(scriptedRandom([ONES]).fn);

      const ids = fake.drafts.map((d) => d.id);
      expect(ids).not.toContain(expiredId);
      expect(ids).toContain(freshId);
      expect(ids).toContain(draft.letterId);
      expect(ids).toHaveLength(2);
    });
  });

  describe("ID collisions", () => {
    it("retries with a new ID when the first one is already a draft", async () => {
      useFake({ drafts: [draftAged(encodeBase64url(ZEROS), 1_000)] });
      const random = scriptedRandom([ZEROS, ONES]);

      const draft = await createDraft(random.fn);

      expect(draft.letterId).toBe(encodeBase64url(ONES));
      expect(random.calls).toEqual([16, 16, 32]);
    });

    it("retries when the first ID is already a sealed letter", async () => {
      useFake({ taken: [encodeBase64url(ZEROS)] });
      const random = scriptedRandom([ZEROS, ONES]);

      const draft = await createDraft(random.fn);

      expect(draft.letterId).toBe(encodeBase64url(ONES));
      expect(random.calls).toEqual([16, 16, 32]);
    });

    it("throws a value-free error after PREPARE_ID_ATTEMPTS collisions and inserts nothing", async () => {
      useFake({ taken: [encodeBase64url(ZEROS)] });
      const random = scriptedRandom(Array.from({ length: PREPARE_ID_ATTEMPTS }, () => ZEROS));

      const error = await createDraft(random.fn).then(
        () => null,
        (e: unknown) => e,
      );

      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(LetterStoreError);
      expect((error as Error).message).toBe("The draft could not be created.");
      expect(random.calls.filter((n) => n === 16)).toHaveLength(PREPARE_ID_ATTEMPTS);
      expect(random.calls).not.toContain(32);
      expect(fake.drafts).toHaveLength(0);
    });
  });

  describe("draft table", () => {
    // The draft-table statements: the cleanup DELETE, the cap COUNT and the INSERT.
    const isDraftTableStatement = (s: string) =>
      s.startsWith("DELETE FROM") ||
      s.startsWith("INSERT INTO") ||
      s.includes("count(*)");

    it("writes only to letter_drafts", async () => {
      useFake();

      const draft = await createDraft(scriptedRandom([ONES]).fn);

      const writes = fake.statements().filter(isDraftTableStatement);
      expect(writes.length).toBeGreaterThan(0);
      for (const s of writes) {
        expect(s).toContain('"letter_drafts"');
      }
      expect(fake.drafts).toHaveLength(1);
      expect(fake.drafts[0].id).toBe(draft.letterId);
      expect(fake.drafts[0].createdAt).toEqual(CLOCK);
    });

    it("never names a demo_ table in any statement", async () => {
      useFake();

      await createDraft(scriptedRandom([ONES]).fn);

      for (const s of fake.statements()) {
        expect(s).not.toContain("demo_");
      }
    });
  });

  it("replaces driver errors with a value-free error", async () => {
    const failing = {
      transaction: async () => {
        throw new Error("connection to postgres://user:secret@host failed");
      },
    };
    vi.mocked(getDb).mockReturnValue(failing as never);

    const error = await createDraft(scriptedRandom([ONES]).fn).then(
      () => null,
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("The draft could not be created.");
    expect((error as Error).message).not.toContain("secret");
    expect((error as Error & { cause?: unknown }).cause).toBeUndefined();
  });

  it.each([
    ["plain", () => markedDriverError(), "23505"],
    ["wrapped in a cause", () => markedWrappedDriverError("53300"), "53300"],
  ])("keeps only the SQLSTATE of a %s driver error", async (_label, make, code) => {
    const driverError = make();
    vi.mocked(getDb).mockReturnValue({
      transaction: async () => {
        throw driverError;
      },
    } as never);

    const error = await createDraft(scriptedRandom([ONES]).fn).then(
      () => null,
      (e: unknown) => e,
    );

    expect(error).not.toBeInstanceOf(LetterStoreError);
    expectCodeOnly(error, code, "The draft could not be created.");
  });
});

describe("takeDraftShare", () => {
  const T0 = CLOCK.getTime();

  beforeEach(() => {
    resetDraftSharesForTests();
  });

  it("is a fixed 1% of the draft cap: 10 of 1,000, below the cap", () => {
    expect(DRAFT_CAP_PER_CLIENT).toBe(10);
    expect(DRAFT_CAP_PER_CLIENT).toBe(DRAFT_CAP / 100);
    expect(DRAFT_SHARE_BUCKET.windows).toEqual([
      { limit: DRAFT_CAP_PER_CLIENT, windowMs: DRAFT_LIFETIME_MS },
    ]);
  });

  it("refuses client A once its share is used; client B still has its share", () => {
    for (let i = 0; i < DRAFT_CAP_PER_CLIENT; i++) {
      expect(takeDraftShare("client-a", T0 + i)).toBe(true);
    }
    expect(takeDraftShare("client-a", T0 + DRAFT_CAP_PER_CLIENT)).toBe(false);
    expect(takeDraftShare("client-b", T0 + DRAFT_CAP_PER_CLIENT)).toBe(true);
  });

  it("frees the share once one draft lifetime has passed", () => {
    for (let i = 0; i < DRAFT_CAP_PER_CLIENT; i++) {
      takeDraftShare("client-a", T0);
    }
    expect(takeDraftShare("client-a", T0 + DRAFT_LIFETIME_MS - 1)).toBe(false);
    expect(takeDraftShare("client-a", T0 + DRAFT_LIFETIME_MS)).toBe(true);
  });

  it("does not replace the global cap: a client with share left still gets busy at DRAFT_CAP", async () => {
    vi.mocked(getDb).mockReturnValue(
      makeFakeDb({ drafts: freshDrafts(DRAFT_CAP, "fresh") }).db as never,
    );
    expect(takeDraftShare("client-b", T0)).toBe(true);
    const error = await createDraft(scriptedRandom([ONES]).fn).then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(LetterStoreError);
    expect((error as LetterStoreError).check).toBe("busy");
  });
});

describe("sweepExpiredDrafts", () => {
  /** Render every statement the sweep issues against a recording tx. */
  async function render(now: Date, exceptId?: string) {
    const seen: { sql: string; params: unknown[] }[] = [];
    const tx = {
      execute: async (query: unknown) => {
        const q = dialect.sqlToQuery(
          query as Parameters<typeof dialect.sqlToQuery>[0],
        );
        seen.push({ sql: q.sql.replace(/\s+/g, " ").trim(), params: q.params });
        return [];
      },
    };
    await sweepExpiredDrafts(tx as never, now, exceptId);
    return seen;
  }

  it("issues one DELETE on letter_drafts through a SKIP LOCKED subquery", async () => {
    const [only, ...rest] = await render(CLOCK);

    expect(rest).toHaveLength(0);
    expect(only.sql).toMatch(/^DELETE FROM "letter_drafts" WHERE .* IN \( SELECT /);
    expect(only.sql).toContain("FOR UPDATE SKIP LOCKED");
    expect(only.sql).not.toContain("demo_");
  });

  it("uses now - DRAFT_LIFETIME_MS as the cutoff", async () => {
    const [only] = await render(CLOCK);

    expect(only.params).toEqual([
      new Date(CLOCK.getTime() - DRAFT_LIFETIME_MS).toISOString(),
    ]);
  });

  it("leaves out the excepted ID when one is given", async () => {
    const [only] = await render(CLOCK, "keepmeaaaaaaaaaaaaaaaa");

    expect(only.sql).toContain("<>");
    expect(only.params).toEqual([
      new Date(CLOCK.getTime() - DRAFT_LIFETIME_MS).toISOString(),
      "keepmeaaaaaaaaaaaaaaaa",
    ]);
  });

  it("adds no ID filter when none is given", async () => {
    const [only] = await render(CLOCK);

    expect(only.sql).not.toContain("<>");
  });
});
