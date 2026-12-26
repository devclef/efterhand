// Unit tests for `storeRealLetter`, `findRealDraft` and `findRealLetter`, with no
// Postgres.
//
// `@/lib/db/client` is replaced so `getDb` returns a fake. Its `transaction`
// runs the callback against an in-memory `tx` and restores the rows when the
// callback throws, which is how the rollback tests check that a failed seal
// leaves the draft in place. The fake renders each Drizzle statement with the
// Postgres dialect and answers only the statements `real.ts` issues. It throws
// on any other SQL, so a new query cannot pass silently.
//
// Advisory-lock and `FOR UPDATE` semantics, and the database's own 3-month CHECK,
// are covered by the Postgres integration suite, not here.

import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDb } from "@/lib/db/client";
import {
  addCalendarMonthsUtc,
  canonicalize,
  encodeBase64url,
  envelopeHash,
  REAL_LOCK_MONTHS,
} from "@/lib/seal-format";
import { DRAFT_LIFETIME_MS } from "@/lib/letter-store/draft-rules";
import { LetterStoreError } from "@/lib/letter-store/errors";
import {
  expectCodeOnly,
  markedDriverError,
  markedWrappedDriverError,
} from "@/lib/letter-store/failure-log.test-data";
import {
  SHELF_NAME_CIPHERTEXT,
  SHELF_NAME_NONCE,
  SHELF_TOKEN,
  sealedEnvelope,
} from "@/lib/letter-store/shelf.test-data";
import { shelfHash } from "@/lib/letter-store/shelf";

import {
  SEALED_AT_TOLERANCE_MINUTES,
  SEALED_AT_TOLERANCE_MS,
  findRealDraft,
  findRealLetter,
  storeRealLetter,
} from "./real";

vi.mock("@/lib/db/client", () => ({
  getDb: vi.fn(),
}));

/** `err` with its `code` set to `code`. */
function withCode(err: Error, code: string): Error {
  (err as Error & { code?: string }).code = code;
  return err;
}

/** The database clock the fake returns from `clock_timestamp()`. */
const CLOCK = new Date("2026-11-01T21:00:00.000Z");

/** The earliest opening that the 3-calendar-month rule accepts at CLOCK. */
const EARLIEST = new Date(
  addCalendarMonthsUtc(CLOCK.getTime(), REAL_LOCK_MONTHS),
);

/** A valid 22-character letter ID (16 bytes of 0x01). */
const ID = encodeBase64url(new Uint8Array(16).fill(1));

/** Envelope fields other than the timestamps; the timestamps vary per test. */
const BASE_ENVELOPE = {
  formatVersion: 3,
  letterId: ID,
  opensAt: EARLIEST.toISOString(),
  payloadCiphertext: "REREREREREREREREREREREREREREREREREREREREREQ",
  payloadNonce: "MzMzMzMzMzMzMzMz",
  sealedAt: CLOCK.toISOString(),
  wrappedDeks: [
    {
      factor: "backup",
      nonce: "ERERERERERERERER",
      wrappedKey:
        "IiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIi",
    },
  ],
  wax: "red",
} as const;

/** A real-letter envelope sealed at `sealedAt` and opening at `opensAt`. */
function realEnvelope(opensAt: Date, sealedAt: Date = CLOCK) {
  return {
    ...BASE_ENVELOPE,
    sealedAt: sealedAt.toISOString(),
    opensAt: opensAt.toISOString(),
  };
}

/** The standard valid real letter: sealed at the clock, opening at the earliest allowed time. */
const VALID_ENVELOPE = realEnvelope(EARLIEST);

interface DraftRow {
  id: string;
  serverSecret: Buffer;
  createdAt: Date;
}

interface LetterFakeRow {
  id: string;
  envelope: string;
  envelopeHash: string;
  sealedAt: Date;
  opensAt: Date;
  serverSecret: Buffer;
  /** Absent on seeded rows; set by the fake insert. */
  wax?: string;
}

interface ShelfFakeRow {
  letterId: string;
  shelfHash: Buffer;
  nameNonce: Buffer;
  nameCiphertext: Buffer;
}

