// Static guard on migrations (issue 29). Needs no database.
//
// Migrations only add. Every migration after 0003 is read and checked for SQL
// that would weaken the immutability triggers on sealed tables:
//   - DROP TRIGGER, DISABLE TRIGGER or ALTER TRIGGER on an immutability trigger
//     (or DISABLE TRIGGER ALL / USER, which covers them);
//   - DROP FUNCTION, CREATE OR REPLACE FUNCTION or ALTER FUNCTION on a trigger
//     function such as revenant_forbid_change();
//   - DROP TABLE on a sealed table.
//
// The trigger names, the sealed tables and the trigger functions are read from
// the CREATE TRIGGER lines of migrations 0000 to 0003, so they are not listed
// twice. The one exception is 0004, already applied, which dropped the demo
// tables and their triggers (issue 41).

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { describe, expect, it } from "vitest";

const DRIZZLE_DIR = fileURLToPath(new URL("../../../drizzle/", import.meta.url));

/** Migrations up to and including this number define the protected objects. */
const LAST_BASE_MIGRATION = 3;

/** Already-applied 0004 may drop the demo tables and their triggers, nothing else. */
const EXEMPTIONS: Readonly<Record<string, ReadonlySet<string>>> = {
  "0004_drop_demo_letters.sql": new Set([
    "demo_letters",
    "demo_letter_drafts",
    "demo_letters_forbid_change",
    "demo_letters_forbid_truncate",
  ]),
};

interface Protected {
  triggers: ReadonlySet<string>;
  tables: ReadonlySet<string>;
  functions: ReadonlySet<string>;
}

/** An optionally schema-qualified, optionally quoted identifier; group 1 is the name. */
const IDENT = String.raw`(?:"?\w+"?\s*\.\s*)?"?(\w+)"?`;

function migrationFiles(): { file: string; number: number }[] {
  return readdirSync(DRIZZLE_DIR)
    .map((file) => ({ file, match: /^(\d{4})_.*\.sql$/.exec(file) }))
    .filter((f): f is { file: string; match: RegExpExecArray } => f.match !== null)
    .map(({ file, match }) => ({ file, number: Number(match[1]) }))
    .sort((a, b) => a.number - b.number);
}

function readMigration(file: string): string {
  return readFileSync(path.join(DRIZZLE_DIR, file), "utf8");
}

/** Remove `--` line comments and block comments, so prose never matches. */
function stripComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

/** Collect the triggers, their tables and their functions from CREATE TRIGGER lines. */
function collectProtected(sqlTexts: readonly string[]): Protected {
  const triggers = new Set<string>();
  const tables = new Set<string>();
  const functions = new Set<string>();
  const re = new RegExp(
    String.raw`CREATE\s+(?:OR\s+REPLACE\s+)?(?:CONSTRAINT\s+)?TRIGGER\s+${IDENT}[\s\S]*?\bON\s+${IDENT}[\s\S]*?EXECUTE\s+(?:FUNCTION|PROCEDURE)\s+${IDENT}\s*\(`,
    "gi",
  );
  for (const text of sqlTexts) {
    for (const m of stripComments(text).matchAll(re)) {
      triggers.add(m[1].toLowerCase());
      tables.add(m[2].toLowerCase());
      functions.add(m[3].toLowerCase());
    }
  }
  return { triggers, tables, functions };
}

