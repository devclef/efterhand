// Integration tests for drizzle/0006_wax_and_shelf.sql (issue 123).
//
// Each database case runs in its own scratch database, created from the test
// database's connection and dropped afterwards, so it can start empty or stop
// at migration 0005 without touching the shared test database. The scratch
// names extend the test database's name, so they also contain `test`.
//
// Like the other integration files, the suite runs through `describeDb`: it
// skips locally when DATABASE_URL does not name a `test` database, and fails
// (never skips) in CI. The static checks at the bottom need no database.
//
// Rows added here use fresh random IDs and clearly fake bytes. Role names and
// passwords are hex only, so they are safe in DDL, which takes no parameters.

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

import { canonicalize, encodeBase64url, envelopeHash } from "@/lib/seal-format";
import { describeDb } from "./setup";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const MIGRATIONS = "./drizzle";
const TAG = "0006_wax_and_shelf";
const FIXTURES = "./src/lib/seal-format/__fixtures__";
const REFUSED = /sealed records are immutable/;
const DENIED = /permission denied/;

interface JournalEntry {
  idx: number;
  tag: string;
  when: number;
}

function readJournal(folder: string): { entries: JournalEntry[] } {
  return JSON.parse(readFileSync(join(folder, "meta", "_journal.json"), "utf8"));
}