interface FakeOptions {
  drafts?: DraftRow[];
  letters?: LetterFakeRow[];
  /** Make the insert fail with a Postgres unique violation (SQLSTATE 23505). */
  uniqueViolationOnInsert?: boolean;
  /** Make the insert fail with a driver error that carries a secret-looking value. */
  driverErrorOnInsert?: boolean;
  /** Make the letter_shelf insert fail with a driver error. */
  driverErrorOnShelfInsert?: boolean;
}

const dialect = new PgDialect();

/** A draft row for `id` created `ageMs` before the fake clock. */
function draftAged(id: string, ageMs: number): DraftRow {
  return {
    id,
    serverSecret: Buffer.alloc(32, 9),
    createdAt: new Date(CLOCK.getTime() - ageMs),
  };
}

/** Build the fake database. `statements` records every rendered statement. */
function makeFakeDb(seed: FakeOptions = {}) {
  let state = {
    drafts: (seed.drafts ?? []).map((d) => ({ ...d })),
    letters: (seed.letters ?? []).map((l) => ({ ...l })),
    shelf: [] as ShelfFakeRow[],
  };
  const statements: string[] = [];
  const sweeps: string[] = [];
  let lockCalls = 0;
  let clockReads = 0;

  const exec = async (query: unknown): Promise<unknown[]> => {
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
      sweeps.push(text);
      const cutoff = new Date(params[0] as string);
      const exceptId = params[1] as string | undefined;
      state = {
        ...state,
        drafts: state.drafts.filter(
          (d) => d.createdAt.getTime() >= cutoff.getTime() || d.id === exceptId,
        ),
      };
      return [];
    }
    if (text.startsWith("SELECT 1 AS present")) {
      const id = params[0] as string;
      const present = state.letters.some((l) => l.id === id);
      return present ? [{ present: 1 }] : [];
    }
    if (text.includes("FOR UPDATE")) {
      const id = params[0] as string;
      return state.drafts
        .filter((d) => d.id === id)
        .map((d) => ({ server_secret: d.serverSecret, created_at: d.createdAt }));
    }
    if (text.startsWith('DELETE FROM "letter_drafts"')) {
      const id = params[0] as string;
      state = { ...state, drafts: state.drafts.filter((d) => d.id !== id) };
      return [];
    }
    if (text.startsWith('INSERT INTO "letter_shelf"')) {
      if (seed.driverErrorOnShelfInsert) {
        throw withCode(markedDriverError(), "23514");
      }
      const [letterId, hash, nameNonce, nameCiphertext] = params as [
        string,
        Buffer,
        Buffer,
        Buffer,
      ];
      state = {
        ...state,
        shelf: [...state.shelf, { letterId, shelfHash: hash, nameNonce, nameCiphertext }],
      };
      return [];
    }
    if (text.startsWith('INSERT INTO "letters"')) {
      if (seed.driverErrorOnInsert) {
        throw new Error("driver detail: postgres://user:secret@host");
      }
      if (seed.uniqueViolationOnInsert) {
        throw Object.assign(new Error("duplicate key"), { code: "23505" });
      }
      const [id, envelope, envelopeHashValue, sealedAt, opensAt, serverSecret, wax] =
        params as [string, string, string, string, string, Buffer, string];
      if (state.letters.some((l) => l.id === id)) {
        throw Object.assign(new Error("duplicate key"), { code: "23505" });
      }
      state = {
        ...state,
        letters: [
          ...state.letters,
          {
            id,
            envelope,
            envelopeHash: envelopeHashValue,
            sealedAt: new Date(sealedAt),
            opensAt: new Date(opensAt),
            serverSecret,
            wax,
          },
        ],
      };
      return [];
    }
    if (text.includes('FROM "letter_drafts"')) {
      const id = params[0] as string;
      return state.drafts
        .filter((d) => d.id === id)
        .map((d) => ({
          id: d.id,
          server_secret: d.serverSecret,
          created_at: d.createdAt,
        }));
    }
    if (text.includes('FROM "letters"')) {
      const id = params[0] as string;
      return state.letters
        .filter((l) => l.id === id)
        .map((l) => ({
          id: l.id,
          envelope: l.envelope,
          envelope_hash: l.envelopeHash,
          sealed_at: l.sealedAt,
          opens_at: l.opensAt,
          server_secret: l.serverSecret,
        }));
    }
    throw new Error(`fake database received unexpected SQL: ${text}`);
  };

  const tx = { execute: exec };

  const db = {
    execute: exec,
    transaction: async (callback: (t: typeof tx) => Promise<unknown>) => {
      const snapshot = state;
      try {
        return await callback(tx);
      } catch (error) {
        state = snapshot;
        throw error;
      }
    },
  };

  return {
    db,
    drafts: () => state.drafts,
    letters: () => state.letters,
    shelf: () => state.shelf,
    statements: () => statements,
    lockCalls: () => lockCalls,
    clockReads: () => clockReads,
    sweeps: () => sweeps,
  };
}

