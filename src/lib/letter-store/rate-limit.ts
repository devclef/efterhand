// Server-only Client_Limit for the prepare, seal and openings routes (spec 21,
// Part B).
//
// Counts are kept in the memory of the one app process. Nothing is stored in the
// database, so the limiter needs no schema change and resets on restart.
//
// A Client_Key is the address written by the outermost trusted proxy: the
// X-Forwarded-For entry `TRUSTED_PROXY_HOPS` places from the right. A request
// with no usable address gets the one shared key `UNKNOWN_CLIENT_KEY` and is
// limited like any other client, so no request skips the limits. A key is used
// only to count requests. It is never logged, stored in a row or returned to
// the caller.
//
// Use `take` to check and count in one synchronous call, so two requests in
// flight can't both pass a check before either is counted.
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
   * Checks every window of `bucket` for `key` at `now` and, if `units`
   * (default 1) fit in all of them, records them. Check and record happen in
   * one synchronous step with no await in between. Returns true when allowed.
   * A refused take records nothing.
   */
  take(bucket: Bucket, key: string, now: number, units?: number): boolean;
  /**
   * True if `units` more fit in every window of `bucket` for `key` at `now`.
   * Records nothing and changes no state. Prefer {@link Limiter.take}.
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

  function allows(bucket: Bucket, key: string, now: number, units = 1) {
    const perBucket = keys.get(key)?.get(bucket.name) ?? [];
    return bucket.windows.every(
      (w) => unitsInWindow(perBucket, now, w.windowMs) + units <= w.limit,
    );
  }

  function record(bucket: Bucket, key: string, now: number, units = 1) {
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
  }

  return {
    take(bucket, key, now, units = 1) {
      // Synchronous on purpose: no other request can be counted between the
      // check and the record.
      if (!allows(bucket, key, now, units)) return false;
      record(bucket, key, now, units);
      return true;
    },

    allows,

    record,

    clear() {
      keys.clear();
    },
  };
}

const TEN_MINUTES = 10 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;
const ONE_DAY = 24 * ONE_HOUR;

/** Prepare: 20 per 10 minutes. */
export const PREPARE_BUCKET: Bucket = {
  name: "prepare",
  windows: [{ limit: 20, windowMs: TEN_MINUTES }],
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
 * Shelf lookup (`POST /api/letters/shelf`): 30 per 10 minutes from one
 * Client_Key, in its own bucket so it never shares counts with prepare, seal or
 * openings (spec 22).
 */
export const SHELF_BUCKET: Bucket = {
  name: "shelf",
  windows: [{ limit: 30, windowMs: TEN_MINUTES }],
};

/**
 * The one shared Client_Key for every request with no usable proxy address.
 * It is not an address, so it can't collide with a real one. It is limited
 * like any other key.
 */
export const UNKNOWN_CLIENT_KEY = "unknown-client";

/** Default trusted proxy hops: the single ingress in front of the app today. */
export const DEFAULT_TRUSTED_PROXY_HOPS = 1;

/**
 * Parses a `TRUSTED_PROXY_HOPS` value: a non-negative whole number in digits.
 * Unset, empty or invalid values give {@link DEFAULT_TRUSTED_PROXY_HOPS}.
 */
export function parseTrustedProxyHops(value: string | undefined): number {
  const text = value?.trim() ?? "";
  if (!/^\d+$/.test(text)) return DEFAULT_TRUSTED_PROXY_HOPS;
  const hops = Number(text);
  return Number.isSafeInteger(hops) ? hops : DEFAULT_TRUSTED_PROXY_HOPS;
}

/**
 * How many proxies in front of the app append to `X-Forwarded-For` and are
 * trusted, read once from the `TRUSTED_PROXY_HOPS` environment variable.
 */
export const TRUSTED_PROXY_HOPS = parseTrustedProxyHops(
  process.env.TRUSTED_PROXY_HOPS,
);

/**
 * The Client_Key for a request. Pure: it reads only `headers` and `hops`.
 *
 * - The trimmed non-empty `X-Forwarded-For` entry at position `hops` counted
 *   from the right (1 is the last entry). Entries further left were written by
 *   the client and are not trusted. If the list has fewer than `hops` entries,
 *   the shared key is used.
 * - With no usable `X-Forwarded-For` entry: the trimmed `X-Real-IP`.
 * - Otherwise {@link UNKNOWN_CLIENT_KEY}. Also when `hops` is 0 or invalid:
 *   with no trusted proxy, every header came from the client.
 *
 * Never null. Never log the result.
 */
export function clientKey(
  headers: Headers,
  hops: number = TRUSTED_PROXY_HOPS,
): string {
  if (!Number.isSafeInteger(hops) || hops < 1) return UNKNOWN_CLIENT_KEY;
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded !== null) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    if (parts.length > 0) return parts.at(-hops) ?? UNKNOWN_CLIENT_KEY;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return UNKNOWN_CLIENT_KEY;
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
 * Openings on one letter: 10 records per hour. Keyed by the letter
 * ID. Cost is one unit per record.
 */
export const OPENINGS_LETTER_BUCKET: Bucket = {
  name: "openingsLetter",
  windows: [{ limit: 10, windowMs: ONE_HOUR }],
};

/**
 * Openings ciphertext bytes on one letter: 1 MiB per 24 hours.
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
