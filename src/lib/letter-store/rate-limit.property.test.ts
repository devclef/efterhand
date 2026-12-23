// Property tests for the Client_Limit limiter and the Client_Key rule.
//
// Feature: 21-last-walk, Property 6: The limiter never admits more than its windows allow
// Feature: 21-last-walk, Property 7: The Client_Key is the address the nearest proxy wrote
//
// Property 6: over random request sequences the limiter never admits more
// than its window allows per key and bucket.
// Property 7: clientKey returns the address the nearest proxy wrote in
// X-Forwarded-For, for random header lists.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  clientKey,
  createLimiter,
  DEMO_SEAL_BUCKET,
  PREPARE_BUCKET,
  REAL_SEAL_BUCKET,
  type Bucket,
} from "./rate-limit";

const BUCKETS: Bucket[] = [PREPARE_BUCKET, DEMO_SEAL_BUCKET, REAL_SEAL_BUCKET];
const KEYS = ["10.0.0.1", "10.0.0.2", "203.0.113.7"];

// A gap is either a short step (several requests inside one window) or a long
// one (past the 10-minute and 1-hour windows, so old entries fall out).
const gap = fc.oneof(
  fc.integer({ min: 0, max: 60_000 }),
  fc.integer({ min: 0, max: 3 * 60 * 60 * 1000 }),
);

const request = fc.record({
  gap,
  key: fc.constantFrom(...KEYS),
  bucket: fc.constantFrom(...BUCKETS),
});

describe("Property 6: Client_Limit never admits more than its window", () => {
  it("admits at most `limit` units in any window of any key and bucket", async () => {
    await fc.assert(
      fc.property(fc.array(request, { maxLength: 200 }), (requests) => {
        const limiter = createLimiter();
        let now = 1_700_000_000_000;
        // Admitted times per key and bucket, in order (time never decreases).
        const admitted = new Map<string, number[]>();

        for (const req of requests) {
          now += req.gap;
          if (limiter.allows(req.bucket, req.key, now)) {
            limiter.record(req.bucket, req.key, now);
            const id = `${req.key}|${req.bucket.name}`;
            const times = admitted.get(id) ?? [];
            times.push(now);
            admitted.set(id, times);
          }
        }

        for (const [id, times] of admitted) {
          const bucketName = id.split("|")[1];
          const bucket = BUCKETS.find((b) => b.name === bucketName);
          expect(bucket).toBeDefined();
          for (const window of bucket!.windows) {
            for (const t of times) {
              // Entries that count for a request at time t: now - time < windowMs.
              const inWindow = times.filter(
                (other) => t - other < window.windowMs && other <= t,
              ).length;
              expect(inWindow).toBeLessThanOrEqual(window.limit);
            }
          }
        }
      }),
      { numRuns: 500 },
    );
  });
});

const ipAddress = fc.ipV4();
const padding = fc.constantFrom("", " ", "  ", "\t");

describe("Property 7: clientKey returns the nearest proxy address", () => {
  it("returns the last non-empty X-Forwarded-For entry, trimmed", async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.tuple(ipAddress, padding, padding), {
          minLength: 1,
          maxLength: 6,
        }),
        fc.array(fc.constantFrom("", " ", "  "), { maxLength: 3 }),
        (entries, blanks) => {
          // Entries joined by commas, each padded with whitespace. Blank
          // entries are dropped by clientKey, so they go in between and at the
          // end and must not change the result.
          const parts = entries.map(
            ([ip, left, right]) => `${left}${ip}${right}`,
          );
          const withBlanks = [...parts, ...blanks];
          const header = withBlanks.join(",");
          const headers = new Headers({ "x-forwarded-for": header });

          const lastNonBlank = [...parts].at(-1)!.trim();
          expect(clientKey(headers)).toBe(lastNonBlank);
        },
      ),
      { numRuns: 1_000 },
    );
  });
});