/** Build the store arguments for an envelope, with its real hash unless overridden. */
async function submit(envelope: unknown, hash?: string) {
  return {
    envelope,
    envelopeHash: hash ?? (await envelopeHash(envelope)),
  };
}

/** Run `storeRealLetter` and return the error it throws, or null. */
async function errorFrom(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => null,
    (e: unknown) => e,
  );
}

describe("storeRealLetter", () => {
  let fake: ReturnType<typeof makeFakeDb>;

  function useFake(seed?: FakeOptions) {
    fake = makeFakeDb(seed);
    vi.mocked(getDb).mockReturnValue(fake.db as never);
  }

  /** Assert a timestamp rejection stores nothing and leaves the draft intact. */
  async function expectEnvelopeRejection(
    envelope: ReturnType<typeof realEnvelope>,
  ): Promise<void> {
    const error = await errorFrom(storeRealLetter(await submit(envelope)));

    expect(error).toBeInstanceOf(LetterStoreError);
    expect((error as LetterStoreError).check).toBe("envelope");
    expect(fake.letters()).toHaveLength(0);
    expect(fake.drafts()).toHaveLength(1);
    expect(
      fake
        .statements()
        .some(
          (s) =>
            s.startsWith("INSERT") ||
            (s.startsWith("DELETE") && !s.includes("SKIP LOCKED")),
        ),
    ).toBe(false);
  }

  beforeEach(() => {
    vi.mocked(getDb).mockReset();
    useFake({ drafts: [draftAged(ID, 1_000)] });
  });

  it("stores the letter in letters and deletes its draft", async () => {
    const result = await storeRealLetter(await submit(VALID_ENVELOPE));

    expect(result.letterId).toBe(ID);
    expect(fake.letters()).toHaveLength(1);
    expect(fake.letters()[0].id).toBe(ID);
    expect(fake.drafts()).toHaveLength(0);
    expect(fake.clockReads()).toBe(1);
  });

  it("takes no global advisory lock", async () => {
    await storeRealLetter(await submit(VALID_ENVELOPE));

    expect(fake.lockCalls()).toBe(0);
    for (const s of fake.statements()) {
      expect(s).not.toContain("pg_advisory");
    }
  });

  it("reads the clock, then sweeps once, then locks the draft row", async () => {
    await storeRealLetter(await submit(VALID_ENVELOPE));

    const s = fake.statements();
    const clock = s.findIndex((t) => t.includes("clock_timestamp()"));
    const sweep = s.findIndex((t) => t.includes("SKIP LOCKED"));
    const rowLock = s.findIndex(
      (t) => t.startsWith("SELECT") && t.includes("FOR UPDATE"),
    );
    expect(clock).toBe(0);
    expect(fake.sweeps()).toHaveLength(1);
    expect(sweep).toBeGreaterThan(clock);
    expect(rowLock).toBeGreaterThan(sweep);
  });

  it("sweeps other expired drafts but never the draft being sealed", async () => {
    useFake({
      drafts: [
        draftAged(ID, 1_000),
        draftAged("otherexpiredaaaaaaaaaa", DRAFT_LIFETIME_MS + 1_000),
        draftAged("otherfreshaaaaaaaaaaaa", 1_000),
      ],
    });

    await storeRealLetter(await submit(VALID_ENVELOPE));

    expect(fake.drafts().map((d) => d.id)).toEqual(["otherfreshaaaaaaaaaaaa"]);
    expect(fake.letters()).toHaveLength(1);
  });

  it("stores the canonical envelope with its real hash", async () => {
    const submitted = await submit(VALID_ENVELOPE);
    await storeRealLetter(submitted);

    expect(fake.letters()[0].envelope).toBe(canonicalize(VALID_ENVELOPE));
    expect(fake.letters()[0].envelopeHash).toBe(submitted.envelopeHash);
  });

  it("accepts an in-tolerance header and uses the database clock for sealed_at and opensAt", async () => {
    // EARLIEST is three calendar months after CLOCK. It is one millisecond
    // short of that from the header's point of view, so accepting it proves the
    // lock is checked against the database clock.
    const envelope = realEnvelope(
      EARLIEST,
      new Date(CLOCK.getTime() - SEALED_AT_TOLERANCE_MS / 5),
    );
    const result = await storeRealLetter(await submit(envelope));

    expect(result.sealedAt).toEqual(CLOCK);
    expect(fake.letters()).toHaveLength(1);
    expect(fake.letters()[0].sealedAt).toEqual(CLOCK);
    expect(fake.drafts()).toHaveLength(0);
    expect(result.opensAt).toEqual(EARLIEST);
  });

  it("names the sealedAt tolerance in minutes: five minutes", () => {
    expect(SEALED_AT_TOLERANCE_MINUTES).toBe(5);
    expect(SEALED_AT_TOLERANCE_MS).toBe(SEALED_AT_TOLERANCE_MINUTES * 60_000);
  });

  it.each([
    ["backdated", -SEALED_AT_TOLERANCE_MS - 1],
    ["future-dated", SEALED_AT_TOLERANCE_MS + 1],
  ])(
    "rejects a %s header outside the tolerance, stores nothing and keeps the draft",
    async (_label, offsetMs) => {
      const envelope = realEnvelope(
        EARLIEST,
        new Date(CLOCK.getTime() + offsetMs),
      );

      await expectEnvelopeRejection(envelope);
    },
  );

  it.each([
    ["lower", -SEALED_AT_TOLERANCE_MS],
    ["upper", SEALED_AT_TOLERANCE_MS],
  ])(
    "accepts a header at the exact %s tolerance boundary",
    async (_label, offsetMs) => {
      const envelope = realEnvelope(
        EARLIEST,
        new Date(CLOCK.getTime() + offsetMs),
      );
      const result = await storeRealLetter(await submit(envelope));

      expect(result.sealedAt).toEqual(CLOCK);
      expect(fake.letters()).toHaveLength(1);
      expect(fake.letters()[0].sealedAt).toEqual(CLOCK);
      expect(fake.drafts()).toHaveLength(0);
    },
  );

  it("rejects sealedAt after opensAt, stores nothing and keeps the draft", async () => {
    // Both times are inside the tolerance, so only the ordering check can
    // reject this envelope. The early opensAt does not matter: ordering is
    // checked before the three-month lock.
    const opensAt = new Date(CLOCK.getTime() + 60_000);
    const envelope = realEnvelope(
      opensAt,
      new Date(opensAt.getTime() + 1),
    );

    await expectEnvelopeRejection(envelope);
  });

  it("accepts opens_at exactly three calendar months after the clock", async () => {
    await expect(storeRealLetter(await submit(VALID_ENVELOPE))).resolves.toMatchObject({
      opensAt: EARLIEST,
    });
  });

  it("rejects opens_at one millisecond before three calendar months, and keeps the draft", async () => {
    const early = realEnvelope(new Date(EARLIEST.getTime() - 1));

    const error = await errorFrom(storeRealLetter(await submit(early)));

    expect(error).toBeInstanceOf(LetterStoreError);
    expect((error as LetterStoreError).check).toBe("opens_at_too_early");
    expect(fake.letters()).toHaveLength(0);
    expect(fake.drafts()).toHaveLength(1);
  });

  it.each([
    ["30 seconds", CLOCK.getTime() + 30_000],
    ["three calendar months minus 1 second", EARLIEST.getTime() - 1_000],
  ])("rejects opens_at %s after the database clock, and keeps the draft", async (_label, opensAtMs) => {
    const early = realEnvelope(new Date(opensAtMs));

    const error = await errorFrom(storeRealLetter(await submit(early)));

    expect(error).toBeInstanceOf(LetterStoreError);
    expect((error as LetterStoreError).check).toBe("opens_at_too_early");
    expect(fake.letters()).toHaveLength(0);
    expect(fake.drafts()).toHaveLength(1);
  });

  it("rejects an envelope that does not parse, before any database access", async () => {
    const error = await errorFrom(
      storeRealLetter({ envelope: { formatVersion: 99 }, envelopeHash: "0".repeat(64) }),
    );

    expect((error as LetterStoreError).check).toBe("envelope");
    expect(fake.statements()).toHaveLength(0);
  });

  it("rejects a hash that does not match the envelope, before any database access", async () => {
    const error = await errorFrom(
      storeRealLetter(await submit(VALID_ENVELOPE, "0".repeat(64))),
    );

    expect((error as LetterStoreError).check).toBe("hash_mismatch");
    expect(fake.statements()).toHaveLength(0);
    expect(fake.letters()).toHaveLength(0);
  });

  it("rejects with draft_not_found when no draft exists, and stores nothing", async () => {
    useFake({ drafts: [] });

    const error = await errorFrom(storeRealLetter(await submit(VALID_ENVELOPE)));

    expect((error as LetterStoreError).check).toBe("draft_not_found");
    expect(fake.letters()).toHaveLength(0);
  });

  it("rejects an expired draft with draft_not_found and keeps it", async () => {
    useFake({ drafts: [draftAged(ID, DRAFT_LIFETIME_MS + 1_000)] });

    const error = await errorFrom(storeRealLetter(await submit(VALID_ENVELOPE)));

    expect((error as LetterStoreError).check).toBe("draft_not_found");
    expect(fake.letters()).toHaveLength(0);
    expect(fake.drafts()).toHaveLength(1);
  });

  it("rejects with duplicate_id when a real letter already has the ID", async () => {
    useFake({
      drafts: [draftAged(ID, 1_000)],
      letters: [
        {
          id: ID,
          envelope: "{}",
          envelopeHash: "0".repeat(64),
          sealedAt: CLOCK,
          opensAt: EARLIEST,
          serverSecret: Buffer.alloc(32, 1),
        },
      ],
    });

    const error = await errorFrom(storeRealLetter(await submit(VALID_ENVELOPE)));

    expect((error as LetterStoreError).check).toBe("duplicate_id");
    expect(fake.letters()).toHaveLength(1);
    expect(fake.drafts()).toHaveLength(1);
  });

  it("checks the ID against letters only, never a demo table", async () => {
    await storeRealLetter(await submit(VALID_ENVELOPE));

    const idChecks = fake
      .statements()
      .filter((s) => s.startsWith("SELECT 1 AS present"));
    expect(idChecks).toHaveLength(1);
    expect(idChecks[0]).toContain('"letters"');
    expect(idChecks[0]).not.toContain("demo_");
  });

  it("maps a unique violation on insert to duplicate_id and keeps the draft", async () => {
    useFake({ drafts: [draftAged(ID, 1_000)], uniqueViolationOnInsert: true });

    const error = await errorFrom(storeRealLetter(await submit(VALID_ENVELOPE)));

    expect((error as LetterStoreError).check).toBe("duplicate_id");
    expect(fake.drafts()).toHaveLength(1);
  });

  it("replaces a driver error with a value-free error, never chained, and keeps the draft", async () => {
    useFake({ drafts: [draftAged(ID, 1_000)], driverErrorOnInsert: true });

    const error = await errorFrom(storeRealLetter(await submit(VALID_ENVELOPE)));

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(LetterStoreError);
    expect((error as Error).message).toBe("The letter could not be stored.");
    expect((error as Error).message).not.toContain("secret");
    expect((error as Error & { cause?: unknown }).cause).toBeUndefined();
    expect(fake.drafts()).toHaveLength(1);
  });

  it.each([
    ["plain", () => withCode(markedDriverError(), "40001"), "40001"],
    ["wrapped in a cause", () => markedWrappedDriverError("40P01"), "40P01"],
  ])("keeps only the SQLSTATE of a %s driver error", async (_label, make, code) => {
    const driverError = make();
    vi.mocked(getDb).mockReturnValue({
      transaction: async () => {
        throw driverError;
      },
    } as never);

    const error = await errorFrom(storeRealLetter(await submit(VALID_ENVELOPE)));

    expect(error).not.toBeInstanceOf(LetterStoreError);
    expectCodeOnly(error, code, "The letter could not be stored.");
  });

  describe("wax and shelf", () => {
    /** A synthetic envelope of the given format, sealed at the clock. */
    function envelopeOf(
      formatVersion: 1 | 2 | 3,
      factors: "backup" | "passkey" | "both",
      wax?: string,
    ) {
      return sealedEnvelope({
        letterId: ID,
        sealedAt: CLOCK.toISOString(),
        opensAt: EARLIEST.toISOString(),
        formatVersion,
        factors,
        wax,
      });
    }

    const SHELF = {
      token: SHELF_TOKEN,
      nameNonce: SHELF_NAME_NONCE,
      nameCiphertext: SHELF_NAME_CIPHERTEXT,
    };

    it("stores the header wax of a format 3 letter", async () => {
      await storeRealLetter(await submit(envelopeOf(3, "backup", "ochre")));
      expect(fake.letters()[0].wax).toBe("ochre");
      expect(fake.shelf()).toHaveLength(0);
    });

    it.each([1, 2] as const)(
      "refuses a format %i letter with envelope, before any database access",
      async (v) => {
        for (const factors of ["backup", "passkey", "both"] as const) {
          const error = await errorFrom(
            storeRealLetter(await submit(envelopeOf(v, factors))),
          );
          expect(error).toBeInstanceOf(LetterStoreError);
          expect((error as LetterStoreError).check).toBe("envelope");
        }
        expect(fake.statements()).toHaveLength(0);
        expect(fake.letters()).toHaveLength(0);
        expect(fake.drafts()).toHaveLength(1);
      },
    );

    it.each([1, 2] as const)(
      "refuses a format %i letter with a shelf as envelope, not shelf",
      async (v) => {
        const error = await errorFrom(
          storeRealLetter({ ...(await submit(envelopeOf(v, "both"))), shelf: SHELF }),
        );
        expect((error as LetterStoreError).check).toBe("envelope");
        expect(fake.statements()).toHaveLength(0);
      },
    );

    it("stores the shelf row with the token's SHA-256, never the token", async () => {
      const envelope = envelopeOf(3, "both", "green");
      await storeRealLetter({ ...(await submit(envelope)), shelf: SHELF });

      expect(fake.letters()).toHaveLength(1);
      expect(fake.drafts()).toHaveLength(0);
      expect(fake.shelf()).toEqual([
        {
          letterId: ID,
          shelfHash: shelfHash(SHELF_TOKEN),
          nameNonce: Buffer.from(SHELF_NAME_NONCE),
          nameCiphertext: Buffer.from(SHELF_NAME_CIPHERTEXT),
        },
      ]);
      expect(fake.shelf()[0].shelfHash.equals(Buffer.from(SHELF_TOKEN))).toBe(false);
      const order = fake
        .statements()
        .filter((st) => st.startsWith("INSERT"))
        .map((st) => st.split("(")[0].trim());
      expect(order).toEqual(['INSERT INTO "letters"', 'INSERT INTO "letter_shelf"']);
    });

    it("stores neither the letter nor the shelf row when the shelf insert fails", async () => {
      useFake({ drafts: [draftAged(ID, 1_000)], driverErrorOnShelfInsert: true });
      const envelope = envelopeOf(3, "passkey");

      const error = await errorFrom(
        storeRealLetter({ ...(await submit(envelope)), shelf: SHELF }),
      );

      expect(error).not.toBeInstanceOf(LetterStoreError);
      expectCodeOnly(error, "23514", "The letter could not be stored.");
      expect(fake.letters()).toHaveLength(0);
      expect(fake.shelf()).toHaveLength(0);
      expect(fake.drafts()).toHaveLength(1);
    });

    it.each([["format 3 with the backup key only", 3, "backup"]] as const)(
      "refuses a shelf on %s before any database access",
      async (_label, v, factors) => {
        const error = await errorFrom(
          storeRealLetter({ ...(await submit(envelopeOf(v, factors))), shelf: SHELF }),
        );
        expect(error).toBeInstanceOf(LetterStoreError);
        expect((error as LetterStoreError).check).toBe("shelf");
        expect(fake.statements()).toHaveLength(0);
        expect(fake.drafts()).toHaveLength(1);
      },
    );
  });

  it("never writes to a demo table", async () => {
    await storeRealLetter(await submit(VALID_ENVELOPE));

    const writes = fake
      .statements()
      .filter((s) => s.startsWith("INSERT") || s.startsWith("DELETE"));
    expect(writes.length).toBeGreaterThan(0);
    for (const s of writes) {
      expect(s).not.toContain("demo_");
    }
  });
});

