// Unit tests for the shelf lookup: the `{ token }` body schema, the row
// encoding, the SQL the query builds, and the shelf rate-limit bucket.

import { drizzle } from "drizzle-orm/postgres-js";
import { describe, expect, it } from "vitest";

import { encodeBase64url } from "@/lib/seal-format";
import { SHELF_TOKEN } from "@/lib/letter-store/shelf.test-data";
import {
  OPENINGS_CLIENT_BUCKET,
  PREPARE_BUCKET,
  REAL_SEAL_BUCKET,
  SHELF_BUCKET,
  createLimiter,
} from "@/lib/letter-store/rate-limit";
import { shelfHash } from "@/lib/letter-store/shelf";

import {
  SHELF_LIST_LIMIT,
  listShelfLetters,
  shelfListBodySchema,
  shelfLettersQuery,
  toShelfLetter,
} from "./shelf-list";

const TOKEN = encodeBase64url(SHELF_TOKEN);

describe("shelfListBodySchema", () => {
  it("decodes a valid token to its exact 32 bytes", () => {
    const result = shelfListBodySchema.safeParse({ token: TOKEN });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.token).toEqual(SHELF_TOKEN);
    expect(Object.keys(result.data)).toEqual(["token"]);
  });

  it.each([31, 33, 0, 64])("refuses a token of %i bytes", (bytes) => {
    const token = encodeBase64url(new Uint8Array(bytes).fill(1));
    expect(shelfListBodySchema.safeParse({ token }).success).toBe(false);
  });

  it("refuses a padded token", () => {
    expect(shelfListBodySchema.safeParse({ token: `${TOKEN}=` }).success).toBe(
      false,
    );
  });

  it("refuses standard base64 characters", () => {
    const token = Buffer.from(new Uint8Array(32).fill(0xff)).toString("base64");
    expect(token).toMatch(/[+/]/);
    expect(shelfListBodySchema.safeParse({ token }).success).toBe(false);
  });

  it("refuses non-zero trailing bits", () => {
    // The last character of 32 bytes carries 4 bits and 2 padding bits.
    const last = TOKEN.at(-1)!;
    const alphabet =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const bumped = alphabet[alphabet.indexOf(last) + 1];
    const token = TOKEN.slice(0, -1) + bumped;
    expect(shelfListBodySchema.safeParse({ token }).success).toBe(false);
  });

  it("refuses extra keys", () => {
    expect(
      shelfListBodySchema.safeParse({ token: TOKEN, nameNonce: "AAAA" })
        .success,
    ).toBe(false);
  });

  it.each([
    ["a number", 7],
    ["null", null],
    ["an array", [TOKEN]],
    ["bytes", Array.from(SHELF_TOKEN)],
  ])("refuses a token that is %s", (_label, token) => {
    expect(shelfListBodySchema.safeParse({ token }).success).toBe(false);
  });

  it("refuses a missing token and a non-object body", () => {
    expect(shelfListBodySchema.safeParse({}).success).toBe(false);
    expect(shelfListBodySchema.safeParse(TOKEN).success).toBe(false);
    expect(shelfListBodySchema.safeParse(null).success).toBe(false);
  });

  it("never echoes the submitted token in an issue", () => {
    const token = encodeBase64url(new Uint8Array(31).fill(9));
    const result = shelfListBodySchema.safeParse({ token });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(JSON.stringify(result.error.issues)).not.toContain(token);
  });
});

const ROW = {
  letterId: encodeBase64url(new Uint8Array(16).fill(3)),
  sealedAt: new Date("2026-12-24T15:00:00.123Z"),
  opensAt: new Date("2027-03-24T23:00:00.000Z"),
  wax: "ochre",
  envelopeHash: "ab".repeat(32),
  nameNonce: new Uint8Array(12).fill(5),
  nameCiphertext: new Uint8Array(272).fill(6),
};

