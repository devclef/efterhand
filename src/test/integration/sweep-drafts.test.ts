// Real-database integration test for the draft sweep job (issue 111).
//
// `sweepDrafts` from scripts/jobs/sweep-drafts.ts runs on a connection that has
// `SET ROLE efterhand_runtime`, the role the CronJob connects as. The tests
// show, against a real Postgres:
//   1. an expired draft is deleted;
//   2. an unexpired draft is kept;
//   3. a draft locked with SELECT ... FOR UPDATE, as a seal in progress holds
//      it, is skipped: the sweep does not wait and does not delete it, and the
//      seal (or a released lock) then finds its row as it left it;
//   4. rows in letters, openings and figure_fetch_runs are untouched.
//
// It runs through `describeDb`, so it skips locally unless `DATABASE_URL` names
// a database containing `test`, and fails (never skips) in CI; see ./setup.
// The sweep removes every expired draft in the database, which is its job, so
// assertions are scoped to rows this file created. Values are clearly fake.

import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, expect, it, vi } from "vitest";
import postgres from "postgres";
import type { ReservedSql, Sql } from "postgres";

import { DRAFT_LIFETIME_MS } from "@/lib/letter-store/draft-rules";
import { encodeBase64url } from "@/lib/seal-format";

import { sweepDrafts } from "../../../scripts/jobs/sweep-drafts";
import { describeDb } from "./setup";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

/** How long the sweep is given next to a held lock before the test fails. */
const NO_WAIT_MS = 10_000;

