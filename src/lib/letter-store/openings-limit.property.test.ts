// Feature: 21-last-walk, Property 8: Opening records stay inside their budgets
// Validates Requirements 11.1, 11.2 and 11.3 (spec 21, Part B).
//
// Random sequences of openings are run through the limiter. Only the records the
// limiter accepts are recorded. An independent ledger of the accepted records
// then checks that, for every budget and every key, no window ever holds more
// units than its limit.

import * as fc from "fast-check";
import { describe, it } from "vitest";
import {
  createLimiter,
  OPENINGS_CLIENT_BUCKET,
  OPENINGS_CLIENT_BYTES_BUCKET,
  OPENINGS_LETTER_BUCKET,
  OPENINGS_LETTER_BYTES_BUCKET,
  OPENINGS_PERSONA_BYTES_BUCKET,
  type Bucket,
} from "./rate-limit";

const BUCKETS: Bucket[] = [
  OPENINGS_CLIENT_BUCKET,
  OPENINGS_CLIENT_BYTES_BUCKET,
  OPENINGS_LETTER_BUCKET,
  OPENINGS_LETTER_BYTES_BUCKET,
  OPENINGS_PERSONA_BYTES_BUCKET,
];

// Count buckets cost one unit per record. Byte buckets cost the ciphertext size.
const COUNT_BUCKETS = new Set<string>([
  OPENINGS_CLIENT_BUCKET.name,
  OPENINGS_LETTER_BUCKET.name,
]);

const MAX_CIPHERTEXT_BYTES = 65_536;
const THIRTY_MINUTES_MS = 30 * 60 * 1000;

type Op = {
  bucketIndex: number;
  key: number;
  units: number;
  advanceMs: number;
};

const opArb: fc.Arbitrary<Op> = fc.record({
  bucketIndex: fc.integer({ min: 0, max: BUCKETS.length - 1 }),
  key: fc.integer({ min: 0, max: 2 }),
  units: fc.integer({ min: 1, max: MAX_CIPHERTEXT_BYTES }),
  advanceMs: fc.integer({ min: 0, max: THIRTY_MINUTES_MS }),
});

describe("Property 8 — opening records stay inside their budgets", () => {
  it("no accepted record ever pushes a budget window above its limit", async () => {
    await fc.assert(
      fc.property(fc.array(opArb, { maxLength: 400 }), (ops) => {
        const limiter = createLimiter();
        const ledger = new Map<
          string,
          Array<{ time: number; units: number }>
        >();
        let now = 1_700_000_000_000;

        for (const op of ops) {
          now += op.advanceMs;
          const bucket = BUCKETS[op.bucketIndex];
          const key = `key-${op.key}`;
          const units = COUNT_BUCKETS.has(bucket.name) ? 1 : op.units;

          if (!limiter.allows(bucket, key, now, units)) continue;
          limiter.record(bucket, key, now, units);

          const id = `${bucket.name}|${key}`;
          const entries = ledger.get(id) ?? [];
          entries.push({ time: now, units });
          ledger.set(id, entries);

          for (const window of bucket.windows) {
            const total = entries
              .filter((entry) => now - entry.time < window.windowMs)
              .reduce((sum, entry) => sum + entry.units, 0);
            if (total > window.limit) return false;
          }
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });
});
