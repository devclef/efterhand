// Entry point for the draft sweep job (issue 111). A CronJob runs it as
// `node scripts/sweep-drafts.mjs`, the bundle that
// scripts/jobs/sweep-drafts.build.mjs writes from this file.
//
// It deletes letter drafts older than DRAFT_LIFETIME_MS. The lifetime comes
// from src/lib/letter-store/draft-rules.ts, the same binding drafts.ts uses, so
// the job and the app can never disagree on when a draft expires.
//
// It touches only `letter_drafts`, and only with SELECT ... FOR UPDATE and
// DELETE, which the `efterhand_runtime` role may do
// (drizzle/0005_runtime_role.sql). `FOR UPDATE SKIP LOCKED` means the sweep
// never waits on a draft a seal holds; a skipped row is left for the next run.
//
// Output: one line with the count, or one value-free failure line. Connection
// strings, IDs, secrets and driver error text are never printed.

import { pathToFileURL } from "node:url";

import postgres from "postgres";
import type { Sql } from "postgres";

import { DRAFT_LIFETIME_MS } from "@/lib/letter-store/draft-rules";

/**
 * Delete expired drafts in one transaction and return how many were deleted.
 *
 * The database clock is read once with `clock_timestamp()`, and the cutoff is
 * `now - DRAFT_LIFETIME_MS`, matching `sweepExpiredDrafts` in drafts.ts.
 */
export async function sweepDrafts(sql: Sql): Promise<number> {
  return await sql.begin(async (tx) => {
    const [clock] = await tx<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
    const now = new Date(clock.now);
    const cutoff = new Date(now.getTime() - DRAFT_LIFETIME_MS).toISOString();
    const result = await tx`
      DELETE FROM letter_drafts
      WHERE id IN (
        SELECT id FROM letter_drafts
        WHERE created_at < ${cutoff}
        FOR UPDATE SKIP LOCKED
      )
    `;
    return result.count;
  });
}

export interface SweepJobDeps {
  /** Open the database connection. May throw when DATABASE_URL is unset. */
  connect: () => Sql;
  /** Write one output line. */
  log: (line: string) => void;
}

/** Run the job once and return the process exit code. */
export async function runSweepJob(deps: SweepJobDeps): Promise<0 | 1> {
  let sql: Sql;
  try {
    sql = deps.connect();
  } catch {
    deps.log("sweep-drafts failed: database");
    return 1;
  }

  try {
    const count = await sweepDrafts(sql);
    deps.log(`deleted ${count} expired drafts`);
    return 0;
  } catch {
    // The driver error may carry values; only a fixed message is printed.
    deps.log("sweep-drafts failed: sweep");
    return 1;
  } finally {
    try {
      await sql.end({ timeout: 5 });
    } catch {
      // Closing failed; the process exits anyway.
    }
  }
}

function connect(): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  return postgres(url, { max: 1 });
}

function log(line: string): void {
  process.stdout.write(`${line}\n`);
}

// Run only when executed directly, not when a test imports this module.
const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  runSweepJob({ connect, log }).then(
    (code) => {
      process.exitCode = code;
    },
    () => {
      log("sweep-drafts failed: unexpected");
      process.exitCode = 1;
    },
  );
}
