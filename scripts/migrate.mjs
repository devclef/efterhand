#!/usr/bin/env node
// Run pending Drizzle migrations.
//
// Migrations run as the owner role, which owns the tables and triggers. The
// connection string comes from MIGRATE_DATABASE_URL, falling back to
// DATABASE_URL when it is unset. The app itself connects with DATABASE_URL as
// a member of the efterhand_runtime role (see drizzle/0005_runtime_role.sql).
//
// Idempotent: drizzle-orm records applied migrations in its journal table, so a
// second run with no new migrations is a no-op.
//
// No connection string (or any other secret) is ever printed. On failure the
// process exits non-zero with a message that excludes the connection string.

import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const databaseUrl =
  process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error(
    "Neither MIGRATE_DATABASE_URL nor DATABASE_URL is set. Define one in the environment before running migrations.",
  );
  process.exit(1);
}

// `max: 1` keeps a single connection for the migration run; drizzle-kit's
// default migrations folder is ./drizzle, where _journal.json lives.
const sql = postgres(databaseUrl, { max: 1 });

try {
  const db = drizzle(sql);
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Migrations applied. Database is up to date.");
} catch (error) {
  // Report the failure without echoing the connection string. Error messages
  // from the driver do not embed it, but we surface only the message.
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Migration failed: ${message}`);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