/** Return one line per forbidden statement found in `sql`. */
function findViolations(
  file: string,
  sql: string,
  prot: Protected,
): string[] {
  const text = stripComments(sql);
  const exempt = EXEMPTIONS[file] ?? new Set<string>();
  const out: string[] = [];
  const flag = (what: string, name: string): void => {
    if (!exempt.has(name)) out.push(`${file}: ${what} ${name}`);
  };

  for (const m of text.matchAll(
    new RegExp(String.raw`DROP\s+TRIGGER\s+(?:IF\s+EXISTS\s+)?${IDENT}`, "gi"),
  )) {
    const name = m[1].toLowerCase();
    if (prot.triggers.has(name)) flag("DROP TRIGGER", name);
  }

  for (const m of text.matchAll(
    new RegExp(String.raw`DISABLE\s+TRIGGER\s+${IDENT}`, "gi"),
  )) {
    const name = m[1].toLowerCase();
    if (prot.triggers.has(name) || name === "all" || name === "user") {
      flag("DISABLE TRIGGER", name);
    }
  }

  for (const m of text.matchAll(
    new RegExp(String.raw`ALTER\s+TRIGGER\s+${IDENT}`, "gi"),
  )) {
    const name = m[1].toLowerCase();
    if (prot.triggers.has(name)) flag("ALTER TRIGGER", name);
  }

  for (const m of text.matchAll(
    new RegExp(
      String.raw`(DROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?|CREATE\s+OR\s+REPLACE\s+FUNCTION\s+|ALTER\s+FUNCTION\s+)${IDENT}`,
      "gi",
    ),
  )) {
    const name = m[2].toLowerCase();
    if (prot.functions.has(name)) {
      flag(m[1].trim().replace(/\s+/g, " ").toUpperCase(), name);
    }
  }

  for (const m of text.matchAll(
    /DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?([^;]*)/gi,
  )) {
    const list = m[1].replace(/\b(?:CASCADE|RESTRICT)\b/gi, " ");
    for (const part of list.split(",")) {
      const id = new RegExp(String.raw`^\s*${IDENT}\s*$`).exec(part);
      if (!id) continue;
      const name = id[1].toLowerCase();
      if (prot.tables.has(name)) flag("DROP TABLE", name);
    }
  }

  return out;
}

const files = migrationFiles();
const baseTexts = files
  .filter((f) => f.number <= LAST_BASE_MIGRATION)
  .map((f) => readMigration(f.file));
const PROTECTED = collectProtected(baseTexts);

describe("migration trigger guard", () => {
  it("finds the immutability triggers in migrations 0000 to 0003", () => {
    expect(PROTECTED.triggers).toContain("letters_forbid_change");
    expect(PROTECTED.triggers).toContain("openings_forbid_truncate");
    expect(PROTECTED.triggers).toContain("figures_forbid_change");
    expect(PROTECTED.tables).toContain("letters");
    expect(PROTECTED.tables).toContain("openings");
    expect(PROTECTED.functions).toEqual(new Set(["revenant_forbid_change"]));
  });

  it("no migration after 0003 weakens a trigger, its function or a sealed table", () => {
    const later = files.filter((f) => f.number > LAST_BASE_MIGRATION);
    expect(later.length).toBeGreaterThan(0);
    const violations = later.flatMap((f) =>
      findViolations(f.file, readMigration(f.file), PROTECTED),
    );
    expect(violations).toEqual([]);
  });

  describe("self-check: the matcher flags bad SQL", () => {
    const bad: readonly string[] = [
      `DROP TRIGGER "letters_forbid_change" ON "letters";`,
      `drop trigger if exists openings_forbid_truncate on openings;`,
      `ALTER TABLE "letters" DISABLE TRIGGER "letters_forbid_change";`,
      `ALTER TABLE letters DISABLE TRIGGER ALL;`,
      `ALTER TRIGGER figures_forbid_change ON figures RENAME TO x;`,
      `DROP FUNCTION revenant_forbid_change() CASCADE;`,
      `CREATE OR REPLACE FUNCTION public.revenant_forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END; $$;`,
      `ALTER FUNCTION "revenant_forbid_change"() OWNER TO someone;`,
      `DROP TABLE "public"."letters";`,
      `DROP TABLE IF EXISTS figures, openings CASCADE;`,
    ];
    for (const sql of bad) {
      it(`flags: ${sql.slice(0, 60)}`, () => {
        expect(findViolations("9999_bad.sql", sql, PROTECTED)).not.toEqual([]);
      });
    }

    it("flags 0004's demo drops in any other file", () => {
      const text = readMigration("0004_drop_demo_letters.sql");
      expect(findViolations("9999_bad.sql", text, PROTECTED).length).toBeGreaterThan(0);
    });

    it("ignores comments and unrelated objects", () => {
      const ok = [
        `-- DROP TRIGGER letters_forbid_change ON letters;`,
        `/* DROP FUNCTION revenant_forbid_change(); */`,
        `DROP TABLE "scratch";`,
        `CREATE OR REPLACE FUNCTION other_fn() RETURNS int LANGUAGE sql AS 'SELECT 1';`,
      ].join("\n");
      expect(findViolations("9999_ok.sql", ok, PROTECTED)).toEqual([]);
    });
  });
});
