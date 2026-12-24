// Integration tests for drizzle/0004_drop_demo_letters.sql (issue 41).
//
// Each database case runs in its own scratch database, created from the test
// database's connection and dropped afterwards, so it can start empty or stop
// at migration 0003 without touching the shared test database. The scratch
// names extend the test database's name, so they also contain `test`.
//
// Like the other integration files, the suite runs through `describeDb`: it
// skips locally when DATABASE_URL does not name a `test` database, and fails
// (never skips) in CI. The static checks at the bottom need no database.

import { randomBytes } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import type { Sql } from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { encodeBase64url } from "@/lib/seal-format";
import { describeDb } from "./setup";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const MIGRATIONS = "./drizzle";
const DROP_TAG = "0004_drop_demo_letters";

interface JournalEntry {
  idx: number;
  tag: string;
  when: number;
}

function readJournal(folder: string): { entries: JournalEntry[] } {
  return JSON.parse(readFileSync(join(folder, "meta", "_journal.json"), "utf8"));
}

/**
 * A copy of the migrations folder that stops at 0003: the journal keeps only
 * entries 0 to 3, and only their SQL files are copied. Migrating with it and
 * then with the real folder applies 0004 on its own, as an upgrade would.
 */
function migrationsUpTo0003(): string {
  const dir = mkdtempSync(join(tmpdir(), "efterhand-migrations-0003-"));
  mkdirSync(join(dir, "meta"));
  const journal = readJournal(MIGRATIONS);
  const entries = journal.entries.filter((e) => e.idx <= 3);
  expect(entries.map((e) => e.idx)).toEqual([0, 1, 2, 3]);
  for (const entry of entries) {
    copyFileSync(
      join(MIGRATIONS, `${entry.tag}.sql`),
      join(dir, `${entry.tag}.sql`),
    );
  }
  writeFileSync(
    join(dir, "meta", "_journal.json"),
    JSON.stringify({ ...journal, entries }),
  );
  return dir;
}

function freshLetterId(): string {
  return encodeBase64url(new Uint8Array(randomBytes(16)));
}

function freshSecret(): Buffer {
  return randomBytes(32);
}

const HASH = "a".repeat(64);