/** A copy of the migrations folder that stops at 0005. */
function migrationsUpTo0005(): string {
  const dir = mkdtempSync(join(tmpdir(), "efterhand-migrations-0005-"));
  mkdirSync(join(dir, "meta"));
  const journal = readJournal(MIGRATIONS);
  const entries = journal.entries.filter((e) => e.idx <= 5);
  expect(entries.map((e) => e.idx)).toEqual([0, 1, 2, 3, 4, 5]);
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

/** The golden envelope of a format, with a fresh letter ID. */
function goldenEnvelope(version: 1 | 2): Record<string, unknown> {
  const raw = JSON.parse(
    readFileSync(join(FIXTURES, `golden-v${version}-envelope.json`), "utf8"),
  ) as Record<string, unknown>;
  const envelope = (version === 1 ? raw : raw.envelope) as Record<string, unknown>;
  expect(envelope.formatVersion).toBe(version);
  return { ...envelope, letterId: freshLetterId() };
}

/** Insert a letter as it would have been stored before 0006 (no wax). */
async function insertOldLetter(sql: Sql, version: 1 | 2): Promise<string> {
  const envelope = goldenEnvelope(version);
  const id = envelope.letterId as string;
  await sql`
    INSERT INTO letters (id, envelope, envelope_hash, sealed_at, opens_at, server_secret)
    VALUES (${id}, ${canonicalize(envelope)}, ${await envelopeHash(envelope)},
            ${envelope.sealedAt as string}::timestamptz, ${envelope.opensAt as string}::timestamptz,
            ${randomBytes(32)})
  `;
  return id;
}

/** Insert a letter after 0006, as the given client. */
async function insertLetter(sql: Sql, wax = "blue"): Promise<string> {
  const id = freshLetterId();
  await sql`
    INSERT INTO letters (id, envelope, envelope_hash, sealed_at, opens_at, server_secret, wax)
    VALUES (${id}, ${"{}"}, ${"a".repeat(64)}, ${"2027-01-01T00:00:00.000Z"}::timestamptz,
            ${"2027-06-01T00:00:00.000Z"}::timestamptz, ${randomBytes(32)}, ${wax})
  `;
  return id;
}

interface ShelfBytes {
  hash?: number;
  nonce?: number;
  ciphertext?: number;
}

async function insertShelf(sql: Sql, letterId: string, sizes: ShelfBytes = {}): Promise<void> {
  await sql`
    INSERT INTO letter_shelf (letter_id, shelf_hash, name_nonce, name_ciphertext)
    VALUES (${letterId}, ${Buffer.alloc(sizes.hash ?? 32, 1)},
            ${Buffer.alloc(sizes.nonce ?? 12, 2)}, ${Buffer.alloc(sizes.ciphertext ?? 272, 3)})
  `;
}

describeDb("migration 0006 adds wax and letter_shelf (integration)", () => {
  let admin: Sql;
  let partialFolder: string;
  const scratch: string[] = [];
  const roles: string[] = [];

  beforeAll(() => {
    admin = postgres(process.env.DATABASE_URL as string, { max: 1 });
    partialFolder = migrationsUpTo0005();
  });

  afterAll(async () => {
    for (const name of scratch) {
      await admin.unsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    }
    for (const role of roles) {
      // Roles are cluster-wide; the grants on dropped databases go with them.
      await admin.unsafe(`DROP ROLE IF EXISTS "${role}"`);
    }
    await admin.end({ timeout: 5 });
    rmSync(partialFolder, { recursive: true, force: true });
  });

  /** Create an empty scratch database; return its URL. */
  async function scratchUrl(): Promise<URL> {
    const url = new URL(process.env.DATABASE_URL as string);
    const base = decodeURIComponent(url.pathname.replace(/^\//, "")).slice(0, 40);
    const name = `${base}_wax_${randomBytes(4).toString("hex")}`;
    expect(name).toMatch(/^[A-Za-z0-9_]+$/);
    await admin.unsafe(`CREATE DATABASE "${name}"`);
    scratch.push(name);
    url.pathname = `/${name}`;
    return url;
  }

  async function migrateWith(sql: Sql, folder: string): Promise<void> {
    await migrate(drizzle(sql), { migrationsFolder: folder });
  }

  async function appliedMigrations(sql: Sql): Promise<number> {
    const [{ count }] = await sql<{ count: number }[]>`
      SELECT COUNT(*)::int AS count FROM drizzle.__drizzle_migrations
    `;
    return count;
  }

  async function shelfTriggers(sql: Sql): Promise<string[]> {
    const rows = await sql<{ tgname: string }[]>`
      SELECT tgname FROM pg_trigger
      WHERE tgrelid = 'public.letter_shelf'::regclass AND NOT tgisinternal
      ORDER BY tgname
    `;
    return rows.map((r) => r.tgname);
  }

  const journalMigrationCount = readJournal(MIGRATIONS).entries.length;

  it("runs on an empty database and creates the column, table, index and triggers", async () => {
    const sql = postgres((await scratchUrl()).toString(), { max: 1 });
    try {
      await migrateWith(sql, MIGRATIONS);
      expect(await appliedMigrations(sql)).toBe(journalMigrationCount);

      const [wax] = await sql<{ is_nullable: string; column_default: string }[]>`
        SELECT is_nullable, column_default FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'letters' AND column_name = 'wax'
      `;
      expect(wax.is_nullable).toBe("NO");
      expect(wax.column_default).toMatch(/^'red'/);

      expect(await shelfTriggers(sql)).toEqual([
        "letter_shelf_forbid_change",
        "letter_shelf_forbid_truncate",
      ]);
      const [index] = await sql<{ indexdef: string }[]>`
        SELECT indexdef FROM pg_indexes WHERE indexname = 'letter_shelf_hash_idx'
      `;
      expect(index.indexdef).toMatch(/letter_shelf.*\(shelf_hash\)/);

      // A letter added without a wax reads red.
      const id = freshLetterId();
      await sql`
        INSERT INTO letters (id, envelope, envelope_hash, sealed_at, opens_at, server_secret)
        VALUES (${id}, ${"{}"}, ${"a".repeat(64)}, ${"2027-01-01T00:00:00.000Z"}::timestamptz,
                ${"2027-06-01T00:00:00.000Z"}::timestamptz, ${randomBytes(32)})
      `;
      const [row] = await sql<{ wax: string }[]>`SELECT wax FROM letters WHERE id = ${id}`;
      expect(row.wax).toBe("red");
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  it("runs at 0005 with format 1 and 2 letters, which read back red and are otherwise unchanged", async () => {
    const sql = postgres((await scratchUrl()).toString(), { max: 1 });
    try {
      await migrateWith(sql, partialFolder);
      const v1 = await insertOldLetter(sql, 1);
      const v2 = await insertOldLetter(sql, 2);
      const before = await sql`
        SELECT id, envelope, envelope_hash, sealed_at, opens_at, server_secret
        FROM letters ORDER BY id
      `;

      // The row triggers would refuse any UPDATE of these rows, so a
      // successful migration also shows that none was updated.
      await migrateWith(sql, MIGRATIONS);
      expect(await appliedMigrations(sql)).toBe(journalMigrationCount);

      const after = await sql`
        SELECT id, envelope, envelope_hash, sealed_at, opens_at, server_secret
        FROM letters ORDER BY id
      `;
      expect(after).toEqual(before);
      const wax = await sql<{ id: string; wax: string }[]>`
        SELECT id, wax FROM letters WHERE id IN (${v1}, ${v2}) ORDER BY id
      `;
      expect(wax).toEqual(
        [v1, v2].sort().map((id) => ({ id, wax: "red" })),
      );
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  it("refuses UPDATE, DELETE and TRUNCATE on letter_shelf for the owner", async () => {
    const sql = postgres((await scratchUrl()).toString(), { max: 1 });
    try {
      await migrateWith(sql, MIGRATIONS);
      const id = await insertLetter(sql);
      await insertShelf(sql, id);

      await expect(
        sql`UPDATE letter_shelf SET name_nonce = ${Buffer.alloc(12, 9)} WHERE letter_id = ${id}`,
      ).rejects.toThrow(REFUSED);
      await expect(
        sql`DELETE FROM letter_shelf WHERE letter_id = ${id}`,
      ).rejects.toThrow(REFUSED);
      await expect(sql`TRUNCATE letter_shelf`).rejects.toThrow(REFUSED);

      const rows = await sql<{ name_nonce: Buffer }[]>`
        SELECT name_nonce FROM letter_shelf WHERE letter_id = ${id}
      `;
      expect(rows).toHaveLength(1);
      expect(Buffer.from(rows[0].name_nonce)).toEqual(Buffer.alloc(12, 2));
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  it("lets the runtime role SELECT and INSERT shelf rows and denies UPDATE, DELETE and TRUNCATE", async () => {
    const url = await scratchUrl();
    const sql = postgres(url.toString(), { max: 1 });
    const role = `efterhand_wax_test_${randomBytes(6).toString("hex")}`;
    const password = randomBytes(18).toString("hex");
    let runtime: Sql | undefined;
    try {
      await migrateWith(sql, MIGRATIONS);
      await sql.unsafe(
        `CREATE ROLE "${role}" LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE`,
      );
      roles.push(role);
      await sql.unsafe(`GRANT efterhand_runtime TO "${role}"`);
      const runtimeUrl = new URL(url.toString());
      runtimeUrl.username = role;
      runtimeUrl.password = password;
      runtime = postgres(runtimeUrl.toString(), { max: 1 });

      const id = await insertLetter(runtime, "ochre");
      await insertShelf(runtime, id);
      const rows = await runtime<{ letter_id: string }[]>`
        SELECT letter_id FROM letter_shelf WHERE shelf_hash = ${Buffer.alloc(32, 1)}
      `;
      expect(rows.map((r) => r.letter_id)).toEqual([id]);
      const [letter] = await runtime<{ wax: string }[]>`SELECT wax FROM letters WHERE id = ${id}`;
      expect(letter.wax).toBe("ochre");

      await expect(
        runtime`UPDATE letter_shelf SET name_nonce = ${Buffer.alloc(12, 9)} WHERE letter_id = ${id}`,
      ).rejects.toThrow(DENIED);
      await expect(
        runtime`DELETE FROM letter_shelf WHERE letter_id = ${id}`,
      ).rejects.toThrow(DENIED);
      await expect(runtime`TRUNCATE letter_shelf`).rejects.toThrow(DENIED);
      await expect(
        runtime.unsafe(`ALTER TABLE "letter_shelf" DISABLE TRIGGER ALL`),
      ).rejects.toThrow(/permission denied|must be owner/);

      // privilege_type is the information_schema domain character_data. An
      // array of a domain reaches the driver as a '{INSERT,SELECT}' string, so
      // the cast to text[] makes it a real array.
      const [{ privileges }] = await sql<{ privileges: string[] }[]>`
        SELECT array_agg(privilege_type::text ORDER BY privilege_type)::text[] AS privileges
        FROM information_schema.role_table_grants
        WHERE grantee = 'efterhand_runtime' AND table_name = 'letter_shelf'
      `;
      expect(privileges).toEqual(["INSERT", "SELECT"]);
    } finally {
      await runtime?.end({ timeout: 5 });
      await sql.end({ timeout: 5 });
    }
  });

  it("CHECK constraints refuse wrong lengths and an unknown wax", async () => {
    const sql = postgres((await scratchUrl()).toString(), { max: 1 });
    try {
      await migrateWith(sql, MIGRATIONS);

      for (const wax of ["red", "blue", "green", "ochre", "grey", "bone"]) {
        await expect(insertLetter(sql, wax)).resolves.toBeDefined();
      }
      for (const wax of ["purple", "Red", "", "gray"]) {
        await expect(insertLetter(sql, wax)).rejects.toThrow(/letters_wax_check/);
      }

      const cases: [ShelfBytes, RegExp][] = [
        [{ hash: 31 }, /letter_shelf_shelf_hash_check/],
        [{ hash: 33 }, /letter_shelf_shelf_hash_check/],
        [{ nonce: 11 }, /letter_shelf_name_nonce_check/],
        [{ nonce: 13 }, /letter_shelf_name_nonce_check/],
        [{ ciphertext: 271 }, /letter_shelf_name_ciphertext_check/],
        [{ ciphertext: 273 }, /letter_shelf_name_ciphertext_check/],
        [{ ciphertext: 0 }, /letter_shelf_name_ciphertext_check/],
      ];
      for (const [sizes, error] of cases) {
        const id = await insertLetter(sql);
        await expect(insertShelf(sql, id, sizes)).rejects.toThrow(error);
      }

      // A shelf row needs a sealed letter, and a letter has one shelf row.
      await expect(insertShelf(sql, freshLetterId())).rejects.toThrow(
        /letter_shelf_letter_id_fkey/,
      );
      const id = await insertLetter(sql);
      await insertShelf(sql, id);
      await expect(insertShelf(sql, id)).rejects.toThrow(/letter_shelf_pkey/);
    } finally {
      await sql.end({ timeout: 5 });
    }
  });
});

describe("migration 0006 file", () => {
  const text = readFileSync(join(MIGRATIONS, `${TAG}.sql`), "utf8");
  const code = text.replace(/--[^\n]*/g, " ");

  it("is registered in the journal after 0005", () => {
    const { entries } = readJournal(MIGRATIONS);
    const entry = entries.find((e) => e.tag === TAG);
    const prev = entries.find((e) => e.idx === 5);
    expect(entry?.idx).toBe(6);
    expect(entry && prev && entry.when > prev.when).toBe(true);
  });

  it("has no transaction control, never changes rows and grants only SELECT and INSERT", () => {
    expect(code).not.toMatch(/^\s*(BEGIN|COMMIT|ROLLBACK|START TRANSACTION)\s*;/im);
    // Statements only: the trigger lines name UPDATE, DELETE and TRUNCATE.
    expect(code).not.toMatch(
      /(^|;)\s*(DELETE\s+FROM|TRUNCATE|UPDATE\s+"?\w+"?\s+SET)\b/i,
    );
    expect(code).not.toMatch(/\bDROP\b|CASCADE|REVOKE/i);
    const grants = [...code.matchAll(/GRANT\s+([^;]+?)\s+ON\b[^;]*?TO\s+(\w+)/gi)].map(
      (m) => `${m[1].replace(/\s+/g, " ")} -> ${m[2]}`,
    );
    expect(grants).toEqual(["SELECT, INSERT -> efterhand_runtime"]);
  });

  it("adds both immutability triggers on letter_shelf", () => {
    expect(code).toMatch(
      /CREATE TRIGGER "letter_shelf_forbid_change" BEFORE UPDATE OR DELETE ON "letter_shelf" FOR EACH ROW EXECUTE FUNCTION revenant_forbid_change\(\)/,
    );
    expect(code).toMatch(
      /CREATE TRIGGER "letter_shelf_forbid_truncate" BEFORE TRUNCATE ON "letter_shelf" FOR EACH STATEMENT EXECUTE FUNCTION revenant_forbid_change\(\)/,
    );
  });
});
