import { beforeEach, describe, expect, it } from "vitest";
import {
  DEMO_SEAL_BUCKET,
  LIMITED_RESPONSE,
  OPENINGS_CLIENT_BUCKET,
  OPENINGS_CLIENT_BYTES_BUCKET,
  OPENINGS_LETTER_BUCKET,
  OPENINGS_LETTER_BYTES_BUCKET,
  OPENINGS_PERSONA_BYTES_BUCKET,
  PREPARE_BUCKET,
  REAL_SEAL_BUCKET,
  clientKey,
  createLimiter,
  limiter,
  openingsLimiter,
  resetLimiterForTests,
  resetOpeningsLimitsForTests,
  type Bucket,
} from "./rate-limit";

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Record one unit only when `allows` says it fits, as the routes do. */
function attempt(
  l: ReturnType<typeof createLimiter>,
  bucket: Bucket,
  key: string,
  now: number,
): boolean {
  if (!l.allows(bucket, key, now)) return false;
  l.record(bucket, key, now);
  return true;
}

describe("createLimiter: one window", () => {
  const bucket: Bucket = {
    name: "t",
    windows: [{ limit: 3, windowMs: 10 * MIN }],
  };

  it("admits up to the limit and then refuses", () => {
    const l = createLimiter();
    expect(attempt(l, bucket, "a", 0)).toBe(true);
    expect(attempt(l, bucket, "a", 1)).toBe(true);
    expect(attempt(l, bucket, "a", 2)).toBe(true);
    expect(attempt(l, bucket, "a", 3)).toBe(false);
  });

  it("frees a slot once the oldest entry leaves the sliding window", () => {
    const l = createLimiter();
    attempt(l, bucket, "a", 0);
    attempt(l, bucket, "a", 1 * MIN);
    attempt(l, bucket, "a", 2 * MIN);
    expect(l.allows(bucket, "a", 9 * MIN)).toBe(false);
    expect(l.allows(bucket, "a", 10 * MIN)).toBe(true);
  });

  it("counts units when asked to", () => {
    const l = createLimiter();
    expect(l.allows(bucket, "a", 0, 3)).toBe(true);
    expect(l.allows(bucket, "a", 0, 4)).toBe(false);
    l.record(bucket, "a", 0, 2);
    expect(l.allows(bucket, "a", 0, 2)).toBe(false);
    expect(l.allows(bucket, "a", 0, 1)).toBe(true);
  });

  it("keeps keys apart", () => {
    const l = createLimiter();
    for (let i = 0; i < 3; i++) attempt(l, bucket, "a", i);
    expect(attempt(l, bucket, "a", 4)).toBe(false);
    expect(attempt(l, bucket, "b", 4)).toBe(true);
  });

  it("keeps buckets apart", () => {
    const l = createLimiter();
    const other: Bucket = { name: "other", windows: bucket.windows };
    for (let i = 0; i < 3; i++) attempt(l, bucket, "a", i);
    expect(l.allows(bucket, "a", 4)).toBe(false);
    expect(l.allows(other, "a", 4)).toBe(true);
  });

  it("does not change state when allows returns false", () => {
    const l = createLimiter();
    for (let i = 0; i < 3; i++) attempt(l, bucket, "a", i * MIN);
    for (let i = 0; i < 5; i++)
      expect(l.allows(bucket, "a", 4 * MIN)).toBe(false);
    expect(l.allows(bucket, "a", 10 * MIN)).toBe(true);
  });
});

describe("createLimiter: two windows", () => {
  const bucket: Bucket = {
    name: "two",
    windows: [
      { limit: 2, windowMs: 10 * MIN },
      { limit: 4, windowMs: DAY },
    ],
  };

  it("refuses when the short window is full even though the long one has room", () => {
    const l = createLimiter();
    attempt(l, bucket, "a", 0);
    attempt(l, bucket, "a", 1 * MIN);
    expect(attempt(l, bucket, "a", 2 * MIN)).toBe(false);
  });

  it("refuses when the long window is full even though the short one has room", () => {
    const l = createLimiter();
    attempt(l, bucket, "a", 0);
    attempt(l, bucket, "a", 1 * HOUR);
    attempt(l, bucket, "a", 2 * HOUR);
    attempt(l, bucket, "a", 3 * HOUR);
    expect(attempt(l, bucket, "a", 20 * HOUR)).toBe(false);
    expect(attempt(l, bucket, "a", 25 * HOUR)).toBe(true);
  });
});

