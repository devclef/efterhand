// Integration test for the efterhand_runtime role (issue 29), run against a
// real Postgres via `describeDb`. Skips locally without a test database and
// fails (never skips) in CI; see ./setup.
//
// After the owner runs the migrations, the test creates a throwaway LOGIN role
// with a random password, grants it efterhand_runtime, and connects as it. It
// checks that the role can read and add rows where granted, and that it cannot
// change, empty or restructure a sealed table, or touch its triggers or the
// trigger function revenant_forbid_change(). The role is dropped in afterAll.
//
// Rows added here use fresh random IDs and clearly fake values, so the test is
// safe on a shared test database. The role name and password are hex only, so
// they are safe to place in DDL, which cannot take bind parameters.

import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, expect, it, vi } from "vitest";
import postgres from "postgres";
import type { Sql } from "postgres";

import { encodeBase64url } from "@/lib/seal-format";
import { describeDb } from "./setup";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

/** Privilege errors: missing grant, or not the object's owner. */
const DENIED = /permission denied|must be owner/;

function freshLetterId(): string {
  return encodeBase64url(new Uint8Array(randomBytes(16)));
}

describeDb("efterhand_runtime role (integration)", () => {
  const roleName = `efterhand_rt_test_${randomBytes(6).toString("hex")}`;
  const password = randomBytes(18).toString("hex");
  let owner: Sql;
  let runtime: Sql;

  /** Insert a letters row as the runtime role and return its id. */
  async function insertLetter(): Promise<string> {
    const id = freshLetterId();
    await runtime`
      INSERT INTO letters (id, envelope, envelope_hash, sealed_at, opens_at, server_secret)
      VALUES (${id}, ${"{}"}, ${"a".repeat(64)}, ${new Date("2026-01-01T00:00:00.000Z")}, ${new Date("2026-06-01T00:00:00.000Z")}, ${Buffer.from(randomBytes(32))})
    `;
    return id;
  }

  beforeAll(async () => {
    // `describeDb` has already asserted DATABASE_URL names a test database and
    // run the migrations as the owner.
    const url = process.env.DATABASE_URL as string;
    owner = postgres(url, { max: 1 });
    await owner.unsafe(
      `CREATE ROLE "${roleName}" LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE`,
    );
    await owner.unsafe(`GRANT efterhand_runtime TO "${roleName}"`);

    const runtimeUrl = new URL(url);
    runtimeUrl.username = roleName;
    runtimeUrl.password = password;
    runtime = postgres(runtimeUrl.toString(), { max: 1 });
  });

  afterAll(async () => {
    await runtime?.end({ timeout: 5 });
    if (owner) {
      await owner.unsafe(`DROP ROLE IF EXISTS "${roleName}"`);
      await owner.end({ timeout: 5 });
    }
  });

  // --- What the role can do --------------------------------------------------

  it("can SELECT and INSERT letters and openings", async () => {
    const id = await insertLetter();
    const rows = await runtime<{ id: string }[]>`SELECT id FROM letters WHERE id = ${id}`;
    expect(rows.map((r) => r.id)).toEqual([id]);

    await runtime`
      INSERT INTO openings (letter_id, ciphertext, nonce)
      VALUES (${id}, ${Buffer.alloc(32, 7)}, ${Buffer.alloc(12, 9)})
    `;
    const openings = await runtime`SELECT id FROM openings WHERE letter_id = ${id}`;
    expect(openings).toHaveLength(1);
  });

  it("can SELECT figures and INSERT a fetch run", async () => {
    await expect(runtime`SELECT id FROM figures LIMIT 1`).resolves.toBeDefined();
    const metric = `test-only-${randomBytes(6).toString("hex")}`;
    await runtime`
      INSERT INTO figure_fetch_runs (run_started_at, metric_id, outcome, added, revisions, reason)
      VALUES (${new Date()}, ${metric}, ${"failed"}, ${0}, ${0}, ${"test"})
    `;
    const rows = await runtime`SELECT id FROM figure_fetch_runs WHERE metric_id = ${metric}`;
    expect(rows).toHaveLength(1);
  });

  it("can lock and delete a draft", async () => {
    const id = freshLetterId();
    await runtime`
      INSERT INTO letter_drafts (id, server_secret) VALUES (${id}, ${Buffer.from(randomBytes(32))})
    `;
    await runtime.begin(async (tx) => {
      const locked = await tx`SELECT id FROM letter_drafts WHERE id = ${id} FOR UPDATE`;
      expect(locked).toHaveLength(1);
      await tx`DELETE FROM letter_drafts WHERE id = ${id}`;
    });
    const left = await runtime`SELECT id FROM letter_drafts WHERE id = ${id}`;
    expect(left).toHaveLength(0);
  });

  // --- What the role cannot do -----------------------------------------------

  it("cannot UPDATE, DELETE or TRUNCATE a sealed table", async () => {
    const id = await insertLetter();
    await expect(
      runtime`UPDATE letters SET envelope = ${"{\"x\":1}"} WHERE id = ${id}`,
    ).rejects.toThrow(/permission denied|sealed records are immutable/);
    await expect(
      runtime`DELETE FROM letters WHERE id = ${id}`,
    ).rejects.toThrow(/permission denied|sealed records are immutable/);
    await expect(runtime`TRUNCATE letters, openings`).rejects.toThrow(DENIED);
    await expect(runtime`TRUNCATE figures`).rejects.toThrow(DENIED);

    const rows = await owner`SELECT envelope FROM letters WHERE id = ${id}`;
    expect(rows).toHaveLength(1);
  });

  it("cannot drop or disable an immutability trigger", async () => {
    await expect(
      runtime.unsafe(`DROP TRIGGER "letters_forbid_change" ON "letters"`),
    ).rejects.toThrow(DENIED);
    await expect(
      runtime.unsafe(`ALTER TABLE "letters" DISABLE TRIGGER "letters_forbid_change"`),
    ).rejects.toThrow(DENIED);
    await expect(
      runtime.unsafe(`ALTER TABLE "openings" DISABLE TRIGGER ALL`),
    ).rejects.toThrow(DENIED);

    const triggers = await owner<{ tgname: string; tgenabled: string }[]>`
      SELECT tgname, tgenabled FROM pg_trigger
      WHERE tgrelid = 'letters'::regclass AND tgname = 'letters_forbid_change'
    `;
    expect(triggers).toEqual([{ tgname: "letters_forbid_change", tgenabled: "O" }]);
  });

  it("cannot otherwise ALTER a sealed table", async () => {
    await expect(
      runtime.unsafe(`ALTER TABLE "letters" ADD COLUMN "x" text`),
    ).rejects.toThrow(DENIED);
  });

  it("cannot drop or replace revenant_forbid_change()", async () => {
    await expect(
      runtime.unsafe(`DROP FUNCTION revenant_forbid_change()`),
    ).rejects.toThrow(DENIED);
    await expect(
      runtime.unsafe(
        `CREATE OR REPLACE FUNCTION revenant_forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END; $$`,
      ),
    ).rejects.toThrow(DENIED);

    const src = await owner<{ prosrc: string }[]>`
      SELECT prosrc FROM pg_proc WHERE proname = 'revenant_forbid_change'
    `;
    expect(src).toHaveLength(1);
    expect(src[0].prosrc).toMatch(/sealed records are immutable/);
  });
});