describeDb("migration 0004 drops the demo tables (integration)", () => {
  let admin: Sql;
  let partialFolder: string;
  const scratch: string[] = [];

  beforeAll(() => {
    admin = postgres(process.env.DATABASE_URL as string, { max: 1 });
    partialFolder = migrationsUpTo0003();
  });

  afterAll(async () => {
    for (const name of scratch) {
      await admin.unsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    }
    await admin.end({ timeout: 5 });
    rmSync(partialFolder, { recursive: true, force: true });
  });

  /** Create an empty scratch database and return a client for it. */
  async function scratchDb(): Promise<Sql> {
    const url = new URL(process.env.DATABASE_URL as string);
    const base = decodeURIComponent(url.pathname.replace(/^\//, "")).slice(0, 40);
    const name = `${base}_dropdemo_${randomBytes(4).toString("hex")}`;
    // The name is built from the test database's name and hex digits only;
    // reject anything else before it reaches unquoted DDL.
    expect(name).toMatch(/^[A-Za-z0-9_]+$/);
    await admin.unsafe(`CREATE DATABASE "${name}"`);
    scratch.push(name);
    url.pathname = `/${name}`;
    return postgres(url.toString(), { max: 1 });
  }

  async function migrateWith(sql: Sql, folder: string): Promise<void> {
    await migrate(drizzle(sql), { migrationsFolder: folder });
  }

  async function tableExists(sql: Sql, table: string): Promise<boolean> {
    const [{ exists }] = await sql<{ exists: boolean }[]>`
      SELECT to_regclass(${`public.${table}`}) IS NOT NULL AS exists
    `;
    return exists;
  }

  async function openingsColumns(sql: Sql): Promise<Map<string, string>> {
    const rows = await sql<{ column_name: string; is_nullable: string }[]>`
      SELECT column_name, is_nullable FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'openings'
    `;
    return new Map(rows.map((r) => [r.column_name, r.is_nullable]));
  }

  /**
   * Every non-internal trigger on `letters` and `openings`, as
   * "table.trigger", sorted. Includes the TRUNCATE triggers.
   */
  async function sealedTableTriggers(sql: Sql): Promise<string[]> {
    const rows = await sql<{ name: string }[]>`
      SELECT c.relname || '.' || t.tgname AS name
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE NOT t.tgisinternal
        AND n.nspname = 'public'
        AND c.relname IN ('letters', 'openings')
      ORDER BY name
    `;
    return rows.map((r) => r.name);
  }

  /** Triggers left behind on, or named for, the dropped demo tables. */
  async function demoTriggers(sql: Sql): Promise<string[]> {
    const rows = await sql<{ name: string }[]>`
      SELECT c.relname || '.' || t.tgname AS name
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      WHERE NOT t.tgisinternal
        AND (c.relname IN ('demo_letters', 'demo_letter_drafts')
             OR t.tgname LIKE 'demo%')
      ORDER BY name
    `;
    return rows.map((r) => r.name);
  }

  async function userTriggers(sql: Sql): Promise<string[]> {
    const rows = await sql<{ tgname: string }[]>`
      SELECT tgname FROM pg_trigger WHERE NOT tgisinternal ORDER BY tgname
    `;
    return rows.map((r) => r.tgname);
  }

  // Every migration in the folder, so a later migration does not break
  // these tests.
  const journalMigrationCount = readJournal(MIGRATIONS).entries.length;

  async function appliedMigrations(sql: Sql): Promise<number> {
    const [{ count }] = await sql<{ count: number }[]>`
      SELECT COUNT(*)::int AS count FROM drizzle.__drizzle_migrations
    `;
    return count;
  }

  async function insertLetter(sql: Sql): Promise<string> {
    const id = freshLetterId();
    await sql`
      INSERT INTO letters (id, envelope, envelope_hash, sealed_at, opens_at, server_secret)
      VALUES (${id}, ${"{}"}, ${HASH}, ${"2026-01-01T00:00:00.000Z"}::timestamptz, ${"2026-06-01T00:00:00.000Z"}::timestamptz, ${freshSecret()})
    `;
    return id;
  }

  async function insertPersona(sql: Sql): Promise<string> {
    const id = freshLetterId();
    await sql`
      INSERT INTO demo_letters (id, envelope, envelope_hash, sealed_at, opens_at, server_secret, kind)
      VALUES (${id}, ${"{}"}, ${HASH}, ${"2024-01-01T00:00:00.000Z"}::timestamptz, ${"2024-02-01T00:00:00.000Z"}::timestamptz, ${freshSecret()}, ${"persona"})
    `;
    return id;
  }

  it("(a) on an empty database leaves no demo tables or column and makes letter_id NOT NULL", async () => {
    const sql = await scratchDb();
    try {
      // Stop at 0003 first to record every trigger on letters and openings.
      await migrateWith(sql, partialFolder);
      const sealedTriggersAt0003 = await sealedTableTriggers(sql);
      expect(sealedTriggersAt0003).toEqual(
        expect.arrayContaining([
          "letters.letters_forbid_change",
          "letters.letters_forbid_truncate",
          "openings.openings_forbid_change",
          "openings.openings_forbid_truncate",
        ]),
      );
      expect(await demoTriggers(sql)).not.toEqual([]);

      await migrateWith(sql, MIGRATIONS);
      expect(await appliedMigrations(sql)).toBe(journalMigrationCount);

      expect(await tableExists(sql, "demo_letters")).toBe(false);
      expect(await tableExists(sql, "demo_letter_drafts")).toBe(false);
      expect(await tableExists(sql, "letters")).toBe(true);
      expect(await tableExists(sql, "openings")).toBe(true);
      expect(await tableExists(sql, "letter_drafts")).toBe(true);

      const columns = await openingsColumns(sql);
      expect(columns.has("demo_letter_id")).toBe(false);
      expect(columns.get("letter_id")).toBe("NO");

      const constraints = await sql<{ conname: string }[]>`
        SELECT conname FROM pg_constraint
        WHERE conrelid = 'public.openings'::regclass
      `;
      expect(constraints.map((c) => c.conname)).not.toContain(
        "openings_exactly_one_letter",
      );

      // Every trigger on letters and openings is kept, and none is left on
      // the dropped demo tables.
      expect(await sealedTableTriggers(sql)).toEqual(sealedTriggersAt0003);
      expect(await demoTriggers(sql)).toEqual([]);
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  it("(b) at 0003 with persona letters and no demo openings, 0004 succeeds", async () => {
    const sql = await scratchDb();
    try {
      await migrateWith(sql, partialFolder);
      await insertPersona(sql);
      await insertPersona(sql);
      // A real letter and its opening must come through untouched.
      const letterId = await insertLetter(sql);
      await sql`
        INSERT INTO openings (letter_id, ciphertext, nonce)
        VALUES (${letterId}, ${Buffer.alloc(16, 1)}, ${Buffer.alloc(12, 2)})
      `;
      const before = await sql`
        SELECT id, letter_id, ciphertext, nonce, opened_at FROM openings
      `;

      await migrateWith(sql, MIGRATIONS);

      expect(await appliedMigrations(sql)).toBe(journalMigrationCount);
      expect(await tableExists(sql, "demo_letters")).toBe(false);
      expect(await tableExists(sql, "demo_letter_drafts")).toBe(false);
      expect((await openingsColumns(sql)).has("demo_letter_id")).toBe(false);
      const after = await sql`
        SELECT id, letter_id, ciphertext, nonce, opened_at FROM openings
      `;
      expect(after).toEqual(before);
      const [{ count }] = await sql<{ count: number }[]>`
        SELECT COUNT(*)::int AS count FROM letters WHERE id = ${letterId}
      `;
      expect(count).toBe(1);
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  it("(c) at 0003 with an opening for a demo letter, 0004 fails and changes nothing", async () => {
    const sql = await scratchDb();
    try {
      await migrateWith(sql, partialFolder);
      const demoId = await insertPersona(sql);
      await sql`
        INSERT INTO openings (demo_letter_id, ciphertext, nonce)
        VALUES (${demoId}, ${Buffer.alloc(16, 3)}, ${Buffer.alloc(12, 4)})
      `;
      const openingsBefore = await sql`SELECT * FROM openings`;
      const demoBefore = await sql`SELECT * FROM demo_letters`;
      const columnsBefore = await openingsColumns(sql);
      const triggersBefore = await userTriggers(sql);

      await expect(migrateWith(sql, MIGRATIONS)).rejects.toThrow(
        /reference demo letters/,
      );

      expect(await appliedMigrations(sql)).toBe(4);
      expect(await tableExists(sql, "demo_letters")).toBe(true);
      expect(await tableExists(sql, "demo_letter_drafts")).toBe(true);
      expect(await openingsColumns(sql)).toEqual(columnsBefore);
      expect(columnsBefore.get("demo_letter_id")).toBe("YES");
      expect(columnsBefore.get("letter_id")).toBe("YES");
      expect(await sql`SELECT * FROM openings`).toEqual(openingsBefore);
      expect(await sql`SELECT * FROM demo_letters`).toEqual(demoBefore);
      expect(await userTriggers(sql)).toEqual(triggersBefore);
      // The exactly-one-letter CHECK is still in force.
      await expect(
        sql`
          INSERT INTO openings (ciphertext, nonce)
          VALUES (${Buffer.alloc(16, 1)}, ${Buffer.alloc(12, 2)})
        `,
      ).rejects.toThrow(/openings_exactly_one_letter/);
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  it("(d) after a full migrate, UPDATE, DELETE and TRUNCATE on letters and openings are refused", async () => {
    const sql = await scratchDb();
    try {
      await migrateWith(sql, MIGRATIONS);
      const letterId = await insertLetter(sql);
      const [{ id: openingId }] = await sql<{ id: string }[]>`
        INSERT INTO openings (letter_id, ciphertext, nonce)
        VALUES (${letterId}, ${Buffer.alloc(16, 5)}, ${Buffer.alloc(12, 6)})
        RETURNING id
      `;
      const refused = /sealed records are immutable/;

      await expect(
        sql`UPDATE letters SET envelope = ${"{\"x\":1}"} WHERE id = ${letterId}`,
      ).rejects.toThrow(refused);
      await expect(sql`DELETE FROM letters WHERE id = ${letterId}`).rejects.toThrow(
        refused,
      );
      // `openings` and `letter_shelf` reference `letters`. CASCADE takes in
      // every referencing table, so the trigger, not the foreign key check,
      // is what refuses.
      await expect(sql`TRUNCATE letters CASCADE`).rejects.toThrow(refused);

      await expect(
        sql`UPDATE openings SET nonce = ${Buffer.alloc(12, 8)} WHERE id = ${openingId}`,
      ).rejects.toThrow(refused);
      await expect(sql`DELETE FROM openings WHERE id = ${openingId}`).rejects.toThrow(
        refused,
      );
      await expect(sql`TRUNCATE openings`).rejects.toThrow(refused);

      const [{ letters, openings }] = await sql<
        { letters: number; openings: number }[]
      >`
        SELECT (SELECT COUNT(*)::int FROM letters) AS letters,
               (SELECT COUNT(*)::int FROM openings) AS openings
      `;
      expect({ letters, openings }).toEqual({ letters: 1, openings: 1 });
    } finally {
      await sql.end({ timeout: 5 });
    }
  });
});

describe("migration 0004 file", () => {
  const text = readFileSync(join(MIGRATIONS, `${DROP_TAG}.sql`), "utf8");

  it("is registered in the journal after 0003", () => {
    const { entries } = readJournal(MIGRATIONS);
    const drop = entries.find((e) => e.tag === DROP_TAG);
    const prev = entries.find((e) => e.idx === 3);
    expect(drop?.idx).toBe(4);
    expect(drop && prev && drop.when > prev.when).toBe(true);
  });

  it("checks for demo openings before it drops anything", () => {
    const guard = text.indexOf("RAISE EXCEPTION");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(text.indexOf("DROP "));
  });

  it("has no transaction control of its own, no CASCADE and never deletes rows", () => {
    // The drizzle migrator wraps the file in one transaction.
    expect(text).not.toMatch(/^\s*(BEGIN|COMMIT|ROLLBACK|START TRANSACTION)\s*;/im);
    expect(text).not.toMatch(/CASCADE/i);
    expect(text).not.toMatch(/\b(DELETE|TRUNCATE|UPDATE)\b/i);
    expect(text).not.toMatch(/DROP TRIGGER "(letters|openings)_/);
    expect(text).not.toMatch(/DROP FUNCTION/i);
  });
});