describe("toShelfLetter", () => {
  it("returns exactly the shelf keys", () => {
    expect(Object.keys(toShelfLetter(ROW)).sort()).toEqual(
      [
        "envelopeHash",
        "letterId",
        "nameCiphertext",
        "nameNonce",
        "opensAt",
        "sealedAt",
        "wax",
      ].sort(),
    );
  });

  it("encodes bytes as unpadded base64url and times as ISO UTC", () => {
    const letter = toShelfLetter(ROW);
    expect(letter).toEqual({
      letterId: ROW.letterId,
      sealedAt: "2026-12-24T15:00:00.123Z",
      opensAt: "2027-03-24T23:00:00.000Z",
      wax: "ochre",
      envelopeHash: ROW.envelopeHash,
      nameNonce: encodeBase64url(ROW.nameNonce),
      nameCiphertext: encodeBase64url(ROW.nameCiphertext),
    });
    expect(letter.nameNonce).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(letter.nameCiphertext).toMatch(/^[A-Za-z0-9_-]{363}$/);
  });
});

// A row as postgres-js returns it for the shelf select: `timestamptz` as Date
// (milliseconds kept from the stored `clock_timestamp()`), `bytea` as Buffer
// (the schema's custom type), `text` as string. Field order follows the select.
const DRIVER_ROW = {
  letterId: "AAECAwQFBgcICQoLDA0ODw",
  sealedAt: new Date("2026-12-24T17:41:07.358Z"),
  opensAt: new Date("2027-03-25T00:00:00.000Z"),
  wax: "red",
  envelopeHash: "0f".repeat(32),
  nameNonce: Buffer.from(new Uint8Array(12).map((_, i) => i)),
  nameCiphertext: Buffer.from(new Uint8Array(272).map((_, i) => i & 0xff)),
};

const SHELF_KEYS = [
  "letterId",
  "sealedAt",
  "opensAt",
  "wax",
  "envelopeHash",
  "nameNonce",
  "nameCiphertext",
];

describe("toShelfLetter on a driver-shaped row", () => {
  it("returns exactly the seven shelf keys, in order", () => {
    expect(Object.keys(toShelfLetter(DRIVER_ROW))).toEqual(SHELF_KEYS);
  });

  it("reports the stored times as the seal response does", () => {
    const letter = toShelfLetter(DRIVER_ROW);
    // The seal route answers with `stored.sealedAt.toISOString()`; the shelf
    // must give the same string for the same stored instant, milliseconds kept.
    expect(letter.sealedAt).toBe("2026-12-24T17:41:07.358Z");
    expect(letter.sealedAt).toBe(DRIVER_ROW.sealedAt.toISOString());
    expect(letter.opensAt).toBe("2027-03-25T00:00:00.000Z");
    expect(new Date(letter.sealedAt).getTime()).toBe(
      DRIVER_ROW.sealedAt.getTime(),
    );
  });

  it("encodes Buffer columns as unpadded base64url and keeps strings as stored", () => {
    const letter = toShelfLetter(DRIVER_ROW);
    expect(letter).toEqual({
      letterId: "AAECAwQFBgcICQoLDA0ODw",
      sealedAt: "2026-12-24T17:41:07.358Z",
      opensAt: "2027-03-25T00:00:00.000Z",
      wax: "red",
      envelopeHash: "0f".repeat(32),
      nameNonce: "AAECAwQFBgcICQoL",
      nameCiphertext: DRIVER_ROW.nameCiphertext.toString("base64url"),
    });
    expect(letter.nameCiphertext).toMatch(/^[A-Za-z0-9_-]{363}$/);
    expect(JSON.parse(JSON.stringify(letter))).toEqual(letter);
  });
});

describe("listShelfLetters row order", () => {
  it("keeps the query's order for tied sealing times", async () => {
    const tied = new Date("2026-12-24T17:41:07.358Z");
    const rows = [
      { ...DRIVER_ROW, letterId: "zzzzzzzzzzzzzzzzzzzzzw", sealedAt: tied },
      { ...DRIVER_ROW, letterId: "AAAAAAAAAAAAAAAAAAAAAA", sealedAt: tied },
    ];
    const chain: Record<string, unknown> = {};
    for (const step of ["from", "innerJoin", "where", "orderBy", "limit"]) {
      chain[step] = () => chain;
    }
    chain.then = (resolve: (value: unknown) => void) => resolve(rows);
    const db = drizzle.mock();
    Object.defineProperty(db, "select", { value: () => chain });
    const listed = await listShelfLetters(db, SHELF_TOKEN);
    expect(listed.map((l) => l.letterId)).toEqual([
      "zzzzzzzzzzzzzzzzzzzzzw",
      "AAAAAAAAAAAAAAAAAAAAAA",
    ]);
    expect(listed.map((l) => Object.keys(l))).toEqual([SHELF_KEYS, SHELF_KEYS]);
  });
});