describe("createLimiter: key eviction", () => {
  const bucket: Bucket = { name: "t", windows: [{ limit: 1, windowMs: DAY }] };

  it("drops the least recently seen key first", () => {
    const l = createLimiter({ maxKeys: 2 });
    attempt(l, bucket, "a", 0);
    attempt(l, bucket, "b", 1);
    attempt(l, bucket, "c", 2);
    expect(l.allows(bucket, "a", 3)).toBe(true);
    expect(l.allows(bucket, "b", 3)).toBe(false);
    expect(l.allows(bucket, "c", 3)).toBe(false);
  });

  it("treats a recorded key as recently seen", () => {
    const l = createLimiter({ maxKeys: 2 });
    attempt(l, bucket, "a", 0);
    attempt(l, bucket, "b", 1);
    l.record(bucket, "a", 2); // touches "a", so "b" is now the least recently seen
    attempt(l, bucket, "c", 3);
    expect(l.allows(bucket, "a", 4)).toBe(false); // still held: two entries
    expect(l.allows(bucket, "b", 4)).toBe(true); // evicted: starts empty
  });
});

describe("prepared buckets", () => {
  it("prepare admits 20 requests in 10 minutes and resets after", () => {
    const l = createLimiter();
    for (let i = 0; i < 20; i++)
      expect(attempt(l, PREPARE_BUCKET, "k", i)).toBe(true);
    expect(attempt(l, PREPARE_BUCKET, "k", 21)).toBe(false);
    expect(attempt(l, PREPARE_BUCKET, "k", 10 * MIN)).toBe(true);
  });

  it("demo seal enforces 10 per 10 minutes", () => {
    const l = createLimiter();
    for (let i = 0; i < 10; i++)
      expect(attempt(l, DEMO_SEAL_BUCKET, "k", i)).toBe(true);
    expect(attempt(l, DEMO_SEAL_BUCKET, "k", 11)).toBe(false);
  });

  it("demo seal enforces 50 per 24 hours", () => {
    const l = createLimiter();
    for (let i = 0; i < 50; i++) {
      expect(attempt(l, DEMO_SEAL_BUCKET, "k", i * 20 * MIN)).toBe(true);
    }
    expect(attempt(l, DEMO_SEAL_BUCKET, "k", 17 * HOUR)).toBe(false);
  });

  it("real seal enforces 5 per hour", () => {
    const l = createLimiter();
    for (let i = 0; i < 5; i++)
      expect(attempt(l, REAL_SEAL_BUCKET, "k", i * MIN)).toBe(true);
    expect(attempt(l, REAL_SEAL_BUCKET, "k", 10 * MIN)).toBe(false);
    expect(attempt(l, REAL_SEAL_BUCKET, "k", HOUR)).toBe(true);
  });

  it("real seal enforces 10 per 24 hours", () => {
    const l = createLimiter();
    for (let i = 0; i < 10; i++) {
      expect(attempt(l, REAL_SEAL_BUCKET, "k", i * 2 * HOUR)).toBe(true);
    }
    expect(attempt(l, REAL_SEAL_BUCKET, "k", 21 * HOUR)).toBe(false);
  });
});

