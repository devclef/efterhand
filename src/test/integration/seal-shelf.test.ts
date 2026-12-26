// Real-database integration tests for the wax colour and the shelf entry of
// POST /api/letters/seal (spec 22, issue 123).
//
// Drafts come from the real prepare handler and seals go through the real seal
// handler. A format 3 seal stores its header wax in `letters.wax` and, when it
// carries a shelf, one `letter_shelf` row holding SHA-256 of the token. Formats
// 1 and 2 are refused; rows of those formats, stored directly, read as red. A shelf on a backup-key-only envelope is
// refused and stores nothing. Sealed rows are immutable, so the suite only
// removes the drafts of refused seals.

import { createHash, randomBytes } from "node:crypto";
import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  it,
} from "vitest";
import postgres from "postgres";
import type { Sql } from "postgres";

import { POST as preparePost } from "@/app/api/letters/prepare/route";
import { POST as sealPost } from "@/app/api/letters/seal/route";
import { getSql } from "@/lib/db/client";
import { resetLimiterForTests } from "@/lib/letter-store/rate-limit";
import {
  SHELF_NAME_CIPHERTEXT,
  SHELF_NAME_NONCE,
  SHELF_TOKEN,
  sealedEnvelope,
  shelfBody,
} from "@/lib/letter-store/shelf.test-data";
import {
  addCalendarMonthsUtc,
  encodeBase64url,
  envelopeHash,
} from "@/lib/seal-format";

import { insertLegacyLetter, type LegacyLetter } from "./legacy-letters";
import { describeDb } from "./setup";

const DAY_MS = 86_400_000;
const originalRpId = process.env.RP_ID;

interface PreparedDraft {
  letterId: string;
  serverNow: string;
}

interface ShelfRow {
  shelf_hash: Buffer;
  name_nonce: Buffer;
  name_ciphertext: Buffer;
}

describeDb("seal with wax and shelf (integration)", () => {
  let sql: Sql;
  const draftIds: string[] = [];

  beforeAll(() => {
    process.env.RP_ID = "localhost";
    sql = postgres(process.env.DATABASE_URL as string, { max: 1 });
  });

  beforeEach(() => {
    // Every request shares one client key; start each case with a fresh limit.
    resetLimiterForTests();
  });

  afterAll(async () => {
    if (draftIds.length > 0) {
      await sql`DELETE FROM letter_drafts WHERE id = ANY(${draftIds}::text[])`;
    }
    await sql.end({ timeout: 5 });
    await getSql().end({ timeout: 5 });
    if (originalRpId === undefined) {
      delete process.env.RP_ID;
    } else {
      process.env.RP_ID = originalRpId;
    }
  });

  async function freshDraft(): Promise<PreparedDraft> {
    const res = await preparePost(
      new Request("http://x/api/letters/prepare", { method: "POST" }),
    );
    expect(res.status).toBe(201);
    const draft = (await res.json()) as PreparedDraft;
    draftIds.push(draft.letterId);
    return draft;
  }

  /** Seal `draft` with an envelope of the given format and wraps. */
  async function seal(
    draft: PreparedDraft,
    formatVersion: 1 | 2 | 3,
    factors: "backup" | "passkey" | "both",
    extra: Record<string, unknown> = {},
  ): Promise<Response> {
    const clock = new Date(draft.serverNow).getTime();
    const envelope = sealedEnvelope({
      letterId: draft.letterId,
      sealedAt: new Date(clock).toISOString(),
      opensAt: new Date(addCalendarMonthsUtc(clock, 3) + DAY_MS).toISOString(),
      formatVersion,
      factors,
      wax: "bone",
    });
    const body = {
      letterId: draft.letterId,
      envelope,
      envelopeHash: await envelopeHash(envelope),
      ...extra,
    };
    return sealPost(
      new Request("http://x/api/letters/seal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  }

  async function waxOf(letterId: string): Promise<string | undefined> {
    const rows = await sql<{ wax: string }[]>`
      SELECT wax FROM letters WHERE id = ${letterId}
    `;
    return rows[0]?.wax;
  }

  async function shelfRows(letterId: string): Promise<ShelfRow[]> {
    return sql<ShelfRow[]>`
      SELECT shelf_hash, name_nonce, name_ciphertext
      FROM letter_shelf WHERE letter_id = ${letterId}
    `;
  }

  it("stores a format 3 letter with its wax and one shelf row holding the token's hash", async () => {
    const draft = await freshDraft();
    const res = await seal(draft, 3, "both", { shelf: shelfBody() });
    expect(res.status).toBe(201);

    expect(await waxOf(draft.letterId)).toBe("bone");
    const rows = await shelfRows(draft.letterId);
    expect(rows).toHaveLength(1);
    const expectedHash = createHash("sha256").update(SHELF_TOKEN).digest();
    expect(Buffer.from(rows[0].shelf_hash).equals(expectedHash)).toBe(true);
    expect(Buffer.from(rows[0].shelf_hash).equals(Buffer.from(SHELF_TOKEN))).toBe(false);
    expect(Buffer.from(rows[0].name_nonce).equals(Buffer.from(SHELF_NAME_NONCE))).toBe(true);
    expect(
      Buffer.from(rows[0].name_ciphertext).equals(Buffer.from(SHELF_NAME_CIPHERTEXT)),
    ).toBe(true);
  });

  it("stores a format 3 letter without a shelf and adds no shelf row", async () => {
    const draft = await freshDraft();
    expect((await seal(draft, 3, "passkey")).status).toBe(201);
    expect(await waxOf(draft.letterId)).toBe("bone");
    expect(await shelfRows(draft.letterId)).toHaveLength(0);
  });

  it.each([1, 2] as const)(
    "refuses a format %i letter with 400 invalid_envelope and stores nothing",
    async (v) => {
      const draft = await freshDraft();
      const res = await seal(draft, v, "backup");
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_envelope" });
      expect(await waxOf(draft.letterId)).toBeUndefined();
      expect(await shelfRows(draft.letterId)).toHaveLength(0);
    },
  );

  it.each([1, 2] as const)("reads a stored format %i letter as red", async (v) => {
    const letterId = encodeBase64url(new Uint8Array(randomBytes(16)));
    await insertLegacyLetter(sql, {
      envelope: sealedEnvelope({
        letterId,
        sealedAt: "2024-01-01T00:00:00.000Z",
        opensAt: "2024-05-01T00:00:00.000Z",
        formatVersion: v,
        factors: "backup",
      }) as LegacyLetter["envelope"],
      serverSecret: new Uint8Array(32).fill(9),
    });
    expect(await waxOf(letterId)).toBe("red");
    expect(await shelfRows(letterId)).toHaveLength(0);
  });

  it("refuses a shelf on a backup-key-only letter and stores nothing", async () => {
    const draft = await freshDraft();
    const res = await seal(draft, 3, "backup", { shelf: shelfBody() });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body", field: "shelf" });
    expect(await waxOf(draft.letterId)).toBeUndefined();
    expect(await shelfRows(draft.letterId)).toHaveLength(0);
  });
});