describe("findRealDraft", () => {
  beforeEach(() => {
    vi.mocked(getDb).mockReset();
  });

  it("returns null when no draft has the ID", async () => {
    const fake = makeFakeDb({});
    vi.mocked(getDb).mockReturnValue(fake.db as never);

    await expect(findRealDraft(ID)).resolves.toBeNull();
  });

  it("returns the draft row with its secret and creation time", async () => {
    const fake = makeFakeDb({ drafts: [draftAged(ID, 1_000)] });
    vi.mocked(getDb).mockReturnValue(fake.db as never);

    const row = await findRealDraft(ID);

    expect(row).not.toBeNull();
    expect(row?.id).toBe(ID);
    expect(row?.createdAt).toEqual(new Date(CLOCK.getTime() - 1_000));
    expect(Buffer.isBuffer(row?.serverSecret)).toBe(true);
    expect(row?.serverSecret).toHaveLength(32);
  });

  it("replaces a driver error with a value-free error", async () => {
    vi.mocked(getDb).mockReturnValue({
      execute: async () => {
        throw new Error("connection to postgres://user:secret@host failed");
      },
    } as never);

    const error = await errorFrom(findRealDraft(ID));

    expect((error as Error).message).toBe("The draft could not be read.");
    expect((error as Error).message).not.toContain("secret");
  });
});