function freshLetterId(): string {
  return encodeBase64url(new Uint8Array(randomBytes(16)));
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

describeDb("sweep-drafts job (integration)", () => {
  let owner: Sql;
  let runtime: Sql;
  // The seal's own connection. A lock held on `owner` would block every other
  // `owner` query, since each client has one connection.
  let seal: Sql;
  const draftIds: string[] = [];

  /** Insert a draft as the owner, `ageMs` old by the database clock. */
  async function insertDraft(ageMs: number): Promise<string> {
    const id = freshLetterId();
    draftIds.push(id);
    await owner`
      INSERT INTO letter_drafts (id, server_secret, created_at)
      VALUES (
        ${id},
        ${Buffer.from(randomBytes(32))},
        clock_timestamp() - make_interval(secs => ${ageMs / 1000})
      )
    `;
    return id;
  }

  const expiredAge = DRAFT_LIFETIME_MS + 60_000;
  const freshAge = 0;

  async function draftExists(id: string): Promise<boolean> {
    const rows = await owner`SELECT 1 FROM letter_drafts WHERE id = ${id}`;
    return rows.length === 1;
  }

  async function insertLetter(id: string, sql: Sql | ReservedSql = owner): Promise<void> {
    await sql`
      INSERT INTO letters (id, envelope, envelope_hash, sealed_at, opens_at, server_secret)
      VALUES (${id}, ${"{}"}, ${"a".repeat(64)}, ${new Date("2026-01-01T00:00:00.000Z")}, ${new Date("2026-06-01T00:00:00.000Z")}, ${Buffer.from(randomBytes(32))})
    `;
  }

  beforeAll(async () => {
    // `describeDb` has already asserted DATABASE_URL names a test database and
    // run the migrations. One connection each, so SET ROLE holds for the session.
    const url = process.env.DATABASE_URL as string;
    owner = postgres(url, { max: 1 });
    runtime = postgres(url, { max: 1 });
    seal = postgres(url, { max: 1 });
    await runtime`SET ROLE efterhand_runtime`;
  });

  afterAll(async () => {
    try {
      // Drafts are not sealed records; remove the ones this file made.
      if (owner && draftIds.length > 0) {
        await owner`DELETE FROM letter_drafts WHERE id IN ${owner(draftIds)}`;
      }
    } finally {
      await seal?.end({ timeout: 5 });
      await runtime?.end({ timeout: 5 });
      await owner?.end({ timeout: 5 });
    }
  });

  /**
   * Lock draft `id` with SELECT ... FOR UPDATE on the seal's connection, as a
   * seal in progress does, and run `fn` while it is held. The transaction
   * commits when `fn` returns, and rolls back if anything throws. The lock and
   * the connection are released in `finally` either way.
   */
  async function whileSealHolds<T>(id: string, fn: (tx: ReservedSql) => Promise<T>): Promise<T> {
    const tx = await seal.reserve();
    let open = false;
    try {
      await tx`BEGIN`;
      open = true;
      const locked = await tx`SELECT id FROM letter_drafts WHERE id = ${id} FOR UPDATE`;
      expect(locked).toHaveLength(1);
      const result = await fn(tx);
      await tx`COMMIT`;
      open = false;
      return result;
    } finally {
      if (open) await tx`ROLLBACK`.catch(() => undefined);
      tx.release();
    }
  }

  it("runs as efterhand_runtime", async () => {
    const [row] = await runtime<{ role: string }[]>`SELECT current_user AS role`;
    expect(row.role).toBe("efterhand_runtime");
  });

  it("deletes an expired draft", async () => {
    const expired = await insertDraft(expiredAge);

    const count = await sweepDrafts(runtime);

    // Another file's sweep may delete it first, so the count is only a number.
    expect(Number.isInteger(count) && count >= 0).toBe(true);
    expect(await draftExists(expired)).toBe(false);
  });

  it("keeps an unexpired draft", async () => {
    const fresh = await insertDraft(freshAge);

    await sweepDrafts(runtime);

    expect(await draftExists(fresh)).toBe(true);
  });

  it("skips an expired draft a seal holds, without waiting, and the seal completes", async () => {
    const held = await insertDraft(expiredAge);
    const other = await insertDraft(expiredAge);

    await whileSealHolds(held, async (tx) => {
      // The sweep runs while the lock is held. It must return, not wait.
      await within(sweepDrafts(runtime), NO_WAIT_MS);

      // The held draft is still there for the seal; the free one is gone.
      const stillThere = await tx`SELECT id FROM letter_drafts WHERE id = ${held}`;
      expect(stillThere).toHaveLength(1);
      expect(await draftExists(other)).toBe(false);

      // Complete the seal as the seal route does: add the letter, drop the draft.
      await insertLetter(held, tx);
      await tx`DELETE FROM letter_drafts WHERE id = ${held}`;
    });

    const letters = await owner`SELECT id FROM letters WHERE id = ${held}`;
    expect(letters).toHaveLength(1);
    expect(await draftExists(held)).toBe(false);
  });

  it("leaves a held draft in place when the lock is released, for the next run", async () => {
    const held = await insertDraft(expiredAge);

    await whileSealHolds(held, async (tx) => {
      await within(sweepDrafts(runtime), NO_WAIT_MS);
      const stillThere = await tx`SELECT id FROM letter_drafts WHERE id = ${held}`;
      expect(stillThere).toHaveLength(1);
      // Returning commits the transaction and releases the lock.
    });

    // Nothing else changed the row while it was held; the next run deletes it.
    await sweepDrafts(runtime);
    expect(await draftExists(held)).toBe(false);
  });

  it("does not touch letters, openings or figure_fetch_runs", async () => {
    const letterId = freshLetterId();
    await insertLetter(letterId);
    await owner`
      INSERT INTO openings (letter_id, ciphertext, nonce)
      VALUES (${letterId}, ${Buffer.alloc(32, 7)}, ${Buffer.alloc(12, 9)})
    `;
    const metric = `test-only-${randomBytes(6).toString("hex")}`;
    await owner`
      INSERT INTO figure_fetch_runs (run_started_at, metric_id, outcome, added, revisions, reason)
      VALUES (${new Date("2020-01-01T00:00:00.000Z")}, ${metric}, ${"failed"}, ${0}, ${0}, ${"test"})
    `;

    async function snapshot(): Promise<string> {
      const letters = await owner`SELECT * FROM letters WHERE id = ${letterId}`;
      const openings = await owner`SELECT * FROM openings WHERE letter_id = ${letterId}`;
      const runs = await owner`SELECT * FROM figure_fetch_runs WHERE metric_id = ${metric}`;
      return JSON.stringify({ letters, openings, runs });
    }

    const before = await snapshot();
    await insertDraft(expiredAge);
    await sweepDrafts(runtime);
    const after = await snapshot();

    expect(after).toBe(before);
    expect(JSON.parse(after).letters).toHaveLength(1);
    expect(JSON.parse(after).openings).toHaveLength(1);
    expect(JSON.parse(after).runs).toHaveLength(1);
  });
});