describe("shelfLettersQuery", () => {
  const db = drizzle.mock();
  const hash = shelfHash(SHELF_TOKEN);
  const { sql, params } = shelfLettersQuery(db, hash).toSQL();

  it("caps the list at 500", () => {
    expect(SHELF_LIST_LIMIT).toBe(500);
    expect(params).toContain(500);
    expect(sql).toMatch(/limit \$\d+$/i);
  });

  it("binds only the token hash, never the token", () => {
    expect(params).toEqual([hash, SHELF_LIST_LIMIT]);
    expect(params).not.toContainEqual(SHELF_TOKEN);
    expect(sql).not.toContain(TOKEN);
    expect(sql).toMatch(/where "letter_shelf"\."shelf_hash" = \$1/);
  });

  it("joins letter_shelf to letters, newest sealed first, ID as tiebreak", () => {
    expect(sql).toMatch(
      /from "letter_shelf" inner join "letters" on "letter_shelf"\."letter_id" = "letters"\."id"/,
    );
    expect(sql).toMatch(
      /order by "letters"\."sealed_at" desc, "letters"\."id" desc/,
    );
  });

  it("never selects the envelope, the server secret, the hash or openings", () => {
    const select = sql.slice(0, sql.indexOf(" from "));
    expect(select).not.toMatch(/"envelope"|server_secret|shelf_hash/);
    expect(sql).not.toContain("openings");
  });
});

describe("listShelfLetters", () => {
  it("replaces a driver error with a value-free StoreFailure", async () => {
    const failing = drizzle.mock();
    const detail = "Key (shelf_hash)=(secret) is wrong";
    Object.defineProperty(failing, "select", {
      value: () => {
        throw Object.assign(new Error(detail), { code: "08006", detail });
      },
    });
    const error = await listShelfLetters(failing, SHELF_TOKEN).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).name).toBe("StoreFailure");
    expect(String((error as Error).message)).not.toContain("secret");
    expect((error as Error).cause).toBeUndefined();
  });
});

describe("SHELF_BUCKET", () => {
  it("allows 30 per 10 minutes", () => {
    expect(SHELF_BUCKET.windows).toEqual([
      { limit: 30, windowMs: 10 * 60 * 1000 },
    ]);
  });

  it("is its own bucket", () => {
    const names = [
      PREPARE_BUCKET,
      REAL_SEAL_BUCKET,
      OPENINGS_CLIENT_BUCKET,
    ].map((b) => b.name);
    expect(names).not.toContain(SHELF_BUCKET.name);
  });

  it("refuses the 31st request and frees up after 10 minutes", () => {
    const limiter = createLimiter();
    const now = 1_000_000;
    for (let i = 0; i < 30; i++) {
      expect(limiter.take(SHELF_BUCKET, "k", now + i)).toBe(true);
    }
    expect(limiter.take(SHELF_BUCKET, "k", now + 30)).toBe(false);
    expect(limiter.take(SHELF_BUCKET, "other", now + 30)).toBe(true);
    expect(limiter.take(SHELF_BUCKET, "k", now + 10 * 60 * 1000)).toBe(true);
  });

  it("does not share counts with the other buckets", () => {
    const limiter = createLimiter();
    for (let i = 0; i < 30; i++) limiter.take(SHELF_BUCKET, "k", i);
    expect(limiter.take(PREPARE_BUCKET, "k", 31)).toBe(true);
    expect(limiter.take(OPENINGS_CLIENT_BUCKET, "k", 31)).toBe(true);
  });
});