describe("findRealLetter", () => {
  beforeEach(() => {
    vi.mocked(getDb).mockReset();
  });

  it("returns null when no real letter has the ID", async () => {
    const fake = makeFakeDb({});
    vi.mocked(getDb).mockReturnValue(fake.db as never);

    await expect(findRealLetter(ID)).resolves.toBeNull();
  });

  it("returns the stored letter with its timestamps and secret", async () => {
    const fake = makeFakeDb({
      letters: [
        {
          id: ID,
          envelope: canonicalize(VALID_ENVELOPE),
          envelopeHash: "a".repeat(64),
          sealedAt: CLOCK,
          opensAt: EARLIEST,
          serverSecret: Buffer.alloc(32, 2),
        },
      ],
    });
    vi.mocked(getDb).mockReturnValue(fake.db as never);

    const row = await findRealLetter(ID);

    expect(row).toMatchObject({
      id: ID,
      envelope: canonicalize(VALID_ENVELOPE),
      envelopeHash: "a".repeat(64),
      sealedAt: CLOCK,
      opensAt: EARLIEST,
    });
    expect(row?.serverSecret).toHaveLength(32);
  });

  it("replaces a driver error with a value-free error", async () => {
    vi.mocked(getDb).mockReturnValue({
      execute: async () => {
        throw new Error("connection to postgres://user:secret@host failed");
      },
    } as never);

    const error = await errorFrom(findRealLetter(ID));

    expect((error as Error).message).toBe("The letter could not be read.");
    expect((error as Error).message).not.toContain("secret");
  });
});
