// Server-only Client_Limit for the prepare and seal routes (spec 21, Part B).
//
// Counts live in the memory of the one app process. Nothing is stored in the
// database, so the limiter needs no schema change and resets on restart.
//
// A Client_Key is the address the nearest proxy wrote. It is used only to count
// requests. It is never logged, stored in a row or returned to the caller.
//
// Import boundary: this module imports nothing. It never imports `@/lib/crypto`
// and holds no key material.
//
// This module must never be imported by browser code. The guard below throws if
// it is bundled into a client component, matching `clock.ts`.
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/letter-store/rate-limit.ts is server-only and must not be imported in the browser.",
  );
}

/** One rolling window: at most `limit` units in any `windowMs` milliseconds. */
export type Window = { limit: number; windowMs: number };

/** A named group of windows that must all allow a request. */
export type Bucket = { name: string; windows: Window[] };

export interface Limiter {
  /**
   * True if `units` more fit in every window of `bucket` for `key` at `now`.
   * Records nothing and changes no state.
   */
  allows(bucket: Bucket, key: string, now: number, units?: number): boolean;
  /** Records `units` (default 1) for `key` in `bucket` at `now`. */
  record(bucket: Bucket, key: string, now: number, units?: number): void;
  /** Forgets every key. Used by tests. */
  clear(): void;
}

const DEFAULT_MAX_KEYS = 50_000;

type Entry = { time: number; units: number };

/**
 * Create a limiter. Each key keeps, per bucket, a list of `(time, units)`
 * entries. Keys are kept in least-recently-seen order and the oldest is dropped
 * once `maxKeys` keys are held.
 */
export function createLimiter(opts?: { maxKeys?: number }): Limiter {
  const maxKeys = opts?.maxKeys ?? DEFAULT_MAX_KEYS;
  // Insertion order is recency order: `record` moves a key to the end.
  const keys = new Map<string, Map<string, Entry[]>>();

  function unitsInWindow(
    entries: Entry[],
    now: number,
    windowMs: number,
  ): number {
    let total = 0;
    for (const entry of entries) {
      if (now - entry.time < windowMs) total += entry.units;
    }
    return total;
  }

  return {
    allows(bucket, key, now, units = 1) {
      const perBucket = keys.get(key)?.get(bucket.name) ?? [];
      return bucket.windows.every(
        (w) => unitsInWindow(perBucket, now, w.windowMs) + units <= w.limit,
      );
    },

    record(bucket, key, now, units = 1) {
      let perKey = keys.get(key);
      if (perKey) {
        keys.delete(key);
      } else {
        if (keys.size >= maxKeys) {
          const oldest = keys.keys().next().value;
          if (oldest !== undefined) keys.delete(oldest);
        }
        perKey = new Map();
      }
      keys.set(key, perKey);

      const longest = Math.max(...bucket.windows.map((w) => w.windowMs));
      const entries = (perKey.get(bucket.name) ?? []).filter(
        (e) => now - e.time < longest,
      );
      entries.push({ time: now, units });
      perKey.set(bucket.name, entries);
    },

    clear() {
      keys.clear();
    },
  };
}

const TEN_MINUTES = 10 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;
const ONE_DAY = 24 * ONE_HOUR;

/** Prepare for demo and real letters together: 20 per 10 minutes. */
export const PREPARE_BUCKET: Bucket = {
  name: "prepare",
  windows: [{ limit: 20, windowMs: TEN_MINUTES }],
};

/** Demo seal: 10 per 10 minutes and 50 per 24 hours. */
export const DEMO_SEAL_BUCKET: Bucket = {
  name: "demoSeal",
  windows: [
    { limit: 10, windowMs: TEN_MINUTES },
    { limit: 50, windowMs: ONE_DAY },
  ],
};

/** Real seal: 5 per hour and 10 per 24 hours. */
export const REAL_SEAL_BUCKET: Bucket = {
  name: "realSeal",
  windows: [
    { limit: 5, windowMs: ONE_HOUR },
    { limit: 10, windowMs: ONE_DAY },
  ],
};

/**
 * The Client_Key for a request: the trimmed last non-empty entry of
 * `X-Forwarded-For`, else the trimmed `X-Real-IP`, else `null`.
 *
 * `null` means the request has no proxy address (for example a request from
 * inside the cluster or a local run), and the route skips every Client_Limit.
 */
export function clientKey(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded !== null) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    const last = parts.at(-1);
    if (last !== undefined) return last;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return null;
}

const MIB = 1024 * 1024;

/**
 * Openings: 30 posts per 10 minutes from one Client_Key. The 31st is limited.
 * Cost is one unit per post.
 */
export const OPENINGS_CLIENT_BUCKET: Bucket = {
  name: "openingsClient",
  windows: [{ limit: 30, windowMs: TEN_MINUTES }],
};

/**
 * Openings ciphertext bytes from one Client_Key: 2 MiB per 24 hours. Cost is
 * the ciphertext byte count of the record.
 */
export const OPENINGS_CLIENT_BYTES_BUCKET: Bucket = {
  name: "openingsClientBytes",
  windows: [{ limit: 2 * MIB, windowMs: ONE_DAY }],
};

/**
 * Openings ciphertext bytes on one persona letter: 8 MiB per 24 hours. Keyed by
 * the letter ID. Cost is the ciphertext byte count of the record.
 */
export const OPENINGS_PERSONA_BYTES_BUCKET: Bucket = {
  name: "openingsPersonaBytes",
  windows: [{ limit: 8 * MIB, windowMs: ONE_DAY }],
};

/**
 * Openings on one live or real letter: 10 records per hour. Keyed by the letter
 * ID. Cost is one unit per record.
 */
export const OPENINGS_LETTER_BUCKET: Bucket = {
  name: "openingsLetter",
  windows: [{ limit: 10, windowMs: ONE_HOUR }],
};

/**
 * Openings ciphertext bytes on one live or real letter: 1 MiB per 24 hours.
 * Keyed by the letter ID. Cost is the ciphertext byte count of the record.
 */
export const OPENINGS_LETTER_BYTES_BUCKET: Bucket = {
  name: "openingsLetterBytes",
  windows: [{ limit: 1 * MIB, windowMs: ONE_DAY }],
};

/**
 * The limiter for the openings routes. It is separate from {@link limiter} so
 * openings counts never mix with prepare and seal counts for the same key.
 */
export const openingsLimiter: Limiter = createLimiter();

/** Forgets every key on the openings limiter. For tests only. */
export function resetOpeningsLimitsForTests(): void {
  openingsLimiter.clear();
}

/** The process-wide limiter used by the routes. */
export const limiter: Limiter = createLimiter();

/** Forgets every Client_Key on the process-wide limiter. For tests only. */
export function resetLimiterForTests(): void {
  limiter.clear();
}

/** The Limited_Response: 429 with the fixed body and Retry-After header. */
export const LIMITED_RESPONSE = Object.freeze({
  status: 429,
  body: Object.freeze({ error: "busy" as const }),
  headers: Object.freeze({ "Retry-After": "600" }),
});