describe("clientKey", () => {
  it("returns the last X-Forwarded-For entry, trimmed", () => {
    const h = new Headers({
      "x-forwarded-for": "10.0.0.1, 192.168.1.9 ,  203.0.113.7 ",
    });
    expect(clientKey(h)).toBe("203.0.113.7");
  });

  it("ignores empty entries when choosing the last one", () => {
    const h = new Headers({ "x-forwarded-for": "10.0.0.1, 203.0.113.7,  , " });
    expect(clientKey(h)).toBe("203.0.113.7");
  });

  it("falls back to X-Real-IP when X-Forwarded-For has no usable entry", () => {
    expect(
      clientKey(
        new Headers({
          "x-forwarded-for": " , ",
          "x-real-ip": " 198.51.100.4 ",
        }),
      ),
    ).toBe("198.51.100.4");
    expect(clientKey(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe(
      "198.51.100.4",
    );
  });

  it("returns null when neither header carries an address", () => {
    expect(clientKey(new Headers())).toBeNull();
    expect(clientKey(new Headers({ "x-forwarded-for": "" }))).toBeNull();
    expect(clientKey(new Headers({ "x-real-ip": "   " }))).toBeNull();
  });

  it("never returns a value containing a comma", () => {
    const h = new Headers({ "x-forwarded-for": "a,b,c" });
    expect(clientKey(h)).not.toContain(",");
  });
});

describe("process-wide limiter and reset", () => {
  beforeEach(() => resetLimiterForTests());

  it("counts on the shared instance until reset", () => {
    for (let i = 0; i < 20; i++) limiter.record(PREPARE_BUCKET, "shared", i);
    expect(limiter.allows(PREPARE_BUCKET, "shared", 21)).toBe(false);
    resetLimiterForTests();
    expect(limiter.allows(PREPARE_BUCKET, "shared", 21)).toBe(true);
  });
});

describe("LIMITED_RESPONSE", () => {
  it("is 429 with the busy body and a 600 second Retry-After", () => {
    expect(LIMITED_RESPONSE.status).toBe(429);
    expect(LIMITED_RESPONSE.body).toEqual({ error: "busy" });
    expect(LIMITED_RESPONSE.headers).toEqual({ "Retry-After": "600" });
  });
});

describe("openings buckets", () => {
  const MIB = 1024 * 1024;

  beforeEach(() => resetOpeningsLimitsForTests());

  it("client bucket admits 30 posts in 10 minutes and refuses the 31st", () => {
    const l = createLimiter();
    for (let i = 0; i < 30; i++)
      expect(attempt(l, OPENINGS_CLIENT_BUCKET, "k", i)).toBe(true);
    expect(attempt(l, OPENINGS_CLIENT_BUCKET, "k", 31)).toBe(false);
  });

  it("client bucket frees a slot once the oldest post leaves the window", () => {
    const l = createLimiter();
    for (let i = 0; i < 30; i++)
      expect(attempt(l, OPENINGS_CLIENT_BUCKET, "k", i * 1000)).toBe(true);
    expect(attempt(l, OPENINGS_CLIENT_BUCKET, "k", 10 * MIN - 1)).toBe(false);
    expect(attempt(l, OPENINGS_CLIENT_BUCKET, "k", 10 * MIN)).toBe(true);
  });

  it("letter bucket admits 10 records per hour per letter and refuses the 11th", () => {
    const l = createLimiter();
    for (let i = 0; i < 10; i++)
      expect(attempt(l, OPENINGS_LETTER_BUCKET, "letter-a", i * MIN)).toBe(true);
    expect(attempt(l, OPENINGS_LETTER_BUCKET, "letter-a", 11 * MIN)).toBe(false);
    expect(attempt(l, OPENINGS_LETTER_BUCKET, "letter-a", HOUR)).toBe(true);
  });

  it("letter bucket keeps each letter apart", () => {
    const l = createLimiter();
    for (let i = 0; i < 10; i++)
      attempt(l, OPENINGS_LETTER_BUCKET, "letter-a", i);
    expect(attempt(l, OPENINGS_LETTER_BUCKET, "letter-a", 11)).toBe(false);
    expect(attempt(l, OPENINGS_LETTER_BUCKET, "letter-b", 11)).toBe(true);
  });

  it("persona bytes bucket is 8 MiB per 24 hours and counts ciphertext bytes", () => {
    const l = createLimiter();
    const b = OPENINGS_PERSONA_BYTES_BUCKET;
    expect(l.allows(b, "letter-a", 0, 8 * MIB)).toBe(true);
    expect(l.allows(b, "letter-a", 0, 8 * MIB + 1)).toBe(false);
    l.record(b, "letter-a", 0, 8 * MIB - 100);
    expect(l.allows(b, "letter-a", 1, 101)).toBe(false);
    expect(l.allows(b, "letter-a", 1, 100)).toBe(true);
    expect(l.allows(b, "letter-a", DAY - 1, 101)).toBe(false);
    expect(l.allows(b, "letter-a", DAY, 8 * MIB)).toBe(true);
  });

  it("letter bytes bucket is 1 MiB per 24 hours per letter", () => {
    const l = createLimiter();
    const b = OPENINGS_LETTER_BYTES_BUCKET;
    expect(l.allows(b, "letter-a", 0, 1 * MIB)).toBe(true);
    expect(l.allows(b, "letter-a", 0, 1 * MIB + 1)).toBe(false);
    l.record(b, "letter-a", 0, 1 * MIB);
    expect(l.allows(b, "letter-a", 1, 1)).toBe(false);
    expect(l.allows(b, "letter-b", 1, 1 * MIB)).toBe(true);
    expect(l.allows(b, "letter-a", DAY, 1 * MIB)).toBe(true);
  });

  it("client bytes bucket is 2 MiB per 24 hours per client", () => {
    const l = createLimiter();
    const b = OPENINGS_CLIENT_BYTES_BUCKET;
    l.record(b, "k", 0, 2 * MIB);
    expect(l.allows(b, "k", 1, 1)).toBe(false);
    expect(l.allows(b, "other", 1, 2 * MIB)).toBe(true);
    expect(l.allows(b, "k", DAY, 2 * MIB)).toBe(true);
  });

  it("uses a separate limiter, so openings counts stay apart from prepare", () => {
    for (let i = 0; i < 20; i++)
      limiter.record(PREPARE_BUCKET, "shared", i);
    expect(limiter.allows(PREPARE_BUCKET, "shared", 21)).toBe(false);
    expect(openingsLimiter.allows(OPENINGS_CLIENT_BUCKET, "shared", 21)).toBe(
      true,
    );
    resetLimiterForTests();
  });

  it("reset clears the openings limiter", () => {
    for (let i = 0; i < 30; i++)
      openingsLimiter.record(OPENINGS_CLIENT_BUCKET, "k", i);
    expect(openingsLimiter.allows(OPENINGS_CLIENT_BUCKET, "k", 31)).toBe(false);
    resetOpeningsLimitsForTests();
    expect(openingsLimiter.allows(OPENINGS_CLIENT_BUCKET, "k", 31)).toBe(true);
  });
});
